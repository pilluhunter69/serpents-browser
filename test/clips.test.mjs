import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { sleep, start, until } from './browser.mjs'
import { twitch } from './twitch/answer.mjs'

let app
const scripts = () => app.worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).flatMap(({ js }) => js))
before(async () => {
  app = await start({ answer: twitch })
  await until(async () => (await scripts()).includes('clips.js'), 'the scripts for Twitch')
})
after(() => app?.stop())

/** Runs a function in the clip editor. */
const inEditor = (tab, work, ...values) =>
  tab.evaluate((work, values) => new Function('root', '...values', `return (${work})(root, ...values)`)(document.querySelector('[data-serpents=clip-editor]')?.shadowRoot, ...values), work.toString(), values)
const press = (tab, name) => inEditor(tab, (root, name) => [...root.querySelectorAll('button')].find((button) => name === (button.ariaLabel ?? button.textContent)).click(), name)

async function openStream(address, at) {
  const tab = await app.open(address)
  await until(() => tab.evaluate(() => window.ready), 'the stream')
  await tab.evaluate((at) => (document.querySelector('video').currentTime = at), at)
  await sleep(1500)
  return tab
}

async function openEditor(tab) {
  await tab.evaluate(() => document.querySelector('[data-serpents=clip]').shadowRoot.querySelector('button').click())
  await until(() => inEditor(tab, (root) => root?.querySelector('footer')), 'the editor')
}

/** What the browser finds in a saved clip. */
async function look(tab, name) {
  const data = readFileSync(join(app.downloads, name)).toString('base64')
  return tab.evaluate(async (data) => {
    const video = document.createElement('video')
    video.src = URL.createObjectURL(await (await fetch(`data:video/mp4;base64,${data}`)).blob())
    await new Promise((resolve, reject) => Object.assign(video, { onloadeddata: resolve, onerror: () => reject(new Error(video.error.message)) }))
    const { duration, videoWidth, videoHeight } = video
    // Plays the end, to see that it is complete.
    video.muted = true
    video.currentTime = duration - 0.5
    await video.play()
    await new Promise((resolve) => (video.onended = resolve))
    return { duration, videoWidth, videoHeight, sound: video.webkitAudioDecodedByteCount > 0, frames: video.getVideoPlaybackQuality().totalVideoFrames }
  }, data)
}

const clips = () => readdirSync(app.downloads).filter((name) => name.endsWith('.mp4'))

test('saves a part of a stream', async (t) => {
  const tab = await openStream('https://www.twitch.tv/serpents', 21)
  await t.test('the player does not notice anything', async () => {
    assert.deepEqual(await tab.evaluate(() => window.strangers), [])
  })
  await t.test('the editor shows the recording', async () => {
    await openEditor(tab)
    const position = () => inEditor(tab, (root) => root.querySelector('video').currentTime)
    const before = await position()
    await sleep(700)
    assert.notEqual(await position(), before, 'the preview does not play')
    assert.equal(await tab.evaluate(() => document.querySelector('video').muted), true)
    await app.shot(tab, 'clip-editor')
  })
  await t.test('the ends can be moved', async () => {
    const move = (label, value) =>
      inEditor(
        tab,
        (root, label, value) => {
          const input = root.querySelector(`[aria-label="${label}"]`)
          input.value = value
          input.dispatchEvent(new InputEvent('input', { bubbles: true }))
        },
        label,
        value
      )
    await move('Start of the clip', 8.7)
    await sleep(100)
    await move('End of the clip', 15)
    await sleep(100)
    // There is a complete picture every two seconds, and a clip can only start there.
    assert.equal(await inEditor(tab, (root) => root.querySelector('[aria-label="Start of the clip"]').value), '8')
    assert.equal(await inEditor(tab, (root) => root.querySelector('output').textContent), '0:07')
  })
  await t.test('the file has the chosen part', async () => {
    await press(tab, 'Save clip')
    const [name] = await until(() => clips().length && clips(), 'the file')
    assert.match(name, /^serpents \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.mp4$/)
    const video = await look(tab, name)
    assert.ok(Math.abs(video.duration - 7) < 0.15, `it is ${video.duration} seconds long`)
    assert.deepEqual([video.videoWidth, video.videoHeight, video.sound], [640, 360, true])
    assert.equal(await tab.evaluate(() => document.querySelectorAll('[data-serpents=clip-editor]').length), 0)
  })
  await tab.close()
})

