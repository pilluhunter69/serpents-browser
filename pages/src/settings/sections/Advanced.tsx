import { Toggle } from '../../components/controls'
import { PREFS, usePref } from '../../lib/chromium'
import { OpenRow } from '../OpenRow'

/** Values of performance_tuning.high_efficiency_mode.state. */
const OFF = 0
const ON = 2

export function Advanced() {
  const memorySaver = usePref<number>(PREFS.memorySaver)
  const gpu = usePref<boolean>(PREFS.gpu)
  return (
    <>
      {memorySaver && <Toggle label="Memory saver" hint="Frees memory from tabs you have not used for a while. They load again when you open them." value={memorySaver.value === ON} onChange={(on) => memorySaver.set(on ? ON : OFF)} />}
      {gpu && <Toggle label="Use the graphics card" hint="Makes scrolling and video smoother. Takes effect after a restart." value={gpu.value} onChange={gpu.set} />}
      <OpenRow label="Tabs that may never sleep, and more on performance" url="chrome://settings/performance" />
      <OpenRow label="Extensions" hint="Add more from the Chrome Web Store." url="chrome://extensions" />
      <OpenRow label="Experimental features" hint="Unfinished parts of Chromium. They can break things." url="chrome://flags" />
      <OpenRow label="All Chromium settings" url="chrome://settings" />
    </>
  )
}
