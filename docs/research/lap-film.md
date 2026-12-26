# Lap times read off the film

SRV-39, December 2026. **No validated time comes of this.** Since SRV-48 the web app has it as an
experiment that the driver starts ([in the browser](#in-the-browser)). The method is
[`web/src/analysis/film.ts`](../../web/src/analysis/film.ts), its check on made-up film
`npm run check -- film`. The other half of the story is [lap-crossing.md](lap-crossing.md).

**In short. It holds, on the one recording there is.** Two passes of the start line are laid over
each other as pictures, and the moments that show the same place are a lap apart, on the film's own
clock. GPS only says where to look and how fast the kart went. On the 43 laps both references have,
the error is σ 0.038 s, against 0.361 s today and 0.116 s with the receiver's drift taken out. The
two references agree with each other no better than that (σ 0.037 s), so how good it really is cannot
be told here. It is sure of 62 of 64 crossings at the line, and of half to two thirds at three plainer
places on the track. It took no picture of the wrong place for the right one.

## The proof

Against the kart's own timer, seconds. Same laps, same references as lap-crossing.md:

| | laps | median | p90 | most | σ | σ, 95 % |
|---|---|---|---|---|---|---|
| GPS today | 43 | 0.122 | 0.591 | 1.171 | 0.361 | 0.245–0.458 |
| drift taken out (`lap_crossing.py`) | 43 | 0.051 | 0.171 | 0.510 | 0.116 | 0.069–0.161 |
| **film, every crossing** | 43 | **0.020** | **0.065** | **0.111** | **0.038** | 0.029–0.047 |
| film where sure, drift taken out elsewhere | 43 | 0.021 | 0.067 | 0.111 | 0.041 | 0.031–0.050 |
| drift taken out, the 13 laps today has no time for | 13 | 0.179 | 0.368 | 0.411 | 0.219 | |
| film, the same 13 | 13 | 0.059 | 0.127 | 0.151 | 0.074 | |

(Today's row differs by up to 3 ms from lap-crossing.md: the crossings went through the film's clock
here.) 34 of the 43 laps are within 0.05 s; it was 10 today and 21 with the drift taken out.

Single crossings against the painted line, read by eye to about 20 ms: σ 0.029 s (34 crossings), 0.291
today, 0.134 with the drift taken out. On the 22 laps that both references have, the painted line is
σ 0.037 s from the timer and the film 0.042: the film does about as well as an eye on the painted line.

**The laps that stay worst** (0.11 to 0.15 s) are nearly the same ones with every variant tried. The
timer's reading, the film or the eye may be at fault; there is no third witness for them.

## How it works

1. About 2.5 s of film each way of each crossing, as grey pictures of 120 × 68, of which the upper 37 % is
   kept. That leaves most of the kart out, and nothing had to be learned about its shape. Each picture is
   flattened to its local contrast.
2. A picture of one lap is laid over all pictures of a reference lap, each at the shift that fits best.
   The shift (up to 30 pixels across, 6 up and down) takes up the head's turning and nodding. The
   gyroscope is not needed.
3. Pictures of one place fit better than their neighbours. Over two laps that is a ridge. Each speed is
   known, so the ridge has one unknown: the metres between the two GPS crossings. The result is a curve of
   fit against metres, from −15 to +25 m of the line, not one best picture.
4. Four reference laps are picked by the film alone: of eight spread over the session, those on which the
   other seven are found most clearly. Their curves are laid on one frame and added up.
5. The place is the median one of all passes, so it is where GPS has the line, give or take a metre. Lap
   times are differences, for which that does not matter.

**When it is sure** (the figures above are of the first rule: the best place stands out from any other by a
quarter, and two of the four reference laps have it by themselves within a metre). SRV-48 made it
stricter, see [other skies](#other-skies-made-up): by two fifths, and still by a quarter with no say for
where GPS has it; all reference laps but one; not much further from GPS than the passes usually are; and
if fewer than two thirds of all passes come through, none is believed.

## Does it know when it does not know?

- At the line, with the eight laps to choose from shifted by one each time (8 runs): 4 to 13 of 64
  crossings are not sure. σ of the sure laps is 0.041 s (median run) and 0.049 (worst), none off by more
  than 0.18 s. With every crossing believed the worst run has σ 0.139 s, with laps off by 0.4 s and more.
- An earlier form took each reference lap's best place by itself. It was off by up to 1.6 s, nearly always where
  only one reference lap had the place. Adding the curves up, and asking for two, came from that.
- **Pictures of another place** were laid over the line's reference laps: 194 passes at three places, none
  believed.
- **Three other places** (corners, no gantry, few boards): sure of 46 of 67, 34 of 64 and 43 of 63.
  There is no truth there. Two answers from different pairs of reference laps agree to σ 0.066 s (26
  passes, one 0.29 off) and 0.034 s (24); at the third place no pass was sure by both pairs.

**What disturbs it**

| | |
|---|---|
| Looking away, a glance to the side or down | on several laps, for up to a second: found all the same, from the rest of the four seconds. The two crossings it is not sure of both have such a look at the line itself |
| Traffic | karts ahead and alongside in many passes: found. A neighbour's kart moves with the camera, so it brings no ridge of its own |
| Lost GPS speed | the lap's usual speed stands in; without that one lap was 1.8 s off |
| The driver's line | on made-up film, 1 m across the road reads as up to 0.5 m along it, 45 ms: things on one side come nearer. Matching the left and right halves apart should cancel it. On the recording it did not help (σ 0.024 against 0.023 s on the sure crossings), at twice the work: refused |
| Sun, shadows, rain, dusk, another lens or mount | not on a real recording: the sky was grey throughout. On made-up film below |

## Honest limits

- **One recording, one track, one driver, one sky**, and a start line with a gantry, boards and paint
  beside it. The other three places show what a plainer one costs.
- The references were looked at while this was built. The stretch of road (five tried), the picture's size
  and height, and the rule for being sure were set with the results in sight. Most settings changed σ by
  a few thousandths: pictures of 96 to 240 pixels across, 84 to 120 rows of 270, every 4th to 8th frame.
  The jump from 0.116 to 0.038 does not hang on them; the last thousandths do.
- It starts from the crossings with the drift taken out and searches 20 m each way, 8.5 m being likely.
- It gives crossings of the start line only. Sectors would each need their own pass, at places that may be
  poorer.

## Other skies, made up

`web/src/analysis/film_made.ts` draws what the one recording had not. "Wrong" is sure and off by more than
0.08 s. It is a drawing: it shows how the rule fails, not how often a real film will.

| | |
|---|---|
| Low sun with long shadows that move, the sun in the picture, clouds | sure of most, none wrong |
| A wide or a narrow lens, a camera on the kart, karts all round | sure of most, none wrong |
| Drops on the lens | a few: sure. Many: of most or of none, none wrong |
| Dusk, night | sure at dusk. Darker, **the first rule was wrong by up to 0.4 s**; the present one is unsure |
| A fence that is the same every 3 to 10 m | **the first rule was wrong on up to 12 of 36 passes**, a post out; the present one is unsure |
| Nearly nothing beside the road, a picture that stands still | unsure |

**One case stays wrong: a lens changed half way.** The laps before and after are right among themselves, the
one lap across the change was off by 0.2 s. A GoPro cannot change it while it records.

## In the browser

The recording above (an hour of 4K60 HEVC in three files, 64 crossings), headless Chrome on a Mac with a
hardware decoder. One worker decodes, two or three lay the laps over each other (two on a phone). All three
rows ran on the same Mac with nothing else of ours beside them; memory is every process of that Chrome and
its share of the system's video decoder, over the open page before it began.

| | time | sure, of 64 | sure laps of the 43: σ | median | most | memory, most of it / at the peak |
|---|---|---|---|---|---|---|
| four workers, each with a decoder (first version) | 36 s | 56 | 0.035 s (37 laps) | 0.024 | 0.095 | 1.0 / 1.4 GB |
| **one decoder** | 35 s | 59 | 0.038 s (40 laps) | 0.025 | 0.082 | 0.3 / 0.5 GB |
| one decoder, a phone's viewport, all of Chrome on the slow cores | 64–76 s (first version 87–95) | 59 | the same | | | 0.3 / 0.5 GB |

- A decoder of 4K holds about half a gigabyte with all that belongs to it. Four were some 15 % quicker than one
  alone, so there is one, kept open from lap to lap.
- Each pass is read from 8 m before the line's place to 10 m behind it, from the key frame before; only a pass
  that is not sure by that is read again, from −20 to 30 m. That is a sixth fewer frames.
- Frames of two laps further apart than GPS may be off are not compared: a quarter less work for the processor.
- The laps that are tried as references decide much: over six other choices of them the first version was sure
  of 43 to 55 crossings (51 in the middle), this one of 48 to 58 (55), with the same σ.
- Every 4th frame stays: the film has no frames that could be left out, the decoder has to go through all.
  Every 8th was no quicker and sure of four fewer.
- Before it begins, one second of the film is read, which tells how long it would take. Over 15 minutes, or where the decoder
  fails at the first big picture, or with a 4K film on a device that says it has under 3 GB, it says so and
  starts nothing.

**Beside another logger's file** the film may lie by hand, at one crossing of the line. Its own crossings then
tell how far off that was, and it is laid there. Made up (`make_line_film.py --log`): 82 ms off by hand, 3 after.

**What a driver sees**, the film where sure and the drift taken out elsewhere: σ 0.050 s on the 43 laps, most
0.215 (drift alone 0.116 and 0.513). Of the 13 laps GPS missed, 9 are timed by the film: median 0.018 s, σ
0.052, most 0.136 (drift alone 0.181, 0.224, 0.422). The strict rule costs six of SRV-39's 62 crossings.

- Pictures are made small in halving steps. In one step the thin edges flicker, and four fewer crossings are sure.
- Nothing is kept but the crossings; under way, the curves, so that a reload goes on.
- It waits while the film plays. No phone was measured: only its viewport and the Mac's slow cores.

## Checking it against official times

SRV-66. Under "Times from the film" a driver pastes the results sheet or the kart timer's laps, and sees for
GPS, drift taken out and film the median, the spread and the worst against them. The text "Save the figures"
gives is what belongs here for each further recording. Rules: `web/src/analysis/official.ts`.

- **Which lap is which.** All ways to lay the sheet on our laps are weighed, with laps missing on either
  side, two that GPS ran into one, and slips of the hand, against the chance that it is of another session.
  Every column and order in the text is tried. A pair counts from 999 in 1000; the laps beside a missing line do not.
- **How sure that is**, on 40,000 made-up sessions of 7 to 40 laps (`npx tsx src/analysis/official_check.ts 40000`),
  GPS off by σ 0.02 to 0.6 s a lap, half of them with film:

| the sheet | laid | sessions with a wrong pair |
|---|---|---|
| whole (6,667) | 57 % | 0 |
| one lap typed wrongly (6,667) | 47 % | 0 |
| a line too many (6,666) | 41 % | 0 |
| one line in ten missing (6,667) | 10 % | 2, one lap each |
| of another day, or another driver in the same race (13,333) | 0 | 0 |

  Few laps and poor GPS without film are what it refuses most. Both wrong pairs were on sheets without lap numbers.
  Of 7,702 laps said to be one with another in ours (20,000 sessions), 23 were not; no such lap is compared.
- **A made-up recording through the page** (`web/scripts/official-times.mjs`, GPS wandering 5 m, 14 laps), median
  and σ: GPS 0.146 and 0.253 s, drift taken out 0.055 and 0.084, film 0.009 and 0.010. It shows that the check
  measures what it should. It is no evidence for the film, whose pictures are drawn.
- **The recording above through the page**, the 37 times read off its timer as the sheet, numbered as a timer
  counts: all 37 found, none laid wrong; median 0.118 s for GPS, 0.043 with drift taken out, 0.025 for the film (34
  laps). It proves the matching on a real recording, and says nothing new of the film: the same laps as above.
  Numbered by Pacer's own count the sheet is refused, rightly: a lap that GPS joined to the next is one number here
  and two on a sheet. Without numbers the 26 laps after the stop, which lack some, are refused too.
- **What it cannot tell.** The loop of the timing may lie elsewhere than the driver's line; then the two time
  different laps. Far off it is found and nothing is compared; a few metres off is not, and is in all three figures.
  The place that fits best is in the saved text. Laps more than 2 s off by every way are left out as slips, and counted.

## Before it is more than an experiment

1. A second recording with known times: sun, another track, another camera. Without it this is a promising
   result and not a method.
2. Whether a sure crossing may ever be more than an estimate is a decision, not a measurement. Validated
   times stay as they are.
