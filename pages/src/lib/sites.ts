import type { Site } from './settings'

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** Turns "example.com" into a full address. Returns null when it cannot be one. */
export function toUrl(text: string): string | null {
  const value = text.trim()
  if (!value) return null
  if (/^https?:\/\//i.test(value)) return URL.canParse(value) ? new URL(value).href : null
  // Things like "chrome://settings" or "mailto:" are not websites.
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(value)) return null
  if (/\s/.test(value) || !/^(localhost|[\p{L}\d-]+(\.[\p{L}\d-]+)+)(:\d+)?([/?#].*)?$/iu.test(value)) return null
  const local = /^(localhost|127\.|10\.|192\.168\.)/i.test(value)
  const url = `${local ? 'http' : 'https'}://${value}`
  return URL.canParse(url) ? new URL(url).href : null
}

/** The browser's own copy of a site's icon. */
export function iconOf(url: string, size = 32): string {
  return `/_favicon/?pageUrl=${encodeURIComponent(url)}&size=${size}`
}

export function sameSite(a: string, b: string): boolean {
  return hostOf(a) !== '' && hostOf(a) === hostOf(b)
}

/** Opens a site from the side strip: goes to a tab that already has it, or opens a new one. */
export async function openSite(site: Site): Promise<void> {
  const tabs = await chrome.tabs.query({ currentWindow: true })
  const open = tabs.filter((tab) => tab.url && sameSite(tab.url, site.url))
  const target = open.find((tab) => tab.active) ? null : open.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0]
  if (target?.id !== undefined) await chrome.tabs.update(target.id, { active: true })
  else if (!open.length) await chrome.tabs.create({ url: site.url })
}

/** Opens a page of the browser, reusing a tab that already shows it. */
export async function openPage(url: string): Promise<void> {
  const base = url.split('#')[0]
  const [existing] = (await chrome.tabs.query({ currentWindow: true })).filter((tab) => tab.url?.split('#')[0] === base)
  if (existing?.id !== undefined) await chrome.tabs.update(existing.id, { active: true, url })
  else await chrome.tabs.create({ url })
}
