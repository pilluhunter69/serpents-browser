# How the parts fit together

Serpents Browser is Chromium with a small set of changes on top. Everything that
can live outside Chromium does, so most changes do not need a new compile.

```
patches/serpents   changes to Chromium's own code (window, tabs, colors, name)
overlay            files that replace Chromium's (icons)
pages              new tab page, side strip, settings page and background work
helper             small program for Discord, updates and downloads
installer          the window shown while the browser is being installed
test               tests that use the finished browser
assets             logos, fonts and pictures
build              scripts that put it all together
.github/workflows  the same, on GitHub's machines
```

## Patches

`patches/serpents/series` lists the patches in the order they are applied, after
those of ungoogled-chromium.

| Patch | What it does |
| --- | --- |
| `look` | Colors, floating tabs, the line under the open tab, address bar in the middle, compact mode |
| `sidebar` | Gives the side strip its place in the window |
| `pages` | Registers the built-in pages and the Discord helper, and lets the pages change settings |
| `branding` | Name, file details and registration with Windows |
| `defaults` | Memory saver, passwords, forms, downloads, adding extensions |
| `extensions` | Extensions update themselves |
| `search` | Google as the default search engine |

## Built-in pages

The pages are a Chromium extension that is part of the browser. Its manifest is in
`chrome/browser/extensions/serpents_extension.h` (in the `pages` patch) and its
files are in the folder `resources/serpents` next to the browser.

- **Settings** are in `pages/src/lib/settings.ts`. Every page and the background
  script see a change right away. Settings of Chromium itself go through
  `pages/src/lib/chromium.ts`.
- **The side strip** is `sidebar.html`. The window reads its width from the title
  of the page, for example `width:48`.
- **The background script** switches the tracker list, counts what was blocked,
  tells Discord about the open tab and looks for updates. The browser stops it
  when there is nothing to do.
- **Theme, accent and compact mode** are three settings of the browser
  (`serpents.shade`, `serpents.accent`, `serpents.compact`). The background script
  sets them, and `chrome/browser/ui/serpents_look.cc` applies them to the window.

## Protection against scams

All of it is in `pages/src/protection`, with an overview in `index.ts`.

- **Known scam sites and imitated addresses** never open. The browser follows rules
  for these by itself ([declarativeNetRequest](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest)),
  so nothing is sent to the site and no script has to run. `build.mjs` makes the
  rules for addresses from the patterns in `addresses.ts`; those for the list are
  added when it has been downloaded.
- **Well-known sites** are in `config/known-sites.txt`. They are never checked.
- **Other sites** get a small script, `src/check`, that tells what a page looks
  like. `page.ts` decides whether that is a fake login page.
- **Downloads** wait while `question.html` asks about them.
- **Private windows** have a background script of their own, which only does this.

`test/protection.test.mjs` tries all of it with pretend sites.

## Twitch

`pages/src/background/sites.ts` runs up to five scripts on Twitch, depending on the
settings:

- **`twitch-ads.js`** is `pages/vendor/twitch-ads/vaft.user.js`, the work of others. The
  README next to it says how to update it.
- **`clips.js`** (`src/clips/player.ts`) puts the clip button on the player. Twitch plays
  its streams in a worker, so this script also puts a recorder in front of the worker's own
  code (`recorder.ts`). The recorder keeps a copy of the last pieces of video and sound that
  the player hands to the browser.
- **`clips-bridge.js`** (`bridge.ts`) passes on two wishes to the background script: loading
  the editor, and saving a finished clip.
- **`live.js`** (`src/live`) lets Twitch's player skip to what is live after a stutter. The
  player can do that itself, but Twitch leaves it off. Because it would make a bad connection
  worse, the script decides when to skip.
- **`guest.js`** (`src/guest`) looks for Twitch's notices about a ban. Where they are, it puts
  in Twitch's own chat and player, in frames with the attribute
  [credentialless](https://developer.mozilla.org/en-US/docs/Web/Security/IFrame_credentialless).
  Those have no cookies, so Twitch treats them like a visitor without an account.

The editor (`src/clips/editor`) only loads when somebody presses the button. A clip is cut
out without touching picture and sound, so it takes a moment and starts at a complete
picture. Only if the quality of the stream changed in between, or for the smaller file, the
picture is made again.

If the recording is shorter than a minute or the player skipped something, `earlier.ts` gets
the rest from the saved broadcast. The pictures in there are the same ones that the player
got, only with another clock. So it looks for the first picture there that was recorded in
one go with the rest, and puts everything before it in front of the recording.

`test/clips.test.mjs`, `test/live.test.mjs` and `test/guest.test.mjs` try this with a pretend Twitch,
`test/twitch.mjs` with the real one.

## Downloads of videos

The button on YouTube (`pages/src/downloads/button.ts`) and the right-click menu open
`download.html`. That window starts the helper, which runs yt-dlp and tells how far it is
(`helper/download.go`). If yt-dlp is missing, the helper installs it with winget. Closing the
window stops the download.

`test/downloads.test.mjs` tries this with a pretend yt-dlp, `test/download.mjs` with the real
one on Windows.

## Updates

`pages/src/background/updates.ts` asks GitHub once a day for the newest release. If it is
newer, the helper (`helper/update.go`) downloads the installer, checks its SHA-256 checksum
and starts it: with `/background` after the browser was closed, or with `/update` when
somebody pressed the button. Then the installer closes the browser and opens it again with
the same tabs. The helper only accepts files from the releases of this project.

## Discord

A page cannot reach the Discord app, so the browser starts `serpents-helper`, a
[native messaging host](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging).
`pages/src/lib/discord.ts` decides what to show and the helper delivers it. Private
windows are never described.
