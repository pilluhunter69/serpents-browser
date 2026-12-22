import { useEffect, useState } from 'preact/hooks'
import { Select, Toggle } from '../../components/controls'
import { PREFS, searchEngineName, usePref } from '../../lib/chromium'
import { OpenRow } from '../OpenRow'

/** Values of session.restore_on_startup. */
const LAST_SESSION = 1
const PAGES = 4
const NEW_TAB = 5

export function BrowserSection() {
  const startup = usePref<number>(PREFS.startup)
  const suggestions = usePref<boolean>(PREFS.searchSuggestions)
  const ask = usePref<boolean>(PREFS.askWhereToSave)
  const folder = usePref<string>(PREFS.downloadFolder)
  const [engine, setEngine] = useState('')
  useEffect(() => void searchEngineName().then(setEngine), [])

  return (
    <>
      {startup && (
        <Select
          label="When the browser starts"
          value={startup.value}
          disabled={startup.locked}
          options={[
            { value: NEW_TAB, name: 'Open a new tab' },
            { value: LAST_SESSION, name: 'Continue where I left off' },
            ...(startup.value === PAGES ? [{ value: PAGES, name: 'Open chosen pages' }] : [])
          ]}
          onChange={startup.set}
        />
      )}
      <OpenRow label="Start with chosen pages" action="Choose pages" url="chrome://settings/onStartup" />
      <OpenRow label="Search engine" hint={engine && `${engine} is used for searches. DuckDuckGo, Bing, Brave Search and others are available.`} action="Change" url="chrome://settings/search" />
      {suggestions && <Toggle label="Search suggestions" hint="Sends what you type in the address bar to the search engine to get suggestions." value={suggestions.value} onChange={suggestions.set} />}
      <OpenRow label="Download folder" hint={folder?.value} action="Change" url="chrome://settings/downloads" />
      {ask && <Toggle label="Ask where to save each file" value={ask.value} onChange={ask.set} />}
      <OpenRow label="Default browser" hint="Open links from other apps in Serpents Browser." action="Make default" url="chrome://settings/defaultBrowser" />
      <OpenRow label="Bookmarks and passwords from another browser" action="Import" url="chrome://settings/importData" />
      <OpenRow label="Languages and spell check" url="chrome://settings/languages" />
    </>
  )
}
