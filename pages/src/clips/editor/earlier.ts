/**
 * Gets what happened before somebody opened a stream. If the streamer wants it,
 * Twitch saves a broadcast while it runs, a few seconds behind. Its pictures are
 * the very same ones that the recorder has, so that part fits in front of the
 * recording without a seam.
 *
 * This asks Twitch like somebody without an account, so it only gets what
 * everybody may see.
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
  MPEG_TS,
  Output,
  type InputAudioTrack,
  type InputVideoTrack
} from 'mediabunny'
import { boxes } from '../boxes'
import { LENGTH, type Recording, type Run } from '../recording'

/** The id that Twitch's own website uses. */
const WEBSITE = 'kimne78kx3ncx6brgo4mv6wki5h1ko'
/** Twitch saves ten seconds at a time. */
const PART = 10
/** How long to wait until it has saved the moment when the stream was opened. */
const PATIENCE = 20_000

type Fetch = typeof fetch

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function ask(fetch: Fetch, query: string, variables: Record<string, string>) {
  const answer = await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': WEBSITE }, body: JSON.stringify({ query, variables }) })
  return (await answer.json()).data
}

async function text(fetch: Fetch, address: string): Promise<string> {
  const answer = await fetch(address)
  return answer.ok ? answer.text() : ''
}

