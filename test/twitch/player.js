// Plays the test stream the way Twitch's player does: in a worker, in small
// pieces, picture and sound apart, and with the description in front of every
// two seconds of picture. The seconds in the picture are those of the stream.
const [, change] = /change=(\d+)/.exec(name) ?? []
// Somebody who opened the stream later has only what came after that second.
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
  const source = new MediaSource()
  const opened = new Promise((resolve) => source.addEventListener('sourceopen', resolve, { once: true }))
  postMessage({ handle: source.handle }, [source.handle])
  await opened
  const sounds = source.addSourceBuffer('video/mp4;codecs="mp4a.40.2"')
  const pictures = source.addSourceBuffer('video/mp4;codecs="avc1.4D401E"')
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
// The real one gets messages of its own and would stumble over others.
addEventListener('message', ({ data }) => postMessage({ stranger: data }))
void play()
