import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { start, until } from './browser.mjs'

// An update changes the files of the browser but not the profile, and Chromium
// keeps a copy of the background script there. This plays an older version first.
function pagesFolder() {
  const program = dirname(process.env.SERPENTS_BROWSER)
  const version = readdirSync(program).find((name) => /^\d+(\.\d+){3}$/.test(name))
  return join(program, version ?? '', 'resources', 'serpents')
}
const folder = pagesFolder()
const files = ['background.js', 'version.json'].map((name) => [join(folder, name), readFileSync(join(folder, name))])
const profile = mkdtempSync(join(tmpdir(), 'serpents-profile-'))
const restore = () => files.forEach(([path, content]) => writeFileSync(path, content))
after(() => {
  restore()
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
})

test('an update replaces the background script', { skip: process.env.SERPENTS_STOCK }, async () => {
  writeFileSync(files[0][0], "chrome.storage.local.set({ settings: {}, welcomed: true, ranBefore: 'old' })")
  writeFileSync(files[1][0], JSON.stringify({ version: '0.0.1', extension: '0.0.1.1' }))
  let app = await start({ profile })
  await until(() => app.stored('local', 'ranBefore'), 'the older version')
  const twitch = await app.open('https://www.twitch.tv/older')
  assert.equal(await twitch.evaluate(() => window.Worker.toString().includes('[native code]')), true)
  await app.stop()

  restore()
  app = await start({ profile })
  await until(() => app.worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length === 3), 'the scripts of the new version')
  const page = await app.open('https://www.twitch.tv/newer')
  assert.equal(await page.evaluate(() => window.Worker.toString().includes('[native code]')), false)
  await app.stop()
})
