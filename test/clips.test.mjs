import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { sleep, start, until } from './browser.mjs'

// A small stand-in for Twitch. It plays a stream of 24 seconds the same way.
const file = (name) => readFileSync(join(import.meta.dirname, 'twitch', name))
function twitch(request, response) {
  const { pathname } = new URL(request.url, 'https://www.twitch.tv')
  response.setHeader('access-control-allow-origin', '*')
  if (request.headers.host === 'assets.twitch.tv') {
    const script = pathname.endsWith('.js')
    response.setHeader('content-type', script ? 'text/javascript' : 'video/mp4')
    response.end(file(script ? 'player.js' : pathname.slice(1)))
  } else if (request.headers.host === 'www.twitch.tv') {
    response.setHeader('content-type', 'text/html')
    response.end(file('page.html'))
  } else return false
  return true
}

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

test('can be switched off', async () => {
  await app.change({ twitch: { clips: false } })
  await until(async () => !(await scripts()).includes('clips.js'), 'the change')
  const tab = await app.open('https://www.twitch.tv/serpents')
  await sleep(1500)
  assert.equal(await tab.$('[data-serpents]'), null)
  await tab.close()
})
