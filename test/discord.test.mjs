import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { sleep, start, until } from './browser.mjs'

/** Takes the place of the Discord app and remembers everything it is told. */
class PretendDiscord {
  received = []
  /** Why it does not accept activities, for example 'too long'. */
  refuses = ''
  #server = net.createServer((socket) => {
    let data = Buffer.alloc(0)
    socket.on('error', () => undefined)
    socket.on('data', (part) => {
      data = Buffer.concat([data, part])
      while (data.length >= 8 && data.length >= 8 + data.readUInt32LE(4)) {
        const kind = data.readUInt32LE(0)
        const end = 8 + data.readUInt32LE(4)
        const message = JSON.parse(data.subarray(8, end).toString())
        data = data.subarray(end)
        this.received.push({ kind, message, time: Date.now() })
        if (kind === 0) socket.write(this.#frame({ cmd: 'DISPATCH', evt: 'READY', data: { v: 1, user: { username: 'cobra', global_name: 'Cobra' } } }))
        if (message.cmd === 'SET_ACTIVITY') socket.write(this.#frame(this.refuses ? { cmd: message.cmd, evt: 'ERROR', data: { code: 4000, message: this.refuses } } : { cmd: message.cmd, evt: null, data: message.args.activity }))
      }
    })
  })

  #frame(message) {
    const text = Buffer.from(JSON.stringify(message))
    const header = Buffer.alloc(8)
    header.writeUInt32LE(1, 0)
    header.writeUInt32LE(text.length, 4)
    return Buffer.concat([header, text])
  }

  open(address) {
    return new Promise((resolve) => this.#server.listen(address, resolve))
  }

  close() {
    this.#server.close()
  }

  get activity() {
    return this.received.findLast(({ message }) => message.cmd === 'SET_ACTIVITY')?.message.args.activity
  }
}

const folder = mkdtempSync(join(tmpdir(), 'discord-'))
if (process.platform !== 'win32') process.env.XDG_RUNTIME_DIR = folder
const address = process.platform === 'win32' ? '\\\\.\\pipe\\discord-ipc-0' : join(folder, 'discord-ipc-0')
const discord = new PretendDiscord()
const status = async () => (await app.stored('session', 'discord'))?.state
let app

before(async () => {
  app = await start()
})
after(async () => {
  discord.close()
  await app?.stop()
})

const shows = (details, state) => until(() => discord.activity?.details === details && discord.activity.state === state, `"${details}", "${state ?? 'nothing else'}"`, 15)

test('shows nothing before the welcome window was closed', async () => {
  await discord.open(address)
  await until(async () => (await status()) === 'off', 'the state')
  await sleep(1500)
  assert.deepEqual(discord.received, [])
})

test('connects with the built-in application ID', async () => {
  const { clientId } = JSON.parse(readFileSync(new URL('../pages/public/config/discord.json', import.meta.url), 'utf8'))
  await app.change({})
  await until(async () => (await status()) === 'connected', 'the connection')
  assert.equal(discord.received[0].message.client_id, clientId)
  assert.equal((await app.stored('session', 'discord')).user, 'Cobra')
})

test('or with one from the settings', async () => {
  await app.change({ discord: { clientId: '123456789012345678' } })
  await until(() => discord.received.some(({ message }) => message.client_id === '123456789012345678'), 'the other ID')
  await until(async () => (await status()) === 'connected', 'the connection')
})

test('describes well-known sites', async () => {
  await app.open('https://www.youtube.com/watch')
  await shows('Browsing YouTube', 'Join the Serpents')
  assert.equal(discord.activity.state_url, 'https://discord.gg/bS6uchJvg2')
  assert.deepEqual(discord.activity.buttons, [{ label: 'Join the Serpents', url: 'https://discord.gg/bS6uchJvg2' }])
  assert.equal(discord.activity.assets.large_image, 'serpents_logo')
  assert.equal(discord.activity.assets.large_url, 'https://discord.gg/bS6uchJvg2')
  assert.ok(discord.activity.timestamps.start > 1e12)
  await app.change({ discord: { joinLine: false } })
  await shows('Browsing YouTube', 'Watching videos')
  assert.equal(discord.activity.state_url, undefined)
  await app.open('https://music.youtube.com/')
  await shows('Browsing YouTube Music', 'Listening to music')
  assert.ok(!JSON.stringify(discord.received).includes('Page of'), 'a page title was sent without being asked for')
})

test('names other sites only when the user wants it', async () => {
  await app.change({ discord: { fullTitle: true } })
  await app.open('https://somewhere.example/')
  await shows('Browsing the Web', undefined)
  assert.ok(!JSON.stringify(discord.received).includes('somewhere.example'), 'the site was named')
  await app.change({ discord: { nameEverySite: true } })
  await shows('Browsing somewhere.example', 'Page of somewhere.example')
  await app.change({ discord: { fullTitle: false } })
  await shows('Browsing somewhere.example', undefined)
})

test('shows a custom status and hides the button', async () => {
  await app.change({ discord: { customStatus: 'Making games', joinButton: false } })
  await shows('Browsing somewhere.example', 'Making games')
  assert.equal(discord.activity.buttons, undefined)
  assert.equal(discord.activity.assets.large_url, undefined)
  await app.change({ discord: { customStatus: '' } })
  await shows('Browsing somewhere.example', undefined)
})

test('moves what the user chose to show to the first line when the invite needs the second', async () => {
  await app.change({ discord: { customStatus: 'Making games', joinLine: true } })
  await shows('Making games', 'Join the Serpents')
  await app.change({ discord: { customStatus: '', fullTitle: true } })
  await shows('Page of somewhere.example', 'Join the Serpents')
  await app.change({ discord: { fullTitle: false, joinLine: false } })
  await shows('Browsing somewhere.example', undefined)
})

test('tells the user when Discord does not accept the status', async () => {
  discord.refuses = 'that is too long'
  await app.change({ discord: { customStatus: 'Something' } })
  await until(async () => (await status()) === 'refused', 'the refusal', 15)
  const tab = await app.open('settings.html#discord')
  await until(async () => (await tab.evaluate(() => document.body.innerText)).includes('did not accept the status: that is too long'), 'the reason in the settings')
  discord.refuses = ''
  await tab.close()
  await app.change({ discord: { customStatus: '' } })
  await shows('Browsing somewhere.example', undefined)
  assert.deepEqual(await app.stored('session', 'discord'), { state: 'connected', user: 'Cobra', activity: { details: 'Browsing somewhere.example' } })
})

test('says nothing about private windows', async () => {
  const before = discord.received.length
  const context = await app.browser.createBrowserContext()
  const tab = await context.newPage()
  await tab.goto('https://secret.example/')
  await sleep(7000)
  assert.ok(!JSON.stringify(discord.received.slice(before)).includes('secret.example'))
  await context.close()
})

test('does not send more than Discord accepts', () => {
  // Discord counts for each connection, and the change of the ID made a new one.
  const connection = discord.received.findLastIndex(({ kind }) => kind === 0)
  const times = discord.received.slice(connection + 1).map(({ time }) => time)
  for (let i = 5; i < times.length; i++) assert.ok(times[i] - times[i - 5] > 19000, `six updates in ${times[i] - times[i - 5]} ms`)
})

test('stops when it is switched off', async () => {
  await app.change({ discord: { enabled: false } })
  await until(async () => (await status()) === 'off', 'the end')
})
