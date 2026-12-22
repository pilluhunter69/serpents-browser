/**
 * Pictures behind the new tab page: the ones that ship with the browser
 * (backgrounds/index.json) and the ones the user added, kept in IndexedDB.
 */
export interface Background {
  id: string
  name: string
  url: string
  own: boolean
  /** Set when the picture already shows the name: size of the picture and where the text is, in pixels. */
  title: { width: number; height: number; left: number; right: number; bottom: number } | null
}

const STORE = 'pictures'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('serpents', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

export async function listBackgrounds(): Promise<Background[]> {
  const shipped = (await (await fetch('/backgrounds/index.json')).json()) as { file: string; name: string; title: Background['title'] }[]
  const keys = (await run('readonly', (store) => store.getAllKeys())) as string[]
  const own = await Promise.all(
    keys.map(async (key) => {
      const picture = await run('readonly', (store) => store.get(key) as IDBRequest<{ name: string; data: Blob }>)
      return { id: `own:${key}`, name: picture.name, url: URL.createObjectURL(picture.data), own: true, title: null }
    })
  )
  return [
    ...shipped.map(({ file, name, title }) => ({ id: `file:${file}`, name, url: `/backgrounds/${encodeURIComponent(file)}`, own: false, title })),
    ...own
  ]
}

/** The chosen picture, without loading all the others. */
export async function findBackground(id: string | null): Promise<Background | null> {
  if (id === '') return null
  if (id?.startsWith('own:')) {
    const picture = await run('readonly', (store) => store.get(id.slice(4)) as IDBRequest<{ name: string; data: Blob } | undefined>)
    return picture ? { id, name: picture.name, url: URL.createObjectURL(picture.data), own: true, title: null } : null
  }
  const shipped = (await (await fetch('/backgrounds/index.json')).json()) as { file: string; name: string; title: Background['title'] }[]
  const entry = id === null ? shipped[0] : shipped.find(({ file }) => `file:${file}` === id)
  return entry ? { id: `file:${entry.file}`, name: entry.name, url: `/backgrounds/${encodeURIComponent(entry.file)}`, own: false, title: entry.title } : null
}

export async function addBackground(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Not a picture')
  const key = crypto.randomUUID()
  await run('readwrite', (store) => store.put({ name: file.name.replace(/\.\w+$/, ''), data: file }, key))
  return `own:${key}`
}

export async function removeBackground(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id.replace(/^own:/, '')))
}
