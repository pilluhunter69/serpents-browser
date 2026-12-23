import { openDialog } from '../lib/dialog'

/** What the window for a download needs to know; the address of its page has these values. */
export interface Wanted {
  address: string
  title: string
}

/** Titles of pages have more than the name of the video: "(3) Name - YouTube". */
export const nameOf = (title: string): string => title.replace(/^\(\d+\) /, '').replace(/ - (YouTube|Twitch)$/, '')

export function openDownload(address: string, title = ''): Promise<void> {
  const wanted: Wanted = { address, title: nameOf(title) }
  return openDialog(`download.html?${new URLSearchParams({ ...wanted })}`, 480, 380)
}
