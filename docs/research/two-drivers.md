# Laps of two drivers: two recordings, two receivers, two cameras

SRV-83, December 2026. Compare was proven on two laps of one recording. Two drivers have two recordings, whose GPS drift apart, and two cameras that see the road each in their own way. This is what is
true of such a pair, what was mended, and what is not known. The rule is `offBy` and `apartMs` in `web/src/compare/level.ts` and `filmsApart` in `filmPlace.ts`; `npm run check -- two` holds it.

**All of it is made up.** Drivers, receivers and films are drawn, so that the truth is known. It shows where a method fails; it does not show how often a real pair of recordings will. No two real
recordings of one track with known times were at hand. Constants were set on three tracks and then held, untouched, against two other tracks and other drivers ("held out").

**In short.** By GPS alone both films are shown at one place to about 1 m where the sky is good, and to 4 m and more where it is poor: that GPS cannot mend. What was wrong is what was said of it. Of the
corners told as won or lost, most were not so by half; now some 1,900 are told where 3,800 were, and the false ones are a third. A lap time was off by more than its stated limit in 22 % of the pairs,
now in 6 %. Films of two cameras do place the laps, if the second lens is allowed for, and are thrown away where they do not show one road.

## Are both films at one place, by GPS

15 pairs of skies, 5,646 pairs of laps from recordings of 6 and of 14 laps. How far the second lap is shown from where the first is, median / 90 %; and twice sigma of a corner's gap:

| GPS wanders by | place | a corner, 2 sigma |
|---|---|---|
| hardly | 0.50 / 1.32 m | 103 ms |
| 1 m in 30 s | 0.80 / 1.91 m | 158 ms |
| 2 m in 30 s | 1.09 / 2.76 m | 228 ms |
| 4 m in 30 s | 1.65 / 4.49 m | 373 ms |
| 8 m in 30 s | 3.62 / 9.51 m | 658 ms |
| 5 m in 5 s, speeds late and too low in slow corners | 4.21 / 11.02 m | 769 ms |

A metre is some 45 ms at the usual speed of a kart. Nothing in GPS tells where the rest of it went, so these places are as they were.

## Is the limit honest

Two things were wrong. How far two receivers part was looked at only if neither recording knew of its own drift, so the poorest pairs were held to the table for one. And a corner beside the line had
the line's error in it, which only laps of one recording were allowed for (SRV-78.4).

Now the two lines, laid on each other, say it: by how the distance between them comes and goes, and by what is left of it. From that comes what a corner asks for: twice sigma while that is under 0.2 s,
rising to four times at 0.4 s, for by then a gap past two sigma is mostly the receiver's. The lap time gets a limit from the same two figures. Two steady receivers are judged as before.

| | set: before | after | held out: before | after |
|---|---|---|---|---|
| corners off by more than the limit | 7.2 % | 2.3 % | 8.8 % | 2.5 % |
| told as won or lost | 3,815 | 1,878 | 1,423 | 456 |
| of them the wrong way | 753 | 186 | 510 | 123 |
| of them not by half | 2,437 | 858 | 1,246 | 338 |
| lap times off by more than the limit | 22 % | 6 % | 17 % | 8 % |
| a true 0.2 to 0.3 s in a corner is told | 30 % | 21 % | 20 % | 10 % |
| the same, steady GPS | 90 % | 88 % | 39 % | 39 % |

That is the price: under a poor sky a true loss is mostly not told either. It was not known before, it was guessed.

**Advice.** "Brake later" and "x km/h quicker at the slowest point", in seven skies: 108 times before, of which 45 were not so by half; 53 times now, of which 10 were not. The first loss in the
list: 385 times, 236 not by half; now 203, and 74.

**What still is not right.** Short recordings under 1 to 2 m of wander: the two lines lie well on each other and are off together. Half of the few corners told there are still too large by half, one in
seven the wrong way. Lap times under the poorest skies, held out, are past their limit in 10 to 13 %. Leaderboards, records and duels ask the lines too since SRV-83.5, and all other places since SRV-97.1, below.

## Can the films of two cameras place each other