test('makes one video out of a stream that changed its quality', async () => {
  const tab = await openStream('https://www.twitch.tv/serpents?change=10', 18)
  await openEditor(tab)
  const before = clips()
  await press(tab, 'Save clip')
  const name = await until(() => clips().find((name) => !before.includes(name)), 'the file', 60)
  const video = await look(tab, name)
  assert.ok(Math.abs(video.duration - 18) < 2, `it is ${video.duration} seconds long`)
  assert.deepEqual([video.videoWidth, video.videoHeight, video.sound], [640, 360, true])
  await tab.close()
})

test('has what happened before somebody opened the stream', async (t) => {
  const tab = await openStream('https://www.twitch.tv/serpents?joined=14', 17)
  const label = () => inEditor(tab, (root) => root.querySelector('[role=status]')?.textContent)
  const longest = () => inEditor(tab, (root) => Number(root.querySelector('[aria-label="End of the clip"]').max))
  await openEditor(tab)
  await t.test('and shows the rest until that is there', async () => {
    assert.ok(Math.abs((await longest()) - 4.5) < 1, `${await longest()} seconds`)
    assert.equal(await label(), 'Getting the rest of the last minute.')
  })
  await t.test('in one piece with the recording', async () => {
    await until(async () => (await longest()) > 17, 'the longer recording')
    assert.equal(await label(), undefined)
    await app.shot(tab, 'clip-earlier')
    const before = clips()
    await press(tab, 'Save clip')
    // Cutting takes only a moment. If the two parts did not fit together, the picture would have to be made again.
    const name = await until(() => clips().find((name) => !before.includes(name)), 'the file', 5)
    const video = await look(tab, name)
    assert.ok(Math.abs(video.duration - 18.5) < 1, `it is ${video.duration} seconds long`)
    assert.deepEqual([video.videoWidth, video.videoHeight, video.sound], [640, 360, true])
  })
  await tab.close()
})

test('also where picture and sound come in the same pieces', async () => {
  const tab = await openStream('https://www.twitch.tv/serpents?both', 17)
  await openEditor(tab)
  await until(() => inEditor(tab, (root) => Number(root.querySelector('[aria-label="End of the clip"]').max) > 17), 'the longer recording')
  const before = clips()
  await press(tab, 'Save clip')
  const name = await until(() => clips().find((name) => !before.includes(name)), 'the file', 5)
  const video = await look(tab, name)
  assert.ok(Math.abs(video.duration - 18.5) < 1, `it is ${video.duration} seconds long`)
  assert.deepEqual([video.videoWidth, video.videoHeight, video.sound], [640, 360, true])
  await tab.close()
})

test('has the last minute after a stutter too', async (t) => {
  // The connection is gone for ten seconds. After eight seconds, the player goes on with the 14th.
  const save = async (channel, expected) => {
    const tab = await app.open(`https://www.twitch.tv/${channel}?breaks=4-14`)
    const time = () => tab.evaluate(() => document.querySelector('video').currentTime)
    await until(async () => (await time()) > 7.5, 'the stutter', 20)
    await until(async () => (await time()) < 1, 'what is live', 20)
    await until(async () => (await time()) > 4, 'the rest', 20)
    await openEditor(tab)
    await until(() => inEditor(tab, (root, expected) => Number(root.querySelector('[aria-label="End of the clip"]').max) > expected - 1.5, expected), 'the whole recording')
    await app.shot(tab, `clip-after-stutter-${channel}`)
    const before = clips()
    await press(tab, 'Save clip')
    // This only cuts, so the parts have to fit together.
    const name = await until(() => clips().find((name) => !before.includes(name)), 'the file', 5)
    const video = await look(tab, name)
    assert.ok(Math.abs(video.duration - expected) < 1.5, `it is ${video.duration} seconds long`)
    assert.deepEqual([video.videoWidth, video.videoHeight, video.sound], [640, 360, true])
    await tab.close()
  }
  await t.test('without what somebody missed', () => save('others', 12.5))
  await t.test('or with it, if the channel saves its streams', () => save('serpents', 18.5))
})

test('says when a channel does not save its streams', async () => {
  const tab = await openStream('https://www.twitch.tv/others?joined=14', 17)
  await openEditor(tab)
  await until(() => inEditor(tab, (root) => /does not save/.test(root.querySelector('[role=status]')?.textContent)), 'the note')
  assert.ok(await inEditor(tab, (root) => [...root.querySelectorAll('button')].some(({ textContent }) => textContent === 'Save clip')))
  await tab.close()
})

test('can be switched off', async () => {
  await app.change({ twitch: { clips: false } })
  await until(async () => !(await scripts()).includes('clips.js'), 'the change')
  const tab = await app.open('https://www.twitch.tv/serpents')
  await sleep(1500)
  assert.equal(await tab.$('[data-serpents]'), null)
  await tab.close()
})
