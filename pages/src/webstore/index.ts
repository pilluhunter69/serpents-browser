/**
 * Runs on the Chrome Web Store. The store only offers its own button in Google
 * Chrome, so this adds one that works here. The browser itself downloads the
 * extension from the store, checks it and asks before adding it.
 */
interface State {
  installed: boolean
}

const ID = /^\/detail\/(?:[^/]+\/)?([a-p]{32})(?:\/|$)/

const host = document.createElement('div')
const root = host.attachShadow({ mode: 'closed' })
root.innerHTML = `
  <style>
    :host { position: fixed; right: 24px; bottom: 24px; z-index: 2147483647; }
    button {
      display: flex; align-items: center; gap: 12px; height: 52px; padding: 0 22px 0 16px;
      border: 1px solid #2a2a2a; border-radius: 12px; background: #0b0b0b; color: #fff;
      box-shadow: 0 10px 40px rgba(0, 0, 0, .35); font: 600 15px 'Segoe UI', system-ui, sans-serif; cursor: pointer;
    }
    button:hover { background: #222; }
    button:disabled { color: #a8a8a8; cursor: default; }
    button:focus-visible { outline: 2px solid #a8a8a8; outline-offset: 2px; }
    img { width: 26px; height: 26px; }
  </style>
  <button><img alt=""><span></span></button>`
const button = root.querySelector('button')!
const label = root.querySelector('span')!
root.querySelector('img')!.src = chrome.runtime.getURL('icons/48.png')

const currentId = (): string | undefined => location.pathname.match(ID)?.[1]

async function update(): Promise<void> {
  const id = currentId()
  if (!id) return host.remove()
  const { installed } = (await chrome.runtime.sendMessage({ type: 'extension-state', id })) as State
  if (id !== currentId()) return
  button.disabled = installed
  label.textContent = installed ? 'Added to Serpents Browser' : 'Add to Serpents Browser'
  document.documentElement.append(host)
}

button.addEventListener('click', () => {
  const version = navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] ?? ''
  const request = new URLSearchParams({ response: 'redirect', prodversion: version, acceptformat: 'crx2,crx3', x: `id=${currentId()}&installsource=ondemand&uc` })
  location.href = `https://clients2.google.com/service/update2/crx?${request}`
})

// The store changes pages without loading them again.
;(window as unknown as { navigation: EventTarget }).navigation.addEventListener('currententrychange', () => void update())
chrome.runtime.onMessage.addListener((message: { type?: string }) => {
  if (message.type === 'extensions-changed') void update()
})
void update()
