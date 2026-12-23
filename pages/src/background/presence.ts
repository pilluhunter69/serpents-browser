/**
 * Discord Rich Presence. A web page cannot talk to the Discord app, so a small
 * helper program that ships with the browser does it; this script tells the
 * helper what to show. The helper only runs while the feature is on.
 */
import { describe, isClientId, loadDiscordFiles, type DiscordStatus } from '../lib/discord'
import { getSettings, type Settings } from '../lib/settings'

/** The name of the helper program for the browser. */
export const HELPER = 'com.serpents.helper'
const DELAY = 1200

let port: chrome.runtime.Port | null = null
let connectedAs = ''
let sent = ''
let timer: ReturnType<typeof setTimeout> | undefined
let status: DiscordStatus = { state: 'off' }

function setStatus(next: DiscordStatus): void {
  status = next
  void chrome.storage.session.set({ discord: status })
}

function disconnect(): void {
  port?.disconnect()
  port = null
  connectedAs = ''
  sent = ''
}

function connect(clientId: string): void {
  if (port && connectedAs === clientId) return
  disconnect()
  const helper = chrome.runtime.connectNative(HELPER)
  port = helper
  connectedAs = clientId
  setStatus({ state: 'searching' })
  helper.onMessage.addListener((message: Pick<DiscordStatus, 'state' | 'user' | 'reason'>) => {
    if (port !== helper) return
    // A refusal does not mention the user, who is still connected.
    setStatus({ activity: status.activity, user: status.user, ...message })
  })
  helper.onDisconnect.addListener(() => {
    // Reading lastError tells the browser that the problem was noticed.
    void chrome.runtime.lastError
    if (port !== helper) return
    disconnect()
    setStatus({ state: 'no-helper' })
  })
  helper.postMessage({ type: 'connect', clientId })
}

/** Follows the settings: starts, stops or updates what Discord shows. */
export async function updatePresence(settings: Settings): Promise<void> {
  const [config] = await loadDiscordFiles()
  const clientId = (settings.discord.clientId || config.clientId).trim()
  // Nothing is shown before the user has seen the switch in the welcome window.
  const { welcomed } = await chrome.storage.local.get('welcomed')
  const wanted = settings.discord.enabled && welcomed === true
  if (!wanted || !isClientId(clientId)) {
    disconnect()
    setStatus({ state: wanted ? 'no-id' : 'off' })
    return
  }
  connect(clientId)
  await send()
}

/** The tab the user is looking at. Private windows are treated like any other page of the browser. */
async function currentTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  return tab && !tab.incognito ? tab : null
}

/** When this browser session started, for the "elapsed" timer. */
async function sessionStart(): Promise<number> {
  const { startedAt } = (await chrome.storage.session.get('startedAt')) as { startedAt?: number }
  if (startedAt) return startedAt
  const now = Date.now()
  await chrome.storage.session.set({ startedAt: now })
  return now
}

async function send(): Promise<void> {
  if (!port) return
  const { discord } = await getSettings()
  const [config, texts] = await loadDiscordFiles()
  const activity = describe(await currentTab(), discord, texts, config.button)
  const invite = discord.joinButton && config.button.url ? config.button : null
  const message = {
    type: 'activity',
    activity: {
      ...activity,
      timestamps: { start: await sessionStart() },
      assets: {
        large_image: config.largeImage,
        large_text: invite?.label ?? config.largeText,
        // The picture opens the invite too.
        ...(invite ? { large_url: invite.url } : {}),
        small_image: config.smallImage,
        small_text: config.smallText
      },
      ...(invite ? { buttons: [invite] } : {})
    }
  }
  const text = JSON.stringify(message)
  if (text === sent || !port) return
  sent = text
  port.postMessage(message)
  // The helper tells when Discord refuses this one as well.
  setStatus({ state: status.state === 'refused' ? 'connected' : status.state, user: status.user, activity })
}

/** Waits until the user has settled on a tab: Discord accepts only a few changes at a time. */
function sendSoon(): void {
  if (!port) return
  clearTimeout(timer)
  timer = setTimeout(() => void send(), DELAY)
}

export function watchTabs(): void {
  chrome.tabs.onActivated.addListener(sendSoon)
  chrome.windows.onFocusChanged.addListener(sendSoon)
  chrome.tabs.onUpdated.addListener((_id, change, tab) => {
    if (tab.active && (change.url || change.title)) sendSoon()
  })
}
