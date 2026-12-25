# "Same place" by the two films

SRV-51, December 2026. Where a recording's GPS wanders, Compare already takes the receiver's drift out ([same-place.md](same-place.md)). Now it also lays the two
laps' films over each other, all along the lap, and puts the second lap where its pictures show the first one's place. Lap times stay as measured
(docs/DECISIONS.md SRV-51.1 to .4). The method is `web/src/compare/filmPlace.ts`; the browser's part `filmed.ts` and `filmPlace.worker.ts`.

**In short.** Against seams in the tarmac seen in both films, 530 pairs:

| Laid by | place off, median / 90 % | in time | gap between two seams off, median / 90 % (194) |
|---|---|---|---|
| GPS as received | 2.16 / 5.65 m | 175 / 453 ms | 210 / 652 ms |
| GPS, drift out (SRV-40) | 1.26 / 3.09 m | 100 / 241 ms | 116 / 322 ms |
| **the films** | **0.34 / 1.50 m** | 27 / 124 ms | **45 / 185 ms** |

Within half a metre: 19 % of the places by GPS with the drift out, 64 % by the films. Of 353 where the two ways differ by over half a metre in how far they are off, the films
were nearer in 335. At the median the two pictures were 6 frames apart (of 60 a second) and are 1.6.

## The truth

Seven seams that run right across the track, spread over the lap, on ten laps (not every seam could be read on every lap: traffic, a glance aside). Read by eye,
frame by frame: the moment the seam meets the front tip of the kart's side pod. They were chosen and read before any matcher was written. One of some 60 readings was
corrected afterwards: the film and all other laps disagreed with it by 5 m, and a finer look showed a crack beyond the seam had been read. A reading is good to one or two
frames, 0.2 to 0.5 m, and that is part of every figure here.

A corner's gap could be judged only between two seams, not between Compare's own edges of a corner.

## The method

1. Each lap as grey pictures of 120 x 68, 30 a second, the upper 40 rows. Flattened to local contrast.
2. Every picture of lap one (15 a second) is laid over those of lap two within 9 m of where GPS has the place. Each is cut into five upright strips and every strip may shift by itself:
   a head turns and nods, another line across the road moves what is near. The five best fits add up.
3. What counts is how far a fit stands out from its neighbours, in units of how much that picture's fits wander.
4. The metres GPS is off are a slow walk (0.6 m in one second, 2 m in all). Forward and backward over the whole lap gives at each moment the metres and how well they are known.
5. Where they are known no better than 1.2 m (1 sigma), GPS stands; in between the correction is smaller by as much.

| Tried | on the five laps it was set on | on the five others |
|---|---|---|
| GPS, drift out | 1.25 / 2.46 m | 1.31 / 2.83 m |
| whole pictures, the upper 25 rows | 0.46 / 1.60 | 0.90 / 2.76 |
| whole pictures, 40 rows | 0.34 / 1.20 | 0.64 / 2.74 |
| **five strips** | **0.23 / 0.71** | **0.37 / 1.53** |

The numbers of the method were set on five laps. That strips help was seen with three of them on all ten laps, so the last column is not wholly untouched by the choice.
Pictures twice as wide were no better (0.49 / 2.31 m against 0.49 / 2.02), so a 720p film loses nothing by its size. Eight strips were no better than five.

## Does it know when it does not know

| It says (1 sigma) | of the cases | off, median / 90 % |
|---|---|---|
| under 0.4 m | 55 % | 0.17 / 0.53 m |
| 0.4 to 0.8 | 39 % | 0.70 / 1.69 m |
| 0.8 to 1.3 | 5 % | 1.98 / 5.06 m |

- Laid over the wrong part of the track on purpose, it was sure (under 0.4 m) nowhere, and with the rule of step 5 moved the lap by under 0.1 m in nine cases of ten.
- In the 0.4 to 0.8 m class errors have a longer tail than the figure says.
- There and back between two laps: 0.13 / 0.66 m. Round three laps: 0.39 / 2.18 m.
- The worst, 5 to 9 m, are nearly all of one lap whose GPS lost its speed: there the place is off by more than the 9 m that are searched. GPS is no better there.

## Two recordings, other cameras

There was one recording. What could be shown:

| | median / 90 % |
|---|---|
| laps of one stint | 0.29 / 1.09 m |
| laps of two stints, a break between them | 0.40 / 1.74 m |

With lap two changed to stand for another film (five laps, 20 pairs, 118 places; GPS with the drift out: 1.59 / 3.51 m):

