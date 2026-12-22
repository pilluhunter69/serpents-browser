/**
 * Pictures behind the new tab page: the ones that ship with the browser
 * (backgrounds/index.json), the ones an earlier version came with, and the ones
 * the user added. The last two are kept in IndexedDB.
 */
export interface Background {
  id: string
  name: string
  url: string
  own: boolean
  /** Set when the picture already shows the name: size of the picture and where the text is, in pixels. */
  title: { width: number; height: number; left: number; right: number; bottom: number } | null
}

interface Shipped {
  file: string
  name: string
  title: Background['title']
  /** Set on copies from an earlier version. */
  data?: Blob
}

/** The two parts of the database, and what is in them. */
interface Stores {
  pictures: { name: string; data: Blob }
  kept: Required<Shipped> & { position: number }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('serpents', 2)
    request.onupgradeneeded = () => {
      for (const name of ['pictures', 'kept']) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(name: keyof Stores, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const request = action(db.transaction(name, mode).objectStore(name))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

/** Every version has the drawing of scales. Photos can be missing in the next one. */
const isDrawing = ({ file }: Shipped): boolean => file.endsWith('.svg')

const shippedUrl = ({ file }: Shipped): string => `/backgrounds/${encodeURIComponent(file)}`

const readShipped = async (): Promise<Shipped[]> => (await fetch('/backgrounds/index.json')).json()

const shippedBackground = (picture: Shipped): Background => ({
  id: `file:${picture.file}`,
  name: picture.name,
  url: picture.data ? URL.createObjectURL(picture.data) : shippedUrl(picture),
  own: false,
  title: picture.title
})

/** Pictures an earlier version came with and this one does not have, in their old order. */
async function readKept(shipped: Shipped[]): Promise<Shipped[]> {
  const kept = await run('kept', 'readonly', (store) => store.getAll() as IDBRequest<Stores['kept'][]>)
  return kept.filter(({ file }) => !shipped.some((picture) => picture.file === file)).sort((a, b) => a.position - b.position)
}

/**
 * Copies the photos of this version. The versions on the internet come without
 * them, and nobody should lose their background because of an update.
 */
export async function keepShippedBackgrounds(): Promise<void> {
  const shipped = await readShipped()
  const names = shipped.map(({ file }) => file).join()
  if ((await chrome.storage.local.get('keptBackgrounds')).keptBackgrounds === names) return
  for (const [position, picture] of shipped.entries()) {
    if (isDrawing(picture)) continue
    const data = await (await fetch(shippedUrl(picture))).blob()
    await run('kept', 'readwrite', (store) => store.put({ ...picture, position, data } satisfies Stores['kept'], picture.file))
  }
  await chrome.storage.local.set({ keptBackgrounds: names })
}

export async function listBackgrounds(): Promise<Background[]> {
  const shipped = await readShipped()
  const keys = (await run('pictures', 'readonly', (store) => store.getAllKeys())) as string[]
  const own = await Promise.all(keys.map((key) => findBackground(`own:${key}`)))
  return [...[...(await readKept(shipped)), ...shipped].map(shippedBackground), ...own.filter((picture) => picture !== null)]
}

/** The chosen picture, without loading all the others. Null stands for the first one. */
export async function findBackground(id: string | null): Promise<Background | null> {
  if (id === '') return null
  if (id?.startsWith('own:')) {
    const picture = await run('pictures', 'readonly', (store) => store.get(id.slice(4)) as IDBRequest<Stores['pictures'] | undefined>)
    return picture ? { id, name: picture.name, url: URL.createObjectURL(picture.data), own: true, title: null } : null
  }
  const isChosen = (picture: Shipped): boolean => (id === null ? !isDrawing(picture) : id === `file:${picture.file}`)
  const shipped = await readShipped()
  const picture = shipped.find(isChosen) ?? (await readKept(shipped)).find(isChosen) ?? shipped[0]
  return picture ? shippedBackground(picture) : null
}

export async function addBackground(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Not a picture')
  const key = crypto.randomUUID()
  await run('pictures', 'readwrite', (store) => store.put({ name: file.name.replace(/\.\w+$/, ''), data: file } satisfies Stores['pictures'], key))
  return `own:${key}`
}

export async function removeBackground(id: string): Promise<void> {
  await run('pictures', 'readwrite', (store) => store.delete(id.replace(/^own:/, '')))
}
