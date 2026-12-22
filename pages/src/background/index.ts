/**
 * Work that has to happen while no Serpents page is open. The browser starts
 * this script when something it listens to happens, and stops it when idle.
 */
import { getSettings, onSettings, type Settings } from '../lib/settings'
import { applyToWindow } from './look'
import { setUpMenus } from './menus'
import { updatePresence, watchTabs } from './presence'
import { countBlocked, setTrackerBlocking } from './trackers'
import { scheduleUpdateChecks } from './updates'
import { serveWebstoreButton } from './webstore'

async function apply(settings: Settings): Promise<void> {
  await Promise.all([applyToWindow(settings), setTrackerBlocking(settings.privacy.blockTrackers), updatePresence(settings), scheduleUpdateChecks(settings.updates.check)])
}

setUpMenus()
watchTabs()
countBlocked()
serveWebstoreButton()
onSettings((settings) => void apply(settings))
chrome.storage.onChanged.addListener((changes) => {
  if (changes.welcomed) void getSettings().then(updatePresence)
})
void getSettings().then(apply)
