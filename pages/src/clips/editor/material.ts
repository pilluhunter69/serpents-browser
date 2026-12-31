/**
 * Turns the recording into something to cut: where a clip can start, how big it
 * gets, and the finished file. Mediabunny reads and writes the MP4 format.
 */
import {
  BlobSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  MP4,
  Mp4OutputFormat,
  Output,
  Quality,
  VideoSampleSink,
  VideoSampleSource,
  type InputAudioTrack,
  type InputTrack,
  type InputVideoTrack
} from 'mediabunny'
import type { Recording } from '../recording'

/** A track of one run, with the time and size of everything in it. */
interface Strip<T extends InputTrack> {
  track: T
  /** What has to be added to the times in the track. */
  offset: number
  /** How it is encoded. Two strips with the same one fit together. */
  encoding: string
  packets: { time: number; bytes: number; complete: boolean }[]
  /** When the next strip takes over. */
  until: number
}

/** Something that can be stopped, and that tells how far it is, from 0 to 1. */
interface Work {
  progress: (done: number) => void
  signal: AbortSignal
}

/** What a decoder has to know about a track. */
const configOf = async (track: InputTrack) => (await (track.isVideoTrack() ? track.getDecoderConfig() : (track as InputAudioTrack).getDecoderConfig())) as VideoDecoderConfig & AudioDecoderConfig

async function strip<T extends InputTrack>(track: T, offset: number): Promise<Strip<T>> {
  const packets = []
  for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
    packets.push({ time: packet.timestamp + offset, bytes: packet.byteLength, complete: packet.type === 'key' })
  }
  const { codec, codedWidth, codedHeight, description } = await configOf(track)
  const details = ArrayBuffer.isView(description) ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength) : new Uint8Array((description ?? new ArrayBuffer()) as ArrayBuffer)
  return { track, offset, encoding: [codec, codedWidth, codedHeight, details].join(), packets, until: Infinity }
}

/** Where the player skipped something, a strip can go on a bit longer than the next one starts. */
function endWithNext(strips: Strip<InputTrack>[]): void {
  for (const [index, strip] of strips.entries()) {
    strip.until = strips[index + 1]?.packets[0]?.time ?? Infinity
    strip.packets = strip.packets.filter(({ time }) => time < strip.until)
  }
}

export class Material {
  private constructor(
    private readonly pictures: Strip<InputVideoTrack>[],
    private readonly sounds: Strip<InputAudioTrack>[],
    /** Where a clip can start: at every complete picture. */
    readonly starts: number[]
  ) {}

  static async read(recording: Recording): Promise<Material> {
    const pictures: Strip<InputVideoTrack>[] = []
    const sounds: Strip<InputAudioTrack>[] = []
    for (const { init, offset, pieces } of recording.flat()) {
      const file = new Input({ formats: [MP4], source: new BlobSource(new Blob([init, ...pieces.map(({ data }) => data)])) })
      const [picture, sound] = [await file.getPrimaryVideoTrack(), await file.getPrimaryAudioTrack()]
      if (picture) pictures.push(await strip(picture, offset))
      if (sound) sounds.push(await strip(sound, offset))
    }
    endWithNext(pictures)
    endWithNext(sounds)
    const starts = pictures.flatMap(({ packets }) => packets.filter(({ complete }) => complete).map(({ time }) => time))
    return new Material(pictures, sounds, starts)
  }

  /** Bytes between two times, without changing anything. */
  size(from: number, to: number): number {
    let sum = 0
    for (const { packets } of [...this.pictures, ...this.sounds]) {
      for (const { time, bytes } of packets) if (time >= from && time < to) sum += bytes
    }
    return sum
  }

  /** Bits per second for the picture, when the whole file should have this many bytes. */
  pictureRate(from: number, to: number, bytes: number): number {
    const sound = this.sounds.reduce((sum, { packets }) => sum + packets.reduce((sum, packet) => sum + (packet.time >= from && packet.time < to ? packet.bytes : 0), 0), 0)
    return ((bytes - sound) * 8) / (to - from)
  }

  private during<T extends InputTrack>(strips: Strip<T>[], from: number, to: number): Strip<T>[] {
    return strips.filter(({ packets }) => packets.some(({ time }) => time >= from && time < to))
  }

