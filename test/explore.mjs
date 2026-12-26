// Which songs of SoundCloud play in this browser? And copies of its pages, to work on a new look.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const app = await start({ online: true, options: ['--autoplay-policy=no-user-gesture-required'] })
await app.change({}); await sleep(2500)
const tab = await app.browser.newPage()
let client; const styles = new Set(), media = []
tab.on('request', (r) => { client ??= new URL(r.url()).searchParams.get('client_id'); if (r.resourceType() === 'stylesheet') styles.add(r.url()) })
tab.on('response', (r) => { if (/\/media\/|license|playlist\.m3u8|encrypted/i.test(r.url())) media.push(`${r.status()} ${r.url().replace(/\?.*/, '').slice(0, 130)}`) })
const shot = (name) => tab.screenshot({ path: join(shots, `sc-${name}.png`) }).catch((e) => console.log('shot', e.message))
const go = async (path) => { await tab.goto('https://soundcloud.com' + path, { waitUntil: 'load' }).catch((e) => console.log(e.message)); await sleep(5000) }
const save = async (name) => writeFileSync(join(shots, `${name}.html`), await tab.evaluate(() => document.documentElement.outerHTML))
await go('/discover'); await save('discover')
const ask = (path) => tab.evaluate((path, client) => fetch(`https://api-v2.soundcloud.com${path}${path.includes('?') ? '&' : '?'}client_id=${client}`).then((r) => (r.ok ? r.json() : { error: r.status })), path, client).catch((e) => ({ error: e.message }))
const open = [], locked = []
for (const q of ['drake', 'osamason', 'playboi carti', 'phonk', 'roblox', 'deepwoken', 'lofi', 'hyperpop', 'sped up', 'suomi rap', 'ken carson', 'techno mix', 'jersey club', 'nettspend']) {
  const found = await ask(`/search/tracks?q=${encodeURIComponent(q)}&limit=20`); const count = {}
  for (const t of found.collection ?? []) { const kinds = (t.media?.transcodings ?? []).map((x) => x.format.protocol); const kind = t.policy === 'SNIP' ? 'preview' : kinds.some((k) => k === 'hls' || k === 'progressive') ? 'open' : kinds.length ? 'locked' : 'none'; count[kind] = (count[kind] ?? 0) + 1; if (kind === 'open') open.push(t.permalink_url); if (kind === 'locked') locked.push(t.permalink_url) }
  console.log('SONGS', q, JSON.stringify(count))
}
const play = async (url, name) => {
  media.length = 0
  await go(new URL(url).pathname)
  await tab.evaluate(() => (document.querySelector('#onetrust-reject-all-handler') ?? document.querySelector('#onetrust-accept-btn-handler'))?.click())
  await tab.click('.fullHero .playButton, .fullHero .sc-button-play').catch((e) => console.log('click', e.message)); await sleep(9000)
  await shot(name)
  console.log('PLAY', name, url, await tab.evaluate(() => JSON.stringify({ time: document.querySelector('.playbackTimeline__timePassed')?.innerText.replace(/\s+/g, ' '), all: document.querySelector('.playbackTimeline__duration')?.innerText.replace(/\s+/g, ' '), state: document.querySelector('.playControls__play')?.className, says: [...document.querySelectorAll('.notification, .g-geoblocked-icon, .playControls__panel, .fullHero__info, .snippetUXPreview, [class*=error], [class*=notification]')].map((e) => e.innerText.trim()).filter(Boolean).slice(0, 4) })), JSON.stringify(media.slice(0, 5)))
}
await play(open[6], 'open-1'); await save('track'); await play(open[25], 'open-2'); await play(locked[0], 'locked-1'); await play(locked[8] ?? locked[1], 'locked-2')
console.log('QUEUE', await tab.evaluate(() => document.querySelector('.playControls')?.outerHTML.length)); await save('playing')
await go('/search?q=phonk'); await save('search'); await go('/search/sounds?q=phonk'); await save('search-tracks'); await shot('search-tracks')
const user = new URL(open[6]).pathname.split('/')[1]
await go('/' + user); await save('user'); await shot('user'); await go(`/${user}/likes`); await save('likes'); await go(`/${user}/sets`); await save('sets')
const set = await tab.evaluate(() => document.querySelector('a[href*="/sets/"]')?.getAttribute('href')); await go(set ?? '/buzzing-playlists/sets/buzzing-pop'); await save('playlist'); await shot('playlist')
for (const url of styles) if (/sndcdn|soundcloud/.test(url)) writeFileSync(join(shots, url.split('/').pop().split('?')[0]), await fetch(url).then((r) => r.text()))
console.log('styles', [...styles].join(' '))
await app.stop(); process.exit(0)
