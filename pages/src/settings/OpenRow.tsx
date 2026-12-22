import type { ComponentChildren } from 'preact'
import { Row } from '../components/controls'
import { openPage } from '../lib/sites'

/** A row that opens one of the browser's own pages, such as chrome://extensions. */
export function OpenRow({ label, hint, action = 'Open', url }: { label: string; hint?: ComponentChildren; action?: string; url: string }) {
  return (
    <Row label={label} hint={hint}>
      <button class="btn" onClick={() => void openPage(url)}>
        {action}
      </button>
    </Row>
  )
}
