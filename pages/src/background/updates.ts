/**
 * New versions. The helper program downloads the installer and starts it: right
 * away if somebody asks for it, and otherwise when the browser is closed.
 */
import { HELPER } from '../lib/helper'
import { getSettings } from '../lib/settings'
import { checkForUpdate, currentVersion, isNewer, UPDATE_NOW, type Update, type Updating } from '../lib/updates'

const ALARM = 'update-check'

let helper: chrome.runtime.Port | null = null
let updating: Updating | null = null

function setUpdating(next: Updating | null): void {
  updating = next
  void (next ? chrome.storage.session.set({ updating: next }) : chrome.storage.session.remove('updating'))
}

function install({ installer }: Update, now: boolean): void {
  if (helper) {
    // It is on its way already, but would wait until the browser is closed.
    if (now && updating && !updating.now) {
      setUpdating({ ...updating, now })
      helper.postMessage({ type: 'install' })
    }
    return
  }
  if (!installer) return setUpdating({ state: 'failed', now })
  const port = chrome.runtime.connectNative(HELPER)
  helper = port
  setUpdating({ state: 'downloading', now })
  port.onMessage.addListener((message: Pick<Updating, 'state' | 'done' | 'total'>) => setUpdating({ ...message, now: updating?.now ?? now }))
  port.onDisconnect.addListener(() => {
    // Reading lastError tells the browser that the problem was noticed.
    void chrome.runtime.lastError
    helper = null
    if (updating?.state !== 'installing') return setUpdating({ state: 'failed', now })
    // The installer closes the browser within seconds. If it does not, something stopped it.
    setTimeout(() => setUpdating({ state: 'failed', now }), 25_000)
  })
  port.postMessage({ type: 'update', ...installer, now })
}

/** Goes on with an update that was found, or tidies up after it. */
async function follow(): Promise<void> {
  const { update } = (await chrome.storage.local.get('update')) as { update?: Update | null }
  if (!update) return
  if (isNewer(update.version, await currentVersion())) {
    if ((await getSettings()).updates.check) install(update, false)
    return
  }
  await chrome.storage.local.remove('update')
  setUpdating(null)
  const port = chrome.runtime.connectNative(HELPER)
  port.onDisconnect.addListener(() => void chrome.runtime.lastError)
  port.postMessage({ type: 'forget-update' })
}

/** Asks GitHub once a day whether there is a newer version. */
export async function scheduleUpdateChecks(enabled: boolean): Promise<void> {
  const alarm = await chrome.alarms.get(ALARM)
  if (enabled && !alarm) await chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: 24 * 60 })
  if (!enabled && alarm) await chrome.alarms.clear(ALARM)
  await follow()
}

export function watchUpdates(): void {
  chrome.alarms.onAlarm.addListener(({ name }) => {
    // Being offline is fine: the next check is tomorrow.
    if (name === ALARM) void checkForUpdate().catch(() => undefined)
  })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.update?.newValue) void follow()
  })
  chrome.runtime.onMessage.addListener((message: { type?: string }, sender) => {
    if (message.type !== UPDATE_NOW || !sender.url?.startsWith(chrome.runtime.getURL(''))) return
    void chrome.storage.local.get('update').then(({ update }) => update && install(update as Update, true))
  })
}
