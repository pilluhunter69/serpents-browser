import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { sleep, start, until } from './browser.mjs'

let app
before(async () => {
  app = await start()
})
after(() => app?.stop())

test('starts with the new tab page and the side strip', { skip: process.env.SERPENTS_STOCK }, async () => {
  const addresses = (await app.browser.pages()).map((page) => page.url()).filter((url) => !url.endsWith('/sidebar.html'))
  assert.equal(addresses.length, 1, addresses.join(' '))
  assert.match(addresses[0], /newtab/)
  await until(() => app.browser.targets().some((target) => target.url().endsWith('/sidebar.html')), 'the side strip')
})

test('new tab page', async (t) => {
  const tab = await app.open('newtab.html')
  await t.test('welcomes the user once', async () => {
    await tab.waitForSelector('.welcome[open]')
    assert.ok(await tab.$('.welcome input[role=switch]'), 'the switch for Discord is missing')
    await app.shot(tab, 'welcome')
    await tab.click('.welcome .row .btn')
    const guide = await until(async () => (await app.browser.pages()).find((page) => page.url().endsWith('/settings.html#import')), 'the import page')
    await guide.close()
    await tab.bringToFront()
    await tab.click('.welcome .primary')
    await until(() => app.stored('local', 'welcomed'), 'the remembered welcome')
    await app.shot(tab, 'new-tab')
  })
  await t.test('offers an ad blocker until it is there or declined', async () => {
    await tab.waitForSelector('.offer')
    await app.shot(tab, 'newtab-offer')
    await tab.click('.offer .btn:not(.primary)')
    await until(async () => !(await tab.$('.offer')), 'the offer to go away')
    await tab.reload()
    await sleep(500)
    assert.equal(await tab.$('.offer'), null)
  })
  await t.test('adds and removes a favorite', async () => {
    const count = (await tab.$$('.favorites .name')).length
    await tab.click('.tile.add')
    await tab.waitForSelector('.dialog[open]')
    await tab.type('.dialog input', 'example.org/new')
    await tab.keyboard.press('Enter')
    await until(async () => (await app.settings())?.newTab.sites.at(-1).url === 'https://example.org/new', 'the new favorite')
    await tab.hover(`.favorites li:nth-child(${count})`)
    await tab.click(`.favorites li:nth-child(${count}) .edit`)
    await tab.waitForSelector('.dialog[open]')
    await tab.click('.dialog .plain')
    await until(async () => (await app.settings()).newTab.sites.length === count - 1, 'the removed favorite')
  })
  await t.test('refuses something that is not an address', async () => {
    await tab.click('.tile.add')
    await tab.waitForSelector('.dialog[open]')
    await tab.type('.dialog input', 'not an address')
    await tab.keyboard.press('Enter')
    await tab.waitForSelector('.dialog .error')
    await tab.keyboard.press('Escape')
  })
  await t.test('changes the order by dragging', async () => {
    const names = () => tab.$$eval('.favorites .name', (all) => all.map((name) => name.textContent))
    const [first] = await names()
    const from = await (await tab.$('.favorites li:nth-child(1)')).boundingBox()
    const to = await (await tab.$('.favorites li:nth-child(3)')).boundingBox()
    await tab.mouse.move(from.x + 39, from.y + 28)
    await tab.mouse.down()
    await tab.mouse.move(from.x + 60, from.y + 30, { steps: 4 })
    await tab.mouse.move(to.x + 45, to.y + 28, { steps: 12 })
    await sleep(200)
    await tab.mouse.up()
    await until(async () => (await app.settings()).newTab.sites[2].title === first, 'the new order')
    assert.equal((await names())[2], first)
  })
  await t.test('can be customized', async () => {
    await tab.click('.tools button')
    await sleep(500)
    await tab.click('.customize .toggle')
    await until(async () => !(await tab.$('.clock')), 'the clock to go away')
    const file = join(tmpdir(), 'serpents-test-picture.svg')
    writeFileSync(file, '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#222"/></svg>')
    await (await tab.$('.customize input[type=file]')).uploadFile(file)
    await until(async () => (await app.settings()).newTab.background?.startsWith('own:'), 'the own picture')
    await tab.reload()
    await until(() => tab.$eval('.background', (image) => image.src.startsWith('blob:') && image.naturalWidth > 0).catch(() => false), 'the picture after loading again')
    await app.change({ newTab: { background: null, clock: true } })
  })
  await t.test('keeps the pictures of an earlier version', async () => {
    const photos = (await tab.evaluate(async () => (await fetch('/backgrounds/index.json')).json())).map(({ file }) => file).filter((file) => !file.endsWith('.svg'))
    await until(() => app.stored('local', 'keptBackgrounds'), 'the copies')
    const kept = await tab.evaluate(async () => {
      const open = indexedDB.open('serpents')
      const db = await new Promise((resolve) => (open.onsuccess = () => resolve(open.result)))
      const store = db.transaction('kept', 'readwrite').objectStore('kept')
      const names = await new Promise((resolve) => (store.getAllKeys().onsuccess = ({ target }) => resolve(target.result)))
      const data = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"/>'], { type: 'image/svg+xml' })
      await new Promise((resolve) => (store.put({ file: 'old.jpg', name: 'Old', title: null, position: 9, data }, 'old.jpg').onsuccess = resolve))
      db.close()
      return names
    })
    assert.deepEqual(kept.sort(), photos.sort())
    await app.change({ newTab: { background: 'file:old.jpg' } })
    await tab.reload()
    await until(() => tab.$eval('.background', (image) => image.src.startsWith('blob:') && image.naturalWidth > 0).catch(() => false), 'the old picture')
    await app.change({ newTab: { background: null } })
  })
  await t.test('opens a typed address', async () => {
    await tab.type('.search input', 'example.org/typed')
    await tab.keyboard.press('Enter')
    await until(() => tab.url() === 'https://example.org/typed', 'the page')
  })
})

