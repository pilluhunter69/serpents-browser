import { useStored } from '../lib/hooks'
import { AD_BLOCKER, fileOf, useExtension } from '../lib/webstore'

/** For people who skipped the ad blocker in the welcome window, or closed that one before it had it. */
export function AdBlockerOffer() {
  const state = useExtension(AD_BLOCKER)
  const welcomed = useStored('welcomed', false)
  const declined = useStored('adBlockerDeclined', false)
  if (state !== 'missing' || !welcomed || declined) return null
  return (
    <section class="offer" aria-label="Ad blocker">
      <p>Block ads on YouTube and other sites?</p>
      <button class="btn" onClick={() => void chrome.storage.local.set({ adBlockerDeclined: true })}>
        No thanks
      </button>
      <button class="btn primary" onClick={() => location.assign(fileOf(AD_BLOCKER))}>
        Add ad blocker
      </button>
    </section>
  )
}
