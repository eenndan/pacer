// Laps out of what somebody took along (along.ts), into the account they have now (SRV-102): their own, with line, telemetry, words, setup and film. What others wrote, who followed and what was liked is other people's and stays out.
import { SocialError, type ClipFigures, type LapSetup, type LapTelemetry, type LapTrace, type SessionLaps, type ShareDraft } from '../src/social/contracts'
import { isoOf } from '../src/days/when'
import { lapTime } from '../src/app/format'
import type { All } from './along'
import type { Item } from './bringing'
import { DATA, unzip } from './zip'

type Row = Record<string, unknown>
/** What a file says of itself is what it was made to say: a text or a number, or nothing. */
const word = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : '')
/** Two thousand laps with every sample are less. */
const DATA_MOST = 256e6
const WHAT = 'This is not what "Take everything out" gives. Choose the zip whose name begins with pacer-.'
/** Those of these files; of several, the films may be in another than the laps. */
export async function lapsOf(files: readonly File[]): Promise<Item[]> {
  const all = new Map<string, (most?: number) => Promise<Blob>>()
  let data: Blob | undefined
  let given = false
  for (const f of files) {
    const z = await unzip(f).catch(() => null)
    if (!z) { data ??= f; continue }
    // A phone that opened it and packed it again puts all in a folder.
    for (const [name, get] of z) { const at = name.lastIndexOf('films/'); if (at >= 0) all.set(name.slice(at), get); else if (!given && name.endsWith(DATA) && !name.includes('__MACOSX')) { given = true; data = await get(DATA_MOST) } }   // the first alone: a thousand names over one body, each blown up, held the page for hours
  }
  const has = data && await data.text().then((s) => JSON.parse(s) as All & { value?: All }, () => null).catch(() => null), is = has?.value ?? has
  if (!is || is.from !== 'Pacer' || !Array.isArray(is.laps)) throw new SocialError('invalid', data && files.length && all.size ? 'The first of the files is missing: choose them all together.' : WHAT)
  return (is.laps as Row[]).filter((l) => !!l && !l.kept_by && l.trace && typeof l.lap_time_s === 'number' && l.demo !== 1).sort((a, b) => Number(a.lap_time_s) - Number(b.lap_time_s)).map((l) => item(l, is.along?.[word(l.id)], all))
}
/** One lap with a day that is none made the whole file unreadable. */
const dayOf = (v: unknown): string => { const d = new Date(typeof v === 'number' ? v : NaN); return Number.isNaN(+d) ? 'no day' : isoOf(+d) }
function item(l: Row, at: { film?: string; picture?: string } | undefined, all: ReadonlyMap<string, () => Promise<Blob>>): Item {
  const film = at?.film ? all.get(at.film) : undefined, picture = at?.picture ? all.get(at.picture) : undefined, clip = l.clip as Omit<ClipFigures, 't'> | null
  const draft: Omit<ShareDraft, 'key' | 'track' | 'visibility' | 'video'> = {
    lapTimeS: l.lap_time_s as number, trace: l.trace as LapTrace, ...(l.telemetry ? { telemetry: l.telemetry as LapTelemetry } : {}), vehicleClass: l.vehicle_class as ShareDraft['vehicleClass'], conditions: l.conditions as ShareDraft['conditions'], caption: typeof l.caption === 'string' ? l.caption : '',
    ...(l.setup || l.weight_kg ? { setup: { ...(l.setup as LapSetup | null), ...(l.weight_kg ? { weightKg: l.weight_kg as number } : {}) } } : {}), ...(l.session ? { session: l.session as SessionLaps } : {}), ...(l.drove_on ? { droveOn: l.drove_on as string } : {}) }
  return { id: word(l.id), caption: draft.caption, label: `${lapTime(l.lap_time_s as number)} ${word(l.track_name)}, ${dayOf(l.created_at)}`, filmBytes: film && clip ? clip.bytes : 0, load: async (films) => ({ name: word(l.track_name) || 'Track', draft, ...(clip && l.clip_t ? { figures: { ...clip, t: l.clip_t as number[] } } : {}), video: films && film && clip ? await film() : null, poster: picture ? await picture() : null }) }
}
/** The browser's own window for a file, and then who sees them. */
export function choose(bad: (line: string) => void): void {
  const i = document.createElement('input')
  i.type = 'file'
  i.multiple = true
  i.accept = '.zip,.json,application/zip,application/json'
  i.onchange = () => void lapsOf([...i.files!]).then(async (l) => { if (!l.length) return bad('There are no laps of yours in it.'); (await import('./Bring')).open(l) }).catch((e: unknown) => bad(e instanceof SocialError ? e.message : "That file couldn't be read."))
  i.click()
}