Films drawn along the track, of things beside it and on it, from a camera of its own height, lens, tilt, light and kart. As it was, with the GPS at 1.09 / 3.10 m:

| the second camera | place by the films | mean shift |
|---|---|---|
| the same; darker; another day; tilted | 0.39 to 0.42 / 1.25 to 1.43 m | small |
| a wider lens (50 for 62); wider still (40) | 1.32 / 2.35; 2.26 / 3.44 m | +1.3; +2.2 m |
| a longer lens (76) | 1.27 / 2.27 m | −1.3 m |
| worn on the chest | 1.27 / 2.09 m | +1.2 m |
| **a film of another place altogether** | **kept in 2 of 3, "Placed by the two films"** | |

A thing looks as large through another lens from another place, so the lap is moved as a whole; and the films took themselves for sure to 0.3 to 0.5 m. Three things were changed for laps of two recordings:

- **The lens is found first.** One film is drawn larger until the two say the most together. Lenses of 50, 40 and 76 then come to 0.41, 0.43 and 0.67 m.
- **They have to show one road.** How much the pictures say together is 0.06 to 0.10 for two places and mostly over 0.2 for one. Under 0.2 nothing is kept and GPS stands.
- **Less is believed.** Half of the lap's mean shift, for a camera's height still moves it by 1 to 2 m; and what is said of the certainty is 1.7 times as wide, and 1 m more.

Held out, other cameras, tracks and drivers, GPS wandering 2 to 6 m, 49 pairs: 42 were kept, their places 0.72 / 2.95 m off where GPS had 1.37 / 4.59. 5 % were off by more than twice what is said. A
corner's error went from 168 to 133 ms (1 sigma), 1 of 235 past its limit. One pair of the 42 was worse than GPS by its median. Of 8 films of another place none was kept. Of 8 pairs with a low camera of a
wide lens on the chest 6 were refused, which is right: they say too little.

**Refused, by these figures.** Films as proof of the lap's mean shift, or of a corner under the limits for GPS: a camera worn lower moved the lap by 1.7 m with the lens allowed for. And films that share
little are not "tried anyway": a camera on the nose of the kart said 0.04 to 0.08, as two different places do.

**Not known.** Real cameras differ in more: bent edges of the picture, stabilisation, another kart in view, rain. What a real pair says must be seen on one. The search for the lens reads each pair some
six times more roughly, which takes about as long again as the match itself, in the background, once a pair. What browsers kept of pairs before is read once more; what went with posts stays.

**The way in, 26 December.** On two laps whose gap turns from "behind" to "Level" as the answer comes, Send and Post still went down: by 12 px on a phone, for "Level" has a line more, and without films by
108 px there and 114 on an upright tablet, for buttons and corners that came in over them. All of that has its room from the start now, and they stand to the pixel.

## Decisions, defaults applied 2026-12-26

| | question | applied |
|---|---|---|
| SRV-83.1 | Laps of two recordings, when is a corner or a lap time level | under what their two lines show of the two receivers, and never under the table of before. Times, ranks and what is posted do not change |
| SRV-83.2 | Such a corner beside the start line | level under what the lap time is, as within one recording (SRV-78.4) |
| SRV-83.3 | Films of two recordings | place laps only where they show one road; half of the mean shift; said to be less sure than one camera's |
| SRV-83.4 | Send and Post in Compare on a phone | right under the gap, which is known at once; all that comes in later is under them |

## Boards, records and duels, 26 December

They went by the table of before, so of two close laps they said another than Compare. Made-up pairs of drivers, up to 1 s apart, of all such pairs:

| wander | said another than Compare: before, now | the slower one ahead: before, now, in Compare |
| --- | --- | --- |
| steady | 3.8 %, 0.0 % | 0.0 %, 0.0 %, 0.0 % |
| 1 m | 13.5 %, 0.0 % | 0.6 %, 0.2 %, 0.2 % |
| 2 m | 18.6 %, 0.6 % | 1.3 %, 0.1 %, 0.1 % |
| 4 m | 28.0 %, 1.1 % | 2.7 %, 0.3 %, 0.3 % |

