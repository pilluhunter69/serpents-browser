import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { start, until } from './browser.mjs'

const page = readFileSync(join(import.meta.dirname, 'soundcloud', 'page.html'))
const scripts = () => app.worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).flatMap(({ js }) => js))
let app
before(async () => {
  app = await start({
    answer({ headers: { host }, url }, response) {
      if (host !== 'soundcloud.com') return false
      response.setHeader('content-type', 'text/html')
      response.end(url === '/other' ? '<!doctype html><title>Other</title><body>Built in another way' : page)
      return true
    }
  })
  await until(async () => (await scripts()).includes('soundcloud.js'), 'the script for SoundCloud')
})
after(() => app?.stop())

const look = (tab) => tab.evaluate(() => document.documentElement.classList.contains('serpents-music'))
const side = (tab) => tab.evaluate(() => document.querySelectorAll('.serpents-side').length)
/** Left, top, right and bottom edge of a part of the page. */
const edges = (tab, selector) =>
  tab.evaluate((selector) => {
    const { left, top, right, bottom } = document.querySelector(selector).getBoundingClientRect()
    return { left, top, right, bottom }
  }, selector)

test('SoundCloud looks like a music player', async (t) => {
  const tab = await app.open('https://soundcloud.com/discover')
  await until(() => side(tab), 'the list on the left')
  await app.shot(tab, 'soundcloud')
  await t.test('with a list, the page and the player next to each other', async () => {
    const [list, content, player, height] = [await edges(tab, '.serpents-side'), await edges(tab, '.l-content'), await edges(tab, '.playControls__inner'), await tab.evaluate(() => innerHeight)]
    assert.ok(list.left < 20 && list.right <= content.left, JSON.stringify({ list, content }))
    assert.ok(list.bottom <= player.top && player.bottom <= height && player.top > height - 100, JSON.stringify({ list, player, height }))
    const [previous, play, next] = [await edges(tab, '.playControls__prev'), await edges(tab, '.playControls__play'), await edges(tab, '.playControls__next')]
    assert.ok(previous.right <= play.left && play.right <= next.left)
    assert.equal(await tab.evaluate(() => getComputedStyle(document.querySelector('.l-sidebar-right')).display), 'none')
  })
  await t.test('whose links open without a new page, so the music goes on', async () => {
    const current = () => tab.evaluate(() => document.querySelector('.serpents-side [aria-current=page]')?.textContent)
    assert.equal(await current(), 'Home')
    await tab.evaluate(() => (window.kept = true))
    await tab.click('.serpents-side a[href="/you/likes"]')
    await until(async () => (await current()) === 'Liked songs', 'the mark on the open page')
    assert.deepEqual(await tab.evaluate(() => [window.kept, location.pathname]), [true, '/you/likes'])
  })
  await t.test('but not while a frame covers it', async () => {
    await tab.evaluate(() => document.body.classList.add('crossfade-iframe-active'))
    await until(async () => !(await look(tab)) && !(await side(tab)), 'the look to go')
    await tab.evaluate(() => document.body.classList.remove('crossfade-iframe-active'))
    await until(async () => (await look(tab)) && (await side(tab)) === 1, 'the look to come back')
  })
  await tab.close()
})

test('pages that are built in another way stay as they are', async () => {
  const tab = await app.open('https://soundcloud.com/other')
  await until(async () => !(await look(tab)) && !(await side(tab)), 'the look to go', 15)
  await tab.close()
})

test('the look can be switched off', async () => {
  await app.change({ soundcloud: { look: false } })
  await until(async () => !(await scripts()).includes('soundcloud.js'), 'the script to go')
  const tab = await app.open('https://soundcloud.com/discover')
  assert.deepEqual([await look(tab), await side(tab)], [false, 0])
  // Switched on again, it is there in open tabs too.
  await app.change({ soundcloud: { look: true } })
  await until(async () => (await look(tab)) && (await side(tab)) === 1, 'the look')
  assert.ok((await edges(tab, '.serpents-side')).left < 20)
  await tab.close()
})
