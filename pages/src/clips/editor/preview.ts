import type { Recording } from '../recording'

const PART = 4_000_000

const once = (target: EventTarget, event: string): Promise<void> => new Promise((resolve) => target.addEventListener(event, () => resolve(), { once: true }))

async function append(buffer: SourceBuffer, data: ArrayBuffer): Promise<void> {
  const done = once(buffer, 'updateend')
  buffer.appendBuffer(data)
  await done
}

/** Plays a recording in a video element, the same way the player of the stream does. Zero is where `begin` was. */
export async function preview(video: HTMLVideoElement, recording: Recording, begin: number): Promise<void> {
  const source = new MediaSource()
  const address = URL.createObjectURL(source)
  video.src = address
  await once(source, 'sourceopen')
  URL.revokeObjectURL(address)
  const buffers = recording.map((runs) => source.addSourceBuffer(runs[0]!.type))
  await Promise.all(
    buffers.map(async (buffer, index) => {
      for (const { type, init, offset, pieces } of recording[index]!) {
        buffer.changeType(type)
        buffer.timestampOffset = offset - begin
        await append(buffer, init.slice().buffer)
        const all = await new Blob(pieces.map(({ data }) => data)).arrayBuffer()
        for (let at = 0; at < all.byteLength; at += PART) await append(buffer, all.slice(at, at + PART))
      }
    })
  )
  if (source.readyState === 'open') source.endOfStream()
}
