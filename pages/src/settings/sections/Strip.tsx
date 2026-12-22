import { useState } from 'preact/hooks'
import { Icon } from '../../components/Icon'
import { SiteDialog } from '../../components/SiteDialog'
import { SiteIcon } from '../../components/SiteIcon'
import { Toggle } from '../../components/controls'
import { updateSettings, type Settings, type Site } from '../../lib/settings'
import { hostOf } from '../../lib/sites'

export function Strip({ settings: { sidebar } }: { settings: Settings }) {
  /** Index of the site that is being changed; the length of the list means a new one. */
  const [editing, setEditing] = useState<number | null>(null)
  const { sites } = sidebar
  const save = (next: Site[]): void => void updateSettings({ sidebar: { sites: next } })
  const remove = (index: number): void => save(sites.toSpliced(index, 1))

  return (
    <>
      <Toggle label="Show the side strip" hint="Icons for your sites, bookmarks, history and downloads next to every page." value={sidebar.enabled} onChange={(enabled) => void updateSettings({ sidebar: { enabled } })} />
      <ul class="site-list">
        {sites.map((site, index) => (
          <li key={site.url}>
            <SiteIcon site={site} size={22} />
            <span class="grow">
              {site.title}
              <small>{hostOf(site.url)}</small>
            </span>
            <button class="btn plain" title={`Change ${site.title}`} aria-label={`Change ${site.title}`} onClick={() => setEditing(index)}>
              <Icon name="pencil" size={18} />
            </button>
            <button class="btn plain" title={`Remove ${site.title}`} aria-label={`Remove ${site.title}`} onClick={() => remove(index)}>
              <Icon name="trash" size={18} />
            </button>
          </li>
        ))}
        {!sites.length && <li class="empty">No sites yet. Add the ones you open every day.</li>}
      </ul>
      <button class="btn" onClick={() => setEditing(sites.length)}>
        <Icon name="plus" size={18} /> Add site
      </button>
      <p class="note">Drag the icons in the strip to change their order. The plus in the strip adds the page you are on.</p>
      {editing !== null && (
        <SiteDialog
          title={editing < sites.length ? 'Change site' : 'Add site'}
          site={sites[editing] ?? null}
          onSave={(site) => save(sites.toSpliced(editing, 1, site))}
          onRemove={() => remove(editing)}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
