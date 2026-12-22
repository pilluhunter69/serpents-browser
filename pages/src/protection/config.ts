import type { Name } from './addresses'

/** config/protection.json */
export interface ProtectionConfig {
  /** Names that get imitated. */
  names: Name[]
  /** Sites that look like an imitation but are not. */
  fine: string[]
  /** Sites where anybody can put files. */
  uploads: string[]
  /** Sites where anybody can post links, so a link on them says nothing about a file. */
  links: string[]
}

let config: Promise<ProtectionConfig> | null = null

export function loadConfig(): Promise<ProtectionConfig> {
  config ??= fetch('/config/protection.json').then((file) => file.json())
  return config
}
