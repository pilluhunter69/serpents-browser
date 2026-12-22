/** Removes what scam sites left behind. Downloaded files stay; the user is only told about them. */
import { hostOf } from '../lib/sites'
import { isOneOf } from './addresses'
import { withParents } from './known'

/** A site that was opened before it got on the list. Kept in chrome.storage.local under 'found' until the user has seen it. */
export interface FoundSite {
  site: string
  openedAt: number
  /** Names of files that were downloaded from it and are still there. */
  files: string[]
}

const PERMISSIONS = ['notifications', 'location', 'camera', 'microphone', 'automaticDownloads', 'popups'] as const

/** "ask" is how every site starts; pop-ups start blocked. */
async function setPermissions(site: string, setting: 'block' | 'ask'): Promise<void> {
  const primaryPattern = /^[\d.]+$/.test(site) ? `*://${site}/*` : `*://*.${site}/*`
  for (const permission of PERMISSIONS) {
    const api = chrome.contentSettings[permission] as chrome.contentSettings.ContentSetting<string>
    await api.set({ primaryPattern, setting: permission === 'popups' ? 'block' : setting })
  }
}

/** Deletes everything the site saved, takes its permissions away and removes it from the history. */
export async function forgetSite(site: string): Promise<void> {
  const origins = ['https://', 'http://', 'https://www.', 'http://www.'].map((start) => start + site) as [string, ...string[]]
  await chrome.browsingData.remove({ origins }, { cache: true, cacheStorage: true, cookies: true, fileSystems: true, indexedDB: true, localStorage: true, serviceWorkers: true })
  await setPermissions(site, 'block')
  for (const { url = '' } of await chrome.history.search({ text: site, startTime: 0, maxResults: 10_000 })) {
    if (isOneOf(hostOf(url), [site])) await chrome.history.deleteUrl({ url })
  }
}

/** Lets a site ask for permissions again, after the user decided to trust it. */
export const unblockSite = (site: string): Promise<void> => setPermissions(site, 'ask')

/** Looks for sites in the history that are on the list, and forgets them. */
export async function cleanHistory(list: string[], trusted: string[], since: number): Promise<FoundSite[]> {
  const scams = new Set(list)
  const openedAt = new Map<string, number>()
  for (const { url = '', lastVisitTime = 0 } of await chrome.history.search({ text: '', startTime: since, maxResults: 100_000 })) {
    const site = withParents(hostOf(url)).find((name) => scams.has(name))
    if (site && !isOneOf(site, trusted)) openedAt.set(site, Math.max(lastVisitTime, openedAt.get(site) ?? 0))
  }
  if (!openedAt.size) return []

  const downloads = await chrome.downloads.search({ state: 'complete', exists: true, limit: 0 })
  const filesFrom = (site: string): string[] =>
    downloads.filter(({ url, finalUrl, referrer }) => [url, finalUrl, referrer].some((address) => isOneOf(hostOf(address), [site]))).map(({ filename }) => filename.split(/[\\/]/).at(-1)!)
  const found = [...openedAt].map(([site, time]) => ({ site, openedAt: time, files: [...new Set(filesFrom(site))] }))
  for (const { site } of found) await forgetSite(site)
  const { found: earlier = [] } = (await chrome.storage.local.get('found')) as { found?: FoundSite[] }
  await chrome.storage.local.set({ found: [...found, ...earlier.filter(({ site }) => !openedAt.has(site))] })
  return found
}
