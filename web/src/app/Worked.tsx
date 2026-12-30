// Did it work? (SRV-43) Said by itself on the debrief of the next recording at a track: of the corners on the card, and no other (refused: every corner,
// studio/docs/refused-2026-09.md §38), my best lap now beside the one the corner was picked from, what is different in it, and how far the other driver is still. All of it is
// the card's own measure (compare/cardMeasure.ts). Then the one who showed it is thanked in a press.
import { useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { whoReads } from '../community/reader'
import { change, toGo } from '../compare/cardSay'
import { measured, type Shown, type Since } from '../compare/cardMeasure'
import { nameOf } from '../compare/names'
import { openSlots } from '../compare/storeLaps'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { went } from '../social/went'
import { kept } from '../social/libraryWork'
import { tokenOf } from '../social/mine'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { cardFor } from '../store/cardFor'
import { allCards, type Corner } from '../store/card'
import { isSample } from '../world/poster'
import './worked.css'

export interface Tried { c: Corner; x: Shown; next: Since }
const WAIT_MS = 500, TIMES = 40
/** The card's corners that this recording is the later one of. The card is that of the track it was driven on, whether it was named here or is one that
 *  others know (findPlace.ts); its laps are looked for among the recordings kept here, so this one has to be kept first, a moment after it is shown. */
export async function triedOf(s: Session, live: () => boolean): Promise<Tried[]> {
  if (s.summary.fastestN === null) return []
  const cards = (await allCards((await whoReads()).id)).filter((c) => !c.id.startsWith('demo|') && c.corners.some((x) => x.pair))
  if (!cards.length) return []
  const at = (await openSlots(s.summary.fastestN)).slots[0]?.post.track, name = (s.track.name ?? at?.name ?? '').trim(), token = tokenOf(s)
  const { had } = await cardFor((await whoReads()).id, name || 'My track', false, s.raw, at?.id), card = had && cards.find((c) => c.id === had.id)
  if (!card) return []
  for (let i = 0; !(await kept()).some((k) => k.token === token && k.rec.cached); i++) { if (i === TIMES || !live()) return []; await new Promise((ok) => setTimeout(ok, WAIT_MS)) }
  return (await measured(card)).shown.flatMap((x) => (x.next && x.next.token === token ? [{ c: x.c, x, next: x.next }] : []))
}

const KEY = 'pacer.thanked'
const thanked = (): string[] => { try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] } }
const quicker = ({ next: n }: Tried): boolean => n.s !== null && n.s <= -n.level

export const thanks = (t: Tried): boolean => { const p = t.x.vs?.post; return !!p && !p.mine && !p.source && !isSample(p) }
export function Thank({ of, s }: { of: Tried; /** What is said to have come of it. */ s: number }) {
  const vs = of.x.vs!, { author, track } = vs.post, name = author.name.split(' ')[0]!, id = `${of.c.id}-${of.next.token}`, [is, set] = useState<'' | 'busy' | 'done'>(() => (thanked().includes(id) ? 'done' : ''))
  const words = `Thanks for your lap. I tried your C${of.x.n} at ${track.name}: ${Math.abs(s).toFixed(2)} s quicker there.`
  const send = async (): Promise<void> => {
    set('busy')
    try {
      const m = await import('../community/api/messages'), t = await m.startThread([author.handle])
      await m.send(t.id, { key: `thanks-${id}`, text: words, attach: { kind: 'lap', postId: vs.key } })
      try { localStorage.setItem(KEY, JSON.stringify([id, ...thanked()].slice(0, 50))) } catch { /* until this page closes */ }
      set('done')
      went([name], to.messages(t.id))
    } catch (e) { set(''); toast(lineOf(e), { bad: true }) }
  }
  if (is === 'done') return <p class="wk-done"><Icon name="check" size={18} />{name} has your thanks</p>
  return <div class="wk-thank"><button type="button" disabled={is === 'busy'} onClick={() => void send()}><Icon name="paper-plane-tilt" size={20} />Thank {name}</button><q>{words}</q></div>
}

export function Worked({ all, close }: { all: Tried[]; close: (then?: () => void) => void }) {
  // Whoever is no person here is not written to: a sample driver, or one out of a lap file.
  const one = all.filter((t) => thanks(t) && quicker(t)).sort((a, b) => a.next.s! - b.next.s!)[0]
  return (
    <section class="wk" aria-label="Did it work?">
      <h3>Did it work?</h3>
      <ul>{all.map(({ c, x, next: n }) => {
        const even = n.s !== null && Math.abs(n.s) < n.level, vs = x.vs!, name = vs.post.mine ? 'your other lap' : nameOf(vs.post).split(' ')[0]!
        return (
          <li key={c.id}>
            <p class="wk-is"><b>C{x.n}</b><strong class={n.s === null ? 'even' : even ? 'even' : n.s < 0 ? 'gain' : 'loss'}>{n.s === null ? "Can't say" : even ? 'Too close for GPS to tell' : `${n.s < 0 ? 'Yes' : 'Not yet'}: ${change(n.s, false)}`}</strong></p>
            {c.tip ? <p class="wk-tip">You set out to: {c.tip[0]!.toLowerCase() + c.tip.slice(1)}</p> : null}
            {n.did || n.why ? <p>{n.did || n.why}</p> : null}
            {n.s !== null ? <button type="button" class="wk-go" onClick={() => close(() => { location.hash = `${to.compare(vs.key, n.x.key)}?p=c${n.n}` })}>{n.left === null ? `See it beside ${name}` : toGo(n.left, n.leftLevel, name, x.s !== null && x.s >= x.level)}<Icon name="caret-right" size={16} /></button> : null}
          </li>
        )
      })}</ul>
      {one ? <Thank of={one} s={one.next.s!} /> : null}
      <p class="wk-foot">Your best lap here against the lap you picked it from. The track and the weather may have changed too.</p>
    </section>
  )
}
