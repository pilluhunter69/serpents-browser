// Updates the installed browser with the installer on the Releases page, the way
// the browser does it. Only for Windows, see build/windows/test.ps1.
//
//   node update.mjs now|later NAME_OF_THE_RELEASE
import { start, until } from './browser.mjs'

const [how, name] = process.argv.slice(2)
const headers = process.env.GH_TOKEN ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {}
const release = await (await fetch(`https://api.github.com/repos/pilluhunter69/serpents-browser/releases/tags/${name}`, { headers })).json()
const file = release.assets.find(({ name }) => name === 'Serpents-Browser-Setup.exe')
const update = { version: '99.0.0', url: release.html_url, installer: { address: file.browser_download_url, checksum: file.digest.slice('sha256:'.length) }, checkedAt: Date.now() }

const app = await start({ online: true })
await app.change({})
const closed = new Promise((resolve) => app.browser.process().once('exit', resolve))
await app.worker.evaluate((update) => chrome.storage.local.set({ update }), update)
const state = () => app.stored('session', 'updating')
if (how === 'now') {
  const tab = await app.open('settings.html#about')
  await tab.waitForSelector('main .btn.primary')
  await tab.click('main .btn.primary')
  await until(async () => (await state())?.now, 'the start', 20)
  await app.shot(tab, 'update-now')
} else {
  await until(async () => {
    const { state: now } = (await state()) ?? {}
    if (now === 'failed') throw new Error('the update failed')
    return now === 'ready'
  }, 'the download', 240)
  void app.browser.close()
}
await Promise.race([closed, new Promise((_, reject) => setTimeout(reject, 240_000, new Error('the browser stays open')))])
console.log('the browser is closed')
process.exit(0)
