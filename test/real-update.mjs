import { sleep, start, until } from './browser.mjs'
const app = await start({ online: true })
await app.change({})
const tab = await app.open('settings.html#about')
const text = () => tab.evaluate(() => document.querySelector('main').innerText.replace(/\s+/g, ' ').slice(0, 260))
console.log('about:', await text())
if (process.argv[2] === 'after') {
  await tab.evaluate(() => [...document.querySelectorAll('button')].find((b) => /check/i.test(b.textContent))?.click()); await sleep(4000)
  console.log('after the update:', await text()); await app.stop(); process.exit(0)
}
const started = Date.now()
const seconds = () => Math.round((Date.now() - started) / 1000)
// Nobody presses anything: the browser looks by itself a minute after its start.
await until(async () => (await app.stored('local', 'update'))?.version, 'the new version', 200)
console.log('found after', seconds(), 's:', JSON.stringify(await app.stored('local', 'update')))
console.log('about:', await text())
await until(async () => { const { state } = (await app.stored('session', 'updating')) ?? {}; if (state === 'failed') throw new Error('it failed'); return state === 'ready' }, 'the download', 240)
console.log('downloaded after', seconds(), 's; about:', await text())
const closed = new Promise((resolve) => app.browser.process().once('exit', resolve))
void app.browser.close()
await Promise.race([closed, sleep(60_000)])
process.exit(0)
