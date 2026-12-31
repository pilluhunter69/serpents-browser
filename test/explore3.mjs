// What the player on the real Twitch offers itself to stay live, and what happens inside after a dropout.
//   node explore3.mjs NAME [function=value ...]   for example: rebuffer setRebufferToLive=true setLiveSpeedUpRate=1.1
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { sleep, start } from './browser.mjs'
const [variant = 'none', ...wishes] = process.argv.slice(2)
const orders = wishes.map((wish) => wish.split('=')).map(([name, value]) => [name, JSON.parse(value)])
mkdirSync(process.env.SERPENTS_SHOTS, { recursive: true })
const gql = async (query, variables = {}) => (await (await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' }, body: JSON.stringify({ query, variables }) })).json()).data
const live = (await gql('query { streams(first: 30) { edges { node { viewersCount broadcaster { login } archiveVideo { id } } } } }')).streams.edges.map(({ node }) => node)
const read = () => { const root = document.querySelector('#root'); const key = Object.keys(root).find((k) => k.startsWith('__reactContainer')); const stack = [root[key]]; let p; while (stack.length && !p) { const f = stack.pop(); if (!f) continue; const n = f.stateNode; if (n?.setPlayerActive && n.props?.mediaPlayerInstance) p = n.props.mediaPlayerInstance; stack.push(f.sibling, f.child) } const v = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth - a.clientWidth)[0]; const q = p?.playerInstance ?? p; window.thePlayer = q; window.theVideo = v; if (v && !v.watched) { v.watched = true; window.waits = window.waits ?? 0; for (const type of ['waiting', 'playing', 'pause', 'play', 'seeking', 'seeked', 'stalled', 'ratechange', 'emptied']) v.addEventListener(type, () => { if (type === 'waiting' && !v.seeking) window.waits++; window.note?.(`* ${type} at ${v.currentTime.toFixed(1)} rate ${v.playbackRate} buffered ${[...Array(v.buffered.length)].map((_, i) => `${v.buffered.start(i).toFixed(1)}-${v.buffered.end(i).toFixed(1)}`)}`) }) } const ahead = v?.buffered.length ? v.buffered.end(v.buffered.length - 1) - v.currentTime : -1; return `${q?.getLiveLatency?.().toFixed(1)}/${ahead.toFixed(1)}${v?.playbackRate !== 1 ? `x${v?.playbackRate.toFixed(2)}` : ''}${v?.paused ? 'P' : ''}${window.waits ? `w${window.waits}` : ''}` }
// Listens to what the player and its engine tell each other, and adds the wishes when it loads a stream.
const listen = (orders) => {
  const seen = new WeakSet(); const post = Worker.prototype.postMessage; window.lines = []
  window.note = (text) => { const time = (performance.now() / 1000).toFixed(1); if (window.lines.at(-1)?.replace(/^\S+ /, '') !== text) window.lines.push(`${time} ${text}`) }
  const quiet = ['onClientSinkUpdate', 'setAutoViewportSize', 'updateBufferedRanges', 'onClientSinkGapJump']
  const types = ['STATE', 'CONFIGURE', 'RESET', 'CUE', 'DECODE', 'RPC', 'EXP', 'LOG', 'DC', 'DC', 'DS', 'RTC', 'PROP', 'SYNC', 'RANGES', 'AD', 'AD', 'AD', 'AD', 'AD', 'DESTROY']
  const short = (value) => { try { return (JSON.stringify(value) ?? '').slice(0, 90) } catch { return '?' } }
  Worker.prototype.postMessage = function (message, ...rest) {
    if (message?.funcName) {
      if (!quiet.includes(message.funcName)) window.note(`> ${message.funcName}${short(message.args)}`)
      if (!seen.has(this)) {
        seen.add(this)
        this.addEventListener('message', ({ data }) => {
          if (data?.type === undefined || data.id === undefined) return
          const type = types[data.type] ?? data.type; const name = data.arg?.name
          if (['PROP', 'SYNC', 'RANGES', 'CUE', 'EXP'].includes(type)) return
          if (type === 'RPC' && ['enqueue', 'append', 'addCue', 'setTimestampOffset', 'remove'].includes(name)) return
          if (typeof data.type === 'string' && /Update|Metadata|Tracking|id3|cue|analytics|Buffer/i.test(data.type)) return
          window.note(`< ${type} ${name ?? ''}${short(name ? data.arg.arg : data.arg)}`)
        })
      }
      if (message.funcName === 'load') for (const [name, value] of orders) post.call(this, { id: message.id, funcName: name, args: [value] })
    }
    return post.call(this, message, ...rest)
  }
}
const drop = async (seconds) => { for (const p of ['tcp', 'udp']) execSync(`sudo iptables -I OUTPUT -p ${p} --dport 443 -j DROP`); await sleep(seconds * 1000); for (const p of ['tcp', 'udp']) execSync(`sudo iptables -D OUTPUT -p ${p} --dport 443 -j DROP`) }
const app = await start({ online: true, options: ['--autoplay-policy=no-user-gesture-required'] }); await app.change({ twitch: { stayLive: false } }); await sleep(3000)
async function open(address) {
  const tab = await app.browser.newPage(); const row = []
  await tab.evaluateOnNewDocument(listen, orders)
  await tab.goto(address, { waitUntil: 'domcontentloaded', timeout: 60000 }); await sleep(8000)
  return { tab, note: async (text) => { row.push(`| ${text} |`); await tab.evaluate((text) => window.note(`===== ${text}`), text) }, sample: async (times, every = 3) => { for (let i = 0; i < times; i++) { await sleep(every * 1000); row.push(await tab.evaluate(read).catch((e) => e.message.slice(0, 30))) } }, row }
}
const kinds = {}
for (const { broadcaster: { login }, archiveVideo } of live.slice(0, 14)) { if (kinds.low && kinds.normal) break; const t = await open(`https://www.twitch.tv/${login}`); await t.sample(1); const low = await t.tab.evaluate(() => window.thePlayer?.isLiveLowLatency?.()).catch(() => undefined); const at = await t.tab.evaluate(() => window.theVideo?.currentTime).catch(() => 0); if (at > 3 && low !== undefined && archiveVideo) kinds[low ? 'low' : 'normal'] ??= login; if (!kinds.named) { kinds.named = true; console.log('PLAYER', await t.tab.evaluate(() => { const names = new Set(); for (let p = window.thePlayer; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) for (const n of Object.getOwnPropertyNames(p)) if (typeof p[n] === 'function') names.add(n); return `${window.thePlayer?.getVersion?.()} ${[...names].join(' ')}` }).catch((e) => e.message)) } await t.tab.close() }
delete kinds.named
console.log('CHANNELS', variant, JSON.stringify(orders), JSON.stringify(kinds))
for (const [kind, login] of Object.entries(kinds)) {
  const t = await open(`https://www.twitch.tv/${login}`); await t.sample(4)
  for (const seconds of [4, 10, 20]) { await t.note(`${seconds}s without internet`); await drop(seconds); await t.sample(16) }
  console.log('DELAY', variant, kind, login, t.row.join(' '))
  for (const line of await t.tab.evaluate(() => window.lines)) console.log(`LOG ${kind} ${line}`)
  await t.tab.close()
}
await app.stop(); process.exit(0)
