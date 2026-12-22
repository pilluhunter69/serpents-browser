import { useEffect, useState } from 'preact/hooks'
import { SiteIcon } from '../components/SiteIcon'
import type { Site } from '../lib/settings'
import { hostOf } from '../lib/sites'

const COUNT = 5

async function loadRecent(hidden: Site[]): Promise<Site[]> {
  const skip = new Set(hidden.map(({ url }) => hostOf(url)))
  const pages = await chrome.history.search({ text: '', startTime: 0, maxResults: 120 })
  const recent: Site[] = []
  for (const { url, title } of pages) {
    if (!url || !/^https?:/.test(url)) continue
    const host = hostOf(url)
    if (skip.has(host)) continue
    skip.add(host)
    recent.push({ url, title: title || host })
    if (recent.length === COUNT) break
  }
  return recent
}

/** The last pages from sites that are not among the favorites. */
export function Recent({ hidden }: { hidden: Site[] }) {
  const [sites, setSites] = useState<Site[]>([])
  useEffect(() => void loadRecent(hidden).then(setSites), [hidden])

  if (!sites.length) return null
  return (
    <ul class="recent" aria-label="Recently visited">
      {sites.map((site) => (
        <li key={site.url}>
          <a href={site.url} title={site.title}>
            <SiteIcon site={{ ...site, title: hostOf(site.url) }} size={16} />
            {hostOf(site.url)}
          </a>
        </li>
      ))}
    </ul>
  )
}
