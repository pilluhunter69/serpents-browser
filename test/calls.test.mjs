import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { start } from './browser.mjs'

let app
before(async () => {
  // A pretend mic that beeps.
  app = await start({ options: ['--use-fake-device-for-media-stream'] })
})
after(() => app?.stop())

/** Runs on a page. Calls itself and tells what arrived at the other end, and which addresses it got to see for that. */
async function call(voice) {
  const [caller, friend] = [new RTCPeerConnection(), new RTCPeerConnection()]
  const addresses = []
  caller.onicecandidate = ({ candidate }) => {
    if (!candidate) return
    if (candidate.address) addresses.push(candidate.address)
    void friend.addIceCandidate(candidate)
  }
  friend.onicecandidate = ({ candidate }) => void (candidate && caller.addIceCandidate(candidate))
  if (voice) {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true })
    for (const track of mic.getTracks()) caller.addTrack(track, mic)
  } else caller.createDataChannel('chat')
  await caller.setLocalDescription(await caller.createOffer())
  await friend.setRemoteDescription(caller.localDescription)
  await friend.setLocalDescription(await friend.createAnswer())
  await caller.setRemoteDescription(friend.localDescription)
  await new Promise((resolve) => setTimeout(resolve, 5000))
  const arrived = [...(await friend.getStats()).values()].find(({ type }) => type === 'inbound-rtp')
  return { state: caller.connectionState, packets: arrived?.packetsReceived ?? 0, addresses }
}

test('voices get through', async () => {
  await app.browser.defaultBrowserContext().overridePermissions('https://discord.com', ['microphone'])
  const tab = await app.open('https://discord.com/')
  const { state, packets } = await tab.evaluate(call, true)
  assert.equal(state, 'connected')
  assert.ok(packets > 50, `${packets} packets arrived`)
  await tab.close()
})

test('sites that may not use the mic do not see the address in the local network', async () => {
  const tab = await app.open('https://example.org/')
  assert.deepEqual((await tab.evaluate(call, false)).addresses, [])
  await tab.close()
})
