// Tests the protection against scam sites. All sites here are pretend ones.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { ID, scamSites, sleep, start, until } from './browser.mjs'

const WARNING = `chrome-extension://${ID}/warning.html`
let app
before(async () => {
  app = await start()
  await app.change({})
})
after(() => app?.stop())

const reached = (host) => app.requests.some((request) => request.startsWith(`${host}/`))

/** Opens an address like a link on another site would, and returns the tab. */
async function follow(address) {
  const tab = await app.open('https://example.org/')
  await tab.evaluate((address) => {
    document.body.innerHTML = '<a id="link">link</a>'
    document.getElementById('link').href = address
  }, address)
  await tab.click('#link')
  return tab
}

const warned = (tab, why, name) =>
  until(() => {
    const url = tab.url()
    return url.startsWith(`${WARNING}?`) && url.includes(`why=${why}`) && (!name || url.includes(`name=${name}`))
  }, `the warning "${why}" instead of ${tab.url()}`)

const press = (tab, text) =>
  tab.evaluate((text) => [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === text).click(), text)

test('downloads the list of scam sites by itself', async () => {
  await until(async () => (await app.stored('local', 'scamList'))?.count === scamSites.length, 'the list', 20)
})

test('known scam sites', async (t) => {
  await t.test('do not open, also through a short link', async () => {
    const tab = await follow('https://stolen-accounts.xyz/login')
    await warned(tab, 'list')
    await tab.waitForSelector('h1')
    await app.shot(tab, 'warning-list')
    await warned(await follow('https://short.link/to/https%3A%2F%2Fwww.stolen-accounts.xyz%2F'), 'list')
    assert.ok(!reached('stolen-accounts.xyz') && !reached('www.stolen-accounts.xyz'), 'the site was asked for something')
  })
  await t.test('go back leads to the page before', async () => {
    const tab = await follow('https://stolen-accounts.xyz/')
    await warned(tab, 'list')
    await tab.waitForSelector('.warning .primary')
    await press(tab, 'Go back')
    await until(() => tab.url() === 'https://example.org/', 'the page before')
  })
  await t.test('open anyway works until the site is closed, and leaves nothing behind', async () => {
    const tab = await follow('https://stolen-accounts.xyz/remember')
    await warned(tab, 'list')
    await tab.waitForSelector('.warning .primary')
    await press(tab, 'Open anyway')
    await until(() => tab.url() === 'https://stolen-accounts.xyz/remember', 'the site')
    await tab.evaluate(() => localStorage.setItem('seen', 'yes'))
    await tab.goto('https://stolen-accounts.xyz/other')
    assert.match(await tab.evaluate(() => document.cookie), /seen=yes/)
    await tab.goto('https://example.org/')
    await until(async () => Object.keys((await app.stored('local', 'opened')) ?? {}).length === 0, 'the end of the permission')
    const visits = () => app.worker.evaluate(() => chrome.history.search({ text: 'stolen-accounts', startTime: 0 }).then((all) => all.map(({ url }) => url)))
    await until(async () => !(await visits()).some((url) => url.startsWith('https://stolen-accounts.xyz')), 'the empty history')
    await tab.goto('https://stolen-accounts.xyz/other').catch(() => undefined)
    await warned(tab, 'list')
    // Look at what the site finds when it is opened once more.
    await tab.waitForSelector('.warning .primary')
    await press(tab, 'Open anyway')
    await until(() => tab.url() === 'https://stolen-accounts.xyz/other', 'the site')
    assert.deepEqual(await tab.evaluate(() => [document.cookie, localStorage.getItem('seen')]), ['', null])
    await tab.close()
  })
  await t.test('can be trusted', async () => {
    const tab = await follow('https://also-bad.xyz/')
    await warned(tab, 'list')
    await tab.waitForSelector('.warning .primary')
    await press(tab, 'Always trust this site')
    await until(() => tab.url() === 'https://also-bad.xyz/', 'the site')
    assert.deepEqual((await app.settings()).security.trusted, ['also-bad.xyz'])
    await tab.goto('https://example.org/')
    await tab.goto('https://also-bad.xyz/again')
    assert.equal(tab.url(), 'https://also-bad.xyz/again')
    await app.change({ security: { trusted: [] } })
    await until(async () => JSON.parse(await app.stored('local', 'rulesFor')).trusted.length === 0, 'the new rules')
    await tab.goto('https://also-bad.xyz/again').catch(() => undefined)
    await warned(tab, 'list')
  })
})

