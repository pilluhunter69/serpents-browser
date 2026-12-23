import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, before, test } from 'node:test'
import { start, until } from './browser.mjs'

// yt-dlp is not part of the browser, so a pretend one takes its place. On Windows
// it would have to be a real program, so there build/windows/test.ps1 uses the
// real one instead.
const PRETEND = `#!/bin/sh
while [ $# -gt 1 ]; do
  case "$1" in --paths) folder=$2 ;; --preset-alias) kind=$2 ;; esac
  shift
done
case "$1" in *private*) echo "ERROR: [youtube] private: This video is private; please report this issue on GitHub" >&2; exit 1 ;; esac
echo "@serpents title A nice video"
for done in 100 200 300 400; do echo "@serpents progress $done 400 avc1"; sleep 0.4; done
echo "$1" > "$folder/A nice video.$kind"
echo "@serpents file $folder/A nice video.$kind"
`
const linux = process.platform === 'linux'
const tools = mkdtempSync(join(tmpdir(), 'serpents-tools-'))
if (linux) {
  writeFileSync(join(tools, 'yt-dlp'), PRETEND)
  chmodSync(join(tools, 'yt-dlp'), 0o755)
  process.env.PATH = tools + delimiter + process.env.PATH
}

function youtube(request, response) {
  if (request.headers.host !== 'www.youtube.com') return false
  response.setHeader('content-type', 'text/html')
  response.end(`<!doctype html><title>(2) A nice video - YouTube</title><style>body { background: #222 }</style>
    <div id="movie_player" style="width: 640px; height: 48px; background: #000"><div class="ytp-right-controls" style="float: right; height: 48px"></div></div>`)
  return true
}

let app
before(async () => {
  app = await start({ answer: youtube })
  await until(() => app.worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).some(({ id }) => id === 'youtube')), 'the script for YouTube')
})
after(async () => {
  await app?.stop()
  rmSync(tools, { recursive: true, force: true })
})

const text = (tab, selector) => tab.evaluate((selector) => document.querySelector(selector)?.textContent, selector)
const press = (tab, name) => tab.evaluate((name) => [...document.querySelectorAll('button')].find((button) => button.textContent === name).click(), name)

async function openWindow(address) {
  const page = await app.open(address)
  const button = await until(() => page.evaluateHandle(() => document.querySelector('[data-serpents=download]')?.shadowRoot.querySelector('button')).then((found) => found.asElement()), 'the button on the player')
  await button.click()
  const window = await until(async () => (await app.browser.pages()).find((tab) => tab.url().includes('/download.html')), 'the window')
  await until(() => window.evaluate(() => document.querySelector('.download footer button')), 'its content')
  return { page, window }
}

test('the button on YouTube opens a window for the video', async () => {
  const { page, window } = await openWindow('https://www.youtube.com/watch?v=abc')
  assert.equal(await text(window, '.title'), 'A nice video')
  assert.equal(await text(window, 'footer button'), linux ? 'Download' : 'Install yt-dlp')
  await app.shot(window, 'download')
  await window.close()
  await page.close()
})

test('saves a video and its sound', { skip: !linux }, async () => {
  const { page, window } = await openWindow('https://www.youtube.com/watch?v=abc')
  await press(window, 'Download')
  await until(() => window.evaluate(() => /Downloading the video, \d+%/.test(document.querySelector('.hint')?.textContent)), 'the progress')
  await app.shot(window, 'download-progress')
  await until(() => text(window, 'h1').then((title) => title === 'Done'), 'the end')
  assert.equal(await text(window, '.title'), 'A nice video.mp4')
  await app.shot(window, 'download-saved')
  assert.equal(readFileSync(join(app.downloads, 'A nice video.mp4'), 'utf8'), 'https://www.youtube.com/watch?v=abc\n')
  await window.close()

  const other = await app.open(`download.html?${new URLSearchParams({ address: 'https://youtu.be/abc', title: '' })}`)
  await until(() => other.evaluate(() => document.querySelectorAll('.kinds input').length === 2), 'the choice')
  await other.evaluate(() => document.querySelectorAll('.kinds input')[1].click())
  await press(other, 'Download')
  await until(() => existsSync(join(app.downloads, 'A nice video.mp3')), 'the sound')
  await other.close()
  await page.close()
})

test('tells why a video cannot be saved', { skip: !linux }, async () => {
  const window = await app.open(`download.html?${new URLSearchParams({ address: 'https://www.youtube.com/watch?v=private' })}`)
  await until(() => window.evaluate(() => document.querySelector('.kinds')), 'the choice')
  await press(window, 'Download')
  assert.equal(await until(() => text(window, '.error'), 'the problem'), 'This video is private')
  await app.shot(window, 'download-failed')
  await window.close()
})

test('can be switched off', async () => {
  await app.change({ youtube: { downloads: false } })
  await until(() => app.worker.evaluate(async () => !(await chrome.scripting.getRegisteredContentScripts()).some(({ id }) => id === 'youtube')), 'the change')
  const page = await app.open('https://www.youtube.com/watch?v=abc')
  await new Promise((resolve) => setTimeout(resolve, 1500))
  assert.equal(await page.$('[data-serpents]'), null)
  await page.close()
})
