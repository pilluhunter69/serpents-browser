// Starts a finished browser for the tests, with a new profile and a pretend
// internet: every address leads to a small web server in this program.
//
//   SERPENTS_BROWSER   path of the browser (chrome or chrome.exe)
//   SERPENTS_SHOTS     folder for screenshots of the pages (optional)
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import https from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import puppeteer from 'puppeteer-core'

export const ID = 'aecdahpdjihpmmciceembhccbjbmbihe'
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Waits until something is true, for at most ten seconds. */
export async function until(condition, what = 'the expected state', seconds = 10) {
  const end = Date.now() + seconds * 1000
  while (Date.now() < end) {
    const value = await condition()
    if (value) return value
    await sleep(100)
  }
  throw new Error(`waited ${seconds} seconds for ${what}`)
}

/** Sites on the pretend list of scam sites. It has to be long, because the browser refuses broken lists. */
export const scamSites = ['stolen-accounts.xyz', 'also-bad.xyz', ...Array.from({ length: 10_000 }, (_, i) => `scam-${i}.xyz`)]

const PAGES = {
  '/fake-login': '<title>Log in to Roblox</title><form><input name="user"><input type="password"></form>',
  '/late-login': `<title>Roblox</title><button onclick="document.body.innerHTML='<input id=user><input type=password>'">Log in</button>`,
  '/copied-login': '<title>Welcome</title><link rel="canonical" href="https://www.roblox.com/login"><input type="password">',
  '/shop-login': '<title>Log in - My shop</title><p>Log in with Discord or Google</p><input type="password">',
  '/forum': '<title>How to get better at Roblox - Forum</title><input type="password">',
  '/cookie': '<title>Free items</title><form>Paste your .ROBLOSECURITY here <textarea></textarea></form>',
  '/files': '<title>Files</title><a id="here" href="/setup.exe">setup</a> <a id="unknown" href="https://files.unknown-host.xyz/setup.exe">setup</a> <a id="picture" href="/picture.jpg.exe">picture</a> <a id="zip" href="/game.zip">game</a> <a id="text" href="/readme.pdf">readme</a>'
}

function page({ host, url }) {
  if (PAGES[url]) return `<!doctype html>${PAGES[url]}`
  const name = url.includes('unread') ? '(3) ' : ''
  const scripts = url.includes('trackers')
    ? '<script src="https://www.google-analytics.com/a.js"></script><script src="https://connect.facebook.net/en_US/fbevents.js"></script><script src="https://cdn.example.org/ok.js"></script>'
    : ''
  return `<!doctype html><title>${name}Page of ${host}</title><h1>${host}${url}</h1>${scripts}`
}

/**
 * With "online" the browser uses the real internet instead of the pretend one.
 * "answer" can answer requests in place of the pretend one; it returns whether it did.
 * "profile" is a folder to use and keep, for tests that start the browser again.
 * "options" are more options for the browser.
 */
export async function start({ online = false, answer, profile: kept, options = [] } = {}) {
  const executablePath = process.env.SERPENTS_BROWSER
  if (!executablePath) throw new Error('set SERPENTS_BROWSER to the path of the browser')
  const folder = mkdtempSync(join(tmpdir(), 'serpents-test-'))
  const [key, cert] = ['key.pem', 'cert.pem'].map((name) => join(folder, name))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=test'], { stdio: 'ignore' })
  const requests = []
  const server = https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (request, response) => {
    requests.push(request.headers.host + request.url)
    if (answer?.(request, response)) return
    if (request.url.endsWith('/tif.mini.txt')) {
      response.setHeader('access-control-allow-origin', '*')
      return response.end(`! A list\n${scamSites.map((site) => `||${site}^`).join('\n')}\n`)
    }
    if (request.url.startsWith('/to/')) return response.writeHead(302, { location: decodeURIComponent(request.url.slice(4)) }).end()
    if (/\.(exe|zip|pdf)$/.test(request.url)) {
      response.setHeader('content-disposition', 'attachment')
      return response.end('Not a real file')
    }
    if (request.url === '/remember') response.setHeader('set-cookie', 'seen=yes; Max-Age=100000')
    const script = request.url.endsWith('.js')
    response.setHeader('content-type', script ? 'text/javascript' : 'text/html')
    response.end(script ? `window['${request.headers.host}'] = true` : page({ host: request.headers.host, url: request.url }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))

  const profile = kept ?? join(folder, 'profile')
  const downloads = join(folder, 'downloads')
  mkdirSync(downloads)
  const preferences = join(profile, 'Default', 'Preferences')
  mkdirSync(join(profile, 'Default'), { recursive: true })
  if (!existsSync(preferences)) writeFileSync(preferences, JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false } }))
  const browser = await puppeteer.launch({
    executablePath,
    userDataDir: profile,
    headless: false,
    defaultViewport: null,
    // The usual test options switch off parts that should be tested.
    ignoreDefaultArgs: true,
    args: [
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--window-size=1400,880',
      ...options,
      ...(online ? [] : ['--no-proxy-server', '--ignore-certificate-errors', `--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`]),
      ...(process.platform === 'linux' ? ['--no-sandbox'] : [])
    ]
  })

  const worker = await until(
    () => browser.targets().find((target) => target.type() === 'service_worker' && target.url().includes(ID))?.worker(),
    'the background script',
    20
  )
  // On Windows it can be there a moment before the functions of the browser are.
  await until(() => worker.evaluate(() => typeof chrome !== 'undefined' && Boolean(chrome.storage)), 'the functions of the background script')
  const problems = []
  let shots = 0

  return {
    browser,
    worker,
    /** Folder for downloaded files. */
    downloads,
    /** Errors on the pages of the browser. */
    problems,
    /** Everything that was asked from the pretend internet, as "host/path". */
    requests,
    async open(address) {
      const tab = await browser.newPage()
      const url = address.includes('://') ? address : `chrome-extension://${ID}/${address}`
      if (url.includes(ID)) {
        tab.on('pageerror', (error) => problems.push(`${address}: ${error.message}`))
        tab.on('console', (message) => message.type() === 'error' && problems.push(`${address}: ${message.text()}`))
      }
      await tab.goto(url)
      await sleep(400)
      return tab
    },
    settings: () => worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings),
    change: (values) =>
      worker.evaluate(async (values) => {
        const { settings = {} } = await chrome.storage.local.get('settings')
        for (const [group, entries] of Object.entries(values)) settings[group] = { ...settings[group], ...entries }
        await chrome.storage.local.set({ settings, welcomed: true })
      }, values),
    stored: (area, name) => worker.evaluate(async (area, name) => (await chrome.storage[area].get(name))[name], area, name),
    /** A setting of Chromium itself. */
    preference: (name) => worker.evaluate((name) => new Promise((resolve) => chrome.settingsPrivate.getPref(name, (pref) => resolve(pref?.value))), name),
    async shot(tab, name) {
      if (!process.env.SERPENTS_SHOTS) return
      mkdirSync(process.env.SERPENTS_SHOTS, { recursive: true })
      await tab.screenshot({ path: join(process.env.SERPENTS_SHOTS, `${++shots}-${name}.png`) })
    },
    async stop() {
      await browser.close()
      server.close()
      server.closeAllConnections()
      rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
    }
  }
}
