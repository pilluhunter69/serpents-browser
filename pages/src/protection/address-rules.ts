/** Makes the rules in rules/addresses.json. Only used by build.mjs. */
import { isOneOf, patternsFor } from './addresses'
import type { ProtectionConfig } from './config'
import { warningPage } from './warning'

/** The Serpents pages always have this address, see serpents_extension.h in the patches. */
const PAGES = 'chrome-extension://aecdahpdjihpmmciceembhccbjbmbihe/'

export function addressRules({ names, fine }: ProtectionConfig, knownSites: string[]): object[] {
  const rules = names.flatMap((name) => {
    const patterns = patternsFor(name)
    // Some well-known sites have such a name in their address without imitating anybody.
    const all = new RegExp(patterns.join('|') || '(?!)')
    const similar = knownSites.filter((site) => all.test(`/${site}/`) && !isOneOf(site, name.domains))
    return patterns.map((pattern) => ({
      priority: 1,
      action: { type: 'redirect', redirect: { regexSubstitution: PAGES + warningPage('address', name.name, '\\0') } },
      condition: {
        // The pattern has to match before the first slash after the host. "\0" above is the whole address.
        regexFilter: `^https?:/(/[^/?#]*)?${pattern}.*`,
        excludedRequestDomains: [...name.domains, ...fine, ...similar],
        resourceTypes: ['main_frame']
      }
    }))
  })
  return rules.map((rule, i) => ({ id: i + 1, ...rule }))
}
