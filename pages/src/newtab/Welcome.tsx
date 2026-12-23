import { useEffect, useRef, useState } from 'preact/hooks'
import { Toggle } from '../components/controls'
import { updateSettings, type Settings } from '../lib/settings'
import { openPage } from '../lib/sites'
import { AdBlocker } from '../settings/AdBlocker'

const STEPS = [
  { text: 'Bring bookmarks and passwords from another browser', action: 'Import', url: chrome.runtime.getURL('settings.html#import') },
  { text: 'Open links from other apps here', action: 'Make default', url: 'chrome://settings/defaultBrowser' }
]

/** Shown once, the first time the browser starts. Discord shows nothing until it is closed. */
export function Welcome({ discord }: { discord: Settings['discord'] }) {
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
            <button type="button" class="btn" onClick={() => void openPage(url)}>
              {action}
            </button>
          </div>
        ))}
        <AdBlocker label="Block ads on YouTube and other sites" />
        <Toggle
          label="Show on Discord what I am browsing"
          hint="Friends see for example “Browsing YouTube”. Private windows are never shown."
          value={discord.enabled}
          onChange={(enabled) => void updateSettings({ discord: { enabled } })}
        />
        <footer>
          <span class="grow" />
          <button class="btn primary">Start browsing</button>
        </footer>
      </form>
    </dialog>
  )
}
