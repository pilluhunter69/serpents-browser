import { useEffect, useState } from 'preact/hooks'
import { useSettings } from '../lib/hooks'
import { hostOf } from '../lib/sites'
import type { Name } from '../protection/addresses'
import { loadConfig } from '../protection/config'
import { isPretend } from '../protection/pretend'
import { request } from '../protection/request'
import type { Reason } from '../protection/warning'
import { difference } from './difference'

const NOTHING_OPENED = 'Nothing from this site has been opened.'

function describe(why: Reason, name: string): { title: string; text: string } {
  switch (why) {
    case 'address':
      return { title: `This isn’t ${name}`, text: `The address only looks like ${name}. ${NOTHING_OPENED}` }
    case 'login':
      return { title: `This isn’t ${name}`, text: `This page asks for a password and pretends to be ${name}. Whatever you type there goes to somebody else.` }
    case 'copy':
      return { title: `This isn’t ${name}`, text: `This page looks like ${name}, but it is on somebody else’s site.` }
    case 'cookie':
      return { title: 'This page wants your cookie', text: `Whoever has your ${name} login cookie can use your account without a password. Never paste it anywhere and never send it to anyone.` }
    default:
      return { title: 'This site is dangerous', text: `It is on the list of sites that steal accounts, spread viruses or cheat people. ${NOTHING_OPENED}` }
  }
}

const parameters = new URLSearchParams(location.search)
const why = (parameters.get('why') ?? 'list') as Reason
const url = location.hash.slice(1)
const host = hostOf(url)

function goBack(): void {
  if (history.length > 1) history.back()
  else void chrome.tabs.update({ url: 'chrome://newtab/' })
}

async function open(type: 'open-anyway' | 'trust'): Promise<void> {
  if (await request({ type, url })) location.replace(url)
}

export function Warning() {
  const settings = useSettings()
  const [name, setName] = useState<Name | null | undefined>(undefined)
  useEffect(() => void loadConfig().then(({ names }) => setName(names.find((entry) => entry.name === parameters.get('name')) ?? null)), [])

  if (!settings || name === undefined) return null
  const { title, text } = describe(why, name?.name ?? 'the real site')
  const isTest = isPretend(host)
  const isLoaded = why !== 'list' && why !== 'address'
  const real = why === 'cookie' ? undefined : name?.domains[0]

  return (
    <main class="warning">
      <img src="/art/head.svg" alt="Serpents Browser" width={56} />
      <h1>{title}</h1>
      <p>{text}</p>
      <dl>
        <div>
          <dt>{isLoaded ? 'You are on' : 'The link goes to'}</dt>
          <dd>{real && why === 'address' ? difference(host, real).map(({ text, same }, i) => (same ? text : <mark key={i}>{text}</mark>)) : host}</dd>
        </div>
        {real && (
          <div>
            <dt>The real one is</dt>
            <dd>{real}</dd>
          </div>
        )}
      </dl>
      {real && name?.tip && <p>{name.tip}</p>}
      {isLoaded && (
        <details>
          <summary>{why === 'cookie' ? 'I already gave it away' : 'I already typed something there'}</summary>
          <ol>
            <li>Change your password on the real site, and everywhere else you use the same one.</li>
            <li>Log out on all devices, so that nobody stays signed in.{name?.name === 'Roblox' && ' On Roblox, that is under Settings, Security, Where you’re logged in.'}</li>
            <li>Turn on two-step verification.</li>
          </ol>
        </details>
      )}
      {isTest && <p class="test">This is only a test. The address is made up, so there is nothing to open.</p>}
      <footer>
        <button class="btn primary" autoFocus onClick={goBack}>
          Go back
        </button>
        <button class="btn" disabled={isTest} onClick={() => void open('open-anyway')}>
          Open anyway
        </button>
        {!chrome.extension.inIncognitoContext && (
          <button class="btn plain" disabled={isTest} onClick={() => void open('trust')}>
            Always trust this site
          </button>
        )}
      </footer>
      {settings.security.cleanUp && !isTest && <p class="small">If you open it anyway, the browser deletes what it saved when you leave.</p>}
    </main>
  )
}