  /** Height of the picture between two times, and whether it stays the same. */
  height(from: number, to: number): { height: number; same: boolean } {
    const strips = this.during(this.pictures, from, to)
    return { height: Math.max(...strips.map(({ track }) => track.displayHeight)), same: new Set(strips.map(({ encoding }) => encoding)).size === 1 }
  }

  /** Cuts without touching picture or sound, which takes only a moment. */
  async cut(from: number, to: number): Promise<Blob> {
    const pictures = this.during(this.pictures, from, to)
    const file = createFile()
    const target = new EncodedVideoPacketSource((await pictures[0]!.track.getCodec())!)
    file.addVideoTrack(target)
    const sound = await this.copySound(file, from, to)
    await file.start()
    const picture = async (): Promise<void> => {
      for (const strip of pictures) await copy(strip, target, from, to)
      target.close()
    }
    await Promise.all([sound(), picture()])
    return finish(file)
  }

  /** Makes the picture again, so that the file gets a certain size or one quality from start to end. */
  async convert(from: number, to: number, { height, fps, rate }: { height: number; fps: number; rate: number }, { progress, signal }: Work): Promise<Blob> {
    const pictures = this.during(this.pictures, from, to)
    const largest = pictures.reduce((a, b) => (b.track.displayHeight > a.track.displayHeight ? b : a)).track
    const width = Math.round((height * largest.displayWidth) / largest.displayHeight / 2) * 2
    const file = createFile()
    const target = new VideoSampleSource({ codec: 'avc', quality: new Quality({ bitrate: Math.round(rate) }), transform: { width, height }, sizeChangeBehavior: 'contain' })
    file.addVideoTrack(target)
    const sound = await this.copySound(file, from, to)
    await file.start()
    try {
      await sound()
      let next = from
      for (const { track, offset, until } of pictures) {
        for await (const picture of new VideoSampleSink(track).samples(from - offset, Math.min(to, until) - offset)) {
          signal.throwIfAborted()
          const time = picture.timestamp + offset
          // A bit of tolerance, because times of pictures are rounded.
          if (time >= next - 0.002) {
            next = Math.max(next + 1 / fps, time)
            picture.setTimestamp(Math.max(0, time - from))
            await target.add(picture)
            progress((time - from) / (to - from))
          }
          picture.close()
        }
      }
      target.close()
      return await finish(file)
    } catch (error) {
      await file.cancel()
      throw error
    }
  }

  /** Prepares the sound, which always stays as it is. The result does the copying. */
  private async copySound(file: Output, from: number, to: number): Promise<() => Promise<void>> {
    const sounds = this.during(this.sounds, from, to)
    const codec = await sounds[0]?.track.getCodec()
    if (!codec) return async () => undefined
    const target = new EncodedAudioPacketSource(codec)
    file.addAudioTrack(target)
    return async () => {
      for (const sound of sounds) await copy(sound, target, from, to)
      target.close()
    }
  }
}

const createFile = () => new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })

async function finish(file: ReturnType<typeof createFile>): Promise<Blob> {
  await file.finalize()
  return new Blob([file.target.buffer!], { type: 'video/mp4' })
}

async function copy(
  { track, offset, until }: Strip<InputTrack>,
  target: EncodedVideoPacketSource | EncodedAudioPacketSource,
  from: number,
  to: number
): Promise<void> {
  const sink = new EncodedPacketSink(track)
  const first = await sink.getKeyPacket(from - offset + 0.0005) ?? (await sink.getFirstKeyPacket())
  if (!first) return
  const config = await configOf(track)
  let last = -Infinity
  for await (const packet of sink.packets(first)) {
    const time = packet.timestamp + offset
    // When the quality changes, the player can get a bit of the sound twice.
    if (track.isAudioTrack() && time < last + 0.001) continue
    last = time
    if (time >= Math.min(to, until)) break
    // Sound can start in the middle of a packet; it begins with the next one.
    if (time < from - 0.0005) continue
    await target.add(packet.clone({ timestamp: Math.max(0, time - from) }), { decoderConfig: config })
  }
}
