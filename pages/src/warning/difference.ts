/**
 * Splits an address into the letters it shares with the real one and those that
 * are different, so that the trick in "roblox.com.am" or "rob1ox.com" can be seen.
 */
export function difference(fake: string, real: string): { text: string; same: boolean }[] {
  // Length of the longest shared sequence of letters for every pair of endings.
  const shared = Array.from({ length: fake.length + 1 }, () => new Array<number>(real.length + 1).fill(0))
  for (let i = fake.length - 1; i >= 0; i--) {
    for (let j = real.length - 1; j >= 0; j--) shared[i]![j] = fake[i] === real[j] ? shared[i + 1]![j + 1]! + 1 : Math.max(shared[i + 1]![j]!, shared[i]![j + 1]!)
  }
  const parts: { text: string; same: boolean }[] = []
  let j = 0
  for (let i = 0; i < fake.length; i++) {
    // Letters that are only in the real address have no place here.
    while (j < real.length && fake[i] !== real[j] && shared[i]![j + 1] === shared[i]![j] && shared[i + 1]![j]! < shared[i]![j]!) j++
    const same = j < real.length && fake[i] === real[j] && shared[i]![j] === shared[i + 1]![j + 1]! + 1
    if (same) j++
    const last = parts.at(-1)
    if (last?.same === same) last.text += fake[i]
    else parts.push({ text: fake[i]!, same })
  }
  return parts
}
