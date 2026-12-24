/**
 * Runs on Twitch. A channel that bans somebody hides its chat from them, and its stream too if the
 * streamer wants that. People without an account still see both. So this puts in Twitch's own chat
 * and player the way those people get them: in frames without cookies, and with that without a login.
 * Nobody can write in there.
 */

/** The name of these frames. */
const NAME = 'serpents-guest'

// Twitch's notice has a button to ask for an unban. It moves below the chat and leaves out its big icon.
const AROUND = `
  .chat-room__content > :has(.banned-chat-overlay__halt) { flex: none !important; height: auto !important; max-height: 50% !important; }
  .chat-room__content > :has(.banned-chat-overlay__halt) > * { height: auto !important; }
  .chat-room__content :has(> .banned-chat-overlay__halt) { display: none !important; }
  .chat-room__content > iframe[name=${NAME}] { flex: 1 1 0; width: 100%; min-height: 0; border: 0; }
  .video-player > iframe[name=${NAME}] { position: absolute; z-index: 10; inset: 0; width: 100%; height: 100%; border: 0; background: #000; }`

// The page has a title for the chat already, and the box for messages needs a login. Rules of Twitch
// for these are important too, so they only lose against more exact ones.
const INSIDE = ':root :is(.consent-banner, .stream-chat-header, .chat-input, .snackbar-overlay__list) { display: none !important; }'

interface Place {
  box: Element
  /** The part of the box that comes after the frame. */
  before: Element | null
  title: string
  address: string
}

const findChatNotice = (): Element | null | undefined => document.querySelector('.banned-chat-overlay__halt')?.closest('.chat-room__content > *')

function chatOf(channel: string): Place | null {
  const notice = findChatNotice()
  if (!notice) return null
  const dark = notice.closest('[data-a-target=chat-theme-dark]') ? '&darkpopout' : ''
  return { box: notice.parentElement!, before: notice, title: 'Chat without your account', address: `https://www.twitch.tv/embed/${channel}/chat?parent=www.twitch.tv${dark}` }
}

function streamOf(channel: string): Place | null {
  const notice = document.querySelector('.video-player [data-a-target=player-overlay-content-gate]')
  // The player has such notices for other reasons too. When the chat is closed, only the number of sentences tells: a ban has two.
  if (!notice || !(findChatNotice() || notice.querySelectorAll('.content-overlay-gate__allow-pointers:not(:has(*))').length > 1)) return null
  return { box: notice.closest('.video-player')!, before: null, title: 'Stream without your account', address: `https://player.twitch.tv/?channel=${channel}&parent=www.twitch.tv` }
}

function look(): void {
  // Like /serpents or /popout/serpents/chat.
  const channel = /^\/(?:popout\/)?(\w+)(?:\/chat)?\/?$/.exec(location.pathname)?.[1]?.toLowerCase()
  const places = channel ? [chatOf(channel), streamOf(channel)].filter((place) => place !== null) : []
  const frames = [...document.querySelectorAll<HTMLIFrameElement>(`iframe[name=${NAME}]`)]
  const belongs = (frame: HTMLIFrameElement, { box, address }: Place): boolean => frame.parentElement === box && frame.src === address
  for (const frame of frames) {
    if (!places.some((place) => belongs(frame, place))) frame.remove()
  }
  for (const place of places) {
    if (frames.some((frame) => belongs(frame, place))) continue
    const frame = document.createElement('iframe')
    frame.setAttribute('credentialless', '')
    Object.assign(frame, { name: NAME, title: place.title, allow: 'autoplay; fullscreen; picture-in-picture', src: place.address })
    place.box.insertBefore(frame, place.before)
  }
}

const inside = window.name === NAME
if (inside || window === window.top) {
  const style = document.createElement('style')
  style.textContent = inside ? INSIDE : AROUND
  document.documentElement.append(style)
}
// Twitch changes the page without loading a new one.
if (window === window.top) setInterval(look, 1000)
