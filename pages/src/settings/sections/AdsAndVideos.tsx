import { Toggle } from '../../components/controls'
import { LENGTH } from '../../clips/recording'
import { updateSettings, type Settings } from '../../lib/settings'
import { AdBlocker } from '../AdBlocker'

export function AdsAndVideos({ settings: { twitch, youtube, soundcloud } }: { settings: Settings }) {
  return (
    <>
      <AdBlocker label="Block ads on YouTube and other sites" hint="Adds uBlock Origin Lite from the Chrome Web Store. It is free and keeps itself up to date." />
      <Toggle
        label="Block ads on Twitch"
        hint="Shows the stream without its ad breaks. The picture can be less sharp while an ad would run. Reload open Twitch tabs after a change."
        value={twitch.blockAds}
        onChange={(blockAds) => void updateSettings({ twitch: { blockAds } })}
      />
      <Toggle
        label="Clip button on Twitch"
        hint={`Saves up to ${LENGTH} seconds of a stream as a video on your computer. It also works where the streamer switched clips off. While a stream plays, this needs a bit more memory.`}
        value={twitch.clips}
        onChange={(clips) => void updateSettings({ twitch: { clips } })}
      />
      <Toggle
        label="Show Twitch channels that banned you"
        hint="Twitch hides the chat from people who are banned, and some channels hide the stream too. This shows both the way people without an account see them. You can watch and read, but not write."
        value={twitch.showBanned}
        onChange={(showBanned) => void updateSettings({ twitch: { showBanned } })}
      />
      <Toggle
        label="Download button on YouTube"
        hint="Saves a video as MP4, or only its sound as MP3. It is also in the right-click menu of links to videos. The first time, it offers to install yt-dlp, a free program that does the work."
        value={youtube.downloads}
        onChange={(downloads) => void updateSettings({ youtube: { downloads } })}
      />
      <Toggle
        label="Music player look on SoundCloud"
        hint="Shows SoundCloud with your library on the left, songs in lists and the controls in the middle at the bottom. It only changes the look, the songs and your account stay the same. Reload open SoundCloud tabs after a change."
        value={soundcloud.look}
        onChange={(look) => void updateSettings({ soundcloud: { look } })}
      />
    </>
  )
}
