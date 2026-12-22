import { useEffect, useState } from 'preact/hooks'
import { getSettings, onSettings, type Settings } from './settings'
import { applyTheme } from './theme'

/** The current settings; null until they are loaded. Also keeps the page's colours up to date. */
export function useSettings(): Settings | null {
  const [settings, setSettings] = useState<Settings | null>(null)
  useEffect(() => {
    const show = (value: Settings): void => {
      applyTheme(value)
      setSettings(value)
    }
    void getSettings().then(show)
    return onSettings(show)
  }, [])
  return settings
}

/** A value from chrome.storage.local that updates by itself. */
export function useStored<T>(key: string, fallback: T): T {
  const [value, setValue] = useState<T>(fallback)
  useEffect(() => {
    void chrome.storage.local.get(key).then((stored) => {
      if (stored[key] !== undefined) setValue(stored[key] as T)
    })
    const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area === 'local' && changes[key]) setValue((changes[key].newValue as T | undefined) ?? fallback)
    }
    chrome.storage.onChanged.addListener(handler)
    return () => chrome.storage.onChanged.removeListener(handler)
  }, [key])
  return value
}
