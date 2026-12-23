// Installs yt-dlp the way the browser offers it, and saves a video with it. Only
// for Windows, see build/windows/test.ps1.
import assert from 'node:assert/strict'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { start, until } from './browser.mjs'

// The trailer of a film that anybody may copy.
const VIDEO = 'https://media.w3.org/2010/05/sintel/trailer.mp4'

const app = await start({ online: true })
await app.change({})
const press = (tab, name) => tab.evaluate((name) => [...document.querySelectorAll('footer button')].find((button) => button.textContent === name).click(), name)
const words = (tab) => tab.evaluate(() => document.querySelector('main')?.innerText.replace(/\s+/g, ' '))

/** Waits until one of these buttons is there. */
async function button(tab, names, minutes) {
  let last
  return until(async () => {
    const now = await words(tab)
    if (now !== last) console.log('  ', (last = now))
    return tab.evaluate((names) => [...document.querySelectorAll('footer button')].map((button) => button.textContent).find((name) => names.includes(name)), names)
  }, names.join(' or '), minutes * 60)
}

async function save(address, title, kind) {
  const tab = await app.open(`download.html?${new URLSearchParams({ address, title })}`)
  if ((await button(tab, ['Download', 'Install yt-dlp'], 1)) !== 'Download') {
    await app.shot(tab, 'yt-dlp-missing')
    await press(tab, 'Install yt-dlp')
    const next = await button(tab, ['Download', 'Try again'], 8)
    await app.shot(tab, 'yt-dlp-installed')
    if (next !== 'Download') return 'yt-dlp could not be installed'
  }
  await tab.evaluate((kind) => document.querySelectorAll('.kinds input')[kind].click(), kind)
  await press(tab, 'Download')
  const saved = (await button(tab, ['Show in folder', 'Try again'], 4)) === 'Show in folder'
  await app.shot(tab, `yt-dlp-${title}`)
  const result = await words(tab)
  await tab.close()
  return saved ? '' : result
}

assert.equal(await save(VIDEO, 'video', 0), '')
assert.equal(await save(VIDEO, 'sound', 1), '')
const files = readdirSync(app.downloads).map((name) => [name, statSync(join(app.downloads, name)).size])
console.log(files)
assert.deepEqual(files.map(([name]) => name).sort(), ['trailer.mp3', 'trailer.mp4'])
assert.ok(files.every(([, size]) => size > 500_000))
// YouTube often refuses computers in data centers, so this one only tells what happens.
console.log('YouTube:', (await save('https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'youtube', 0)) || 'saved')
await app.stop()
process.exit(0)
