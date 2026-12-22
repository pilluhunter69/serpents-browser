/** Looks for a newer version among the project's GitHub releases. */
export const PROJECT_URL = 'https://github.com/pilluhunter69/serpents-browser'
const RELEASES = 'https://api.github.com/repos/pilluhunter69/serpents-browser/releases/latest'

export interface Update {
  version: string
  url: string
  checkedAt: number
}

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

/** Checks now and remembers the answer under 'update'. Returns null when there is nothing newer. */
export async function checkForUpdate(): Promise<Update | null> {
  const current = await currentVersion()
  // Versions built by hand have no number to compare with.
  if (!/^v?\d/.test(current)) return null
  const response = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } })
  if (response.status !== 404 && !response.ok) throw new Error(`GitHub answered ${response.status}`)
  const release = response.ok ? ((await response.json()) as { tag_name: string; html_url: string }) : null
  const update = release && isNewer(release.tag_name, current) ? { version: release.tag_name.replace(/^v/, ''), url: release.html_url, checkedAt: Date.now() } : null
  await chrome.storage.local.set({ update, updateCheckedAt: Date.now() })
  return update
}
