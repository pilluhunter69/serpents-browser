// What happens to the delay after a stutter or in a hidden tab, in Google Chrome and in ours at the same time?
// And do saved broadcasts hold exactly the same pictures as the live stream?
import { execSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import puppeteer from 'puppeteer-core'
import { sleep, start } from './browser.mjs'
const { BlobSource, EncodedPacketSink, Input, MP4, MPEG_TS } = createRequire(new URL('../pages/package.json', import.meta.url))('mediabunny')
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const gql = async (query, variables = {}) => { const { data, errors } = await (await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' }, body: JSON.stringify({ query, variables }) })).json(); if (errors) console.log('GQL', JSON.stringify(errors).slice(0, 300)); return data }
const live = (await gql('query { streams(first: 30) { edges { node { createdAt viewersCount height codec broadcaster { login } archiveVideo { id } } } } }')).streams.edges.map(({ node }) => node)
const text = async (url) => { const r = await fetch(url); return r.ok ? r.text() : `HTTP ${r.status} ${(await r.text()).slice(0, 200)}` }
const variants = (master) => [...master.matchAll(/#EXT-X-STREAM-INF:([^\n]*)\n(https:[^\n]+)/g)].map(([, about, url]) => ({ height: Number(about.match(/RESOLUTION=\d+x(\d+)/)?.[1]), name: about.match(/VIDEO="([^"]+)"/)?.[1], codec: about.match(/CODECS="([^"]+)"/)?.[1], url }))
const liveMaster = async (login) => { const { streamPlaybackAccessToken: t } = await gql('query($l: String!) { streamPlaybackAccessToken(channelName: $l, params: {platform: "web", playerBackend: "mediaplayer", playerType: "site"}) { value signature } }', { l: login }); return variants(await text(`https://usher.ttvnw.net/api/channel/hls/${login}.m3u8?allow_source=true&fast_bread=true&p=${Math.floor(Math.random() * 1e6)}&player_backend=mediaplayer&playlist_include_framerate=true&sig=${t.signature}&token=${encodeURIComponent(t.value)}&supported_codecs=av1,h265,h264`)) }
const savedMaster = async (id) => { const { videoPlaybackAccessToken: v } = await gql('query($i: ID!) { videoPlaybackAccessToken(id: $i, params: {platform: "web", playerBackend: "mediaplayer", playerType: "site"}) { value signature } }', { i: id }); return variants(await text(`https://usher.ttvnw.net/vod/${id}.m3u8?allow_source=true&sig=${v.signature}&token=${encodeURIComponent(v.value)}&supported_codecs=av1,h265,h264`)) }
const pieces = (list, base) => { const map = list.match(/#EXT-X-MAP:URI="([^"]+)"/)?.[1]; return { map: map && new URL(map, base).href, urls: list.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => new URL(l, base).href) } }
const bytes = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status} for a piece`); return new Uint8Array(await r.arrayBuffer()) }
async function frames(parts) { const input = new Input({ formats: [MP4, MPEG_TS], source: new BlobSource(new Blob(parts)) }); const track = await input.getPrimaryVideoTrack(); const out = []; for await (const p of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) out.push({ t: p.timestamp, n: p.byteLength, key: p.type === 'key' }); return { out, codec: await track.getCodecParameterString(), start: out[0]?.t } }
async function compare({ broadcaster: { login }, archiveVideo }) {
  const [now, saved] = [await liveMaster(login), await savedMaster(archiveVideo.id)]
  console.log('QUALITIES', login, 'live', now.map((v) => `${v.name}/${v.height}/${v.codec?.split(',')[0]}`).join(' '), '| saved', saved.map((v) => `${v.name}/${v.height}/${v.codec?.split(',')[0]}`).join(' '))
  for (const wanted of [now.find((v) => v.name === '720p60') ?? now[1], now[0]]) {
    const other = saved.find((v) => v.name === wanted.name) ?? saved.find((v) => v.height === wanted.height); if (!other) { console.log('SAME', login, wanted.name, 'not saved'); continue }
    const a = pieces(await text(wanted.url), wanted.url); const lead = a.map ? [await bytes(a.map)] : []; const x = await frames([...lead, ...(await Promise.all(a.urls.slice(0, 6).map(bytes)))])
    let y; let waited = 0; const sizes = x.out.map((f) => f.n)
    for (; waited < 30; waited += 3) {
      const b = pieces(await text(other.url), other.url); const head = b.map ? [await bytes(b.map)] : []
      y = await frames([...head, ...(await Promise.all(b.urls.slice(-4).map(bytes)))])
      const at = y.out.findIndex((_, i) => sizes.slice(0, 40).every((n, k) => y.out[i + k]?.n === n))
      if (at >= 0) { const same = sizes.findIndex((n, k) => y.out[at + k]?.n !== n); console.log('SAME', login, wanted.name, x.codec, y.codec, `live list begins at saved picture ${at} of ${y.out.length}, ${same < 0 ? sizes.length : same} pictures the same, found after ${waited}s; clocks: live ${x.start.toFixed(3)} saved ${y.out[at].t.toFixed(3)}, begins with a complete one: ${x.out[0].key}`); break }
      await sleep(3000)
    }
    if (waited >= 30) console.log('SAME', login, wanted.name, 'NO MATCH', sizes.slice(0, 12).join(' '), '|', y.out.slice(0, 12).map((f) => f.n).join(' '), x.codec, y.codec)
  }
  return { login, urls: pieces(await text(now[0].url), now[0].url).urls }
}
const withArchive = live.filter((s) => s.archiveVideo); const olds = []
for (const s of [withArchive.find((s) => s.codec.startsWith('hev')), withArchive.find((s) => s.codec.startsWith('avc')), withArchive.filter((s) => s.codec.startsWith('avc'))[2]]) if (s) olds.push({ at: Date.now(), ...(await compare(s).catch((e) => console.log('COMPARE', s.broadcaster.login, e.message))) })
// How up to date is a saved broadcast? Looked at every two seconds.
{ const s = withArchive[1]; const [v] = await savedMaster(s.archiveVideo.id); const lags = []; for (let i = 0; i < 12; i++) { const list = await text(v.url); const total = [...list.matchAll(/#EXTINF:([\d.]+)/g)].reduce((a, m) => a + Number(m[1]), 0); lags.push(((Date.now() - Date.parse(s.createdAt)) / 1000 - total).toFixed(1)); await sleep(2000) } console.log('LAG', s.broadcaster.login, lags.join(' ')) }
const probe = await fetch((await savedMaster(withArchive[1].archiveVideo.id))[0].url, { headers: { origin: 'https://www.twitch.tv' } }); console.log('CORS', probe.headers.get('access-control-allow-origin'), probe.headers.get('cache-control'))

// ---- The delay after a stutter
const read = () => { const root = document.querySelector('#root'); const key = Object.keys(root).find((k) => k.startsWith('__reactContainer')); const stack = [root[key]]; let p; while (stack.length && !p) { const f = stack.pop(); if (!f) continue; const n = f.stateNode; if (n?.setPlayerActive && n.props?.mediaPlayerInstance) p = n.props.mediaPlayerInstance; stack.push(f.sibling, f.child) } const v = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth - a.clientWidth)[0]; const q = p?.playerInstance ?? p; return `${q?.getLiveLatency?.().toFixed(1)}/${q?.getBufferDuration?.().toFixed(1)}${v?.playbackRate !== 1 ? `x${v?.playbackRate}` : ''}${v?.paused ? 'P' : ''}${document.querySelector('[data-a-target="video-ad-label"]') ? 'AD' : ''}` }
const chrome = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: false, defaultViewport: null, ignoreDefaultArgs: true, args: ['--remote-debugging-port=0', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'chrome-'))}`, '--no-first-run', '--no-default-browser-check', '--window-size=1000,700', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
const app = await start({ online: true, options: ['--autoplay-policy=no-user-gesture-required'] }); await app.change({}); await sleep(2500)
const drop = async (seconds) => { for (const p of ['tcp', 'udp']) execSync(`sudo iptables -I OUTPUT -p ${p} --dport 443 -j DROP`); await sleep(seconds * 1000); for (const p of ['tcp', 'udp']) execSync(`sudo iptables -D OUTPUT -p ${p} --dport 443 -j DROP`) }
const big = live.filter((s) => s.viewersCount > 3000)
const fast = (await Promise.all(big.slice(0, 10).map(async (s) => ({ s, n: pieces(await text((await liveMaster(s.broadcaster.login))[0]?.url ?? 'https://www.twitch.tv/'), 'https://x.y/').urls.length })))); const chosen = [fast.find(({ n }) => n > 10), fast.find(({ n }) => n < 6)].filter(Boolean).map(({ s }) => s.broadcaster.login)
for (const login of chosen) {
  const tabs = { chrome: await chrome.newPage(), ours: await app.browser.newPage() }; const logs = []
  tabs.ours.on('console', (m) => { if (/AD DEBUG/.test(m.text()) && !/hook|Config|Browser|loading|captured|Replaced|Hidden/.test(m.text())) logs.push(m.text().slice(0, 260)) })
  await Promise.all(Object.values(tabs).map((t) => t.goto(`https://www.twitch.tv/${login}`, { waitUntil: 'domcontentloaded' })))
  const rows = { chrome: [], ours: [] }; const sample = async (times, every = 5) => { for (let i = 0; i < times; i++) { await sleep(every * 1000); for (const [name, t] of Object.entries(tabs)) rows[name].push(await t.evaluate(read).catch((e) => e.message.slice(0, 30))) } }
  await sample(5); for (const r of Object.values(rows)) r.push('| 8s without internet |'); await drop(8); await sample(16); for (const r of Object.values(rows)) r.push('| 4s without |'); await drop(4); await sample(8)
  const other = await app.browser.newPage(); await other.goto('about:blank'); rows.ours.push('| hidden 45s |'); rows.chrome.push('| - |'); await sleep(45000); await tabs.ours.bringToFront(); await sample(5); await other.close()
  for (const [name, r] of Object.entries(rows)) console.log('STUTTER', name.padEnd(6), login, r.join(' ')); for (const l of logs.slice(0, 40)) console.log('     ', l)
  if (login === chosen[0]) { const t = tabs.ours; await t.evaluate(() => document.querySelector('[data-a-target="player-settings-button"]')?.click()); await sleep(1200); await t.screenshot({ path: join(shots, 'gear.png') }); await t.evaluate(() => document.querySelector('[data-a-target="player-settings-menu-item-advanced"]')?.click()); await sleep(1200); await t.screenshot({ path: join(shots, 'advanced.png') }); await t.evaluate(() => document.querySelector('[data-a-target="player-settings-submenu-advanced-video-stats"] input, [data-a-target*="video-stats"] input')?.click()); await sleep(2500); await t.screenshot({ path: join(shots, 'stats.png') }) }
  await tabs.chrome.close(); await tabs.ours.close()
}
// How long do pieces of the live stream stay?
for (const { at, login, urls } of olds) if (urls) { const got = await Promise.all([urls[0], urls.at(-1)].map(async (u) => (await fetch(u)).status)); console.log('OLD PIECES', login, `${((Date.now() - at) / 1000).toFixed(0)}s later`, got.join(' ')) }
await chrome.close(); await app.stop(); process.exit(0)