Now they ask the two lines of the lap as it was posted, by the one function that Compare asks (`web/src/compare/apart.ts`), under the table of before never. What is left is meant: what a lap says of itself still
counts on a board for the quicker one alone (SRV-34.2), in Compare for both. Times, gaps, places and who holds a record are what they were; only "level" is said oftener, and a duel by less than the lines show is a draw. A duel decided
before stays as it was decided. `two_check.ts` holds it on pairs of its own: 0.0, 0.0 and 1.0 % at steady, 2 and 8 m, where the table alone has 4.4, 24.0 and 47.0 %; `server/scripts/try/lined.mjs` holds it on the server.

Only pairs under 3 s apart that the table does not call level are asked: the first with each, and each with the one above. A pair is some 2 ms, once: the server keeps it (`laps_between`). At most 60 new ones a question; the clean-up has worked
out those of long leaderboards before anybody looks (SRV-97.2, below).

**What still is not right.** A line that was
made to wander on purpose makes its lap level with quicker ones, by up to 2 s (SRV-97.3, below). All of it is on made-up receivers: no real pair of cameras was tried.

## Every other place, 26 December (SRV-97)

The badge under a lap, Home, Activity, days, two drivers, the list of challenges and the cards of a feed still went by the table. Of 189 made-up pairs of two drivers, 0.05 to 1.1 s apart, Compare calls 81 level; each of these
places called 41 of them quicker (21.7 % of all), and none now. The server answers 38 questions that have two laps beside each other: 35 had some pair that it did not say to be level, now none.

- `lapLevel` asks the two lines itself (`compare/apart.ts` `linesOf`), so a place that shows two whole laps has nothing to do for it. Where a lap comes without its line, the server says what the two show (`beside`), or the page asks for the line once.
- `level_check.ts` (`npm run check -- level`) asks every place that has a function of its own, and reads the source: a file that holds two lap times against each other without asking, or says "quicker" with no word close by of when they are level, is red. `server/scripts/try/level.mjs` asks every question there is about one made-up pair. Neither has a list of places to keep up; both have a short one of what is let off, with the reason.
- Laps of one recording keep the rule they had: one receiver, so their lines say nothing of two.

**Not held by either check:** what a page draws from figures by a colour alone. It was looked for by eye.

### Before anybody looks (SRV-97.2)

The pairs of a leaderboard of more than 30 drivers are worked out by the clean-up, 600 every quarter of an hour, wherever a lap came, went or turned; a shorter one has no more than 60, which its first look has the time for. On
the store of `server/scripts/many.mjs` (20,000 laps, 1,000 drivers, 60 tracks), 24 leaderboards nobody had opened: 1,321 pairs open at the first look, 51 of them told by the table alone, 137 ms; after the clean-up none, 27 ms.
A clean-up takes some 1.3 s and reads 7,000 to 10,000 rows, the first one after the change 128,000. The largest boards come first: after 14 of them 90 of 236 were done.

### A line made to wander on purpose (SRV-97.3)

How much a lap can leave open beside a steady one, by what the server takes for a lap of the track:

| the line | honest: median, 99 % | made to wander: median, most | refused as another track |
| --- | --- | --- | --- |
| 4 m | 0.45, 0.95 s | 0.62, 0.90 s | 0 of 30 |
| 8 m | 0.78, 1.82 s | 1.21, 1.79 s | 2 of 30 |
| 15 m | | 2.25, 3.47 s | 9 of 30 |
| 20 m | | 3.07, 4.74 s | 14 of 30 |

**Held off:** past 2 s. No two lines leave more than that open any more, here or in Compare. Of 316 honest pairs with both receivers under a poor sky the times were truly off by more than 2 s in one (2.05).

**Left, on these figures:** up to 2 s. A line that is made to wander by 4 to 8 m is what an honest one looks like under a poor sky, so no rule tells the two apart. To count only the quicker lap's line would do it, but under such a sky
the difference of two times is off by 0.21 to 0.44 s in the median and by more than 0.55 to 1.00 s in a tenth of the pairs: an honest driver under trees would lose duels that nobody can say were lost. And it buys little: whoever makes up a line can
make up a quicker time in the same file, and win. What it can do is a draw of a duel lost by less than 2 s; it moves no time, no place and no record.
