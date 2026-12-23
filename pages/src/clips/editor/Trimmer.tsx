import type { JSX } from 'preact'

interface Props {
  /** Length of the recording in seconds. */
  length: number
  from: number
  to: number
  now: number
  onFrom: (time: number) => void
  onTo: (time: number) => void
  onSeek: (time: number) => void
}

const inWords = (seconds: number): string => `${seconds.toFixed(1)} seconds`

/** The bar with two ends to drag. A click in between jumps there. */
export function Trimmer({ length, from, to, now, onFrom, onTo, onSeek }: Props) {
  const end = (label: string, value: number, change: (time: number) => void) => (
    <input
      type="range"
      aria-label={label}
      aria-valuetext={inWords(value)}
      min={0}
      max={length}
      step={0.1}
      value={value}
      onInput={(event) => {
        change(Number(event.currentTarget.value))
        // What was chosen can differ from where the mouse is.
        event.currentTarget.value = String(value)
      }}
    />
  )
  const jump = (event: JSX.TargetedPointerEvent<HTMLDivElement>): void => {
    if (event.target instanceof HTMLInputElement) return
    const { left, width } = event.currentTarget.getBoundingClientRect()
    onSeek(Math.min(to, Math.max(from, ((event.clientX - left) / width) * length)))
  }
  return (
    <div class="trimmer" style={{ '--from': from / length, '--to': to / length, '--now': now / length }} onPointerDown={jump}>
      <span class="chosen" />
      <span class="now" />
      {end('Start of the clip', from, onFrom)}
      {end('End of the clip', to, onTo)}
    </div>
  )
}
