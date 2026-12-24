// The corner that is chosen, in full (WEB-253): how each lap came to it, went through and left it, how far apart they brake and how well GPS can
// tell; what my own other laps did there, and a press to put it among my focus corners.
import { useEffect, useState } from 'preact/hooks'
import { U } from '../app/format'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { DeltaPill } from '../kit/marks'
import { Later, useAsync } from '../social/ui'
import { nameIn } from './CompareStage'
import { Cells } from './CornerCards'
import { hasOwn, showOwn } from './ownBrake'
import { brakeSpread, partSays } from './say'
import { type Studio, useStudio } from './store'
import { type CornerCard, partLevel } from './types'

const work = () => import('./mine'), always = () => import('./Always')
/** My lap on the table that this browser has the recording of, and the recording. */
function useMine(st: Studio) {
  const slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), outline = useStudio(st, (s) => s.outline)
  const order = [focus, ...slots.map((_, i) => i)].filter((i, k, all) => slots[i]?.post.mine && all.indexOf(i) === k)
  return useAsync(async () => {
    for (const i of order) { const m = await work(), src = await m.sourceFor(slots[i]!); if (src) return { m, src, slot: i, best: await m.passes(src, slots[0]!, slots[i]!, outline).catch(() => () => null) } }
    return null
  }, [slots.map((x) => `${x.key}${x.tele ? 1 : 0}`).join(' '), focus], 'still').data ?? null
}

export function CornerPanel(props: { st: Studio; corner: CornerCard }) {
  const { st, corner: c } = props, answer = useStudio(st, (s) => s.answer)!, slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), part = answer.parts[c.part]!
  const mine = useMine(st), cid = mine && answer.laps[mine.slot] ? mine.m.cornerIn(mine.src.s, answer.laps[mine.slot]!, c) : null
  const [list, know] = useState<{ on: boolean; full: boolean } | null>(null), [busy, wait] = useState(false)
  useEffect(() => { let live = true; know(null); if (mine && cid !== null) void mine.m.working(mine.src.s, cid).then((w) => { if (live) know(w) }); return () => { live = false } }, [mine, cid])
  const names = slots.map((x) => nameIn(slots, x)), spread = brakeSpread(answer, c), pass = mine?.best(c.n, part, mine.slot) ?? null
  const turn = async (): Promise<void> => {
    if (!mine || cid === null || !list || busy) return
    wait(true)
    try { const no = await mine.m.practise(mine.src.s, cid, !list.on); if (no) toast(no, { bad: true }); else toast(list.on ? `C${c.n} is off your focus corners` : `C${c.n} is a focus corner: your next session here says if it moved`); know(await mine.m.working(mine.src.s, cid)) }
    catch { toast("That wasn't kept. Try again.", { bad: true }) } finally { wait(false) }
  }
  const who = (i: number) => <span class="cs-who"><i class="cs-dot" data-slot={i} aria-hidden="true">{i + 1}</i>{names[i]}</span>
  return (
    <section class="cs-panel" aria-label={`C${c.n} in full`}>
      <header>
        <b>C{c.n}</b><span>{c.left ? 'Left' : 'Right'} {Math.round(Math.abs(c.turnDeg))}°</span>
        {focus ? <DeltaPill s={st.lossMs(c.part) / 1000} level={partLevel(part, 0, focus) / 1000} size="m" /> : null}
        <span class="cs-panel-do">
          {list ? <button type="button" class="k-btn small" aria-pressed={list.on} disabled={busy || (!list.on && list.full)} title={!list.on && list.full ? 'Three is the most: take one off first' : undefined} onClick={() => void turn()}><Icon name={list.on ? 'check' : 'steering-wheel'} size={18} />{list.on ? 'Practising' : 'Practise this'}</button> : null}
          <button type="button" class="k-icon-btn" aria-label="Corner before" onClick={() => st.corner(-1)}><Icon name="caret-left" size={20} /></button>
          <button type="button" class="k-icon-btn" aria-label="Next corner" onClick={() => st.corner(1)}><Icon name="caret-right" size={20} /></button>
          <button type="button" class="k-icon-btn cs-panel-x" aria-label="The whole lap" onClick={() => st.whole()}><Icon name="x" size={20} /></button>
        </span>
      </header>
      <div class="cs-panel-in">
        <Cells st={st} c={c} full />
        <div class="cs-panel-says">
          {focus ? <p>{partSays(answer, c.part, { names, focus })}</p> : null}
          {spread ? <p class="cs-brakes">{spread.told ? <><b class="tnum">~{spread.apart} {U.dist}</b> between the brake points: {who(spread.early)} first, {who(spread.late)} last.</> : <>{slots.length > 2 ? 'All' : 'Both'} brake at about the same place.</>}</p> : null}
          {hasOwn(answer, c, slots) ? <p><button type="button" class="k-btn small" onClick={() => showOwn(st, c)}><Icon name="camera" size={18} />See each brake point</button></p> : null}
          {pass ? <p>{pass.told ? `Your lap ${pass.best.n} took ${(pass.best.ms / 1000).toFixed(2)} s here, ${(pass.byMs / 1000).toFixed(2)} s quicker than this one.` : `None of your ${pass.of} other laps was quicker here by more than GPS can tell.`}</p> : null}
          {spread ? <p class="cs-foot">Braking is read from GPS speed, not a pedal. Nearer than ~{spread.limit} {U.dist} counts as one place: a fix and a half of GPS, a rule and not a measurement.</p> : null}
        </div>
      </div>
      <Later load={always} with={{ st, corner: c }} quiet />
    </section>
  )
}
