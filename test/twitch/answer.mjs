import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** How often somebody looked at the list of the saved broadcast. */
let looks = 0

/**
 * Answers requests like a small Twitch. It plays a stream of 24 seconds the way the real one does.
 * The channel "serpents" also saves its broadcasts, in parts of ten seconds. The second one is not
 * there yet when somebody looks for the first time.
 */
export function twitch(request, response) {
  const { headers: { host }, url } = request
  const { pathname } = new URL(url, `https://${host}`)
  const send = (name, type) => {
    response.setHeader('access-control-allow-origin', '*')
    response.setHeader('content-type', type)
    response.end(readFileSync(join(import.meta.dirname, name)))
    return true
  }
  if (host === 'assets.twitch.tv') return pathname.endsWith('.js') ? send('player.js', 'text/javascript') : send(pathname.slice(1), 'video/mp4')
  if (host === 'player.twitch.tv') return send('page.html', 'text/html')
  const say = (text) => {
    response.setHeader('access-control-allow-origin', '*')
    response.setHeader('access-control-allow-headers', '*')
    response.end(text)
    return true
  }
  if (host === 'gql.twitch.tv') {
    let body = ''
    request.on('data', (data) => (body += data))
    request.on('end', () => {
      const { variables = {} } = body ? JSON.parse(body) : {}
      if (variables.channel) say(JSON.stringify({ data: { user: { stream: { archiveVideo: variables.channel === 'serpents' ? { id: '1' } : null } } } }))
      else say(JSON.stringify({ data: { videoPlaybackAccessToken: { value: 'token', signature: 'signature' } } }))
    })
    return true
  }
  if (host === 'usher.ttvnw.net') {
    looks = 0
    return say(`#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=200000,RESOLUTION=426x240,CODECS="avc1.4D4015,mp4a.40.2",VIDEO="240p30"
https://saved.cloudfront.net/small/index-dvr.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=640x360,CODECS="avc1.4D401E,mp4a.40.2",VIDEO="360p30"
https://saved.cloudfront.net/360p30/index-dvr.m3u8
`)
  }
  if (host === 'saved.cloudfront.net') {
    if (pathname.endsWith('.ts')) return send(`saved-${pathname.slice(-4)}`, 'video/mp2t')
    return say(`#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10.000,\n0.ts\n${looks++ ? '#EXTINF:10.000,\n1.ts\n' : ''}`)
  }
  if (host !== 'www.twitch.tv') return false
  if (pathname.startsWith('/embed/')) return send('chat.html', 'text/html')
  // The way Twitch remembers people who are logged in.
  response.setHeader('set-cookie', 'login=secret; Domain=.twitch.tv; Path=/; Secure; SameSite=None')
  return send(pathname.startsWith('/banned') ? 'banned.html' : 'page.html', 'text/html')
}
