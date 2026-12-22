/** Answers the button on the Chrome Web Store (see ../webstore). */
const STORE = 'https://chromewebstore.google.com/*'

async function isInstalled(id: string): Promise<boolean> {
  try {
    await chrome.management.get(id)
    return true
  } catch {
    return false
  }
}

async function tellStorePages(): Promise<void> {
  for (const { id } of await chrome.tabs.query({ url: STORE })) {
    // A page that is still loading asks by itself when it is ready.
    if (id !== undefined) chrome.tabs.sendMessage(id, { type: 'extensions-changed' }).catch(() => undefined)
  }
}

export function serveWebstoreButton(): void {
  chrome.runtime.onMessage.addListener((message: { type?: string; id?: string }, _sender, reply) => {
    if (message.type !== 'extension-state' || !message.id) return false
    void isInstalled(message.id).then((installed) => reply({ installed }))
    return true
  })
  chrome.management.onInstalled.addListener(() => void tellStorePages())
  chrome.management.onUninstalled.addListener(() => void tellStorePages())
}
