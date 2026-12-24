import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { sleep, start, until } from './browser.mjs'
import { twitch } from './twitch/answer.mjs'

/** Every request to the pretend Twitch, with the cookies that came along. */
const seen = []
const scripts = () => app.worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).flatMap(({ js }) => js))
let app
before(async () => {
  app = await start({
    answer(request, response) {
      seen.push({ address: request.headers.host + request.url, cookie: request.headers.cookie })
      return twitch(request, response)
    }
  })
  await until(async () => (await scripts()).includes('guest.js'), 'the scripts for Twitch')
})
after(() => app?.stop())

const guests = (tab) => tab.frames().filter((frame) => frame.name() === 'serpents-guest')
const inside = async (tab, host) => until(() => guests(tab).find((frame) => frame.url().startsWith(`https://${host}/`)), `the frame from ${host}`)
/** Whether something can be seen, and how much room it has. */
const height = (frame, selector) => frame.evaluate((selector) => document.querySelector(selector)?.getBoundingClientRect().height ?? 0, selector)

test('a channel that banned the user', async (t) => {
  const tab = await app.open('https://www.twitch.tv/banned')
  // The cookie is there now, so this is somebody with a login.
  await tab.reload()
  const chat = await inside(tab, 'www.twitch.tv')
  const stream = await inside(tab, 'player.twitch.tv')
  await t.test('is shown without the login', async () => {
    assert.equal(chat.url(), 'https://www.twitch.tv/embed/banned/chat?parent=www.twitch.tv&darkpopout')
    assert.equal(stream.url(), 'https://player.twitch.tv/?channel=banned&parent=www.twitch.tv')
    assert.equal(await tab.evaluate(() => document.cookie), 'login=secret')
    const asked = seen.filter(({ address }) => /\/embed\/|^player\./.test(address))
    assert.equal(asked.filter(({ address }) => !address.endsWith('.js')).length >= 2, true)
    assert.deepEqual(asked.map(({ cookie }) => cookie).filter((cookie) => cookie?.includes('login')), [])
  })
  await t.test('has only what works without a login', async () => {
    await until(() => height(chat, '.chat-line__message'), 'a message')
    for (const part of ['.consent-banner', '.stream-chat-header', '.chat-input']) assert.equal(await height(chat, part), 0, part)
  })
  await t.test('still lets people ask for an unban', async () => {
    assert.ok((await height(tab, '[data-test-selector=request-unban-link]')) > 10)
    assert.equal(await height(tab, '.banned-chat-overlay__halt'), 0)
    const [frame, all] = [await height(tab, '.chat-room__content > iframe'), await height(tab, '.chat-room__content')]
    assert.ok(frame > all * 0.7, `the chat has ${frame} of ${all}`)
  })
  await app.shot(tab, 'banned')
  await t.test('can be clipped', async () => {
    await until(() => stream.evaluate(() => window.ready), 'the stream')
    await stream.evaluate(() => (document.querySelector('video').currentTime = 20))
    await sleep(1500)
    await stream.evaluate(() => document.querySelector('[data-serpents=clip]').shadowRoot.querySelector('button').click())
    const save = () => stream.evaluate(() => [...(document.querySelector('[data-serpents=clip-editor]')?.shadowRoot.querySelectorAll('button') ?? [])].find((button) => button.textContent === 'Save clip')?.click() === undefined && Boolean(document.querySelector('[data-serpents=clip-editor]')?.shadowRoot.querySelector('footer')))
    await until(save, 'the editor')
    assert.match(await until(() => readdirSync(app.downloads).find((name) => name.endsWith('.mp4')), 'the file'), /^banned /)
  })
  await t.test('the frames go when the notices do', async () => {
    await tab.evaluate(() => document.querySelector('.overlay').remove())
    await until(() => guests(tab).length === 1, 'the chat to go')
    // Other notices of the player have one sentence and a button.
    await tab.evaluate(() => document.querySelector('.content-overlay-gate span').remove())
    await until(() => guests(tab).length === 0, 'the stream to go')
  })
  await tab.close()
})

test('nothing changes on other channels or when it is switched off', async () => {
  const other = await app.open('https://www.twitch.tv/serpents')
  await sleep(2500)
  assert.equal(guests(other).length, 0)
  await other.close()
  await app.change({ twitch: { showBanned: false } })
  await until(async () => !(await scripts()).includes('guest.js'), 'the script to go')
  const tab = await app.open('https://www.twitch.tv/banned')
  await sleep(2500)
  assert.equal(guests(tab).length, 0)
  await tab.close()
})
