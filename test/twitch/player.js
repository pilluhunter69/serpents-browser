// Plays the test stream the way Twitch's player does: in a worker, in small
// pieces, picture and sound apart, and with the description in front of every
// two seconds of picture. The seconds in the picture are those of the stream.
//   change=10    another quality from that second on, and a bit of the sound twice
//   joined=14    only what came after that second, for somebody who opened the stream then
//   both         the same, with picture and sound in the same pieces
//   breaks=4-14  comes second by second, with a connection that is gone from the 4th to the 14th
const [, change] = /change=(\d+)/.exec(name) ?? []
const [, joined = 0] = /joined=(\d+)/.exec(name) ?? []
const breaks = [...name.matchAll(/(\d+)-(\d+)/g)].map(([, from, to]) => [Number(from), Number(to)])

/** What the page said last, by name. */
const orders = {}
let skip = false
addEventListener('message', ({ data }) => {
  // The real one would stumble over messages of others.
  if (!data.funcName) return postMessage({ stranger: data })
  orders[data.funcName] = data.args
  if (data.funcName === 'onClientSinkBuffering' && orders.setRebufferToLive?.[0]) skip = true
})

function split(file) {
  const view = new DataView(file)
  const boxes = []
  for (let at = 0; at < file.byteLength; at += view.getUint32(at)) boxes.push(file.slice(at, at + view.getUint32(at)))
  const joined = (list) => new Blob(list).arrayBuffer()
  return { init: joined(boxes.slice(0, 2)), frames: Array.from({ length: (boxes.length - 2) >> 1 }, (_, i) => joined(boxes.slice(2 + 2 * i, 4 + 2 * i))) }
}

async function load(file) {
  const { init, frames } = split(await (await fetch(`https://assets.twitch.tv/${file}.mp4`)).arrayBuffer())
  return { init: await init, frames: await Promise.all(frames) }
}

async function append(buffer, parts) {
  buffer.appendBuffer(await new Blob(parts).arrayBuffer())
  await new Promise((resolve) => buffer.addEventListener('updateend', resolve, { once: true }))
}

async function play() {
  const [picture, small, sound] = await Promise.all(['picture', 'picture-small', 'sound'].map(load))
  const source = await open()
  const sounds = source.addSourceBuffer('video/mp4;codecs="mp4a.40.2"')
  const pictures = source.addSourceBuffer('video/mp4;codecs="avc1.4D401E"')
  // Only live streams have no end.
  source.duration = joined ? Infinity : 25
  const playSound = async () => {
    await append(sounds, [sound.init])
    const at = (second) => Math.round((second / 24) * sound.frames.length)
    let twice = change && at(change)
    for (let i = at(joined); i < sound.frames.length; i += 5) {
      if (twice && i > twice) [i, twice] = [i - 3, 0]
      await append(sounds, sound.frames.slice(i, i + 5))
    }
  }
  const playPicture = async () => {
    for (let i = joined * 30; i < picture.frames.length; i += 3) {
      const { init, frames } = change && i >= change * 30 ? small : picture
      await append(pictures, [...(i % 60 ? [] : [init]), ...frames.slice(i, i + 3)])
    }
  }
  await Promise.all([playSound(), playPicture()])
  postMessage({ ready: true })
}

async function open() {
  const source = new MediaSource()
  const opened = new Promise((resolve) => source.addEventListener('sourceopen', resolve, { once: true }))
  postMessage({ handle: source.handle }, [source.handle])
  await opened
  return source
}

async function playBoth() {
  const { init, frames } = await load('both')
  const source = await open()
  const buffer = source.addSourceBuffer('video/mp4;codecs="avc1.4D401E,mp4a.40.2"')
  source.duration = Infinity
  buffer.timestampOffset = 14
  await append(buffer, [init])
  for (const frame of frames) await append(buffer, [frame])
  postMessage({ ready: true })
}

async function playLive() {
  const [picture, sound] = await Promise.all(['picture', 'sound'].map(load))
  const source = await open()
  const [sounds, pictures] = ['mp4a.40.2', 'avc1.4D401E'].map((codec) => source.addSourceBuffer(`video/mp4;codecs="${codec}"`))
  source.duration = Infinity
  const begin = performance.now()
  /** Seconds of the stream: the next one to load, and the one that is zero for the viewer. */
  let [next, zero] = [0, 0]
  let cleared = false
  while (next < 120) {
    const now = (performance.now() - begin) / 1000
    if (skip && !cleared) {
      for (const [buffer, { frames }] of [[sounds, sound], [pictures, picture]]) {
        buffer.remove(0, Infinity)
        await new Promise((resolve) => buffer.addEventListener('updateend', resolve, { once: true }))
        // Now and then something from before still arrives.
        const late = Math.round(((next % 24) * frames.length) / 24)
        await append(buffer, frames.slice(late, late + 6))
      }
    }
    cleared = skip
    // Four seconds are there from the start.
    if (next >= now + 4 || breaks.some(([from, to]) => now >= from && now < to)) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      continue
    }
    const start = skip
    if (skip) {
      skip = false
      next = zero = 2 * Math.floor((now + 1) / 2)
    }
    const second = next++ % 24
    for (const buffer of [sounds, pictures]) buffer.timestampOffset = next - 1 - second - zero
    const part = (frames) => frames.slice(Math.round((second * frames.length) / 24), Math.round(((second + 1) * frames.length) / 24))
    await append(sounds, [sound.init, ...part(sound.frames)])
    await append(pictures, [...(second % 2 ? [] : [picture.init]), ...part(picture.frames)])
    postMessage({ ready: true, start })
  }
}

void (breaks.length ? playLive() : name.includes('both') ? playBoth() : play())
