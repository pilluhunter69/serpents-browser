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

/** A stored value that updates by itself. The area "session" is forgotten when the browser closes. */
export function useStored<T>(key: string, fallback: T, from: 'local' | 'session' = 'local'): T {
  const [value, setValue] = useState<T>(fallback)
  useEffect(() => {
    void chrome.storage[from].get(key).then((stored) => {
      if (stored[key] !== undefined) setValue(stored[key] as T)
    })
    const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area === from && changes[key]) setValue((changes[key].newValue as T | undefined) ?? fallback)
    }
    chrome.storage.onChanged.addListener(handler)
    return () => chrome.storage.onChanged.removeListener(handler)
  }, [key, from])
  return value
}
