# Lap times under a poor sky: where the error is, and a crossing that takes most of it out

SRV-33, December 2026. **No validated time comes of this.** Since SRV-35 the web app offers it as
"Steadier times", an estimate the reader switches on, on a recording whose GPS wanders (docs/DECISIONS.md SRV-35.1, .2;
`web/src/analysis/steady.ts`). The desktop app does not use it. The prototype is
[`studio/dev/lap_crossing.py`](../../studio/dev/lap_crossing.py), its tests
`tests/test_lap_crossing.py`, its synthetic study `studio/dev/probes/lap_crossing.py`. Lap times are
validated numbers; whether and how this goes in is a separate decision. Reading the crossings off the
film instead does better still, where the film is at hand: [lap-film.md](lap-film.md) (SRV-39).

**In short.** On one hour-long recording our lap times are off by σ 0.36 s, four times the worst
published recording. The receiver's position drifts by metres within a lap while it reports a good
fix. Following the kart along the session's own median lap, by its Doppler speed, with that drift as
an unknown, gives σ 0.12 s on the same 43 laps (median error 0.125 → 0.052 s) and finds the 12 laps
today's method has no time for. On synthetic recordings with drift of 2 m or more the error falls to
between a half and a third. On a clean recording it gains nothing, and with a driver who wanders it
costs: 23 → 35 ms. So it belongs behind a test of need, and the recording itself supplies one.

## What it was measured against

Two references, read off the picture, independent of the camera's GPS and of each other:

- **The kart's own lap timer**, legible in the film: 56 laps read by eye, to a thousandth, a few with
  an unsure last digit. 43 are laps the app times too; 12 are laps it does not.
- **The start line painted on the track**, level with a front wheel's hub: 34 crossings, each to
  about 20 ms. They give single crossings, which lap times cannot.

The two agree with each other to σ 41 ms a lap (18 laps, 84 ms at most): no method here can be shown
to be better than that. The app's line is not the painted one, so one constant (the median) is taken
off all crossings. Nothing else was fitted.

It is **one recording**. There was no other on the disk with a known time, and no clean recording
with official timing either, so the published recordings A, B and C were not re-measured.

## 1. The cause

Errors of today's lap times, seconds:

| | laps | median | p90 | most | σ |
|---|---|---|---|---|---|
| all laps both have | 43 | 0.125 | 0.594 | 1.167 | 0.361 |
| laps 1–11 | 11 | 0.182 | 0.998 | 1.167 | 0.507 |
| laps 14–27 | 11 | 0.066 | 0.129 | 0.185 | 0.083 |
| laps 31–39 | 9 | 0.059 | 0.316 | 0.727 | 0.246 |
| laps 41–57 | 12 | 0.419 | 0.595 | 0.651 | 0.422 |

Single crossings: σ 0.291 s against the painted line (34), one of them 1.07 s from the rest.

| suspect | share |
|---|---|
| **Position error along the track, slowly moving** | nearly all: taking it out leaves 10 % of the variance. It is 4–5 m (1 σ, each axis), 16 m at the worst timed crossing and tens of metres in a few stretches, and changes within about 15–30 s (the window that works best, below) |
| The 13-fix smoother | none: with 1, 5, 13 or 25 fixes σ is 0.342, 0.341, 0.341, 0.343 s |
| DOP and fix kind | they do not tell. 11 fixes of 35,498 fail the gate; the median DOP is 1.66 over the worst laps and 1.43 over the best. The app calls this recording's GPS good |
| The clock | at most 0.03 s (1 σ): the stamps against the packets' film times wander by that much, all of it explained by 9 to 11 fixes sharing a packet |
| File borders | none: no crossing lies near one |
| **The receiver's latency** | small for a lap, visible in a crossing: see below |

**Drift inside a lap.** One 2-D shift per lap, fitted to the median line, leaves a scatter across the
track of 2.1–3.9 m: the error changes within the lap. This is why a single shift per lap (the one the
sector splits use) barely helps a crossing.

**Latency.** The gyroscope runs on the film's clock and knows when the kart turned. Against it the
positions, the course and the Doppler speed all come about 0.1 s earlier during laps 14–22 than in
the rest: the same receiver answers faster under a better sky. It moves over many minutes, so it
mostly cancels in a lap but not in a crossing: it is a part of what is left of the crossings' error
(σ 0.13 s), the slow part.

