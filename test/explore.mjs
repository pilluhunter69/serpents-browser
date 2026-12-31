// How far behind the broadcaster is the stream, with and without our scripts, and in Google Chrome?
// And how much of a stream from before somebody joined can still be loaded?
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import puppeteer from 'puppeteer-core'
import { sleep, start } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const gql = async (query, variables = {}) => {
  const answer = await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' }, body: JSON.stringify({ query, variables }) })
  const { data, errors } = await answer.json(); if (errors) console.log('GQL', JSON.stringify(errors).slice(0, 300)); return data
}
const { streams } = await gql('query { streams(first: 25) { edges { node { id createdAt viewersCount averageFPS height codec broadcaster { login } archiveVideo { id } } } } }')
const live = streams.edges.map(({ node }) => node)
for (const s of live) console.log('LIVE', s.broadcaster.login, s.viewersCount, s.height, s.codec, s.createdAt, 'archive', s.archiveVideo?.id)

// ---- What can be loaded from before now
const text = async (url) => { const r = await fetch(url); return r.ok ? r.text() : `HTTP ${r.status} ${(await r.text()).slice(0, 200)}` }
const variants = (master) => [...master.matchAll(/#EXT-X-STREAM-INF:([^\n]*)\n(https:[^\n]+)/g)].map(([, about, url]) => ({ about, url }))
async function past({ broadcaster: { login }, archiveVideo, createdAt }) {
  const { streamPlaybackAccessToken: t } = await gql('query($l: String!) { streamPlaybackAccessToken(channelName: $l, params: {platform: "web", playerBackend: "mediaplayer", playerType: "site"}) { value signature } }', { l: login })
  const master = await text(`https://usher.ttvnw.net/api/channel/hls/${login}.m3u8?allow_source=true&fast_bread=true&p=${Math.floor(Math.random() * 1e6)}&player_backend=mediaplayer&playlist_include_framerate=true&sig=${t.signature}&token=${encodeURIComponent(t.value)}&supported_codecs=av1,h265,h264`)
  const [first] = variants(master); if (!first) return console.log('PAST', login, master.slice(0, 200))
  const list = await text(first.url); const lengths = [...list.matchAll(/#EXTINF:([\d.]+)/g)].map((m) => Number(m[1])); const times = [...list.matchAll(/#EXT-X-PROGRAM-DATE-TIME:(\S+)/g)].map((m) => Date.parse(m[1]))
  console.log('LIVE LIST', login, `${lengths.length} pieces`, `${lengths.reduce((a, b) => a + b, 0).toFixed(1)}s`, 'first piece began', ((Date.now() - times[0]) / 1000).toFixed(1), 's ago; prefetch', (list.match(/PREFETCH/g) ?? []).length, 'map', /EXT-X-MAP/.test(list), first.about.slice(0, 160))
  if (login === live[0].broadcaster.login) { writeFileSync(join(shots, 'live.m3u8'), list); writeFileSync(join(shots, 'master.m3u8'), master) }
  if (!archiveVideo) return
  const { videoPlaybackAccessToken: v } = await gql('query($i: ID!) { videoPlaybackAccessToken(id: $i, params: {platform: "web", playerBackend: "mediaplayer", playerType: "site"}) { value signature } }', { i: archiveVideo.id })
  if (!v) return console.log('ARCHIVE', login, 'no token')
  const saved = await text(`https://usher.ttvnw.net/vod/${archiveVideo.id}.m3u8?allow_source=true&sig=${v.signature}&token=${encodeURIComponent(v.value)}&supported_codecs=av1,h265,h264`)
  const [best] = variants(saved); if (!best) return console.log('ARCHIVE', login, saved.slice(0, 250), 'restricted', JSON.parse(v.value).chansub?.restricted_bitrates?.length)
  const all = await text(best.url); const total = [...all.matchAll(/#EXTINF:([\d.]+)/g)].reduce((a, m) => a + Number(m[1]), 0)
  console.log('ARCHIVE', login, `${(total / 60).toFixed(1)} min saved, stream is ${((Date.now() - Date.parse(createdAt)) / 60000).toFixed(1)} min old, so it ends ${((Date.now() - Date.parse(createdAt)) / 1000 - total).toFixed(0)}s before now`, 'map', /EXT-X-MAP/.test(all), best.url.replace(/\/[^/]*_/, '/..._').slice(-60), 'restricted', JSON.parse(v.value).chansub?.restricted_bitrates?.length)
  const pdt = [...all.matchAll(/#EXT-X-PROGRAM-DATE-TIME:(\S+)/g)].at(-1)?.[1]; console.log('   last time in it', pdt, 'tail', JSON.stringify(all.trim().split('\n').slice(-6)))
}
for (const s of live.slice(0, 12)) await past(s).catch((e) => console.log('PAST', s.broadcaster.login, e.message))

// ---- The delay
const read = () => {
  const root = document.querySelector('#root') ?? document.body; const key = Object.keys(root).find((k) => k.startsWith('__reactContainer'))
  let fiber = root._reactRootContainer?._internalRoot?.current ?? root[key]; const stack = [fiber]; let player
  while (stack.length && !player) { const f = stack.pop(); if (!f) continue; const n = f.stateNode; if (n?.setPlayerActive && n.props?.mediaPlayerInstance) player = n.props.mediaPlayerInstance; stack.push(f.sibling, f.child) }
  const core = player?.playerInstance?.core ? player.playerInstance : player; const v = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth - a.clientWidth)[0]
  const call = (name) => { try { const x = core?.[name]?.() ?? player?.[name]?.(); return typeof x === 'number' ? Number(x.toFixed(2)) : x } catch (e) { return e.message.slice(0, 40) } }
  return { delay: call('getLiveLatency'), buffer: call('getBufferDuration'), low: call('isLiveLowLatency'), wanted: localStorage.getItem('lowLatencyModeEnabled'), rate: v?.playbackRate, at: v && Number(v.currentTime.toFixed(1)), paused: v?.paused, ready: v?.readyState, height: v?.videoHeight, quality: call('getQuality')?.name, version: call('getVersion'), dropped: v?.getVideoPlaybackQuality?.().droppedVideoFrames, frames: v?.getVideoPlaybackQuality?.().totalVideoFrames, ad: !!document.querySelector('[data-a-target="video-ad-label"], [data-a-target="video-ad-countdown"]') }
}
const names = () => { const root = document.querySelector('#root'); const key = Object.keys(root).find((k) => k.startsWith('__reactContainer')); const stack = [root[key]]; while (stack.length) { const f = stack.pop(); if (!f) continue; const n = f.stateNode; if (n?.setPlayerActive && n.props?.mediaPlayerInstance) { const p = n.props.mediaPlayerInstance; const all = new Set(); for (const o of [p, p.playerInstance, p.core]) for (let q = o; q && q !== Object.prototype; q = Object.getPrototypeOf(q)) Object.getOwnPropertyNames(q).forEach((k) => all.add(k)); return [...all].join(' ') } stack.push(f.sibling, f.child) } return 'none' }
async function watch(name, browser, login, seconds = 75) {
  const tab = await browser.newPage(); const lines = []
  tab.on('console', (m) => { const t = m.text(); if (/AD DEBUG|\[Early|vaft/i.test(t) && lines.length < 25) lines.push(t.slice(0, 170)) })
  await tab.goto(`https://www.twitch.tv/${login}`, { waitUntil: 'domcontentloaded' })
  await tab.evaluate(() => { document.querySelector('[data-a-target="consent-banner-accept"]') })
  const seen = []
  for (let s = 0; s < seconds; s += 15) { await sleep(15000); await tab.evaluate(() => document.querySelector('[data-a-target="content-classification-gate-overlay-start-watching-button"]')?.click()); const r = await tab.evaluate(read).catch((e) => ({ error: e.message.slice(0, 80) })); seen.push(r); if (s === 0 && name === 'chrome') console.log('NAMES', (await tab.evaluate(names).catch((e) => e.message)).slice(0, 3000)) }
  console.log('DELAY', name.padEnd(9), login, seen.map((r) => r.error ?? `${r.delay}${r.ad ? '(ad)' : ''}`).join(' '), JSON.stringify(seen.at(-1)))
  for (const l of lines.slice(0, 12)) console.log('     ', l)
  await tab.screenshot({ path: join(shots, `${name}-${login}.png`) }); await tab.close()
}
const channels = live.filter((s) => s.viewersCount > 3000).slice(0, 3).map((s) => s.broadcaster.login)
const chrome = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: false, defaultViewport: null, ignoreDefaultArgs: true, args: ['--remote-debugging-port=0', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'chrome-'))}`, '--no-first-run', '--no-default-browser-check', '--window-size=1400,880', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
console.log('CHROME', await chrome.version())
const app = await start({ online: true, options: ['--autoplay-policy=no-user-gesture-required'] })
for (const login of channels.slice(0, 2)) {
  await watch('chrome', chrome, login)
  for (const [name, twitch] of Object.entries({ ours: { blockAds: true, clips: true, showBanned: true }, 'no-ads': { blockAds: false, clips: true, showBanned: true }, 'no-clips': { blockAds: true, clips: false, showBanned: true }, plain: { blockAds: false, clips: false, showBanned: false } })) {
    await app.change({ twitch }); await sleep(1500); await watch(name, app.browser, login)
  }
}
await chrome.close(); await app.stop(); process.exit(0)
