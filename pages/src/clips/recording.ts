/**
 * What the recorder in the player's worker hands to the page. Times are in
 * seconds and count like `currentTime` of the video that the player shows.
 */

/** A piece of video or sound, exactly as the player got it. */
export interface Piece {
  time: number
  data: Uint8Array<ArrayBuffer>
}

/** Pieces that share a description, so until the picture quality changes. */
export interface Run {
  /** Such as `video/mp4;codecs="avc1.4D401E"`. */
  type: string
  /** The description: start of an MP4 file that makes the pieces readable. */
  init: Uint8Array<ArrayBuffer>
  /** What has to be added to the times inside the pieces. */
  offset: number
  pieces: Piece[]
  /** Whether the player skipped something right before this. */
  hole?: boolean
}

/** One list for each buffer of the player: picture and sound, or both in one. */
export type Recording = Run[][]

/** How much of a stream is remembered, in seconds. */
export const LENGTH = 60

/** Marks messages to the recorder, so the player never sees them. */
export const MESSAGE = 'serpents-clips'
export interface Message {
  /** "time" only tells where the viewer is, "take" also asks for the recording. */
  type: 'time' | 'take'
  time: number
}

/** Events on the page that ask the background script for something (see bridge.ts). */
export const LOAD_EDITOR = 'serpents-load-clip-editor'
export const SAVE_CLIP = 'serpents-save-clip'

/** A finished clip, as the `detail` of its event. */
export interface Clip {
  address: string
  name: string
}

export interface Handover {
  recording: Recording
  /** Where the viewer was in the recording. The clip ends there. */
  time: number
  /** Name for the file, without the ending. */
  name: string
  /** For a stream that is live, to get what happened before the recording. */
  channel?: string
  /** The browser's own one, without what other scripts on the page did to it. */
  fetch: typeof fetch
  stream: HTMLVideoElement
}

/** What the scripts on the page leave there for each other. */
export interface ClipPage {
  /** For an editor that is still loading. */
  serpentsClip?: Handover
  openSerpentsClip?: (handover: Handover) => void
}
