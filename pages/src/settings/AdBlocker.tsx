import type { ComponentChildren } from 'preact'
import { Row } from '../components/controls'
import { openPage } from '../lib/sites'
import { AD_BLOCKER, fileOf, useExtension } from '../lib/webstore'

/** Adds uBlock Origin Lite. It comes from the store, so its lists stay up to date without a new version of the browser. */
export function AdBlocker({ label, hint }: { label: string; hint?: ComponentChildren }) {
  const state = useExtension(AD_BLOCKER)
  return (
    <Row label={label} hint={hint}>
      {state === 'missing' && (
        <button type="button" class="btn" onClick={() => location.assign(fileOf(AD_BLOCKER))}>
          Add ad blocker
        </button>
      )}
      {(state === 'on' || state === 'off') && (
        <button type="button" class="btn" onClick={() => void openPage(`chrome://extensions/?id=${AD_BLOCKER}`)}>
          {state === 'on' ? 'Added' : 'Switched off'}
        </button>
      )}
    </Row>
  )
}
