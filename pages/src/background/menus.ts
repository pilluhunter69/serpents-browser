import { getSettings, updateSettings } from '../lib/settings'
import { openPage } from '../lib/sites'

/** Adds entries to the right-click menu of the icons in the side strip. */
export function setUpMenus(): void {
  const onStrip = { contexts: ['link'] as ['link'], documentUrlPatterns: [chrome.runtime.getURL('sidebar.html')] }
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'strip-remove', title: 'Remove from side strip', ...onStrip })
    chrome.contextMenus.create({ id: 'strip-change', title: 'Change side strip', ...onStrip })
  })

  chrome.contextMenus.onClicked.addListener(({ menuItemId, linkUrl }) => {
    if (menuItemId === 'strip-change') void openPage(chrome.runtime.getURL('settings.html#strip'))
    if (menuItemId === 'strip-remove') {
      void getSettings().then(({ sidebar }) => updateSettings({ sidebar: { sites: sidebar.sites.filter(({ url }) => url !== linkUrl) } }))
    }
  })
}
