// How does Twitch's page tell people that they are banned, in chat and in the player? Reads its public scripts.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start, until } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const app = await start({ online: true })
await app.change({}); await sleep(2500)
const tab = await app.browser.newPage()
await tab.goto('https://www.twitch.tv/directory/all?sort=VIEWER_COUNT', { waitUntil: 'load' })
const path = await until(() => tab.evaluate(() => [...document.querySelectorAll('a[data-a-target="preview-card-image-link"]')][3]?.getAttribute('href')), 'a stream', 30)
const scripts = new Set()
tab.on('response', (r) => /\.js(\?|$)/.test(r.url()) && scripts.add(r.url()))
await tab.goto(`https://www.twitch.tv${path}`, { waitUntil: 'load' }); await sleep(6000)
console.log('BANNER', await tab.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(Accept|Proceed)$/.test(x.textContent.trim())); let e = b; const up = []; while (e && e !== document.body) { up.push(`${e.tagName} ${[...e.attributes].map((a) => `${a.name}="${a.value.slice(0, 80)}"`).join(' ')}`); e = e.parentElement } return up.join('\n   ') }))
console.log('HTML', await tab.evaluate(() => document.documentElement.className))
const files = await tab.evaluate(() => {
  const name = Object.keys(window).find((k) => /^webpackChunk/.test(k)); let req
  window[name].push([[Symbol('x')], {}, (r) => (req = r)])
  const ids = new Set([...req.u.toString().matchAll(/(\d+):"/g)].map((m) => m[1]))
  return [...ids].map((id) => req.p + req.u(Number(id)))
})
const all = [...new Set([...scripts, ...files])].filter((u) => /assets\.twitch\.tv|static\.twitchcdn/.test(u))
const texts = {}
for (let i = 0; i < all.length; i += 16) await Promise.all(all.slice(i, i + 16).map(async (u) => { texts[u.split('/').pop()] = await fetch(u).then((r) => (r.ok ? r.text() : ''), () => '') }))
const wanted = [
  [/banned-chat-overlay__circle/g, 3500, 1], [/banned-user-message/g, 3500, 1],
  [/"[^"]{0,200}\bbann?ed\b[^"]{0,200}","[A-Z]\w+"/g, 0, 400],
  [/forbiddenReasonCode/g, 500, 14], [/isForbidden/g, 300, 12],
  [/"[^"]{0,220}","(ContentOverlayGate|ContentGate|PlayerContentGate|StreamForbidden\w*|PlayerOverlay\w*|\w*Gate\w*|\w*Restrict\w*)"/g, 0, 120],
  [/ContentOverlayGate/g, 700, 6], [/consent-banner/g, 200, 6], [/restricted you from/g, 1200, 3], [/permission to (view|watch)/g, 700, 6]
]
let out = ''
for (const [re, context, most] of wanted) {
  const seen = new Set()
  out += `\n##### ${re}\n`
  for (const [name, text] of Object.entries(texts)) for (const m of text.matchAll(re)) {
    const piece = context ? text.slice(Math.max(0, m.index - context), m.index + context) : m[0]
    if (seen.size >= most || seen.has(piece)) continue
    seen.add(piece); out += `--- ${name.slice(0, 80)}\n${piece}\n`
  }
}
writeFileSync(join(shots, 'found.txt'), out)
// Which parts use the gate, by the name of the file.
console.log('files', all.length, 'found', out.length)
await app.stop(); process.exit(0)
