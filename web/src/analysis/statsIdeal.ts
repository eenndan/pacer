// WEB-65: the Stats page's IDEAL LAP section (stats_ideal.IdealSection over the ideal's
// SegmentBests, corner_model.SegmentBests.decomposition / donor_net / sample): the two stitched
// target tiles (the ideal lap with its lap count, and what it leaves on the table against your best
// lap), the sample sentence under them, the DECOMPOSITION table — per segment of the corner/straight
// partition the time your best lap gives away there, how many clean laps drove it at least as fast,
// and the lap that set the minimum — ranked by gain × beat/n, from IDEAL_GAIN_FLOOR up, and the note
// that makes the listed rows and the tile add up. Each row's hover (the ranking's arithmetic and,
// where its donor paid for the gain next door, the give-back clause) is ported as `tip`.
//
// Off the SegmentBests ideal.ts already builds (the summary strip's number): nothing recomputed.
// Hidden where the desktop hides it: no partition, one lap winning every segment, or a best lap
// with no row. The tiles' mute (set_target_tile) is provisional OR a degraded clock; the web knows
// the media clock but not GPS-low (the rejected-fix share is not ported), so `muted` misses that one
// case. A row click rings its corner (a straight: the corner feeding it), `ring`. DOM-free.

import type { SegmentBests } from './ideal'
import { donorIds, idealGapMs, msText, pyFixed } from './ideal'
import { pairwiseSum } from './channels'
import { fmtTime, pyRound } from './statsTables'

const DASH = '—'
export const IDEAL_GAIN_FLOOR = 0.05
export const IDEAL_COLUMNS = ['Segment', 'Gain (s)', 'Laps this fast', 'Best on lap'] as const
const NOISE_CLAUSE = 'GPS noise lowers it too: a minimum keeps each piece\'s luckiest timing, so part of the gap is ' +
  'timing luck, not time to find, and no single recording can measure how much.'

export interface IdealSectionView {
  tiles: { caption: string; value: string }[]
  muted: boolean
  sample: string
  rows: { cells: string[]; ring: number | null; tip: string }[]
  note: string
}

/** SegmentBests.display_label */
export function displayLabel(sb: SegmentBests, j: number): string {
  if (j % 2) return `C${sb.cids[(j - 1) / 2]}`
  const left = j ? `C${sb.cids[j / 2 - 1]}` : 'S/F'
  const right = j / 2 < sb.cids.length ? `C${sb.cids[j / 2]}` : 'S/F'
  return `${left} → ${right}`
}

/** SegmentBests.ring_cid (the wrap: the S/F straight is fed by the last corner) */
function ringCid(sb: SegmentBests, j: number): number | null {
  if (!sb.cids.length) return null
  const k = j % 2 ? (j - 1) / 2 : j / 2 - 1
  return sb.cids[k < 0 ? sb.cids.length + k : k]!
}

