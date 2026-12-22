import { useEffect, useState } from 'preact/hooks'

/** The tabs of this window. Updates are combined, because one page load reports many small changes. */
export function useTabs(): chrome.tabs.Tab[] {
  const [tabs, setTabs] = useState<chrome.tabs.Tab[]>([])

  useEffect(() => {
    let timer = 0
    const load = (): void => {
      timer = 0
      void chrome.tabs.query({ currentWindow: true }).then(setTabs)
    }
    const refresh = (): void => {
      timer ||= window.setTimeout(load, 40)
    }
    const onUpdated = (_id: number, change: { url?: string; title?: string; favIconUrl?: string }): void => {
      if (change.url || change.title || change.favIconUrl) refresh()
    }
    load()
    chrome.tabs.onUpdated.addListener(onUpdated)
    const events = [chrome.tabs.onActivated, chrome.tabs.onCreated, chrome.tabs.onRemoved, chrome.tabs.onAttached, chrome.tabs.onDetached]
    for (const event of events) event.addListener(refresh)
    return () => {
      clearTimeout(timer)
      chrome.tabs.onUpdated.removeListener(onUpdated)
      for (const event of events) event.removeListener(refresh)
    }
  }, [])

  return tabs
}