**Doppler drop-outs.** In a few hairpins the Doppler speed falls to almost nothing for a second or
two at normal lap times, and a lap loses up to about 100 m of road. Integrating it naively over a lap is
therefore worse than doing nothing, as an earlier try found; that try also took every lap to be the
same length.

## 2. What was tried

σ of the lap error on the first 37 laps read (today 0.341 s), and of the 34 crossings (0.291 s):

| idea | laps | crossings | |
|---|---|---|---|
| 2-D offset against the median line, one window about each crossing: ±5 s | 0.270 | 0.263 | too few corners |
| ±10 s | 0.245 | 0.236 | |
| **±15 s** | **0.204** | **0.168** | the best window; median error 0.060 |
| ±25 s | 0.235 | 0.185 | the drift has moved on |
| ±50 s, about a lap | 0.291 | 0.238 | |
| **All joined: place, line, speed error and drift in one smoother** | **0.075** | **0.134** | the prototype |
| The same, then corrected by the gyroscope's lag, windows of ±6 to ±50 s | no gain (0.099 → 0.093–0.130, on an earlier form) | 0.165 → 0.143–0.158 | refused: the correction is as noisy as what it corrects |
| Constants by maximum likelihood on the fixes themselves | 0.10–0.15 | 0.15–0.16 | refused: a receiver's drift is smoother than the model, so likelihood trusts each fix too much |

**What the driver's own line does to each.** It differs by a metre or so across the track.
- *2-D offset:* it looks like an offset until the track turns. Two headings are needed, so a window
  must hold corners, and the driver's metre is averaged over few of them. This is the method's floor.
- *Integrated speed:* a tighter line is less road, about the offset times the angle turned: metres a
  lap. The smoother has that term (`vm * kappa`); without it a lap's distance is not a ruler.
- *Aligning speed or yaw between laps:* a driver brakes and turns earlier or later by a metre or two,
  0.1 s: no better than the thing to be measured, and the camera here moves with the driver.

**The prototype.** Between fixes the kart moves along the median lap by its Doppler speed. A fix is
that place, plus an offset across the track (forgotten in 3 s), plus a bias (4 m, 30 s). A constant
bias keeps its direction when the track turns and an offset does not: that separates them. One Kalman
filter and its backward pass, relinearised four times; the median lap is drawn again once from the
result. It works on the fixes before the 13-fix smoother.

**The missed laps.** Drift carried the trace past the end of the line, or over it on another part of
the track. A **longer line** finds more of them and risks a false crossing where another straight
runs beside it. Here the place is followed along the lap, so a crossing counts only within 6 % of a
lap of the line, however far beside it the positions are, and another straight cannot be taken for it.
A gap between two crossings that is a whole number of laps by time, and nearly so by distance, is
that many laps. If it is short of road, speeds under 0.7 of the usual at their place are taken as lost.

## 3. The proof

| laps | n | today: median / p90 / most / σ | prototype: median / p90 / most / σ |
|---|---|---|---|
| all both have | 43 | 0.125 / 0.594 / 1.167 / 0.361 | 0.052 / 0.169 / 0.508 / **0.116** |
| 1–11 | 11 | 0.182 / 0.998 / 1.167 / 0.507 | 0.070 / 0.087 / 0.166 / **0.065** |
| 14–27 | 11 | 0.066 / 0.129 / 0.185 / 0.083 | 0.032 / 0.083 / 0.101 / **0.046** |
| 31–39 | 9 | 0.059 / 0.316 / 0.727 / 0.246 | 0.061 / 0.276 / 0.508 / **0.180** |
| 41–57 | 12 | 0.419 / 0.595 / 0.651 / 0.422 | 0.114 / 0.171 / 0.250 / **0.128** |
| already good (under 0.06) | 12 | 0.036 / 0.056 / 0.059 / 0.038 | 0.047 / 0.082 / 0.171 / 0.059 |

95 % intervals of σ, by drawing laps again: 0.245–0.457 today, 0.069–0.161 with the prototype.
31 laps are better by more than 0.03 s, 2 worse (by 0.04 and 0.16 s), 10 within it. Laps that were
already good do not gain, and look a little worse; most of that is within what the references know.

**Laps found.** The timer counted 62 laps. Today 49 have a time, 12 are lost in six pairs and one is
cut in two. The prototype finds 62, none twice and none false. The 12 lost ones are timed worse than the
rest: errors of 0.03 to 0.41 s, median 0.20.

