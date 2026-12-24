// How long ago, short (WEB-213): "now", "5 min", "3 h", "2 d", "4 wk", then the date. The full date goes in `title`.
const DAY = 864e5
let short: Intl.DateTimeFormat | null = null, long: Intl.DateTimeFormat | null = null
export function ago(ms: number, now = Date.now()): string {
  const d = now - ms
  if (d < 60e3) return 'now'
  if (d < 36e5) return `${Math.floor(d / 60e3)} min`
  if (d < DAY) return `${Math.floor(d / 36e5)} h`
  if (d < 7 * DAY) return `${Math.floor(d / DAY)} d`
  if (d < 35 * DAY) return `${Math.floor(d / (7 * DAY))} wk`
  return (short ??= new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })).format(ms)
}
export const onDate = (ms: number): string => (long ??= new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })).format(ms)
