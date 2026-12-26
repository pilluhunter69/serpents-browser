/**
 * Everything the user can change on the Serpents pages. Stored in
 * chrome.storage.local, so all pages and the background worker see a change
 * right away. Chromium's own settings stay in chrome://settings.
 */
export type ThemeId = 'dark' | 'midnight' | 'graphite'

export interface Site {
  title: string
  url: string
}

export interface Settings {
  appearance: { theme: ThemeId; accent: string; radius: number; compact: boolean; animations: boolean }
  newTab: {
    /** '' for none, 'file:<name>' for a bundled picture, 'own:<id>' for one the user added. null: first bundled one. */
    background: string | null
    /** 0–80: how much the picture is darkened. */
    dim: number
    clock: boolean
    trackerCount: boolean
    favorites: boolean
    recent: boolean
    sites: Site[]
  }
  sidebar: { enabled: boolean; sites: Site[] }
  privacy: { blockTrackers: boolean }
  /** See ../protection. */
  security: {
    /** Warn about known scam sites. */
    scamSites: boolean
    /** Check sites that are not well known. */
    unknownSites: boolean
    /** Ask before downloading programs from unknown sites. */
    programs: boolean
    /** Forget scam sites after they were opened. */
    cleanUp: boolean
    /** Hosts that open without a warning. */
    trusted: string[]
  }
  discord: {
    enabled: boolean
    /** Empty: the one in config/discord.json. */
    clientId: string
    customStatus: string
    fullTitle: boolean
    /** Also name sites that are not in config/discord-sites.json. */
    nameEverySite: boolean
    joinButton: boolean
    /** The invite as the second line. Discord hides buttons from their owner, but not this. */
    joinLine: boolean
  }
  /** See ../background/sites.ts. */
  twitch: {
    blockAds: boolean
    clips: boolean
    /** Show chat and stream of channels that banned the user. */
    showBanned: boolean
  }
  youtube: { downloads: boolean }
  /** Show SoundCloud with the layout of a music player. */
  soundcloud: { look: boolean }
  updates: { check: boolean }
}

/**
 * The shades of black. The browser window uses the same ones: `shade` is what
 * gets added to every dark surface (see ui/color/serpents_look.h in the patches).
 */
export const THEMES: Record<ThemeId, { name: string; shade: number; bg: string; bg2: string; panel: string; hover: string; border: string; muted: string }> = {
  dark: { name: 'Serpent dark', shade: 0, bg: '#0B0B0B', bg2: '#151515', panel: '#1B1B1B', hover: '#222222', border: '#2A2A2A', muted: '#8F8F8F' },
  midnight: { name: 'Midnight', shade: -11, bg: '#000000', bg2: '#0A0A0A', panel: '#101010', hover: '#171717', border: '#1F1F1F', muted: '#8A8A8A' },
  graphite: { name: 'Graphite', shade: 8, bg: '#131313', bg2: '#1D1D1D', panel: '#232323', hover: '#2A2A2A', border: '#323232', muted: '#999999' }
}

export const ACCENTS = [
  { name: 'Soft gray', value: '#A8A8A8' },
  { name: 'Silver', value: '#D2D2D2' },
  { name: 'Bone', value: '#CFC6B8' },
  { name: 'Moss', value: '#8E9B8A' },
  { name: 'Clay', value: '#A88E86' },
  { name: 'Slate', value: '#8C93A3' }
]

const youtube = { title: 'YouTube', url: 'https://www.youtube.com/' }
const discord = { title: 'Discord', url: 'https://discord.com/app' }
const twitch = { title: 'Twitch', url: 'https://www.twitch.tv/' }
const spotify = { title: 'Spotify', url: 'https://open.spotify.com/' }

export const DEFAULTS: Settings = {
  appearance: { theme: 'dark', accent: '#A8A8A8', radius: 10, compact: false, animations: true },
  newTab: {
    background: null,
    dim: 15,
    clock: true,
    trackerCount: true,
    favorites: true,
    recent: true,
    sites: [
      youtube,
      discord,
      { title: 'GitHub', url: 'https://github.com/' },
      twitch,
      { title: 'Reddit', url: 'https://www.reddit.com/' },
      spotify,
      { title: 'ChatGPT', url: 'https://chatgpt.com/' }
    ]
  },
  sidebar: { enabled: true, sites: [discord, youtube, spotify, twitch] },
  privacy: { blockTrackers: true },
  security: { scamSites: true, unknownSites: true, programs: true, cleanUp: true, trusted: [] },
  discord: { enabled: true, clientId: '', customStatus: '', fullTitle: false, nameEverySite: false, joinButton: true, joinLine: true },
  twitch: { blockAds: true, clips: true, showBanned: true },
  youtube: { downloads: true },
  soundcloud: { look: true },
  updates: { check: true }
}

export type Patch = { [K in keyof Settings]?: Partial<Settings[K]> }

/** Fills in settings that are missing, for example after an update added new ones. */
function complete(stored: unknown): Settings {
  const saved = (stored ?? {}) as Partial<Record<keyof Settings, object>>
  const result = structuredClone(DEFAULTS) as unknown as Record<string, object>
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) result[key] = { ...result[key], ...saved[key] }
  return result as unknown as Settings
}

export async function getSettings(): Promise<Settings> {
  return complete((await chrome.storage.local.get('settings')).settings)
}

let writing: Promise<unknown> = Promise.resolve()

/** Changes some settings. Calls run one after another, so quick changes never overwrite each other. */
export function updateSettings(patch: Patch): Promise<void> {
  const next = writing.then(async () => {
    const current = (await getSettings()) as unknown as Record<string, object>
    for (const [group, values] of Object.entries(patch)) current[group] = { ...current[group], ...values }
    await chrome.storage.local.set({ settings: current })
  })
  writing = next.catch(() => undefined)
  return next
}

export function onSettings(listener: (settings: Settings) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
    if (area === 'local' && changes.settings) listener(complete(changes.settings.newValue))
  }
  chrome.storage.onChanged.addListener(handler)
  return () => chrome.storage.onChanged.removeListener(handler)
}
