import { Select, Toggle } from '../../components/controls'
import { PREFS, usePref } from '../../lib/chromium'
import { useStored } from '../../lib/hooks'
import { updateSettings, type Settings } from '../../lib/settings'
import { OpenRow } from '../OpenRow'

/** Values of profile.cookie_controls_mode. */
const BLOCK_THIRD_PARTY = 1
const PRIVATE_WINDOWS_ONLY = 2

export function Privacy({ settings: { privacy } }: { settings: Settings }) {
  const blocked = useStored<number>('blocked', 0)
  const cookies = usePref<number>(PREFS.cookies)
  const httpsOnly = usePref<boolean>(PREFS.httpsOnly)

  return (
    <>
      <Toggle
        label="Block trackers"
        hint={`Stops requests to known tracking companies. ${blocked.toLocaleString('en-US')} blocked so far.`}
        value={privacy.blockTrackers}
        onChange={(blockTrackers) => void updateSettings({ privacy: { blockTrackers } })}
      />
      {cookies && (
        <Select
          label="Cookies from other sites"
          hint="Sites use these to follow you around. A few sign-ins need them."
          value={cookies.value === BLOCK_THIRD_PARTY ? BLOCK_THIRD_PARTY : PRIVATE_WINDOWS_ONLY}
          disabled={cookies.locked}
          options={[
            { value: BLOCK_THIRD_PARTY, name: 'Always block' },
            { value: PRIVATE_WINDOWS_ONLY, name: 'Block in private windows' }
          ]}
          onChange={cookies.set}
        />
      )}
      {httpsOnly && <Toggle label="Only open secure pages" hint="Warns before opening a site without encryption (https)." value={httpsOnly.value} onChange={httpsOnly.set} />}
      <OpenRow label="Clear browsing data" hint="History, cookies, cached files and more." action="Clear" url="chrome://settings/clearBrowserData" />
      <OpenRow label="Passwords" hint="Saved on this computer only." url="chrome://password-manager/passwords" />
      <OpenRow label="Addresses and cards for filling in forms" url="chrome://settings/autofill" />
      <OpenRow label="Site permissions" hint="Camera, microphone, location, notifications and pop-ups." url="chrome://settings/content" />
      <p class="note">This browser does not warn about dangerous sites the way Chrome does, because it does not send the pages you visit to Google. Take care with links from strangers.</p>
    </>
  )
}
