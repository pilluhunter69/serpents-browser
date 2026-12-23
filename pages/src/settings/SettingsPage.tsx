import type { FunctionComponent } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { useSettings } from '../lib/hooks'
import type { Settings } from '../lib/settings'
import { About } from './sections/About'
import { AdsAndVideos } from './sections/AdsAndVideos'
import { Advanced } from './sections/Advanced'
import { Appearance } from './sections/Appearance'
import { BrowserSection } from './sections/Browser'
import { Discord } from './sections/Discord'
import { Import } from './sections/Import'
import { NewTabSection } from './sections/NewTab'
import { Privacy } from './sections/Privacy'
import { Security } from './sections/Security'
import { Strip } from './sections/Strip'

const SECTIONS: { id: string; name: string; view: FunctionComponent<{ settings: Settings }> }[] = [
  { id: 'appearance', name: 'Appearance', view: Appearance },
  { id: 'new-tab', name: 'New tab', view: NewTabSection },
  { id: 'strip', name: 'Side strip', view: Strip },
  { id: 'browser', name: 'Browser', view: BrowserSection },
  { id: 'ads', name: 'Ads and videos', view: AdsAndVideos },
  { id: 'privacy', name: 'Privacy', view: Privacy },
  { id: 'security', name: 'Security', view: Security },
  { id: 'discord', name: 'Discord', view: Discord },
  { id: 'import', name: 'Import', view: Import },
  { id: 'advanced', name: 'Advanced', view: Advanced },
  { id: 'about', name: 'About', view: About }
]

const fromAddress = (): string => location.hash.slice(1) || SECTIONS[0]!.id

export function SettingsPage() {
  const settings = useSettings()
  const [id, setId] = useState(fromAddress)
  const nav = useRef<HTMLElement>(null)
  const marker = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const follow = (): void => {
      setId(fromAddress())
      scrollTo(0, 0)
    }
    addEventListener('hashchange', follow)
    return () => removeEventListener('hashchange', follow)
  }, [])

  useLayoutEffect(() => {
    const active = nav.current?.querySelector<HTMLElement>('[aria-current]')
    if (active && marker.current) marker.current.style.transform = `translateY(${active.offsetTop}px)`
  })

  if (!settings) return null
  const section = SECTIONS.find((entry) => entry.id === id) ?? SECTIONS[0]!
  const View = section.view

  return (
    <div class="settings">
      <nav ref={nav} aria-label="Settings">
        <h1>
          <img src="/art/head.svg" alt="" width={30} />
          Settings
        </h1>
        <span class="marker" ref={marker} />
        {SECTIONS.map((entry) => (
          <a key={entry.id} href={`#${entry.id}`} aria-current={entry === section ? 'page' : undefined}>
            {entry.name}
          </a>
        ))}
      </nav>
      <main key={section.id}>
        <h2>{section.name}</h2>
        <View settings={settings} />
      </main>
    </div>
  )
}
