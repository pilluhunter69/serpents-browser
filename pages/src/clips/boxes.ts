/** Reads the outer structure of MP4 data: named boxes, some of which contain others. */
export interface Box {
  type: string
  start: number
  /** Where the content starts. */
  body: number
  end: number
}

export function* boxes(view: DataView, start = 0, end = view.byteLength): Generator<Box> {
  while (start + 8 <= end) {
    const size = view.getUint32(start)
    const type = String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + start + 4, 4))
    // 1 means that a longer number follows, 0 that the box goes on until the end.
    const next = size === 0 ? end : start + (size === 1 ? Number(view.getBigUint64(start + 8)) : size)
    if (next < start + 8) return
    yield { type, start, body: start + (size === 1 ? 16 : 8), end: Math.min(next, end) }
    start = next
  }
}

/** The first box at a path such as trak > mdia > mdhd. */
function find(view: DataView, inside: Box, ...path: string[]): Box | undefined {
  let box: Box | undefined = inside
  for (const type of path) {
    if (!box) return
    box = boxes(view, box.body, box.end).find((child) => child.type === type)
  }
  return box
}

/** Ticks per second of every track in a moov box. */
export function timescales(view: DataView, moov: Box): Map<number, number> {
  const result = new Map<number, number>()
  for (const track of boxes(view, moov.body, moov.end)) {
    if (track.type !== 'trak') continue
    const [header, media] = [find(view, track, 'tkhd'), find(view, track, 'mdia', 'mdhd')]
    if (!header || !media) continue
    // Both start with a version and two dates, which are longer in version 1.
    const afterDates = ({ body }: Box): number => body + (view.getUint8(body) === 1 ? 20 : 12)
    result.set(view.getUint32(afterDates(header)), view.getUint32(afterDates(media)))
  }
  return result
}

/** When a moof box starts, in seconds. */
export function startOf(view: DataView, moof: Box, scales: Map<number, number>): number | undefined {
  const [header, time] = [find(view, moof, 'traf', 'tfhd'), find(view, moof, 'traf', 'tfdt')]
  const scale = header && scales.get(view.getUint32(header.body + 4))
  if (!time || !scale) return
  const at = time.body + 4
  return (view.getUint8(time.body) === 1 ? Number(view.getBigUint64(at)) : view.getUint32(at)) / scale
}
