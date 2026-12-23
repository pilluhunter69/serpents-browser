/**
 * Work that has to happen while no Serpents page is open. The browser starts
 * this script when something it listens to happens, and stops it when idle.
 */
import { keepShippedBackgrounds } from '../lib/backgrounds'
import { getSettings, onSettings, type Settings } from '../lib/settings'
import { applyProtection, startProtection } from '../protection'
import { applyToWindow } from './look'
import { setUpMenus } from './menus'
import { updatePresence, watchTabs } from './presence'
import { countBlocked, setTrackerBlocking } from './trackers'
import { applyToTwitch, serveClips } from './twitch'
import { scheduleUpdateChecks, watchUpdates } from './updates'
import { serveWebstoreButton } from './webstore'

async function apply(settings: Settings): Promise<void> {
  await Promise.all([
    applyToWindow(settings),
    setTrackerBlocking(settings.privacy.blockTrackers),
    updatePresence(settings),
    scheduleUpdateChecks(settings.updates.check),
    applyToTwitch(settings),
    applyProtection(settings)
  ])
}

startProtection()
serveWebstoreButton()
serveClips()
// Private windows have a copy of this script of their own. All the rest is up to the other one.
if (!chrome.extension.inIncognitoContext) {
  setUpMenus()
  watchTabs()
  countBlocked()
  watchUpdates()
  onSettings((settings) => void apply(settings))
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.welcomed) void getSettings().then(updatePresence)
  })
  void getSettings().then(apply)
  void keepShippedBackgrounds()
}
