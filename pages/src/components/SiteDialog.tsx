import { useEffect, useId, useRef, useState } from 'preact/hooks'
import type { Site } from '../lib/settings'
import { hostOf, toUrl } from '../lib/sites'

interface Props {
  /** The site to change, or null to add a new one. */
  site: Site | null
  title: string
  onSave: (site: Site) => void
  onRemove?: () => void
  onClose: () => void
}

/** Asks for the name and address of a website. */
export function SiteDialog({ site, title, onSave, onRemove, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(site?.title ?? '')
  const [address, setAddress] = useState(site?.url ?? '')
  const [wrong, setWrong] = useState(false)
  const id = useId()

  useEffect(() => dialog.current?.showModal(), [])

  const save = (event: Event): void => {
    event.preventDefault()
    const url = toUrl(address)
    if (!url) return setWrong(true)
    onSave({ title: name.trim() || hostOf(url), url })
    dialog.current?.close()
  }

  return (
    <dialog class="dialog" ref={dialog} aria-labelledby={`${id}-title`} onClose={onClose} onClick={(event) => event.target === dialog.current && dialog.current?.close()}>
      <form onSubmit={save} noValidate>
        <h2 id={`${id}-title`}>{title}</h2>
        <label for={`${id}-url`}>Address</label>
        <input
          id={`${id}-url`}
          class="input"
          value={address}
          placeholder="example.com"
          spellcheck={false}
          autoFocus
          aria-invalid={wrong}
          aria-describedby={wrong ? `${id}-error` : undefined}
          onInput={(event) => {
            setAddress(event.currentTarget.value)
            setWrong(false)
          }}
        />
        {wrong && (
          <p class="error" id={`${id}-error`}>
            Enter a web address, for example discord.com
          </p>
        )}
        <label for={`${id}-name`}>Name</label>
        <input id={`${id}-name`} class="input" value={name} placeholder={hostOf(toUrl(address) ?? '') || 'Example'} onInput={(event) => setName(event.currentTarget.value)} />
        <footer>
          {site && onRemove && (
            <button
              type="button"
              class="btn plain"
              onClick={() => {
                onRemove()
                dialog.current?.close()
              }}
            >
              Remove
            </button>
          )}
          <span class="grow" />
          <button type="button" class="btn" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" class="btn primary">
            Save
          </button>
        </footer>
      </form>
    </dialog>
  )
}
