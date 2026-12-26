// WEB-155: comparing two laps AT ONE PASS (CentralView.compare_at_corner, compare_pass_with_typical, and
// CompareController's transport for a pair at a pass) — a lazy chunk, fetched at the click or once a pass plays. Which laps,
// the refusals, the words and the readout are analysis/typical.ts's; this puts them on the two videos:
//   * a corner's typical pass beside the best lap's (Coaching ▸ Compare): both go through it, over and over, as a corner does on Compare's own page (SRV-74;
//     the desktop has them paused at their own entry, as somebody who asked for less motion has them here);
//   * the pass being studied beside the typical one ("vs typical" by Loop and Slow): both play from their own lead-in;
//   * each video stops at its OWN clip's end. Space is the pair's: either playing, both pause; paused, both go on but the one
//     parked at its end; both parked, the pass again from both starts. Loop does that each time both are parked;
//   * paused, pane B is put once where pane A is on track, inside its own clip; playing is real time (ComparePane.tsx);
//   * a video that leaves its clip ends it: two whole laps are compared on Compare's own page (SRV-73).
// Leaving (C, Esc, a lap pick, a moved line) is app/pass.ts's, which also frames the pass, rings it and has its keys.

import { clipEnd, covers } from '../analysis/beside'
import { interpAt } from '../analysis/lag'
import { label, mediaAt } from '../analysis/pass'
import { LEVEL_S } from '../analysis/quickest'
import { Anchor, anchorTip, coachCaption, coachPass, coachStatus, coachTip, refusal, toSecond, stretchOf, versus, versusCaption, versusStatus, versusTip } from '../analysis/typical'
import type { Lap, Session } from '../contracts'
import { reducedMotion } from '../kit/theme'
import type { VideoSync } from '../video/videoSync'
import { quietly, stage, tell } from './pass'
import { store } from './store'

const PARK_S = 0.05, SLACK_S = 0.5, LAND_MS = 4000 // compare_controller.CLIP_ARM_MARGIN_S, ANCHOR_SLACK_S

/** What ComparePane lends: the two players and how to paint them. */
export interface PairHost {
  A: VideoSync
  B: VideoSync
  /** One frame, seconds. */
  frame: number
  /** Pane B's media second where pane A is at `t`. */
  place(t: number): number | null
  show(side: 0 | 1, d: number | null, neutral: boolean): void
  clock(t: number): void
}
/** The store's `at`: the comparison of laps `a` and `b` is at one pass. */
export interface AtPass {
  a: number
  b: number
  /** WEB-170: what the comparison's video needs of it: the stretch, both printed times, the level step. */
  key: number
  times: [number, number]
  levelS: number
  laps: Lap[]
  /** The sector lines by identity: `sectorsRev` moves with a notice's end as well (WEB-307). */
  lines: Session['sectorLines']
  caption: string
  tip: string
  /** WEB-171: what the big readout says beside the gap: "Δtyp" or "Δbest", and the stretch (central_view._HERO_BASE_NAMES). */
  name: string
  stretch: string
  /** Pane B is up: the pair has a transport. */
  driven: boolean
  looping: boolean
  loop(on: boolean): void
  /** Space, ▶ and a click on either picture; false while no pane B is up. */
  toggle(): boolean
  /** Both stop, also where they only wait to play. */
  stop(): void
  /** Pane A was sought by the driver. */
  moved(): void
  drive(h: PairHost): { stop(): void; still(): void }
}

