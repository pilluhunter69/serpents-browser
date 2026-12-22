import { checkForUpdate } from '../lib/updates'

const ALARM = 'update-check'

/** Asks GitHub once a day whether there is a newer version. */
export async function scheduleUpdateChecks(enabled: boolean): Promise<void> {
  const alarm = await chrome.alarms.get(ALARM)
  if (enabled && !alarm) await chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: 24 * 60 })
  if (!enabled && alarm) {
    await chrome.alarms.clear(ALARM)
    await chrome.storage.local.remove('update')
  }
}

chrome.alarms.onAlarm.addListener(({ name }) => {
  // Being offline is fine: the next check is tomorrow.
  if (name === ALARM) void checkForUpdate().catch(() => undefined)
})
