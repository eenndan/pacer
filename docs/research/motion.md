# What the camera felt: the same place by accelerometer and gyroscope

SRV-90, December 2026. GPS drifts by metres; a GoPro's accelerometer and gyroscope do not, and are on the film's own clock. Do turning rate and acceleration tell where on the track two laps are at
the same place, and so how long each took through a corner?

**In short.** For laps of one recording, beside the films: yes. Every lap goes over the same bumps, and where the sensor felt them all through a corner a true loss of 0.2 s is now told in 29 % of
cases where it was told in 15 %, and one of 0.3 s in 48 % where it was 41 %, with no more told that is not so (7 of 1398 corners, 8 before). Built into Compare for that. By the sensor
without films, and for two drivers with two cameras: refused, below. Turning rate, the first idea, tells least of all: drivers turn in at other places.

**All figures of right and wrong are of made-up recordings.** No real one was at hand where this was made; the main session then ran `web/scripts/motion-real.mts` on one, [below](#on-a-real-recording): the sensor reads the road there too, but whether what is told is so cannot be known from it. Lap times do not change, nothing new is posted.

## Made-up recordings

`web/src/compare/motionTruth.ts` writes what a sensor would on the made-up drives of `truth.ts`, whose place at every moment is known. No two laps share a signal: each has its own line, speed, braking point and
slides, and runs its own strip of a road that is rough in two dimensions. The papers themselves could not be opened from here: figures with a link are as search results quote them.

| what | how large | from |
|---|---|---|
| the road | ISO 8608, 4 to 24 · 10⁻⁶ m³ at 0.1 a metre (class A is 16 in the middle), falling with the square; two lines a metre apart share the long waves, not the short | [coherence of two tracks](https://link.springer.com/article/10.1007/s40534-017-0122-1). For a kart track no figure was found: **assumed** |
| the line | off by 0.3 to 0.8 m on the road, 1 σ, by a lap; least at the apex | skilled drivers' paths differ by [about a metre](https://ddl.stanford.edu/publications/insights-vehicle-trajectories-handling-limits-analysing-open-data-race-car-drivers) |
| slides | slip of 3 to 5° at the limit, 30 % another each pass; one pass in twenty slides by 5 to 13° | **assumed**, no figure for karts was found |
| a head | turns into a bend by half a second's worth of the kart's turning, 0.8 s sooner, another each corner; looks aside by 18° (1 σ) every 5 to 35 s | [Land and Tatler 2001](https://www.cell.com/current-biology/fulltext/S0960-9822(01)00351-7): up to 45° in a hairpin, with the turning rate of about a second later. The looks aside: assumed |
| a body | rides on the seat like a mass on a spring, 5 Hz | [Paddan and Griffin](https://eprints.soton.ac.uk/466959/) |
| the engine | 8 to 14 m/s² on the frame, twice that on the steering column, a twentieth at the helmet; over 100 Hz a third of it is folded back | **assumed**; here the forward axis of real recordings was found 1.5 to 2 times too large for it |
| the sensor | 160 µg and 0.008 °/s a root hertz; off by 10 mg and 0.25 °/s (1 σ), by 0.25 mg and 0.02 °/s more a degree, over 20 to 35 degrees of warming; scale 0.4 % | [Bosch BMI260](https://www.bosch-sensortec.com/products/motion-sensors/imus/bmi260/), [BMI270](https://mouser.com/pdfdocs/Product_flyer_BMI270.pdf), parts of that kind. Which one a GoPro has is not known |
| the mount | at an angle of 10 to 12° (1 σ) two ways, 5° the third; one recording in three is knocked by 0.7 of that | assumed |

Four mounts: helmet, chest, nose, steering column. Four skies where GPS wanders: 3 m in 45 s, 4 m in 30 s, 4 m in 15 s and 5 m in 5 s, these two by a poor receiver that is late as well.

## Method

`web/src/compare/motion.ts`. Of the whole recording, 50 times a second: the push along gravity (the jolt), and the turning about the level axis across the camera (how a bump tips it). Neither asks how the camera is
mounted, for gravity says which way is up. Each lap's is read by the metre; waves of 1 to 6 m are kept, evened out over 12 m either side, so speed and mount do not matter much. The laps are laid on one in the middle of the recording by GPS, then
on what all the others felt, twice. One hidden walk over the metres that a lap may be off by, 9 either way, gives the likeliest place at every 0.4 m, how well it is known, and how much likelier than chance the readings
are there. This last is the gate: under 0.02 a step, over 80 m either side, the sensor says nothing. Terrain is used so to place [cars on motorways](https://www.me.psu.edu/toboldlygo/Publications/Conferences/2008_Dean_HighwayEvaluationOfTerrainAidedLocalizationUsingParticleFilters.pdf), where half a metre beside
the line cost about a metre along it.

Laid at their true places, two laps' jolts are alike by 0.5 to 0.6 (correlation) on the chest, 0.4 to 0.5 on a helmet, 0.2 on the nose, where the engine is in them, and under 0.1 on the steering column; half a metre to one metre off, nothing is left of it.
On the nose the tipping does it instead.

`web/src/compare/onRoad.ts` puts it beside the films: only in corners felt all through, and only where both ends lie within 3 σ of where the films have them; there the two are weighed by what each says of itself, and the corner
asks for 4.5 σ, no less than 150 ms, where GPS and films ask for 200 to 500. All other corners are told as before.

## What it does: laps of one recording

Constants were set on the tracks club, fast and tight. These are three others, `long`, `bends` and `hook`, with drivers and roads of their own; 96 recordings of 12 laps, all mounts and skies alike, 1398 corners.
Films are off as they were found to be on a real recording ([place-film.md](place-film.md)): 0.3 m in half of the places, 1 m in most others, 3 m in 6 %. `tsx web/src/compare/motion_check.ts judge 200003`, and `300007`.

| | GPS | films, today | films and sensor |
|---|---|---|---|
| place at a corner's ends, median / 90 % | 1.8 / 6.0 m, 90 / 310 ms ¹ | 0.33 / 1.31 m | 0.30 / 1.21 m |
| a corner's time | 66 / 245 ms | 28 / 99 ms | 26 / 95 ms |
| off by more than is said | 2.4 % | 0.5 % | 0.5 % |
| a true loss of 0.1 s is told | 4.0 % | 1.3 % | 1.9 % |
| of 0.2 s | 21.2 % | 15.2 % | **28.5 %** |
| of 0.3 s | 46.4 % | 40.5 % | **47.8 %** |
| told, and not so by half | 34 | 8 | 7 |

¹ over the whole lap, from another run on the same tracks (264 pairs), where the films had 16 / 69 ms and both together 14 / 64.

| a loss of 0.2 s, by films, then with the sensor | | corners felt |
|---|---|---|
| nose | 18 to 45 % | 38 % |
| chest | 15 to 28 % | 17 % |
| helmet | 16 to 24 % | 11 % |
| steering column | 13 to 18 % | 8 % |
| 3 m in 45 s | 28 to 46 % | 28 % |
| 4 m in 30 s | 22 to 35 % | 18 % |
| 4 m in 15 s, poor | 7 to 24 % | 21 % |
| 5 m in 5 s, poor | 1 to 5 % | 5 % |

In no row is more told that is not so. A loss of 0.1 s stays untold: a limit of 100 ms told a third of them, and more that were not there.

**Silent**, in `motion_check.ts`: no sensor, no accelerometer, one that is stuck, the sensor of another recording: 0 corners. A minute without it: 8 corners felt of 26, and no more told wrongly than by the films. A stuck sensor at first agreed with itself
perfectly; stretches where nothing moves now say nothing.

## How it was come by

These tracks were looked at four times, each time with new drivers. The first look, by an earlier rule, was a yes. The second, by the code of the page, had more told that was not so (25 for 18): corners felt in part, and a limit of 100 ms. Both were put right
on the setting tracks. The third is the refusal below. The fourth, with the films, had 3 told wrongly of 1106 where the films had 2, and 0.2 s told in 32 % for 13; after it one thing was changed, which way the axes are written, and the tables above were made anew.

## Refused, by these figures

**The sensor without films.** In 939 corners, where GPS alone told 0.2 s in 20 %, the sensor and GPS told 32 %; but 24 were not so by half where GPS had 21, and of laps driven alike 18 of 693 were told to differ, not 13. Nearly all of
that was the steering column, whose engine can look like a road. A false claim is worse than silence. The open recording has its films, so little is lost.

**Two drivers with two cameras.** 144 pairs, 641 corners. Two drivers' lines share less of the road, and two mounts feel it differently. The gate let through no corner at all, so with it nothing changes; without it, by the limits of Compare:

| | GPS | sensor | films | films and sensor |
|---|---|---|---|---|
| place, median / 90 % | 1.54 / 6.66 m, 73 / 331 ms | 1.02 / 7.07 m, 50 / 360 ms | 0.73 / 2.21 m, 35 / 112 ms | 0.58 / 2.05 m, 28 / 107 ms |
| a corner's time | 67 / 288 ms | 66 / 320 ms | 38 / 148 ms | 38 / 122 ms |
| off by more than is said | 0.2 % | 4.7 % | 2.0 % | 0.6 % |
| losses of 0.1, 0.2, 0.3 s told | 6, 18, 34 % | 8, 20, 39 % | 4, 20, 37 % | 5, 21, 40 % |
| told, and not so by half | 0.6 % | 5.8 % | 2.8 % | 0.8 % |

By itself it brings ten times the false ones. Beside the films it may take some away, and tells next to no more; it would need what each camera felt to go with every post, some 10 KB a lap. Not built. If a real pair is ever at hand, that is where to look again.

**Turning rate.** Alone it moved the median place from 1.9 to 1.3 m on the nose and to 1.6 on a helmet, but never knew how well: a driver who turns in 2 m later is told as 2 m further on. With the bumps it covered a little more and brought more
that was not so. [lap-crossing.md](lap-crossing.md) had found the same of GPS's own heading. The level axis along the kart (how it rolls) was left out too: it follows how the driver leans.

## On the page

In Compare, laps of the open recording where GPS wandered: while the films are read, a scan worker reads the sensor from the same files and lays up to 16 laps, and those on the table, on one road (12 laps: some 2 to 5 s here). Kept in the browser, 5 KB a lap, 400 laps at most;
used once the films have placed the pair. The code, 4.7 KB with all that asks for it, is fetched only then but for the small part that lays the two together. In a build walked with a made-up GoPro film with bumps (`web/scripts/road.mjs`): films and sensor 69 s, 12 of 12 laps on the road, nothing worked out the second time.

## On a real recording

    cd web && npx tsx scripts/motion-real.mts GX01....MP4 GX02....MP4

It prints how many laps the sensor could be used for, how many corners were felt, how far from GPS it places them, how long it took, and two tests that need no truth. By the jolts alone and by the tipping alone a place should come out the same: on the made-up GoPro 0.23 m
apart, 0.2 % past 3 σ. With every lap's sensor read some seconds beside the lap, no corner should be felt: 0 there. **If more than a few are, or past 3 σ is over some 5 %, the road here is not as it was made up, and the sensor should go out of Compare**: take the `import('./road')` out of `web/src/compare/store.ts`.
Then the same laps in the app, against what their films say.

**Tried on one, 26 December**, by the main session, as it wrote in [the pull request](https://github.com/eenndan/pacer/pull/1584); one track, one mount, GPS that wandered:

| | |
|---|---|
| laps the sensor could be used for | 24 of the 24 taken (41 clean) |
| corners felt all through | 158 of 194: 81 %, of the made-up ones 18 % |
| with each lap's sensor read beside the lap | 0 felt |
| by the jolts alone and by the tipping alone, 615 places | 0.17 / 0.64 m apart; past 3 σ 0.0 % |
| from where GPS has the lap | 1.62 / 3.81 m |
| a corner asks for, median / 90 %, by GPS, then with the road | 300 / 500 ms, then 207 / 600 ms |
| told where GPS alone left it level | 21 corners |
| laying 24 laps on one road | 4.4 s |

So by the rule above it stays. It does not show that the 21 corners are right: nobody knows the truth there, and both signals are of one camera. The script goes without the films; what the page says with them is still to be looked at.

## Not known, and left

- Everything about a real kart's vibration and a real track's roughness: a smooth new track gives less, and more laps then stay as they are.
- Films in the tables are off independently of the sensor and as they say. If real films err together with it, less is gained.
- A recording that is only kept, not open, has what was worked out while it was.
- On a slow phone the laying takes longer than here, in the background; it was not timed on one.

## With a post (SRV-95)

A posted comparison went with the films' placing alone, and nothing said that its two laps were of one recording: of the same two laps the driver was told of a corner, and whoever read the post "15 level of 15 parts". Found on a
made-up recording, in the page; the driver, too, saw it level as soon as the laps were posted. Now there goes with it, where the camera felt a corner:

- the places of one lap along the other, in cm, as before (docs/research/place-film.md), but with what the sensor said weighed in;
- a point: both laps are of one recording. The server takes it for two laps of one driver alone;
- a letter for six of those places: felt well enough, or not.

Some 385 letters for a lap of 45 s. The jolts themselves, times of day and any place on earth are not in it. Lap times, and what is ranked, are not touched. The driver's own page goes by the same letters, so of the two laps, in the order they were posted in, both have every corner to
the millisecond (`motion_check.ts`, 5 posts of 5; `web/scripts/online/felt.mjs`, with clicks). To go by the letters costs nothing: of 688 corners on the tracks above (seed 200003), a loss of 0.2 s told in 28.9 % before and after, told and not
so by half 2 and then 1. The page says that some corners go by what the camera felt, and to a reader that it was read in the author's browser. That is the
author's word: the server believes it of the driver of both laps alone.

**The lap that brought the track.** A new track's line is that of the lap it came with, drift and all. That lap lay best on its own line with its drift left in, so Compare did not count the two as free of it, and the sensor was not used. Now the
laps of one recording are taken without the drift all together, or none, whichever lies nearer together, as where there is no line. The same tracks, with the first lap of each pair as the line (`motion_check.ts judge 200003 --track`):

| 687 corners | before | now |
|---|---|---|
| corners felt | 0.1 % | 18.2 % |
| a loss of 0.2 s told, films and sensor | 9.2 % | 28.7 % |
| told, and not so by half: films and sensor | 0 | 2 |
| told, and not so by half: GPS alone | 71 | 20 |

**Where the two may still differ.** With a third lap on the table a reader has the places, but not that the two are of one recording: more is level. The other way round, one corner in 14 had another limit. A post keeps what went with it when it
was made: the films' word alone, if the recording was compared open only afterwards. While the films are not read yet, or say nothing, neither is told that the laps are of one recording, and both go by GPS as before. A page that was open
before this came reads the new letters as none, and goes by GPS until it is loaded again.

## Decisions, defaults applied 2026-12-26

| | question | applied |
|---|---|---|
| SRV-90.1 | What the camera felt, in Compare | for laps of the open recording whose GPS wandered, beside their films, in corners felt all through and where the films say the same; such a corner is level under 4.5 σ, no less than 150 ms |
| SRV-90.2 | The same without films, or for two recordings | not used: more would be told that is not so |
| SRV-90.3 | Does it go with a post | no: it stays in this browser, and what is posted does not change. **Since SRV-95** what it says of two laps' places goes with the films' own, above; what was felt stays here |
| SRV-90.4 | Built before any real recording was tried | yes, on held-out made-up ones, with a script to try it and what would take it out again; one was tried since, and it stays |
