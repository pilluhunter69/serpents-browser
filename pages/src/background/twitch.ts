/**
 * Twitch puts its ads into the stream itself, so blocking requests does not
 * help. A script on the page has to get the stream without them instead. The
 * clip button is a script on the page too (see ../clips).
 */
import { LOAD_EDITOR, SAVE_CLIP, type Clip } from '../clips/recording'
import type { Settings } from '../lib/settings'
import { save } from '../protection/downloads'

const PAGES = ['https://*.twitch.tv/*']

export async function applyToTwitch({ twitch }: Settings): Promise<void> {
  const scripts: chrome.scripting.RegisteredContentScript[] = []
  // Both change how the player starts, so they have to run before the page. The clip button comes first.
  const onPage = [...(twitch.clips ? ['clips.js'] : []), ...(twitch.blockAds ? ['twitch-ads.js'] : [])]
  if (onPage.length) scripts.push({ id: 'twitch', matches: PAGES, js: onPage, allFrames: true, runAt: 'document_start', world: 'MAIN' })
  if (twitch.clips) scripts.push({ id: 'twitch-clips', matches: PAGES, js: ['clips-bridge.js'], allFrames: true, runAt: 'document_start' })

  const before = await chrome.scripting.getRegisteredContentScripts()
  const known = (id: string): boolean => before.some((script) => script.id === id)
  const gone = before.map(({ id }) => id).filter((id) => !scripts.some((script) => script.id === id))
  if (gone.length) await chrome.scripting.unregisterContentScripts({ ids: gone })
  await chrome.scripting.updateContentScripts(scripts.filter(({ id }) => known(id)))
  await chrome.scripting.registerContentScripts(scripts.filter(({ id }) => !known(id)))
}

/** Answers the clip button and the editor. Other scripts of Twitch could send the same messages, so they must not be able to do harm. */
export function serveClips(): void {
  chrome.runtime.onMessage.addListener((message: { type?: string } & Partial<Clip>, { tab, frameId, origin }) => {
    if (tab?.id === undefined || !origin?.endsWith('.twitch.tv')) return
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
