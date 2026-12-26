/**
 * Runs on SoundCloud and gives it the layout of a music player. Most of that is in look.css, for the class
 * "serpents-music". Pages that are built in another way than it expects stay as they are.
 */
import { markCurrent, side } from './side'

/** What the look needs. */
const PARTS = ['.header__middle', '.l-content', '.playControls__elements']
/** SoundCloud builds its page a moment after it loads. */
const PATIENCE = 10_000

function update(): void {
  const ready = PARTS.every((part) => document.querySelector(part))
  document.documentElement.classList.toggle('serpents-music', ready || performance.now() < PATIENCE)
  if (!ready) return
  if (!side.isConnected) {
    // An older one is left if the browser updated while the page was open.
    document.querySelector('.serpents-side')?.remove()
    document.body.append(side)
  }
  markCurrent()
}

update()
setInterval(update, 500)
