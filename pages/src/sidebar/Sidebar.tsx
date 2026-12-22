import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Icon, type IconName } from '../components/Icon'
import { SiteIcon } from '../components/SiteIcon'
import { useSettings } from '../lib/hooks'
import { updateSettings, type Site } from '../lib/settings'
import { hostOf, openPage, openSite, sameSite } from '../lib/sites'
import { useTabs } from './useTabs'

/** The browser window reads the width of the strip from the title of this page. */
const WIDTH = 48

const PAGES: { name: string; icon: IconName; url: string }[] = [
  { name: 'Bookmarks', icon: 'bookmark', url: 'chrome://bookmarks/' },
  { name: 'History', icon: 'history', url: 'chrome://history/' },
  { name: 'Downloads', icon: 'download', url: 'chrome://downloads/' },
  { name: 'Settings', icon: 'gear', url: chrome.runtime.getURL('settings.html') }
]

/** "(3) Discord" means three unread messages. Many sites do this. */
function unread(tabs: chrome.tabs.Tab[]): string {
  for (const { title } of tabs) {
    const count = title?.match(/^\((\d+)\+?\)/)?.[1]
    if (count) return Number(count) > 99 ? '99' : count
  }
  return ''
}

export function Sidebar() {
  const settings = useSettings()
  const tabs = useTabs()
  const strip = useRef<HTMLElement>(null)
  const marker = useRef<HTMLSpanElement>(null)
  const [order, setOrder] = useState<Site[]>([])
  const [dragged, setDragged] = useState<number | null>(null)

  useEffect(() => {
    if (!settings) return
    document.title = `width:${settings.sidebar.enabled ? WIDTH : 0}`
    setOrder(settings.sidebar.sites)
  }, [settings])

  // Slide the line to the icon of the page that is open.
  useLayoutEffect(() => {
    const active = strip.current?.querySelector<HTMLElement>('[aria-current]')
    if (!marker.current) return
    marker.current.style.opacity = active ? '1' : '0'
    if (active) marker.current.style.transform = `translateY(${active.offsetTop + active.offsetHeight / 2}px)`
  })

  if (!settings?.sidebar.enabled) return null
  const active = tabs.find((tab) => tab.active)
  const save = (sites: Site[]): void => {
    setOrder(sites)
    void updateSettings({ sidebar: { sites } })
  }

  const activeHost = /^https?:/.test(active?.url ?? '') ? hostOf(active!.url!) : ''
  const canAdd = activeHost !== '' && !order.some((site) => sameSite(site.url, active!.url!))
  const add = (): void => {
    if (canAdd) save([...order, { title: activeHost, url: new URL(active!.url!).origin + '/' }])
    else void openPage(chrome.runtime.getURL('settings.html#strip'))
  }

  const moveTo = (target: number): void => {
    if (dragged === null || dragged === target) return
    setOrder(order.toSpliced(dragged, 1).toSpliced(target, 0, order[dragged]!))
    setDragged(target)
  }

  return (
    <nav class="strip" ref={strip} aria-label="Side strip">
      <span class="marker" ref={marker} />
      <button class="item brand" title="New tab" aria-label="New tab" onClick={() => void chrome.tabs.create({})}>
        <img src="/art/head.svg" alt="" draggable={false} />
      </button>

      <div class="sites">
        {order.map((site, index) => {
          const open = tabs.filter((tab) => tab.url && sameSite(tab.url, site.url))
          const count = unread(open)
          return (
            <a
              key={site.url}
              class={dragged === index ? 'item dragged' : 'item'}
              href={site.url}
              title={count ? `${site.title}, ${count} unread` : site.title}
              aria-current={open.some((tab) => tab.active) ? 'page' : undefined}
              draggable
              onClick={(event) => {
                if (event.ctrlKey || event.shiftKey || event.metaKey) return
                event.preventDefault()
                void openSite(site)
              }}
              onDragStart={() => setDragged(index)}
              onDragOver={(event) => {
                if (dragged === null) return
                event.preventDefault()
                moveTo(index)
              }}
              onDrop={(event) => event.preventDefault()}
              onDragEnd={() => {
                setDragged(null)
                save(order)
              }}
            >
              <SiteIcon key={String(open.some((tab) => tab.favIconUrl))} site={site} size={20} />
              {count && <span class="badge">{count}</span>}
            </a>
          )
        })}
        <button class="item quiet" title={canAdd ? `Add ${activeHost} here` : 'Choose sites'} aria-label={canAdd ? `Add ${activeHost} here` : 'Choose sites'} onClick={add}>
          <Icon name="plus" size={18} />
        </button>
      </div>

      {PAGES.map(({ name, icon, url }) => (
        <button key={name} class="item" title={name} aria-label={name} aria-current={active?.url?.startsWith(url) ? 'page' : undefined} onClick={() => void openPage(url)}>
          <Icon name={icon} />
        </button>
      ))}
    </nav>
  )
}
