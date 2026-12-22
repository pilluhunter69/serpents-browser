import { useEffect, useRef, useState } from 'preact/hooks'
import { openPage } from '../lib/sites'

const STEPS = [
  { text: 'Bring bookmarks and passwords from another browser', action: 'Import', url: 'chrome://settings/importData' },
  { text: 'Open links from other apps here', action: 'Make default', url: 'chrome://settings/defaultBrowser' },
  { text: 'Show friends what you are browsing on Discord', action: 'Set up Discord', url: '/settings.html#discord' }
]

/** Shown once, the first time the browser starts. */
export function Welcome() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    void chrome.storage.local.get('welcomed').then(({ welcomed }) => setVisible(!welcomed))
  }, [])
  useEffect(() => {
    if (visible) dialog.current?.showModal()
  }, [visible])

  if (!visible) return null
  return (
    <dialog class="dialog welcome" ref={dialog} aria-labelledby="welcome-title" onClose={() => void chrome.storage.local.set({ welcomed: true }).then(() => setVisible(false))}>
      <form method="dialog">
        <img src="/art/logo.png" alt="" width={72} />
        <h2 id="welcome-title">Welcome to Serpents Browser</h2>
        {STEPS.map(({ text, action, url }) => (
          <div class="row" key={url}>
            <p>{text}</p>
            <button type="button" class="btn" onClick={() => void openPage(new URL(url, location.href).href)}>
              {action}
            </button>
          </div>
        ))}
        <footer>
          <span class="grow" />
          <button class="btn primary">Start browsing</button>
        </footer>
      </form>
    </dialog>
  )
}
