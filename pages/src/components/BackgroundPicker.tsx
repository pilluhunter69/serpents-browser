import { useEffect, useRef, useState } from 'preact/hooks'
import { addBackground, listBackgrounds, removeBackground, type Background } from '../lib/backgrounds'
import { updateSettings, type Settings } from '../lib/settings'
import { Icon } from './Icon'

/** Thumbnails of all new tab pictures, with a way to add your own. */
export function BackgroundPicker({ settings }: { settings: Settings['newTab'] }) {
  const [pictures, setPictures] = useState<Background[]>([])
  const [failed, setFailed] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const reload = (): Promise<void> => listBackgrounds().then(setPictures)
  useEffect(() => void reload(), [])

  const chosen = settings.background ?? pictures.find((picture) => !picture.own)?.id ?? ''
  const choose = (background: string): void => void updateSettings({ newTab: { background } })

  const add = async (file: File | undefined): Promise<void> => {
    if (!file) return
    try {
      const id = await addBackground(file)
      setFailed(false)
      await reload()
      choose(id)
    } catch {
      setFailed(true)
    }
  }

  const remove = async (picture: Background): Promise<void> => {
    if (chosen === picture.id) await updateSettings({ newTab: { background: null } })
    await removeBackground(picture.id)
    await reload()
  }

  return (
    <div
      class="pictures"
      role="radiogroup"
      aria-label="Background"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        void add(event.dataTransfer?.files[0])
      }}
    >
      {pictures.map((picture) => (
        <span class="picture" key={picture.id}>
          <button role="radio" aria-checked={chosen === picture.id} title={picture.name} aria-label={picture.name} onClick={() => choose(picture.id)}>
            <img src={picture.url} alt="" loading="lazy" decoding="async" draggable={false} />
          </button>
          {picture.own && (
            <button class="picture-remove" title={`Remove ${picture.name}`} aria-label={`Remove ${picture.name}`} onClick={() => void remove(picture)}>
              <Icon name="close" size={14} />
            </button>
          )}
        </span>
      ))}
      <span class="picture">
        <button role="radio" aria-checked={chosen === ''} onClick={() => choose('')}>
          Plain
        </button>
      </span>
      <span class="picture">
        <button onClick={() => input.current?.click()}>
          <Icon name="plus" size={18} /> Add picture
        </button>
      </span>
      <input ref={input} type="file" accept="image/*" hidden onChange={(event) => void add(event.currentTarget.files?.[0]).then(() => input.current && (input.current.value = ''))} />
      {failed && <p class="error">That file could not be added. Choose a JPG, PNG, WebP or GIF picture.</p>}
    </div>
  )
}