test('imitated addresses', async (t) => {
  // These come from real scam links, but the tests never leave this computer.
  for (const [address, name] of [
    ['www.roblox.com.am', 'Roblox'],
    ['www.roblox.com.gt', 'Roblox'],
    ['rob1ox-servers.com', 'Roblox'],
    ['roblox.ly', 'Roblox'],
    ['dlscord.gift', 'Discord'],
    ['steamcommunity.com.ru', 'Steam'],
    ['login-roblox.com', 'Roblox']
  ]) {
    await t.test(`${address} never opens`, async () => {
      const tab = await follow(`https://${address}/users/1/profile`)
      await warned(tab, 'address', name)
      if (address === 'www.roblox.com.am') {
        await tab.waitForSelector('mark')
        assert.equal(await tab.$$eval('mark', (all) => all.map((mark) => mark.textContent).join('')), '.am')
        await app.shot(tab, 'warning-address')
      }
      await tab.close()
      assert.ok(!reached(address), 'the site was asked for something')
    })
  }
  await t.test('misspellings get a warning', async () => {
    await warned(await follow('https://robllox.com/'), 'address', 'Roblox')
    await warned(await follow('https://steamcommuniyt.com/'), 'address', 'Steam')
  })
  await t.test('real addresses and similar words open', async () => {
    for (const address of ['www.roblox.com', 'discord.gg', 'store.steampowered.com', 'roblox.fandom.com', 'discard.com', 'www.google.com.au']) {
      const tab = await app.open(`https://${address}/`)
      assert.equal(tab.url(), `https://${address}/`)
      await tab.close()
    }
  })
})

test('pages of unknown sites', async (t) => {
  for (const [path, why] of [['fake-login', 'login'], ['copied-login', 'login'], ['cookie', 'cookie']]) {
    await t.test(`${path} gets a warning`, async () => {
      const tab = await follow(`https://unknown-site.xyz/${path}`)
      await warned(tab, why, 'Roblox')
      await tab.waitForSelector('h1')
      await app.shot(tab, `warning-${path}`)
      await press(tab, 'Go back')
      await until(() => tab.url() === 'https://example.org/', 'the page before')
    })
  }
  await t.test('pages on free hosting are not well known', async () => {
    await warned(await follow('https://somebody.github.io/fake-login'), 'login', 'Roblox')
  })
  await t.test('a login form that appears later gets a warning', async () => {
    const tab = await app.open('https://unknown-site.xyz/late-login')
    assert.equal(tab.url(), 'https://unknown-site.xyz/late-login')
    await tab.click('button')
    await tab.click('input[type=password]')
    await warned(tab, 'login', 'Roblox')
  })
  await t.test('normal pages stay as they are', async () => {
    for (const address of ['unknown-site.xyz/shop-login', 'unknown-site.xyz/forum', 'www.roblox.com/fake-login', 'github.com/fake-login']) {
      const tab = await app.open(`https://${address}`)
      await tab.click('input[type=password]')
      await sleep(400)
      assert.equal(tab.url(), `https://${address}`)
      await tab.close()
    }
  })
})

test('programs from unknown sites', async (t) => {
  const question = () => until(() => app.browser.targets().find((target) => target.url().includes('question.html')), 'the question').then((target) => target.page())
  const files = () => readdirSync(app.downloads).filter((name) => !name.startsWith('.') && !/crdownload|tmp$/.test(name))
  const noQuestion = async () => {
    await sleep(900)
    assert.ok(!app.browser.targets().some((target) => target.url().includes('question.html')), 'there was a question')
  }

  await t.test('are not kept after a no', async () => {
    const tab = await app.open('https://unknown-site.xyz/files')
    await tab.click('#here')
    const window = await question()
    await window.waitForSelector('.file')
    assert.equal(await window.$eval('.file', (file) => file.textContent), 'setup.exe')
    assert.deepEqual(files(), [])
    // The test browser makes every window as large as the first one.
    await app.worker.evaluate(() => chrome.windows.getAll({ windowTypes: ['popup'] }).then(([{ id }]) => chrome.windows.update(id, { width: 500, height: 360 })))
    await sleep(400)
    await app.shot(window, 'question')
    await press(window, 'Don’t download').catch(() => undefined)
    await until(() => !app.browser.targets().some((target) => target.url().includes('question.html')), 'the closed question')
    await sleep(500)
    assert.deepEqual(files(), [])
  })
  await t.test('are downloaded after a yes', async () => {
    const tab = await app.open('https://unknown-site.xyz/files')
    await tab.click('#picture')
    const window = await question()
    await window.waitForSelector('.error')
    await press(window, 'Download').catch(() => undefined)
    await until(() => files().includes('picture.jpg.exe'), 'the file')
  })
  await t.test('closing the window means no', async () => {
    const tab = await app.open('https://unknown-site.xyz/files')
    await tab.click('#zip')
    const window = await question()
    await window.waitForSelector('.file')
    await window.close()
    await sleep(1500)
    assert.ok(!files().includes('game.zip'))
  })
  await t.test('places for uploads count as unknown', async () => {
    const tab = await app.open('https://github.com/files')
    await tab.click('#here')
    const window = await question()
    await window.waitForSelector('.file')
    await press(window, 'Don’t download').catch(() => undefined)
    await until(() => !app.browser.targets().some((target) => target.url().includes('question.html')), 'the closed question')
  })
  await t.test('there is no question about other files and well-known sites', async () => {
    let tab = await app.open('https://unknown-site.xyz/files')
    await tab.click('#text')
    await until(() => files().includes('readme.pdf'), 'the document')
    tab = await app.open('https://www.python.org/files')
    await tab.click('#here')
    await noQuestion()
    await until(() => files().includes('setup.exe'), 'the program')
    await tab.click('#unknown')
    await noQuestion()
  })
})

