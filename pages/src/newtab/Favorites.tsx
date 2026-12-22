import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../components/Icon'
import { SiteDialog } from '../components/SiteDialog'
import { SiteIcon } from '../components/SiteIcon'
import { updateSettings, type Site } from '../lib/settings'

const LIMIT = 9

/** The user's favorite sites. Drag to change the order. */
export function Favorites({ sites }: { sites: Site[] }) {
  const [order, setOrder] = useState(sites)
  const [dragged, setDragged] = useState<number | null>(null)
  /** Index of the site that is being changed; the length of the list means a new one. */
  const [editing, setEditing] = useState<number | null>(null)
  useEffect(() => setOrder(sites), [sites])

  const save = (next: Site[]): void => {
    setOrder(next)
    void updateSettings({ newTab: { sites: next } })
  }

  const moveTo = (target: number): void => {
    if (dragged === null || dragged === target) return
    const next = [...order]
    next.splice(target, 0, ...next.splice(dragged, 1))
    setOrder(next)
    setDragged(target)
  }

  return (
    <ul class="favorites" aria-label="Favorites">
      {order.map((site, index) => (
        <li
          key={site.url}
          class={dragged === index ? 'dragged' : ''}
          draggable
          onDragStart={(event) => {
            setDragged(index)
            event.dataTransfer?.setData('text/uri-list', site.url)
          }}
          onDragOver={(event) => {
            if (dragged === null) return
            event.preventDefault()
            moveTo(index)
          }}
          onDrop={(event) => event.preventDefault()}
          onDragEnd={() => {
            setDragged(null)
            save(order)
          }}
        >
          <a class="favorite" href={site.url} title={site.url} draggable={false}>
            <span class="tile line">
              <SiteIcon site={site} size={26} />
            </span>
            <span class="name">{site.title}</span>
          </a>
          <button class="edit" title={`Change ${site.title}`} aria-label={`Change ${site.title}`} onClick={() => setEditing(index)}>
            <Icon name="pencil" size={13} />
          </button>
        </li>
      ))}
      {order.length < LIMIT && (
        <li>
          <button class="favorite" onClick={() => setEditing(order.length)}>
            <span class="tile line add">
              <Icon name="plus" />
            </span>
            <span class="name">Add</span>
          </button>
        </li>
      )}
      {editing !== null && (
        <SiteDialog
          title={editing < order.length ? 'Change favorite' : 'Add favorite'}
          site={order[editing] ?? null}
          onSave={(site) => save(order.toSpliced(editing, 1, site))}
          onRemove={() => save(order.toSpliced(editing, 1))}
          onClose={() => setEditing(null)}
        />
      )}
    </ul>
  )
}
