import { BackgroundPicker } from '../../components/BackgroundPicker'
import { Slider, Toggle } from '../../components/controls'
import { updateSettings, type Settings } from '../../lib/settings'

export function NewTabSection({ settings: { newTab } }: { settings: Settings }) {
  const change = (next: Partial<Settings['newTab']>): void => void updateSettings({ newTab: next })
  return (
    <>
      <BackgroundPicker settings={newTab} />
      <Slider label="Darken picture" value={newTab.dim} min={0} max={80} unit="%" onChange={(dim) => change({ dim })} />
      <Toggle label="Clock" value={newTab.clock} onChange={(clock) => change({ clock })} />
      <Toggle label="Trackers blocked" value={newTab.trackerCount} onChange={(trackerCount) => change({ trackerCount })} />
      <Toggle label="Favorites" value={newTab.favorites} onChange={(favorites) => change({ favorites })} />
      <Toggle label="Recently visited" hint="Shows the last sites that are not among your favorites." value={newTab.recent} onChange={(recent) => change({ recent })} />
    </>
  )
}
