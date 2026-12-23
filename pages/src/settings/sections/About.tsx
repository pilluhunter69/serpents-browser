import { useEffect, useState } from 'preact/hooks'
import { Row, Toggle } from '../../components/controls'
import { useStored } from '../../lib/hooks'
import { updateSettings, type Settings } from '../../lib/settings'
import { checkForUpdate, currentVersion, PROJECT_URL, type Update } from '../../lib/updates'
import { OpenRow } from '../OpenRow'

type Check = 'idle' | 'checking' | 'latest' | 'failed'

const RESULT: Record<Check, string> = {
  idle: '',
  checking: 'Checking',
  latest: 'You have the newest version.',
  failed: 'Could not reach GitHub. Check your connection and try again.'
}

export function About({ settings: { updates } }: { settings: Settings }) {
  const [version, setVersion] = useState('')
  const [check, setCheck] = useState<Check>('idle')
  const update = useStored<Update | null>('update', null)
  const chromium = navigator.userAgent.match(/Chrome\/(\d+)/)?.[1]
  useEffect(() => void currentVersion().then(setVersion), [])

  const lookForUpdate = async (): Promise<void> => {
    setCheck('checking')
    try {
      await checkForUpdate()
      setCheck('latest')
    } catch {
      setCheck('failed')
    }
  }

  return (
    <>
      <div class="about">
        <img src="/art/wordmark.svg" alt="Serpents" width={260} />
        <p>
          Serpents Browser {version}, built on Chromium {chromium}
        </p>
      </div>
      {update ? (
        <Row label={`Version ${update.version} is out`} hint="Download it and run the installer. Your tabs, bookmarks and settings stay.">
          <a class="btn primary" href={update.url} target="_blank" rel="noreferrer">
            Download
          </a>
        </Row>
      ) : (
        <Row label="Updates" hint={RESULT[check]}>
          <button class="btn" disabled={check === 'checking'} onClick={() => void lookForUpdate()}>
            Check now
          </button>
        </Row>
      )}
      <Toggle label="Look for updates every day" value={updates.check} onChange={(value) => void updateSettings({ updates: { check: value } })} />
      <Row label="Join the Serpents" hint="The group this browser was made for.">
        <a class="btn" href="https://discord.gg/bS6uchJvg2" target="_blank" rel="noreferrer">
          Open Discord
        </a>
      </Row>
      <Row label="Source code">
        <a class="btn" href={PROJECT_URL} target="_blank" rel="noreferrer">
          Open GitHub
        </a>
      </Row>
      <OpenRow
        label="Credits"
        hint={
          <>
            Serpents Browser is made possible by the Chromium and ungoogled-chromium projects and other open source software. The pages, the ad blocker for Twitch and the
            clip editor use{' '}
            <a href="licenses.txt" target="_blank">
              the work of others
            </a>{' '}
            too.
          </>
        }
        url="chrome://credits"
      />
    </>
  )
}
