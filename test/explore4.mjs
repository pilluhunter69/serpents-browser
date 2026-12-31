// More about the player's own way back to live: recordings, a slow line, a pause and a tab in the background.
//   node explore4.mjs none|rebuffer vod|slow|pause|hidden
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { sleep, start } from './browser.mjs'
const [variant, ...parts] = process.argv.slice(2)
const orders = variant === 'rebuffer' ? [['setRebufferToLive', true]] : []
mkdirSync(process.env.SERPENTS_SHOTS, { recursive: true })
const gql = async (query, variables = {}) => (await (await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' }, body: JSON.stringify({ query, variables }) })).json()).data
const live = (await gql('query { streams(first: 30) { edges { node { viewersCount broadcaster { login } archiveVideo { id } } } } }')).streams.edges.map(({ node }) => node)
const read = () => {
  const root = document.querySelector('#root'); const key = Object.keys(root).find((k) => k.startsWith('__reactContainer')); const stack = [root[key]]; let p
  while (stack.length && !p) { const f = stack.pop(); if (!f) continue; const n = f.stateNode; if (n?.setPlayerActive && n.props?.mediaPlayerInstance) p = n.props.mediaPlayerInstance; stack.push(f.sibling, f.child) }
  const v = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth - a.clientWidth)[0]; const q = p?.playerInstance ?? p; window.thePlayer = q; window.theVideo = v
  if (v && !v.watched) {
    v.watched = true; window.stalled = 0; window.waits = 0; let last = v.currentTime
    setInterval(() => { if (v.currentTime === last && !window.pausedByMe) window.stalled += 0.1; last = v.currentTime }, 100)
    for (const type of ['waiting', 'playing', 'pause', 'play', 'seeking', 'seeked', 'emptied']) v.addEventListener(type, () => { if (type === 'waiting' && !v.seeking) window.waits++; window.note?.(`* ${type} at ${v.currentTime.toFixed(1)} buffered ${[...Array(v.buffered.length)].map((_, i) => `${v.buffered.start(i).toFixed(1)}-${v.buffered.end(i).toFixed(1)}`)}`) })
  }
  const ahead = v?.buffered.length ? v.buffered.end(v.buffered.length - 1) - v.currentTime : -1
  return `${q?.getLiveLatency?.().toFixed(1)}/${ahead.toFixed(1)}@${v?.currentTime.toFixed(0)}${v?.playbackRate !== 1 ? `x${v?.playbackRate.toFixed(2)}` : ''}${v?.paused ? 'P' : ''}s${window.stalled?.toFixed(0)}`
}
const listen = (orders) => {
  const seen = new WeakSet(); const post = Worker.prototype.postMessage; window.lines = []
  window.note = (text) => { const time = (performance.now() / 1000).toFixed(1); if (window.lines.at(-1)?.replace(/^\S+ /, '') !== text) window.lines.push(`${time} ${text}`) }
  const short = (value) => { try { return (JSON.stringify(value) ?? '').slice(0, 110) } catch { return '?' } }
  Worker.prototype.postMessage = function (message, ...rest) {
    if (message?.funcName) {
      if (!['onClientSinkUpdate', 'setAutoViewportSize', 'updateBufferedRanges', 'onDeviceConfigAnalytics', 'updatePlayerConfiguration'].includes(message.funcName)) window.note(`> ${message.funcName}${short(message.args)}`)
      if (!seen.has(this)) { seen.add(this); this.addEventListener('message', ({ data }) => { const name = data?.arg?.name; if (data?.type === 0 || /Error|Quality|Seek/.test(data?.type) || (data?.type === 5 && ['play', 'pause', 'seekTo'].includes(name))) window.note(`< ${data.type} ${name ?? ''}${short(name ? data.arg.arg : data.arg)}`) }) }
      if (message.funcName === 'load') for (const [name, value] of orders) post.call(this, { id: message.id, funcName: name, args: [value] })
    }
    return post.call(this, message, ...rest)
  }
}
const run = (command) => execSync(`sudo ${command}`)
const drop = async (seconds) => { for (const p of ['tcp', 'udp']) run(`iptables -I OUTPUT -p ${p} --dport 443 -j DROP`); await sleep(seconds * 1000); for (const p of ['tcp', 'udp']) run(`iptables -D OUTPUT -p ${p} --dport 443 -j DROP`) }
const LIMIT = (p, rate) => `INPUT -p ${p} --sport 443 -m hashlimit --hashlimit-above ${rate}kb/s --hashlimit-burst ${rate * 2}kb --hashlimit-mode dstip --hashlimit-name slow${p}${rate} -j DROP`
const app = await start({ online: true, options: ['--autoplay-policy=no-user-gesture-required'] }); await sleep(3000); await app.change({ twitch: { stayLive: false } }); await sleep(2000)
console.log('SCRIPTS', await app.worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).flatMap(({ js }) => js).join()))
async function open(address) {
  const tab = await app.browser.newPage(); const row = []
  await tab.evaluateOnNewDocument(listen, orders)
  await tab.goto(address, { waitUntil: 'domcontentloaded', timeout: 60000 }); await sleep(8000)
  return { tab, row, note: async (text) => { row.push(`| ${text} |`); await tab.evaluate((text) => window.note(`===== ${text}`), text) }, sample: async (times, every = 3) => { for (let i = 0; i < times; i++) { await sleep(every * 1000); row.push(await tab.evaluate(read).catch((e) => e.message.slice(0, 30))) } },
    end: async (name, logs = 60) => { console.log('DELAY', variant, name, row.join(' ')); for (const line of (await tab.evaluate(() => window.lines)).slice(-logs)) console.log(`LOG ${name} ${line}`); await tab.close() } }
}
const kinds = {}
for (const { broadcaster: { login }, archiveVideo } of live.slice(0, 14)) { if (kinds.low && kinds.normal) break; const t = await open(`https://www.twitch.tv/${login}`); await t.sample(1); const low = await t.tab.evaluate(() => window.thePlayer?.isLiveLowLatency?.()).catch(() => undefined); const at = await t.tab.evaluate(() => window.theVideo?.currentTime).catch(() => 0); if (at > 3 && low !== undefined && archiveVideo) kinds[low ? 'low' : 'normal'] ??= { login, archive: archiveVideo.id }; await t.tab.close() }
console.log('CHANNELS', variant, JSON.stringify(kinds))
for (const [kind, { login, archive }] of Object.entries(kinds)) {
  if (parts.includes('vod') && kind === 'low') {
    const t = await open(`https://www.twitch.tv/videos/${archive}?t=0h5m0s`); await t.sample(3)
    await t.note('jump to 600 and 15s without'); await t.tab.evaluate(() => window.thePlayer.seekTo(600)); await sleep(1500); await drop(15); await t.sample(10)
    await t.note('70s without'); await drop(70); await t.sample(10); await t.end('vod', 80)
  }
  if (parts.includes('pause')) {
    const t = await open(`https://www.twitch.tv/${login}`); await t.sample(3)
    await t.note('20s pause'); await t.tab.evaluate(() => { window.pausedByMe = true; window.thePlayer.pause() }); await sleep(20000); await t.tab.evaluate(() => { window.pausedByMe = false; window.thePlayer.play() }); await t.sample(8); await t.end(`${kind} pause`, 40)
  }
  if (parts.includes('hidden')) {
    const t = await open(`https://www.twitch.tv/${login}`); await t.sample(3)
    const other = await app.browser.newPage(); await other.goto('about:blank'); await t.note('hidden'); await t.sample(10); await drop(6); await t.note('6s without'); await t.sample(10); await t.tab.bringToFront(); await t.note('shown'); await t.sample(8); await other.close(); await t.end(`${kind} hidden`, 60)
  }
  if (parts.includes('slow')) {
    const t = await open(`https://www.twitch.tv/${login}`); await t.sample(4)
    for (const rate of [350, 120]) { await t.note(`${rate} kB/s`); for (const p of ['tcp', 'udp']) run(`iptables -I ${LIMIT(p, rate)}`); await t.sample(20); for (const p of ['tcp', 'udp']) run(`iptables -D ${LIMIT(p, rate)}`); await t.note('free'); await t.sample(8) }
    await t.end(`${kind} slow`, 90)
  }
}
await app.stop(); process.exit(0)
