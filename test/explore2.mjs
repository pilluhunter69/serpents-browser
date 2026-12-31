// Clips from before joining, on the real Twitch.
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, start, until } from './browser.mjs'
const shots = process.env.SERPENTS_SHOTS; mkdirSync(shots, { recursive: true })
const gql = async (query) => (await (await fetch('https://gql.twitch.tv/gql', { method: 'POST', headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' }, body: JSON.stringify({ query }) })).json()).data
const live = (await gql('query { streams(first: 30) { edges { node { viewersCount codec broadcaster { login } archiveVideo { id } } } } }')).streams.edges.map(({ node }) => node)
const app = await start({ online: true, options: ['--autoplay-policy=no-user-gesture-required'] }); await app.change({}); await sleep(3000)
const saved = live.filter((s) => s.archiveVideo); const none = live.filter((s) => !s.archiveVideo)
const [hev, avc] = ['hev', 'avc'].map((c) => saved.filter((s) => s.codec.startsWith(c))); const list = [hev[0], avc[0], avc[1], hev[1]].filter(Boolean)
for (const [i, { broadcaster: { login }, codec, archiveVideo }] of list.entries()) {
  const tab = await app.browser.newPage(); const said = []
  tab.on('console', (m) => { if (/CLIPDEBUG|clip|Mediabunny|Content Security/i.test(m.text())) said.push(m.text().slice(0, 1500)) }); tab.on('pageerror', (e) => said.push(`page error ${e.message.slice(0, 200)}`))
  const inEditor = (work, ...values) => tab.evaluate((work, values) => new Function('root', '...values', `return (${work})(root, ...values)`)(document.querySelector('[data-serpents=clip-editor]')?.shadowRoot, ...values), work.toString(), values)
  try {
    // Some people want the best quality, others leave it to Twitch.
    await tab.goto('https://www.twitch.tv/directory', { waitUntil: 'domcontentloaded', timeout: 60000 }); await tab.evaluate((q) => (q ? localStorage.setItem('video-quality', q) : localStorage.removeItem('video-quality')), i % 2 ? '{"default":"chunked"}' : null)
    await tab.goto(`https://www.twitch.tv/${login}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await until(() => tab.evaluate(() => (document.querySelector('.video-player video')?.currentTime ?? 0) > 0.5 && document.querySelector('[data-serpents=clip]')), 'the stream', 40); await sleep(1500)
    const best = await tab.evaluate(() => { const root = document.querySelector('#root'); const key = Object.keys(root).find((k) => k.startsWith('__reactContainer')); const stack = [root[key]]; while (stack.length) { const f = stack.pop(); if (!f) continue; const n = f.stateNode; if (n?.setPlayerActive && n.props?.mediaPlayerInstance) { const p = n.props.mediaPlayerInstance.playerInstance ?? n.props.mediaPlayerInstance; const all = p.getQualities(); p.setAutoQualityMode?.(false); p.setQuality(all[0]); return all.map((q) => `${q.name}/${q.codecs}`).join(' ') } stack.push(f.sibling, f.child) } })
    console.log('QUALITIES', login, best); await sleep(6000)
    const t0 = Date.now(); await tab.evaluate(() => document.querySelector('[data-serpents=clip]').shadowRoot.querySelector('button').click())
    const look = () => inEditor((root) => root && { longest: Number(root.querySelector('[aria-label="End of the clip"]')?.max ?? 0), status: root.querySelector('[role=status]')?.textContent, problem: root.querySelector('.problem')?.textContent, footer: root.querySelector('footer')?.innerText.replace(/\s+/g, ' ') })
    await until(look, 'the editor', 15); let first = await look(); await sleep(600); const at = []; let now
    for (;;) { now = await look(); at.push(now?.longest); if ((!now?.status?.startsWith('Getting') && (now?.longest || now?.problem)) || Date.now() - t0 > 40000) break; await sleep(500) }
    const ready = (Date.now() - t0) / 1000; await sleep(1500); await tab.screenshot({ path: join(shots, `clip-${login}.png`) })
    console.log('CLIP', login, codec, archiveVideo ? 'saved' : 'NOT saved', JSON.stringify(first), `-> after ${ready.toFixed(1)}s`, JSON.stringify(now))
    if (now?.longest > 5) {
      await inEditor((root) => { const input = root.querySelector('[aria-label="Start of the clip"]'); input.value = 0; input.dispatchEvent(new InputEvent('input', { bubbles: true })) }); await sleep(300)
      const known = readdirSync(app.downloads); const s0 = Date.now(); await inEditor((root) => [...root.querySelectorAll('button')].find((b) => b.textContent === 'Save clip').click())
      const name = await until(async () => { const p = await inEditor((root) => root?.querySelector('.problem')?.textContent); if (p) throw new Error(p); return readdirSync(app.downloads).find((f) => f.endsWith('.mp4') && !known.includes(f)) }, 'the clip', 200); await sleep(500); const file = join(app.downloads, name)
      const facts = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,avg_frame_rate,start_time,duration,nb_frames', '-of', 'compact=p=0:nk=1', file]).toString().trim().replace('\n', ' + ')
      const gaps = (kind, most) => { const times = execFileSync('ffprobe', ['-v', 'error', '-select_streams', kind, '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file], { maxBuffer: 1e8 }).toString().trim().split('\n').map(parseFloat).sort((a, b) => a - b); return times.slice(1).map((t, i) => [times[i].toFixed(2), (t - times[i]).toFixed(3)]).filter(([, d]) => d > most || d < 0.001).slice(0, 6) }
      const { stderr } = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { maxBuffer: 1e8 })
      console.log('FILE', login, `saved in ${((Date.now() - s0) / 1000).toFixed(1)}s`, `${(statSync(file).size / 1e6).toFixed(1)} MB`, facts, 'gaps', JSON.stringify([gaps('v', 0.05), gaps('a', 0.03)]), 'broken:', stderr.toString().slice(0, 200) || 'no')
      if (i < 2) copyFileSync(file, join(shots, `clip-${i}.mp4`))
    }
  } catch (error) { console.log('FAILED', login, error.message); await tab.screenshot({ path: join(shots, `failed-${login}.png`) }) }
  for (const l of said.slice(0, 24)) console.log('     ', l); await tab.close()
}
await app.stop(); process.exit(0)
