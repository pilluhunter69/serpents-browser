// The European cookie banner of Twitch, with and without uBlock Origin Lite.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start, until } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS
const screen = (name) => { mkdirSync(shots, { recursive: true }); execFileSync('import', ['-window', 'root', join(shots, `banner-${name}.png`)]) }
const banner = () => [...document.querySelectorAll('button')].filter((x) => /^(Accept|Reject|Customize|Proceed)$/i.test(x.textContent.trim()) && x.getBoundingClientRect().height > 5).map((x) => x.textContent.trim())
const BLOCKER = 'ddkjiahejlhfcafbddmgiahcphecmpfh'
for (const [name, ubo, change] of [['all', false, {}], ['ubol', true, {}], ['ubol-only', true, { privacy: { blockTrackers: false }, twitch: { blockAds: false, clips: false } }], ['nothing', false, { privacy: { blockTrackers: false }, twitch: { blockAds: false, clips: false } }]]) {
  const app = await start({ online: true })
  await app.change(change)
  await sleep(2500)
  if (ubo) {
    const settings = await app.open('settings.html#ads')
    await until(() => settings.evaluate(() => document.querySelector('main .row .btn')?.textContent === 'Add ad blocker'), 'the offer')
    await settings.click('main .row .btn')
    await sleep(8000)
    for (const key of ['Tab', 'Return']) { execFileSync('xdotool', ['key', key]); await sleep(300) }
    console.log('blocker', await until(() => app.worker.evaluate((id) => chrome.management.get(id).then((e) => e.version, () => null), BLOCKER), 'the blocker', 40))
    await sleep(5000)
    await settings.close()
  }
  for (const [what, address] of [['channel', '/twitch'], ['live', null]]) {
    const tab = await app.browser.newPage()
    const log = []
    let clicked = false
    tab.on('requestfailed', (r) => log.push(`${clicked ? 'AFTER ' : ''}failed ${r.failure()?.errorText} ${r.method()} ${r.url().slice(0, 140)}`))
    tab.on('request', (r) => clicked && /gql/.test(r.url()) && log.push(`AFTER request ${(r.postData() ?? '').slice(0, 300)}`))
    tab.on('pageerror', (e) => log.push(`${clicked ? 'AFTER ' : ''}error ${e.message.slice(0, 300)}`))
    tab.on('console', (m) => /error/.test(m.type()) && !/AD DEBUG|GraphQL/.test(m.text()) && log.push(`${clicked ? 'AFTER ' : ''}console ${m.text().slice(0, 260)}`))
    await tab.evaluateOnNewDocument(() => {
      const real = window.fetch
      window.fetch = async function (...a) {
        const r = await real.apply(this, a)
        if (!/gql\.twitch/.test(r.url)) return r
        return new Response((await r.text()).replaceAll('"privacyLawName":"CCPA"', '"privacyLawName":"GDPR"'), { status: r.status, headers: r.headers })
      }
    })
    let path = address
    if (!path) {
      await tab.goto('https://www.twitch.tv/directory/all?sort=VIEWER_COUNT', { waitUntil: 'load' })
      path = await until(() => tab.evaluate(() => document.querySelector('a[data-a-target="preview-card-image-link"]')?.getAttribute('href')), 'a stream', 30)
    }
    await tab.goto('https://www.twitch.tv' + path, { waitUntil: 'load' }).catch((e) => log.push(e.message))
    let state = []
    for (let i = 0; i < 20 && !(state = await tab.evaluate(banner)).length; i++) await sleep(700)
    await sleep(3000)
    const scissors = await tab.evaluate(() => [document.querySelectorAll('.player-controls__right-control-group').length, document.querySelectorAll('[data-serpents=clip]').length])
    if (what === 'live') { await tab.mouse.move(600, 500); await tab.mouse.move(610, 505); await sleep(500) }
    screen(`${name}-${what}-1`)
    clicked = true
    const h = await tab.evaluateHandle(() => [...document.querySelectorAll('button')].find((b) => /^(Accept|Proceed)$/.test(b.textContent.trim()))).then((x) => x.asElement())
    if (h) await h.click().catch((e) => log.push('click ' + e.message))
    await sleep(4000)
    screen(`${name}-${what}-2`)
    console.log(`RESULT [${name}] ${what} ${path} before ${JSON.stringify(state)} after ${JSON.stringify(await tab.evaluate(banner))} controls/scissors ${JSON.stringify(scissors)}`)
    for (const line of [...new Set(log)].slice(0, 30)) console.log('   ', line)
    // The next page shows the banner again.
    for (const cookie of await tab.cookies()) await tab.deleteCookie(cookie)
    await tab.close()
  }
  await app.stop()
}
process.exit(0)
