import { getPref, PREFS, setPref, type PrefName } from '../lib/chromium'
import { THEMES, type Settings } from '../lib/settings'

/** Gives the browser window the same shade, accent and density as the Serpents pages. */
export async function applyToWindow({ appearance }: Settings): Promise<void> {
  const wanted: [PrefName, unknown][] = [
    [PREFS.shade, THEMES[appearance.theme]?.shade ?? 0],
    [PREFS.accent, appearance.accent.toUpperCase()],
    [PREFS.compact, appearance.compact]
  ]
  for (const [name, value] of wanted) {
    if ((await getPref(name)) !== value) await setPref(name, value)
  }
}
