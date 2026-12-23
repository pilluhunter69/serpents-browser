import { openPage } from '../../lib/sites'

/** Other browsers do not hand over their data, but all of them can save it as files. */
const PARTS = [
  {
    name: 'Bookmarks',
    steps: ['In your old browser, press Ctrl+Shift+O.', 'Open the menu at the top right and choose Export bookmarks.', 'Import the saved file here.'],
    action: 'Import bookmarks',
    url: 'chrome://settings/importData'
  },
  {
    name: 'Passwords',
    steps: [
      'In your old browser, open the list of saved passwords and export them. In Chrome, this is under Settings in Google Password Manager.',
      'Import the saved file here.',
      'Delete the file. Anyone who opens it can read your passwords.'
    ],
    action: 'Import passwords',
    url: 'chrome://password-manager/settings'
  }
]

export function Import() {
  return (
    <>
      {PARTS.map(({ name, steps, action, url }) => (
        <section class="guide" key={name}>
          <h3>{name}</h3>
          <ol>
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <button class="btn" onClick={() => void openPage(url)}>
            {action}
          </button>
        </section>
      ))}
      <p class="note">Firefox needs no files. If it is installed, choose it after Import bookmarks.</p>
    </>
  )
}
