import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../components/Icon'
import { findBackground, type Background } from '../lib/backgrounds'
import { useSettings, useStored } from '../lib/hooks'
import { openPage } from '../lib/sites'
import type { Update } from '../lib/updates'
import { AdBlockerOffer } from './AdBlockerOffer'
import { Clock } from './Clock'
import { Customize } from './Customize'
import { Favorites } from './Favorites'
import { Recent } from './Recent'
import { ScamNotice } from './ScamNotice'
import { SearchBar } from './SearchBar'
import { UpdateButton } from './UpdateButton'
import { Welcome } from './Welcome'

/**
 * Where the content goes on a picture that already shows the name. The picture
 * covers the page, so the text in it moves and grows with the window; this
 * calculates the same with CSS.
 */
function placeBelowTitle(title: NonNullable<Background['title']>): Record<string, string> {
  const cover = (pixels: number): string => `max(${(pixels / title.width) * 100}vw, ${(pixels / title.height) * 100}vh)`
  return {
    '--top': `calc(50vh + ${cover(title.bottom - title.height / 2)})`,
    '--column': cover(title.right - title.left)
  }
}

export function NewTab() {
  const settings = useSettings()
  const blocked = useStored<number>('blocked', 0)
  const update = useStored<Update | null>('update', null)
  const [background, setBackground] = useState<Background | null>(null)
  const [customizing, setCustomizing] = useState(false)
  const chosen = settings?.newTab.background

  useEffect(() => {
    if (chosen === undefined) return
    let current = true
    void findBackground(chosen).then((picture) => current && setBackground(picture))
    return () => {
      current = false
    }
  }, [chosen])

  if (!settings) return null
  const { newTab } = settings

  return (
    <main class={customizing ? 'page customizing' : 'page'}>
      {background && <img class="background" key={background.url} src={background.url} alt="" onLoad={(event) => event.currentTarget.classList.add('ready')} />}
      {background && <div class="shade" style={{ '--dim': newTab.dim / 100 }} />}

      <div class={background?.title ? 'center below-title' : 'center'} style={background?.title ? placeBelowTitle(background.title) : undefined}>
        {!background?.title && <img class="wordmark" src="/art/wordmark.svg" alt="Serpents" />}
        <SearchBar />
        {newTab.favorites && <Favorites sites={newTab.sites} />}
        {newTab.recent && <Recent hidden={newTab.favorites ? newTab.sites : []} />}
      </div>

      <div class="corners">
        {newTab.clock && <Clock />}
        <span class="grow" />
        {newTab.trackerCount && settings.privacy.blockTrackers && (
          <a class="count" href="/settings.html#privacy">
            <strong>{blocked.toLocaleString('en-US')}</strong>
            {blocked === 1 ? 'tracker blocked' : 'trackers blocked'}
          </a>
        )}
      </div>

      {/* Both go to the top, and an update is more important. */}
      {update ? <UpdateButton update={update} /> : <AdBlockerOffer />}

      <nav class="tools">
        <button title="Customize this page" aria-label="Customize this page" aria-expanded={customizing} onClick={() => setCustomizing(!customizing)}>
          <Icon name="pencil" />
        </button>
        <button title="Settings" aria-label="Settings" onClick={() => void openPage(chrome.runtime.getURL('settings.html'))}>
          <Icon name="gear" />
        </button>
      </nav>

      <ScamNotice />
      <Customize open={customizing} settings={newTab} onClose={() => setCustomizing(false)} />
      <Welcome discord={settings.discord} />
    </main>
  )
}
