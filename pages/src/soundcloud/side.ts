/** The list on the left. Its links are part of the page, so SoundCloud opens them itself and the music goes on. */
const ICONS = {
  home: '<path d="M4 11 12 4l8 7v9h-5.5v-6h-5v6H4z"/>',
  feed: '<path d="M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8"/><circle cx="6.5" cy="17.5" r="1.5"/>',
  heart: '<path d="M12 20S4 15.2 4 9.4A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.4C20 15.2 12 20 12 20z"/>',
  list: '<path d="M4 6h16M4 12h10M4 18h7M18 11v7"/><circle cx="16" cy="18" r="2"/>',
  disc: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/>',
  people: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>'
}

const links = (places: [address: string, icon: keyof typeof ICONS, name: string][]): string =>
  places.map(([address, icon, name]) => `<a href="${address}" title="${name}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>${name}</a>`).join('')

export const side = document.createElement('nav')
side.className = 'serpents-side'
side.ariaLabel = 'Music'
side.innerHTML = `
  ${links([
    ['/discover', 'home', 'Home'],
    ['/feed', 'feed', 'Feed']
  ])}
  <a class="serpents-library" href="/you/library">Your library</a>
  ${links([
    ['/you/likes', 'heart', 'Liked songs'],
    ['/you/sets', 'list', 'Playlists'],
    ['/you/albums', 'disc', 'Albums'],
    ['/you/following', 'people', 'Following'],
    ['/you/history', 'clock', 'Recently played']
  ])}`

export function markCurrent(): void {
  for (const link of side.querySelectorAll('a')) link.ariaCurrent = link.pathname === location.pathname ? 'page' : null
}
