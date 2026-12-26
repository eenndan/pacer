# What many laps can say where the GPS wandered

SRV-78, December 2026. Two level laps of a recording whose GPS wandered by metres left their driver with nothing: Compare says "Level in every part", and the line that leads to a lap that was
quicker in a corner (SRV-74) asked for a steady clock. Such a recording has some forty other laps. This is what they can soundly add, and what they cannot
(docs/DECISIONS.md SRV-78.1 to .4). The rule is `web/src/compare/better.ts`, its proof `oftenTruth.ts`, run by `npm run check -- drift`.

**In short.** One lap that looks quicker than both is mostly the one GPS is furthest off on. Three such laps are not chance: the middle one of them is named, and where the laps have films, only
after its film has been laid on the driver's own and shows the same. On made-up laps driven alike none was then named beside 9,768 level pairs. A true loss of 0.3 s is found beside 63 % of the
pairs that have it under 4 m of wander, and beside 4 to 14 % where the GPS is as poor as on the one real recording. Four ways to say something of all the laps together were tried; none held.

## How poor a sky to prove it under

Made-up recordings of 40 to 58 laps, GPS that wanders by 2 to 5 m, through the page's whole way. A corner of one lap beside the same corner of another, the drift taken out, off by:

| GPS | median / 90 % |
|---|---|
| 2 m in 30 s | 20 / 53 ms |
| 4 m in 30 s | 30 / 85 ms |
| 5 m in 15 s | 50 / 137 ms |
| 4 m in 8 s, speeds late and too low in slow corners | 63 / 185 ms |
| **5 m in 5 s, the same speeds** | **103 / 314 ms** |
| 8 m in 15 s, the same speeds | 98 / 295 ms |
| the real recording, between seams in the tarmac ([place-film.md](place-film.md)) | 116 / 322 ms |

So the usual made-up sky is three times too kind, and a rule that holds under it alone proves little for the case that matters. Everything below was held under the fifth and the sixth too.

**Are the errors independent from lap to lap?** Yes, once the drift is out: the error of a corner on one lap and on the next correlate by −0.04 to 0.02, in eleven skies. They do not go with the
lap's time either under 5 m of wander (up to 0.07). So means over laps do get better with their number. It does not follow that the *spread* does: see below.

## What holds: three laps, and the film

Pairs of laps that are level in every part; of the recording's other laps, those quicker than both in a corner, and not slower again on the way out of it.

| Named beside two level laps driven alike | 4 m in 30 s | 5 m in 5 s |
|---|---|---|
| the quickest, by 1.25 times what GPS can tell | 0.00 % | **7.7 %** |
| the same, laps as they are driven: truly under half of what is said | 3 % | **92 %** |
| three laps or more, by 1.5 times, the middle one of them | 0 of 5,446 | 0 of 1,745 |
| three or more by 0.75 times, and then the film | 0 of 5,448 | 0 of 1,643 |

By 8 m in 15 s it is 1 of 2,730 by GPS alone and 0 of 2,677 with films. The two last rows are what is built: GPS alone where there is no film, the film's word where there is one.

| A loss that half of the laps have in one corner | 0.2 s | 0.3 s | 0.4 s |
|---|---|---|---|
| 4 m in 30 s, by GPS alone | 0 % | 41 % | 84 % |
| with films | 26 % | 63 % | 76 % |
| 5 m in 5 s, by GPS alone | 1 % | 6 % | 9 % |
| with films | 1 % | 4 % | 26 % |
| 8 m in 15 s, by GPS alone | 0 % | 1 % | 9 % |
| with films | 1 % | 14 % | 21 % |

How often the lap is named, of the level pairs that both have the loss. With films, of some 2,600 named not one was not quicker there, and 1 in 130 was so by less than half of what was said.

**On recordings it was not chosen by.** The two figures of the last row, 0.75 and once, are the best of four pairs tried on the recordings of these tables, so the tables flatter it a little. On
fresh ones (18 to a sky, other drives and other errors), with films: none named beside 10,451 pairs driven alike; none of some 2,700 named was not quicker there, 11 were by less than half; 0.3 s
found in 60 %, 17 % and 14 % by the three skies. By GPS alone: none beside the 10,451 either, but **under 8 m in 15 s it says too much**. Beside laps as they are driven it named 9 in 2,522 pairs,
all 9 by less than half of what was said and 2 not quicker at all; of 112 named beside laps with a loss, 25 were by less than half. So without films, under the poorest GPS, the seconds
of that line are not to be relied on. It was left so: it is rare (1 pair in 280), and a limit tuned on these recordings would be proved by none.

- **The film has the last word because it errs elsewhere.** The candidate was picked where GPS says most, so GPS cannot confirm it. The films were given the errors they were found to have on the real
  recording: 0.3 m (1 sigma) at 55 % of the places, 1 m at 39 %, 3 m at 6 %, and what they say of themselves there.
- What the line says is what the page says of the two laps once it is tapped: the same films, the same limit.
- It costs: some 25 s a lap in the background on a busy Mac, for two corners at the most, and nothing while the two laps' own films are still being read.

## What does not hold

| Asked of all the laps | Laps driven alike | |
|---|---|---|
| "Your quickest quarter through C5 is 0.2 s quicker than these two", the spread less what GPS makes of it | 0 % where GPS errs as modelled; **0 to 49 %** once it errs twice as much, **4 to 92 %** at three times | refused |
| the same, with the GPS's share read off from the corner's neighbours, as an edge that is off gives to one what it takes from the other | the share came out as 0 at the median | refused |
| the same, held against the recording's own steadiest corners | 2 to 40 % at twice the error | refused |
| "Your quick laps gain it in C5": the quickest third by lap time beside the rest, 3.5 sigma and 0.1 s | 0 of 180 recordings by 4 m in 30 s, **17 of 108** by 8 m in 15 s | refused: under a very poor sky the error of a corner and that of the lap's time go together. And of habits of 0.3 s in half the laps it found 0 of 30 |

The first is the tempting one. A corner's spread is what the driver varies and what GPS errs, added up, and forty laps measure that sum better, not its parts. "You vary most in C5" may only say that GPS is
poorest there. With each lap's film laid on one lap it could be told, at 25 s a lap: a quarter of an hour of work for one sentence. Not built.

Debrief, Coaching, the ideal lap and "usual lap" were left as they are. They go by the validated lap times and corners (SRV-35.1), and "usually you lose" says nothing by such a clock, as before.

## A fault found on the way

A first corner that begins at the start line has the line's own error in it, as laps begin where they were timed. Compare counted it as a corner between two places, known to 0.3 s; on the made-up
track with such a corner its passes were off by some 200 ms (1 sigma), so 0.6 s between two laps (2 sigma). A corner that begins or ends within 30 m of the line now asks for as much as the lap time itself, and is
never the one that is named.

## Not known

- Made-up laps, and the errors of films from one recording. Whether the real recording has a corner to name is to be seen there; by the tables above, silence beside a given pair is the likelier answer.
- What three laps say when a receiver errs the same way in one corner on lap after lap (a bridge, trees): then no lap differs from another by it, and nothing is said.
