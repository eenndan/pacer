// What follows a person from one browser to the next (SRV-18): how the app looks to them, how far they have read, and words they have not sent yet. It is kept as
// their other records are (keeps.ts, domains/circle.ts): a collection a kind, a record a field, `{ id, ver, v }`, so of two devices the later word wins for each field
// by itself. `v` is the text the page keeps under that name, null once it is taken back. Only what is named here comes in: never a recording, a file's name, a place
// on Earth. Plain data and no import: the page asks the same before it sends (web/online/mine.ts).
export const VER = 1
const flag = /^[01]$/, words = (max: number, all: string): RegExp => new RegExp(`^(${all})$`.replace('MAX', `${max}`))
/** By the page's own names, without the `pacer.` before them. Left out, for each is of one screen or names files: layout, compare.align, compare.films, compare.recent. */
export const LOOK: Record<string, RegExp> = {
  units: /^(mph|kmh)$/, cues: /^(cb|standard)$/, theme: /^(dark|light|system)$/, previews: /^off$/, land: /^analysis$/, 'own-kart': flag, follow: flag, 'small-video': flag, places: /^(on|off)$/,
  chart: /^\{("(ideal|brakes|band)":(true|false),?){0,3}\}$/, watch: /^\{("(sound|fit|hud|said)":(true|false),?){0,4}\}$/, 'laps.cols': /^\{("(sectors|dist|entry)":(true|false),?){0,3}\}$/,
  // What they want none of in Activity (SRV-101; web/src/social/shelves.ts has the parts, and domains/activity.ts counts none of it).
  quiet: /^(race|talk|laps|who|club)( (race|talk|laps|who|club)){0,4}$/,
  // They are away until then (SRV-99), as a time: nothing calls them but what people write to them, and staff.
  away: /^\d{13}$/,
  export: /^\d [01] [01]$/, 'compare-export': /^\d( \d){0,9}$/, 'compare.view': /^[a-z]{1,12}$/, 'compare.axis': /^[sm]$/, 'compare.channels': words(6, '\\[("[a-z]{1,8}",?){0,MAX}\\]'),
  'export-studio': /^\{("[a-z]{1,10}":("[a-z0-9:]{0,10}"|\d{1,5}|\[("[a-z]{1,8}",?){0,5}\]|\{("[a-z]{1,10}":\[("[a-z]{1,8}",?){0,5}\],?){0,4}\}),?){0,10}\}$/,
}
export const MARKS: Record<string, RegExp> = { visit: /^\{"at":\d{1,15},"since":(null|\d{1,15})\}$/, hi: /^1$/ }
/** Fields a draft may have, however deep: what it is about by id, places in metres along a lap, words, and lines drawn on the picture. */
const TYPED = new Set('text ref re kind postId a b id at atM toM more standsM seat look'.split(' '))
const COMPARED = new Set('was words key d title notes visibility text words id atM toM mark shape x y x2 y2 drawing v at layers postId clipS shapes holdS k p c w rx ry s'.split(' '))
const REVIEW = new Set('id notes first chosen summary writing key kind atM toM corner said text'.split(' '))
const TEXT = 4000, DRAFT = 60_000, REVIEWS = 'my-reviews'

/** No field that is not known, no long text, and not more numbers than a hand draws. */
function plain(v: unknown, known: ReadonlySet<string>, deep = 0, left = { n: 6000 }): boolean {
  if (--left.n < 0 || deep > 9) return false
  if (typeof v === 'string') return v.length <= TEXT
  if (v === null || typeof v === 'boolean') return true
  if (typeof v === 'number') return Number.isFinite(v)
  if (Array.isArray(v)) return v.every((x) => plain(x, known, deep + 1, left))
  return typeof v === 'object' && Object.entries(v).every(([k, x]) => known.has(k) && plain(x, known, deep + 1, left))
}
function draft(id: string, v: string): boolean {
  if (v.length > DRAFT) return false
  try {
    const d = JSON.parse(v) as unknown
    if (typeof d !== 'object' || d === null || Array.isArray(d)) return false
    return id === 'analysis-draft' ? plain(d, COMPARED) : /^typed\.[\w-]{1,100}$/.test(id) && plain(d, TYPED)
  } catch { return false }
}
/** Whether a record may be kept; null: this collection is none of these, and has no shape that is known here. */
export function fits(c: string, v: unknown): boolean | null {
  const kind = c === 'my-look' ? LOOK : c === 'my-marks' ? MARKS : null
  if (!kind && c !== 'my-drafts' && c !== REVIEWS) return c.startsWith('my-') ? false : null
  if (typeof v !== 'object' || v === null) return false
  if (c === REVIEWS) return JSON.stringify(v).length <= DRAFT && plain(v, REVIEW)
  const { id, ver, v: is, ...more } = v as { id?: unknown; ver?: unknown; v?: unknown }
  if (typeof id !== 'string' || ver !== VER || Object.keys(more).length || (is !== null && typeof is !== 'string')) return false
  if (!kind) return is === null ? /^(typed\.[\w-]{1,100}|analysis-draft)$/.test(id) : draft(id, is)
  return Object.hasOwn(kind, id) && (is === null || (is.length <= 600 && kind[id]!.test(is)))
}
