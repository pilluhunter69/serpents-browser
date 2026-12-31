// Why a clip across a stutter could not be saved.  node explore7.mjs LOGIN...
import { execFileSync, execSync } from 'node:child_process'
import { mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start, until } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const run = (command) => execSync(`sudo ${command}`)
const drop = async (seconds) => { for (const p of ['tcp', 'udp']) run(`iptables -I OUTPUT -p ${p} --dport 443 -j DROP`); await sleep(seconds * 1000); for (const p of ['tcp', 'udp']) run(`iptables -D OUTPUT -p ${p} --dport 443 -j DROP`) }
const app = await start({ online: true, options: ['--autoplay-policy=no-user-gesture-required'] }); await sleep(3000); await app.change({}); await sleep(2000)
for (const login of [...process.argv.slice(2), ...process.argv.slice(2)]) {
  const tab = await app.browser.newPage(); const said = []
  await tab.evaluateOnNewDocument(() => { let value; Object.defineProperty(window, 'serpentsClip', { configurable: true, get: () => value, set: (next) => { value = next; if (next) window.handover = next } }) })
  tab.on('console', async (m) => { if (m.type() !== 'error') return; const texts = await Promise.all(m.args().map((a) => a.evaluate((e) => (e instanceof Error ? e.stack : String(e))).catch(() => '?'))); if (!/Failed to load|net::/.test(texts.join(' ') + m.text())) said.push(texts.join(' ').slice(0, 1200) || m.text()) })
  const inEditor = (work, ...values) => tab.evaluate((work, values) => new Function('root', '...values', `return (${work})(root, ...values)`)(document.querySelector('[data-serpents=clip-editor]')?.shadowRoot, ...values), work.toString(), values)
  const time = () => tab.evaluate(() => document.querySelector('.video-player video')?.currentTime ?? 0)
  try {
    await tab.goto(`https://www.twitch.tv/${login}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await until(async () => (await time()) > 0.5 && (await tab.$('[data-serpents=clip]')), 'the stream', 40); await sleep(14000)
    const before = await time(); await drop(9)
    for (let n = 0; n < 40; n++) { const t = await time(); if (t < before - 2 && t > 9) break; await sleep(1000) }
    await tab.evaluate(() => { document.querySelector('[data-serpents=clip]').shadowRoot.querySelector('button').click() })
    await until(() => inEditor((root) => root?.querySelector('footer')), 'the editor', 15); await sleep(3000)
    console.log('RUNS', login, await tab.evaluate(() => { const h = window.handover; return JSON.stringify({ time: h.time, tracks: h.recording.map((runs) => runs.map((r) => `${r.type.replace('video/mp4;', '')} init ${r.init.length}:${[...r.init].reduce((a, b) => (a * 31 + b) % 1e9, 7)} offset ${r.offset.toFixed(4)} ${r.hole ? 'HOLE ' : ''}${r.pieces.length} pieces ${r.pieces[0].time.toFixed(4)}..${r.pieces.at(-1).time.toFixed(4)}`)) }) }))
    await inEditor((root) => { const input = root.querySelector('[aria-label="Start of the clip"]'); input.value = 0; input.dispatchEvent(new InputEvent('input', { bubbles: true })) }); await sleep(300)
    const known = readdirSync(app.downloads); const s0 = Date.now(); await inEditor((root) => [...root.querySelectorAll('button')].find((b) => b.textContent === 'Save clip').click())
    const name = await until(async () => { const p = await inEditor((root) => root?.querySelector('.problem')?.textContent); if (p) throw new Error(p); return readdirSync(app.downloads).find((f) => f.endsWith('.mp4') && !known.includes(f)) }, 'the clip', 200); await sleep(500); const file = join(app.downloads, name)
    console.log('FILE', login, `saved in ${((Date.now() - s0) / 1000).toFixed(1)}s`, `${(statSync(file).size / 1e6).toFixed(1)} MB`, execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,avg_frame_rate,start_time,duration,nb_frames', '-of', 'compact=p=0:nk=1', file]).toString().trim().replace('\n', ' + '))
  } catch (error) { console.log('FAILED', login, error.message) }
  await sleep(500); for (const l of said.slice(0, 12)) console.log('SAID', l); await tab.close()
}
await app.stop(); process.exit(0)
