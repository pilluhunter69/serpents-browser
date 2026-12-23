import { useEffect, useRef, useState } from 'preact/hooks'
import { SAVE_CLIP, type Clip, type Handover } from '../recording'
import { Material } from './material'
import { preview } from './preview'
import { Trimmer } from './Trimmer'

/** Discord takes files up to 20 MB without Nitro (since August 2026). */
const DISCORD = 20_000_000
/** Room for what the picture encoder gets wrong. */
const AIM = 18_800_000
const SHORTEST = 1
const USUAL = 30

type Size = 'full' | 'discord'
interface Range {
  from: number
  to: number
}

const megabytes = (bytes: number): string => `${Math.max(1, Math.round(bytes / 1_000_000))} MB`
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

function download(file: Blob, name: string): void {
  const address = URL.createObjectURL(file)
  document.dispatchEvent(new CustomEvent<Clip>(SAVE_CLIP, { detail: { address, name } }))
  setTimeout(() => URL.revokeObjectURL(address), 60_000)
}

export function Editor({ handover: { recording, time, name, stream }, onClose }: { handover: Handover; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const work = useRef<AbortController>(null)
  const [material, setMaterial] = useState<Material>()
  const [range, setRange] = useState<Range>({ from: 0, to: 0 })
  const [now, setNow] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [size, setSize] = useState<Size>('full')
  const [progress, setProgress] = useState<number>()
  const [problem, setProblem] = useState('')

  /** Zero in the editor, on the clock of the player. */
  const begin = material?.starts[0] ?? 0
  const length = time - begin

  useEffect(() => {
    dialog.current?.showModal()
    dialog.current?.focus()
    const { muted, volume } = stream
    stream.muted = true
    void Material.read(recording)
      .then(async (found) => {
        const first = found.starts[0]
        if (first === undefined || time - first < SHORTEST) throw new Error('nothing recorded')
        const latest = found.starts.findLast((start) => start <= time - USUAL) ?? first
        setMaterial(found)
        setRange({ from: latest - first, to: time - first })
        Object.assign(video.current!, { muted, volume })
        await preview(video.current!, recording, first)
        video.current!.currentTime = latest - first
        await video.current!.play()
      })
      .catch(() => setProblem('There is nothing to save yet. Let the stream play for a few seconds, then try again.'))
    return () => {
      stream.muted = muted
      work.current?.abort()
    }
  }, [])

  // Plays the chosen part again and again.
  useEffect(() => {
    let frame = requestAnimationFrame(function follow() {
      const player = video.current
      if (player && material) {
        if (!player.paused && player.currentTime >= range.to - 0.03) player.currentTime = range.from
        setNow(player.currentTime)
      }
      frame = requestAnimationFrame(follow)
    })
    return () => cancelAnimationFrame(frame)
  }, [material, range])

  const seek = (to: number): void => {
    video.current!.currentTime = to
  }
  const setFrom = (wanted: number): void => {
    const possible = material!.starts.map((start) => start - begin).filter((start) => start <= range.to - SHORTEST)
    const from = possible.reduce((best, start) => (Math.abs(start - wanted) < Math.abs(best - wanted) ? start : best), 0)
    if (from === range.from) return
    setRange({ ...range, from })
    seek(from)
  }
  const setTo = (wanted: number): void => {
    const to = Math.min(length, Math.max(range.from + SHORTEST, wanted))
    setRange({ ...range, to })
    seek(Math.max(range.from, to - 0.1))
  }

  const [from, to] = [begin + range.from, begin + range.to]
  const original = material ? material.size(from, to) : 0
  const { height, same } = material ? material.height(from, to) : { height: 0, same: true }
  const smaller = original > DISCORD
  const chosen: Size = smaller ? size : 'full'
  const details = `${height}p, ${megabytes(original)}`

  async function save(): Promise<void> {
    if (!material) return
    const { signal } = (work.current = new AbortController())
    const task = { progress: setProgress, signal }
    setProblem('')
    setProgress(0)
    video.current?.pause()
    try {
      let file: Blob
      if (chosen === 'full') {
        file = same ? await material.cut(from, to) : await material.convert(from, to, { height, fps: 60, rate: 8_000_000 }, task)
      } else {
        const rate = material.pictureRate(from, to, AIM)
        // Fast games look better with all pictures, if there is room for them.
        const goal = { height: Math.min(720, height), fps: rate > 4_000_000 ? 60 : 30 }
        file = await material.convert(from, to, { ...goal, rate }, task)
        if (file.size > DISCORD) file = await material.convert(from, to, { ...goal, rate: (rate * AIM * 0.93) / file.size }, task)
      }
      download(file, name)
      onClose()
    } catch (error) {
      console.error(error)
      setProgress(undefined)
      if (!signal.aborted) setProblem('This clip could not be saved. Try a different part of it.')
    }
  }

  const busy = progress !== undefined
  return (
    <dialog ref={dialog} aria-labelledby="title" tabIndex={-1} onClose={onClose}>
      <header>
        <h2 id="title">Save a clip</h2>
        <button class="icon-button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      <video ref={video} hidden={!material} playsInline onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      {material && (
        <>
          <div class="cutting" inert={busy}>
            <button class="icon-button" aria-label={playing ? 'Pause' : 'Play'} onClick={() => void (playing ? video.current?.pause() : video.current?.play())}>
              <svg class="solid" viewBox="0 0 24 24" aria-hidden="true">
                <path d={playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M7.5 4.5v15l12-7.5z'} />
              </svg>
            </button>
            <Trimmer length={length} {...range} now={now} onFrom={setFrom} onTo={setTo} onSeek={seek} />
            <output aria-label="Length of the clip">{clock(range.to - range.from)}</output>
          </div>
        </>
      )}
      {problem && (
        <p class="problem" role="alert">
          {problem}
        </p>
      )}
      {material && (
        <footer class={smaller ? 'choice' : undefined}>
          {busy && <progress value={progress} aria-label="Saving" />}
          {!busy && !smaller && <small>{details}</small>}
          {!busy && smaller && (
            <div class="sizes" role="radiogroup" aria-label="Quality">
              <label>
                <input type="radio" name="size" checked={chosen === 'full'} onChange={() => setSize('full')} />
                <span>Full quality</span>
                <small>{details}</small>
              </label>
              <label>
                <input type="radio" name="size" checked={chosen === 'discord'} onChange={() => setSize('discord')} />
                <span>Small enough for Discord</span>
                <small>{Math.min(720, height)}p, up to 20 MB</small>
              </label>
            </div>
          )}
          {busy ? (
            <button class="button" onClick={() => work.current?.abort()}>
              Cancel
            </button>
          ) : (
            <button class="button primary" onClick={() => void save()}>
              Save clip
            </button>
          )}
        </footer>
      )}
    </dialog>
  )
}
