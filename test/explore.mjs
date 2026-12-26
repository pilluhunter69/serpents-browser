// Clean pictures of SoundCloud's new layout on the real site.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const app = await start({ online: true })
await app.change({}); await sleep(2500)
const tab = await app.browser.newPage()
tab.on('pageerror', (e) => console.log('   error', e.message.slice(0, 200)))
const shot = (name) => tab.screenshot({ path: join(shots, `${name}.png`) })
await tab.mouse.move(5, 500)
const go = async (name, url) => { await tab.goto(url).catch((e) => console.log(name, e.message)); await sleep(5500); await shot(name); console.log('PAGE', name, await tab.evaluate(() => JSON.stringify({ at: location.pathname, look: document.documentElement.className, side: document.querySelectorAll('.serpents-side').length })).catch((e) => e.message)) }
await go('question', 'https://soundcloud.com/discover')
// The question about cookies, answered with no where it is asked.
console.log('COOKIES', await tab.evaluate(() => { const b = [...document.querySelectorAll('#onetrust-banner-sdk button')].find((b) => /reject|do not sell|only necessary/i.test(b.textContent)); b?.click(); return [...document.querySelectorAll('#onetrust-banner-sdk button')].map((b) => b.textContent).join(' | ') })); await sleep(1500)
await tab.evaluate(() => { const b = [...document.querySelectorAll('#onetrust-pc-sdk button')].find((b) => /reject|confirm/i.test(b.textContent) && b.offsetParent); b?.click() }); await sleep(1500)
await go('home', 'https://soundcloud.com/discover'); const card = await tab.$$('.playableTile__artwork'); await card[1]?.hover(); await sleep(600); await shot('home-hover'); await tab.mouse.move(5, 500)
await go('list', 'https://soundcloud.com/daithan-841369678/sets/phonk-2025'); const rows = await tab.$$('.trackItem'); await rows[1]?.hover(); await sleep(600); await shot('list-hover'); await tab.mouse.move(5, 500)
await go('station', 'https://soundcloud.com/discover/sets/artist-stations:4803918')
await go('song', 'https://soundcloud.com/playboicarti/magnolia-1'); await go('search', 'https://soundcloud.com/search?q=playboi%20carti'); await go('artist', 'https://soundcloud.com/playboicarti')
await app.stop(); process.exit(0)
