import { iconOf } from '../lib/sites'

/** A website's icon. The browser returns a plain globe for sites it has not visited yet. */
export function SiteIcon({ url, size = 24 }: { url: string; size?: number }) {
  return (
    <span class="site-icon" style={{ width: size, height: size }}>
      <img src={iconOf(url, size * 2)} alt="" draggable={false} />
    </span>
  )
}
