import { useState } from 'preact/hooks'
import { Icon } from '../../components/Icon'
import { Row, Toggle } from '../../components/controls'
import { useStored } from '../../lib/hooks'
import { updateSettings, type Settings } from '../../lib/settings'
import { moment } from '../../lib/time'
import type { FoundSite } from '../../protection/cleanup'
import type { ListInfo } from '../../protection/list'
import { request } from '../../protection/request'
import { TestWarnings } from '../TestWarnings'

type Work = 'idle' | 'busy' | 'failed'

function listStatus(work: Work, info: ListInfo | null): string {
  if (work === 'busy') return 'Downloading the newest list.'
  if (work === 'failed') return 'The list could not be downloaded. Check your connection and try again.'
  if (!info?.count) return 'The list is empty. Download it to be warned.'
  return `${info.count.toLocaleString('en-US')} sites that steal accounts or spread viruses. Updated ${moment(info.updatedAt)}, and once a day.`
}

export function Security({ settings: { security } }: { settings: Settings }) {
  const info = useStored<ListInfo | null>('scamList', null)
  const [work, setWork] = useState<Work>('idle')
  const [cleaned, setCleaned] = useState<string | null>(null)
  const change = (next: Partial<Settings['security']>): void => void updateSettings({ security: next })

  const download = async (): Promise<void> => {
    setWork('busy')
    setWork((await request({ type: 'update-list' })) ? 'idle' : 'failed')
  }

  const clean = async (): Promise<void> => {
    setCleaned('Looking through your history.')
    const sites = (await request<FoundSite[]>({ type: 'clean-now' }))?.result
    if (!sites) setCleaned('That did not work. Try again.')
    else if (!sites.length) setCleaned('There is no scam site in your history.')
    else setCleaned(`Cleaned up after ${sites.map(({ site }) => site).join(', ')}. If you typed a password there, change it.`)
  }

  return (
    <>
      <Toggle label="Warn about scam sites" hint={listStatus(work, info)} value={security.scamSites} onChange={(scamSites) => change({ scamSites })} />
      <div class="actions">
        <button class="btn" disabled={work === 'busy'} onClick={() => void download()}>
          Download now
        </button>
        <button class="btn" disabled={work === 'busy' || !info?.count} onClick={() => void request({ type: 'clear-list' }).then(() => setWork('idle'))}>
          Clear
        </button>
      </div>
      <Toggle
        label="Check unknown sites"
        hint="Warns about addresses that imitate Roblox, Discord, Steam and others, and about fake login pages. Well-known sites open without a check."
        value={security.unknownSites}
        onChange={(unknownSites) => change({ unknownSites })}
      />
      <Toggle
        label="Ask before downloading programs from unknown sites"
        hint="Also asks about programs on Discord, GitHub and other places where anybody can put files."
        value={security.programs}
        onChange={(programs) => change({ programs })}
      />
      <Toggle
        label="Clean up after scam sites"
        hint={cleaned ?? 'Deletes what a scam site saved when you leave it. Also looks every day for sites you opened before they were on the list.'}
        value={security.cleanUp}
        onChange={(cleanUp) => change({ cleanUp })}
      />
      <div class="actions">
        <button class="btn" disabled={!info?.count} onClick={() => void clean()}>
          Clean now
        </button>
      </div>
      <TestWarnings security={security} />
      {security.trusted.length > 0 && (
        <Row label="Sites you trust" hint="These open without a warning.">
          <ul class="chips">
            {security.trusted.map((site) => (
              <li key={site}>
                {site}
                <button title={`Stop trusting ${site}`} aria-label={`Stop trusting ${site}`} onClick={() => change({ trusted: security.trusted.filter((other) => other !== site) })}>
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
        </Row>
      )}
      <p class="note">
        Everything is checked on this computer, and nobody is told which sites you open. No browser can recognize every scam, so stay careful with links from strangers. The list is{' '}
        <a href="https://github.com/hagezi/dns-blocklists" target="_blank" rel="noreferrer">
          Threat Intelligence Feeds by HaGeZi
        </a>
        .
      </p>
    </>
  )
}