/** The address of the saved broadcast in the quality of the recording. */
async function findList(fetch: Fetch, channel: string, height: number, codec: string): Promise<string | undefined> {
  const running = await ask(fetch, 'query($channel: String!) { user(login: $channel) { stream { archiveVideo { id } } } }', { channel })
  const id: string | undefined = running?.user?.stream?.archiveVideo?.id
  if (!id) return
  const allowed = await ask(
    fetch,
    'query($id: ID!) { videoPlaybackAccessToken(id: $id, params: { platform: "web", playerBackend: "mediaplayer", playerType: "site" }) { value signature } }',
    { id }
  )
  const token: { value: string; signature: string } | undefined = allowed?.videoPlaybackAccessToken
  if (!token) return
  const wishes = new URLSearchParams({ allow_source: 'true', sig: token.signature, token: token.value, supported_codecs: 'av1,h265,h264' })
  const all = await text(fetch, `https://usher.ttvnw.net/vod/${id}.m3u8?${wishes}`)
  const qualities = [...all.matchAll(/#EXT-X-STREAM-INF:(.*)\n(https:.*)/g)]
    .map(([, about = '', address]) => ({ address, about: about.toLowerCase() }))
    .filter(({ about }) => about.includes(`x${height},`))
  // Two of the same size have different codecs, such as avc1.64002A and avc1.4D402A.
  return (qualities.find(({ about }) => about.includes(codec.toLowerCase())) ?? qualities[0])?.address
}

interface Part {
  picture: InputVideoTrack
  sound: InputAudioTrack | null
  /** When its complete pictures start, by their marks. */
  complete: Map<string, number>
}

/** The end of a picture is different for all of them, but the same in every kind of file. */
function markOf(data: Uint8Array): string {
  let end = data.length
  while (data[end - 1] === 0) end--
  return data.subarray(Math.max(0, end - 64), end).join()
}

async function read(file: Blob): Promise<Part> {
  const input = new Input({ formats: [MP4, MPEG_TS], source: new BlobSource(file) })
  const [picture, sound] = [await input.getPrimaryVideoTrack(), await input.getPrimaryAudioTrack()]
  if (!picture) throw new Error('no picture in this part')
  const complete = new Map<string, number>()
  const sink = new EncodedPacketSink(picture)
  for (let packet = await sink.getFirstKeyPacket(); packet; packet = await sink.getNextKeyPacket(packet)) complete.set(markOf(packet.data), packet.timestamp)
  return { picture, sound, complete }
}

/** The saved broadcast. Every part is loaded once. */
class Saved {
  private readonly parts = new Map<string, Promise<Part>>()
  private start?: Promise<Blob>
  private addresses: string[] = []

  constructor(
    private readonly fetch: Fetch,
    private readonly list: string
  ) {}

  private async load(address: string): Promise<Blob> {
    const answer = await this.fetch(address)
    if (!answer.ok) throw new Error(`Twitch answers ${answer.status}`)
    return answer.blob()
  }

  /** Looks which parts there are now, and starts to load the last ones. */
  async refresh(count: number): Promise<void> {
    const list = await text(this.fetch, this.list)
    const start = list.match(/#EXT-X-MAP:URI="([^"]+)"/)?.[1]
    if (start) this.start ??= this.load(new URL(start, this.list).href)
    this.addresses = list.split('\n').flatMap((line) => (line && !line.startsWith('#') ? [new URL(line, this.list).href] : [])).slice(-count)
    for (const address of this.addresses) {
      if (this.parts.has(address)) continue
      const part = Promise.all([this.start ?? '', this.load(address)]).then((pieces) => read(new Blob(pieces)))
      part.catch(() => undefined)
      this.parts.set(address, part)
    }
  }

  /** The parts from the one with this picture backwards, and when the picture is in there. */
  async find(mark: string): Promise<{ before: Promise<Part>[]; at: number } | undefined> {
    for (let index = this.addresses.length - 1; index >= 0; index--) {
      const at = (await this.parts.get(this.addresses[index]!))?.complete.get(mark)
      if (at !== undefined) return { before: this.addresses.slice(0, index + 1).map((address) => this.parts.get(address)!), at }
    }
  }
}

/** The picture or the sound of all saved parts, and where it ends. */
interface Strand {
  tracks: (InputVideoTrack | InputAudioTrack)[]
  to: number
}

/** Puts packets of saved parts into one run, like the player would have given them to the recorder. */
async function toRun(strands: Strand[], type: string, from: number, shift: number): Promise<Run | undefined> {
  const file = new Output({ format: new Mp4OutputFormat({ fastStart: 'fragmented' }), target: new BufferTarget() })
  const work: (() => Promise<void>)[] = []
  for (const { tracks, to } of strands) {
    const [first] = tracks
    if (!first) continue
    const target = first.isVideoTrack() ? new EncodedVideoPacketSource((await first.getCodec())!) : new EncodedAudioPacketSource((await (first as InputAudioTrack).getCodec())!)
    if (target instanceof EncodedVideoPacketSource) file.addVideoTrack(target)
    else file.addAudioTrack(target)
    work.push(async () => {
      for (const track of tracks) {
        const decoderConfig = (await track.getDecoderConfig()) as VideoDecoderConfig & AudioDecoderConfig
        for await (const packet of new EncodedPacketSink(track).packets()) {
          if (packet.timestamp >= from - 0.0005 && packet.timestamp < to - 0.0005) await target.add(packet.clone({ timestamp: Math.max(0, packet.timestamp - from) }), { decoderConfig })
        }
      }
      target.close()
    })
  }
  if (!work.length) return
  await file.start()
  await Promise.all(work.map((copy) => copy()))
  await file.finalize()
  const data = new Uint8Array(file.target.buffer!)
  const description = boxes(new DataView(data.buffer)).find((box) => box.type === 'moov')
  if (!description) return
  const time = from + shift
  return { type, init: data.slice(0, description.end), offset: time, pieces: [{ time, data: data.subarray(description.end) }] }
}

/** The recording with the part from before it, or nothing if Twitch does not save this channel. It ends at `time`. */
export async function withEarlier(fetch: Fetch, channel: string, recording: Recording, time: number, signal: AbortSignal): Promise<Recording | undefined> {
  const kind = async (runs: Run[]): Promise<Input> => {
    const { init, pieces } = runs.at(-1)!
    return new Input({ formats: [MP4], source: new BlobSource(new Blob([init, ...pieces.map(({ data }) => data)])) })
  }
  const files = await Promise.all(recording.map(kind))
  const tracks = await Promise.all(files.map((file) => file.getPrimaryVideoTrack()))
  const index = tracks.findIndex(Boolean)
  const picture = tracks[index]
  // The last run has the quality that somebody watches now. Whatever was before it can be replaced.
  const run = recording[index]?.at(-1)
  const first = picture && (await new EncodedPacketSink(picture).getFirstKeyPacket())
  if (!run || !picture || !first) throw new Error('nothing recorded')
  const start = first.timestamp + run.offset
  const list = await findList(fetch, channel, picture.displayHeight, (await picture.getCodecParameterString()) ?? '')
  if (!list) return

  const saved = new Saved(fetch, list)
  const mark = markOf(first.data)
  const count = Math.ceil(LENGTH / PART) + 1
  const end = Date.now() + PATIENCE
  let found
  while (!signal.aborted) {
    await saved.refresh(count)
    found = await saved.find(mark)
    if (found || Date.now() > end) break
    await wait(1500)
  }
  if (!found) throw new Error('not in the saved broadcast')

  const parts = await Promise.all(found.before)
  /** From the clock of the saved broadcast to the one of the player. */
  const shift = start - found.at
  const complete = parts.flatMap((part) => [...part.complete.values()])
  const from = complete.findLast((at) => at + shift <= time - LENGTH) ?? complete[0]!
  if (from >= found.at) return recording
  const pictures = { tracks: parts.map((part) => part.picture), to: found.at }
  const sounds = parts.flatMap((part) => part.sound ?? [])
  const all = await Promise.all(
    recording.map(async (runs, i) => {
      if (i === index) {
        // Some streams have the sound in the same pieces.
        const sound = await files[i]!.getPrimaryAudioTrack()
        const next = sound && (await new EncodedPacketSink(sound).getFirstPacket())
        const strands = next ? [pictures, { tracks: sounds, to: next.timestamp + run.offset - shift }] : [pictures]
        return [await toRun(strands, run.type, from, shift), run]
      }
      // The sound may go on in the same run while the quality of the picture changes.
      const kept = runs.map((run) => ({ ...run, pieces: run.pieces.filter((piece) => piece.time >= start) })).filter(({ pieces }) => pieces.length)
      const next = kept[0]?.pieces[0]?.time ?? time
      return [await toRun([{ tracks: sounds, to: next - shift }], runs.at(-1)!.type, from, shift), ...kept]
    })
  )
  return all.map((runs) => runs.filter((run) => run !== undefined))
}
