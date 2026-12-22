// WEB-77: the Stats page's tile and chart hovers, in the desktop's words — SESSION, PACE, SPEED · G,
// DRIVING and the IDEAL LAP tiles (stats_panel.StatsView.refresh / _set_distance /
// _refresh_driving / _refresh_g_provenance, stats_common.set_target_tile, stats_ideal), the
// DISTRIBUTIONS charts, their note and the friction circle. A second lazy chunk
// (StatsHoverTiles.js), fetched by the controller the first time a tile or chart is hovered, so the
// first table hover stays as fast as WEB-76 left it. Each text is held string-equal to the real
// widget's toolTip() by dump_hovers.py → fixtures/hovers.json → check.mjs.
//
// What it reads is all on the page already: the tiles' captions and values (their shortfalls), the
// clean laps (the PACE shortfalls: stats.pace_figures' gates, recomputed from them), Session.g (the
// provenance forms), the provisional line and stats.tiles.tip — the two figures the worker alone
// has (the distance's kept share, the slowest moment and its lap) and the degraded clock's sentence.

import type { Session } from '../contracts'
import { pyFixed } from './ideal'
import { lateralWhy } from './statsHovers'
import { unitOf } from './mph'

const NO_G = 'no accelerometer in this recording — lateral g, braking g and grip are unavailable'
const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`
const both = (a: string, b: string) => `${a}\n\n${b}`

/** stats.Shortfall: need clean laps (`run`: that many in a row, `of` in all) against `have`. */
interface Short { need: number; have: number; run?: boolean; of?: number }
/** stats.shortfall_sentence: the figure's name (up to its first " · "), sentence case for a word. */
export function shortSentence(caption: string, w: Short): string {
  const name = caption.split(' · ')[0]!
  const fig = /^[\x00-\x7f]/.test(name) ? name[0]!.toUpperCase() + name.slice(1) : name
  const need = plural(w.need, 'clean lap')
  if (!w.run) return `${fig} needs ${need}; this session has ${w.have}.`
  const has = w.of === undefined || w.of === w.have ? String(w.have) : `${plural(w.of, 'clean lap')}, at most ${w.have} in a row`
  return `${fig} needs ${need} in a row; this session has ${has}.`
}

/** set_target_tile's note: provisional timing first, else the degraded clock's detail(). */
const target = (tip: string, s: Session): string => {
  const note = s.track.provisional ? PROV : s.stats?.tiles?.tip?.mute
  return note ? both(note, tip) : tip
}

/** stats.pace_figures' gates over the page's clean laps: [clean laps, longest run in a row]. */
function cleanRun(s: Session): [number, number] {
  let n = 0, run = 0, cur = 0, last = -2
  for (const l of [...s.laps].sort((a, b) => a.n - b.n)) {
    if (!l.clean) continue
    n++
    cur = l.n === last + 1 ? cur + 1 : 1
    last = l.n
    run = Math.max(run, cur)
  }
  return [n, run]
}

/** A PACE tile's hover (refresh's set_shortfall loop and the rolling best's target tile). */
function paceTip(name: string, caption: string, s: Session): string | null {
  const [n, run] = cleanRun(s)
  const whole: Short | null = n ? null : { need: 1, have: 0 }
  const tip = (w: Short | null, t: string) => w ? (t ? both(shortSentence(caption, w), t) : shortSentence(caption, w)) : t || null
  if (name === 'best lap' || name === 'median lap') return tip(whole, '')
  if (name === 'median') return null
  if (name === 'σ lap') return tip(whole ?? (n < 3 ? { need: 3, have: n } : null), SIGMA)
  if (name === 'race pace') return tip(whole ?? (run < 3 ? { need: 3, have: run, run: true, of: n } : null), RACE)
  if (name === 'trend') return tip(whole ?? (n < 6 ? { need: 6, have: n } : null), TREND)
  if (name !== 'best rolling') return null
  // best rolling: the level note, the PACE heading's lack, its own run, then the target's mute
  const level = caption.endsWith(' · level')
  let t = level ? both(`Within timing precision (under ${s.timing?.media ? '0.15' : '0.07'} s apart): level with the best lap as far as the timing can tell.`, ROLLING) : ROLLING
  const shown = s.stats?.pace?.rows.find((r) => r.caption.startsWith('best rolling'))?.value !== '—'
  if (!shown && whole) t = both(shortSentence('Best rolling', whole), t)
  if (n && run < 2) t = both(shortSentence('best rolling', { need: 2, have: run, run: true, of: n }), t)
  return target(t, s)
}

/** stats_panel._refresh_g_provenance's DRIVING text: the IMU contrast, or the GPS-derived form. */
export const drivingTip = (s: Session): string => {
  const why = lateralWhy(s.g)
  return D_INTRO + (why === null ? D_IMU : dGps(why)) + D_TAIL + D_COAST
}

/** A tile's hover by its caption as printed (null: the desktop tile has none). */
export function tileHover(caption: string, s: Session): string | null {
  const name = caption.split(' · ')[0]!
  const tiles = s.stats?.tiles, g = s.g, why = lateralWhy(g)
  const lack = tiles?.driving?.heading.endsWith('needs 1 clean lap')
    ? { need: 1, have: s.laps.filter((l) => l.clean).length } : null
  switch (name) {
    case 'laps': return LAPS
    case 'GPS trace': return DURATION
    case 'runs': return RUNS
    case 'top speed': return VMAX
    case 'distance': {
      const kept = tiles?.tip?.kept
      if (kept == null) return null
      if (kept < 0.5) return `Not shown: only ${pyFixed(kept * 100, 0)}% of this trace's GPS steps are physically possible at the speed the same trace reports — the rest are dropped fixes, so a path length would be a fiction. The recorded time and the lap statistics are unaffected.`
      return both(kept >= 0.99 ? 'Path length of the recorded trace (the sum of its GPS steps).'
        : `Path length of the recorded trace. ${pyFixed((1 - kept) * 100, 0)}% of the raw steps were rejected as impossible at the speed the same trace reports (dropped GPS fixes) and are not counted.`, ODOMETER)
    }
    case 'slowest point': {
      const w = tiles?.tip?.slow, [unit, k] = unitOf(s)
      return w ? `${SLOW_BASE} Over ${plural(w[0], 'clean lap')} here. The single slowest moment was ${pyFixed(w[1] * k, 1)} ${unit} on lap ${w[2] + 1}: one lap, not how you drive the corner (traffic, a mistake or an off can put a lap there).` : SLOW_BASE
    }
    case 'peak lateral g': return !g ? peakLatNo(NO_G) : why === null ? PEAK_LAT : peakLatGps(why)
    case 'peak braking g': return !g ? peakBrakeNo(NO_G) : why === null ? PEAK_BRAKE : peakBrakeGps(why)
    case 'on the brakes / lap': case 'brake events / lap': case 'coasting / lap': case 'longest coast':
      return lack ? both(shortSentence(name, lack), drivingTip(s)) : drivingTip(s)
    case 'grip envelope': return lack ? both(shortSentence(name, lack), GRIP) : GRIP
    case 'ideal lap': return target(THEO + SAMPLE, s)
    case 'on the table': return target(GAP + SAMPLE, s)
  }
  return paceTip(name, caption, s)
}

