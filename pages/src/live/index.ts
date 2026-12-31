/**
 * Runs on Twitch before the page itself. After a stutter, Twitch's player goes on
 * where it stopped, so from then on it is that far behind. It also knows how to go
 * on with what is live by then, but Twitch leaves that off. This turns it on.
 *
 * On a bad connection that would go on and on, because what is live is never loaded
 * ahead. So after a stutter the stream has to run for a while before it can skip again.
 */

/** What a player says to its engine, which runs in a worker. */
interface Order {
  /** The number of the player. */
  id: number
  funcName: string
  args?: unknown[]
}

/** How long a stream has to run without a stutter, in milliseconds. It doubles if that was not enough. */
const CALM = 30_000
const MOST_CALM = 16 * 60_000

class Stream {
  private skips = true
  private behind = false
  private calm = CALM
  private timer = 0

  constructor(private readonly tell: (funcName: string, ...args: unknown[]) => void) {
    tell('setRebufferToLive', true)
  }

  /** There is nothing left to play. If it may skip, the engine is about to do it. */
  stutter(): void {
    this.stop()
    if (this.skips) {
      this.allow(false)
    } else {
      this.behind = true
      this.calm = Math.min(this.calm * 2, MOST_CALM)
    }
  }

  play(): void {
    this.stop()
    if (!this.skips) this.timer = window.setTimeout(() => this.goLive(), this.calm)
  }

  /** After a break by the viewer, the player goes on with what is live anyway. */
  pause(): void {
    this.stop()
    this.behind = false
  }

  stop(): void {
    clearTimeout(this.timer)
  }

  private allow(skips: boolean): void {
    this.skips = skips
    this.tell('setRebufferToLive', skips)
  }

  private goLive(): void {
    this.allow(true)
    if (this.behind) {
      this.behind = false
      // Told that there is nothing left to play, the engine skips.
      this.tell('onClientSinkBuffering')
      this.allow(false)
    } else {
      this.calm = CALM
    }
  }
}

const engines = new WeakMap<Worker, Map<number, Stream>>()
const { postMessage: send } = Worker.prototype

function follow(engine: Worker, { id, funcName, args }: Order): void {
  if (!engines.has(engine)) engines.set(engine, new Map())
  const streams = engines.get(engine)!
  const stream = streams.get(id)
  if (funcName === 'onClientSinkBuffering') stream?.stutter()
  else if (funcName === 'onClientSinkPlaying') stream?.play()
  else if (funcName === 'pause') stream?.pause()
  else if (funcName === 'load') {
    stream?.stop()
    // Recordings would start again from the beginning instead.
    if (String(args?.[0]).includes('/channel/hls/')) streams.set(id, new Stream((funcName, ...args) => { (window as { note?: (text: string) => void }).note?.(`!!! ${funcName} ${args}`); send.call(engine, { id, funcName, args }) }))
    else if (stream) {
      streams.delete(id)
      send.call(engine, { id, funcName: 'setRebufferToLive', args: [false] })
    }
  }
}

Worker.prototype.postMessage = function (order?: Partial<Order>, ...rest: []) {
  send.call(this, order, ...rest)
  if (order?.funcName) follow(this, order as Order)
}
