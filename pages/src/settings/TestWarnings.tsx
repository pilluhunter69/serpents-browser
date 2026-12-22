import { useState } from 'preact/hooks'
import { Row } from '../components/controls'
import type { Settings } from '../lib/settings'
import { PRETEND } from '../protection/pretend'

function downloadPretendProgram(): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['This is not a program. It is only a test of the question before a download.\n']))
  link.download = 'pretend-program.exe'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

/** Shows every warning with pretend sites, so that nobody has to open a real scam to see one. */
export function TestWarnings({ security }: { security: Settings['security'] }) {
  const [open, setOpen] = useState(false)
  const show = (url: string) => (): void => void chrome.tabs.create({ url })
  const tests = [
    { label: 'A known scam site', on: security.scamSites, start: show(`https://${PRETEND.scam}/`) },
    { label: 'An address that imitates Roblox', on: security.unknownSites, start: show(`https://${PRETEND.address}/`) },
    { label: 'A fake login page', on: security.unknownSites, start: show(chrome.runtime.getURL(PRETEND.loginPage)) },
    { label: 'A program from an unknown site', on: security.programs, start: downloadPretendProgram }
  ]

  return (
    <>
      <Row label="Try the warnings" hint="With pretend sites that do not exist. Nothing dangerous is opened or downloaded.">
        <button class="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          Test
        </button>
      </Row>
      {open && (
        <div class="tests">
          {tests.map(({ label, on, start }) => (
            <Row key={label} label={label} hint={on ? undefined : 'Switched off above'}>
              <button class="btn" disabled={!on} onClick={start}>
                Try
              </button>
            </Row>
          ))}
        </div>
      )}
    </>
  )
}
