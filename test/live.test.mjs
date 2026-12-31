import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { sleep, start, until } from './browser.mjs'
import { twitch } from './twitch/answer.mjs'

let app
const scripts = () => app.worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).flatMap(({ js }) => js))
before(async () => {
  app = await start({ answer: twitch })
  await until(async () => (await scripts()).includes('live.js'), 'the scripts for Twitch')
})
after(() => app?.stop())

/** Opens a stream and writes down four times a second how it plays. */
async function watch(address, seconds) {
  const tab = await app.open(address)
  await until(() => tab.evaluate(() => window.ready), 'the stream')
  const looks = await tab.evaluate(async (seconds) => {
    const video = document.querySelector('video')
    await video.play()
    const looks = []
    for (let i = 0; i < seconds * 4; i++) {
      const { buffered, currentTime, playbackRate } = video
      looks.push({ second: i / 4, ahead: buffered.end(buffered.length - 1) - currentTime, playbackRate, currentTime })
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    return looks
  }, seconds)
  await tab.close()
  return looks
}

test('skips ahead when a stream fell far behind', async () => {
  const looks = await watch('https://www.twitch.tv/serpents?live=10', 26)
  assert.ok(Math.max(...looks.map(({ ahead }) => ahead)) > 9, 'it did not fall behind')
  const { ahead } = looks.at(-1)
  assert.ok(ahead > 1 && ahead < 5, `there are ${ahead.toFixed(1)} seconds left to play`)
})

test('plays faster when it is only a bit', async () => {
  const looks = await watch('https://www.twitch.tv/serpents?live=4', 20)
  const fast = looks.filter(({ playbackRate }) => playbackRate > 1)
  assert.ok(fast.length > 10, `it was faster ${fast.length} times`)
  assert.ok(looks.slice(1).every(({ currentTime }, i) => currentTime - looks[i].currentTime < 1), 'it skipped something')
})

test('leaves recordings alone', async () => {
  const looks = await watch('https://www.twitch.tv/videos/123', 10)
  assert.ok(looks.every(({ playbackRate }) => playbackRate === 1))
  assert.ok(looks.at(-1).currentTime < 12, `it is at ${looks.at(-1).currentTime} seconds`)
})

test('can be switched off', async () => {
  await app.change({ twitch: { stayLive: false } })
  await until(async () => !(await scripts()).includes('live.js'), 'the change')
  const looks = await watch('https://www.twitch.tv/serpents?live=10', 24)
  assert.ok(looks.at(-1).ahead > 9, `there are ${looks.at(-1).ahead.toFixed(1)} seconds left to play`)
})
