# Ad blocker for Twitch

`vaft.user.js` is from [TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions)
(version 68.5.144, commit `93d5c2b`, 18 December 2026), without any change.
`build.mjs` copies it to `twitch-ads.js`, and `src/background/twitch.ts` runs it on Twitch.

Twitch changes its player often. When ads come back, take the newest file from there.
The script runs with the viewer's Twitch account, so **read what changed first**: it must
only talk to `gql.twitch.tv` and `usher.ttvnw.net`, and must not load other scripts. That
is also why the browser does not download new versions by itself.
