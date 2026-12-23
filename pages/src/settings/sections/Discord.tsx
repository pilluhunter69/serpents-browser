import { useEffect, useId, useState } from 'preact/hooks'
import { Row, Toggle } from '../../components/controls'
import { isClientId, loadDiscordFiles, type DiscordConfig, type DiscordStatus } from '../../lib/discord'
import { updateSettings, type Settings } from '../../lib/settings'

const STATUS: Record<DiscordStatus['state'], string> = {
  off: 'Off',
  'no-id': 'Needs an application ID',
  'no-helper': 'The Discord helper did not start. Install Serpents Browser again to repair it.',
  searching: 'Waiting for the Discord app. Open it on this computer.',
  connected: 'Connected',
  'wrong-id': 'Discord does not know this application ID',
  refused: 'Discord did not accept the status'
}

function describeStatus({ state, user, reason }: DiscordStatus): string {
  if (state === 'refused' && reason) return `${STATUS.refused}: ${reason}`
  if (state !== 'connected') return STATUS[state]
  return `Connected${user ? ` as ${user}` : ''}. If nothing shows up there, turn on activity sharing in Discord under User Settings > Activity Privacy.`
}

function useStatus(): DiscordStatus {
  const [status, setStatus] = useState<DiscordStatus>({ state: 'off' })
  useEffect(() => {
    void chrome.storage.session.get('discord').then(({ discord }) => discord && setStatus(discord as DiscordStatus))
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area === 'session' && changes.discord?.newValue) setStatus(changes.discord.newValue as DiscordStatus)
    }
    chrome.storage.onChanged.addListener(listener)
    return () => chrome.storage.onChanged.removeListener(listener)
  }, [])
  return status
}

export function Discord({ settings: { discord } }: { settings: Settings }) {
  const status = useStatus()
  const [config, setConfig] = useState<DiscordConfig | null>(null)
  const [clientId, setClientId] = useState(discord.clientId)
  const id = useId()
  const change = (next: Partial<Settings['discord']>): void => void updateSettings({ discord: next })
  useEffect(() => void loadDiscordFiles().then(([file]) => setConfig(file)), [])

  if (!config) return null
  const activity = status.activity ?? { details: 'Browsing YouTube', state: discord.joinLine ? config.button.label : 'Watching videos' }
  const wrongId = clientId.trim() !== '' && !isClientId(clientId)

  return (
    <>
      <figure class="presence" aria-label="How it looks on Discord">
        <img src="/art/discord/serpents_logo.png" alt="" />
        <figcaption>
          <strong>Serpents Browser</strong>
          <span>{activity.details}</span>
          {activity.state && <span class={discord.joinLine ? 'link' : undefined}>{activity.state}</span>}
          <span class="elapsed">12:07 elapsed</span>
          {discord.joinButton && <span class="join">{config.button.label}</span>}
        </figcaption>
      </figure>

      <Toggle label="Show what I am browsing on Discord" hint={describeStatus(status)} value={discord.enabled} onChange={(enabled) => change({ enabled })} />
      <Toggle label="Name every site" hint="Off: friends only see the names of well-known sites, such as YouTube. On: they see the address of any site you open." value={discord.nameEverySite} onChange={(nameEverySite) => change({ nameEverySite })} />
      <Toggle label="Show full page titles" hint="Off: friends see “Browsing YouTube”. On: they see the name of the video." value={discord.fullTitle} onChange={(fullTitle) => change({ fullTitle })} />
      <Toggle label={`“${config.button.label}” line`} hint="A link to the server in your status, which you see yourself too. It takes the place of texts such as “Watching videos”." value={discord.joinLine} onChange={(joinLine) => change({ joinLine })} />
      <Toggle label={`“${config.button.label}” button`} hint="Only friends see the button. Discord never shows people their own buttons." value={discord.joinButton} onChange={(joinButton) => change({ joinButton })} />
      <Row label="Custom status" hint="Shown on every site instead of the text that changes." for={`${id}-status`}>
        <input id={`${id}-status`} class="input" value={discord.customStatus} maxLength={128} placeholder="Changes with the site" onChange={(event) => change({ customStatus: event.currentTarget.value })} />
      </Row>
      <Row label="Application ID" hint={config.clientId ? 'Already set up. Only fill this in to use your own Discord application.' : 'Tells Discord which name and pictures to show.'} for={`${id}-client`}>
        <input
          id={`${id}-client`}
          class="input"
          value={clientId}
          inputMode="numeric"
          placeholder={config.clientId || '17 to 20 digits'}
          aria-invalid={wrongId}
          onInput={(event) => {
            const text = event.currentTarget.value
            setClientId(text)
            if (!text.trim() || isClientId(text)) change({ clientId: text.trim() })
          }}
        />
      </Row>
      {wrongId && <p class="error">An application ID has 17 to 20 digits and nothing else.</p>}
      {!config.clientId && (
        <details class="steps">
          <summary>Where do I get an application ID?</summary>
          <ol>
            <li>
              Open{' '}
              <a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer">
                Discord’s developer page
              </a>{' '}
              and choose New Application. Its name is what friends see, so call it Serpents Browser.
            </li>
            <li>
              Under Rich Presence, open Art Assets and add these two pictures without changing their names: <a href="/art/discord/serpents_logo.png" download="serpents_logo.png">serpents_logo</a> and{' '}
              <a href="/art/discord/serpents_icon.png" download="serpents_icon.png">serpents_icon</a>.
            </li>
            <li>Under General Information, copy the Application ID and paste it above.</li>
          </ol>
        </details>
      )}
    </>
  )
}