test('finds sites that were opened before they were on the list', async () => {
  const site = 'new-scam.xyz'
  const visit = await app.open(`https://${site}/remember`)
  await visit.goto('https://example.org/')
  scamSites.push(site)
  const tab = await app.open('settings.html#security')
  await tab.waitForSelector('.actions button')
  await app.shot(tab, 'settings-security')
  await press(tab, 'Download now')
  const [found] = await until(async () => {
    const all = await app.stored('local', 'found')
    return all?.length ? all : null
  }, 'the found site')
  assert.equal(found.site, site)
  const start = await app.open('newtab.html')
  await start.waitForSelector('.notice')
  await app.shot(start, 'notice')
  await until(async () => {
    // There is one notice after the other.
    if (await start.$('.notice')) await press(start, 'Got it').catch(() => undefined)
    return !(await start.$('.notice'))
  }, 'the notices to go away')
  await press(tab, 'Clean now')
  await until(() => tab.evaluate(() => document.body.textContent.includes('no scam site in your history')), 'the answer')
})

test('the settings', async (t) => {
  const tab = await app.open('settings.html#security')
  await tab.waitForSelector('.actions button')
  await t.test('show every warning with pretend sites', async () => {
    await press(tab, 'Test')
    await tab.waitForSelector('.tests')
    await app.shot(tab, 'settings-security-test')
    for (const [i, why] of ['list', 'address', 'login'].entries()) {
      const pages = new Set(await app.browser.pages())
      await tab.bringToFront()
      await tab.evaluate((i) => document.querySelectorAll('.tests button')[i].click(), i)
      const opened = await until(async () => (await app.browser.pages()).find((page) => !pages.has(page)), 'the new tab')
      await warned(opened, why)
      await opened.waitForSelector('.test')
      await app.shot(opened, `test-${why}`)
      await opened.close()
    }
    await tab.bringToFront()
    await tab.evaluate(() => document.querySelectorAll('.tests button')[3].click())
    const window = await until(() => app.browser.targets().find((target) => target.url().includes('question.html')), 'the question').then((target) => target.page())
    await window.waitForSelector('.file')
    await press(window, 'Don’t download').catch(() => undefined)
    await sleep(500)
    assert.ok(!readdirSync(app.downloads).includes('pretend-program.exe'))
  })
  await t.test('clear the list and switch the checks off', async () => {
    await press(tab, 'Clear')
    await until(async () => (await app.stored('local', 'scamList')).count === 0, 'the empty list')
    await until(async () => JSON.parse(await app.stored('local', 'rulesFor')).list === 0, 'the new rules')
    let site = await app.open('https://also-bad.xyz/cleared')
    assert.equal(site.url(), 'https://also-bad.xyz/cleared')
    await app.change({ security: { unknownSites: false, programs: false } })
    await until(() => app.worker.evaluate(async () => !(await chrome.declarativeNetRequest.getEnabledRulesets()).includes('addresses')), 'the rules to go')
    site = await app.open('https://rob1ox-servers.com/fake-login')
    await sleep(400)
    assert.equal(site.url(), 'https://rob1ox-servers.com/fake-login')
    await app.change({ security: { unknownSites: true, programs: true } })
    await until(() => app.worker.evaluate(async () => (await chrome.declarativeNetRequest.getEnabledRulesets()).includes('addresses')), 'the rules to come back')
  })
})

test('private windows are protected too', async () => {
  await app.worker.evaluate(() => chrome.windows.create({ incognito: true, url: 'https://example.org/private' }))
  const target = await app.browser.waitForTarget((target) => target.url() === 'https://example.org/private')
  const tab = await target.page()
  await sleep(1500)
  await tab.goto('https://www.roblox.com.am/').catch(() => undefined)
  await warned(tab, 'address', 'Roblox')
  await tab.waitForSelector('h1')
  assert.ok(!(await tab.$$eval('button', (all) => all.map((button) => button.textContent))).includes('Always trust this site'))
  await press(tab, 'Open anyway')
  await until(() => tab.url() === 'https://www.roblox.com.am/', 'the site')
  await tab.goto('https://unknown-site.xyz/fake-login')
  await warned(tab, 'login', 'Roblox')
})

test('there were no errors on the pages', () => assert.deepEqual(app.problems.filter((problem) => !problem.includes('BLOCKED_BY_CLIENT')), []))
