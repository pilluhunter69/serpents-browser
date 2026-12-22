// Tries what needs real servers: the list of scam sites, the web store, search
// and a few well-known sites. Not part of "npm test". It needs the internet and,
// for the question before adding an extension, xdotool (Linux) or PowerShell.
//
//   SERPENTS_BROWSER=path/to/chrome node --test online.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { ID, sleep, start, until } from './browser.mjs'

const shots = process.env.SERPENTS_SHOTS
const powershell = (script) => execFileSync('powershell', ['-NoProfile', '-Command', script])

/** Presses a key in the window that is in front, also outside of web pages. */
function press(key) {
  if (process.platform === 'linux') execFileSync('xdotool', ['key', key])
  else powershell(`(New-Object -ComObject WScript.Shell).SendKeys('${{ Tab: '{TAB}', Return: '{ENTER}' }[key]}')`)
}

/** A picture of the whole screen, with windows that are not web pages. */
function screen(name) {
  if (!shots) return
  mkdirSync(shots, { recursive: true })
  const path = join(shots, `online-${name}.png`)
  if (process.platform === 'linux') execFileSync('import', ['-window', 'root', path])
  else {
    powershell(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing
      $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      $picture = New-Object System.Drawing.Bitmap $area.Width, $area.Height
      [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
      $picture.Save('${path}')`)
  }
}

let app
before(async () => {
  app = await start({ online: true })
  await app.change({})
})
after(() => app?.stop())

test('gets the list of scam sites by itself', async () => {
  const list = await until(() => app.stored('local', 'scamList'), 'the list', 60)
  assert.ok(list.count > 50_000, `only ${list.count} sites`)
  const tab = await app.open('settings.html#security')
  await app.shot(tab, 'online-security')
  await tab.close()
})

test('searches with Google', async () => {
  const tab = await app.open('newtab.html')
  await tab.type('input[aria-label="Search or type an address"]', 'unity documentation')
  await tab.keyboard.press('Enter')
  await until(() => tab.url().startsWith('https://www.google.com/'), 'Google', 20)
  await sleep(2000)
  await app.shot(tab, 'online-search')
  await tab.close()
})

for (const site of ['www.youtube.com', 'discord.com', 'www.roblox.com', 'github.com', 'store.steampowered.com']) {
  test(`opens ${site} without a warning`, async () => {
    const tab = await app.open(`https://${site}/`)
    await sleep(5000)
    assert.equal(new URL(tab.url()).hostname, site)
    screen(site)
    await tab.close()
  })
}

test('plays the usual kinds of video and sound', async () => {
  const tab = await app.open('https://github.com/')
  const types = ['video/mp4; codecs="avc1.640028, mp4a.40.2"', 'video/webm; codecs="vp9, opus"', 'video/mp4; codecs="av01.0.08M.08"', 'audio/mpeg']
  assert.deepEqual(await tab.evaluate((types) => types.filter((type) => !MediaSource.isTypeSupported(type)), types), [])
  await tab.close()
})

test('adds an extension from the web store', async () => {
  // uBlock Origin Lite
  const id = 'ddkjiahejlhfcafbddmgiahcphecmpfh'
  const tab = await app.open(`https://chromewebstore.google.com/detail/${id}`)
  await sleep(6000)
  screen('store')
  // The button is the last thing on the page and lies in its lower right corner.
  const place = await tab.evaluate(() => {
    const box = document.documentElement.lastElementChild.getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, right: document.documentElement.clientWidth - box.right }
  })
  assert.equal(place.right, 24, 'the button is missing')
  await tab.mouse.click(place.x, place.y)
  await sleep(8000)
  screen('store-question')
  // "Cancel" is chosen at first, the button before it adds the extension.
  press('Tab')
  await sleep(300)
  screen('store-question-tab')
  press('Return')
  const installed = () => app.worker.evaluate((id) => chrome.management.get(id).then((extension) => extension.version, () => null), id)
  const version = await until(installed, 'the extension', 30).catch(() => null)
  screen('store-after')
  assert.ok(version, 'the extension was not added')
  console.log('added version', version)
})