| Lap two's film | off, median / 90 % |
|---|---|
| as it is | 0.34 / 1.98 m |
| as the shared clip, H.264 1280 x 720 at 4 Mb/s | 0.35 / 1.91 m |
| as its small copy, 640 x 360 at 0.6 Mb/s | 0.36 / 2.04 m |
| camera turned 3 degrees and moved down, picture lighter | 0.59 / 2.72 m |
| camera turned 4 degrees, moved, a 12 % longer lens, picture darker | 0.71 / 3.01 m |

So a shared lap serves as well as an own file. Not shown: another day's light, rain, another kart or driver's height, a chest or chin mount, another track. A second
recording of one track is what is wanting.

## In the app

- After Compare has its answer, a worker reads both laps (the small copy where there is one) and matches them. On a busy Mac, 4K files of 60 frames a second: some 13 s to read a
  lap and 10 s to match two. Small copies of posted laps: 2 s to read one.
- While films play it reads some 30 frames and then waits 0.6 s. Frames dropped by the two players over 30 s, second film: 58 of 1838 with nothing beside them, 66 of 1958 with it.
- The answer is put in when the films pause or go round, never in the middle, and what was found for a pair is kept in the browser (6 KB; the last 200 pairs). Every page that compares those two laps then
  says the same, whichever of the two it puts first; where a corner's time changed by 0.05 s or more under a reader, a line says so.
- A corner is told as won or lost only past 2 sigma of the place at its two ends (SRV-57). Where GPS stands in for the films, that is by as much as they last found GPS to be off: with GPS 6 m
  off and the films gone from the ninth second on, 12 made-up stretches of 3 s were off by more than the 0.2 s they were level under, and none is off by more than is said now.
- Films that tell of less than half a lap, as with a cover on the lens, place nothing, and Compare does not say that they did. Another film for a lap, or the same one put right
  against it, is matched anew.
- A recording of under eight laps cannot tell that its GPS wandered. Two of them show it between them (SRV-59): where one road lies over 1.8 m from the other, now here, now
  there, they are placed by their films too, and until then the limits of a corner go by those metres. Made up, 4 m in 30 s, seven laps each: 17 % of the corners were off by more than was
  said, now 6 %; of 48 pairs by a steady GPS two are taken for poor ones. Three such made-up films laid over each other by the app: the gap within 35 ms of the truth at 33 places of 33.
- Else only for laps whose GPS wandered (the test of SRV-34 and SRV-40): with a steady GPS "Same place" is good to 0.3 to 0.6 m on made-up laps, and the films were not measured against that.
- Not on a connection that saves data or is a phone's, where a clip would have to be fetched; nor where the browser has no WebCodecs.
- What the films say of the line itself is not used for lap times. It lies in the stretch before the first corner and after the last, as with the drift, and nothing is
  told of those two under what the lap time itself is open by.
- The limits under which a corner is called level are unchanged: 2 sigma between two seams was 237 ms by the films (371 before), with the truth's own error in it.

## With a post

- A comparison, a message with one, a take by voice and a duel give their reader the placement the author's browser had (SRV-62, `web/src/compare/lay.ts`): a point each half second, how far past an
  even share of the way it lies in cm, and how well that is known; some 500 letters for a minute's lap. The author's browser keeps what these letters say and no more, so both have the same corner times.
- The server takes it from the person who posts, for laps they may see, on one track, with the files the laps have at that moment; it must lie on the lap and never go back. It
  goes with the first other film for either lap, and is told only with that person's posts, to whoever may read them.
- The reader's browser uses it only where GPS had wandered, and only if it lies within 9.5 m of GPS all along: the films are searched no further.
- Checked with two browsers and made-up films (`web/scripts/online/laid.mjs`): posted before the films were read, both saw GPS and were told so; seconds later both had the same corner times.

## For everybody: not built

One placement of two public laps could serve all who compare them. It would save each of them 40 to 170 s of work, in the background, once. Against that:

- The only cheap check a reader has is GPS, and these are the laps where GPS is off by 1.3 m at the median and 3.1 m at nine places of ten, up to 9 m. Whatever passes it may be metres wrong. At
  70 km/h a metre is 51 ms; two metres at each end of a corner, the opposite way, are 0.2 s: enough to turn who won it.
- Two or three browsers that agree prove nothing where one person can have several accounts. The server cannot read films, and a reader who reads them to check has saved nothing.
- With a post it is another matter: it is its author's word about two laps, beside the author's name, as the text is.

It would be worth another look if the server read the films itself.

`npm run check -- place` holds the method on made-up film of a road whose every metre is known.
