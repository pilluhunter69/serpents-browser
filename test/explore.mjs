// How is SoundCloud built today, and does its music play in this browser?
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const app = await start({ online: true })
await app.change({}); await sleep(2500)
const tab = await app.browser.newPage()
let client; const hosts = new Map(), license = []
tab.on('request', (r) => { const u = new URL(r.url()); client ??= u.searchParams.get('client_id'); hosts.set(u.host, (hosts.get(u.host) ?? 0) + 1); if (/license|widevine|drm/i.test(r.url())) license.push(r.url().slice(0, 160)) })
const shot = (name) => tab.screenshot({ path: join(shots, `sc-${name}.png`) }).catch((e) => console.log('shot', e.message))
const tree = (selector, depth, most = 12) => tab.evaluate((selector, depth, most) => {
  const walk = (e, d) => {
    const box = e.getBoundingClientRect()
    const own = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].slice(0, 6).map((c) => '.' + c).join('') + [...e.attributes].filter((a) => /^(role|aria-label|data-testid|href)$/.test(a.name)).map((a) => ` ${a.name}=${a.value.slice(0, 40)}`).join('') + ` [${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.width)}x${Math.round(box.height)}]`
    return '\n' + ' '.repeat(d) + own + (d >= depth || e.tagName === 'svg' ? '' : [...e.children].filter((c) => !/^(SCRIPT|STYLE|NOSCRIPT|LINK|META)$/.test(c.tagName)).slice(0, most).map((c) => walk(c, d + 1)).join(''))
  }
  const root = document.querySelector(selector); return root ? walk(root, 0) : 'nothing for ' + selector
}, selector, depth, most).catch((e) => e.message)
await tab.goto('https://soundcloud.com/discover', { waitUntil: 'load' }).catch((e) => console.log(e.message)); await sleep(8000)
await shot('1-first')
console.log('TITLE', await tab.title(), 'HTML', await tab.evaluate(() => `${document.documentElement.className} | ${document.body.className} | hydration ${!!window.__sc_hydration} | next ${!!window.__NEXT_DATA__} | react ${!!document.querySelector('[data-reactroot], #__next')}`))
console.log('BUTTONS', await tab.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /accept|reject|cookie|consent/i.test(b.id + b.textContent)).map((b) => `${b.id}:${b.textContent.trim().slice(0, 40)}`).join(' | ')))
await tab.evaluate(() => (document.querySelector('#onetrust-reject-all-handler') ?? document.querySelector('#onetrust-accept-btn-handler'))?.click()); await sleep(1500)
await shot('2-discover')
console.log('BODY', await tree('body', 7, 8))
console.log('VARS', await tab.evaluate(() => { const names = {}; for (const s of document.styleSheets) { try { for (const r of s.cssRules) if (/^(:root|html|body|\.theme|\[data)/.test(r.selectorText ?? '')) for (const n of r.style) if (n.startsWith('--')) names[n] ??= r.selectorText.slice(0, 40) + ' ' + r.style.getPropertyValue(n).trim().slice(0, 40) } catch {} } return JSON.stringify(names).slice(0, 6000) }))
const sets = await tab.evaluate(() => [...new Set([...document.querySelectorAll('a[href*="/sets/"]')].map((a) => a.getAttribute('href')))].slice(0, 6))
console.log('sets', sets)
const go = async (path, name, selector, depth, most) => { await tab.goto('https://soundcloud.com' + path, { waitUntil: 'load' }).catch((e) => console.log(e.message)); await sleep(6000); await shot(name); console.log('PAGE', path, await tree(selector, depth, most)) }
await go('/search?q=lofi', '3-search', '.l-container, #content', 11, 4)
const track = await tab.evaluate(() => document.querySelector('.searchItem .soundTitle__title, a.soundTitle__title')?.getAttribute('href'))
if (sets[0]) await go(sets[0], '4-playlist', '#content', 10, 4)
if (track) {
  await go(track, '5-track', '#content', 9, 4)
  await tab.evaluate(() => document.querySelector('.fullHero .sc-button-play, .playButton')?.click()); await sleep(9000)
  await shot('6-playing')
  console.log('PLAYER', await tree('.playControls', 9, 9))
  console.log('PLAYS', await tab.evaluate(() => JSON.stringify({ time: document.querySelector('.playbackTimeline__timePassed')?.innerText, title: document.title, audio: [...document.querySelectorAll('audio, video')].map((a) => [a.currentTime, a.paused]) })))
}
console.log('client', !!client, 'license', license.slice(0, 4), 'hosts', JSON.stringify([...hosts].sort((a, b) => b[1] - a[1]).slice(0, 25)))
// Which kinds of streams do songs have? Encrypted ones need Widevine, which this browser does not have.
const ask = (path) => tab.evaluate((path, client) => fetch(`https://api-v2.soundcloud.com${path}${path.includes('?') ? '&' : '?'}client_id=${client}`).then((r) => (r.ok ? r.json() : { error: r.status })), path, client).catch((e) => ({ error: e.message }))
const totals = {}, examples = []
for (const q of ['drake', 'taylor swift', 'juice wrld', 'phonk', 'deepwoken ost', 'lofi', 'billie eilish', 'travis scott', 'edm remix', 'osamason']) {
  const found = await ask(`/search/tracks?q=${encodeURIComponent(q)}&limit=15`)
  if (found.error) console.log(q, found.error)
  for (const t of found.collection ?? []) {
    const kinds = [...new Set((t.media?.transcodings ?? []).map((x) => x.format.protocol))].sort().join('+') || 'none'
    const key = `${t.policy} ${kinds}`; totals[key] = (totals[key] ?? 0) + 1
    if (!/progressive|(^| )hls/.test(kinds)) examples.push([t.title.slice(0, 40), t.user?.username, t.policy, kinds, t.permalink_url])
  }
}
console.log('STREAMS', JSON.stringify(totals, null, 1)); console.log('ONLY ENCRYPTED', JSON.stringify(examples.slice(0, 8), null, 1))
await app.stop(); process.exit(0)
