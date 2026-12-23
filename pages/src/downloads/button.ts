/** Runs on YouTube. Puts a download button on the player, next to the one for full screen. */
import { DOWNLOAD_PAGE } from './message'

const LABEL = 'Download this video'

function addButton(controls: Element): void {
  const host = document.createElement('span')
  host.dataset.serpents = 'download'
  // YouTube has rules for everything inside its player.
  host.style.cssText = 'all: initial; display: inline-flex; height: 100%; align-items: center; vertical-align: top;'
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `
    <style>
      button {
        display: grid; place-items: center; width: 44px; height: 100%; min-height: 36px; padding: 0; border: 0;
        background: none; color: #fff; cursor: pointer; opacity: .9;
      }
      button:hover { opacity: 1; }
      button:focus-visible { outline: 2px solid #fff; outline-offset: -4px; }
      svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    </style>
    <button type="button" title="${LABEL}" aria-label="${LABEL}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/></svg>
    </button>`
  root.querySelector('button')!.addEventListener('click', (event) => {
    event.stopPropagation()
    void chrome.runtime.sendMessage({ type: DOWNLOAD_PAGE })
  })
  controls.prepend(host)
}

// The player appears late, and YouTube builds it anew now and then.
setInterval(() => {
  const controls = document.querySelector('#movie_player .ytp-right-controls')
  if (controls && !controls.querySelector('[data-serpents]')) addButton(controls)
}, 1000)
