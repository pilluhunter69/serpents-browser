import { Toggle } from '../../components/controls'
import { LENGTH } from '../../clips/recording'
import { updateSettings, type Settings } from '../../lib/settings'
import { AdBlocker } from '../AdBlocker'

export function AdsAndClips({ settings: { twitch } }: { settings: Settings }) {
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
    </>
  )
}
