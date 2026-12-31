/**
 * Runs on Twitch before the page itself. After a stutter, Twitch's player goes on
 * where it stopped, so from then on it is that far behind. Its engine can also skip
 * to what is live by then, but Twitch leaves that off. This turns it on.
 *
 * Right behind what is live there is hardly anything loaded ahead. On a bad connection
 * the stream would stutter again and again there, so it only skips after a calm while.
 */

/** What a player says to its engine, which runs in a worker. */
interface Order {
  /** The number of the player. */
  id: number
  funcName: string
  args?: unknown[]
}

/** How long a stream has to play without a stutter, in milliseconds. It doubles when that was not enough. */
const CALM = 30_000
const MOST_CALM = 240_000

class Stream {
  /** Whether the engine skips at the next stutter. */
  private skips = false
  /** Whether it went on where it stopped. */
  private behind = false
  private calm = CALM
  private timer = 0

  constructor(private readonly tell: (funcName: string, ...args: unknown[]) => void) {
    this.allow(true)
  }

  /** There is nothing left to play. */
  stutter(): void {
    this.stop()
    if (this.skips) return this.allow(false)
    // It was too early to skip.
    if (!this.behind) this.calm = Math.min(this.calm * 2, MOST_CALM)
    this.behind = true
  }

  play(): void {
    this.stop()
    if (!this.skips) this.timer = window.setTimeout(() => this.goOn(), this.calm)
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

  /** It was calm for long enough. */
  private goOn(): void {
    this.allow(true)
    if (this.behind) {
      this.behind = false
      // The engine skips when it hears that there is nothing left to play.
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
  const tell = (funcName: string, ...args: unknown[]): void => { (window as { note?: (text: string) => void }).note?.(`!!! ${funcName} ${args}`); send.call(engine, { id, funcName, args }) }
  if (funcName === 'onClientSinkBuffering') stream?.stutter()
  else if (funcName === 'onClientSinkPlaying') stream?.play()
  else if (funcName === 'pause') stream?.pause()
  else if (funcName === 'load') {
    stream?.stop()
    // Recordings would start again from the beginning instead.
    if (String(args?.[0]).includes('/channel/hls/')) streams.set(id, new Stream(tell))
    else if (streams.delete(id)) tell('setRebufferToLive', false)
  }
}

Worker.prototype.postMessage = function (order?: Partial<Order>, ...rest: []) {
  send.call(this, order, ...rest)
  if (order?.funcName) follow(this, order as Order)
}
