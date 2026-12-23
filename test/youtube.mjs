// Counts the ads on the real YouTube, first without and then with uBlock Origin
// Lite, added in the settings. Needs the same programs as online.mjs. YouTube does
// not show ads to every computer, so this prints numbers instead of failing.
//
//   SERPENTS_BROWSER=path/to/chrome node youtube.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start, until } from './browser.mjs'

const BLOCKER = 'ddkjiahejlhfcafbddmgiahcphecmpfh'
const VIDEOS = ['kJQP7kiw5Fk', 'JGwWNGJdvx8', '0e3GPea1Tyg', '9bZkp7q19f0', 'OPf0YbXqDm0', 'dQw4w9WgXcQ']
const shots = process.env.SERPENTS_SHOTS

function screen(name) {
  if (!shots) return
  mkdirSync(shots, { recursive: true })
  execFileSync('import', ['-window', 'root', join(shots, `youtube-${name}.png`)])
}

/** What the page got from YouTube, before the player does anything with it. */
const announced = () => {
  const answer = window.ytInitialPlayerResponse
  const count = (list) => (Array.isArray(list) ? list.length : 0)
  return {
    status: answer?.playabilityStatus?.status ?? 'none',
    reason: answer?.playabilityStatus?.reason,
    announced: count(answer?.adPlacements) + count(answer?.playerAds) + count(answer?.adSlots)
  }
}

const playing = () => {
  const player = document.querySelector('#movie_player')
  const video = player?.querySelector('video')
  if (video?.paused) player.playVideo?.()
  const visible = (element) => element.getBoundingClientRect().height > 0
  return {
    ad: player?.classList.contains('ad-showing') ?? false,
    time: Math.round(video?.currentTime ?? -1),
    banners: [...document.querySelectorAll('ytd-ad-slot-renderer, ytd-companion-slot-renderer, #masthead-ad')].filter(visible).length,
    message: document.querySelector('ytd-enforcement-message-view-model')?.textContent.trim().slice(0, 80)
  }
}

async function watch(tab, label) {
  const first = await tab.evaluate(announced)
  let adSeconds = 0
  let last
  for (let i = 0; i < 20; i++) {
    last = await tab.evaluate(playing)
    if (last.ad) adSeconds++
    if (i === 6) screen(label)
    await sleep(1000)
  }
  console.log(label, JSON.stringify({ ...first, adSeconds, ...last }))
}

async function round(app, name) {
  const tab = await app.browser.newPage()
  await tab.goto('https://www.youtube.com/', { waitUntil: 'load' })
  await sleep(4000)
  console.log(`${name}-home`, JSON.stringify(await tab.evaluate(playing)))
  screen(`${name}-home`)
  for (const id of VIDEOS) {
    await tab.goto(`https://www.youtube.com/watch?v=${id}`, { waitUntil: 'load' })
    await watch(tab, `${name}-${id}`)
  }
  // From here YouTube only loads the next video, not the whole page.
  const link = await tab.$('ytd-watch-next-secondary-results-renderer a[href^="/watch"]')
  if (link) {
    await link.evaluate((element) => element.click())
    await sleep(3000)
    await watch(tab, `${name}-next`)
  }
  await tab.close()
}

const app = await start({ online: true })
await app.change({})
await round(app, 'without')

const settings = await app.open('settings.html#ads')
await until(() => settings.evaluate(() => document.querySelector('main .row .btn')?.textContent === 'Add ad blocker'), 'the offer in the settings')
await settings.click('main .row .btn')
await sleep(8000)
screen('question')
for (const key of ['Tab', 'Return']) {
  execFileSync('xdotool', ['key', key])
  await sleep(300)
}
const version = await until(() => app.worker.evaluate((id) => chrome.management.get(id).then((extension) => extension.version, () => null), BLOCKER), 'the blocker', 40)
console.log('blocker', version)
await until(() => settings.evaluate(() => document.querySelector('main .row .btn')?.textContent === 'Added'), 'the news in the settings')
await settings.close()
await sleep(5000)
await round(app, 'with')
await app.stop()
process.exit(0)
