/**
 * Runs on pages of sites that the browser does not know, and tells the
 * background script what they look like. It does not decide anything and sends
 * nothing to the internet; see ../protection/page.ts for the decision.
 */
import type { PageFacts } from '../protection/page'

function hostsOf(selector: string, attribute: string): string[] {
  const addresses = [...document.querySelectorAll(selector)].map((element) => element.getAttribute(attribute) ?? '')
  return addresses.filter((address) => URL.canParse(address, location.href)).map((address) => new URL(address, location.href).hostname)
}

/** Looks for a box to paste the login cookie into, or a page that explains how to copy it. */
function asksForCookie(): boolean {
  const boxes = [...document.querySelectorAll('textarea, input:not([type]), input[type="text"], input[type="password"], input[type="file"]')]
  if (!boxes.length) return false
  const near = boxes.map((box) => `${box.getAttribute('placeholder')} ${box.getAttribute('name')} ${(box.closest('form') ?? box.parentElement)?.textContent?.slice(0, 2000)}`).join(' ')
  if (/roblosecurity/i.test(near)) return true
  const text = document.body?.innerText.slice(0, 100_000) ?? ''
  return /\broblox\b/i.test(text) && /copy as (powershell|curl|fetch)|\.har\b/i.test(text)
}

let told = ''

function tell(): void {
  const facts: PageFacts = {
    title: document.title,
    asksForPassword: document.querySelector('input[type="password"]') !== null,
    asksForCookie: asksForCookie(),
    claims: [...hostsOf('link[rel="canonical"]', 'href'), ...hostsOf('meta[property="og:url"]', 'content')],
    styles: hostsOf('link[rel="stylesheet"]', 'href')
  }
  const text = JSON.stringify(facts)
  if (text === told) return
  told = text
  void chrome.runtime.sendMessage({ type: 'page', facts })
}

tell()
addEventListener('load', tell)
// Some pages only show the login form later. Nobody can type a password without clicking the field first.
document.addEventListener('focusin', tell, true)
