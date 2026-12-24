// The view for banned people on the real Twitch. Nobody is banned here, so this makes the page believe it: the server's
// answer for the stream is changed on its way, and the chat is told to show its own notice.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start, until } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS
const screen = (name) => { mkdirSync(shots, { recursive: true }); execFileSync('import', ['-window', 'root', join(shots, `guest-${name}.png`)]) }
const app = await start({ online: true })
await app.change({}); await sleep(2500)
// The real releases page, seen by the browser's own check for updates.
const about = await app.open('settings.html#about')
await about.evaluate(() => [...document.querySelectorAll('button')].find((b) => /check/i.test(b.textContent))?.click()); await sleep(3000)
console.log('UPDATE', await about.evaluate(() => document.querySelector('main').innerText.replace(/\s+/g, ' ').slice(0, 400)), JSON.stringify(await app.stored('local', 'update')))
await about.close()
const tab = await app.browser.newPage()
const said = []
tab.on('pageerror', (e) => said.push('error ' + e.message.slice(0, 200)))
await tab.evaluateOnNewDocument(() => {
  if (window !== window.top) return
  const real = window.fetch
  const change = (x) => {
    if (!x || typeof x !== 'object') return x
    for (const [k, v] of Object.entries(x)) {
      if (k === 'streamPlaybackAccessToken' && v?.value) {
        const token = JSON.parse(v.value)
        token.authorization = { ...token.authorization, forbidden: true, reason: 'CHANNEL_RESTRICTED_BANNED_USER' }
        v.value = JSON.stringify(token); v.authorization = { isForbidden: true, forbiddenReasonCode: 'CHANNEL_RESTRICTED_BANNED_USER', __typename: 'PlaybackAccessTokenAuthorization' }
        window.changedToken = (window.changedToken ?? 0) + 1
      } else change(v)
    }
    return x
  }
  window.fetch = async function (...a) {
    const r = await real.apply(this, a)
    if (!/gql\.twitch/.test(r.url)) return r
    const text = await r.text()
    return new Response(text.includes('streamPlaybackAccessToken') ? JSON.stringify(change(JSON.parse(text))) : text, { status: r.status, headers: r.headers })
  }
})
await tab.goto('https://www.twitch.tv/directory/all?sort=VIEWER_COUNT', { waitUntil: 'load' })
const path = await until(() => tab.evaluate(() => [...document.querySelectorAll('a[data-a-target="preview-card-image-link"]')][4]?.getAttribute('href')), 'a stream', 30)
console.log('channel', path)
await tab.goto(`https://www.twitch.tv${path}`, { waitUntil: 'load' }); await sleep(9000)
console.log('GATE', await tab.evaluate(() => { const g = document.querySelector('[data-a-target=player-overlay-content-gate]'); return JSON.stringify({ token: window.changedToken, gate: g?.innerText, html: g?.outerHTML.replace(/ class="[^"]*?(content-overlay[^"]*)"/g, ' class="$1"').replace(/<svg.*?<\/svg>/g, 'SVG').slice(0, 900), inPlayer: !!g?.closest('.video-player'), position: g && getComputedStyle(g.closest('.video-player')).position }) }))
await tab.evaluate(() => {
  const box = document.querySelector('.chat-room__content')
  let fiber = box[Object.keys(box).find((k) => k.startsWith('__reactFiber'))]
  while (fiber && !fiber.stateNode?.isCurrentUserBanned) fiber = fiber.return
  fiber.stateNode.isCurrentUserBanned = () => true
  fiber.stateNode.forceUpdate()
}).catch((e) => console.log('no component', e.message))
await sleep(12000)
await tab.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^(Proceed|Accept)$/.test(b.textContent.trim()))?.click()); await sleep(1500)
screen('1')
const look = async (label) => {
  console.log(label, 'PAGE', await tab.evaluate(() => { const h = (s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && [r.x, r.y, r.width, r.height].map(Math.round) }; return JSON.stringify({ chatBox: h('.chat-room__content'), chatFrame: h('.chat-room__content > iframe'), notice: h('.chat-room__content > :has(.banned-chat-overlay__halt)'), noticeText: document.querySelector('.chat-room__content > :has(.banned-chat-overlay__halt)')?.innerText, icon: h('.banned-chat-overlay__halt'), player: h('.video-player'), playerFrame: h('.video-player > iframe') }) }))
  for (const f of tab.frames().filter((f) => f.name() === 'serpents-guest')) console.log(label, 'FRAME', f.url(), JSON.stringify(await f.evaluate(() => { const v = document.querySelector('video'); const h = (s) => Math.round(document.querySelector(s)?.getBoundingClientRect().height ?? -1); return { lines: document.querySelectorAll('.chat-line__message').length, last: [...document.querySelectorAll('.chat-line__message')].at(-1)?.innerText.slice(0, 60), banner: h('.consent-banner'), header: h('.stream-chat-header'), input: h('.chat-input'), list: h('.chat-list--default'), login: /auth-token|login/.test(document.cookie), video: v && { time: v.currentTime, height: v.videoHeight, paused: v.paused, muted: v.muted, volume: v.volume }, stored: { ...localStorage }.volume } }).catch((e) => e.message)))
}
await look('first'); await sleep(8000); await look('later')
await tab.mouse.move(600, 500); await tab.mouse.move(620, 520); await sleep(700); screen('2')
const player = tab.frames().find((f) => f.name() === 'serpents-guest' && /player\./.test(f.url()))
if (player) {
  await sleep(15000)
  await player.evaluate(() => document.querySelector('[data-serpents=clip]').shadowRoot.querySelector('button').click()); await sleep(6000); screen('3-editor')
  await player.evaluate(() => [...document.querySelector('[data-serpents=clip-editor]').shadowRoot.querySelectorAll('button')].find((b) => b.textContent === 'Save clip').click()).catch((e) => console.log('clip', e.message)); await sleep(5000)
  const file = readdirSync(app.downloads).find((f) => f.endsWith('.mp4'))
  console.log('CLIP', file, file && spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,height,duration', '-of', 'compact=p=0:nk=1', join(app.downloads, file)]).stdout.toString().replace(/\n/g, ' + '))
}
// Theatre mode, then a normal page.
await tab.evaluate(() => document.activeElement?.blur())
await tab.keyboard.down('Alt'); await tab.keyboard.press('t'); await tab.keyboard.up('Alt'); await sleep(2500); screen('4-theatre'); await look('theatre')
await tab.evaluate(() => { const box = document.querySelector('.chat-room__content'); let fiber = box[Object.keys(box).find((k) => k.startsWith('__reactFiber'))]; while (fiber && !fiber.stateNode?.isCurrentUserBanned) fiber = fiber.return; fiber.stateNode.isCurrentUserBanned = () => false; fiber.stateNode.forceUpdate() }).catch((e) => console.log(e.message)); await sleep(3000)
await look('unbanned'); screen('5-unbanned')
for (const line of [...new Set(said)].slice(0, 12)) console.log('   ', line)
await app.stop(); process.exit(0)
