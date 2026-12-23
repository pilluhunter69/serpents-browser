/** Adding extensions from the Chrome Web Store. */
import { useEffect, useState } from 'preact/hooks'

/** uBlock Origin Lite by Raymond Hill, the person behind uBlock Origin. */
export const AD_BLOCKER = 'ddkjiahejlhfcafbddmgiahcphecmpfh'

/** Where the store has the file of an extension. The browser asks before it adds what is there. */
export function fileOf(id: string): string {
  const version = navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] ?? ''
  const request = new URLSearchParams({ response: 'redirect', prodversion: version, acceptformat: 'crx2,crx3', x: `id=${id}&installsource=ondemand&uc` })
  return `https://clients2.google.com/service/update2/crx?${request}`
}

/** Whether an extension is there and switched on. Undefined until the browser has answered. */
export function useExtension(id: string): 'missing' | 'off' | 'on' | undefined {
  const [state, setState] = useState<'missing' | 'off' | 'on'>()
  useEffect(() => {
    const look = (): void =>
      void chrome.management.get(id).then(
        ({ enabled }) => setState(enabled ? 'on' : 'off'),
        () => setState('missing')
      )
    const events = [chrome.management.onInstalled, chrome.management.onUninstalled, chrome.management.onEnabled, chrome.management.onDisabled] as chrome.events.Event<() => void>[]
    for (const event of events) event.addListener(look)
    look()
    return () => {
      for (const event of events) event.removeListener(look)
    }
  }, [id])
  return state
}
