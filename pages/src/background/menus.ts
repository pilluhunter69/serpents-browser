import { openDownload } from '../downloads/window'
import { getSettings, updateSettings, type Settings } from '../lib/settings'
import { openPage } from '../lib/sites'

/** Pages that are about one video. */
const VIDEOS = [
  'https://*.youtube.com/watch*',
  'https://*.youtube.com/shorts/*',
  'https://youtu.be/*',
  'https://www.twitch.tv/videos/*',
  'https://www.twitch.tv/*/clip/*',
  'https://clips.twitch.tv/*'
]

/** Entries in the right-click menu: for the icons in the side strip, and for videos. */
export function applyMenus({ youtube }: Settings): void {
  const onStrip = { contexts: ['link'] as ['link'], documentUrlPatterns: [chrome.runtime.getURL('sidebar.html')] }
  const title = 'Download video or sound'
  const entries: chrome.contextMenus.CreateProperties[] = [
    { id: 'strip-remove', title: 'Remove from side strip', ...onStrip },
    { id: 'strip-change', title: 'Change side strip', ...onStrip }
  ]
  if (youtube.downloads) {
    entries.push(
      { id: 'download-page', title, contexts: ['page'], documentUrlPatterns: VIDEOS },
      { id: 'download-link', title, contexts: ['link'], targetUrlPatterns: VIDEOS },
      { id: 'download-video', title, contexts: ['video'], documentUrlPatterns: ['https://*/*'] }
    )
  }
  chrome.contextMenus.removeAll(() => {
    // After two quick changes an entry can be there already, which is just as good.
    for (const entry of entries) chrome.contextMenus.create(entry, () => void chrome.runtime.lastError)
  })
}

export function watchMenus(): void {
  chrome.contextMenus.onClicked.addListener(({ menuItemId, linkUrl, pageUrl }, tab) => {
    if (menuItemId === 'strip-change') void openPage(chrome.runtime.getURL('settings.html#strip'))
    if (menuItemId === 'strip-remove') {
      void getSettings().then(({ sidebar }) => updateSettings({ sidebar: { sites: sidebar.sites.filter(({ url }) => url !== linkUrl) } }))
    }
    if (menuItemId === 'download-link' && linkUrl) void openDownload(linkUrl)
    if ((menuItemId === 'download-page' || menuItemId === 'download-video') && pageUrl) void openDownload(pageUrl, tab?.title)
  })
}
