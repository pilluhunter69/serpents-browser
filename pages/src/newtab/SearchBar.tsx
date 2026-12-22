import { useEffect, useRef, useState } from 'preact/hooks'
import { Icon } from '../components/Icon'
import { searchEngineName } from '../lib/chromium'
import { toUrl } from '../lib/sites'

/** Searches with the browser's default search engine, or opens the address that was typed. */
export function SearchBar() {
  const input = useRef<HTMLInputElement>(null)
  const [engine, setEngine] = useState('')
  useEffect(() => void searchEngineName().then(setEngine), [])

  const submit = (event: SubmitEvent): void => {
    event.preventDefault()
    const text = input.current?.value.trim() ?? ''
    if (!text) return
    const url = toUrl(text)
    if (url) location.href = url
    else void chrome.search.query({ text, disposition: 'CURRENT_TAB' })
  }

  return (
    <form class="search line" role="search" onSubmit={submit}>
      <Icon name="search" />
      <input ref={input} aria-label="Search or type an address" placeholder={engine && `Search ${engine} or type an address`} autocomplete="off" autocapitalize="off" spellcheck={false} />
    </form>
  )
}
