// Twenty calm minutes on the real Twitch: does the script leave good streams alone?
import { mkdirSync } from 'node:fs'
import { sleep, start } from './browser.mjs'
mkdirSync(process.env.SERPENTS_SHOTS, { recursive: true })
const gql = async (query, variables = {}) => (await (await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' }, body: JSON.stringify({ query, variables }) })).json()).data
const live = (await gql('query { streams(first: 12) { edges { node { viewersCount broadcaster { login } } } } }')).streams.edges.map(({ node }) => node.broadcaster.login)
const app = await start({ online: true, options: ['--autoplay-policy=no-user-gesture-required'] }); await sleep(3000); await app.change({}); await sleep(2000)
const tabs = []
for (const login of live.slice(0, 5)) {
  const tab = await app.browser.newPage(); const row = []
  await tab.evaluateOnNewDocument(() => { window.said = []; window.stutters = 0; const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, ...rest) { if (m?.funcName === 'onClientSinkBuffering') window.stutters++; if (m?.funcName === 'setRebufferToLive') window.said.push(`${(performance.now() / 1000).toFixed(0)}:${m.args[0]}`); return post.call(this, m, ...rest) } })
  await tab.goto(`https://www.twitch.tv/${login}`, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => undefined); tabs.push({ tab, login, row }); await sleep(6000)
}
const read = () => { const root = document.querySelector('#root'); const key = Object.keys(root).find((k) => k.startsWith('__reactContainer')); const stack = [root[key]]; let p; while (stack.length && !p) { const f = stack.pop(); if (!f) continue; const n = f.stateNode; if (n?.setPlayerActive && n.props?.mediaPlayerInstance) p = n.props.mediaPlayerInstance; stack.push(f.sibling, f.child) } const v = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth - a.clientWidth)[0]; const q = p?.playerInstance ?? p; return `${q?.getLiveLatency?.().toFixed(1)}${q?.isLiveLowLatency?.() ? 'L' : ''}${v?.paused ? 'P' : ''}` }
for (let i = 0; i < 40; i++) { await sleep(30000 - 5 * 300); for (const { tab, row } of tabs) { await sleep(300); row.push(await tab.evaluate(read).catch((e) => e.message.slice(0, 20))) } }
for (const { tab, login, row } of tabs) console.log('CALM', login, row.join(' '), '| stutters', await tab.evaluate(() => `${window.stutters} orders ${window.said.join(' ')}`).catch((e) => e.message))
await app.stop(); process.exit(0)
