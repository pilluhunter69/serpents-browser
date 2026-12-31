// How to get back to live: what Twitch's player does when it is played faster or moved ahead. And the delay after an ad break.
import { execSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import puppeteer from 'puppeteer-core'
import { sleep, start } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const gql = async (query, variables = {}) => { const { data, errors } = await (await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' }, body: JSON.stringify({ query, variables }) })).json(); if (errors) console.log('GQL', JSON.stringify(errors).slice(0, 300)); return data }
const live = (await gql('query { streams(first: 30) { edges { node { viewersCount codec broadcaster { login } } } } }')).streams.edges.map(({ node }) => node.broadcaster.login)
const read = () => { const root = document.querySelector('#root'); const key = Object.keys(root).find((k) => k.startsWith('__reactContainer')); const stack = [root[key]]; let p; while (stack.length && !p) { const f = stack.pop(); if (!f) continue; const n = f.stateNode; if (n?.setPlayerActive && n.props?.mediaPlayerInstance) p = n.props.mediaPlayerInstance; stack.push(f.sibling, f.child) } const v = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth - a.clientWidth)[0]; const q = p?.playerInstance ?? p; window.thePlayer = q; window.theVideo = v; if (v && !v.watched) { v.watched = true; window.waits = window.waits ?? 0; v.addEventListener('waiting', () => window.waits++) } const ahead = v?.buffered.length ? v.buffered.end(v.buffered.length - 1) - v.currentTime : -1; return `${q?.getLiveLatency?.().toFixed(1)}/${q?.getBufferDuration?.().toFixed(1)}/${ahead.toFixed(1)}${v?.playbackRate !== 1 ? `x${v?.playbackRate.toFixed(2)}` : ''}${v?.paused ? 'P' : ''}${window.waits ? `w${window.waits}` : ''}${document.querySelector('[data-a-target="video-ad-label"]') ? 'AD' : ''}` }
const state = () => { const q = window.thePlayer, v = window.theVideo; return JSON.stringify({ low: q?.isLiveLowLatency?.(), duration: String(v?.duration), seekable: v?.seekable.length ? [v.seekable.start(0), v.seekable.end(0)] : 0, buffered: v ? [...Array(v.buffered.length)].map((_, i) => [v.buffered.start(i).toFixed(1), v.buffered.end(i).toFixed(1)]) : 0, at: v?.currentTime, src: v?.srcObject ? 'handle' : v?.src.slice(0, 20), pitch: v?.preservesPitch, position: q?.getPosition?.(), q: q?.getQuality?.()?.name }) }
const drop = async (seconds) => { for (const p of ['tcp', 'udp']) execSync(`sudo iptables -I OUTPUT -p ${p} --dport 443 -j DROP`); await sleep(seconds * 1000); for (const p of ['tcp', 'udp']) execSync(`sudo iptables -D OUTPUT -p ${p} --dport 443 -j DROP`) }
const size = '--window-size=1400,880'
const chrome = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: false, defaultViewport: null, ignoreDefaultArgs: true, args: ['--remote-debugging-port=0', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'chrome-'))}`, '--no-first-run', '--no-default-browser-check', size, '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
const app = await start({ online: true, options: ['--autoplay-policy=no-user-gesture-required'] }); await app.change({}); await sleep(2500)
async function open(name, browser, login) {
  const tab = await browser.newPage(); const row = []; const logs = []
  tab.on('console', (m) => { if (/AD DEBUG|buffering/.test(m.text()) && !/hook|Config|Browser|loading|captured|Replaced|Hidden/.test(m.text())) logs.push(m.text().slice(0, 230)) })
  await tab.goto(`https://www.twitch.tv/${login}`, { waitUntil: 'domcontentloaded' }); await sleep(8000)
  return { tab, logs, note: (text) => row.push(`| ${text} |`), sample: async (times, every = 4) => { for (let i = 0; i < times; i++) { await sleep(every * 1000); row.push(await tab.evaluate(read).catch((e) => e.message.slice(0, 30))) } }, end: async () => { console.log('DELAY', name.padEnd(6), login, row.join(' ')); console.log('     ', await tab.evaluate(state).catch((e) => e.message)); for (const l of logs.slice(0, 30)) console.log('     ', l); await tab.close() } }
}
// One stream with low latency and one without.
const kinds = {}
for (const login of live.slice(0, 14)) { if (kinds.low && kinds.normal) break; const t = await open('probe', app.browser, login); await t.sample(1); const low = await t.tab.evaluate(() => window.thePlayer?.isLiveLowLatency?.()).catch(() => undefined); const at = await t.tab.evaluate(() => window.theVideo?.currentTime).catch(() => 0); console.log('KIND', login, low, at); if (at > 3 && low !== undefined) kinds[low ? 'low' : 'normal'] ??= login; await t.tab.close() }
console.log('CHANNELS', JSON.stringify(kinds))
for (const [kind, login] of Object.entries(kinds)) {
  { const t = await open('chrome', chrome, login); await t.sample(4); t.note('8s without internet'); await drop(8); await t.sample(14); await t.end() }
  await app.change({ twitch: { blockAds: false, clips: false, showBanned: false } }); await sleep(1500)
  { const t = await open('plain', app.browser, login); await t.sample(4); t.note('8s without internet'); await drop(8); await t.sample(10)
    t.note('played at 1.1'); await t.tab.evaluate(() => { window.pushing = setInterval(() => { window.theVideo.playbackRate = 1.1 }, 250) }); await t.sample(6); await t.tab.evaluate(() => { clearInterval(window.pushing); window.theVideo.playbackRate = 1 }); t.note('normal again'); await t.sample(3)
    t.note('moved to 2.5 before the end'); await t.tab.evaluate(() => { const v = window.theVideo; v.currentTime = v.buffered.end(v.buffered.length - 1) - 2.5 }); await t.sample(10, 3); await t.end() }
  await app.change({ twitch: { blockAds: true, clips: true, showBanned: true } }); await sleep(1500)
  { const t = await open('ours', app.browser, login); await t.sample(4); t.note('pretend ads 25s'); await t.tab.evaluate(() => window.simulateAds(1)); await t.sample(6); await t.tab.evaluate(() => window.simulateAds(0)); t.note('ads over'); await t.sample(12); t.note('8s without internet'); await drop(8); await t.sample(12); await t.end() }
}
await chrome.close(); await app.stop(); process.exit(0)
