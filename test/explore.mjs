// Can Twitch's own chat and player run in frames without cookies? And how does the page tell people that they are banned?
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start, until } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS
const screen = (name) => { mkdirSync(shots, { recursive: true }); execFileSync('import', ['-window', 'root', join(shots, `banned-${name}.png`)]) }
const app = await start({ online: true })
await app.change({})
await sleep(2500)
const tab = await app.browser.newPage()
await tab.goto('https://www.twitch.tv/directory/all?sort=VIEWER_COUNT', { waitUntil: 'load' })
const path = await until(() => tab.evaluate(() => [...document.querySelectorAll('a[data-a-target="preview-card-image-link"]')][3]?.getAttribute('href')), 'a stream', 30)
const channel = path.slice(1)
console.log('channel', channel)
for (const url of [`https://www.twitch.tv/${channel}`, `https://www.twitch.tv/popout/${channel}/chat`, `https://www.twitch.tv/popout/${channel}/chat?popout=`, `https://www.twitch.tv/embed/${channel}/chat?parent=www.twitch.tv&darkpopout`, `https://player.twitch.tv/?channel=${channel}&parent=www.twitch.tv`]) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36' }, redirect: 'manual' })
  console.log('HEADERS', r.status, url, JSON.stringify(Object.fromEntries([...r.headers].filter(([k]) => /frame|policy|cookie|location|cross/.test(k)))).slice(0, 1500))
}
const scripts = new Set()
tab.on('response', (r) => /\.js(\?|$)/.test(r.url()) && scripts.add(r.url()))
await tab.goto(`https://www.twitch.tv/${channel}`, { waitUntil: 'load' })
await sleep(6000)
await tab.evaluate(() => { document.cookie = 'marker=outside; path=/; domain=.twitch.tv'; localStorage.setItem('marker', 'outside') })
console.log('DOM', await tab.evaluate(() => {
  const tree = (e, d) => !e || d < 0 ? '' : `<${e.tagName.toLowerCase()} class="${(e.getAttribute('class') ?? '').slice(0, 90)}"${[...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => ` ${a.name}="${a.value.slice(0, 40)}"`).join('')}>` + [...e.children].slice(0, 6).map((c) => '\n' + '  '.repeat(6 - d) + tree(c, d - 1)).join('')
  const chat = document.querySelector('.chat-room__content'), player = document.querySelector('[data-a-target="video-player"]')
  return 'CHAT ' + tree(chat?.parentElement, 5) + '\nPLAYER parent ' + tree(player?.parentElement, 1) + '\nPLAYER ' + tree(player, 4)
}))
screen('1-page')
// Webpack's list of all scripts, to find the parts about bans.
const files = await tab.evaluate(() => {
  const name = Object.keys(window).find((k) => /^webpackChunk/.test(k)); let req
  window[name].push([[Symbol('x')], {}, (r) => (req = r)])
  const ids = new Set([...req.u.toString().matchAll(/(\d+):"/g)].map((m) => m[1]))
  return [...ids].map((id) => req.p + req.u(Number(id)))
}).catch((e) => (console.log('no list', e.message), []))
console.log('files', files.length, files.slice(0, 5))
const all = [...new Set([...scripts, ...files])].filter((u) => /assets\.twitch\.tv|static\.twitchcdn/.test(u))
const keys = ['banned-user-message', 'request-unban-link', 'cooldown-text', 'banned-chat-overlay', 'player-overlay-content-gate', 'content-overlay-gate', 'BANNED_FROM', 'isBannedFrom', 'ChatRoomBanStatus', 'user_banned', 'USER_BANNED', 'unauthorized_entitlements', 'banned from']
const found = {}
for (let i = 0; i < all.length; i += 12) {
  await Promise.all(all.slice(i, i + 12).map(async (u) => {
    const text = await fetch(u).then((r) => r.text(), () => '')
    for (const key of keys) for (let at = text.indexOf(key), n = 0; at >= 0 && n < 3; at = text.indexOf(key, at + 400), n++) (found[key] ??= []).push(`${u.split('/').pop().slice(0, 70)}: ${text.slice(Math.max(0, at - 260), at + 260).replace(/\s+/g, ' ')}`)
  }))
}
for (const key of keys) { console.log('KEY', key, found[key]?.length ?? 0); for (const line of (found[key] ?? []).slice(0, 7)) console.log('   ', line) }
// The frames.
const put = (html) => tab.evaluate((html) => { document.querySelector('#trial')?.remove(); const box = document.createElement('div'); box.id = 'trial'; box.style.cssText = 'position:fixed;inset:60px 20px 20px 20px;z-index:99999;display:flex;gap:10px;background:#000'; box.innerHTML = html; document.body.append(box) }, html)
const frame = (src, style) => `<iframe credentialless allow="autoplay; fullscreen; encrypted-media; picture-in-picture" src="${src}" style="border:0;${style}"></iframe>`
await tab.evaluate(() => document.querySelectorAll('video').forEach((v) => v.pause()))
await put(frame(`https://player.twitch.tv/?channel=${channel}&parent=www.twitch.tv`, 'flex:1') + frame(`https://www.twitch.tv/embed/${channel}/chat?parent=www.twitch.tv&darkpopout`, 'width:340px') + frame(`https://www.twitch.tv/popout/${channel}/chat?popout=`, 'width:340px'))
await sleep(15000)
screen('2-frames')
for (const f of tab.frames().filter((f) => f !== tab.mainFrame())) {
  console.log('FRAME', f.url().slice(0, 110), JSON.stringify(await Promise.race([sleep(4000), f.evaluate(() => ({ origin: location.origin, credentialless: window.credentialless, cookie: document.cookie.slice(0, 300), marker: localStorage.getItem('marker'), lines: document.querySelectorAll('.chat-line__message').length, video: (() => { const v = document.querySelector('video'); return v && [v.currentTime, v.videoHeight, v.paused, v.muted] })(), scissors: document.querySelectorAll('[data-serpents=clip]').length, worker: window.Worker.toString().includes('[native code]'), text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300) }))]).catch((e) => e.message)))
}
await sleep(15000)
screen('3-later')
for (const f of tab.frames().filter((f) => /player\.twitch/.test(f.url()))) console.log('LATER', JSON.stringify(await f.evaluate(() => { const v = document.querySelector('video'); return v && [v.currentTime, v.videoHeight, v.paused, v.muted] }).catch((e) => e.message)))
await app.stop()
process.exit(0)
