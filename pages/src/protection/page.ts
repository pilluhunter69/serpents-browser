/** Decides whether a page of an unknown site pretends to be a well-known one. */
import { isOneOf, type Name } from './addresses'
import type { Reason } from './warning'

/** What ../check found on a page. */
export interface PageFacts {
  title: string
  asksForPassword: boolean
  asksForCookie: boolean
  /** Hosts of the addresses the page gives as its own. */
  claims: string[]
  /** Hosts its style sheets come from. */
  styles: string[]
}

/** Letters of other alphabets that look like ours. Fakes use them to write "Rоblox" without being noticed. */
const LOOKALIKES: Record<string, string> = { а: 'a', е: 'e', ѕ: 's', і: 'i', ј: 'j', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', ԁ: 'd', ӏ: 'l', α: 'a', ο: 'o', ν: 'v', ρ: 'p', ı: 'i', ɡ: 'g' }

/** Words that the title of a login page can have besides the name of the site. */
const COMMON_WORDS = new Set(
  (
    'a account accounts and app at community continue enter free here home homepage in into join log login logon my now of official on online or page password play portal profile ' +
    'register secure security server sign signin signup site store support the to up verification verify via web website welcome with your ' +
    'kirjaudu kirjautuminen rekisteroidy sisaan tai tervetuloa logga anmelden connexion connecter se entrar iniciar sesion voiti vhod'
  ).split(' ')
)

/** Lower case, without accents, lookalike letters and punctuation. */
function plain(text: string): string {
  return [...text.toLowerCase().normalize('NFKD')]
    .map((letter) => LOOKALIKES[letter] ?? letter)
    .join('')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Whether the title has the name in it, and whether there is anything else besides common words. */
function readTitle(title: string, { name, words }: Name): { named: boolean; nothingElse: boolean } {
  let rest = ` ${plain(title)} `
  let named = false
  for (const word of [name, ...words]) {
    if (!rest.includes(` ${plain(word)} `)) continue
    named = true
    rest = rest.replaceAll(` ${plain(word)} `, ' ')
  }
  return { named, nothingElse: named && rest.trim().split(' ').every((word) => !word || COMMON_WORDS.has(word)) }
}

export interface Verdict {
  why: Reason
  name?: Name
}

export function judge(host: string, facts: PageFacts, names: Name[]): Verdict | null {
  for (const name of names) {
    const { named, nothingElse } = readTitle(facts.title, name)
    const isReal = (other: string): boolean => isOneOf(other, name.domains)
    const unusual = name.words.filter((word) => !name.common?.includes(word))
    // Sites everywhere use style sheets of names like Google, but not those of Roblox or Steam.
    const looksTheSame = named && unusual.length > 0 && facts.styles.some(isReal)
    if (facts.asksForPassword && (nothingElse || looksTheSame || facts.claims.some(isReal) || unusual.some((word) => host.includes(word)))) return { why: 'login', name }
    if (looksTheSame) return { why: 'copy', name }
  }
  return facts.asksForCookie ? { why: 'cookie', name: names.find(({ name }) => plain(facts.title).includes(plain(name)) || name === 'Roblox') } : null
}
