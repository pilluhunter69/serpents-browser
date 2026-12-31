/**
 * Keeps live streams on Twitch live. After a stutter, Twitch's player goes on
 * where it stopped and stays that far behind, often for good. If it is only a
 * few seconds, this lets it play a bit faster, so nothing gets lost. If it is
 * more, it skips ahead.
 */
const LOOK_EVERY = 250
/** Long enough to see some pieces arrive. They have up to two seconds each. */
const LOOK_BACK = 6000
const LONGEST_PIECE = 2
/** Seconds that have to be left when the next piece arrives. */
const SPARE = 1
/** More seconds than this are skipped. */
const SKIP = 5
/** The sound keeps its pitch, so this is hard to notice. */
const FASTER = 1.08
/** After every stutter it stays a second further behind for a while, so that it does not stutter all the time. */
const MOST_CARE = 3
const CALM = 60_000

interface Look {
  at: number
  /** Where the loaded part of the stream ends. */
  end: number
  /** How many seconds of it are left. */
  ahead: number
}

class Follower {
  private looks: Look[] = []
  private faster = false
  private care = 0
  private calmSince = 0

  constructor(private readonly video: HTMLVideoElement) {
    video.addEventListener('waiting', () => {
      // Skipping ahead waits for a moment too, and so does the start.
      if (video.seeking || this.looks.length < 2) return
      this.care = Math.min(MOST_CARE, this.care + 1)
      this.calmSince = performance.now()
    })
  }

  look(): void {
    const { video } = this
    const { buffered, currentTime } = video
    // Recordings and clips have an end.
    if (video.duration !== Infinity || video.paused || video.seeking || !buffered.length) return this.forget()
    const at = performance.now()
    const end = buffered.end(buffered.length - 1)
    this.looks.push({ at, end, ahead: end - currentTime })
    if (at - this.looks[0]!.at < LOOK_BACK) return
    while (at - this.looks[1]!.at >= LOOK_BACK) this.looks.shift()
    if (this.care && at - this.calmSince > CALM) {
      this.care--
      this.calmSince = at
    }
    const piece = Math.max(...this.looks.slice(1).map((look, i) => look.end - this.looks[i]!.end))
    const least = Math.min(...this.looks.map(({ ahead }) => ahead))
    this.catchUp(least - Math.min(piece, LONGEST_PIECE) - SPARE - this.care)
  }

  /** Twitch sets the speed too, so this says it again every time. */
  private catchUp(late: number): void {
    if (late > SKIP) {
      this.video.currentTime += late
      this.forget()
    } else if (late > (this.faster ? 0.1 : 0.7)) {
      this.faster = true
      this.video.playbackRate = FASTER
    } else if (this.faster) {
      this.forget()
    }
  }

  private forget(): void {
    this.looks = []
    if (this.faster) this.video.playbackRate = 1
    this.faster = false
  }
}

const followers = new WeakMap<HTMLVideoElement, Follower>()

setInterval(() => {
  for (const video of document.querySelectorAll('video')) {
    let follower = followers.get(video)
    if (!follower) followers.set(video, (follower = new Follower(video)))
    follower.look()
  }
}, LOOK_EVERY)
