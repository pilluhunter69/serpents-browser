import { useStored } from '../lib/hooks'
import { day } from '../lib/time'
import type { FoundSite } from '../protection/cleanup'

/** Tells about a site that turned out to be a scam after it was opened. */
export function ScamNotice() {
  const found = useStored<FoundSite[]>('found', [])
  const [first, ...rest] = found
  if (!first) return null
  const { site, openedAt, files } = first
  return (
    <section class="notice" role="alert">
      <h2>You opened a scam site</h2>
      <p>
        <strong>{site}</strong>, which you opened {day(openedAt)}, is on the list of scam sites now. The browser deleted what it had saved. If you typed a password there, change it on the real site and log out on all devices.
      </p>
      {files.length > 0 && (
        <p>
          You also downloaded <strong>{files.join(', ')}</strong> from it. Delete {files.length === 1 ? 'that file' : 'those files'} without opening {files.length === 1 ? 'it' : 'them'}.
        </p>
      )}
      <button class="btn primary" onClick={() => void chrome.storage.local.set({ found: rest })}>
        Got it
      </button>
    </section>
  )
}
