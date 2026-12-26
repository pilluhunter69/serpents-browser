/**
 * Runs on SoundCloud and gives it the layout of a music player. Most of that is in look.css, for the class
 * "serpents-music". Pages that are built in another way than it expects stay as they are.
 */
import { markCurrent, side } from './side'

/** What the look needs. */
const PARTS = ['.header__middle', '.l-content', '.playControls__elements']
/** The pages for artists are a frame over the whole site. */
const FRAME = '.crossfade-iframe-active'
/** SoundCloud builds its page a moment after it loads. */
const PATIENCE = 10_000

function update(): void {
  const { body, documentElement } = document
  const fits = PARTS.every((part) => document.querySelector(part)) || performance.now() < PATIENCE
  const on = fits && !document.querySelector(FRAME)
  documentElement.classList.toggle('serpents-music', on)
  if (!on) side.remove()
  else if (body && !side.isConnected) {
    // An older one is left if the browser updated while the page was open.
    document.querySelector('.serpents-side')?.remove()
    body.append(side)
  }
  markCurrent()
}

update()
setInterval(update, 500)
document.addEventListener('DOMContentLoaded', update)
