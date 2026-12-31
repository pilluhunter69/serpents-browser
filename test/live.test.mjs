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

/** Opens a stream and writes down every second how much of it is loaded and not played yet. */
async function watch(address, seconds) {
  const tab = await app.browser.newPage()
  await tab.evaluateOnNewDocument(() => {
    // Half a minute without a stutter would take too long here.
    const { setTimeout } = window
    window.setTimeout = (work, time, ...rest) => setTimeout(work, time >= 30_000 ? time / 4 : time, ...rest)
    // What the engine gets to know, also from the script.
    window.orders = []
    const { postMessage } = Worker.prototype
    Worker.prototype.postMessage = function (order, ...rest) {
      if (order.funcName === 'setRebufferToLive') window.orders.push(order.args[0])
      return postMessage.call(this, order, ...rest)
    }
  })
  await tab.goto(address)
  await until(() => tab.evaluate(() => window.ready), 'the stream')
  const ahead = []
  for (let second = 0; second < seconds; second++) {
    ahead.push(await tab.evaluate(() => Number((document.querySelector('video').buffered.length && document.querySelector('video').buffered.end(0) - document.querySelector('video').currentTime).toFixed(1))))
    await sleep(1000)
  }
  const orders = await tab.evaluate(() => window.orders)
  await tab.close()
  return { ahead, orders }
}

test('goes on with what is live after a stutter', async () => {
  const { ahead } = await watch('https://www.twitch.tv/serpents?breaks=4-14', 20)
  assert.ok(ahead.at(-1) > 1 && ahead.at(-1) < 5.5, `seconds ahead: ${ahead}`)
  assert.ok(Math.max(...ahead) < 6, `it was behind: ${ahead}`)
})

test('waits for a calm moment when there is one stutter after another', async () => {
  const { ahead } = await watch('https://www.twitch.tv/serpents?breaks=4-14,15-25', 46)
  assert.ok(ahead.slice(26, 36).every((seconds) => seconds > 7), `it skipped again: ${ahead}`)
  assert.ok(ahead.at(-1) > 1 && ahead.at(-1) < 5.5, `it stayed behind: ${ahead}`)
})

test('leaves recordings alone', async () => {
  const { orders } = await watch('https://www.twitch.tv/videos/123?breaks=4-14', 3)
  assert.ok(!orders.includes(true), `orders: ${orders}`)
})

test('can be switched off', async () => {
  // Somebody may press the switch more than once.
  for (const stayLive of [false, true, false]) await app.change({ twitch: { stayLive } })
  await sleep(1000)
  assert.ok(!(await scripts()).includes('live.js'), 'it is still there')
  const { ahead } = await watch('https://www.twitch.tv/serpents?breaks=4-14', 20)
  assert.ok(ahead.at(-1) > 9, `seconds ahead: ${ahead}`)
})
