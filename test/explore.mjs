// The new look on the real SoundCloud, second round: albums, playlists of people, the sign-in box, the light theme.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(join(shots, 'js'), { recursive: true }); mkdirSync(join(shots, 'html'), { recursive: true })
const app = await start({ online: true })
await app.change({}); await sleep(2500)
const tab = await app.browser.newPage()
let runtime = ''
tab.on('response', async (r) => { if (/sndcdn\.com\/assets\/\d+-[0-9a-f]+\.js/.test(r.url())) { const text = await r.text().catch(() => ''); if (/c\.p\+"assets\/"/.test(text)) runtime = text } })
tab.on('pageerror', (e) => console.log('   error', e.message.slice(0, 200)))
const keep = async (name) => { await tab.screenshot({ path: join(shots, `${name}.png`) }); writeFileSync(join(shots, 'html', `${name}.html`), await tab.content()) }
const info = () => tab.evaluate(() => JSON.stringify({ at: location.pathname, look: document.documentElement.className, side: !!document.querySelector('.serpents-side'), theme: document.body.className.slice(0, 60) }))
const go = async (name, url) => { await tab.goto(url).catch((e) => console.log(name, e.message)); await sleep(5000); await keep(name); console.log('PAGE', name, await info().catch((e) => e.message)) }
await tab.goto('https://soundcloud.com/discover', { waitUntil: 'domcontentloaded' }); await sleep(50); await keep('start'); await sleep(5000); await tab.mouse.move(5, 500); await keep('home')
writeFileSync(join(shots, 'html', 'server.html'), await (await fetch('https://soundcloud.com/discover')).text())
await go('search', 'https://soundcloud.com/search?q=phonk'); await go('people', 'https://soundcloud.com/search/people?q=phonk')
await go('lists', 'https://soundcloud.com/search/sets?q=phonk')
const list = await tab.evaluate(() => document.querySelector('a.soundTitle__title')?.href); console.log('LIST', list); if (list) await go('list', list)
await tab.evaluate(() => scrollTo(0, 500)); await sleep(1500); await keep('list-scrolled')
await go('albums', 'https://soundcloud.com/octobersveryown/albums')
const album = await tab.evaluate(() => document.querySelector('a.soundTitle__title')?.href); console.log('ALBUM', album); if (album) await go('album', album)
await go('followers', 'https://soundcloud.com/octobersveryown/followers')
await go('sign-in', 'https://soundcloud.com/signin')
await tab.goto('https://soundcloud.com/discover'); await sleep(5000); await tab.evaluate(() => document.querySelector('.loginButton')?.click()); await sleep(5000); await keep('sign-in-over'); await tab.keyboard.press('Escape')
await tab.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await go('light', 'https://soundcloud.com/discover'); await go('light-song', 'https://soundcloud.com/playboicarti/rather-lie-1')
await tab.emulateMediaFeatures([])
// How the page looks without us, to compare.
await app.change({ soundcloud: { look: false } }); await sleep(1500); await go('without', 'https://soundcloud.com/discover')
// The files with the pages of people who are logged in.
const map = runtime.match(/\{(?:\d+:"[0-9a-f]{8}",?){10,}\}/)?.[0] ?? ''
for (const [, id, hash] of map.matchAll(/(\d+):"([0-9a-f]{8})"/g)) { const text = await (await fetch(`https://a-v2.sndcdn.com/assets/${id}-${hash}.js`)).text().catch(() => ''); if (/collectionSection|collectionNav|l-collection|streamHeader|historicalPlay/.test(text)) writeFileSync(join(shots, 'js', `${id}-${hash}.js`), text) }
await app.stop(); process.exit(0)
