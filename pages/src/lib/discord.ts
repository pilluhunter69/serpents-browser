/**
 * Decides what Discord shows about the current tab. The texts come from
 * config/discord.json and config/discord-sites.json next to the pages, so they
 * can be changed without building anything.
 */
import type { Settings } from './settings'
import { hostOf } from './sites'

export interface DiscordConfig {
  clientId: string
  largeImage: string
  largeText: string
  smallImage: string
  smallText: string
  button: { label: string; url: string }
}

export interface SiteTexts {
  sites: Record<string, { name: string; activity: string }>
  /** Shown for pages of the browser itself. */
  browser: Activity
  /** Shown for websites that are not in the list, unless the user wants them named. */
  unnamed: Activity
}

/** The two lines Discord shows. The second one is optional, and can be a link. */
export interface Activity {
  details: string
  state?: string
  state_url?: string
}

/** What the helper program reports; kept in chrome.storage.session under 'discord'. */
export interface DiscordStatus {
  state: 'off' | 'no-id' | 'no-helper' | 'searching' | 'connected' | 'wrong-id' | 'refused'
  user?: string
  /** What Discord says about an activity it refused. */
  reason?: string
  activity?: Activity
}

const json = async <T>(file: string): Promise<T> => (await (await fetch(`/config/${file}`)).json()) as T
let loaded: Promise<[DiscordConfig, SiteTexts]> | null = null

export function loadDiscordFiles(): Promise<[DiscordConfig, SiteTexts]> {
  loaded ??= Promise.all([json<DiscordConfig>('discord.json'), json<SiteTexts>('discord-sites.json')])
  return loaded
}

/** Discord application IDs are 17 to 20 digits. */
export const isClientId = (text: string): boolean => /^\d{17,20}$/.test(text.trim())

/** Discord wants 2 to 128 characters per line. */
function clip(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim().padEnd(2, ' ')
  return clean.length > 128 ? `${clean.slice(0, 127)}…` : clean
}

/** Finds the texts for a host. "music.youtube.com" wins over "youtube.com". */
function textsFor(host: string, sites: SiteTexts['sites']): SiteTexts['sites'][string] | undefined {
  const parts = host.split('.')
  for (let i = 0; i < parts.length - 1; i++) {
    const match = sites[parts.slice(i).join('.')]
    if (match) return match
  }
  return undefined
}

export function describe(tab: { url?: string; title?: string } | null, settings: Settings['discord'], texts: SiteTexts, invite: DiscordConfig['button']): Activity {
  const url = tab?.url ?? ''
  let activity = texts.browser
  let title = ''
  if (/^https?:/.test(url)) {
    const host = hostOf(url)
    const site = textsFor(host, texts.sites)
    activity = site || settings.nameEverySite ? { details: `Browsing ${site?.name ?? host}`, state: site?.activity } : texts.unnamed
    if (settings.fullTitle && activity !== texts.unnamed) title = tab?.title ?? ''
  }
  // What the user chose to show is more important than what the lists say.
  const chosen = settings.customStatus.trim() || title
  if (settings.joinLine && invite.url) return { details: clip(chosen || activity.details), state: clip(invite.label), state_url: invite.url }
  const state = chosen || activity.state
  return { details: clip(activity.details), ...(state ? { state: clip(state) } : {}) }
}