function enter(s: Session, key: number, laps: [number, number], times: [number, number], levelS: number, caption: string, say: string, rolling: boolean, name: string, looping = false): void {
  const ea = stretchOf(s, laps[0], key), eb = stretchOf(s, laps[1], key)
  if (!ea || !eb) return tell(`Lap ${laps[ea ? 1 : 0]}'s pass has no clip`, true)
  const anchor = new Anchor(s, laps, key, ea, eb, ...times, levelS), of = laps.map((n) => s.laps.find((l) => l.n === n))
  const clip = [ea, eb].map((e, i) => [mediaAt(s, e[2]), Math.min(mediaAt(s, e[3]), clipEnd(s, of[i]))] as const)
  const first = [ea, eb].map((e, i) => (rolling ? clip[i]![0] : mediaAt(s, e[0])))
  const tel = (t: number): number => interpAt(t, s.mediaT, s.t, { j: 0 })
  let go: ((to: number[], playing: boolean) => void) | null = null
  let toggle: (() => void) | null = null, stop = (): void => {}, busy = (): boolean => false, jumped = false
  const at: AtPass = {
    a: laps[0], b: laps[1], key, times, levelS, laps: s.laps, lines: s.sectorLines, caption, tip: anchorTip(anchor), name, stretch: label(key), driven: false, looping,
    loop(on) {
      at.looping = on
      if (on && !busy()) toggle?.()
    },
    toggle: () => (toggle?.(), toggle !== null),
    stop: () => stop(),
    moved: () => void (jumped = true),
    drive({ A, B, frame, place, show, clock }) {
      const S = [A, B], t = [NaN, NaN], run = [false, false], parked = [false, false]
      let armed = false, wait: { to: number[]; play: boolean; ok: boolean[] } | null = null
      let rest = NaN, timer = 0, still = false
      const play = (i: number): void => {
        if (i && still) return
        run[i] = true
        parked[i] = false
        quietly(() => S[i]!.play())
      }
      const land = (): void => { // both pictures are there: off together, or the entry shown
        clearTimeout(timer)
        const w = wait
        wait = null
        rest = t[0]!
        if (w?.play) { play(0); play(1) }
      }
      go = (to, playing) => {
        clearTimeout(timer)
        run.fill(false)
        parked.fill(false)
        wait = { to, play: playing, ok: [false, false] }
        quietly(() => { A.pause(); A.seek(to[0]!) })
        B.pause()
        B.seek(to[1]!)
        timer = window.setTimeout(land, LAND_MS)
      }
      const starts = (): void => go!(clip.map((c) => c[0] + frame / 2), true)
      /** Pane B where pane A is, and never out of its clip. */
      const settle = (): void => {
        rest = A.currentT
        const p = place(rest)
        if (p === null) return
        const to = Math.min(Math.max(p, clip[1]![0]) + frame / 2, clip[1]![1])
        if (!(t[1]! <= to && to < t[1]! + frame)) B.seek(to)
      }
      const halt = (): void => {
        run.fill(false)
        quietly(() => A.pause())
        B.pause()
        settle()
      }
      busy = () => (wait ? wait.play : run[0]! || run[1]!) // Loop pressed while the two entries are still coming starts them
      stop = () => { if (wait) wait.play = false; else if (busy()) halt() }
      toggle = () => {
        if (wait) wait.play = !wait.play
        else if (busy()) halt()
        else if (parked[0] && parked[1]) starts()
        else for (const i of [0, 1]) if (!parked[i]) play(i)
      }
      const read = (): void => {
        // a slow machine's last picture can be well past the end it was stopped at: still that pass
        const in2 = ([0, 1] as const).every((i) => parked[i] || anchor.inside(i, tel(t[i]!)))
        if (in2) armed = true
        else if (armed && !wait) return void store.set({ at: null, refLapN: null }) // one of them left the pass
        for (const i of [0, 1] as const) {
          const [d, neutral] = armed ? anchor.value(i, tel(t[i]!)) : [null, true]
          show(i, d, neutral)
        }
      }
      const seen = (i: 0 | 1, now: number): void => {
        t[i] = now
        const [from, to] = clip[i]!
        if (i) clock(now)
        if (wait) {
          if (Math.abs(now - wait.to[i]!) < 2.5 * frame) wait.ok[i] = true
          if (wait.ok[0] && wait.ok[1]) land()
        } else if (run[i]) {
          // its clip's end is on screen (not only: it plays not yet, its picture there before its seek was told of, SRV-77); a chapter's end before that is not one: the next chapter goes on (WEB-174)
          if (!S[i]!.playWanted && !(S[i]!.video.ended && now < to - PARK_S)) {
            run[i] = false
            parked[i] = now >= to - PARK_S
            if (still) parked[1] = parked[0]!
            if (!busy()) {
              if (at.looping && parked[0] && parked[1]) starts()
              else settle()
            }
          } else if (S[i]!.stopAtT === null && now >= from - SLACK_S && now < to - PARK_S) S[i]!.stopAtT = to
        }
        if (!i && !wait) {
          if (run[0]) { // sought as it plays: B is put there once, and runs on
            if (jumped && Math.abs(A.aimT - now) < 1e-6) { jumped = false; settle(); if (!run[1]) play(1) }
          } else if (!run[1] || jumped) { // paused: a scrub, ← →, a step
            if (Math.abs(now - rest) > frame / 2) {
              // Moved by nobody, it is one picture more after the pause (WEB-174): at its end it is there still, or ▶ would go on past it.
              if (jumped) parked.fill(false)
              jumped = false
              if (run[1]) { run[1] = false; B.pause() }
              settle()
            }
          }
        }
        read()
      }
      // paused by something else (the system's keys, another tab): the pair
      const paused = (): void => { if (run[0] && !wait && A.video.paused && !A.video.ended && !A.playWanted) halt() }
      const rate = (): void => void (B.video.playbackRate = A.video.playbackRate)
      const offs = [A.onFrame((_i, x) => seen(0, x)), B.onFrame((_i, x) => seen(1, x)), A.onPlayLap(() => store.set({ refLapN: null }))]
      A.video.addEventListener('pause', paused)
      A.video.addEventListener('ratechange', rate)
      A.toggle = toggle // the player's ▶ and a click on either picture
      at.driven = true
      jumped = false
      rate()
      read()
      if (rolling) starts()
      else go(first.map((x) => x + 0.99 * frame), false) // the first picture at the entry or past it: a number, not the lead-in's dash
      store.set({}) // Loop and Slow are there now
      return {
        stop() {
          clearTimeout(timer)
          for (const f of offs) f()
          A.video.removeEventListener('pause', paused)
          A.video.removeEventListener('ratechange', rate)
          delete (A as Partial<VideoSync>).toggle
          at.driven = false
          go = toggle = null
          busy = () => false
          stop = () => {}
        },
        still() { // the machine cannot decode two: B shows stills, and waits at A's end
          still = true
          run[1] = false
          B.pause()
          parked[1] = parked[0]!
          if (parked[0] && !wait) { if (at.looping) starts(); else settle() }
        },
      }
    },
  }
  const alone = !store.get().files.length || !of.every((l) => covers(s, l))
  stage(s, at, { key, lapN: laps[0], from: clip[0]![0], to: clip[0]![1], text: say }, rolling, first[0]!, alone)
}

