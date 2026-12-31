/**
 * Scripts that run on Twitch and YouTube, depending on the settings.
 *
 * Twitch puts its ads into the stream itself, so blocking requests does not
 * help. A script on the page has to get the stream without them instead. The
 * buttons for clips (../clips) and downloads (../downloads) are scripts too, and
 * so are what shows channels that banned somebody (../guest) and what keeps
 * streams live (../live).
 */
import { LOAD_EDITOR, SAVE_CLIP, type Clip } from '../clips/recording'
import { DOWNLOAD_PAGE } from '../downloads/message'
import { openDownload } from '../downloads/window'
import type { Settings } from '../lib/settings'
import { save } from '../protection/downloads'

type Script = chrome.scripting.RegisteredContentScript

const TWITCH = ['https://*.twitch.tv/*']

function scriptsFor({ twitch, youtube }: Settings): Script[] {
  const scripts: Script[] = []
  // They change how the player starts, so they have to run before the page. The ad blocker comes last.
  const onTwitch = [...(twitch.stayLive ? ['live.js'] : []), ...(twitch.clips ? ['clips.js'] : []), ...(twitch.blockAds ? ['twitch-ads.js'] : [])]
  if (onTwitch.length) scripts.push({ id: 'twitch', matches: TWITCH, js: onTwitch, allFrames: true, runAt: 'document_start', world: 'MAIN' })
  if (twitch.clips) scripts.push({ id: 'twitch-clips', matches: TWITCH, js: ['clips-bridge.js'], allFrames: true, runAt: 'document_start' })
  if (twitch.showBanned) scripts.push({ id: 'twitch-guest', matches: TWITCH, js: ['guest.js'], allFrames: true, runAt: 'document_start' })
  if (youtube.downloads) scripts.push({ id: 'youtube', matches: ['https://www.youtube.com/*'], js: ['download-button.js'], runAt: 'document_idle' })
  return scripts
}

let last = Promise.resolve()

/** The settings can change again while this is still busy with the ones before. */
export function applyToSites(settings: Settings): Promise<void> {
  last = last.catch(() => undefined).then(() => register(settings))
  return last
}

async function register(settings: Settings): Promise<void> {
  const scripts = scriptsFor(settings)
  const before = await chrome.scripting.getRegisteredContentScripts()
  const known = (id: string): boolean => before.some((script) => script.id === id)
  const gone = before.map(({ id }) => id).filter((id) => !scripts.some((script) => script.id === id))
  if (gone.length) await chrome.scripting.unregisterContentScripts({ ids: gone })
  await chrome.scripting.updateContentScripts(scripts.filter(({ id }) => known(id)))
  const added = scripts.filter(({ id }) => !known(id))
  await chrome.scripting.registerContentScripts(added)
  for (const script of added) await addToOpenTabs(script)
}

/** After an update the browser opens its old tabs before the scripts are there. */
async function addToOpenTabs({ matches, js = [], world, id }: Script): Promise<void> {
  for (const tab of await chrome.tabs.query({ url: matches })) {
    if (tab.id === undefined || tab.discarded) continue
    // Those for Twitch have to run before the page. The bridge comes with the new page too.
    if (world === 'MAIN') await chrome.tabs.reload(tab.id)
    else if (id !== 'twitch-clips') await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: js }).catch(() => undefined)
  }
}

/** Answers the scripts. Others on the same page could send these messages too, so they must not be able to do harm. */
export function serveSites(): void {
  chrome.runtime.onMessage.addListener((message: { type?: string } & Partial<Clip>, { tab, frameId, origin }) => {
    if (tab?.id === undefined) return
    if (origin === 'https://www.youtube.com' && message.type === DOWNLOAD_PAGE && tab.url) void openDownload(tab.url, tab.title)
    if (!origin?.endsWith('.twitch.tv')) return
    if (message.type === LOAD_EDITOR) {
      // It is a big script, so it only loads when somebody presses the button.
      void chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [frameId ?? 0] }, world: 'MAIN', files: ['clip-editor.js'] })
    }
    if (message.type === SAVE_CLIP && message.address?.startsWith(`blob:${origin}/`)) {
      // A download by the page itself would need a permission from the second one on.
      void save(message.address, `${message.name?.replace(/[^\w .-]/g, '').trim() || 'Clip'}.mp4`)
    }
  })
}
