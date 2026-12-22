import { useEffect, useState } from 'preact/hooks'

const twelveHours = Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12
const date = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

/** The time in the Serpents lettering. Wakes up once a minute, and only while the tab is visible. */
export function Clock() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    let timer = 0
    const tick = (): void => {
      clearTimeout(timer)
      if (document.hidden) return
      setNow(new Date())
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 20)
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])

  const hours = twelveHours ? now.getHours() % 12 || 12 : String(now.getHours()).padStart(2, '0')
  return (
    <time class="clock" dateTime={now.toISOString()}>
      <strong>
        {hours}:{String(now.getMinutes()).padStart(2, '0')}
      </strong>
      {date.format(now)}
    </time>
  )
}
