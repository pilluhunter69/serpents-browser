/**
 * Asks before a program from an unknown site is downloaded. A website cannot
 * reach the cookies and passwords of other sites, but a program can.
 */
import { getSettings } from '../lib/settings'
import { hostOf } from '../lib/sites'
import { isOneOf } from './addresses'
import { loadConfig } from './config'
import { isKnown } from './known'
import { PRETEND } from './pretend'

const PROGRAMS = new Set(
  ('exe msi msix msixbundle appx appxbundle appinstaller application com scr pif cpl dll bat cmd ps1 psm1 vbs vbe js jse wsf wsh hta lnk reg inf jar gadget chm msc xll ' +
    'iso img vhd vhdx sh run apk appimage deb rpm dmg pkg command').split(' ')
)
const ARCHIVES = new Set('zip rar 7z cab tar gz tgz xz bz2 zst arj ace'.split(' '))
/** The browser goes on by itself after two minutes, see downloads_api.cc in the patches. */
const LONGEST_WAIT = 110_000

/** Shown on question.html; the address of that page has these values. */
export interface Question {
  id: string
  kind: 'program' | 'archive'
  /** 'uploads': a site where anybody can put files. */
  from: 'unknown' | 'uploads'
  site: string
}

const waiting = new Map<number, () => void>()
const names = new Map<string, string>()

/** The host of an address, also for files that a page made by itself. */
const sourceOf = (url: string): string => hostOf(url.replace(/^blob:/, ''))

async function questionAbout(item: chrome.downloads.DownloadItem): Promise<Question | null> {
  const { security } = await getSettings()
  if (!security.programs) return null
  const ending = item.filename.split('.').at(-1)!.toLowerCase()
  const kind = PROGRAMS.has(ending) ? 'program' : ARCHIVES.has(ending) ? 'archive' : null
  if (!kind) return null
  const id = String(item.id)
  const address = item.finalUrl || item.url
  if (address.startsWith(`blob:${location.origin}`)) return { id, kind, from: 'unknown', site: PRETEND.scam }

  const { uploads, links } = await loadConfig()
  const isReliable = async (host: string): Promise<boolean> => isOneOf(host, security.trusted) || (host !== '' && !isOneOf(host, uploads) && (await isKnown(host)))
  const page = sourceOf(item.referrer)
  const site = sourceOf(address) || page
  if (await isReliable(site)) return null
  // Big projects keep their files elsewhere: a link on their own page is as good as a file on it.
  if (!isOneOf(page, links) && (await isReliable(page))) return null
  const from = isOneOf(site, uploads) ? 'uploads' : 'unknown'
  // People send each other archives all the time, so only ask about those from unknown sites.
  return kind === 'archive' && from === 'uploads' ? null : { id, kind, from, site }
}

async function ask(item: chrome.downloads.DownloadItem): Promise<void> {
  const question = await questionAbout(item)
  if (!question) return
  await chrome.downloads.pause(item.id).catch(() => undefined)
  const [width, height] = [500, 360]
  const { left = 0, top = 0, width: outer = width, height: outerHeight = height } = await chrome.windows.getLastFocused()
  await chrome.windows.create({
    url: `question.html?${new URLSearchParams({ ...question })}`,
    type: 'popup',
    focused: true,
    incognito: chrome.extension.inIncognitoContext,
    width,
    height,
    left: Math.round(left + Math.max(0, outer - width) / 2),
    top: Math.round(top + Math.max(0, outerHeight - height) / 3)
  })
  await new Promise<void>((resolve) => {
    waiting.set(item.id, resolve)
    setTimeout(resolve, LONGEST_WAIT)
  })
  waiting.delete(item.id)
}

/** The question page has carried out the answer. */
export function downloadAnswered(id: number): void {
  waiting.get(id)?.()
}

/** Saves a file under a name. The listener below has to repeat the name, or the browser forgets it. */
export async function save(url: string, filename: string): Promise<void> {
  names.set(url, filename)
  await chrome.downloads.download({ url, filename })
}

export function watchDownloads(): void {
  // The download does not finish before "suggest" is called.
  chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
    const filename = names.get(item.url)
    names.delete(item.url)
    void ask(item)
      .catch(() => undefined)
      .then(() => suggest(filename ? { filename } : undefined))
    return true
  })
}
