// The new look on the real SoundCloud, without an account.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(join(shots, 'js'), { recursive: true })
const app = await start({ online: true })
await app.change({}); await sleep(2500)
const tab = await app.browser.newPage()
const files = new Map()
tab.on('response', async (r) => { if (/sndcdn\.com\/assets\/.*\.js/.test(r.url())) files.set(r.url().split('/').pop().replace(/\?.*/, ''), await r.text().catch(() => '')) })
tab.on('pageerror', (e) => console.log('   error', e.message.slice(0, 200)))
const shot = (name) => tab.screenshot({ path: join(shots, `${name}.png`) })
const info = () => tab.evaluate(() => JSON.stringify({ at: location.pathname + location.search, kept: window.kept === true, look: document.documentElement.className, side: !!document.querySelector('.serpents-side'), current: document.querySelector('.serpents-side [aria-current]')?.textContent, theme: document.body.className.slice(0, 80), frames: [...document.querySelectorAll('iframe')].map((f) => f.className + ' ' + f.src.slice(0, 80)), wide: document.documentElement.scrollWidth - innerWidth }))
await tab.goto('https://soundcloud.com/discover', { waitUntil: 'domcontentloaded' })
for (const ms of [100, 500, 1500]) { await sleep(ms); await shot(`start-${ms}`); console.log('START', ms, await info()) }
await sleep(4000)
// The question about cookies: answered the way a person would, with no.
console.log('COOKIES', await tab.evaluate(() => { const b = document.querySelector('#onetrust-reject-all-handler, #onetrust-pc-btn-handler'); b?.click(); return b?.textContent ?? 'none' })); await sleep(1500)
await shot('discover'); await tab.evaluate(() => { window.kept = true })
await tab.evaluate(() => { const i = document.querySelector('.headerSearch__input'); i.focus() }); await tab.keyboard.type('playboi carti'); await sleep(2500); await shot('typing'); await tab.keyboard.press('Enter'); await sleep(5000); await shot('search'); console.log('SEARCH', await info())
await tab.evaluate(() => [...document.querySelectorAll('.searchOptions__navigationLink')].find((a) => /tracks/.test(a.pathname))?.click()); await sleep(4000); await shot('search-tracks'); console.log('TRACKS', await info())
await tab.evaluate(() => document.querySelector('.soundTitle__title')?.click()); await sleep(5000); await shot('song'); console.log('SONG', await info())
await tab.evaluate(() => scrollTo(0, 600)); await sleep(1500); await shot('song-scrolled')
await tab.evaluate(() => document.querySelector('.fullHero .soundTitle__username, .fullHero .soundTitle__usernameText')?.click()); await sleep(5000); await shot('artist'); console.log('ARTIST', await info())
await tab.evaluate(() => scrollTo(0, 900)); await sleep(2500); await shot('artist-scrolled')
for (const name of ['Home', 'Feed', 'Liked songs', 'Playlists', 'Recently played']) {
  await tab.evaluate((name) => [...document.querySelectorAll('.serpents-side a')].find((a) => a.textContent === name)?.click(), name); await sleep(4000)
  await shot(`side-${name.replace(' ', '-')}`); console.log('SIDE', name, await info().catch((e) => e.message))
  if (!(await tab.evaluate(() => !!document.querySelector('.serpents-side')).catch(() => false))) { await tab.goto('https://soundcloud.com/discover'); await sleep(4000); await tab.evaluate(() => { window.kept = true }) }
}
for (const [name, url] of Object.entries({ playlist: 'https://soundcloud.com/discover/sets/artist-stations:4803918', charts: 'https://soundcloud.com/charts/top', likes: 'https://soundcloud.com/octobersveryown/likes', sets: 'https://soundcloud.com/octobersveryown/sets', people: 'https://soundcloud.com/search/people?q=phonk', albums: 'https://soundcloud.com/octobersveryown/albums', wrong: 'https://soundcloud.com/this-page-does-not/exist-0815', tags: 'https://soundcloud.com/tags/phonk', upload: 'https://soundcloud.com/upload', imprint: 'https://soundcloud.com/imprint', terms: 'https://soundcloud.com/terms-of-use', library: 'https://soundcloud.com/you/library' })) {
  await tab.goto(url).catch((e) => console.log(name, e.message)); await sleep(5000); await shot(name); console.log('PAGE', name, await info().catch((e) => e.message))
}
for (const [name, text] of files) if (text) writeFileSync(join(shots, 'js', name), text)
console.log('JS', files.size)
await app.stop(); process.exit(0)
