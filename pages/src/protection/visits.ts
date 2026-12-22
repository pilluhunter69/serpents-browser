/**
 * Watches which sites are opened. Known scam sites and imitated addresses never
 * get this far (see rules.ts). This takes care of the rest: misspelled
 * addresses, fake login pages, and sites that were opened despite a warning.
 */
import { getSettings } from '../lib/settings'
import { hostOf } from '../lib/sites'
import { isOneOf, misspelledName } from './addresses'
import { forgetSite } from './cleanup'
import { loadConfig } from './config'
import { isKnown } from './known'
import { judge, type PageFacts, type Verdict } from './page'
import { PRETEND } from './pretend'
import { allow } from './rules'
import { warningPage } from './warning'

const isPrivate = chrome.extension.inIncognitoContext
// Private windows must not leave anything on the disk.
const memory = isPrivate ? chrome.storage.session : chrome.storage.local
/** Each kind of window has a rule of its own. */
const RULE = isPrivate ? 2 : 1

/** Right after "Open anyway", no tab shows the site yet. */
const TIME_TO_OPEN = 5000

/** Sites the user opened despite a warning, with the time. They stay until no tab shows them any more. */
type Opened = Record<string, number>

async function openedSites(): Promise<Opened> {
  return ((await memory.get('opened')).opened as Opened | undefined) ?? {}
}

async function setOpened(opened: Opened): Promise<void> {
  await memory.set({ opened })
  const sites = Object.keys(opened)
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE], addRules: sites.length ? [allow(RULE, sites)] : [] })
}

let queue: Promise<unknown> = Promise.resolve()
const inTurn = (work: () => Promise<void>): Promise<void> => {
  const next = queue.then(work)
  queue = next.catch(() => undefined)
  return next
}

export const openAnyway = (url: string): Promise<void> => inTurn(async () => setOpened({ ...(await openedSites()), [hostOf(url)]: Date.now() }))

/** Cleans up after sites that were opened despite a warning and are closed now. */
export const leaveClosedSites = (): Promise<void> =>
  inTurn(async () => {
    const opened = Object.entries(await openedSites())
    if (!opened.length) return
    const shown = (await chrome.tabs.query({})).flatMap(({ url = '', pendingUrl = '' }) => [hostOf(url), hostOf(pendingUrl)])
    const isOpen = ([site, since]: [string, number]): boolean => Date.now() - since < TIME_TO_OPEN || shown.some((host) => isOneOf(host, [site]))
    const closed = opened.filter((entry) => !isOpen(entry))
    if (opened.some(([, since]) => Date.now() - since < TIME_TO_OPEN)) setTimeout(() => void leaveClosedSites(), TIME_TO_OPEN)
    if (!closed.length) return
    await setOpened(Object.fromEntries(opened.filter(isOpen)))
    // A private window forgets everything by itself.
    if (!isPrivate && (await getSettings()).security.cleanUp) for (const [site] of closed) await forgetSite(site)
  })

/** Whether the site is neither well known nor allowed by the user, and should be checked. */
async function isUnknown(url: string): Promise<boolean> {
  const host = hostOf(url)
  const { security } = await getSettings()
  if (!host || !security.unknownSites) return false
  const { names, fine } = await loadConfig()
  const passed = [...fine, ...security.trusted, ...Object.keys(await openedSites()), ...names.flatMap(({ domains }) => domains)]
  return !isOneOf(host, passed) && !(await isKnown(host))
}

async function warn(tabId: number, { why, name }: Verdict, url: string, isOpen: boolean): Promise<void> {
  const page = chrome.runtime.getURL(warningPage(why, name?.name, url))
  if (isOpen) {
    // Take the place of the page in the history, so that "Go back" does not lead there again.
    const target = { tabId }
    const replaced = await chrome.scripting.executeScript({ target, injectImmediately: true, func: (address: string) => location.replace(address), args: [page] }).catch(() => null)
    if (replaced) return
  }
  await chrome.tabs.update(tabId, { url: page })
}

async function checkAddress(tabId: number, url: string, isOpen: boolean): Promise<void> {
  if (!(await isUnknown(url))) return
  const name = misspelledName(hostOf(url), (await loadConfig()).names)
  if (name) await warn(tabId, { why: 'address', name }, url, isOpen)
}

async function lookAtPage({ tabId, frameId, url }: { tabId: number; frameId: number; url: string }): Promise<void> {
  if (!(await isUnknown(url))) return
  if (frameId !== 0 && !(await isUnknown((await chrome.tabs.get(tabId)).url ?? ''))) return
  await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, files: ['check.js'], injectImmediately: true })
}

/** Handles what check.js tells about a page. */
export async function judgePage(facts: PageFacts, { tab, url = '' }: chrome.runtime.MessageSender): Promise<void> {
  if (tab?.id === undefined) return
  const isTest = url === chrome.runtime.getURL(PRETEND.loginPage)
  if (isTest ? !(await getSettings()).security.unknownSites : !(await isUnknown(url))) return
  const verdict = judge(isTest ? PRETEND.login : hostOf(url), facts, (await loadConfig()).names)
  if (verdict) await warn(tab.id, verdict, isTest ? `https://${PRETEND.login}/login` : (tab.url ?? url), true)
}

export function watchVisits(): void {
  const websites = { url: [{ schemes: ['http', 'https'] }] }
  // A page can be gone before the check is done. That is fine.
  const ignore = (): undefined => undefined
  chrome.webNavigation.onBeforeNavigate.addListener(({ tabId, frameId, url }) => void (frameId === 0 && checkAddress(tabId, url, false).catch(ignore)), websites)
  chrome.webNavigation.onCommitted.addListener(({ tabId, frameId, url }) => void (frameId === 0 && checkAddress(tabId, url, true).catch(ignore)), websites)
  chrome.webNavigation.onDOMContentLoaded.addListener((page) => void lookAtPage(page).catch(ignore), websites)
  chrome.webNavigation.onCommitted.addListener(({ frameId }) => void (frameId === 0 && leaveClosedSites()))
  chrome.tabs.onRemoved.addListener(() => void leaveClosedSites())
}
