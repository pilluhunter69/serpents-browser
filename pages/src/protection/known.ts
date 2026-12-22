/**
 * The well-known websites, which open without any checks. The list is one long
 * sorted text (see build/update_sites.py) and is searched as it is, because
 * tens of thousands of separate words would take far more memory.
 */
let list: Promise<string> | null = null

function contains(text: string, site: string): boolean {
  let from = 0
  let to = text.length
  while (from < to) {
    const start = text.lastIndexOf('\n', ((from + to) >> 1) - 1) + 1
    const end = text.indexOf('\n', start)
    const line = text.slice(start, end)
    if (line === site) return true
    if (line < site) from = end + 1
    else to = start
  }
  return false
}

/** "a.example.com" gives "a.example.com" and "example.com". */
export function withParents(host: string): string[] {
  const parts = host.split('.')
  return parts.slice(0, -1).map((_, i) => parts.slice(i).join('.'))
}

/** Routers, printers and other things in the home network. */
const isLocal = (host: string): boolean => !host.includes('.') || /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01])|169\.254)\.[\d.]+$/.test(host) || /\.(local|lan|home|internal|home\.arpa)$/.test(host)

export async function isKnown(host: string): Promise<boolean> {
  if (isLocal(host)) return true
  list ??= fetch('/config/known-sites.txt').then((file) => file.text())
  const text = await list
  return withParents(host).some((site) => contains(text, site))
}
