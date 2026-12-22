import { useEffect, useRef } from 'preact/hooks'
import { BackgroundPicker } from '../components/BackgroundPicker'
import { Icon } from '../components/Icon'
import { Slider, Toggle } from '../components/controls'
import { updateSettings, type Settings } from '../lib/settings'

interface Props {
  open: boolean
  settings: Settings['newTab']
  onClose: () => void
}

/** Panel to change this page while looking at it. */
export function Customize({ open, settings, onClose }: Props) {
  const panel = useRef<HTMLElement>(null)
  const change = (newTab: Partial<Settings['newTab']>): void => void updateSettings({ newTab })

  useEffect(() => {
    if (!open) return
    panel.current?.focus()
    const close = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    addEventListener('keydown', close)
    return () => removeEventListener('keydown', close)
  }, [open])

  return (
    <aside class="customize" ref={panel} tabIndex={-1} inert={!open} aria-label="Customize this page">
      <header>
        <h2>Customize</h2>
        <button class="btn plain" title="Close" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </header>
      {open && <BackgroundPicker settings={settings} />}
      <Slider label="Darken picture" value={settings.dim} min={0} max={80} unit="%" onChange={(dim) => change({ dim })} />
      <Toggle label="Clock" value={settings.clock} onChange={(clock) => change({ clock })} />
      <Toggle label="Trackers blocked" value={settings.trackerCount} onChange={(trackerCount) => change({ trackerCount })} />
      <Toggle label="Favorites" value={settings.favorites} onChange={(favorites) => change({ favorites })} />
      <Toggle label="Recently visited" value={settings.recent} onChange={(recent) => change({ recent })} />
    </aside>
  )
}
