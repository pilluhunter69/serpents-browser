/**
 * Recognises addresses that imitate a well-known name, such as roblox.com.am,
 * rob1ox.xyz or steamcommuniyt.com. The names are in config/protection.json.
 *
 * Most tricks can be written as a pattern. build.mjs turns the patterns into
 * rules/addresses.json, which the browser checks by itself before it asks a site
 * for anything. Misspellings need a calculation, so visits.ts looks for those.
 */
export interface Name {
  name: string
  /** How the name is written in addresses. */
  words: string[]
  /** Its real addresses, the main one first. Not those where it hosts pages of others, such as github.io. */
  domains: string[]
  /** Set when it uses its name with the endings of many countries. */
  countries?: boolean
  /** Words that other sites use in their address too, so only clear tricks count. */
  common?: string[]
  /** Whether to look for misspellings. Not for names that resemble other words. */
  misspelled?: boolean
  /** Similar words that mean something else. */
  others?: string[]
  /** One sentence about how to recognise the real site. */
  tip?: string
}

/** What a letter is replaced with in fake addresses: other single characters, or two that look like it. */
const SINGLE: Record<string, string> = { a: '4', b: '8', e: '3', g: '9q', i: '1l', l: '1i', o: '0', s: '5', t: '7', u: 'v', v: 'u', z: '2' }
const PAIR: Record<string, string> = { d: 'cl', m: 'rn', w: 'vv' }

/**
 * Patterns for the word with at least one letter swapped: "r0blox" and
 * "rob1ox", but not "roblox". Each takes care of the first swap in a few
 * places, because the browser only accepts small patterns.
 */
function swapped(word: string): string[] {
  const letters = [...word]
  const swaps = letters.map((letter) => (SINGLE[letter] ? `[${SINGLE[letter]}]` : PAIR[letter]))
  const either = letters.map((letter) => (SINGLE[letter] ? `[${letter}${SINGLE[letter]}]` : PAIR[letter] ? `(${letter}|${PAIR[letter]})` : letter))
  const places = [...letters.keys()].filter((place) => swaps[place])
  const patterns: string[] = []
  for (let i = 0; i < places.length; i += 2) {
    const firstSwapAt = places.slice(i, i + 2).map((place) => letters.slice(places[i], place).join('') + swaps[place] + either.slice(place + 1).join(''))
    patterns.push(`${word.slice(0, places[i])}(${firstSwapAt.join('|')})`)
  }
  return patterns
}

/**
 * Patterns for addresses that imitate this name. They describe the host with a
 * slash on both sides: "/www.roblox.com.am/".
 */
export function patternsFor({ words, domains, countries, common = [] }: Name): string[] {
  const patterns: string[] = []
  for (const domain of domains.filter((domain) => words.some((word) => domain.startsWith(`${word}.`)))) {
    const real = domain.replaceAll('.', '[.]')
    // Something behind the real address: roblox.com.am. But google.com.au is real, only google.com.login.xyz is not.
    patterns.push(countries ? `[/.-]${real}(-|[.]([a-z0-9-]{3,}|[a-z]{2}[.-]))` : `[/.-]${real}[.-]`)
    // Dashes instead of dots, or something glued in front: www-roblox-com.xyz, login-roblox.com
    patterns.push(`[/.-]${domain.replaceAll('.', '-')}[.-]`, `-${real}[/:]`)
  }
  for (const word of words) {
    patterns.push(...swapped(word))
    // Another ending: roblox.ly, roblox.ru.com. But roblox.fandom.com belongs to fandom.com.
    if (!common.includes(word)) patterns.push(`[/.](www)?${word}[.]${countries ? '[a-z0-9-]{3,}' : '([a-z]{2,3}[.])?[a-z0-9-]{2,}'}[/:]`)
  }
  return patterns
}

/** Counts how many letters have to be added, removed, changed or exchanged to turn one word into the other. */
function distance(a: string, b: string): number {
  let before: number[] = []
  let above = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1]
      row[j] = Math.min(above[j]! + 1, row[j - 1]! + 1, above[j - 1]! + (same ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, before[j - 2]! + 1)
    }
    before = above
    above = row
  }
  return above[b.length]!
}

const belongsTo = (host: string, site: string): boolean => host === site || host.endsWith(`.${site}`)

/** Whether the host is one of these sites or a part of one. */
export const isOneOf = (host: string, sites: string[]): boolean => sites.some((site) => belongsTo(host, site))

/** Finds the name that this address is a misspelling of. */
export function misspelledName(host: string, names: Name[]): Name | null {
  const parts = host.split('.').slice(0, -1).flatMap((label) => label.split('-'))
  const isMisspelled = (part: string, word: string): boolean => {
    const allowed = word.length >= 12 ? 2 : 1
    return part !== word && Math.abs(part.length - word.length) <= allowed && distance(part, word) <= allowed
  }
  return names.find(({ words, misspelled, others = [] }) => misspelled && parts.some((part) => !others.includes(part) && words.some((word) => isMisspelled(part, word)))) ?? null
}
