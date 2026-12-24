// Saves clips from the real Twitch and lets the ad blocker go through a pretend
// ad break. Needs the same programs as online.mjs, and ffmpeg. The ads that
// Twitch really shows depend on the time and the place, so this prints what it
// finds. It fails when a clip is broken.
//
//   SERPENTS_BROWSER=path/to/chrome node twitch.mjs [number of channels]
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start, until } from './browser.mjs'

const shots = process.env.SERPENTS_SHOTS
function screen(name) {
  if (!shots) return
  mkdirSync(shots, { recursive: true })
  execFileSync('import', ['-window', 'root', join(shots, `twitch-${name}.png`)])
}

const app = await start({ online: true })
await app.change({})
await until(() => app.worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).some(({ id }) => id === 'twitch-clips')), 'the scripts for Twitch')
const tab = await app.browser.newPage()
const said = []
tab.on('console', (message) => /AD DEBUG|Mediabunny|clip/i.test(message.text()) && said.push(message.text().slice(0, 300)))
tab.on('pageerror', (error) => said.push(`error on the page: ${error.message}`))

const stream = () =>
  tab.evaluate(() => {
    const video = document.querySelector('.video-player video')
    return video && { time: video.currentTime, height: video.videoHeight, muted: video.muted, paused: video.paused, notice: [...document.querySelectorAll('.tas-adblock-overlay')].find((element) => element.style.display === 'block')?.textContent }
  })
const inEditor = (work, ...values) =>
  tab.evaluate((work, values) => new Function('root', '...values', `return (${work})(root, ...values)`)(document.querySelector('[data-serpents=clip-editor]')?.shadowRoot, ...values), work.toString(), values)

/** How well the stream plays for some seconds. */
async function watch(seconds) {
  const before = await stream()
  await sleep(seconds * 1000)
  const after = await stream()
  return { played: Math.round((after?.time ?? 0) - (before?.time ?? 0)), of: seconds, ...after, time: Math.round(after?.time ?? -1) }
}

async function clip(name, choice) {
  const button = await until(() => tab.evaluateHandle(() => document.querySelector('.video-player [data-serpents=clip]')?.shadowRoot.querySelector('button')).then((found) => found.asElement()), 'the clip button')
  await tab.mouse.move(500, 400)
  await sleep(300)
  screen(`${name}-player`)
  await button.click()
  await until(() => inEditor((root) => root?.querySelector('footer, .problem')), 'the editor', 20)
  await sleep(1500)
  screen(`${name}-editor`)
  const offer = await inEditor((root) => (root.querySelector('footer') ?? root.querySelector('.problem')).innerText.replace(/\s+/g, ' '))
  const picked = await inEditor((root, choice) => {
    const label = [...root.querySelectorAll('label')].find((label) => label.textContent.includes(choice))
    label?.click()
    return Boolean(label)
  }, choice)
  if (choice !== 'Full' && !picked) {
    await inEditor((root) => root.querySelector('[aria-label=Close]').click())
    return console.log(name, 'offers', offer)
  }
  const length = await inEditor((root) => root.querySelector('output').textContent)
  const known = readdirSync(app.downloads)
  const started = Date.now()
  await inEditor((root) => [...root.querySelectorAll('button')].find((button) => button.textContent === 'Save clip').click())
  const file = join(app.downloads, await until(async () => {
    const problem = await inEditor((root) => root?.querySelector('.problem')?.textContent)
    if (problem) throw new Error(problem)
    return readdirSync(app.downloads).find((file) => file.endsWith('.mp4') && !known.includes(file))
  }, 'the clip', 240))
  const seconds = (Date.now() - started) / 1000
  const facts = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,avg_frame_rate,start_time,duration,nb_frames', '-of', 'compact=p=0:nk=1', file]).toString().trim().replace('\n', ' + ')
  const { stderr } = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'])
  console.log(name, JSON.stringify({ offer, length, seconds, size: statSync(file).size, facts, file: file.split('/').at(-1), broken: stderr.toString().slice(0, 300) }))
  assert.equal(stderr.toString(), '')
  assert.equal((await stream()).muted, false, 'the stream stays silent after the editor')
}

await tab.goto('https://www.twitch.tv/directory/all?sort=VIEWER_COUNT', { waitUntil: 'load' })
const channels = await until(() => tab.evaluate(() => [...new Set([...document.querySelectorAll('a[data-a-target="preview-card-image-link"]')].map((link) => link.getAttribute('href')))]).then((all) => all.length > 5 && all), 'the list of channels', 30)
for (const [index, channel] of channels.slice(0, Number(process.argv[2] ?? 3)).entries()) {
  // The best quality, to see that big clips work too.
  await tab.evaluate(() => localStorage.setItem('video-quality', '{"default":"chunked"}'))
  await tab.goto(`https://www.twitch.tv${channel}`, { waitUntil: 'load' })
  await tab.mouse.click(500, 400)
  await tab.evaluate(() => (document.querySelector('.video-player video').muted = false))
  console.log(channel, 'plays', JSON.stringify(await watch(65)))
  await clip(`${index}-full`, 'Full')
  await clip(`${index}-small`, 'Discord')
  if (index) continue
  await tab.evaluate(() => window.simulateAds(1))
  console.log('pretend ads', JSON.stringify(await watch(12)), JSON.stringify(await watch(15)))
  screen('pretend-ads')
  await tab.evaluate(() => window.simulateAds(0))
  console.log('after them', JSON.stringify(await watch(20)))
  await clip('after-ads', 'Full')
}
for (const line of new Set(said)) console.log(line)
await app.stop()
process.exit(0)
