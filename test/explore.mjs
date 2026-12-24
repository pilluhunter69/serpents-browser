// The scripts of Twitch that show a ban, and how the chat looks inside of a frame.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start, until } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const app = await start({ online: true })
await app.change({}); await sleep(2500)
const tab = await app.browser.newPage()
await tab.goto('https://www.twitch.tv/directory/all?sort=VIEWER_COUNT', { waitUntil: 'load' })
const path = await until(() => tab.evaluate(() => [...document.querySelectorAll('a[data-a-target="preview-card-image-link"]')][3]?.getAttribute('href')), 'a stream', 30)
const channel = path.slice(1)
const scripts = new Set()
tab.on('response', (r) => /\.js(\?|$)/.test(r.url()) && scripts.add(r.url()))
await tab.goto(`https://www.twitch.tv${path}`, { waitUntil: 'load' }); await sleep(5000)
const files = await tab.evaluate(() => {
  const name = Object.keys(window).find((k) => /^webpackChunk/.test(k)); let req
  window[name].push([[Symbol('x')], {}, (r) => (req = r)])
  const ids = new Set([...req.u.toString().matchAll(/(\d+):"/g)].map((m) => m[1]))
  return [...ids].map((id) => req.p + req.u(Number(id)))
})
const all = [...new Set([...scripts, ...files])].filter((u) => /assets\.twitch\.tv|static\.twitchcdn/.test(u))
const want = /SkylineChatRestrictions|UnbanRequestStatus|AccountRestrictedOverlay|consent-banner|ConsentBanner|data-a-target":"consent/
for (let i = 0; i < all.length; i += 16) await Promise.all(all.slice(i, i + 16).map(async (u) => { const t = await fetch(u).then((r) => (r.ok ? r.text() : ''), () => ''); if (want.test(t)) { const name = u.split('/').pop(); writeFileSync(join(shots, name), t); console.log('kept', name, t.length, scripts.has(u) ? 'loaded on the page' : 'not loaded', [...new Set(t.match(new RegExp(want, 'g')))].join()) } }))
const put = (html) => tab.evaluate((html) => { document.querySelector('#trial')?.remove(); const box = document.createElement('div'); box.id = 'trial'; box.style.cssText = 'position:fixed;inset:60px 20px 20px 20px;z-index:99999;display:flex;gap:10px;background:#000'; box.innerHTML = html; document.body.append(box) }, html)
await put(`<iframe credentialless allow="autoplay; fullscreen" src="https://www.twitch.tv/embed/${channel}/chat?parent=www.twitch.tv&darkpopout" style="border:0;width:340px"></iframe><iframe credentialless allow="autoplay; fullscreen" src="https://player.twitch.tv/?channel=${channel}&parent=www.twitch.tv" style="border:0;flex:1"></iframe>`)
await sleep(14000)
for (const f of tab.frames().filter((f) => /\/embed\/|player\.twitch/.test(f.url()))) console.log('TREE', f.url(), await f.evaluate(() => {
  const clean = (e) => (e.getAttribute('class') ?? '').split(/\s+/).filter((c) => c && !/^(sc-|\w{5,7}$|Layout-|InjectLayout-|Sc[A-Z]|CoreText)/.test(c)).join('.')
  const tree = (e, d) => { const own = [e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (clean(e) ? '.' + clean(e) : ''), ...[...e.attributes].filter((a) => /^(data-|role|aria-label)/.test(a.name)).map((a) => `${a.name}=${a.value.slice(0, 50)}`)].join(' '); const box = e.getBoundingClientRect(); return '\n' + ' '.repeat(d) + own + ` [${Math.round(box.width)}x${Math.round(box.height)}]` + (d > 13 || /chat-scrollable-area__message-container/.test(own) || e.tagName === 'svg' ? '' : [...e.children].slice(0, 9).map((c) => tree(c, d + 1)).join('')) }
  return tree(document.body, 0)
}).catch((e) => e.message))
await app.stop(); process.exit(0)
