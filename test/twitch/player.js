// Plays the test stream the way Twitch's player does: in a worker, in small
// pieces, picture and sound apart, and with the description in front of every
// two seconds of picture. The seconds in the picture are those of the stream.
//   change=10    another quality from that second on
//   joined=14    only what came after that second, for somebody who opened the stream then
//   both         the same, with picture and sound in the same pieces
//   live=8       comes second by second, after eight seconds with a break that is this long
const [, change] = /change=(\d+)/.exec(name) ?? []
const [, joined = 0] = /joined=(\d+)/.exec(name) ?? []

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
    const start = Math.round((joined / 24) * sound.frames.length)
    for (let i = start; i < sound.frames.length; i += 5) await append(sounds, sound.frames.slice(i, i + 5))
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

async function playLive(pause) {
  const { init, frames } = await load('picture')
  const source = await open()
  const buffer = source.addSourceBuffer('video/mp4;codecs="avc1.4D401E"')
  source.duration = Infinity
  const start = performance.now()
  for (let second = 0; second < 90; second++) {
    // Four seconds are there from the start.
    const due = second >= 8 && second < 8 + pause ? 4 + pause : second - 4
    await new Promise((resolve) => setTimeout(resolve, start + due * 1000 - performance.now()))
    buffer.timestampOffset = second - (second % 24)
    await append(buffer, [...(second % 2 ? [] : [init]), ...frames.slice((second % 24) * 30, ((second % 24) + 1) * 30)])
    postMessage({ ready: true })
  }
}
// The real one gets messages of its own and would stumble over others.
addEventListener('message', ({ data }) => postMessage({ stranger: data }))
const [, pause] = /live=(\d+)/.exec(name) ?? []
void (pause ? playLive(Number(pause)) : name.includes('both') ? playBoth() : play())
