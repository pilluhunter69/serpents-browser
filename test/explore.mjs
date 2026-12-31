// The finished version on the real Twitch: does it get back to live, and does it stay calm otherwise?
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { sleep, start } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const gql = async (query, variables = {}) => (await (await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' }, body: JSON.stringify({ query, variables }) })).json()).data
const live = (await gql('query { streams(first: 30) { edges { node { viewersCount broadcaster { login } archiveVideo { id } } } } }')).streams.edges.map(({ node }) => node)
const read = () => { const root = document.querySelector('#root'); const key = Object.keys(root).find((k) => k.startsWith('__reactContainer')); const stack = [root[key]]; let p; while (stack.length && !p) { const f = stack.pop(); if (!f) continue; const n = f.stateNode; if (n?.setPlayerActive && n.props?.mediaPlayerInstance) p = n.props.mediaPlayerInstance; stack.push(f.sibling, f.child) } const v = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth - a.clientWidth)[0]; const q = p?.playerInstance ?? p; window.thePlayer = q; window.theVideo = v; if (v && !v.watched) { v.watched = true; window.waits = window.waits ?? 0; v.addEventListener('waiting', () => { if (!v.seeking) window.waits++ }) } const ahead = v?.buffered.length ? v.buffered.end(v.buffered.length - 1) - v.currentTime : -1; return `${q?.getLiveLatency?.().toFixed(1)}/${ahead.toFixed(1)}${v?.playbackRate !== 1 ? `x${v?.playbackRate.toFixed(2)}` : ''}${v?.paused ? 'P' : ''}${window.waits ? `w${window.waits}` : ''}` }
const drop = async (seconds) => { for (const p of ['tcp', 'udp']) execSync(`sudo iptables -I OUTPUT -p ${p} --dport 443 -j DROP`); await sleep(seconds * 1000); for (const p of ['tcp', 'udp']) execSync(`sudo iptables -D OUTPUT -p ${p} --dport 443 -j DROP`) }
const app = await start({ online: true, options: ['--autoplay-policy=no-user-gesture-required'] }); await app.change({}); await sleep(3000)
async function open(name, address) {
  const tab = await app.browser.newPage(); const row = []
  await tab.goto(address, { waitUntil: 'domcontentloaded', timeout: 60000 }); await sleep(8000)
  return { tab, note: (text) => row.push(`| ${text} |`), sample: async (times, every = 3) => { for (let i = 0; i < times; i++) { await sleep(every * 1000); row.push(await tab.evaluate(read).catch((e) => e.message.slice(0, 30))) } }, end: async () => { console.log('DELAY', name, row.join(' ')); console.log('     ', await tab.evaluate(() => JSON.stringify({ low: window.thePlayer?.isLiveLowLatency?.(), duration: String(window.theVideo?.duration), at: window.theVideo?.currentTime, path: window.thePlayer?.getPath?.()?.slice(0, 60), quality: window.thePlayer?.getQuality?.()?.name })).catch((e) => e.message)); await tab.close() } }
}
const kinds = {}
for (const { broadcaster: { login }, archiveVideo } of live.slice(0, 14)) { if (kinds.low && kinds.normal) break; const t = await open('probe', `https://www.twitch.tv/${login}`); await t.sample(1); const low = await t.tab.evaluate(() => window.thePlayer?.isLiveLowLatency?.()).catch(() => undefined); const at = await t.tab.evaluate(() => window.theVideo?.currentTime).catch(() => 0); if (at > 3 && low !== undefined && archiveVideo) kinds[low ? 'low' : 'normal'] ??= { login, archive: archiveVideo.id }; await t.tab.close() }
console.log('CHANNELS', JSON.stringify(kinds))
for (const [kind, { login, archive }] of Object.entries(kinds)) {
  const t = await open(`${kind} ${login}`, `https://www.twitch.tv/${login}`); t.note('calm'); await t.sample(30, 4)
  t.note('8s without internet'); await drop(8); await t.sample(24); t.note('4s without'); await drop(4); await t.sample(28); await t.end()
  // The running broadcast as a recording: nothing may change there.
  const r = await open(`${kind} recording`, `https://www.twitch.tv/videos/${archive}`); await r.sample(8); await r.tab.evaluate(() => { window.theVideo.currentTime += 300 }); r.note('moved'); await r.sample(8); await r.end()
}
await app.stop(); process.exit(0)
