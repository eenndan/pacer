// The corner that is chosen, in full (WEB-253): how each lap came to it, went through and left it, how far apart they brake and how well GPS can
// tell; what my own other laps did there, and a press to put it on my card for the next session.
import { U, hundredths } from '../app/format'
import { Icon } from '../kit/Icon'
import { DeltaPill } from '../kit/marks'
import { Later, useAsync } from '../social/ui'
import { nameIn } from './names'
import { Cells } from './CornerCards'
import { PickCorner } from './PickCorner'
import { hasOwn, showOwn } from './ownBrake'
import { brakeSpread, partSays } from './say'
import { type Studio, useStudio } from './store'
import { type CornerCard, partLevel } from './types'

const work = () => import('./mine'), inside = () => import('./Inside'), always = () => import('./Usual').then((m) => ({ default: m.Always }))
/** My lap on the table that this browser has the recording of, and the recording. */
function useMine(st: Studio) {
  const slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), outline = useStudio(st, (s) => s.outline)
  const order = [focus, ...slots.map((_, i) => i)].filter((i, k, all) => slots[i]?.post.mine && all.indexOf(i) === k)
  return useAsync(async () => {
    for (const i of order) { const m = await work(), src = await m.sourceFor(slots[i]!); if (src) return { m, src, slot: i, best: await m.passes(src, slots[0]!, slots[i]!, outline).catch(() => () => null) } }
    return null
  }, [slots.map((x) => `${x.key}${x.tele ? 1 : 0}`).join(' '), focus], 'still').data ?? null
}

export function CornerPanel(props: { st: Studio; corner: CornerCard; /** Its figures stand beside the films (Desk.tsx): what is there is not here once more, neither to be seen nor to be read out. Of three laps and more the table there is the short one. */ beside?: boolean }) {
  const { st, corner: c, beside } = props, answer = useStudio(st, (s) => s.answer)!, slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), odd = useStudio(st, (s) => s.odd)[c.part], part = answer.parts[c.part]!
  const mine = useMine(st)
  const names = slots.map((x) => nameIn(slots, x)), spread = brakeSpread(answer, c), pass = mine?.best(c.n, part, mine.slot) ?? null, says = focus ? partSays(answer, c.part, { names, focus }) : ''
  const who = (i: number) => <span class="cs-who"><i class="cs-dot" data-slot={i} aria-hidden="true">{i + 1}</i>{names[i]}</span>
  return (
    <section class="cs-panel" tabIndex={-1} aria-label={`C${c.n} in full`}>
      <header>
        <b>C{c.n}</b><span>{c.left ? 'Left' : 'Right'} {Math.round(Math.abs(c.turnDeg))}°</span>
        {focus ? <DeltaPill keep s={st.lossMs(c.part) / 1000} level={partLevel(part, 0, focus) / 1000} size="m" /> : null}
        <span class="cs-panel-do">
          <PickCorner st={st} corner={c} />
          <button type="button" class="k-icon-btn" aria-label="Corner before" onClick={() => st.corner(-1)}><Icon name="caret-left" size={20} /></button>
          <button type="button" class="k-icon-btn" aria-label="Next corner" onClick={() => st.corner(1)}><Icon name="caret-right" size={20} /></button>
          <button type="button" class="k-icon-btn cs-panel-x" aria-label="The whole lap" onClick={() => st.whole()}><Icon name="x" size={20} /></button>
        </span>
      </header>
      <div class="cs-panel-in">
        {beside && slots.length < 3 ? null : <Cells st={st} c={c} full />}
        <div class="cs-panel-says">
          {says ? <p>{says}</p> : null}
          {odd ? <p class="cs-odd">{odd}.</p> : null}
          {/* Of two laps the line above has it already, where it was told. */}
          {spread && !(spread.told && slots.length < 3 && / brakes? /.test(says)) ? <p class="cs-brakes">{spread.told ? <><b class="tnum">~{spread.apart} {U.dist}</b> between the brake points: {who(spread.early)} first, {who(spread.late)} last.</> : <>{slots.length > 2 ? 'All' : 'Both'} brake at about the same place.</>}</p> : null}
          {beside ? null : <Later load={inside} with={{ st, corner: c }} quiet />}
          {hasOwn(answer, c, slots) ? <p><button type="button" class="k-btn small" onClick={() => showOwn(st, c)}><Icon name="camera" size={18} />See each brake point</button></p> : null}
          {pass ? <p>{pass.told ? `Your lap ${pass.best.n} took ${hundredths(pass.best.ms)} s here, ${hundredths(pass.byMs)} s quicker than this one.` : `None of your ${pass.of} other laps was quicker here by more than GPS can tell.`}</p> : null}
          {spread ? <p class="cs-foot">Braking is read from GPS speed, not a pedal. Nearer than ~{spread.limit} {U.dist} counts as one place: a fix and a half of GPS, a rule and not a measurement.</p> : null}
        </div>
      </div>
      <Later load={always} with={{ st, corner: c }} quiet />
    </section>
  )
}
