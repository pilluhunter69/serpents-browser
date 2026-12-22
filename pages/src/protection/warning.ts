/** Why the browser warns about a site. */
export type Reason =
  /** It is on the list of scam sites. */
  | 'list'
  /** Its address imitates a well-known one. */
  | 'address'
  /** It asks for a password and pretends to be somebody else. */
  | 'login'
  /** It looks like a well-known site, but is not. */
  | 'copy'
  /** It asks for the cookie that keeps somebody signed in. */
  | 'cookie'

/** Address of the warning page. The site it is about comes last, so that a rule can fill it in. */
export function warningPage(why: Reason, name: string | undefined, url: string): string {
  return `warning.html?${new URLSearchParams(name ? { why, name } : { why })}#${url}`
}
