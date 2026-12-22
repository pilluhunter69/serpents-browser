/**
 * The list of known scam and virus sites: "Threat Intelligence Feeds" by HaGeZi
 * (https://github.com/hagezi/dns-blocklists). The browser downloads it once a
 * day and compares addresses on this computer, so nobody learns what is visited.
 */
import { isOneOf } from './addresses'
import { loadConfig } from './config'

const SOURCES = ['https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/tif.mini.txt', 'https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/tif.mini.txt']
/** A list shorter than this is broken. The real one has more than 100,000 sites. */
const FEWEST = 10_000
const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000

/** Kept in chrome.storage.local under 'scamList'. */
export interface ListInfo {
  count: number
  /** When the list was downloaded; 0 when there is none. */
  updatedAt: number
  /** When to download it again. */
  nextAt: number
}

const NO_LIST: ListInfo = { count: 0, updatedAt: 0, nextAt: 0 }

// The list itself is too long for chrome.storage. The address is only a label.
const LABEL = 'https://protection.invalid/scam-sites'
const store = (): Promise<Cache> => caches.open('protection')

export async function listInfo(): Promise<ListInfo> {
  return ((await chrome.storage.local.get('scamList')).scamList as ListInfo | undefined) ?? NO_LIST
}

const saveInfo = (scamList: ListInfo): Promise<void> => chrome.storage.local.set({ scamList })

export async function readList(): Promise<string[]> {
  const text = await (await (await store()).match(LABEL))?.text()
  return text ? text.split('\n') : []
}

async function download(): Promise<string[]> {
  const { names } = await loadConfig()
  const real = names.flatMap(({ domains }) => domains)
  for (const source of SOURCES) {
    try {
      const response = await fetch(source, { cache: 'no-cache' })
      if (!response.ok) continue
      // One site per line: ||example.com^
      const sites = [...(await response.text()).matchAll(/^\|\|([a-z0-9.-]+)\^$/gm)].map((match) => match[1]!)
      // Should a well-known name ever get on the list by mistake, it keeps working.
      if (sites.length >= FEWEST) return sites.filter((site) => !isOneOf(site, real) && !real.some((domain) => domain.endsWith(`.${site}`)))
    } catch {
      // Try the next source.
    }
  }
  throw new Error('No source has the list')
}

/** Gets the newest list. Fails when there is no connection, and is tried again an hour later. */
export async function updateList(): Promise<string[]> {
  try {
    const sites = await download()
    await (await store()).put(LABEL, new Response(sites.join('\n')))
    await saveInfo({ count: sites.length, updatedAt: Date.now(), nextAt: Date.now() + DAY })
    return sites
  } catch (error) {
    await saveInfo({ ...(await listInfo()), nextAt: Date.now() + HOUR })
    throw error
  }
}

export async function clearList(): Promise<void> {
  await (await store()).delete(LABEL)
  await saveInfo({ ...NO_LIST, nextAt: Date.now() + DAY })
}
