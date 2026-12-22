import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { sleep, start, until } from './browser.mjs'

/** Takes the place of the Discord app and remembers everything it is told. */
class PretendDiscord {
  received = []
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

  get updates() {
    return this.received.filter(({ message }) => message.cmd === 'SET_ACTIVITY')
  }

  get activity() {
    return this.updates.at(-1)?.message.args.activity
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

const shows = (details, state) => until(() => discord.activity?.details === details && discord.activity.state === state, `"${details}", "${state}"`, 15)

test('does nothing without an application ID', () => until(async () => (await status()) === 'no-id', 'the missing ID'))

test('waits for the Discord app and then connects', async () => {
  await app.change({ discord: { clientId: '123456789012345678' } })
  await until(async () => (await status()) === 'searching', 'the search')
  await discord.open(address)
  // Looks again every 15 seconds.
  await until(async () => (await status()) === 'connected', 'the connection', 25)
  assert.equal(discord.received[0].message.client_id, '123456789012345678')
  assert.equal((await app.stored('session', 'discord')).user, 'Cobra')
})

test('describes the open site', async () => {
  await app.open('https://www.youtube.com/watch')
  await shows('Browsing YouTube', 'Watching videos')
  assert.deepEqual(discord.activity.buttons, [{ label: 'Join the Serpents', url: 'https://discord.gg/bS6uchJvg2' }])
  assert.equal(discord.activity.assets.large_image, 'serpents_logo')
  assert.ok(discord.activity.timestamps.start > 1e12)
  await app.open('https://music.youtube.com/')
  await shows('Browsing YouTube Music', 'Listening to music')
  await app.open('https://somewhere.example/')
  await shows('Browsing somewhere.example', 'Browsing the Web')
  assert.ok(!JSON.stringify(discord.received).includes('Page of'), 'a page title was sent without being asked for')
})

test('follows the settings', async () => {
  await app.change({ discord: { fullTitle: true } })
  await shows('Browsing somewhere.example', 'Page of somewhere.example')
  await app.change({ discord: { customStatus: 'Making games', joinButton: false } })
  await shows('Browsing somewhere.example', 'Making games')
  assert.equal(discord.activity.buttons, undefined)
  await app.change({ discord: { customStatus: '' } })
  await shows('Browsing somewhere.example', 'Page of somewhere.example')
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
  const times = discord.updates.map(({ time }) => time)
  for (let i = 5; i < times.length; i++) assert.ok(times[i] - times[i - 5] > 19000, `six updates in ${times[i] - times[i - 5]} ms`)
})

test('stops when it is switched off', async () => {
  await app.change({ discord: { enabled: false } })
  await until(async () => (await status()) === 'off', 'the end')
})