test('side strip', async (t) => {
  await app.change({ sidebar: { enabled: true, sites: [{ title: 'Example', url: 'https://example.org/' }, { title: 'Other', url: 'https://other.test/' }] } })
  const strip = await app.open('sidebar.html')
  const count = async () => (await app.browser.pages()).length
  await t.test('tells the window how wide it is', async () => assert.equal(await strip.title(), 'width:48'))
  await t.test('goes to an open tab or opens a new one', async () => {
    const before = await count()
    await strip.click('.sites a:nth-child(1)')
    await sleep(800)
    assert.equal(await count(), before)
    await strip.bringToFront()
    await strip.click('.sites a:nth-child(2)')
    await until(async () => (await count()) === before + 1, 'the new tab')
  })
  await t.test('marks the open site and shows unread messages', async () => {
    await app.open('https://example.org/unread')
    await until(() => strip.$eval('.sites a:nth-child(1)', (site) => site.getAttribute('aria-current') === 'page' && site.querySelector('.badge')?.textContent === '3'), 'the mark')
  })
  await t.test('can be switched off', async () => {
    await app.change({ sidebar: { enabled: false } })
    await until(async () => (await strip.title()) === 'width:0', 'the narrow strip')
    await app.change({ sidebar: { enabled: true } })
  })
})

test('settings page', async (t) => {
  const tab = await app.open('settings.html')
  for (const name of ['appearance', 'new-tab', 'strip', 'browser', 'ads', 'privacy', 'discord', 'import', 'advanced', 'about']) {
    await tab.evaluate((name) => (location.hash = name), name)
    await sleep(300)
    await app.shot(tab, `settings-${name}`)
  }
  await t.test("changes the browser's own settings", async () => {
    await tab.evaluate(() => (location.hash = 'browser'))
    await tab.waitForSelector('select')
    await tab.select('select', '1')
    await until(async () => (await app.preference('session.restore_on_startup')) === 1, 'the changed setting')
    await tab.select('select', '5')
  })
  await t.test('offers a new version', async () => {
    // There is no such file, so it stops before anything gets installed.
    const update = { version: '99.0.0', url: 'https://example.org/release', installer: { address: 'https://github.com/pilluhunter69/serpents-browser/releases/download/none/none.exe', checksum: '0'.repeat(64) }, checkedAt: Date.now() }
    await app.worker.evaluate((update) => chrome.storage.local.set({ update }), update)
    await tab.evaluate(() => (location.hash = 'about'))
    await until(() => tab.evaluate(() => document.querySelector('main .btn.primary')?.textContent === 'Try again'), 'the failed update', 30)
    await app.shot(tab, 'settings-update')
    const start = await app.open('newtab.html')
    await until(() => start.evaluate(() => document.querySelector('.update')?.textContent.includes('Download version 99.0.0')), 'the new version on the new tab')
    await start.close()
    await app.worker.evaluate(() => chrome.storage.local.set({ update: { version: '0.0.0', url: '', checkedAt: 0 } }))
    await until(async () => !(await app.stored('local', 'update')), 'the end of it')
  })
  await t.test('opens as serpents://settings', { skip: process.env.SERPENTS_STOCK }, async () => {
    const other = await app.browser.newPage()
    await other.goto('serpents://settings#privacy')
    assert.equal(await other.evaluate(() => location.pathname + location.hash), '/settings.html#privacy')
    await other.close()
  })
  await t.test('recolors the window', { skip: process.env.SERPENTS_STOCK }, async () => {
    await app.change({ appearance: { theme: 'graphite', accent: '#8E9B8A', compact: true } })
    await until(async () => (await app.preference('serpents.shade')) === 8, 'the shade')
    await until(async () => (await app.preference('serpents.accent')) === '#8E9B8A', 'the accent')
    await until(() => app.preference('serpents.compact'), 'the compact mode')
    await app.change({ appearance: { theme: 'dark', accent: '#A8A8A8', compact: false } })
    await until(async () => (await app.preference('serpents.shade')) === 0, 'the first shade')
  })
})

test('blocks trackers, counts them and can be switched off', async () => {
  const hosts = ['www.google-analytics.com', 'connect.facebook.net', 'cdn.example.org']
  const loaded = (tab) => tab.evaluate((hosts) => hosts.map((host) => Boolean(window[host])), hosts)
  assert.deepEqual(await loaded(await app.open('https://site.test/trackers')), [false, false, true])
  await until(async () => ((await app.stored('local', 'blocked')) ?? 0) >= 2, 'the count', 75)
  await app.change({ privacy: { blockTrackers: false } })
  await sleep(500)
  assert.deepEqual(await loaded(await app.open('https://site.test/trackers')), [true, true, true])
  await app.change({ privacy: { blockTrackers: true } })
})

test('there were no errors on the pages', () => assert.deepEqual(app.problems, []))
