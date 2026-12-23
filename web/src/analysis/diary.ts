// WEB-172: what the driver writes down of a recording (studio/session_record.py): the day, the kart, the tyres, a note. The
// desktop's fields, by its names and in its words; nothing is looked up online. Kept in the recording's own record
// (store/sessions.ts `diary`), private: nothing that is shared is made from it unless the share sheet has shown it.
// Pure; check.mjs holds it to the desktop's own answers (dump_diary.py).

export const TAGS = ['dry', 'damp', 'wet', 'mixed'] as const
export const TAG_LABELS: Record<string, string> = { dry: 'Dry', damp: 'Damp', wet: 'Wet', mixed: 'Mixed' }
export const UNITS = ['psi', 'bar'] as const
/** Only what was filled in is there; `updated`: when, ms. */
export interface Diary {
  conditions?: (typeof TAGS)[number]; kart_no?: string; air_temp_c?: number; track_temp_c?: number; humidity_pct?: number
  tyre_set?: string; tyre_laps?: number; pressure_unit?: (typeof UNITS)[number]
  cold_front?: number; cold_rear?: number; hot_front?: number; hot_rear?: number
  chassis?: string; sprocket_front?: number; sprocket_rear?: number; axle?: string; seat?: string; notes?: string
  updated: number
}
export type Field = Exclude<keyof Diary, 'updated'>
export const TEXTS = ['kart_no', 'tyre_set', 'chassis', 'axle', 'seat', 'notes'] as const
export const TEXT_MAX = 80, NOTES_MAX = 10_000
/** What a number may be (the dialog's validators): from, to. */
export const NUMS = {
  air_temp_c: [-40, 90], track_temp_c: [-40, 90], humidity_pct: [0, 100], cold_front: [0, 60], cold_rear: [0, 60], hot_front: [0, 60], hot_rear: [0, 60],
} as const
export const INTS = { tyre_laps: [0, 9999], sprocket_front: [0, 199], sprocket_rear: [0, 199] } as const
export const OWN_KART: readonly Field[] = ['tyre_set', 'tyre_laps', 'cold_front', 'cold_rear', 'hot_front', 'hot_rear', 'chassis', 'sprocket_front', 'sprocket_rear', 'axle', 'seat']
/** What the next recording's form starts with: the kart does not change overnight. Never the weather, the kart's number, pressures or notes. */
const STICKY = ['tyre_set', 'pressure_unit', 'chassis', 'sprocket_front', 'sprocket_rear', 'axle', 'seat'] as const

