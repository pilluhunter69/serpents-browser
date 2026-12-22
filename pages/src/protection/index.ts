/**
 * Protection against scam sites. How the parts fit together:
 *
 *   rules.ts      known scam sites and imitated addresses never open
 *   visits.ts     other unknown sites are looked at while they open
 *   downloads.ts  programs from unknown sites need a yes
 *   cleanup.ts    what scam sites saved gets deleted
 *
 * Everything is decided on this computer. The only thing that comes from the
 * internet is the list of known scam sites (list.ts).
 */
import { getSettings, updateSettings, type Settings } from '../lib/settings'
import { hostOf } from '../lib/sites'
import { cleanHistory, unblockSite } from './cleanup'
import { downloadAnswered, watchDownloads } from './downloads'
import { clearList, listInfo, readList, updateList } from './list'
import type { PageFacts } from './page'
import { REQUESTS, type Request } from './request'
import { updateRules } from './rules'
import { judgePage, leaveClosedSites, openAnyway, watchVisits } from './visits'

const ALARM = 'scam-list'
const TWO_WEEKS = 14 * 24 * 60 * 60 * 1000

async function refreshList(): Promise<void> {
  const list = await updateList()
  const { security } = await getSettings()
  await updateRules(security)
  // Most scam sites get on the list a few days after they appear.
  if (security.cleanUp) await cleanHistory(list, security.trusted, Date.now() - TWO_WEEKS)
}

async function refreshIfDue(): Promise<void> {
  if ((await getSettings()).security.scamSites && Date.now() >= (await listInfo()).nextAt) await refreshList()
}

async function answer(request: Request): Promise<unknown> {
  switch (request.type) {
    case 'open-anyway':
      return openAnyway(request.url)
    case 'trust': {
      const site = hostOf(request.url)
      const { security } = await getSettings()
      await updateSettings({ security: { trusted: [...new Set([...security.trusted, site])] } })
      await unblockSite(site)
      await updateRules((await getSettings()).security)
      return
    }
    case 'update-list':
      return refreshList()
    case 'clear-list':
      await clearList()
      return updateRules((await getSettings()).security)
    case 'clean-now':
      return cleanHistory(await readList(), (await getSettings()).security.trusted, 0)
    case 'download-answered':
      return downloadAnswered(request.id)
    case 'stay-awake':
      return
  }
}

/** Starts listening. Has to run every time the background script starts. */
export function startProtection(): void {
  watchVisits()
  watchDownloads()
  chrome.runtime.onMessage.addListener((message: Request | { type: 'page'; facts: PageFacts }, sender, reply) => {
    if (message.type === 'page') {
      void judgePage(message.facts, sender).catch(() => undefined)
      return false
    }
    // Everything else is only for pages of the browser itself, never for websites.
    if (!REQUESTS.includes(message.type) || !sender.url?.startsWith(chrome.runtime.getURL(''))) return false
    answer(message).then(
      (result) => reply({ ok: true, result }),
      () => reply({ ok: false })
    )
    return true
  })
  if (chrome.extension.inIncognitoContext) return
  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === ALARM) void refreshIfDue().catch(() => undefined)
  })
  void chrome.alarms.get(ALARM).then((alarm) => {
    if (!alarm) void chrome.alarms.create(ALARM, { periodInMinutes: 60 })
  })
  // After a crash or a restart, sites can be left over from last time.
  void leaveClosedSites()
}

/** Follows the settings. */
export async function applyProtection({ security }: Settings): Promise<void> {
  await updateRules(security)
  await refreshIfDue()
}
