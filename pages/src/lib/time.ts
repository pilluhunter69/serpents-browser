/** In the way this computer writes the time. */
const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' })

/** "today", "yesterday" or "on 20 December". */
export function day(when: number): string {
  const start = new Date().setHours(0, 0, 0, 0)
  if (when >= start) return 'today'
  return when >= start - 24 * 60 * 60 * 1000 ? 'yesterday' : `on ${date.format(when)}`
}

/** "today at 14:57" */
export const moment = (when: number): string => `${day(when)} at ${time.format(when)}`