/** SegmentBests.donor_net: (net, around), or null. */
function donorNet(sb: SegmentBests, seg: number, lap: number): [number, number[]] | null {
  const donor = sb.donors[seg]
  if (donor === null || donor === undefined || donor === lap || !sb.lapIds.includes(lap)) return null
  const a = sb.lapIds.indexOf(lap), b = sb.lapIds.indexOf(donor)
  const ok = (j: number) => sb.admitted[a]![j]! && sb.resolved[a]![j]! && sb.admitted[b]![j]! && sb.resolved[b]![j]!
  if (!ok(seg)) return null
  const around = [seg - 1, seg + 1].filter((j) => j >= 0 && j < sb.bests.length && ok(j))
  let net = 0
  for (const j of [seg, ...around]) net += sb.times[a]![j]! - sb.times[b]![j]!
  return [net, around]
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** IdealSection.refresh's texts; null where the section is hidden. `best`: Bests.best_lap_id. */
export function idealSection(sb: SegmentBests | null, best: number | null, provisional: boolean, estimated: boolean): IdealSectionView | null {
  if (!sb || best === null || donorIds(sb).length === 1) return null
  const i = sb.lapIds.indexOf(best)
  if (i < 0) return null
  const row = sb.times[i]!
  const nSeg = sb.bests.length
  // SegmentBests.decomposition: every admitted segment, ranked by -(gain × beat / n), stable
  const rows: { j: number; gain: number; beat: number; n: number; donor: number | null; priority: number }[] = []
  for (let j = 0; j < nSeg; j++) {
    if (!sb.admitted[i]![j]) continue
    let beat = 0, n = 0
    sb.lapIds.forEach((_, k) => { if (sb.admitted[k]![j]) { n++; if (sb.times[k]![j]! <= row[j]!) beat++ } })
    const gain = row[j]! - sb.bests[j]!
    rows.push({ j, gain, beat, n, donor: sb.donors[j] ?? null, priority: n ? gain * beat / n : 0 })
  }
  rows.sort((a, b) => b.priority - a.priority)
  const total = sb.total
  const donors = donorIds(sb).length, corners = sb.cids.length, straights = nSeg - corners
  const sample = `Stitched from ${donors} of your ${sb.lapIds.length} clean laps, across the ${plural(corners, 'corner')} and ` +
    `${plural(straights, 'straight')} Pacer found here. Both counts set it: the ideal is the minimum over those laps of ` +
    'those pieces, so more laps find a lower one and a different set of corners cuts it differently. ' + NOISE_CLAUSE
  // numpy's sum (pairwise) of the best lap's own segments, as `sb.times[...].sum()`
  const bestS = pairwiseSum(row, 0, row.length)
  const gapText = msText(idealGapMs(bestS, total), 2)
  const shown = rows.filter((r) => r.gain >= IDEAL_GAIN_FLOOR), rest = rows.filter((r) => r.gain < IDEAL_GAIN_FLOOR)
  const giveBack = (r: typeof rows[number]): string => {
    const got = donorNet(sb, r.j, best)
    if (got === null || r.gain - got[0] < IDEAL_GAIN_FLOOR) return ''
    const [net, around] = got
    const lap = `Lap ${r.donor! + 1}`, where = around.map((j) => displayLabel(sb, j)).join(' and ')
    if (net <= 0) return ` ${lap} gave all of it back in ${where}: a line trade-off or a misplaced GPS edge, not free time.`
    return ` ${lap} gave ${pyFixed(r.gain - net, 2)} s of it back in ${where}.`
  }
  const out = shown.map((r, k) => {
    const label = displayLabel(sb, r.j), g = pyFixed(r.gain, 2)
    return { ring: ringCid(sb, r.j), cells: [label, g, `${r.beat} / ${r.n}`, r.donor === null ? DASH : String(r.donor + 1)],
      tip: `${label}: your best lap gave away ${g} s here. ${r.beat} of ${r.n} clean laps drove it at least as fast as your ` +
        `best lap did${r.donor === null ? '' : `; the quickest was lap ${r.donor + 1}`}. Ranked ${k + 1} of ${shown.length} by ` +
        `${g} × ${r.beat}/${r.n} = ${pyFixed(r.priority, 3)}.` + giveBack(r) }
  })
  let shownS = 0
  for (const r of shown) shownS += pyRound(r.gain, 2)
  shownS = pyRound(shownS, 2)
  const gapS = Number(gapText), restS = pyRound(gapS - shownS, 2)
  const f2 = (v: number) => pyFixed(v, 2), fl = f2(IDEAL_GAIN_FLOOR)
  let note: string
  if (!shown.length) {
    note = `No segment holds ${fl} s or more of the ${f2(gapS)} s: the ${rest.length} segments hold it between them, under ` +
      `${fl} s each, so none is listed.`
  } else {
    const lead = shown.length === 1 ? `This ${shown.length} segment holds` : `These ${shown.length} segments hold`
    const tail = rest.length === 1 ? `holds ${f2(restS)} s, under ${fl} s` : `hold ${f2(restS)} s between them, under ${fl} s each`
    note = `${lead} ${f2(shownS)} s of the ${f2(gapS)} s; the other ${rest.length} ${tail}. Ranked by gain × how often you ` +
      'have already matched your best lap there.'
  }
  return { tiles: [{ caption: `ideal lap · ${sb.lapIds.length} laps`, value: fmtTime(total) },
    { caption: 'on the table · vs your best', value: `${gapText} s` }],
  muted: provisional || estimated, sample, rows: out, note }
}
