/** Loads when the clip button is pressed for the first time (see ../player.ts), and stays for the next clips. */
import { render } from 'preact'
import type { ClipPage, Handover } from '../recording'
import { Editor } from './Editor'
import style from './editor.css'

function open(handover: Handover): void {
  const host = document.createElement('div')
  host.dataset.serpents = 'clip-editor'
  const root = host.attachShadow({ mode: 'open' })
  // Twitch has shortcuts for many keys. In here they belong to the editor.
  for (const event of ['keydown', 'keyup', 'keypress']) host.addEventListener(event, (press) => press.stopPropagation())
  document.documentElement.append(host)
  const close = (): void => {
    render(null, root)
    host.remove()
  }
  render(
    <>
      <style>{style}</style>
      <Editor handover={handover} onClose={close} />
    </>,
    root
  )
}

const page = window as ClipPage
page.openSerpentsClip = open
if (page.serpentsClip) open(page.serpentsClip)
delete page.serpentsClip