/** `_norm_record`: what of it holds; null where nothing was filled in (`is_empty`): a form left blank is no record. */
export function tidy(v: Record<string, unknown>, updated: number): Diary | null {
  const d: Record<string, unknown> = {}, low = (x: unknown) => (typeof x === 'string' ? x.trim().toLowerCase() : '')
  if ((TAGS as readonly string[]).includes(low(v.conditions))) d.conditions = low(v.conditions)
  for (const k of TEXTS) {
    const x = v[k], t = typeof x === 'string' ? (k === 'kart_no' ? x.trim().replace(/^#+/, '') : x).trim().slice(0, k === 'notes' ? NOTES_MAX : TEXT_MAX) : ''
    if (t) d[k] = t
  }
  for (const k of Object.keys(NUMS)) if (typeof v[k] === 'number' && Number.isFinite(v[k])) d[k] = v[k]
  for (const k of Object.keys(INTS)) if (typeof v[k] === 'number' && Number.isFinite(v[k]) && v[k] >= 0) d[k] = Math.trunc(v[k])
  return Object.keys(d).length ? { ...d, pressure_unit: low(v.pressure_unit) === 'bar' ? 'bar' : 'psi', updated } as Diary : null
}

/** `prefill`: a new form, from the record written last. `laps`: that recording's laps, which its tyres have done since. */
export function prefill(last: Diary | null, laps: number): Partial<Diary> {
  const d: Record<string, unknown> = {}
  if (!last) return d
  for (const k of STICKY) if (last[k] !== undefined) d[k] = last[k]
  if (last.tyre_set && last.tyre_laps !== undefined) d.tyre_laps = last.tyre_laps + laps
  return d
}

/** `_fmt_num`: "24", "1.05". */
export const num = (v: number): string => String(Number(v.toPrecision(6)))
const SEP = '  ·  ', laps = (n: number): string => `${n} lap${n === 1 ? '' : 's'}`
type D = Partial<Diary> | null | undefined
export function conditionsText(d: D): string {
  const p: string[] = []
  if (d?.conditions) p.push(TAG_LABELS[d.conditions]!)
  if (d?.air_temp_c !== undefined) p.push(`air ${num(d.air_temp_c)}°`)
  if (d?.track_temp_c !== undefined) p.push(`track ${num(d.track_temp_c)}°`)
  if (d?.humidity_pct !== undefined) p.push(`${num(d.humidity_pct)}% RH`)
  return p.join(SEP)
}
export const tyreText = (d: D): string => [d?.tyre_set, d?.tyre_laps === undefined ? '' : laps(d.tyre_laps)].filter(Boolean).join(', ')
export function pressureText(d: D): string {
  const p = (['cold', 'hot'] as const).flatMap((k) => {
    const two = [d?.[`${k}_front`], d?.[`${k}_rear`]].filter((v) => v !== undefined).map(num)
    return two.length ? [`${k} ${two.join('/')}`] : []
  })
  return p.length ? `${p.join(', ')} ${d!.pressure_unit ?? 'psi'}` : ''
}
export function kartText(d: D): string {
  const f = d?.sprocket_front, r = d?.sprocket_rear, one = f ?? r
  return [d?.chassis, f !== undefined && r !== undefined ? `${f}/${r}` : one === undefined ? '' : `${one}T`, d?.axle && `axle ${d.axle}`, d?.seat && `seat ${d.seat}`].filter(Boolean).join(SEP)
}
export const kartNoText = (d: D): string => (d?.kart_no ? `kart ${d.kart_no}` : '')
/** All of it but the note, a clause each; [] where it says nothing. */
export const clauses = (d: D): string[] => [conditionsText(d), kartNoText(d), tyreText(d), pressureText(d), kartText(d)].filter(Boolean)
export const summaryLine = (d: D): string => clauses(d).join(SEP)
export function carriedLine(d: D): string {
  const c = [tyreText(d), kartText(d)].filter(Boolean).join(SEP)
  return c && `Carried over from your last session: ${c} — correct anything that changed.`
}

/** `kart_pair`: the two numbers, where both are known and differ. */
export const kartPair = (a: D, b: D): [string, string] | null =>
  a?.kart_no && b?.kart_no && a.kart_no.toLowerCase() !== b.kart_no.toLowerCase() ? [a.kart_no, b.kart_no] : null
/** `comparable`: what differs, of what both say. */
export function comparable(a: D, b: D): string[] {
  const out: string[] = []
  if (!a || !b) return out
  if (a.conditions && b.conditions && a.conditions !== b.conditions) out.push(`${TAG_LABELS[a.conditions]} vs ${TAG_LABELS[b.conditions]}`)
  for (const [k, label, tol, unit] of [['air_temp_c', 'air', 3, '°'], ['track_temp_c', 'track', 5, '°'], ['humidity_pct', 'humidity', 10, '%']] as const) {
    const x = a[k], y = b[k]
    if (x !== undefined && y !== undefined && Math.abs(x - y) >= tol) out.push(`${label} ${num(x)}${unit} vs ${num(y)}${unit}`)
  }
  if (a.tyre_set && b.tyre_set && a.tyre_set !== b.tyre_set) out.push(`tyres ${a.tyre_set} vs ${b.tyre_set}`)
  else if (a.tyre_laps !== undefined && b.tyre_laps !== undefined && Math.abs(a.tyre_laps - b.tyre_laps) >= 20) out.push(`tyre age ${a.tyre_laps} vs ${laps(b.tyre_laps)}`)
  const gear = (d: Partial<Diary>) => (d.sprocket_front !== undefined && d.sprocket_rear !== undefined ? `${d.sprocket_front}/${d.sprocket_rear}` : '')
  if (gear(a) && gear(b) && gear(a) !== gear(b)) out.push(`gearing ${gear(a)} vs ${gear(b)}`)
  for (const k of ['chassis', 'axle', 'seat'] as const) if (a[k] && b[k] && a[k] !== b[k]) out.push(`${k} ${a[k]} vs ${b[k]}`)
  return out
}
/** `LibraryDialog._comparability_text`: `me` against the session of the best lap here, of the day `when`. */
export function likeForLike(me: D, best: D, when: string | null): string {
  if (!me || !best) return ''
  const at = when ? ` (${when})` : '', diffs = comparable(me, best), two = kartPair(me, best), kart = two ? `kart ${two[0]} vs ${two[1]}` : ''
  if (diffs.length) return `Not like-for-like vs your best here${at}:  ${[...diffs, ...(kart ? [kart] : [])].join(SEP)}`
  return kart ? `Comparable with your best here${at} on everything you recorded but the kart: ${kart}.` : `Comparable with your best here${at} on everything you recorded.`
}
