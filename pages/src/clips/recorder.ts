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
  /** Where the last piece ends. */
  end: number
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

/**
 * After a stutter or a break, the player empties its buffers, goes on with what is live
 * then, and counts from zero again. This moves everything before that back, so that it ends there.
 */
function startOver({ source }: Track, time: number): void {
  const together = [...tracks.values()].filter((track) => track.source === source && track.runs.length)
  // Picture and sound do not end at the same moment. The player stops where the first one does.
  const move = time - Math.min(...together.map(({ end }) => end))
  for (const track of together) {
    track.end += move
    for (const run of track.runs) {
      run.offset += move
      for (const piece of run.pieces) piece.time += move
    }
  }
}

/** Where the part of a buffer ends that has this time in it or next to it. */
function endAt(time: number, buffered: TimeRanges): number | undefined {
  for (let i = 0; i < buffered.length; i++) if (time > buffered.start(i) - 0.5 && time < buffered.end(i) + 0.5) return buffered.end(i)
}

function keep(track: Track, offset: number, data: Uint8Array<ArrayBuffer>, buffered: TimeRanges): void {
  const view = new DataView(data.buffer)
  let start = 0
  let time: number | undefined
  let hole = false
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
  const last = track.runs.at(-1)?.pieces.at(-1)?.time
  if (time !== undefined) {
    time += offset
    // Only live streams have no end. In a recording this means that somebody jumped back.
    hole = last !== undefined && time < last - 1 && endAt(time, buffered) === undefined && track.source.duration === Infinity
    if (hole) startOver(track, time)
    // After a jump back, or when the quality changes, the player goes on from there.
    drop(track, 'end', (piece) => piece.time >= time!)
  } else {
    // The rest of the piece before it.
    if (last === undefined) return
    time = last
  }
  let run = track.runs.at(-1)
  if (!run || run.init !== track.init || run.offset !== offset || run.type !== track.type) {
    run = { type: track.type, init: track.init, offset, pieces: [], hole }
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
  const track: Track = { source: this, type, scales: new Map(), runs: [], bytes: 0, end: 0 }
  tracks.set(buffer, track)
  buffer.addEventListener('updateend', () => {
    // Buffers that the player threw away cannot be asked anymore.
    if (![...this.sourceBuffers].includes(buffer)) return
    const last = track.runs.at(-1)?.pieces.at(-1)
    track.end = (last && endAt(last.time, buffer.buffered)) ?? track.end
  })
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
    if (track) keep(track, this.timestampOffset, bytes.slice(), this.buffered)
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
