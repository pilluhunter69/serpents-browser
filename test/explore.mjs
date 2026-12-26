// SoundCloud's own small player works without an account. Do open and encrypted songs play in it, in this browser?
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const app = await start({ online: true, options: ['--autoplay-policy=no-user-gesture-required'] })
await app.change({}); await sleep(2500)
const tab = await app.browser.newPage()
const media = []
tab.on('response', (r) => { if (/\/media\/|license|m3u8|encrypted|\.m4s|\.mp4|\.mp3/i.test(r.url())) media.push(`${r.status()} ${r.url().replace(/\?.*/, '').slice(0, 110)}`) })
tab.on('console', (m) => /error|drm|eme|unsupported|key/i.test(m.text()) && console.log('   console', m.text().slice(0, 200)))
for (const [name, url] of [['open', 'https://soundcloud.com/playboicarti/rather-lie-1'], ['open', 'https://soundcloud.com/phonkvibesbr-978139927/vocenamira-slowed'], ['locked', 'https://soundcloud.com/octobersveryown/cold-shoulder'], ['locked', 'https://soundcloud.com/octobersveryown/nokia']]) {
  media.length = 0
  await tab.goto('https://example.org/'); await tab.evaluate((url) => { document.body.innerHTML = `<iframe id="p" width="700" height="300" allow="autoplay; encrypted-media" src="https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&auto_play=true"></iframe>` }, url)
  await sleep(6000)
  const frame = tab.frames().find((f) => /w\.soundcloud/.test(f.url()))
  await frame?.evaluate(() => { const b = document.querySelector('.playButton, button[title=Play], .soundHeader__actions button'); if (!document.querySelector('.playing, [class*=playing]')) b?.click() }).catch(() => undefined)
  await sleep(9000)
  console.log('PLAYS', name, url, await frame?.evaluate(() => JSON.stringify({ text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 260), playing: !!document.querySelector('.playing, [class*=playing]'), eme: typeof navigator.requestMediaKeySystemAccess })).catch((e) => e.message), JSON.stringify(media.slice(0, 7)))
  await tab.screenshot({ path: join(shots, `widget-${name}-${url.split('/').pop()}.png`) })
}
console.log('WIDEVINE', await tab.evaluate(async () => { const out = {}; for (const k of ['com.widevine.alpha', 'com.microsoft.playready.recommendation', 'com.microsoft.playready', 'org.w3.clearkey']) out[k] = await navigator.requestMediaKeySystemAccess(k, [{ initDataTypes: ['cenc'], audioCapabilities: [{ contentType: 'audio/mp4; codecs="mp4a.40.2"' }] }]).then(() => 'yes', (e) => e.name); return JSON.stringify(out) }))
await app.stop(); process.exit(0)
