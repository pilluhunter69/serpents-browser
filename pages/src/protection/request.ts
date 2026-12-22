/** What the pages of the browser can ask the background script to do. */
export type Request =
  | { type: 'open-anyway' | 'trust'; url: string }
  | { type: 'update-list' | 'clear-list' | 'clean-now' }
  | { type: 'download-answered'; id: number }
  /** Background scripts stop after half a minute without work. This keeps one waiting for an answer. */
  | { type: 'stay-awake' }

export const REQUESTS: Request['type'][] = ['open-anyway', 'trust', 'update-list', 'clear-list', 'clean-now', 'download-answered', 'stay-awake']

/** Returns null when it did not work. */
export async function request<T = unknown>(message: Request): Promise<{ result: T } | null> {
  const reply = (await chrome.runtime.sendMessage(message)) as { ok: boolean; result: T }
  return reply.ok ? reply : null
}
