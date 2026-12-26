// Last look at SoundCloud's new layout on the real site.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const app = await start({ online: true })
await app.change({}); await sleep(2500)
const tab = await app.browser.newPage()
tab.on('pageerror', (e) => console.log('   error', e.message.slice(0, 200)))
const shot = (name) => tab.screenshot({ path: join(shots, `${name}.png`) })
const go = async (name, url) => { await tab.mouse.move(5, 500); await tab.goto(url).catch((e) => console.log(name, e.message)); await sleep(5500); await shot(name); console.log('PAGE', name, await tab.evaluate(() => JSON.stringify({ at: location.pathname, look: document.documentElement.className, side: document.querySelectorAll('.serpents-side').length, wide: document.documentElement.scrollWidth > innerWidth })).catch((e) => e.message)) }
await tab.goto('https://soundcloud.com/discover', { waitUntil: 'domcontentloaded' }); await sleep(40); await shot('start')
await go('home', 'https://soundcloud.com/discover')
// Playing needs an account. What happens without one?
const card = await tab.$('.playableTile__artwork'); await card.hover(); await sleep(500); await shot('home-hover')
await tab.evaluate(() => document.querySelector('.tileGallery__slideForwardButton')?.click()); await sleep(1500); await shot('home-next')
await go('search', 'https://soundcloud.com/search?q=playboi%20carti')
const row = await tab.$('.sound.streamContext .sound__body'); await row?.hover(); await sleep(600); await shot('search-hover')
await tab.evaluate(() => document.querySelector('.sound.streamContext .sc-button-more')?.click()); await sleep(900); await shot('search-more')
await go('list', 'https://soundcloud.com/discover/sets/artist-stations:4803918')
await go('list-of-a-person', 'https://soundcloud.com/daithan-841369678/sets/phonk-2025')
const song = await tab.$('.trackItem'); await song?.hover(); await sleep(600); await shot('list-hover')
await tab.evaluate(() => scrollTo(0, 3000)); await sleep(2500); await tab.evaluate(() => scrollTo(0, 6000)); await sleep(2500); await shot('list-scrolled'); console.log('ROWS', await tab.evaluate(() => document.querySelectorAll('.trackItem').length))
await go('song', 'https://soundcloud.com/playboicarti/magnolia-1')
await tab.evaluate(() => document.querySelector('.header__moreButton')?.click()); await sleep(900); await shot('song-menu')
await go('artist', 'https://soundcloud.com/playboicarti')
await go('people', 'https://soundcloud.com/search/people?q=phonk')
// A narrow window.
const session = await tab.createCDPSession(); const { windowId } = await session.send('Browser.getWindowForTarget'); await session.send('Browser.setWindowBounds', { windowId, bounds: { width: 900, height: 800 } }); await sleep(800)
await go('narrow-list', 'https://soundcloud.com/daithan-841369678/sets/phonk-2025'); await go('narrow-song', 'https://soundcloud.com/playboicarti/magnolia-1'); await go('narrow-home', 'https://soundcloud.com/discover')
await app.stop(); process.exit(0)
