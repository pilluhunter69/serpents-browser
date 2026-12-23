/**
 * Runs in the worker of Twitch's player, before the player itself (player.ts
 * puts it there). The player hands video and sound to the browser in pieces,
 * and the browser never gives them back. So this keeps a copy of the last ones.
 * Nothing is copied while no stream plays.
 */
import { boxes, startOf, timescales } from './boxes'
import { LENGTH, MESSAGE, type Message, type Piece, type Recording, type Run } from './recording'

/** A clip can only start where a complete picture is, which can be a bit earlier. */
const SPARE = 6
/** For videos that the player loads far ahead. */
const MOST_BYTES = 300_000_000

interface Track {
  source: MediaSource
  type: string
  init?: Uint8Array<ArrayBuffer>
  scales: Map<number, number>
  runs: Run[]
  bytes: number
}

const tracks = new Map<SourceBuffer, Track>()
let playhead = Infinity

const equal = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i])

function drop(track: Track, from: 'start' | 'end', gone: (piece: Piece) => boolean): void {
  while (track.runs.length) {
    const run = track.runs.at(from === 'start' ? 0 : -1)!
    const piece = run.pieces.at(from === 'start' ? 0 : -1)
    if (piece && !gone(piece)) return
    if (piece) track.bytes -= piece.data.length
    if (from === 'start') run.pieces.shift()
    else run.pieces.pop()
    if (!run.pieces.length) track.runs.splice(from === 'start' ? 0 : -1, 1)
  }
}

function forgetOld(): void {
  for (const [buffer, track] of tracks) {
    if (track.source.readyState === 'closed') {
      tracks.delete(buffer)
      continue
    }
    const newest = track.runs.at(-1)?.pieces.at(-1)?.time ?? 0
    const limit = Math.min(playhead, newest) - LENGTH - SPARE
    drop(track, 'start', (piece) => piece.time < limit || track.bytes > MOST_BYTES)
  }
}

function keep(track: Track, offset: number, data: Uint8Array<ArrayBuffer>): void {
  const view = new DataView(data.buffer)
  let start = 0
  let time: number | undefined
  for (const box of boxes(view)) {
    if (box.type === 'moov') {
      const init = data.slice(0, box.end)
      if (!track.init || !equal(track.init, init)) {
        track.init = init
        track.scales = timescales(view, box)
      }
      start = box.end
    } else if (box.type === 'moof') {
      time = startOf(view, box, track.scales)
      break
    }
  }
  if (!track.init || start === data.length) return
  if (time !== undefined) {
    time += offset
    // After a jump back, or when the quality changes, the player starts over from there.
    drop(track, 'end', (piece) => piece.time >= time!)
  } else {
    // The rest of the piece before it.
    time = track.runs.at(-1)?.pieces.at(-1)?.time
    if (time === undefined) return
  }
  let run = track.runs.at(-1)
  if (!run || run.init !== track.init || run.offset !== offset || run.type !== track.type) {
    run = { type: track.type, init: track.init, offset, pieces: [] }
    track.runs.push(run)
  }
  const piece = data.subarray(start)
  run.pieces.push({ time, data: piece })
  track.bytes += piece.length
}

const { addSourceBuffer } = MediaSource.prototype
MediaSource.prototype.addSourceBuffer = function (type) {
  const buffer = addSourceBuffer.call(this, type)
  forgetOld()
  tracks.set(buffer, { source: this, type, scales: new Map(), runs: [], bytes: 0 })
  return buffer
}

const { appendBuffer, changeType } = SourceBuffer.prototype
SourceBuffer.prototype.changeType = function (type) {
  const track = tracks.get(this)
  if (track) track.type = type
  return changeType.call(this, type)
}
SourceBuffer.prototype.appendBuffer = function (data) {
  const track = tracks.get(this)
  try {
    const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data)
    if (track) keep(track, this.timestampOffset, bytes.slice())
  } catch {
    // Whatever is wrong with a piece, the player has to go on.
  }
  return appendBuffer.call(this, data)
}

/** Everything of the stream that is at this time right now. */
function recordingAt(time: number): Recording {
  const bySource = Map.groupBy(tracks.values(), (track) => track.source)
  for (const list of [...bySource.values()].reverse()) {
    const runs = list.map((track) => track.runs).filter((runs) => runs.length)
    if (runs.some((runs) => runs[0]!.pieces[0]!.time <= time && runs.at(-1)!.pieces.at(-1)!.time >= time - 1)) return runs
  }
  return []
}

// This listener is the first one, so the player does not notice these messages.
self.addEventListener('message', (event: MessageEvent) => {
  const message: Message | undefined = event.data?.[MESSAGE]
  if (!message) return
  event.stopImmediatePropagation()
  playhead = message.time
  forgetOld()
  if (message.type === 'take') event.ports[0]?.postMessage(recordingAt(message.time))
})
