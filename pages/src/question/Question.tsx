import { useEffect, useState } from 'preact/hooks'
import { useSettings } from '../lib/hooks'
import type { Question as Details } from '../protection/downloads'
import { request } from '../protection/request'

const { id: number, kind, from, site } = Object.fromEntries(new URLSearchParams(location.search)) as unknown as Details
const id = Number(number)
let answered = false

const nameOf = (path: string): string => path.split(/[\\/]/).at(-1) ?? path

/** Stops the download, or deletes the file when it is there already. */
async function refuse(): Promise<void> {
  await chrome.downloads.cancel(id)
  await chrome.downloads.removeFile(id).catch(() => undefined)
  await chrome.downloads.erase({ id })
}

export function Question() {
  const settings = useSettings()
  const [file, setFile] = useState('')

  useEffect(() => {
    void chrome.downloads.search({ id }).then(([item]) => setFile(nameOf(item?.filename || item?.finalUrl || '')))
    setInterval(() => void request({ type: 'stay-awake' }), 20_000)
    // Closing the window means no.
    addEventListener('pagehide', () => {
      if (!answered) void refuse()
    })
  }, [])

  const answer = async (yes: boolean): Promise<void> => {
    answered = true
    // A small file can be there already, and then there is nothing to resume.
    await (yes ? chrome.downloads.resume(id).catch(() => undefined) : refuse())
    await request({ type: 'download-answered', id })
    window.close()
  }

  if (!settings || !file) return null
  const disguised = /\.(jpe?g|png|gif|webp|mp[34]|mov|pdf|docx?|xlsx?|pptx?|txt|zip|rar)\.\w+$/i.test(file)

  return (
    <main class="question">
      <h1>{kind === 'archive' ? 'Download this file?' : 'Download this program?'}</h1>
      <p class="file">{file}</p>
      <p>
        {from === 'uploads' ? `It is on ${site}, where anybody can put files.` : `It comes from ${site}, a site this browser does not know.`}{' '}
        {kind === 'archive' ? 'There can be programs in it, and programs are how most accounts get stolen.' : 'Programs are how most accounts get stolen: they can read your cookies and saved passwords.'}
      </p>
      {disguised && kind === 'program' && <p class="error">The name makes it look like a picture or a document, but it is a program.</p>}
      <p>Only download it if you know who made it.</p>
      <footer>
        <button class="btn primary" autoFocus onClick={() => void answer(false)}>
          Don’t download
        </button>
        <button class="btn" onClick={() => void answer(true)}>
          Download
        </button>
      </footer>
    </main>
  )
}
