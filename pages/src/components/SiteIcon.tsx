import { useEffect, useState } from 'preact/hooks'
import type { Site } from '../lib/settings'
import { hostOf, iconOf } from '../lib/sites'

const bytes = async (url: string): Promise<Uint8Array> => new Uint8Array(await (await fetch(url)).arrayBuffer())
const known = new Map<string, Promise<boolean>>()
let globe: Promise<Uint8Array> | null = null

/**
 * The browser only knows icons of sites that were opened before. For all others
 * it returns a plain globe, so compare the answer with the globe.
 */
function hasIcon(url: string): Promise<boolean> {
  globe ??= bytes(iconOf('https://no-icon.invalid/', 32))
  let answer = known.get(url)
  if (!answer) {
    answer = Promise.all([bytes(iconOf(url, 32)), globe]).then(([icon, plain]) => {
      const found = icon.length !== plain.length || icon.some((byte, i) => byte !== plain[i])
      // Look again next time: the site may be opened in the meantime.
      if (!found) known.delete(url)
      return found
    })
    known.set(url, answer)
  }
  return answer
}

/** A website's icon, or its first letter in the Serpents lettering while there is none. */
export function SiteIcon({ site, size = 24 }: { site: Site; size?: number }) {
  const [found, setFound] = useState<boolean | null>(null)
  useEffect(() => {
    let current = true
    void hasIcon(site.url).then((answer) => current && setFound(answer))
    return () => {
      current = false
    }
  }, [site.url])

  return (
    <span class="site-icon" style={{ width: size, height: size, fontSize: size }}>
      {found && <img src={iconOf(site.url, size * 2)} alt="" draggable={false} />}
      {found === false && <b>{(site.title || hostOf(site.url)).charAt(0).toUpperCase()}</b>}
    </span>
  )
}
