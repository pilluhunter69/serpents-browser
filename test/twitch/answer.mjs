import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Answers requests like a small Twitch. It plays a stream of 24 seconds the way the real one does. */
export function twitch({ headers: { host }, url }, response) {
  const { pathname } = new URL(url, `https://${host}`)
  const send = (name, type) => {
    response.setHeader('access-control-allow-origin', '*')
    response.setHeader('content-type', type)
    response.end(readFileSync(join(import.meta.dirname, name)))
    return true
  }
  if (host === 'assets.twitch.tv') return pathname.endsWith('.js') ? send('player.js', 'text/javascript') : send(pathname.slice(1), 'video/mp4')
  if (host === 'player.twitch.tv') return send('page.html', 'text/html')
  if (host !== 'www.twitch.tv') return false
  if (pathname.startsWith('/embed/')) return send('chat.html', 'text/html')
  // The way Twitch remembers people who are logged in.
  response.setHeader('set-cookie', 'login=secret; Domain=.twitch.tv; Path=/; Secure; SameSite=None')
  return send(pathname.startsWith('/banned') ? 'banned.html' : 'page.html', 'text/html')
}
