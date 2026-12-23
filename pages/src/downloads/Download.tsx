import { useEffect, useRef, useState } from 'preact/hooks'
import { HELPER } from '../lib/helper'
import { getPref, PREFS } from '../lib/chromium'

/** What the helper reports, see helper/download.go. */
interface Report {
  state: 'missing' | 'installing' | 'found' | 'searching' | 'downloading' | 'finishing' | 'saved' | 'failed'
  reason?: string
  done?: number
  total?: number
  name?: string
  part?: 'sound'
}

type Kind = 'video' | 'sound'
const KINDS: { value: Kind; name: string; hint: string }[] = [
  { value: 'video', name: 'Video', hint: 'MP4' },
  { value: 'sound', name: 'Only the sound', hint: 'MP3' }
]

const wanted = new URLSearchParams(location.search)
const address = wanted.get('address') ?? ''

/** yt-dlp explains problems at length, with links for its developers. */
const shorten = (reason: string): string => reason.replace(/^\[[^\]]+\] (\S+: )?/, '').replace(/;? (please report this issue|Use --cookies|See\s+http|\(caused by).*$/is, '')

function describe({ state, done, total, part }: Report, kind: Kind): string {
  if (state === 'searching') return 'Looking at the page'
  if (state === 'finishing') return 'Finishing'
  const what = part === 'sound' || kind === 'sound' ? 'the sound' : 'the video'
  return `Downloading ${what}${done && total ? `, ${Math.floor((done / total) * 100)}%` : ''}`
}

export function Download() {
  const helper = useRef<chrome.runtime.Port>()
  const [report, setReport] = useState<Report | null>(null)
  const [title, setTitle] = useState(wanted.get('title') || address)
  const [kind, setKind] = useState<Kind>('video')

  function connect(): chrome.runtime.Port {
    if (helper.current) return helper.current
    const port = chrome.runtime.connectNative(HELPER)
    helper.current = port
    port.onMessage.addListener((message: Report) => {
      if (message.state === 'downloading' && message.name) setTitle(message.name)
      setReport(message)
    })
    port.onDisconnect.addListener(() => {
      helper.current = undefined
      setReport({ state: 'failed', reason: chrome.runtime.lastError?.message ?? 'The helper of the browser stopped' })
    })
    return port
  }
  const ask = (type: string): void => connect().postMessage({ type })
  const start = async (): Promise<void> => connect().postMessage({ type: 'download', address, kind, folder: (await getPref<string>(PREFS.downloadFolder)) ?? '' })

  useEffect(() => ask('find-downloader'), [])

  if (!report) return null
  const { state } = report
  const button = (name: string, action: () => void, primary = false) => (
    <button class={primary ? 'btn primary' : 'btn'} onClick={action}>
      {name}
    </button>
  )
  return (
    <main class="download">
      <h1>{state === 'saved' ? 'Done' : 'Download'}</h1>
      <p class="title">{state === 'saved' ? report.name : title}</p>

      {state === 'missing' && (
        <p class="hint">
          This needs yt-dlp, a free open-source program. Windows installs it together with FFmpeg and Deno, which it uses. That is a few hundred MB. You find them later under
          installed apps.
        </p>
      )}
      {state === 'installing' && <p class="hint">Windows is installing yt-dlp. This can take a few minutes.</p>}
      {state === 'found' && (
        <>
          <div class="kinds" role="radiogroup" aria-label="What to save">
            {KINDS.map(({ value, name, hint }) => (
              <label key={value}>
                <input type="radio" name="kind" checked={kind === value} onChange={() => setKind(value)} />
                {name} <span>{hint}</span>
              </label>
            ))}
          </div>
          <p class="hint">Only save what you are allowed to, for example your own videos.</p>
        </>
      )}
      {(state === 'searching' || state === 'downloading' || state === 'finishing') && (
        <>
          <p class="hint">{describe(report, kind)}</p>
          <progress {...(report.done && report.total ? { value: report.done, max: report.total } : {})} aria-label="Progress" />
        </>
      )}
      {state === 'installing' && <progress aria-label="Progress" />}
      {state === 'saved' && <p class="hint">It is in your folder for downloads.</p>}
      {state === 'failed' && (
        <p class="error" role="alert">
          {shorten(report.reason ?? 'It did not work.')}
        </p>
      )}

      <footer>
        {state === 'missing' && button('Install yt-dlp', () => ask('install-downloader'), true)}
        {state === 'found' && button('Download', () => void start(), true)}
        {state === 'saved' && button('Show in folder', () => ask('show-file'), true)}
        {state === 'failed' && (
          <>
            {button('Try again', () => ask('find-downloader'), true)}
            {button('Update yt-dlp', () => ask('update-downloader'))}
          </>
        )}
        {button(state === 'saved' ? 'Close' : 'Cancel', () => window.close())}
      </footer>
    </main>
  )
}
