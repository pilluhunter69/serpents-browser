/**
 * Blocking itself is done by the browser with the list in rules/trackers.json;
 * no script runs for it. This only switches the list and counts its matches.
 */
const RULES = 'trackers'
const ALARM = 'count-blocked'

export async function setTrackerBlocking(enabled: boolean): Promise<void> {
  const active = (await chrome.declarativeNetRequest.getEnabledRulesets()).includes(RULES)
  if (active === enabled) return
  await chrome.declarativeNetRequest.updateEnabledRulesets(enabled ? { enableRulesetIds: [RULES] } : { disableRulesetIds: [RULES] })
}

/** The browser remembers matches for five minutes and may be asked twice a minute, so once a minute is enough. */
export function countBlocked(): void {
  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === ALARM) void addNewMatches()
  })
  void chrome.alarms.get(ALARM).then((alarm) => {
    if (!alarm) void chrome.alarms.create(ALARM, { periodInMinutes: 1 })
  })
}

async function addNewMatches(): Promise<void> {
  const { countedUntil = Date.now() - 60_000 } = (await chrome.storage.session.get('countedUntil')) as { countedUntil?: number }
  const { rulesMatchedInfo } = await chrome.declarativeNetRequest.getMatchedRules({ minTimeStamp: countedUntil })
  const matches = rulesMatchedInfo.filter(({ timeStamp }) => timeStamp > countedUntil)
  if (!matches.length) return
  const { blocked = 0 } = (await chrome.storage.local.get('blocked')) as { blocked?: number }
  await chrome.storage.session.set({ countedUntil: Math.max(...matches.map(({ timeStamp }) => timeStamp)) })
  await chrome.storage.local.set({ blocked: blocked + matches.length })
}
