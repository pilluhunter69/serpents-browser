import { Icon } from '../components/Icon'
import { useStored } from '../lib/hooks'
import { progressOf, updateNow, type Update, type Updating } from '../lib/updates'

/** Shown while there is a newer version. */
export function UpdateButton({ update: { version, url } }: { update: Update }) {
  const updating = useStored<Updating | null>('updating', null, 'session')
  const icon = <Icon name="download" size={18} />
  // Then it has to be done by hand.
  if (updating?.state === 'failed') {
    return (
      <a class="btn update" href={url}>
        {icon} Download version {version}
      </a>
    )
  }
  const busy = updating !== null && (updating.now || updating.state === 'installing')
  return (
    <button class="btn update" title="The browser closes for a moment and opens again with the same tabs." disabled={busy} onClick={updateNow}>
      {icon} {busy ? progressOf(updating) : `Update to version ${version}`}
    </button>
  )
}
