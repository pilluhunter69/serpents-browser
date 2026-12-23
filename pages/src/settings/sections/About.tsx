import { useEffect, useState } from 'preact/hooks'
import { Row, Toggle } from '../../components/controls'
import { useStored } from '../../lib/hooks'
import { updateSettings, type Settings } from '../../lib/settings'
import { checkForUpdate, currentVersion, progressOf, PROJECT_URL, updateNow, type Update, type Updating } from '../../lib/updates'
import { OpenRow } from '../OpenRow'

type Check = 'idle' | 'checking' | 'latest' | 'failed'

const RESULT: Record<Check, string> = {
  idle: '',
  checking: 'Checking',
  latest: 'You have the newest version.',
  failed: 'Could not reach GitHub. Check your connection and try again.'
}

/** What is going on with a newer version. */
function hintFor(updating: Updating | null): string {
  if (updating?.state === 'failed') return 'It could not be installed. Check your connection and try again, or download it yourself.'
  if (updating?.now || updating?.state === 'installing') return `${progressOf(updating)}.`
  if (updating?.state === 'ready') return 'It installs when you close the browser. If you do it now, the browser opens again with the same tabs.'
  return 'The browser closes for a moment and opens again with the same tabs.'
}

export function About({ settings: { updates } }: { settings: Settings }) {
  const [version, setVersion] = useState('')
  const [check, setCheck] = useState<Check>('idle')
  const update = useStored<Update | null>('update', null)
  const updating = useStored<Updating | null>('updating', null, 'session')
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
        <Row label={`Version ${update.version} is out`} hint={hintFor(updating)}>
          <span class="buttons">
            {updating?.state === 'failed' && (
              <a class="btn" href={update.url} target="_blank" rel="noreferrer">
                Download
              </a>
            )}
            <button class="btn primary" disabled={updating?.now && updating.state !== 'failed'} onClick={updateNow}>
              {updating?.state === 'failed' ? 'Try again' : 'Update now'}
            </button>
          </span>
        </Row>
      ) : (
        <Row label="Updates" hint={RESULT[check]}>
          <button class="btn" disabled={check === 'checking'} onClick={() => void lookForUpdate()}>
            Check now
          </button>
        </Row>
      )}
      <Toggle
        label="Install updates by itself"
        hint="Looks for a new version every day and installs it when you close the browser. Most of them fix security problems."
        value={updates.check}
        onChange={(check) => void updateSettings({ updates: { check } })}
      />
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
