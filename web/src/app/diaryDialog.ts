// WEB-172: the session record of a recording (studio/session_record_dialog.py): the conditions, the kart, the tyres and a note, in the desktop's
// words, opened from the library and from the open recording. It is kept in the recording's own record in IndexedDB and nowhere else. A chunk
// of its own, fetched at the press.

import { digits } from '../kit/digits'
import { carriedLine, INTS, NOTES_MAX, NUMS, num, OWN_KART, prefill, summaryLine, TAG_LABELS, TAGS, TEXT_MAX, TEXTS, tidy, UNITS, type Diary, type Field } from '../analysis/diary'
import { change, getAll } from '../store/db'
import { nameOf, type SessionRecord, unsure } from '../store/sessions'
import { form } from './dialog'
import { lapTime } from './format'

const PRIVATE = 'Typed by you and kept in this browser only — Pacer never looks conditions up online. Blank fields are simply not recorded.'
const FOLD = 'pacer.own-kart'
const LABEL: Record<string, string> = { air_temp_c: 'Air temperature', track_temp_c: 'Track temperature', humidity_pct: 'Humidity', cold_front: 'Cold pressure, front', cold_rear: 'Cold pressure, rear', hot_front: 'Hot pressure, front', hot_rear: 'Hot pressure, rear',
  tyre_laps: 'Laps on the tyres', sprocket_front: 'Front sprocket', sprocket_rear: 'Rear sprocket' }
const text = (k: Field, label: string, hint: string) => `<label>${label}<input name="${k}" maxlength="${TEXT_MAX}" autocomplete="off" placeholder="${hint}"></label>`
const number = (k: Field, hint: string) => `<input name="${k}" inputmode="${k in INTS ? 'numeric' : 'text'}" autocomplete="off" aria-label="${LABEL[k]}" placeholder="${hint}">`
const pair = (label: string, a: Field, b: Field, ha: string, hb: string) => `<fieldset><legend>${label}</legend><span>${number(a, ha)}${number(b, hb)}</span></fieldset>`
/** One of a few, each a press: radios, drawn as chips. */
const chips = (name: string, all: readonly string[], say: (x: string) => string) => all.map((x) => `<label class="chip-pick"><input type="radio" name="${name}" value="${x}"><span>${say(x)}</span></label>`).join('')
const BODY = `<p class="note" data-context></p><p class="note" data-carried hidden></p>
<fieldset class="full"><legend>Conditions</legend><span class="chip-picks">${chips('conditions', ['', ...TAGS], (t) => TAG_LABELS[t] ?? 'Not noted')}</span></fieldset>${text('kart_no', 'Kart no.', 'e.g. 12')}
${pair('Air / track °C', 'air_temp_c', 'track_temp_c', 'air', 'track')}<label>Humidity %${number('humidity_pct', '%')}</label>
<details><summary>Own kart…</summary><div class="form-more"><h3>Tyres</h3>${text('tyre_set', 'Set', 'e.g. MG Yellow #3')}<label>Laps on them${number('tyre_laps', 'laps before this session')}</label>
${pair('Cold F / R', 'cold_front', 'cold_rear', 'front', 'rear')}${pair('Hot F / R', 'hot_front', 'hot_rear', 'front', 'rear')}<fieldset><legend>Pressures in</legend><span class="chip-picks">${chips('pressure_unit', UNITS, (u) => u)}</span></fieldset><p class="note" data-after></p>
<h3>Kart</h3>${text('chassis', 'Chassis', 'e.g. OTK Tony Kart 401R')}${pair('Sprockets F / R', 'sprocket_front', 'sprocket_rear', 'engine', 'axle')}${text('axle', 'Axle', 'e.g. Medium / H / U')}${text('seat', 'Seat', 'e.g. standard, 5 mm back')}</div></details>
<label class="full">Notes<textarea name="notes" maxlength="${NOTES_MAX}" placeholder="Anything the fields above don't hold — how the kart felt, what you changed mid-session, who else was out."></textarea></label><p class="note">${PRIVATE}</p>`

/** What is typed, or why it can't stand. */
function read(d: HTMLElement): Record<string, unknown> | string {
  const at = (k: string) => d.querySelector<HTMLInputElement>(`[name=${k}]`)!, v: Record<string, unknown> = {}
  for (const k of TEXTS) v[k] = at(k).value
  for (const k of ['conditions', 'pressure_unit']) v[k] = d.querySelector<HTMLInputElement>(`[name=${k}]:checked`)?.value ?? ''
  for (const [k, [lo, hi]] of Object.entries({ ...NUMS, ...INTS })) {
    const t = digits(at(k).value).trim().replace(',', '.'), n = Number(t)
    if (!t) continue
    if (!Number.isFinite(n) || n < lo || n > hi || (k in INTS && !Number.isInteger(n))) {
      const fold = at(k).closest('details')
      if (fold) fold.open = true
      at(k).focus()
      return `${LABEL[k]}: a ${k in INTS ? 'whole ' : ''}number from ${lo} to ${hi}.`
    }
    v[k] = Math.round(n * 100) / 100
  }
  return v
}

