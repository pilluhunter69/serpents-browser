/** Looks for a newer version among the project's GitHub releases. */
export const PROJECT_URL = 'https://github.com/pilluhunter69/serpents-browser'
const RELEASES = 'https://api.github.com/repos/pilluhunter69/serpents-browser/releases/latest'

const INSTALLER = 'Serpents-Browser-Setup.exe'

/** A newer version; kept in chrome.storage.local under 'update'. */
export interface Update {
  version: string
  /** Its page, for people who want to download it themselves. */
  url: string
  installer?: { address: string; checksum: string }
  checkedAt: number
}

/** How far its installation is; kept in chrome.storage.session under 'updating'. */
export interface Updating {
  state: 'downloading' | 'ready' | 'installing' | 'failed'
  /** Whether somebody asked for it. Otherwise it waits until the browser is closed. */
  now: boolean
  done?: number
  total?: number
}

/** "Downloading, 43%" */
export function progressOf({ state, done, total }: Updating): string {
  if (state === 'installing') return 'Installing. The browser opens again in a moment'
  return done && total ? `Downloading, ${Math.floor((done / total) * 100)}%` : 'Downloading'
}

/** Asks the background script to install the newer version. */
export const UPDATE_NOW = 'update-now'
export const updateNow = (): void => void chrome.runtime.sendMessage({ type: UPDATE_NOW })

export async function currentVersion(): Promise<string> {
  return ((await (await fetch('/version.json')).json()) as { version: string }).version
}

/** Compares versions like "1.4.0" and "1.10.2". */
export function isNewer(candidate: string, current: string): boolean {
  const parts = (version: string): number[] => version.replace(/^v/, '').split('.').map((part) => Number.parseInt(part, 10) || 0)
  const [a, b] = [parts(candidate), parts(current)]
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0)
    if (difference) return difference > 0
  }
  return false
}

interface Release {
  tag_name: string
  html_url: string
  assets: { name: string; browser_download_url: string; digest?: string | null }[]
}

function describe({ tag_name, html_url, assets }: Release): Update {
  const file = assets.find(({ name }) => name === INSTALLER)
  const checksum = file?.digest?.match(/^sha256:([0-9a-f]{64})$/)?.[1]
  return { version: tag_name.replace(/^v/, ''), url: html_url, ...(file && checksum ? { installer: { address: file.browser_download_url, checksum } } : {}), checkedAt: Date.now() }
}

/** Checks now and remembers the answer under 'update'. Returns null when there is nothing newer. */
export async function checkForUpdate(): Promise<Update | null> {
  const current = await currentVersion()
  // Versions built by hand have no number to compare with.
  if (!/^v?\d/.test(current)) return null
  const response = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } })
  if (response.status !== 404 && !response.ok) throw new Error(`GitHub answered ${response.status}`)
  const release = response.ok ? ((await response.json()) as Release) : null
  const update = release && isNewer(release.tag_name, current) ? describe(release) : null
  await chrome.storage.local.set({ update, updateCheckedAt: Date.now() })
  return update
}
