/**
 * Settings that belong to Chromium itself. Built-in extensions may read and
 * change them through chrome.settingsPrivate, which is also what
 * chrome://settings uses, so both pages always show the same values.
 */
import { useEffect, useState } from 'preact/hooks'

interface PrefObject {
  key: string
  value: unknown
  /** 'ENFORCED' when a policy on this computer decides the value. */
  enforcement?: string
}

interface SettingsPrivate {
  getPref(name: string, callback: (pref: PrefObject | undefined) => void): void
  setPref(name: string, value: unknown, pageId: string, callback: (success: boolean) => void): void
  onPrefsChanged: { addListener(listener: (prefs: PrefObject[]) => void): void; removeListener(listener: (prefs: PrefObject[]) => void): void }
}

const api = (chrome as unknown as { settingsPrivate?: SettingsPrivate }).settingsPrivate

export const PREFS = {
  startup: 'session.restore_on_startup',
  startupUrls: 'session.startup_urls',
  verticalTabs: 'vertical_tabs.enabled',
  bookmarkBar: 'bookmark_bar.show_on_all_tabs',
  searchSuggestions: 'search.suggest_enabled',
  searchEngine: 'default_search_provider_data.template_url_data',
  askWhereToSave: 'download.prompt_for_download',
  downloadFolder: 'download.default_directory',
  cookies: 'profile.cookie_controls_mode',
  httpsOnly: 'https_only_mode_enabled',
  memorySaver: 'performance_tuning.high_efficiency_mode.state',
  gpu: 'hardware_acceleration_mode.enabled',
  shade: 'serpents.shade',
  accent: 'serpents.accent',
  compact: 'serpents.compact'
} as const

export type PrefName = (typeof PREFS)[keyof typeof PREFS]

function readPref(name: PrefName): Promise<PrefObject | null> {
  return new Promise((resolve) => {
    if (!api) return resolve(null)
    api.getPref(name, (pref) => resolve(chrome.runtime.lastError || !pref ? null : pref))
  })
}

export async function getPref<T>(name: PrefName): Promise<T | null> {
  return ((await readPref(name))?.value as T | undefined) ?? null
}

export function setPref(name: PrefName, value: unknown): Promise<boolean> {
  return new Promise((resolve) => {
    if (!api) return resolve(false)
    api.setPref(name, value, '', (success) => resolve(!chrome.runtime.lastError && success))
  })
}

export interface Pref<T> {
  value: T
  set: (value: T) => void
  locked: boolean
}

/** A Chromium setting that updates by itself. null while loading, or when this build does not have it. */
export function usePref<T>(name: PrefName): Pref<T> | null {
  const [pref, setState] = useState<PrefObject | null>(null)
  useEffect(() => {
    void readPref(name).then(setState)
    const listener = (changed: PrefObject[]): void => {
      const update = changed.find(({ key }) => key === name)
      if (update) setState(update)
    }
    api?.onPrefsChanged.addListener(listener)
    return () => api?.onPrefsChanged.removeListener(listener)
  }, [name])
  if (!pref) return null
  return { value: pref.value as T, locked: pref.enforcement === 'ENFORCED', set: (value) => void setPref(name, value) }
}

/** Name of the default search engine. The setting is empty until the user picks another one. */
export async function searchEngineName(): Promise<string> {
  const data = await getPref<{ short_name?: string }>(PREFS.searchEngine)
  return data?.short_name || 'Google'
}