/** Whether anything was changed. */
export async function editDiary(from: HTMLElement | null, id: string): Promise<boolean> {
  const all = await getAll<SessionRecord>('sessions'), rec = all.find((r) => r.id === id)
  if (!rec) throw new Error('not kept')
  const last = all.reduce<SessionRecord | null>((a, r) => (r !== rec && r.diary && (!a || r.diary.updated > a.diary!.updated) ? r : a), null)
  const start: Partial<Diary> = rec.diary ?? prefill(last?.diary ?? null, last?.lapCount ?? 0)
  let seen = rec.diary?.updated
  /** Why it was not written, or ''. WEB-184: over what another tab wrote since this was opened, or since it was said, nothing goes unsaid. */
  const keep = async (diary: Diary | null): Promise<string> => {
    let why = ''
    await change(['sessions'], [['sessions', id]], (was?: SessionRecord) => {
      if (!was) throw new Error('not kept')   // taken out in another tab
      if (was.diary?.updated !== seen) {
        seen = was.diary?.updated
        const said = [summaryLine(was.diary), was.diary?.notes].filter(Boolean).join('  ·  ')
        why = `This record was ${was.diary ? 'changed' : 'deleted'} in another tab meanwhile${said ? `. It says: ${said.length > 300 ? `${said.slice(0, 300)}…` : said}` : ''}. Press again to go ahead with this one instead.`
        return []
      }
      const { diary: _, ...rest } = was
      return [{ store: 'sessions', put: diary ? { ...rest, diary } : rest }]
    })
    if (!why) dispatchEvent(new Event('pacer-diary'))
    return why
  }
  return form(from, `Session record: ${nameOf(rec)}`, BODY, 'Save', (d) => {
    const at = <E extends HTMLElement>(s: string): E => d.querySelector<E>(s)!
    at('[data-context]').textContent = [rec.track, `${rec.lapCount} lap${rec.lapCount === 1 ? '' : 's'}`, rec.fastestS === null ? '' : `best ${lapTime(rec.fastestS)}${unsure(rec) ? ' (provisional)' : ''}`].filter(Boolean).join('  ·  ')
    const carried = rec.diary ? '' : carriedLine(start)
    at('[data-carried]').textContent = carried
    at('[data-carried]').hidden = !carried
    for (const k of ['conditions', 'pressure_unit'] as const) { const all = [...d.querySelectorAll<HTMLInputElement>(`[name=${k}]`)]; (all.find((i) => i.value === (start[k] ?? '')) ?? all[0]!).checked = true }
    for (const [k, v] of Object.entries(start)) if (k !== 'conditions' && k !== 'pressure_unit') { const i = d.querySelector<HTMLInputElement>(`[name=${k}]`); if (i) i.value = typeof v === 'number' ? num(v) : v }
    const fold = at<HTMLDetailsElement>('details'), laps = at<HTMLInputElement>('[name=tyre_laps]')
    try { fold.open = localStorage.getItem(FOLD) === '1' } catch { /* storage off */ }
    if (OWN_KART.some((k) => start[k] !== undefined)) fold.open = true
    at('summary').addEventListener('click', () => { try { localStorage.setItem(FOLD, fold.open ? '0' : '1') } catch { /* storage off */ } })
    const after = () => { const n = /^\s*\d+\s*$/.test(digits(laps.value)) ? Number(digits(laps.value)) + rec.lapCount : null; at('[data-after]').textContent = n === null ? '' : `→ ${n} laps on the tyres after this session` }
    laps.oninput = after
    after()
    if (rec.diary) {
      const del = document.createElement('button')
      del.type = 'button'
      del.dataset.del = ''
      del.textContent = 'Delete record'
      del.title = "Remove this recording's session record. Its video, its lines and its laps are not touched."
      // The second press does it.
      del.onclick = () => {
        if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'Delete it: sure?'; return }
        void keep(null).then((why) => { if (why) at('.form-err').textContent = why; else d.close() }, (e) => { console.error(e); at('.form-err').textContent = "That wasn't kept. Try again." })
      }
      at('.form-acts').append(del)
    }
    at('[name=conditions]:checked').focus()
  }, async (d) => {
    const v = read(d)
    if (typeof v === 'string') return v
    // One that never held a thing, or is left with none, is no record.
    return keep(tidy(v, Date.now()))
  })
}
