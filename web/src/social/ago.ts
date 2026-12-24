// "2 d" (design.md §1.6): how long ago, short. The full date goes in the element's title.
export function ago(ms: number, now = Date.now()): string {
  const m = Math.floor(Math.max(0, now - ms) / 60_000), h = Math.floor(m / 60), d = Math.floor(h / 24)
  return m < 1 ? 'now' : h < 1 ? `${m} min` : d < 1 ? `${h} h` : d < 7 ? `${d} d` : d < 60 ? `${Math.floor(d / 7)} w` : d < 730 ? `${Math.floor(d / 30.44)} mo` : `${Math.floor(d / 365.25)} y`
}
