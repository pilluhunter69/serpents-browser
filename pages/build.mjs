// Bundles the pages into dist/serpents, the folder that ships in
// resources/serpents next to the browser. Usage: node build.mjs [version]
import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = import.meta.dirname
const out = join(root, 'dist', 'serpents')
const version = process.argv[2] ?? 'development'

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

const options = { bundle: true, target: 'chrome150', minify: true, logLevel: 'warning' }
await build({
  ...options,
  entryPoints: {
    newtab: join(root, 'src/newtab/index.tsx'),
    sidebar: join(root, 'src/sidebar/index.tsx'),
    settings: join(root, 'src/settings/index.tsx'),
    warning: join(root, 'src/warning/index.tsx'),
    question: join(root, 'src/question/index.tsx'),
    download: join(root, 'src/downloads/index.tsx'),
    background: join(root, 'src/background/index.ts'),
    'soundcloud-look': join(root, 'src/soundcloud/look.css')
  },
  outdir: out,
  format: 'esm',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  // Images and fonts are files in the folder, not part of the bundle.
  external: ['/art/*', '/fonts/*']
})
// The recorder for clips runs in the worker of Twitch's player, where clips.js puts it as text.
const recorder = await build({ ...options, entryPoints: [join(root, 'src/clips/recorder.ts')], format: 'iife', write: false })
// Scripts that run inside websites cannot be modules.
await build({
  ...options,
  entryPoints: {
    webstore: join(root, 'src/webstore/index.ts'),
    check: join(root, 'src/check/index.ts'),
    clips: join(root, 'src/clips/player.ts'),
    'clips-bridge': join(root, 'src/clips/bridge.ts'),
    'clip-editor': join(root, 'src/clips/editor/index.tsx'),
    'download-button': join(root, 'src/downloads/button.ts'),
    guest: join(root, 'src/guest/index.ts'),
    soundcloud: join(root, 'src/soundcloud/index.ts')
  },
  outdir: out,
  format: 'iife',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  loader: { '.css': 'text' },
  define: { RECORDER: JSON.stringify(recorder.outputFiles[0].text) }
})
cpSync(join(root, 'vendor/twitch-ads/vaft.user.js'), join(out, 'twitch-ads.js'))

// Work of others in these files, with the licenses that have to come with it.
const versionOf = (name) => JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')).version
const others = [
  ['TwitchAdSolutions (twitch-ads.js)', 'https://github.com/ryanbr/TwitchAdSolutions', 'vendor/twitch-ads/LICENSE'],
  [`Mediabunny ${versionOf('mediabunny')} (part of clip-editor.js)`, 'https://github.com/Vanilagy/mediabunny', 'node_modules/mediabunny/LICENSE'],
  [`Preact ${versionOf('preact')}`, 'https://github.com/preactjs/preact', 'node_modules/preact/LICENSE'],
  ['Pirata One (font)', 'https://fonts.google.com/specimen/Pirata+One', '../assets/fonts/PirataOne-OFL.txt']
]
writeFileSync(
  join(out, 'licenses.txt'),
  others.map(([name, source, license]) => `${name}\n${source}\n\n${readFileSync(join(root, license), 'utf8').trim()}\n`).join(`\n${'='.repeat(78)}\n\n`)
)

cpSync(join(root, 'public'), out, { recursive: true })
cpSync(join(root, '../assets/logos'), join(out, 'art'), { recursive: true })
cpSync(join(root, '../assets/fonts'), join(out, 'fonts'), { recursive: true })
// The pictures for Discord show the logo, unless assets/discord has other ones.
for (const name of ['serpents_logo.png', 'serpents_icon.png']) cpSync(join(root, '../assets/logos/icon.png'), join(out, 'art/discord', name))
const discord = join(root, '../assets/discord')
if (existsSync(discord)) cpSync(discord, join(out, 'art/discord'), { recursive: true })

// Rules that make the browser warn about imitated addresses before it opens them.
const { outputFiles } = await build({ entryPoints: [join(root, 'src/protection/address-rules.ts')], bundle: true, format: 'esm', write: false })
const { addressRules } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`)
const config = (file) => readFileSync(join(root, 'public/config', file), 'utf8')
const rules = addressRules(JSON.parse(config('protection.json')), config('known-sites.txt').trim().split('\n'))
writeFileSync(join(out, 'rules/addresses.json'), JSON.stringify(rules))

/** "snake-pattern.jpg" becomes "Snake pattern". */
const nameOf = (file) => file.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').replace(/^./, (letter) => letter.toUpperCase())

// Any picture in assets/backgrounds becomes a new tab background. The first one
// is used until the user picks another; backgrounds.json can set names and order.
const backgrounds = join(root, '../assets/backgrounds')
mkdirSync(join(out, 'backgrounds'), { recursive: true })
let list = []
if (existsSync(backgrounds)) {
  cpSync(backgrounds, join(out, 'backgrounds'), { recursive: true })
  const names = existsSync(join(backgrounds, 'backgrounds.json')) ? JSON.parse(readFileSync(join(backgrounds, 'backgrounds.json'), 'utf8')) : {}
  const order = Object.keys(names)
  list = readdirSync(backgrounds)
    .filter((file) => /\.(jpe?g|png|webp|avif|gif|svg)$/i.test(file))
    .sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999))
    .map((file) => ({ file, name: names[file]?.name ?? nameOf(file), title: names[file]?.title ?? null }))
}
writeFileSync(join(out, 'backgrounds', 'index.json'), JSON.stringify(list, null, 2))

// The browser stores the background script and only reads it again when this second
// version changes, so it has to be a different one for every script. It must be a
// number like 1.0.5.12345.
const digest = createHash('sha256').update(readFileSync(join(out, 'background.js'))).digest()
const extension = `${/^\d+(\.\d+){2}$/.test(version) ? version : '0.0.0'}.${digest.readUInt16BE()}`
writeFileSync(join(out, 'version.json'), JSON.stringify({ version, extension }) + '\n')
console.log(`pages ${version}: ${readdirSync(out).length} entries, ${list.length} backgrounds`)
