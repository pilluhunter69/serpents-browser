import { THEMES, type Settings } from './settings'

/** Writes the chosen look into CSS variables on <html>. */
export function applyTheme({ appearance }: Settings): void {
  const theme = THEMES[appearance.theme] ?? THEMES.dark
  const root = document.documentElement
  const accent = /^#[0-9a-f]{6}$/i.test(appearance.accent) ? appearance.accent : '#A8A8A8'
  const rgb = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16)).join(', ')
  const radius = Math.min(16, Math.max(0, appearance.radius))
  const values: Record<string, string> = {
    '--bg': theme.bg,
    '--bg2': theme.bg2,
    '--panel': theme.panel,
    '--hover': theme.hover,
    '--border': theme.border,
    '--muted': theme.muted,
    '--accent': accent,
    '--accent-rgb': rgb,
    '--radius': `${radius}px`,
    '--radius-sm': `${Math.round(radius * 0.6)}px`,
    '--radius-lg': `${Math.round(radius * 1.4)}px`
  }
  for (const [name, value] of Object.entries(values)) root.style.setProperty(name, value)
  root.classList.toggle('still', !appearance.animations)
}