/** A Coaching row's Compare: `lost` and `why` are the row's own Time lost and words. */
export function compareCorner(s: Session, cid: number, lost: string, why: string, ranked: boolean): void {
  const p = ranked ? coachPass(s, cid) : null
  if (!p) return tell(coachTip(cid, p, ranked), true)
  enter(s, cid, [p.lapN, p.bestN], [p.passS, p.bestS], LEVEL_S, coachCaption(p), coachStatus(p, lost, toSecond(why)), !reducedMotion(), 'Δbest', !reducedMotion())
}
/** "Compare with my typical pass": lap `lapN`'s through `key`, a corner or (below 0) a sector. */
export function compareTypical(s: Session, lapN: number, key: number): void {
  const no = refusal(s, lapN, key), v = versus(s, lapN, key)
  if (no || !v) return tell(no ?? '', true)
  enter(s, key, [lapN, v.typicalN], [v.passS, v.typicalS], key > 0 ? LEVEL_S : v.levelS, versusCaption(v), versusStatus(v), true, 'Δtyp')
}
/** The button for the pass being studied: what a press shows, or why there is nothing to. */
export function offer(b: HTMLElement, s: Session, lapN: number, key: number): void {
  const no = refusal(s, lapN, key)
  b.setAttribute('aria-disabled', String(no !== null))
  b.title = no ?? `Compare with my typical pass: ${versusTip(versus(s, lapN, key)!)}`
}
