// Bundles the pages into dist/serpents, the folder that ships in
// resources/serpents next to the browser. Usage: node build.mjs [version]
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
    background: join(root, 'src/background/index.ts')
  },
  outdir: out,
  format: 'esm',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  // Images and fonts are files in the folder, not part of the bundle.
  external: ['/art/*', '/fonts/*']
})
// Scripts that run inside websites cannot be modules.
await build({ ...options, entryPoints: { webstore: join(root, 'src/webstore/index.ts'), check: join(root, 'src/check/index.ts') }, outdir: out, format: 'iife' })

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
writeFileSync(join(out, 'version.json'), JSON.stringify({ version }) + '\n')
console.log(`pages ${version}: ${readdirSync(out).length} entries, ${list.length} backgrounds`)
