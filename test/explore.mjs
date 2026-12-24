// Which of our features breaks the cookie banner of Twitch?
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start, until } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS
const screen = (name) => { mkdirSync(shots, { recursive: true }); execFileSync('import', ['-window', 'root', join(shots, `banner-${name}.png`)]) }
const banner = () => {
  const b = [...document.querySelectorAll('.consent-banner, [class*="consent"], [data-a-target*="consent"], [class*="cookie" i]')].find((e) => e.getBoundingClientRect().height > 20)
  const buttons = [...document.querySelectorAll('button')].filter((x) => /^(Accept|Reject|Customize|Proceed|Cookies & Ads Choices)$/i.test(x.textContent.trim()) && x.getBoundingClientRect().height > 5)
  return { there: buttons.length > 0, buttons: buttons.map((x) => [x.textContent.trim(), x.dataset.aTarget]), box: b?.className?.slice?.(0, 100) }
}
const variants = {
  all: {},
  'trackers off': { privacy: { blockTrackers: false } },
  'twitch ads off': { twitch: { blockAds: false } },
  'clips off': { twitch: { clips: false } },
  'everything off': { privacy: { blockTrackers: false }, twitch: { blockAds: false, clips: false } }
}
for (const eu of [false, true]) for (const [name, change] of Object.entries(variants)) {
  const app = await start({ online: true })
  await app.change(change)
  await sleep(2500)
  const tab = await app.browser.newPage()
  const log = []
  let clicked = false
  tab.on('requestfailed', (r) => log.push(`${clicked ? 'AFTER ' : ''}failed ${r.failure()?.errorText} ${r.method()} ${r.url().slice(0, 140)}`))
  tab.on('request', (r) => clicked && log.push(`AFTER request ${r.method()} ${r.url().slice(0, 120)} ${/gql/.test(r.url()) ? (r.postData() ?? '').slice(0, 200) : ''}`))
  tab.on('pageerror', (e) => log.push(`${clicked ? 'AFTER ' : ''}error ${e.message.slice(0, 300)}`))
  tab.on('console', (m) => /error|warn/.test(m.type()) && !/AD DEBUG/.test(m.text()) && log.push(`${clicked ? 'AFTER ' : ''}console ${m.text().slice(0, 260)}`))
  if (eu) await tab.evaluateOnNewDocument(() => {
    const real = window.fetch
    const change = (text) => text.replace(/"countryCode":"[A-Z]{2}"/g, '"countryCode":"FI"').replace(/"isEuropeanUnion":false/g, '"isEuropeanUnion":true')
    window.fetch = async function (...a) {
      const r = await real.apply(this, a)
      if (!/gql\.twitch/.test(r.url)) return r
      const text = await r.clone().text()
      if (/countryCode|onsent|uropean|ookie/.test(text)) console.warn('GQL', text.replace(/\s+/g, ' ').match(/.{0,120}(countryCode|onsent|uropean|ookie).{0,300}/)?.[0])
      return new Response(change(text), { status: r.status, headers: r.headers })
    }
  })
  await tab.goto('https://www.twitch.tv/twitch', { waitUntil: 'load' }).catch((e) => log.push(e.message))
  let state
  for (let i = 0; i < 25 && !(state = await tab.evaluate(banner)).there; i++) await sleep(800)
  await sleep(2500)
  screen(`${eu ? 'eu' : 'us'}-${name.replace(/ /g, '-')}-1`)
  const label = state.buttons.some(([t]) => t === 'Accept') ? 'Accept' : 'Proceed'
  clicked = true
  const h = await tab.evaluateHandle((label) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label), label).then((x) => x.asElement())
  if (h) await h.click().catch((e) => log.push('click ' + e.message))
  await sleep(4000)
  const after = await tab.evaluate(banner)
  screen(`${eu ? 'eu' : 'us'}-${name.replace(/ /g, '-')}-2`)
  console.log(`RESULT ${eu ? 'EU' : 'US'} [${name}] before ${JSON.stringify(state)} after ${JSON.stringify(after)}`)
  for (const line of [...new Set(log)].filter((l) => /^AFTER|BLOCKED|GQL|error/i.test(l)).slice(0, 45)) console.log('   ', line)
  await app.stop()
}
process.exit(0)
