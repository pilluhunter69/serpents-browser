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
- Blocks ads on Twitch, and adds an ad blocker for all other sites with one click
- Clip button on Twitch that saves the last minute of a stream as a video, even right after you joined
- Twitch streams that are live again after a stutter
- Chat and streams of Twitch channels that banned you, to watch and read
- Download button on YouTube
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

The browser updates itself: it looks for a new version every day and installs it when you
close the browser. To have it right away, press **Update to version ...** on the new tab
page. Bookmarks, passwords, settings and background pictures stay. **Settings > About** has
a switch for this.

To remove it, use **Settings > Apps > Installed apps** in Windows.

Your profile is in `%LOCALAPPDATA%\Serpents Browser\User Data`.

## Good to know

- There is no Google sync. Import bookmarks and passwords with
  **Settings > Import**. Passwords stay on your computer.
- Netflix and other services with strong copy protection may refuse to play or
  only play in lower quality.

## How safe is it?

Pages are shown by Chromium, with the same sandbox and protections as in Chrome. The
changes to it are in `patches/serpents`. Three things are different from Chrome:

- **Security fixes come later.** Chrome gets them about once a week. Here they need a new
  version, which appears after ungoogled-chromium has it. If there is none for more than
  two weeks, use another browser until there is.
- **Nobody has reviewed the changes.** No security expert has checked the code of this
  project.
- **The installer has no signature**, so Windows cannot tell who made it. Only take it from
  this project.

For your bank and your main mail account, a browser with a security team behind it is the
better choice.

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

## Ads and videos

All of this is in **Settings > Ads and videos**.

- **YouTube and other sites:** the button adds
  [uBlock Origin Lite](https://github.com/uBlockOrigin/uBOL-home) from the Chrome Web
  Store. It is also in the welcome window. The store keeps it up to date.
- **Twitch:** ads are part of the stream there, so the browser gets the stream from Twitch
  again without them. While an ad would run, the picture can be less sharp, and a small
  notice says *Blocking ads*. Twitch works against this, so ads can come back until the
  next version of the browser.
- **Staying live:** after a stutter, Twitch's player goes on where it stopped and stays that
  far behind. In this browser it goes on with what is live by then. If a stream stutters a
  lot, it first waits until that gets better.
- **Clips:** the scissors on the player open the last 60 seconds of the stream. Drag the
  ends, then save it. If you joined less than a minute ago or missed something because of a
  stutter, the rest comes from the broadcast that Twitch saves while the stream runs. That
  takes up to ten seconds, and some streamers do not let Twitch save theirs. The file has
  the quality of the stream. If it gets bigger than the 20 MB that Discord takes without
  Nitro, there is also a smaller one. A clip is a video on your computer and not a link on
  Twitch, so it also works where the streamer switched clips off.
- **Channels that banned you:** Twitch hides the chat of such a channel, and its stream too
  if the streamer wants that. People without an account still see both, so the browser
  shows them to you the same way, without your login. You cannot write there. Twitch's
  button to ask for an unban stays below the chat.
- **Downloads:** the arrow on the YouTube player saves a video as MP4 or its sound as MP3.
  The right-click menu of links to videos has it too. [yt-dlp](https://github.com/yt-dlp/yt-dlp)
  does the work. It is not part of the browser, which offers to install it with winget the
  first time. YouTube does not allow downloads without permission, so only save what you
  are allowed to.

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
| Ad blocker for Twitch | `pages/vendor/twitch-ads` |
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
The ad blocker for Twitch is [TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions)
(MIT, in `pages/vendor`), and clips are cut with
[Mediabunny](https://github.com/Vanilagy/mediabunny) (MPL 2.0).
Logos and the name belong to the Serpents.
