# Serpents Browser

A dark, light-weight browser for the Serpents, built from the source code of
Chromium. It runs the same websites and extensions as Chrome.

**What is different from Chromium**

- Tabs that float as rounded shapes, with a line that slides to the open one
- Address bar in the middle of the window
- Strip of icons along the side: your sites, bookmarks, history and downloads
- New tab page with a background picture, clock, count of blocked trackers,
  favorites and recently visited sites
- Black and gray everywhere, with a theme, accent color and compact mode in settings
- Discord Rich Presence, with a button to join the server
- Blocks requests to well-known trackers, and does not report to Google
- Warns about scam sites, fake addresses and fake login pages, and asks before it
  downloads programs from unknown sites
- Saves memory by putting unused tabs to sleep

It is based on [ungoogled-chromium](https://github.com/ungoogled-software/ungoogled-chromium).

## Install

Download `Serpents-Browser-Setup.exe` from the
[newest release](https://github.com/pilluhunter69/serpents-browser/releases/latest)
and run it. It installs for your Windows user only and needs no administrator.

Windows may say that it protected your PC, because the installer has no paid
signature. Choose **More info**, then **Run anyway**.

To update, run a newer installer. The browser may stay open: the installer closes it and
opens it again with the same tabs. Bookmarks, passwords, settings and background pictures
stay. The browser tells you when there is a newer version.

To remove it, use **Settings > Apps > Installed apps** in Windows.

Your profile is in `%LOCALAPPDATA%\Serpents Browser\User Data`.

## Good to know

- There is no Google sync. Import bookmarks and passwords with
  **Settings > Import**. Passwords stay on your computer.
- Netflix and other services with strong copy protection may refuse to play or
  only play in lower quality.

## Protection against scams

Fake Roblox, Discord and Steam pages steal accounts, so the browser looks out for
them. Everything is decided on your computer, and nobody is told which sites you open.

| Site | What happens |
| --- | --- |
| Well-known, for example YouTube | Opens right away, without a check |
| On the list of known scam sites | Does not open. The list has more than 100,000 sites and is downloaded every day |
| Address that imitates another one, such as `rob1ox` or `roblox.com.example` | Does not open |
| Page that pretends to be another site and asks for a password | A warning takes its place |
| Program or archive from an unknown site | The browser asks before it downloads it |

A warning can be passed with **Open anyway**. When you leave such a site, the browser
deletes what it saved. It also tells you when a site you opened earlier turns up on
the list. All of this can be switched off and tried out in **Settings > Security**.

No browser can recognize every scam. Take care with links from strangers, and never
paste code or run a program because somebody told you to.

## Discord Rich Presence

Works as soon as the Discord app is open on the same computer. The switch is in
the welcome window and in **Settings > Discord**.

- Friends see the names of well-known sites, for example *Browsing YouTube*. The
  list is `pages/public/config/discord-sites.json`. Other sites are only named if
  you turn that on.
- The invite to the server is a line in the status and also a button. Discord never
  shows people their own buttons, so you only see the line.
- Page titles are off by default, and private windows are never shown.

The name and the pictures belong to the Serpents' Discord application. To use
your own, create one on the
[Discord developer page](https://discord.com/developers/applications), add two
pictures named `serpents_logo` and `serpents_icon` under **Rich Presence > Art
Assets**, and put its Application ID into `pages/public/config/discord.json`.

## Change it

| What | Where |
| --- | --- |
| Logos and icons | `assets/logos`, then run `python3 build/make_icons.py` |
| Background pictures | Put them in `assets/backgrounds`. `build/make_scales.py` draws the one that is there |
| Texts for Discord | `pages/public/config` |
| Blocked trackers | `python3 build/update_trackers.py` gets the newest list |
| Names protected against imitation | `pages/public/config/protection.json` |
| Well-known sites | `python3 build/update_sites.py` gets the newest list |
| New tab, side strip and settings pages | `pages/src` |
| Tabs, toolbar and window | `patches/serpents` |

[docs/BUILD.md](docs/BUILD.md) explains how to build it, and
[docs/STRUCTURE.md](docs/STRUCTURE.md) how the parts fit together.

## License

The code in this repository is under the same BSD license as Chromium, see
[LICENSE](LICENSE). The Pirata One typeface is under the SIL Open Font License.
The tracker list comes from [EasyPrivacy](https://easylist.to) and is under
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The well-known sites
come from the [Chrome UX Report](https://developer.chrome.com/docs/crux) by Google, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and the public suffix list.
The browser downloads the list of scam sites from
[HaGeZi's DNS blocklists](https://github.com/hagezi/dns-blocklists) (GPL 3.0). It is not
part of this project.
Logos and the name belong to the Serpents.
