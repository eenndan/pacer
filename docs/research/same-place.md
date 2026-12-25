# "Same place" in Compare: how far two laps are laid apart, with the drift of GPS and without

SRV-40, December 2026. Where a recording's GPS wanders, Compare now takes the receiver's drift out before it lays two laps beside each other
(docs/DECISIONS.md SRV-40.1 to .3). The lap times stay as they were measured. The drift is what `web/src/analysis/steady.ts` finds
([lap-crossing.md](lap-crossing.md)); the comparison is `web/src/compare/align.ts` and `work.ts`.

**In short.** On an hour-long recording with poor GPS, where the two ways differ by over 2.2 m, "Same place" was off by 2.7 m at the median and is
now off by 1.3 m (15 pairs, measured in the film). Over pairs taken at random the median did not move, 1.2 m, about what the measure itself is good to; the worst tenth
went from 4.0 m to 2.9 m. On made-up laps with 2 to 4 m of drift the error halves. With a steady GPS nothing changes, to the bit.

## The real recording

One recording, 43 clean laps. A pair is two laps at one place of the track: the frame of the first lap there, and the frame of the second which shows the same
things (kerbs, tyres, marks on the road) from the same place along it, found by matching some hundred points of the two pictures and solving for the metres between them.
A lap against itself comes out within about a frame, and pairs with too few near points, or no clear answer, are left out: that was decided without looking at which way
was nearer. So were the pairs, all of them.

| Pairs | measured, kept | error before, median / 90 % | after | nearer after |
|---|---|---|---|---|
| at random: 48 pairs of laps, 3 places each | 144, 60 | 1.21 / 4.04 m | 1.15 / 2.86 m | 38 of 60 |
| where the two ways differ by over 2.2 m, taken afterwards | 60, 15 | 2.68 / 5.98 m | 1.27 / 2.82 m | 12 of 15 |

- In frames of 60 a second: 5.8 to 4.6, and 10.2 to 5.4 at the median.
- Of what the two ways differ by, the film bears out 78 % (90 % interval 51 to 130) on the first set and 87 % (74 to 121) on the second.
- By eye, the 12 pairs of the second set where the two ways differ most, both pictures beside the first lap's: 10 nearer after, 1 nearer before, 1 not clear.
- One circuit, one driver, one day. Another poor recording is still wanting.

## Made-up laps, where the truth is known

`tsx web/src/compare/drift_check.ts all`: three tracks, two recordings of 14 laps each. Error of the place, median / 90 %, and of the gap in a corner (2σ).

| GPS | laps of | place before | after | corner before | after |
|---|---|---|---|---|---|
| steady | one recording | 0.31 / 0.72 m | the same | 49 ms | the same |
| | two | 0.57 / 1.26 m | the same | 91 ms | the same |
| 2 m in 30 s | one | 1.19 / 3.11 m | 0.49 / 1.26 m | 209 ms | 63 ms |
| | two | 1.13 / 3.04 m | 0.72 / 1.94 m | 237 ms | 137 ms |
| 4 m in 60 s | one | 1.60 / 3.98 m | 0.81 / 1.71 m | 302 ms | 73 ms |
| | two | 1.59 / 4.28 m | 0.80 / 2.03 m | 356 ms | 184 ms |
| 4 m in 30 s | one | 2.05 / 5.15 m | 0.88 / 2.10 m | 371 ms | 118 ms |
| | two | 1.93 / 5.10 m | 1.35 / 2.49 m | 429 ms | 217 ms |
| 4 m in 15 s | one | 2.74 / 6.62 m | 1.24 / 2.93 m | 474 ms | 118 ms |
| | two | 2.82 / 6.58 m | 1.36 / 3.29 m | 514 ms | 233 ms |

Laid on the track's own line, as laps shared by other people are, the figures are those of two recordings within 0.7 m.

**Where it does not help.**

- Without the test of poor GPS a clean recording gets worse: 0.26 to 0.45 m at the median. So the test stays.
- The test errs now and then: with seven metres of noise and no drift it told 4 recordings of 6, and those got a little worse (0.96 to 1.29 m in one of two runs).
- With 6 m of drift and few laps the drift found is itself off by metres. A lap is therefore taken without its drift only where it then lies nearer the track's line, or
  the laps nearer to each other. By the track's line the worst tenth still went from 6.6 to 10 m in one of two such runs.

## Laps of other people

A lap alone cannot show its drift: that takes the whole recording. So a lap of such a recording carries it, `LapTrace.drift`: metres east and north at 33 places
along the lap, in whole decimetres, some 200 bytes beside a trace of 5 KB. Its own positions stay as measured, and a lap without the field is compared as before. Thinned so far,
it moves the place by 0.007 s at the median and 0.036 s in the worst tenth. The server holds the field to its form (66 whole numbers, 100 m at most); like all of a trace it is
what the poster's page says.

## How the gap ends at the measured total

The laps begin and end where they were timed, and the drift moves the line as it moves every other place. So the gap starts at 0, ends at the measured difference, and goes by
the drift-free place in between; what the two crossings of the line are off by lies in the first stretch and the last, line to first corner and last corner to line. Those two keep the
wide limit of the lap's own time. For laps of one recording the stretches and corners between them are known to 0.2 s (0.3 s in a slow corner) and are told from there.
