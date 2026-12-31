/**
 * Runs on Twitch before the page itself. Puts the recorder into the worker that
 * plays the stream, and a clip button on the player. Twitch's own button is
 * missing where the streamer switched clips off; this one does not ask Twitch.
 */
import { LOAD_EDITOR, MESSAGE, type ClipPage, type Message, type Recording } from './recording'

/** recorder.ts as text; build.mjs fills it in. */
declare const RECORDER: string

// The ad blocker replaces it later, and changes what is asked for.
const fetch = window.fetch.bind(window)
const players = new Set<Worker>()

/** The script of a worker with the recorder in front of it, or nothing if it plays no video. */
function withRecorder(address: string): string | undefined {
  if (!address.startsWith('blob:')) return
  const request = new XMLHttpRequest()
  request.open('GET', address, false)
  request.send()
  const script = request.responseText
  if (/wasm-?worker/i.test(script)) return URL.createObjectURL(new Blob(['try {', RECORDER, '} catch {}\n', script], { type: 'text/javascript' }))
}

const BrowserWorker = window.Worker
window.Worker = class Worker extends BrowserWorker {
  constructor(address: string | URL, options?: WorkerOptions) {
    let changed: string | undefined
    try {
      changed = withRecorder(String(address))
    } catch {
      // Then this stream plays without a recording.
    }
    super(changed ?? address, options)
    if (!changed) return
    URL.revokeObjectURL(changed)
    players.add(this)
  }

  override terminate(): void {
    players.delete(this)
    super.terminate()
  }
}

function ask(player: Worker, time: number): Promise<Recording> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = ({ data }: MessageEvent<Recording>) => resolve(data)
    setTimeout(resolve, 3000, [])
    player.postMessage({ [MESSAGE]: { type: 'take', time } satisfies Message }, [port2])
  })
}

/** The channel of this page. Players on other pages have it in their address. */
function channelHere(): string | undefined {
  const [first = '', second] = location.pathname.split('/').filter(Boolean)
  const name = new URLSearchParams(location.search).get('channel') ?? (first === 'moderator' ? second : first)
  if (name && !/^(videos|directory)$|\W/.test(name)) return name
}

/** "Name of the channel 2026-12-24 21.45.10" */
function nameNow(): string {
  // Recordings are at /videos/<number> and have the channel in the title.
  const channel = channelHere() ?? document.title.match(/ - (\S+) on Twitch$/)?.[1]
  const now = new Date()
  const two = (value: number): string => String(value).padStart(2, '0')
  const date = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('-')
  return `${(channel ?? 'Twitch').replace(/[^\w-]/g, '')} ${date} ${[now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join('.')}`
}

async function openEditor(stream: HTMLVideoElement): Promise<void> {
  const time = stream.currentTime
  const name = nameNow()
  const recordings = await Promise.all([...players].map((player) => ask(player, time)))
  // Only live streams have no end.
  const channel = stream.duration === Infinity ? channelHere() : undefined
  const handover = { recording: recordings.find((tracks) => tracks.length) ?? [], time, name, channel, fetch, stream }
  const page = window as ClipPage
  if (page.openSerpentsClip) return page.openSerpentsClip(handover)
  page.serpentsClip = handover
  document.dispatchEvent(new CustomEvent(LOAD_EDITOR))
}

const LABEL = 'Save a clip'
const BUTTON = `
  <style>
    :host { display: inline-flex; }
    button {
      display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 4px;
      background: none; color: #fff; cursor: pointer;
    }
    button:hover { background: rgb(255 255 255 / .16); }
    button:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
    svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  </style>
  <button type="button" title="${LABEL}" aria-label="${LABEL}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.6 7.6 20 17M8.6 16.4 20 7"/></svg>
  </button>`

function addButton(controls: Element): void {
  const host = document.createElement('span')
  host.dataset.serpents = 'clip'
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = BUTTON
  root.querySelector('button')!.addEventListener('click', () => {
    const stream = host.closest('.video-player')?.querySelector('video') ?? document.querySelector('video')
    if (stream) void openEditor(stream)
  })
  controls.prepend(host)
}

// Twitch builds its player anew now and then, so this looks again every second.
setInterval(() => {
  for (const controls of document.querySelectorAll('.player-controls__right-control-group')) {
    if (!controls.querySelector('[data-serpents]')) addButton(controls)
  }
  const stream = document.querySelector<HTMLVideoElement>('.video-player video')
  if (!stream) return
  for (const player of players) player.postMessage({ [MESSAGE]: { type: 'time', time: stream.currentTime } satisfies Message })
}, 1000)