**How far this is out of sample.** Honestly, in part:
- The constants are first guesses, made before any comparison, and were not moved. Halving or doubling
  each in turn (14 runs) gives σ 0.069–0.093 s against 0.075 on the 37 laps (run before the last
  two rules below were added).
- Three rules came after seeing the first results. How much of the lead-in to use was changed because of
  lap 1; without that lap σ is 0.346 → 0.076. The bridging of lost speed and the gap rule were made for
  the lost laps, and changed the 37 others by nothing (0.075 before and after).
- Six laps both methods have were read off the film only after the method was fixed: σ 0.460 → 0.244,
  median 0.38 → 0.16. Better, by less than the rest: they lie beside the worst stretches.

**Synthetic recordings**, through the real loader, truth known, 8 seeds of 14 laps, ms:

| recording | today: median / p90 / most / σ | prototype: median / p90 / most / σ | σ of the move |
|---|---|---|---|
| as generated | 8 / 20 / 32 / 12 | 5 / 11 / 18 / 7 | 13 |
| noise as recording C | 15 / 37 / 62 / 23 | 14 / 36 / 61 / 21 | 28 |
| the same, driver's line 1 m | 15 / 38 / 62 / 23 | 24 / 55 / 98 / **35** | 44 |
| noise as recording A | 56 / 130 / 260 / 80 | 43 / 117 / 162 / 68 | 75 |
| drift 1 m / 30 s, line 0.7 m | 32 / 81 / 135 / 50 | 21 / 51 / 86 / 34 | 61 |
| drift 2 m / 30 s, line 0.7 m | 56 / 163 / 254 / 91 | 28 / 62 / 109 / 39 | 91 |
| drift 4 m / 60 s, line 0.7 m | 84 / 255 / 442 / 148 | 32 / 76 / 122 / 47 | 131 |
| drift 4 m / 30 s, line 0.7 m | 99 / 313 / 486 / 179 | 43 / 100 / 162 / 60 | 161 |
| drift 4 m / 30 s, line 1.5 m | 100 / 318 / 494 / 178 | 49 / 117 / 263 / 74 | 160 |
| drift 4 m / 15 s, line 0.7 m | 112 / 357 / 535 / 199 | 49 / 125 / 284 / 80 | 158 |

The first six seeds were looked at while the study was being debugged; no constant was changed for them.
The drift is `synth_gopro`'s new option `gps_drift`, the driver's line `line_wander_m`; both are off by
default and leave the default files as they were.

**The sum.** Lap times are differences of one list of crossings, so over a run they add up to the time
between its outer crossings, to rounding. Against the timer the sum of a run is off by 0.03–0.74 s today.

## 4. What an honest figure can say

**Yes, a recording can tell without a reference that its crossings are poor.** DOP cannot. How far the
prototype moves a lap can:

- It follows today's true error with r 0.95 (43 laps). Of the 17 laps moved by more than 0.15 s, 16 were
  off by more than 0.15 s; of the 19 that were so far off it names 16.
- On synthetic recordings the σ of the move is 13–44 ms where there is no drift and 61–161 ms where there is.
  Every case above 60 ms gained from the prototype. The one that lost had 44.
- It works by stretch: here 0.44 s over laps 1–12 and 0.07 s over laps 14–27.

So a rule could be: *move σ up to 0.06 s, today's time and today's figure; above it, the drift is real.*
The 0.06 s was read off the table above, and is not validated on real clean recordings.

**The uncertainty to show.** Today's crossing: the σ of the move, by stretch. The prototype's own model σ is too
small and must not be shown as it is: 0.056 s a lap where the error is 0.116, and 0.036–0.044 on synthetic
drift where it is 0.034–0.080. Twice the model σ fits both.

## 5. Open, before any of this times a lap

1. **Clean real recordings with official timing** (A, B, C) must not get worse. They are not on this disk.
   The synthetic warning is real: a wandering driver costs 12 ms σ on a clean recording.
2. **A second poor recording.** One circuit and one driver are not a population.
3. It needs four whole laps. A short session keeps today's crossings.
4. It moves the start and finish of a lap, and with them sectors, Δ, the bests, the ideal lap, the golden
   baselines and the stored libraries, in the desktop app and on the web alike.
5. One crossing of the 34 stays 0.45 s off, in a stretch with DOP 2.6. The model's σ does not single it out.
6. Speed: 7 to 10 s in Python for an hour of recording on a busy machine. The filter is a few hundred
   thousand 5 × 5 steps.