/** The charts' hovers: BAND_TOOLTIP (heading and both charts), GG_TOOLTIP (the friction circle) and
 *  the band note's method — `bandNote:<speed shown 0/1><lateral shown 0/1>`. */
export function chartHover(key: string, s: Session): string | null {
  const why = lateralWhy(s.g)
  if (key === 'bands') return BAND
  if (key === 'gg') return why === null ? GG : ggGps(why)
  if (key === 'driving') return drivingTip(s)
  if (!key.startsWith('bandNote:')) return null
  const m = [BM_BARS]
  if (key[9] === '1') m.push(BM_SPEED)
  if (key[10] === '1') m.push(why === null ? BM_LAT : bmLatGps(why))
  return m.join('\n\n')
}

/** The desktop's constants verbatim (stats_panel, stats_common, stats_ideal, stats, lap_table). */
// stats_panel.StatsView._build's fixed tile tooltips
const LAPS = 'Valid laps · ⊘ band-excluded · ⚠ laps kept out of the bests (GPS dropout, left the line the other laps drive, timed across a missing chapter)'
const DURATION = "How long the GPS trace runs, first kept fix to last. The footage can be longer: the camera records before the GPS has a fix, and the DATA TRUST card's GPS-quality line spans the whole footage."
const RUNS = "How many separate runs on track this recording holds. A run ends where the recording holds time that was not analysed as a lap — a pit stop, a spin, laps a GPS dropout flagged — measured on the app's own timing clock, never on the GPS UTC epoch (which studio/load.py does not trust across a chapter seam)."
const VMAX = "Max 3D GPS speed across the valid laps (10 Hz), ⚠ laps included: it is the receiver's own speed at real fixes, and a GPS hole has no fix to inflate it."
const SLOW_BASE = "Your typical lap's slowest speed — the median, over your clean laps, of each lap's minimum, wherever on the lap it fell. That is usually in the tightest corner, but it is a point, not a corner: CORNERS' apex speeds can differ. STINTS' Slowest point is the same figure per run."
const ODOMETER = "Distance is measured along the GPS trace as smoothed at load, which rounds every corner off, so it reads about 1-3% short of the distance actually driven (more across a GPS dropout, which it bridges with a straight line); an average speed, being that distance over the time, reads low by the same share."
const PEAK_LAT = "Peak |lateral g| over the clean laps — IMU lateral, the GPS-cross-checked axis (see DATA TRUST)."
const peakLatGps = (why: string) => "Peak |lateral g| over the clean laps — derived from the GPS trajectory (" + why + "), not an accelerometer reading (see DATA TRUST)."
const peakLatNo = (why: string) => "Peak |lateral g| over the clean laps. Empty here: " + why + " (see DATA TRUST)."
const PEAK_BRAKE = "Peak SUSTAINED deceleration over the clean laps — the GPS speed derivative (the validated longitudinal; the raw IMU forward axis is vibration-inflated), smoothed over 0.35 s. A 0.35 s window lowers a peak, so this reads under the instantaneous spike on purpose: the spike is GPS quantization noise, not grip. 10 Hz GPS also quantizes brake onsets by ~1.5 m.\n\nIT IS NOT THE NUMBER THE BRAKE COUNTS COME FROM. Every brake event on this page — the two braking DRIVING tiles, the Brake s column, the BRAKING table, the map's glyphs — is detected on the SAME axis with no window at all, so an individual event's peak deceleration normally runs ABOVE this figure rather than under it. (The time on the brakes inside those events, and the two COASTING tiles, read a third filter on that axis with a window of its own — see DRIVING.) One axis, three filters, for three jobs."
const peakBrakeGps = (why: string) => "Peak braking deceleration over the clean laps — the GPS speed derivative, like the rest of this recording's g-meter, which is DERIVED FROM THE GPS TRAJECTORY (" + why + ").\n\nIT DOES NOT CARRY THE 0.35 s WINDOW an IMU-driven meter's braking axis is smoothed on: that smoothed series is built only on the accelerometer path and is absent here, so this is the derivative as ~10 Hz of GPS gives it rather than a SUSTAINED peak — and 10 Hz cannot see a spike.\n\nIT IS STILL NOT THE NUMBER THE BRAKE COUNTS COME FROM. Every brake event on this page — the two braking DRIVING tiles, the Brake s column, the BRAKING table, the map's glyphs — is detected on its own copy of that derivative, rebuilt on each lap's own fixes (see DRIVING). One axis, more than one filter."
const peakBrakeNo = (why: string) => "Peak braking deceleration over the clean laps. Empty here: " + why + " (see DATA TRUST)."
const D_INTRO = "Braking / lap is your time ON THE BRAKES and brake events / lap how often you braked; the two coasting tiles are off-power time. All four are DETECTED on each lap's own ~10 Hz GPS fixes (the speed's rate of change), not read off the tiles above, and brake and coast read that rate through different windows, because the two tests have opposite shapes.\n\nA BRAKE EVENT opens when the deceleration passes this session's OWN brake threshold (derived from this recording's braking, not fixed) and is released on hysteresis; the fragments of one braking manoeuvre are re-fused into one event. Onsets are found with NO smoothing window at all"
const D_IMU = ", unlike the 0.35 s one the peak-braking tile and the friction circle above are drawn on"
const D_TAIL = ": an onset is a step, and a centred window smears exactly the thing being detected.\n\nON THE BRAKES is NOT an event's length: the hysteresis holds an event open until the deceleration falls under 0.35 × the threshold, through the light lead-in and the lift-off tail, and one event can bridge two applications. The time counts only where the deceleration, smoothed over the 0.5 s window the coasting figures use, is at or past the threshold — the other side of the coast band, so no moment is both. GPS noise adds time on the brakes, so the same driving reads more on a noisier recording: compare it only between sessions of similar GPS quality. BRAKE EVENTS counts the events, one per brake glyph on the map: two applications with no hard return to power between them can count once, and a brief dab counts too.\n\n"
const D_COAST = "A COAST is off-power deceleration inside a band from 0.03 g up to that same threshold, held for at least 0.25 s. Staying in a band is the opposite shape from an onset, and the band is narrower than the bare rate's own noise, so it is measured on a 0.5 s window. The band, the minimum duration and that window are the whole instrument: this is time that passed all three tests, not every moment the driver was off the throttle."
const dGps = (why: string) => " — and on this recording that is no longer a contrast with the tiles above: THE G-METER IS DERIVED FROM THE GPS TRAJECTORY (" + why + "), so the 0.35 s window the peak-braking tile and the friction circle carry on an IMU-driven meter is absent from them too"
const GRIP = "The session's demonstrated combined-g ceiling: the 98th percentile of hypot(lateral, longitudinal) over the clean laps — the dashed ring on the friction circle, which still draws every valid lap's samples — and the same robust convention the per-corner grip normalises to. ESTIMATED (lateral-dominant)."
const SIGMA = "σ counts every clean lap, a spin included, so one bad lap can carry it; the middle half spans the central 50 % of your clean laps, slowest of them minus fastest (their interquartile range). Neither removes a lap. The middle half is shown from 5 clean laps; under 0.07 s it is inside the timing precision of a gap between two laps and reads < 0.07 s."
const RACE = "The best average of 3 CONSECUTIVE clean laps — your sustained pace, next to the single glory lap."
const ROLLING = "Best rolling — the fastest single complete loop regardless of where it starts: the minimum time from passing any track position to passing it again one lap later (windows spanning a GPS-dropout ⚠ lap are excluded). A reference target, not a lap you drove."
const TREND = "Robust lap-time trend over the session (Theil–Sen median slope — one traffic lap can't fake it). Negative = getting faster. Shown from 6 clean laps up."
const THEO = "Ideal lap — your quickest time through each corner and each straight, stitched into one lap. A reference target, not a lap you drove: no single lap was this fast all the way round, but every piece of it is a piece you drove. The table below says where it lives."
const GAP = "What the ideal lap says is still on the table: your best lap minus the stitched ideal lap. It is time you have already demonstrated, one segment at a time, on laps you drove — not a simulation and not a lap record."
const SAMPLE = "\n\nIt is a MINIMUM over the clean laps counted under the tiles, so it is partly a measure of how many laps you recorded: on the recordings measured it falls roughly 0.2 to 0.7 s per doubling of lap count and keeps falling — there is no floor it settles on. It also moves when the corners are re-detected, which happens every time you drag the start/finish line. And every piece is timed off GPS: an error at a piece's edge makes a lap read quick on one side of it and slow on the other. A minimum keeps the quick side, so the ideal tends to read too fast and the gap too large, more so on a noisier recording, by an amount no single recording can measure. Compare it with another session only when the two have a similar lap count, corner count and GPS quality."
const BAND = "Where a lap's time actually goes, band by band — the distribution the SPEED · G peaks above are only the last bar of.\n\nThe comparison pools QUARTILES rather than showing your best lap against your median lap, because a single pair does not separate: measured over the clean laps of two real recordings the best lap's profile differs from the median lap's by no more than two laps picked at random do (the 60th and 54th percentile of every clean pair, for speed). Pooling a quarter of the session a side cuts the lap-to-lap noise without touching the fast/slow difference, and the split then clears a shuffled-label null on both recordings.\n\nThere is deliberately no braking-g distribution beside these two. The braking axis is the GPS speed derivative smoothed over 0.35 s (the IMU forward axis is vibration-inflated), so its shape is largely the smoother's; it also separated fastest from slowest more weakly than either chart here. The friction circle below shows that axis against this one."
const GG = "The friction circle: every g-meter sample on the valid laps — lateral g across, longitudinal g up (accelerating) / down (braking). A driver using the tyre fills the rim of the circle; rings every 0.5 g. The dashed envelope ring is taken over the clean laps only: a ⚠ lap's samples are drawn, not counted. Longitudinal is the validated GPS-derived signal (the IMU forward axis is vibration-inflated), smoothed over 0.35 s — so the cloud's top and bottom are SUSTAINED braking and acceleration, not the instantaneous spikes a raw derivative shows.\n\nThe two axes are not on one window. Lateral is the accelerometer boxcarred over 0.15 s; longitudinal is the GPS derivative over 0.35 s — so combined g, including the dashed envelope ring, has no single window: this cloud is smoothed more in height than in width. Measured on two recordings, putting both axes on the lateral's window leaves the width untouched and grows the braking extent 9-13 % and the acceleration extent 22-26 %. Read the circle for WHERE you load the tyre, not for an exact aspect ratio."
const ggGps = (why: string) => "The friction circle: every g-meter sample on the valid laps — lateral g across, longitudinal g up (accelerating) / down (braking). A driver using the tyre fills the rim of the circle; rings every 0.5 g. The dashed envelope ring is taken over the clean laps only: a ⚠ lap's samples are drawn, not counted.\n\nBOTH AXES ARE DERIVED FROM THE GPS TRAJECTORY on this recording (" + why + "), so neither is an accelerometer reading: lateral is speed x yaw rate, longitudinal the speed derivative, both taken off the same 10 Hz trace and resampled to 50 Hz. The two different windows an IMU-driven meter mixes are absent here — and so is that meter's resolution, because 10 Hz cannot see a spike. Read the circle for WHERE you load the tyre, not for an exact extent."
const BM_BARS = "Bars are your average clean lap: the seconds it spends in each band, weighted by TIME and not by sample count, so a chart's bands sum to that lap's measured time (a GPS dropout is an absence rather than a band, and those laps are out of both charts)."
const BM_SPEED = "Speed comes from the 10 Hz GPS trace, where every sample is a real 100 ms of driving."
const BM_LAT = "Lateral g comes from the accelerometer, which the g-meter boxcars over 0.15 s and resamples to 50 Hz before anything reads it — five times the GPS rate, which is why the distribution is worth drawing at all, but a filtered series and not the sensor's raw 200 Hz."
const bmLatGps = (why: string) => "Lateral g is derived from the GPS trajectory on this recording (" + why + "): speed x yaw rate off the same 10 Hz trace as the speed chart, resampled to 50 Hz. It is not an accelerometer reading and carries none of the accelerometer's filter chain, so these bands resolve what 10 Hz of GPS can see — the shape of the distribution rather than its fine structure."
const PROV = "Provisional timing — see the map to set the start/finish line."
