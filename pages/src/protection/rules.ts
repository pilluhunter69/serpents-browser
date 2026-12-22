/**
 * Rules that the browser follows by itself, before it asks a site for anything
 * and without waking a script. The ones about imitated addresses never change,
 * so build.mjs makes them (rules/addresses.json); this file has the others.
 */
import type { Settings } from '../lib/settings'
import { listInfo, readList } from './list'
import { PRETEND } from './pretend'
import { warningPage } from './warning'

const ADDRESSES = 'addresses'
const LIST = 1
const TRUSTED = 2
/** Which rule wins when several fit. Those in addresses.json have 2, because they can say who is being imitated. */
const PRIORITY = { list: 1, allowed: 3 }

const pages = ['main_frame', 'sub_frame'] as chrome.declarativeNetRequest.ResourceType[]

function warnAbout(requestDomains: string[]): chrome.declarativeNetRequest.Rule {
  return {
    id: LIST,
    priority: PRIORITY.list,
    // "\0" is the whole address.
    action: { type: 'redirect' as chrome.declarativeNetRequest.RuleActionType, redirect: { regexSubstitution: chrome.runtime.getURL(warningPage('list', undefined, '\\0')) } },
    condition: { regexFilter: '^https?://.*', requestDomains, resourceTypes: pages }
  }
}

export function allow(id: number, requestDomains: string[]): chrome.declarativeNetRequest.Rule {
  return { id, priority: PRIORITY.allowed, action: { type: 'allow' as chrome.declarativeNetRequest.RuleActionType }, condition: { requestDomains, resourceTypes: pages } }
}

async function update({ scamSites, unknownSites, trusted }: Settings['security']): Promise<void> {
  const api = chrome.declarativeNetRequest
  if ((await api.getEnabledRulesets()).includes(ADDRESSES) !== unknownSites) {
    await api.updateEnabledRulesets(unknownSites ? { enableRulesetIds: [ADDRESSES] } : { disableRulesetIds: [ADDRESSES] })
  }
  // The browser keeps these rules. Writing them again takes a moment, so only do it after a change.
  const wanted = JSON.stringify({ list: scamSites && (await listInfo()).updatedAt, trusted })
  if ((await chrome.storage.local.get('rulesFor')).rulesFor === wanted) return
  await api.updateDynamicRules({
    removeRuleIds: [LIST, TRUSTED],
    addRules: [...(scamSites ? [warnAbout([PRETEND.scam, ...(await readList())])] : []), ...(trusted.length ? [allow(TRUSTED, trusted)] : [])]
  })
  await chrome.storage.local.set({ rulesFor: wanted })
}

let running: Promise<void> = Promise.resolve()

/** Brings the rules in line with the settings and the downloaded list. Calls run one after another. */
export function updateRules(security: Settings['security']): Promise<void> {
  const next = running.then(() => update(security))
  running = next.catch(() => undefined)
  return next
}
