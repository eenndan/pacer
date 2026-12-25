# Lap times read off the film

SRV-39, December 2026. **No validated time comes of this, and nothing uses it yet.** The method is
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

**When it is sure:** the best place stands out from any other by a quarter, and at least two of the four
reference laps have it by themselves within a metre.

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
| **Sun, shadows, rain, dusk** | **not tested: the sky was grey throughout** |
| Another camera, mount, lens or track | not tested |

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

## What it would cost in a browser

For an hour of 4K film at 60 a second with 64 crossings:

- **Decoding:** 19,200 pictures and the way from each key frame (one a second). ffmpeg with the Mac's own
  decoder took 88 s, three at a time on a busy machine. WebCodecs uses the same decoder, but
  **this was not measured in a browser**. Some 5.5 minutes of the hour are read, a tenth of the file.
- **Matching:** 60 s of processor time in one thread (`film.ts` in Node, on a very busy Mac). It splits by lap,
  so four workers would make it 15 to 20 s. Every 8th frame halves it, for a few thousandths of σ.
- **Memory:** 0.45 MB a pass at 30 pictures a second, 29 MB for all, and 2.5 MB for each reference lap's spectra.
- Only on a file that is at hand: posted laps carry no film. A phone was not measured.

So one to two minutes in the background, asked for and not automatic.

## Before anybody sees it

1. A second recording with known times: sun, another track, another camera. Without it this is a promising
   result and not a method.
2. Whether a sure crossing may ever be more than an estimate is a decision, not a measurement. Validated
   times stay as they are.
3. A place to stand: beside "Steadier times", on a recording whose GPS wanders, with "sure of n of m".
