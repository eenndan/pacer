// What became of it (WEB-220): the asker's quickest lap since, against the one it was about, over the lap and in the corners that were named (SRV-97.8).
import { LANG } from '../kit/lang'
import { useEffect, useState } from 'preact/hooks'
import { factsOf, type Facts as Pair } from '../community/facts'
import { lapsOf } from '../community/reader'
import type { ReviewRequest } from '../community/types'
import { lapLevel } from '../compare/level'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { api } from '../social/api'
import type { LapPost } from '../social/contracts'
import { thanSaid } from '../social/quicker'
import { to } from '../social/routes'
import { chartOf } from '../social/strive'
import { lineOf } from '../social/ui'
import { openAsk } from './AskSheet'
import { gapSaid, heldTo, verdictOf } from './since'

const oops = (e: unknown) => void toast(lineOf(e), { bad: true })
export default function After(props: { q: ReviewRequest }) {
  const { q } = props, [got, set] = useState<{ f: Pair; all: Pair[]; is: LapPost; was: LapPost } | null>(null), [only, rain] = useState<LapPost['conditions'] | null>(null), told = q.reviews[0]?.at
  // As Progress has it, of the laps this reader may see (since.ts); the server's own is of public ones alone.
  useEffect(() => {
    let on = true
    void (async () => {
      if (told === undefined) return
      const mine = (await api.progress(q.lap.author.handle)).find((t) => t.track.id === q.lap.track.id && t.vehicleClass === q.lap.vehicleClass)?.laps ?? [], held = heldTo(mine, q.lap, told), ids = held.since.length ? held.since.map((l) => l.id) : q.after ? [q.after.id] : []
      if (!ids.length) { if (on && held.other) rain(held.other); return }
      const l = await lapsOf([held.was, ...ids]), was = l.get(held.was), then = ids.flatMap((id) => l.get(id) ?? []).sort((a, b) => a.lapTimeS - b.lapTimeS)
      if (was && then[0]) { const all = await Promise.all(then.map((x) => factsOf(x, was))); if (on) set({ f: all[0]!, all, is: then[0], was }) }
    })().catch(() => {})
    return () => { on = false }
  }, [q.id, q.after?.id, told])
  // Also that it cannot be told is an answer: after a day in the rain there was nothing here, and the coach looked in five places.
  if (!got) return only ? <section class="rb" aria-label="Did it work?"><h2 class="k-head">Did it work?</h2><p>{q.mine ? 'You drove' : `${q.lap.author.name} drove`} here since only in the {only.toLowerCase()}, which is not held against a {q.lap.conditions.toLowerCase()} lap.</p></section> : null
  const { f, all, is, was } = got, at = (atM: number) => { const s = atM / q.lap.trace.lengthM; return f.compared.rows.find((r) => s >= r.enter - 0.01 && s <= r.exit + 0.01)?.n ?? [] }, /** What was advised before it was driven. */ gave = q.reviews.filter((v) => v.at < is.createdAt), firsts = [...new Set(gave.map((v) => v.first))]
  const spoke = [...new Set([...firsts, ...gave.flatMap((v) => v.notes.filter((n) => n.kind === 'try').flatMap((n) => at(n.atM)))])], rows = spoke.flatMap((n) => { const r = verdictOf(all.flatMap((x) => x.compared.rows.find((c) => c.n === n) ?? [])); return r ? [{ n, ...r }] : [] })
  // The lap of now goes to whoever advised, as a question of its own: "Show it" sent a comparison into the chat, and two of two were not sure that it had asked for anything (SRV-97.16). What is no better there is marked.
  const next = async () => { const { by } = gave.at(-1)!, theirs = await api.userLaps(by.handle, null, 100, { trackId: q.lap.track.id }).then((p) => p.items.filter((l) => l.vehicleClass === is.vehicleClass && l.conditions === is.conditions && l.visibility !== 'private').sort((a, b) => a.lapTimeS - b.lapTimeS)[0], () => undefined); await openAsk({ since: true, lap: is.id, to: by.handle, corners: rows.filter((r) => r.dMs > -r.levelMs).slice(0, 3).map((r) => r.n), ...(theirs ? { vs: theirs.id } : {}) }) }
  return (
    <section class="rb" aria-label="Did it work?">
      <h2 class="k-head">Did it work?</h2>
      <p>{q.mine ? 'Your' : `${q.lap.author.name}’s`} quickest here since, {is.droveOn ? 'on' : 'shared'} {new Date(is.droveOn ? `${is.droveOn}T12:00` : is.createdAt).toLocaleDateString(LANG, { day: 'numeric', month: 'short' })}: <b>{thanSaid(is.lapTimeS - was.lapTimeS, lapLevel(is, was))}</b> over the lap{was.id === q.lap.id ? '' : `, beside ${new Date(was.droveOn ? `${was.droveOn}T12:00` : was.createdAt).toLocaleDateString(LANG, { day: 'numeric', month: 'short' })}: the lap asked about was driven in the ${q.lap.conditions.toLowerCase()}`}.</p>
      <ul>{rows.map((r) => { const even = Math.abs(r.dMs) < r.levelMs; return <li key={r.n}><b>C{r.n}</b><span class={even ? 'even' : r.dMs < 0 ? 'gain' : 'loss'}>{((x) => x[0]!.toUpperCase() + x.slice(1))(gapSaid(r))}</span></li> })}</ul>
      {/* A lap a third of a second quicker over "C8: too close to tell" left three of three not knowing what that says of the advice. */}
      {rows.length && rows.every((r) => Math.abs(r.dMs) < r.levelMs) && was.lapTimeS - is.lapTimeS >= lapLevel(is, was) ? <p class="k-meta">So the time came from elsewhere on the lap, as far as GPS can tell.</p> : null}
      <div class="ra-end"><a class="k-btn" href={to.compare(was.id, is.id)}><Icon name="square-split-horizontal" size={20} />Compare the two</a>
        {q.mine ? <a class="k-btn" href="#/me?progress" onClick={() => { chartOf.key = `${q.lap.track.id} ${q.lap.vehicleClass}` }}><Icon name="chart-line" size={20} />All your days here</a> : null}
        {q.mine && gave.length ? <button type="button" class="k-btn" aria-haspopup="dialog" onClick={() => void next().catch(oops)}><Icon name="paper-plane-tilt" size={20} />Ask {gave.at(-1)!.by.name} what next</button> : null}</div>
    </section>
  )
}
