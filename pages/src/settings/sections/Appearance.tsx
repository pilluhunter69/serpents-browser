import { useState } from 'preact/hooks'
import { Row, Slider, Toggle } from '../../components/controls'
import { PREFS, usePref } from '../../lib/chromium'
import { ACCENTS, THEMES, updateSettings, type Settings, type ThemeId } from '../../lib/settings'
import { OpenRow } from '../OpenRow'

export function Appearance({ settings: { appearance } }: { settings: Settings }) {
  const change = (next: Partial<Settings['appearance']>): void => void updateSettings({ appearance: next })
  const verticalTabs = usePref<boolean>(PREFS.verticalTabs)
  const bookmarkBar = usePref<boolean>(PREFS.bookmarkBar)
  const windowLook = usePref<number>(PREFS.shade)
  const [compactAtStart] = useState(appearance.compact)
  const ownAccent = !ACCENTS.some(({ value }) => value === appearance.accent)

  return (
    <>
      <div class="themes" role="radiogroup" aria-label="Theme">
        {(Object.keys(THEMES) as ThemeId[]).map((id) => {
          const theme = THEMES[id]
          return (
            <button key={id} role="radio" aria-checked={appearance.theme === id} onClick={() => change({ theme: id })}>
              <span class="theme-preview" style={{ background: theme.bg, borderColor: theme.border }} aria-hidden="true">
                <i style={{ background: theme.hover }} />
                <i style={{ background: theme.panel }} />
                <i style={{ background: theme.bg2, borderColor: theme.border }} />
              </span>
              {theme.name}
            </button>
          )
        })}
      </div>
      <Row label="Accent">
        <div class="accents" role="radiogroup" aria-label="Accent">
          {ACCENTS.map(({ name, value }) => (
            <button key={value} role="radio" aria-checked={appearance.accent === value} aria-label={name} title={name} style={{ background: value }} onClick={() => change({ accent: value })} />
          ))}
          <label class={ownAccent ? 'own-accent chosen' : 'own-accent'} title="Your own color" style={ownAccent ? { background: appearance.accent } : undefined}>
            <input type="color" aria-label="Your own color" value={appearance.accent} onChange={(event) => change({ accent: event.currentTarget.value.toUpperCase() })} />
          </label>
        </div>
      </Row>
      <Slider label="Rounded corners" hint="On the new tab page, the side strip and in settings." value={appearance.radius} min={0} max={16} unit=" px" onChange={(radius) => change({ radius })} />
      {windowLook && (
        <Toggle
          label="Compact mode"
          hint={appearance.compact === compactAtStart ? 'Lower tabs and toolbar, so more of the page fits.' : 'Close and open the browser again to see the change.'}
          value={appearance.compact}
          onChange={(compact) => change({ compact })}
        />
      )}
      {verticalTabs && <Toggle label="Vertical tabs" hint="Show tabs in a list on the side instead of along the top." value={verticalTabs.value} onChange={verticalTabs.set} />}
      {bookmarkBar && <Toggle label="Bookmarks bar" hint="Always show the bar with your bookmarks below the address." value={bookmarkBar.value} onChange={bookmarkBar.set} />}
      <Toggle label="Animations" hint="Movement on the new tab page, the side strip and in settings." value={appearance.animations} onChange={(animations) => change({ animations })} />
      <OpenRow label="Fonts, page zoom and downloaded themes" url="chrome://settings/appearance" />
    </>
  )
}
