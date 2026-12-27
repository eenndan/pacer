# Compare studio: feature and UX spec

Base: `c736c218`. Paths are under `web/src/` unless noted. "Exists" means I read the code there. Nothing was built or run in a browser.

## 1. What the best do

Evidence: **[P]** I read the page; **[S]** search extract only; **[V]** a vendor's own claim. The user evidence is thin: Reddit, Hagerty and Racelogic's guide refused fetching. F1-Tempo's page is script-only. I found no usable feature evidence for Popometer or Serious Racing's current site.

| Product | Does best | Praise / complaint | Take |
|---|---|---|---|
| [MoTeC i2](https://www.motec.com.au/i2/) [S] | Linked cursor and zoom, overlays, running variance, section times | [Users could not put variance on the track map](https://forum.motec.com.au/viewtopic.php?p=16791); laps drift out of line and need manual offset | Everything linked; gain/loss on the map by default |
| [AiM RS3](https://docs.aim-sportline.com/racestudio3/html/release/what-s-new-release.html) [S], [karters' thread](https://forums.kartpulse.com/t/navigating-aim-race-studio-2-vs-race-studio-3/11472?page=5) [P] | Aligns laps segment by segment; map coloured by time compare | Praise: braking points line up. Complaints: GPS shift between sessions on small kart tracks, reference lap changing unnoticed, learning time, false confidence in lines | Align by corner; name the reference always; say what a line cannot tell |
| [VBOX Circuit Tools](https://vboxmotorsport.co.uk/en/circuit-tools) [S] | Two synced videos, faster bordered green; up to 6 laps; delta-T | [Time-synced video drifts apart](https://rennlist.com/forums/data-acquisition-and-analysis-for-racing-and-de/964878-really-cool-side-by-side-video-tool.html) | Lock to place by default |
| [Garmin Catalyst](https://www.hagerty.com/media/motorsports/review-garmin-catalyst/) [S] | Few opportunities, clips of one corner lap after lap | Simple; not a deep data review | Top 3 first, video looped at the corner |
| [RaceChrono](https://apps.apple.com/us/app/racechrono-pro/id1129429340), [Harry's](https://apps.apple.com/app/id338257907), [TrackAddict](https://apps.apple.com/us/app/trackaddict/id632355692) [S] | Graph, map, video and comparison video on a phone | Analysis liked; Harry's reviews mixed | Phone is a full citizen |
| [Track Titan](https://www.tracktitan.io/post/new-track-titan-feature-launch-introducing-3d-replay) [P,V] | One biggest loss first; ghost or dual view; place sync or time sync | [Trustpilot](https://www.trustpilot.com/review/www.tracktitan.io) [P]: clear visuals, "where I lose time". Complaints: price, missed laps, slow loading | Both sync modes, one obvious start |
| [trophi.ai](https://trophi.ai) [S,V] | Corner-by-corner coaching | No independent evidence found | Sentences, but from rules |
| [Coach Dave Delta](https://coachdaveacademy.com/documentation/how-to-compare-laps-in-delta/) [P,V] | Reference from self, friend, pro or history; drag a lap in | Paid, few references | One picker for every source |
| [Garage 61](https://coachdaveacademy.com/tutorials/coach-dave-delta-vs-garage-61-which-is-best-for-you/) [P, written by a competitor] | Free, huge pool of other people's laps | Reader must interpret alone | Social pool plus plain sentences |
| [VRS](https://virtualracingschool.com/academy/tag/analysis/) [S] | Compares habits as well as laps; team sharing | Free access to team data is limited | Teammates one tap away |
| [Sim Racing Setups F1](https://simracingsetup.com/support/how-to-analyse-laps-using-our-f1-telemetry/) [P,V] | Zoom the chart: map and transport zoom too, play loops it; loss printed at each corner on the map | none found | **Copy this interaction** |
| [F1 dominance maps](https://f1-webv2.pages.dev) [S] | 25 equal parts coloured by who is quickest | Reads in one second | The hero picture, on corners rather than equal parts |

**Our opening:** real karts, anybody's lap, two videos locked to the same place, and figures that admit when they are level.

## 2. What exists, and the one thing to fix first

| Exists | Where |
|---|---|
| Two videos locked to place, loop, frame step, 0.25-1x | `social/pairSync.ts`, `SideBySide.tsx` |
| Delta, speed chart, coloured line, cursor | `social/maths.ts deltaTo`, `draw.ts drawChart/drawMap` |
| Corner rows: time, entry, min, exit, brake metres | `social/cornerWork.ts compareLaps` (worker) |
| Every part of the track (line-C1, C1, C1-C2 ...) for any number of laps | `cornerWork.ts partsOf` |
| Summary sentence | `social/learn.ts takeaway`; per corner `lesson.ts leadOf/factsOf` |
| One-corner view with both lines, brake ticks and loop | `LearnLap.tsx`, `learnDraw.ts drawStretch/drawBrakes`, `lesson.ts stretchOf/sliceOf` |
| GPS holes, laps driven the other way round | `lessonWork.ts holesOf/turned` |
| Comments pinned to a place | `Comment.atM` in `social/contracts.ts` |
| Race of all laps of ONE recording | `app/Race.tsx`, `analysis/race.ts` |
| Brake and coast detectors | `analysis/channels.ts brakeOn/coastingSpans` |

The pieces are spread over five pages (lap, analysis, learn, head to head, my recordings) and none takes more than two laps. The studio merges them.

**Fix first (P0-0): alignment.** Social pages pair laps by equal *fraction of distance*. If one lap runs wide once, everything between is shifted. My arithmetic for a 1 km lap with the extra path at 30%: 4 m extra gives up to 2.8 m of misplacement, i.e. 0.19 s of false delta at 15 m/s. That is larger than most corner losses. The analysis app already aligns by corners (`analysis/corners.ts lapAlignment`, `analysis/crossRef.ts`); its own note (`analysis/delta.ts`) records up to 0.075 s difference on the fixture.

- New `social/align.ts`: `alignTo(ref, lap, outline): { lap: LapTelemetry; warp; real: boolean }`.
- Fit the lap onto the reference (`crossRef.fitLoop`, accept only if `drawable`), match corners with `lapAlignment`, giving a monotone map `w: ref fraction -> lap fraction`, with 0->0 and 1->1.
- Return the lap **resampled so that sample i is the same place as reference sample i** (t, speed, x, y, g). Resample `ClipVideo.t` by the same `w`. All existing fraction-based code (`deltaTo`, `PairSync`, `atFraction`) is then right without change.
- No real match: identity, `real: false`, and the note "Matched by distance, not by corner".
- Done when: rows + straights still equal the lap difference to the millisecond; delta at the finish is unchanged; a synthetic lap with 4 m added in one corner shows under 0.03 s false delta afterwards.
- Use it on the lap, learn and analysis pages in the same PR, or two pages will print different figures for one pair.

## 3. Honest limits (apply everywhere)

| Figure | Rule | Basis |
|---|---|---|
| Corner time, lap against lap | Under **0.10 s (0.15 s in a slow corner, or when a lap's timing is unsteady; more yet where its GPS is poor, §9.1): "level"**, grey, never green/red, never in a sentence as a loss | Measured, §9 |
| A way between two corners | Under 0.07 s, the same | §9 |
| All the straights together, a third of the lap | Under 0.14 s, 0.13 s nothing is said of them | §9 |
| Lap time gap | Under 0.07 s: print it, call it level; more where a lap's GPS is poor (§9.2) | docs/ACCURACY.md, §9.2 |
| Min speed difference | Colour from 1.8 km/h (1.2 mph), on a poorer clock up to 6.8 (§9.9) | same, fix noise 0.62 km/h |
| Entry/exit speed difference | Same 1.8 km/h | assumption: not measured for these edges |
| Brake point | Under `max(3 m, 0.15 s x onset speed)`: "about the same place". Whole metres, prefixed "~" | 3 m is `learn.ts BRAKE_M`; the 0.15 s part is my proposal (1.5 fixes at 10 Hz), not measured |
| Lines on the map | Draw them, **never print a lateral distance** | refused §37: 1 m reads as 0.58 m |
| Longitudinal g | Smoothed GPS speed derivative, not a pedal | `analysis/gmeter.ts` |

One footer line: "Level by GPS: under 0.10 to 0.15 s in a corner, 0.07 s elsewhere (as the pair has it). Lines from two cameras can sit 1-3 m apart." Different class or conditions: amber chip "Senior v Rental" / "Dry v Damp" beside the title, and the sentence never says "you lose", only "is quicker".

**Do not build** (refused, `studio/docs/refused-2026-09.md`): intervals on losses (§3), lift-to-brake hesitation (§9), rpm (§11), graded brake or throttle band (§12), "brake N m later" as advice (§16), early/late apex (§36), wide/tight in metres (§37), ideal-lap film (§31), predicted lap (§24), overdriving (§6). On *exported clips* also no scrolling delta band (§25) or sector chips (§26); on the *share card*, no per-corner cells (§27).

## 4. The model

- Route: `#/compare/<ref>/<lap>[/<lap>[/<lap>]]?p=c4&at=0.412&sync=place&x=m&v=2`. Ids are post ids; `open-3` (open recording) and `rec:<key>.<lap>` (my library) work on this device only.
- **Slot 1 is the reference.** Every delta is `lap - reference`: + is slower (red), - is faster (green). The reference chip says "Reference" in words.
- Defaults: from somebody's lap page, reference = that lap, slot 2 = my best there. No lap of mine: the class record, as `refs.ts bestBeside`. The **focus lap** (whose losses are listed) = my lap if present, else slot 2.
- State (one signal store, `social/compare/store.ts`): `laps[1..4]`, `ref`, `focus`, `cursor` (0..1 of the reference), `window [from,to]`, `selectedPart`, `sync: 'place'|'moment'`, `playing`, `rate`, `loop`, `channels`, `videoPair [i,j]`.
- `cursor` changes at frame rate and must not re-render components: subscribers draw to a canvas overlay (the pattern of `watchHud.ts`: static layer drawn once, then blit + dot). Everything else may re-render.
- URL is updated with `replaceState` on pause or selection, at most every 300 ms. Opening the URL restores all of it.
- Colours by slot: 1 amber, 2 cyan, 3 magenta, 4 white. Also by dash (solid, 6-3, 2-3, 8-3-2-3) and by a numbered dot, so colour is never the only cue. Red and green are only for slower/faster, so no slot uses them.
- Old addresses `#/lap/a/vs/b` and `/analysis/vs/b` stay; their main button becomes "Compare". `#/vs/a/b` cards ("Compare the two laps") open the studio.

## 5. Layout

**1440 x 900** (full width, 16 px gutters; nav collapses to 48 px)

```
| [1 Owl 31.760 Ref][2 You 32.104 +0.344][+ Add lap]   sync: Place|Moment   Share   ⋯ | 56
| VIDEO A            | VIDEO B            | MAP: who is quicker        | WHERE YOU LOSE   |
| 16:9, 470w         | 16:9, 470w         | parts coloured, loss at    | TIME (list, 300w)|
| name  71 km/h      | name  73 km/h      | each corner; dots move     | 1 C2  -0.18 ▶    |
|--------------------+--------------------| (zooms with the window)    | 2 C8  -0.12 ▶    |
| ⏮ ▶ ⏭ 1x loop  [parts ruler: C1 C2 C3 ...............] Δ +0.333       | sentence on top  |
| CHARTS, one x axis: Δ 90 | speed 170 | across g 70 | along g 70 | brake/coast 14 each |
| CORNER CARDS: horizontal strip, 220w each, selected one expands to a corner panel       |
```
Videos + charts fit in the first screen. The list column is sticky. Charts take the width of the left three columns.

**1024 x 768**: two columns. Row 1: videos side by side (full width, 288 high). Row 2: transport. Row 3: charts 62% / right 38% with tabs `Losses | Map | Corner`. g channels are off by default. Corner strip below.

**390 x 844**: one column, no horizontal page scroll.
1. Sticky top (never scrolls away): video stage 390 x 219. **One video large, the other as an inset** (120 x 68, bottom right; tap swaps, long press hides). Rotating to landscape gives two halves, full screen.
2. Sticky transport 52 high: play, delta (big), 1x / 0.5x / 0.25x, loop.
3. Parts ruler 32 high, snaps to corners.
4. Segmented tabs: `Losses` (default) `Map` `Charts` `Corners`. Charts: delta 80 + speed 150, others behind "More channels".
5. Lap chips scroll sideways under the nav; `+` opens the picker as a bottom sheet.

No lap has video: the stage becomes the map with the ghost race; same transport. One lap has video: its video + map in the other pane.

## 6. Features

### P0-1 Lap tray and picker
- Chip: number dot, avatar, name, time, gap to the reference, class/conditions if different. Tap: menu `Make reference`, `Losses for this lap`, `Show video`, `Open the lap`, `Remove`. Drag a chip onto slot 1 = make reference.
- `+` sheet sections, in order: **Mine here** (`api.myLaps(trackId)`), **People I follow**, **Record and next quicker** (the lap just ahead of the focus lap), **Leaderboard** with class filter (`api.leaderboard`), **Open recording** (`refs.ts openLaps`), **Library** (`libraryWork.ts`), **Paste a link**. Only laps of this track; search by name on top. A tap adds at once; the sheet stays open until 4.
- Everywhere else a lap is shown (feed card, leaderboard row, watch, record): a **Compare** button. If I have a lap there, it opens the studio with mine. Long press / `⋯` "Add to compare" fills a floating tray ("2 laps · Compare"), kept in localStorage per track.
- Refusals in words: other way round (`lessonWork.turned`), other layout (`sameTrack.apart`), a fifth lap ("Four at most: remove one").
- Data: post, `api.telemetry(id)`. New: tray, picker.

### P0-2 One linked cursor
- A press or a drag on any chart, map, ruler or scrubber sets `cursor`; all others follow in the same animation frame; paused videos seek (latest wins, `clipSync.ts`). Hover only previews a thin second line and the figures there, stopped or playing (SRV-104: a mouse on its way to a button moved stopped films).
- Readout in the chart's top line, one column per lap: `212 m · C3 | 71 · 73 km/h | Δ +0.333`. Values: `atFraction(v, cursor)`.
- Magnet: within 6 px of a corner's apex or a brake onset the cursor snaps; Alt disables.
- Charts: x is the reference's metres (`x=m`), or seconds of each lap (`x=s`, P2).

### P0-3 Channels
| Channel | Formula | Source |
|---|---|---|
| Delta | `t_lap[i] - t_ref[i]` after alignment | `maths.deltaTo` |
| Speed | `v[i]`; slower/faster fill only where the gap is over 1.8 km/h | `draw.drawChart` (one reference today: extend to 4) |
| Across g, along g | `g.across[i]`, `g.along[i]` | `LapTelemetry.g`; absent: "No g in this lap" |
| Brake / coast / drive | one 14 px strip per lap: brake = `brakeOn`, coast = `coastingSpans`, rest "drive" (plain, unlabelled as throttle) | `analysis/channels.ts` in the corners worker; send spans, not samples |
- If two laps' g have different `source`, note it: "g measured differently: compare shapes only".
- Corner bands shaded and named across all charts. Delta axis is symmetric and rounded to 0.1 s.
- Zoom: Ctrl/⌘ + wheel, pinch, or Shift+drag. **The window is shared**: map zooms to it, ruler marks it, play loops inside it (`PairSync.stretch = window`). Esc or double-click = whole lap. A plain wheel scrolls the page.

### P0-4 Who-is-quicker map (dominance)
- Parts are `partsOf`: each corner and each way between, not 25 equal slices. A lap has roughly 15-19 parts, long enough to beat the timing noise and nameable in a sentence.
- Colour = the slot of the lap with the smallest part time **if it beats the second by the part's limit (§3) or more, else grey "level"**. Line 7 px, with the slot's dash. Merge a way shorter than 25 m into the following corner.
- Label at each corner for the focus lap: `-0.18` style loss, only when not level; hidden under 520 px wide except the top three.
- Hover: `C4 · Owl 3.412 · You 3.590 · +0.178`. Tap selects the part. Head line: "You are quicker in 3 of 17 parts, level in 6."
- Toggle `Quicker | Speed | Gain`. *Gain* (P1) is a continuous ramp of `dΔ/ds` over a 30 m boxcar, clamp +-0.01 s/m, with a legend.
- Exists: `partsOf`, `BestOf.tsx` (uses it for "best of everyone"), `drawMap` (needs a per-part colour).

### P0-5 Where you lose time (the list)
- Row: rank, part name, loss, 60 px sparkline of delta through the part, one reason, play. Sorted by `loss = part_focus - part_ref`, largest first; level ones folded under "7 more, level"; gains in a second group "Where you are quicker".
- Losses that GPS cannot tell from the first of a rank share its rank (`1 = 1`): the top two are often not separable (§3 of the refusals).
- Reason = the first true of: brakes earlier (>= brake rule), min speed lower (>= 1.8), exit lower (>= 1.8), else blank. It is stated as a difference, not a cause.
- **Tap: selects the part, sets `window = stretchOf(row)`, both videos jump to its start, play at 0.5x and loop; map zooms; card opens.** Tap again pauses. The next row while playing continues with no pause. This interaction is the product: under 150 ms to the first moving frame when clips are buffered (target, not measured).
- "Walk all": plays each of the top 3 twice, then the next, with the sentence as a caption.
- Exists: `learn.byLoss`, `lesson.stretchOf`, `Clip.stretch`. Focus-lap GPS holes: "No GPS here", ranked last (`stepsOf` does it).

### P0-6 Corner cards
- Card (220 x 132): `C4 left 92°`, loss, then a 4-row mini table per lap: entry, min, exit, brakes. Differences beside the figures, grey when under the limit.
- Formulas (`cornerWork.compareLaps`): entry/exit = speed at the corner window's edges; min = slowest sample between; brake = `apex - last onset before apex` in metres; brake difference = `brakeM_lap - brakeM_ref`, + is "earlier"; time = `Δ(exit) - Δ(enter)`.
- Extra line: **"Then to C5: +0.06"** = the following way's part. Shown next to the corner, never added in silently, because an exit is paid for on the straight.
- For 3-4 laps, extend to `compareMany(laps, ref)` with **one brake threshold across all** (`theta` is the minimum of the pair today, so the reference's brake point could differ from card to card).
- Expanded: line zoom + slice of speed/delta + `factsOf` + notes + "Practise this" (adds to goals, P2).

### P0-7 Line zoom at a corner
- `drawStretch` with 2-4 lines: 2.5 px strokes, brake start as a tick across the line, min-speed place as a hollow ring, moving dot per lap, scale bar (5 or 10 m). Fit = the stretch's bounds + 10%, north up. Wheel/pinch zooms to 40 m across at most: closer than that shows only GPS noise.
- Offset between recordings: one translation per lap, `mean(ref - lap)` over the whole lap (`toSession.offset`), after alignment. Never fit per corner: that would hide the difference.
- Caption: "Shape can be compared; the distance between lines can't: GPS is 1-3 m." No satellite picture under it (RS3 users are misled by one).

### P0-8 Videos
- `sync=place` (default): `PairSync`, slot A real time, B's rate steered. Label under B: `0.94x to stay level`.
- `sync=moment`: both at 1x from the window's start; B's clock = `tb(fractionAt(t_B, t_B(from) + elapsed))`. The one that is ahead pulls away; delta still by place. Needs a second mode in `pairSync.ts`: feed-forward 1, error in seconds.
- Border 2 px green on the one that was quicker *through the selected part*, none if level.
- Two decoders at most. Laps 3-4 are on map and charts; "Show video" swaps one in. If B drops over 5% of frames in 3 s, fall back to stills of B on pause and say so (`ComparePane.tsx` has the rule).
- Sound: off / A / B (exists). Overlay on each: speed, small g dot, brake light when `brakeOn`. Preload the top loss's stretch on open.

### P0-9 Summary sentences (rules, not AI)
Every figure in a sentence must be printed on the page. Order, at most three sentences:
1. **Gap:** `{Focus} is {gap} s slower than {ref}.` Under 0.07: `The two laps are level: {gap} s apart.`
2. **Where:** smallest set of at most 3 corners holding 60% of the corner losses: `{x} s of it is in C2, C8 and C7.` (`learn.takeaway`). Straights larger: `Most of it is on the straights, the braking included.` Sum over the gap: `... and wins {y} s back elsewhere.`
3. **What differs there**, only if true in *all* named corners: `There {ref} brakes ~9 m later and carries 11-12 km/h more at the slowest point.`
4. **Strength** (replaces 3 if 3 is empty): `{Focus} is quicker in C5 (0.09 s).`
- Per corner: `C2: 0.18 s lost. {Ref} brakes ~9 m later, is 11 km/h quicker at the slowest point, 9 on exit.`
- Change needed: `takeaway` counts a loss from 5 ms; use the 0.07 s rule. Never "should", "because", "too early". 3-4 laps: the sentence is about focus against reference only.

### P0-10 Keyboard and touch
| Key | Does | Touch |
|---|---|---|
| Space | play / pause | tap a video |
| ← → / Shift | 1 frame / 1% of the lap | drag the ruler |
| ↓ ↑ or N P | next / previous loss | swipe a card |
| 1-9 | corner n (0 = whole lap) | tap a ruler name |
| L | loop the part | loop button |
| [ ] | slower / faster playback | speed button |
| S | place / moment | sync switch |
| R | race | Race button |
| V | swap videos | tap the inset |
| M | sound: off, A, B | speaker |
| F | full screen videos | rotate |
| C | comment here | long press on a chart |
| ? | this list (`app/ShortcutCard.tsx`) | none |
| Esc | close sheet, then window, then race | swipe down |

Keys are ignored in fields. One finger on a chart scrubs horizontally only after 8 px sideways (`touch-action: pan-y`); two fingers zoom. Targets 44 px. Charts are `role="slider"` with `readout()` as value text (exists in `LapPage.tsx`); delta is announced on pause only. `prefers-reduced-motion`: no automatic play on tap, no map zoom animation.

### P1-1 Ghost race
- All laps leave the line together: place of lap k at race time T = `atFraction(x_k, fractionAt(t_k, T))`; gap to the leader = `t_k(at this place) - T_leader(at this place)`, by the aligned place.
- Dots 12 px with initials, 1 s tail, ladder of gaps under the map; dots within 0.10 s are "together" (`RACE_TIE_S`). Speeds 1x, 2x, 4x. Race from any corner: T starts at that place for all.
- With video: A's video beside the race. End card: finishing order, "Where it was decided" = the largest part loss, Share.
- `analysis/race.ts` needs a full Session of one recording, so write a small `social/compare/race.ts`; reuse its thresholds and `app/race.css`.

### P1-2 Findings: share and annotate
- "Share this" on any card or window makes a **finding**: `{ id, author, refId, lapId, part: [fromM, toM], corner?: n, text (280), figures: snapshot, createdAt }`. Text is prefilled with the corner sentence, editable.
- Appears as: a card in the feed (looping pair at that corner, sentence, two names, "Open"), a pin on both laps' maps, and a notice to the other driver. Replies thread as comments do.
- Contract: add `createFinding / findings(postId) / removeFinding` to `social/contracts.ts` and `localApi.ts`. Audience = the narrower of the two laps' visibility; local-only laps cannot be used. Deleting either lap removes the finding.
- Smaller first step: `Comment.vs?: string` and `Comment.toM?: number`, so a comment restores the pair and window.
- Also: copy link (always the full state); copy picture (canvas: map + sentence; no per-corner cells, §27); export the pair as a clip, **only for laps of my own recordings** (`export/comparePlan.ts` works on a Session's originals).
- Draw on a paused frame (arrow, circle): P2.

### P1-3 to P1-6
- **Ask for help:** "What is {ref} doing in C2?" sends a finding with an empty answer to the quicker driver. No new data.
- **Suggested rival:** the lap just ahead of mine in my class, preferring one with video, on the empty slot. `api.leaderboard`, first entry with `gap < 0`.
- **My spread at a corner:** if my session is open or in the library, draw my other clean laps' part times as dots behind the loss: "you did 3.41 once: 0.02 s from Owl". Formula: `min(part_k)` over my laps; `partsOf`. Shared posts carry only lap times for the rest of the session, so this is for my own laps.
- **g-g plot:** `across` v `along` for the window, both laps, one ring at 1 g (`app/GMeter.tsx`). No "grip used %" across karts.

### P2
Time x-axis; two charts split view; speed-difference channel (`v_lap - v_ref`); draw on frame; practise list; coach mode where two people share one cursor live (needs a server); export of a shared pair.

## 7. Speed budget and states
- First useful paint is the 201-sample `trace` already in the post: draw map, delta and speed at once; swap in the 801-sample telemetry and worker results without moving layout (fixed heights, as in section 5).
- One worker call `askCompare({laps, ref, outline})` returns aligned laps, parts, corner rows, brake/coast spans, holes. Cache by `ref|lap|updatedAt`. Changing the focus is only a re-sort.
- Cursor frame: at most 4 ms for all canvases at 4x throttling (target). Own lazy chunk; no chart library (only Preact is installed; canvas helpers exist).
- States: loading = skeleton at final sizes; clip preparing = poster + progress (`LapVideo.Waiting`); telemetry failed = that lap's chip shows "Retry", others go on; one lap only = its lap page view + the picker open; private or deleted lap in a link = "This lap isn't shared with you", the rest still compare.

## 8. Work packages (parallel)

| # | Package | New files under `social/compare/` | Needs |
|---|---|---|---|
| A | Alignment + `compareMany` + worker answer | `../align.ts`, `work.ts`, `compare.worker.ts` | none |
| B | Store, route, page grid at 3 widths, states | `store.ts`, `Compare.tsx`, `compare.css`, `../routes.ts` | none |
| C | Tray, picker, Compare buttons elsewhere | `Tray.tsx`, `Picker.tsx` | B's store type |
| D | Charts, shared window, cursor | `Charts.tsx`, `chartDraw.ts` | types of A, B |
| E | Dominance map + line zoom | `QuickMap.tsx`, `lineDraw.ts` | types of A, B |
| F | Video stage, moment mode, transport, ruler, keys | `Stage.tsx`, `Ruler.tsx`, `../pairSync.ts` | B |
| G | Loss list, cards, sentences | `Losses.tsx`, `CornerCards.tsx`, `say.ts` | types of A |
| H | Race, then findings | `Race.tsx`, `race.ts`, `Finding.tsx`, contracts | A, B |

Freeze first, in one 15-line file (`compare/types.ts`): `Aligned`, `Part { name, corner?, from, to, ms[] }`, `Row`, `Spans`, `CompareState`. Then A to G run at once on fixtures from `synthetic.ts`. Only B edits `routes.ts` and `SocialApp.tsx`; only A edits `cornerWork.ts`; only H edits `contracts.ts`.

**Checks worth keeping (pure, fast):** alignment sums; level rule; sentence snapshots for 8 cases (level, faster but loses in one corner, straights, 1/2/3 corners, brake unknown, GPS hole); part colours with a tie; URL round trip. One browser pass at the three widths: tap loss 1, both videos loop, map and charts zoomed to the same window.

## 9. What one corner's figure is worth (WEB-241)

**The question.** A pass over a real recording found corner edges about 105 ms (median) and 300 ms (p90) from where another method puts them. Is a corner's loss then that uncertain? No. That figure is how far two methods are apart about one edge of one lap. The page shows a difference of two laps, each between two edges, and what both laps or both edges share cancels. Its size here: on the laps below, equal fractions of the distance put an edge 53 / 164 ms (median / p90) from the page's, and the nearest point of the line as drawn 24 / 59 ms, while the page's own edge is 15 / 40 ms from the truth. (The other method of that pass is not on record, so the 105 ms itself was not reproduced.)

**The measurement.** `web/src/compare/truth.ts` makes recordings whose truth is known: two circuits (971 m with 7 corners of 12-26 m radius, the desktop's synthetic one; a longer one with 2 sweepers, a kink and 2 hairpins), drivers of different pace, braking and line (0.8 m, and 0.25 m from lap to lap), and a receiver with the desktop generator's noise (`studio/dev/synth_gopro.py`): white 0.30 m and drifting 0.35 m, times 1.9, 0.46 s late, GPS9 at 10 Hz; or GPS5 at 18.2 Hz with no clock of its own, a fix about 28 ms from its place. Every recording goes the page's own way: gate, smoothing, core, lap line, telemetry of 801 samples, `compareMany`. The truth is when the kart passed the same gate across the track. 25 sets of 4 recordings on each circuit, about 1 800 laps and 300 000 corner pairs a row. The check on the receiver: a lap time comes out 23 ms (sigma) from the truth, and the cleanest real recording is 25 ms from its transponder.

Error of a difference, |shown - true|, ms: **median / p90 / 2 sigma**.

| Receiver | Corner, one recording | Corner, two recordings | Way between, two recordings | All ways, 2 sigma |
|---|---|---|---|---|
| **GPS9, the cleanest real noise (1.9)** | 22 / 61 / 74 | **28 / 77 / 95** | **15 / 42 / 52** | **114** |
| the same, drifting in 30 s, not 90 | 28 / 77 / 95 | 32 / 88 / 109 | 17 / 48 / 59 | 143 |
| GPS9, the middle recording's noise (4.0) | 40 / 108 / 132 | 43 / 119 / 145 | 29 / 81 / 100 | 218 |
| GPS5, noise 1.9 | 45 / 109 / 133 | 48 / 120 / 147 | 41 / 100 / 122 | 326 |

- It is the turn that counts, not how long the part is: 2 sigma is 55 ms in a 35 degree kink, 57-70 in corners of 50-70 degrees, 66-116 at 70-110, 105-144 past 130, but 26-74 on any way between. A shift of the GPS moves both ends of a straight alike and cancels; at the two ends of a hairpin it adds up.
- With almost no GPS noise a corner still has 2 sigma of about 59 ms: laps on different lines, and the smoothing.
- The desktop's 0.06 s for a corner is of laps that all drive one line.

**The limits** (`compare/types.ts`, `partLevel` and `sumLevel`, the one place): the house rule, 2 sigma of the difference. Two things a shared lap shows by itself make it wider, and the worse of the two laps decides.

| Seconds | Steady clock | Unsteady clock |
|---|---|---|
| A corner | 0.10 | 0.15 |
| A slow corner: under 58 km/h (16 m/s) at its slowest point | 0.15 | 0.20 |
| The way between two | 0.07 | 0.12 |
| All the straights together | 0.14 | 0.30 |
| A third of the lap | 0.13 | 0.18 |

A lap keeps 0.07 s here, and so does the gap that runs with the video; since WEB-275 both ask for more where the clock is noisy (§9.2).

**A slow corner.** Turn, length and slowest speed were tried on five circuits (25 corners, 14 sets each). Length says nothing (a 38 m corner asked for 197 ms, a 48 m one for 59). The slowest speed does: an error of the GPS is a distance, so it is more time the slower the kart. Under 16 m/s every one of 12 corners asked for 121 to 197 ms, 2 sigma (0.15 s together); over it the other 13 for 38 to 145 (0.09 s together).

**An unsteady clock** (`compare/steady.ts`). No lap, posted, in the library or in a file, says which GPS timed it, and the file format is not changed for it. The trace shows it: GPS5 dates its fixes by a packet a second, up to 0.1 s late, so over a second or two the lap's clock comes and goes against the speed the receiver measured. The sigma of that, over 1.5 s either side, is 6-10 ms with GPS9 and a good sky, 13-27 with GPS5, 9-16 with GPS9 and the middle recording's noise; 12 is the cut. All of 600 GPS5 laps are over it, 1 of 600 good GPS9 ones, and about 6 in 10 of the noisier. All 210 sample laps are at 0.3-0.4. The desktop's own mark of degraded timing (fixes rejected, dropouts) is not in a shared lap and is not used; where the GPS was away the part is "No GPS here", as before.

**Measured**, two recordings, 2 sigma in ms, the three circuits of `truth.ts`: GPS9 at noise 1.9: corner 87, slow corner 143, way 53, all the ways 123, a third 116. GPS5: 138, 185, 120, 310, 163. Of the corners shown, 1.5% go the wrong way (GPS5: 3.5%); of those truly within 0.03 s, 3.0% are shown (2.8%).

**When no part is over its limit but the laps are apart** (0.07 s or more), that is said: the straights, one way, or the third of the lap that has most of it, each only over its own limit; else "It is spread over the lap, a little in many places."

**Not covered.** Synthetic receivers, not real files, set these figures; no GPS5 camera has been timed against official timing (docs/ACCURACY.md). A lap time between two GPS5 laps is itself only good to about 0.13 s (since WEB-275 it is level under 0.17 s or more, §9.2). The running gap is good to about 0.10 s in the middle of a lap.

### 9.1 The line two laps are matched to (WEB-269)

**The question.** On a real recording (WEB-262), one corner's figure for one pair of laps changed with the lap whose line the track's outline was taken from: 0.17 / 0.57 s (median / p90) here, over six such lines. Which of it is a matter of definition, and which is error?

**The cause is the shift.** Two laps are laid on the line by moving each a little east and north, and that move was off by the driver's line: wide places counted for less, then the lap was moved again until the metres between the corners fitted. With the true shift put in on synthetic laps, 2 sigma of a corner falls from 105 to 56 ms and of a slow one from 164 to 78, with nothing else changed. How a gate is defined counts for little: a gate square to the line or the nearest point, a corner in ten differs by about 1 ms, in a slow corner with poor GPS by some 5 to 9%.

**What ships** (`compare/align.ts`): the shift is a plain least-squares fit of how far the lap is to the side, all places alike. Round a closed lap what drivers do cancels in it, and the line's own faults move two laps alike. Near one place the lap may move a little otherwise (100 m either way, held to the whole lap), as the GPS drifts. A corner's edge is where each lap crosses a gate square to the track's line. The track's line stays the reference: a lap has one time in a corner whatever it is compared with, two laps swapped give the same figures, and the parts are the lap to the millisecond.

Median / p90 / 2 sigma, ms, before and after:

| | Before | After |
|---|---|---|
| Corner, GPS9, lines 1-6 m apart | 31 / 87 / 105 | 22 / 65 / 79 |
| Slow corner | 53 / 137 / 164 | 40 / 98 / 119 |
| Way between | 14 / 44 / 55 | 14 / 47 / 57 |
| Corner, GPS9, noise 4 | 45 / 128 / 156 | 36 / 97 / 119 |
| Slow corner, noise 4 | 75 / 192 / 239 | 50 / 140 / 178 |
| Corner, GPS5 | 50 / 121 / 149 | 45 / 111 / 134 |
| The same corner on another lap's line, synthetic | 36 / 107 / 129 | 14 / 55 / 72 |
| The same corner on another lap's line, one real recording | 155 / 437 / 611 | 34 / 106 / 128 |
| The gap along the lap on another lap's line, the same recording | 73 / 246 / 361 | 14 / 57 / 89 |
| Matching one pair of sample laps | 22 ms | 3 ms |

An agreement is not a truth, so the recording was also asked by its speeds, which the match does not use: moved to lie on one another, two laps' speeds are 5.29 m (rms) from where the match puts them, before 5.48. Most of that is the drivers.

**Tried, and not taken**: the mean of the two laps, or of all, as the line (2 sigma 94 and 95 against 95 ms: nothing gained, and a lap would have other figures beside other laps); corner limits 10 or 20 m out on the straights (93 and 91: a corner would be something else than on the analysis page); wide places counting for less (on the recording, up to twice as far apart by line).

**The limits.** Laps as far apart as these, and a clock noise the first table did not have: the recording is at 16 / 35 / 73 ms (p10 / median / p90), past everything measured in WEB-241. Two steps are added, so more is level there; the first two stay, and hold on the wider lines too.

| Clock noise, ms | Corner | Slow corner | Way | All ways | A third |
|---|---|---|---|---|---|
| under 12 | 0.10 (0.088) | 0.15 (0.134) | 0.07 (0.060) | 0.14 (0.118) | 0.13 (0.113) |
| 12 to 20 | 0.15 (0.125) | 0.20 (0.189) | 0.12 (0.111) | 0.30 (0.276) | 0.18 (0.184) |
| 20 to 30 | 0.20 (0.165) | 0.30 (0.265) | 0.21 (0.166) | 0.44 (0.386) | 0.35 (0.265) |
| 30 and more | 0.30 (0.316) | 0.50 (0.479) | 0.40 (0.346) | 1.00 (0.805) | 0.70 (0.577) |

Seconds; in brackets the measured 2 sigma (`npm run check -- truth`). On the recording a quarter of all corners between clean laps are then over their limit, by the old limits 59%.

**Not proved.** One recording, one track, one camera, one driver's session: no other GPS, track or pair of recordings was tried, and it has no official times, so the error of a corner on real laps is not known, only how far it depends on the line. The two new steps rest on synthetic noise turned up until the clock looks as bad; whether real GPS is bad in the same way is not known. From 20 ms on, synthetic drivers about 0.05 s apart in a corner are nearer than the GPS can tell, and of the few corners still shown 8% (20 to 30) and a quarter (30 and more) go the wrong way; on the recording the laps were several times further apart. A lap's own 0.07 s is §9.2. Where a lap does not lie on the track's outline, two laps are matched to the reference's own line, and swapping them still changes a corner by 0.04 / 0.17 s on the recording.

### 9.2 Two lap times (WEB-275)

**The question.** 0.07 s is twice the sigma of the difference of two laps for the best recording that was timed officially (sigma 0.025 s a lap, docs/ACCURACY.md; the other two there give 0.15 and 0.25 s). Does a lap show by itself that its time is worth less?

**It does**, by the clock noise of §9 (`steady.ts`). A post and a friend's file carry it too: from the trace's 201 samples it is within 5 ms of what the telemetry's 801 say, and 0 to 5% of laps land in another row. So a lap time always asks the 201 samples, wherever the lap came from, and has one answer.

2 sigma of the difference of two lap times from two recordings, by the worse lap's clock, ms (synthetic truth; three circuits, GPS9 at noise 1.9, 4, 8 and 14 and GPS5 at 1.9; `npm run check -- truth`):

| Clock noise, ms | Measured, 2 sets / 10 sets | Limit before | Limit now |
|---|---|---|---|
| under 12 | 73 with the good receiver alone; 82 / 85 of all | 0.07 s | 0.07 s |
| 12 to 20 | 163 / 161 | 0.07 s | 0.17 s |
| 20 to 30 | 247 / 256 | 0.07 s | 0.25 s |
| 30 and more | 553 / 549 | 0.07 s | 0.50 s |

**What ships** (`compare/level.ts`, the one place). The measured time is shown as it is and orders every list, record and rank as before. Only what is claimed of two laps goes by the limit: who won, who is ahead, a record taken. The gap that runs in the player, in Watch and in a clip uses the limit of the two lap times, so that it says at the line what the page says. Two laps of one recording side by side keep none.

**A duel** that ends under the limit is a draw: nobody won. The limit comes from the laps of both sides, so both read the same. "Most improved" holds two gains against each other, each a difference of two laps, so its limit is the root of the sum of both squares (0.10 s with four clean laps). "Corners won" counts corners as before. A result that was kept before this stands.

**Not proved.** Synthetic noise only. The last row rests on noise turned up until the clock looks as bad as the real recording of §9.1; the worst recording with official times needed 0.25 s. No GPS5 lap was ever timed officially. A poorer receiver whose clock still looks steady (noise 4, under 12 ms) needs about 0.13 s and gets 0.07. A personal best against one's own earlier lap is told as before, and a goal is reached by the measured time.

Nothing is dropped: a level part keeps its figure in the list, in grey, and the parts are still the lap to the millisecond. `npm run check -- truth` measures it again (about 10 s) and fails when a limit and its 2 sigma part ways, when the two receivers are not told apart, or when a corner depends on whose lap the line was; `npx tsx src/compare/part_check.ts --all` (about 100 s) takes more laps.

### 9.3 Several parts together (WEB-290)

**The question.** Two laps 0.41 s apart, and the list told 0.08 of it: C4 and C5 lost 0.10 each, just under the limit of a corner. When may a run of neighbouring parts be told, though none of them can be?

**How the error grows.** A run's error is that of its two ends: an edge moved between two parts takes from one what it gives the other. 2σ of the difference, ms, 53 509 pairs of two recordings (`partTruth.ts` `wholes`; 3 tracks, 24 seeds, five receivers), by the number of parts:

| clock | 1 | 2 | 3 | 5 | 7 | 10 |
|---|---|---|---|---|---|---|
| 0 | 88 | 109 | 109 | 113 | 116 | 114 |
| 1 | 135 | 160 | 162 | 167 | 171 | 170 |
| 2 | 204 | 243 | 247 | 255 | 259 | 271 |
| 3 | 389 | 467 | 492 | 520 | 524 | 538 |

**The best of many.** A lap of 15 parts has some 80 runs, and the largest is the one looked at. The measured less the true time of each part is what two equal laps would show. The largest run of one sign, of up to 7 parts, in 95 of 100 such pairs is under 181 / 272 / 445 / 893 ms by clock. So 2σ would not do; the limits are 200 / 300 / 500 ms.

**What it does**, with the shape rules of `spread.ts` `runsOf`, on the two halves of the seeds (a sample of every other pair):

| clock, limit | equal laps with a run anywhere | runs told the wrong way | truly under half as large | gap less than a third explained, before → after |
|---|---|---|---|---|
| 0, 200 | 0.4 / 0.7 % | 0.1 / 0.3 % | 4 / 6 % | 11 → 7 / 10 → 6 % |
| 1, 300 | 0.6 / 0.6 % | 0.1 / 0.1 % | 9 / 8 % | 22 → 16 / 22 → 16 % |
| 2, 500 | 0.3 / 0.7 % | 0.0 / 0.5 % | 25 / 16 % | 46 → 41 / 46 → 39 % |
| 3, 1000 | 0.6 / 0.5 % | 18 / 9 % | 96 / 68 % | 46 → 46 / 46 → 45 % |

By the poorest clock nothing is told together: what would be shown is mostly chance. For comparison, with single parts at 2σ about a third of equal pairs have some part over its limit; a run is held to more, as it is picked. These drivers are near each other. In one real recording (WEB-315) corners were told together in 1 to 2 of 77 pairs of laps. `npm run check -- truth` holds the first two columns under 2 %.

### 9.4 Laps without a film (WEB-290)

They are driven on the track (`compare/drive.ts` makes it, `driveDraw.ts` paints it, on the page and in a clip). At the line the whole lap is shown; in motion a camera goes along: 36 m from top to foot where the lap is slowest, 95 where it is quickest, smoothed. The second kart is where its own clock says, so the metres between the two are the gap. What the camera shows is a function of the reference's place alone while something is drawn, and it is drawn within a 16:9, so a drawing lies on the same metres on every screen (`compare/check.ts` holds both).

### 9.5 A pass that is not the usual one (WEB-306)

**The question.** Two best laps are level in C5, and one of the drivers loses 0.6 s there on nearly every other lap. "Level" is true of the two laps and tells the driver nothing. When may one pass be called unlike the driver's others?

**The rule** (`habit.ts` `unusual`): three further laps or more; three quarters of them off the same way by more than GPS can tell; and the middle of them off by at least twice that. The noise of the pass itself is in every one of the differences, so counting alone does not do: with the middle held to once the limit, up to 2.7 % of laps driven exactly alike got a line.

**Measured** on synthetic truth (`npm run check -- truth`; 3 tracks, 10 seeds, five receivers; against 3 and 5 other laps, of the same recording and of other days). A check is one lap with all its 6 to 8 corners:

| clock | laps driven as all the others, with a line | a corner made 0.6 s quicker once, found | told within (95 of 100) |
|---|---|---|---|
| 0 | 1 of 4,013 (0.02 %) | 100 % | 81 ms |
| 1 | 0 of 2,683 | 97 % | 125 ms |
| 2 | 1 of 2,034 (0.05 %) | 75 % | 180 ms |
| 3 | 7 of 1,797 (0.39 %) | 27 % | 445 ms |

Of the synthetic drivers' own passes, which differ by some 0.05 s from lap to lap, 5 of 23,581 got a line, none the wrong way.

**One real recording (WEB-315).** Of 328 passes, 6 got the line; every one said "usually quicker", none "usually slower", all on 4 of the slowest laps of 41. Simple gates on the raw fixes gave the same sign wherever they could be read. One recording: no rule was changed on it; its cause is the next paragraph.

**Which laps are asked, and a lap that is slow as a whole (WEB-319).** Only the 19 quickest others were asked. That was cost, not intent: WEB-284 drew at most 20 laps, the quickest first, and the rule was put on that list. So a lap at its driver's usual pace was held against their best. Now all of them are asked: a lap costs about 1.5 ms in the worker, and 59 fit nearly any session. Of more, 59 are taken evenly by lap time, and the line says so ("on 50 of 59 other laps, taken evenly from 118"). That alone does not do: a lap 3 s slower all round is slower in every corner. So both conditions must hold a second time with each other lap taken at this lap's pace: the middle, by length, of the ratios of the lap's other corners (`paceOf`; of all its parts, where it has fewer than three other corners). By the corners, as on cold tyres a lap is slow in them and not on the straights. The figure and the count in the words stay the plain ones, as driven.

Measured on whole recordings (`habitTruth.ts`): 75 drivers, 40 laps each, five receivers, middle half of the lap times 0.54 s wide, 2.68 s from best to worst; the first laps slower, tyres, one lap in eight behind somebody, and four slow laps, two by 3 to 6 % on every part and two through the corners alone. How far laps spread is an assumption, not a measurement. Before → now, beside all the others:

| clock | corners | one-off 0.6 s quicker, found | 0.6 s slower, found | laps as driven: "usually quicker" | "usually slower" | of both, mostly the lap's pace | lines on the slow laps |
|---|---|---|---|---|---|---|---|
| 0 | 4,750 | 99.9 → 100 % | 100 → 100 % | 118 → 5 | 0 → 3 | 88 → 0 | 66 → 1, on 75 |
| 1 | 5,446 | 95.2 → 97.1 % | 98.5 → 97.5 % | 20 → 0 | 0 → 0 | 19 → 0 | 17 → 0, on 88 |
| 2 | 4,033 | 66.3 → 69.2 % | 83.6 → 70.0 % | 5 → 0 | 0 → 0 | 5 → 0 | 5 → 0, on 73 |
| 3 | 4,303 | 20.7 → 23.2 % | 31.0 → 20.0 % | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0, on 64 |

All laps asked but no pace taken out: 56 and 6 at clock 0, 35 of them mostly the lap's pace. Of 3,064 laps driven alike none had a line, before or now. The limits are as they were.

**A friend's file** holds three more laps at most, picked by the sender out of eight. Those eight were the quickest; now they are taken evenly from quick to slow. With the three quickest: 244 "usually quicker" and 0 "usually slower" at clock 0 before, 31 and 0 with the pace taken out. With three taken evenly: 8 and 5, and one-offs of either sign found alike (99.9 and 99.9 %; clock 1: 92.7 and 93.6 %; clock 2: 65.6 and 65.0 %); 1 of 3,064 laps driven alike had a line. A sender may still pick only their best; the line then tells of three laps, and cannot know which.

**Not covered.** Beyond that one recording, noise and drivers are synthetic. A driver who sends only their best laps has only those counted, so the line gives the number of laps. It says nothing of why, nor what the next lap will do (refused §3, §8).

### 9.6 A corner in one session beside the same corner in another (WEB-320)

**The fault.** The next-session card and the focus corners keep a corner as shares of the best lap it was picked on. A later session was timed between the same shares of *its* best lap (as the desktop does). Two best laps are not equally long place for place, so the edges lay metres off, and time was told as gained or lost that nobody gained or lost.

**Now** (`sameEdges.ts`): the earlier best lap is the line, and every clean lap of both sessions is laid on it by itself, as two laps in Compare, and timed between the earlier edges (WEB-325, below). Nothing new is stored, so older cards are measured this way too, while the earlier recording is kept whole. No figure, and a reason, where: that recording is gone or was timed anew, the laps do not lie on one another, the start line is more than 10 m away, or an edge has no match.

**Measured** (`npm run check -- truth`; 3 tracks, 3 receivers, 108 pairs of sessions of synthetic drivers, 627 corners; the change of the usual pass, shown less true, ms):

| edges | half under | 90 % under | worst | changes told | the wrong way |
|---|---|---|---|---|---|
| the same shares of two best laps (before) | 59 | 194 | 443 | 308 | 77 |
| the same edges (now) | 29 | 78 | 185 | 295 | 4 |
| the corners each session finds, by number (never used) | 418 | 1,765 | 6,686 | | |

5 of the 627 have no figure now.

**From what difference a change is told (WEB-322).** The desktop's 0.07 s is under that error, so changes were told that were none. Between two sessions a corner has a limit of its own (`sameEdges.ts` `BETWEEN`): twice the σ of the change, by the worse of the two sessions' clocks (`steady.ts`, the middle clean lap) and by whether the corner is slow. Half the corner's spread is still asked as well. Within one session the desktop's 0.07 s stays.

| clock | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| a corner, s | 0.08 | 0.09 | 0.11 | 0.20 |
| a slow corner, s | 0.12 | 0.13 | 0.16 | 0.28 |

The limits of two single laps (§9.2) were measured too and are wider than is needed, as a usual pass is the middle of about eight. A true change of 0, and of 0.1, 0.2 and 0.3 s either way, put on each corner's own error and spread:

| 601 corners, clocks 0 and 1 almost only | unchanged, told as changed | 0.1 s missed | 0.2 s missed | 0.3 s missed |
|---|---|---|---|---|
| 0.07 s (before) | 76 (12.6 %) | 293 of 1,202 (24 %) | 6 (0.5 %) | 0 |
| the limits between sessions (now) | 18 (3.0 %) | 557 (46 %) | 52 (4.3 %) | 1 (0.1 %) |
| the limits of two laps | 2 (0.3 %) | 942 (78 %) | 243 (20 %) | 30 (2.5 %) |

The limits were set on 600 pairs of sessions that held these 108. On 210 pairs of other seeds, two poor receivers of five among them (1,092 corners): unchanged but told 202 → 54; missed of 2,184: 635 → 1,277, 106 → 335, 32 → 108.

**Not covered.** Synthetic drivers and noise only. About half of all changes of 0.1 s are not told.

**Every lap on one line, and the length of a lap (WEB-325).** At first today's laps were matched to today's best lap, and the earlier figure was the one kept with the corner. Both are the analysis's own, which finds a lap at an edge only within 3 m to the side of its best lap: on a real recording with poor GPS that was at times 3 laps of 9, and their middle one is not the driver's usual pass. Compare's reach has been 10 m since WEB-262, for the same reason. So both usual passes are now measured anew, by Compare's matching, and the card shows the earlier one as measured so.

And a session was refused as another layout where its best lap was more than 2 % longer or shorter. One lap's length is off by up to 4 % where GPS is poor. The limit is the same, but it is the middle clean lap of each session that is asked.

On synthetic truth, before → now: the 108 pairs above, worst 185 → 158 ms (29 / 78 → 28 / 77), told the wrong way with the limits between sessions 1 of 198, unchanged but told 21 of 605; the poorest GPS (noise 14, 20 laps a session, 105 corners): half within 65 → 31 ms, 90 % 135 → 98, worst 188 → 137, refused for the length 15 → 0. `check -- truth` holds it, and that a chicane of 5 % more road is still refused. The real recording: docs/WEB-REPORT.md.

**The road itself, not the length of the lap (WEB-326).** The 2 % refused every corner between the halves of a real recording with poor GPS, and let through each layout that is not 2 % longer. It is gone. `sameRoad.ts` takes the middle lap of each session every 5 m of the line: how far it is to the side (each lap first moved as a whole by its mean offset), which way it heads, how fast it goes. A corner has no figure where, anywhere from 120 m before it to 30 m after it, the two lie over 5 m apart, head over 12° apart (the mean of three places), or one goes over 1.28 times what the other goes within 15 m of there. The way in counts because a chicane before a corner changes the speed it is entered with. What does not work: the length of the stretch, or of the stretch and its way in. It misses 55 to 84 % of such changes at limits that let 98 % of one track's corners through.

Measured by `npx tsx src/compare/roadCheck.ts --all --seed 1` and `--seed 2` (a cut of it is `check -- road`, under 10 s since WEB-328: each kind of case, a third of the edits, each under one sky); the limits were set on other drivers. "Without a figure" is for any reason; the errors are of those that have one (half / 90 % / worst, ms), by seed.

| one track, drivers alike | middle laps apart, at most | without a figure, before → now | off, before | off, now | unchanged but told, before → now |
|---|---|---|---|---|---|
| good GPS | 3.1 % | 19 → 6 of 540 | 23 / 75 / 160, 23 / 70 / 110 | 23 / 78 / 160, 23 / 70 / 110 | 12 of 521 → 14 of 534 |
| middling | 3.2 % | 26 → 15 of 550 | 29 / 75 / 214, 29 / 71 / 192 | 30 / 76 / 214, 30 / 71 / 192 | 15 of 524 → 16 of 535 |
| GPS5 | 3.2 % | 19 → 11 of 551 | 29 / 79 / 184, 27 / 76 / 151 | 30 / 81 / 184, 27 / 76 / 151 | 16 of 532 → 16 of 540 |
| poorest, both days | 3.4 % | 118 → 120 of 552 | 40 / 104 / 369, 37 / 94 / 273 | 38 / 104 / 273, 38 / 98 / 273 | 1 of 434 → 0 of 432 |
| poorest, fast drift | 2.8 % | 69 → 102 of 550 | 47 / 149 / 323, 49 / 140 / 350 | 46 / 137 / 323, 52 / 137 / 335 | 6 of 481 → 4 of 448 |
| one day poor, one poorest | 6.9 % | 498 → 157 of 541 | 57 / 145 / 145, 54 / 130 / 145 | 49 / 124 / 343, 44 / 128 / 343 | 0 of 43 → 2 of 384 |
| the same, 7 laps a day | 6.7 % | 386 → 187 of 560 | 63 / 200 / 371, 54 / 158 / 413 | 61 / 168 / 376, 58 / 159 / 413 | 6 of 174 → 8 of 373 |

| another layout | changes the road made (0.08 s or more) | told as gained or lost, before | now |
|---|---|---|---|
| a chicane, 4 to 14 m to one side | 3,671 | 1,187 | 0 |
| esses, 4 or 7 m to each side | 2,049 | 726 | 0 |
| a corner 8 to 25 m sooner or later | 1,350 | 283 | 8 |
| a corner 4 or 6 m sooner or later | 338 | 194 | 98 |
| half a lap shared | 746 | 0 | 0 |
| the other way round | 487 | 0 | 0 |

A start line 20 or 40 m on gives no figure, as before; 8 m on, corners are timed on, none told the wrong way.

**What is left.** A hairpin moved by 4 or 6 m lies within what two drivers' lines differ by, and is told in about three cases of ten. Fast drift on both days costs figures. So does a driver of quite another pace or line: 2 % without one by good GPS, 5 % by middling, 17 to 26 % by the poorest, 45 % with 7 laps a day; and of their unchanged corners about 5 % are told by good GPS, by the old rule as by this. On the one real recording (WEB-328, docs/WEB-REPORT.md): 20 of 96 corners between its quarters are refused as another road, all wrongly, most for a speed just past 1.28; none between its halves.

### 9.7 The inside of a corner (WEB-335)

Two questions, both measured before anything was built, by `npx tsx src/compare/inside_check.ts --all --seed 7` and `--seed 57` (a cut of it is `check -- inside`): 3 tracks, 8 sets of 4 drivers each, five receivers, the page's whole way. The figures below are of the two seeds; the real recording is at the end.

**Which third the time goes in.** A corner is cut at two places of the track's line, a third and two thirds of the way between its edges, and each lap is timed where it crosses the road there, as at the edges (`align.ts`). Interpolating between the edges does worse (2σ in slow corners 149 against 118 ms). The three are steps of the same whole milliseconds, so they add up to the corner's own figure, and so do the hundredths that are printed. One driver then loses 0.2 s in one third of every corner: driven so, by a slower kart, not added to the result.

| corner, clock | 2σ of a third, the widest, ms | limit | 0.2 s is told | of them in another third, alone or besides | equal laps with a third past the limit |
|---|---|---|---|---|---|
| quicker, 0 | 85, 86 | 110 | 97.1, 96.8 % | 0.7, 0.7 % | 1.2, 1.5 % |
| quicker, 1 | 113, 114 | 150 | 58.1, 60.4 % | 1.5, 1.4 % | 1.5, 1.6 % |
| slow, 0 | 123, 142 | dropped (180 tried) | 34.1, 31.5 % | 2.5, **5.9** % | 1.3, 2.9 % |
| slow, 1 | 154, 161 | dropped (210 tried) | 19.1, 20.1 % | **7.6, 8.4** % | 2.3, 2.7 % |
| quicker, 2 | 156, 153 | dropped (190 tried, other seeds) | 22 % | **5.1** % | 2.5 % |
| slow, 2, and clock 3 | 213 to 362 | dropped | | | |

The rule was: not where another third is told in over 5 %. So the bar stands only in a corner that both laps take at 58 km/h or more and only by the two steadier clocks (`within.ts`). Everywhere else there is no bar, not a grey one. In a slow corner a metre is more time than in a quick one, and the two inner places are where the road turns most. About a fifth of what is lost in a third is read in the one beside it, as the fixes are smoothed: a figure is a little too small, and its neighbour's a little too large.

**Who brakes longer.** Where braking ends is the place from which a lap slows by less than 0.3 g, over 0.4 s (`release.ts`). Of 0.2, 0.3, 0.4 and 0.5 s, and of the page's own band and brake events, that one told best. It is said only where both laps begin to brake at about one place, each brakes once, the clock is not the poorest, and the two ends are 10 m apart or more. It says one length against the other: neither the gap between lifting and braking (refused §9) nor how hard anybody brakes (refused §12). Planted: brakes let go at once, fading out over 10 to 28 m, let go 8 to 22 m early and rolling at 0.04 to 0.2 g, and a second dab.

| clock | asked | told | off, half / 90 of 100 / worst, m | equal drivers, told | 12 m or more, each braking once, found |
|---|---|---|---|---|---|
| 0 | 537, 499 | 31, 69 | 2.4 / 3.8 / 4.5, 1.6 / 4.4 / 6.0 | 0 of 212, 0 of 194 | 61, 79 % |
| 1 | 1,197, 1,398 | 128, 229 | 1.7 / 3.6 / 4.7, 1.5 / 4.2 / 15.5 | 0 of 448, 0 of 508 | 79, 87 % |
| 2 | 872, 814 | 82, 100 | 2.4 / 3.7 / 4.9, 1.7 / 4.5 / 6.0 | 0 of 337, 0 of 298 | 59, 65 % |
| 3 | 292, 255 | none | | | |

The bounds were 8 m in 90 of 100 and 1 % of equal drivers. Where somebody dabs a second time there is no one end, and mostly nothing is said.

**Not covered.** A kart that scrubs off more than 0.3 g in the turn with the brakes let go would be read as braking on. In the sample laps C2 of `s156` and `s1` reads "~12 m longer", as its strips show.

**On one real recording (WEB-344).** One driver, 41 clean laps, 8 corners: 6,560 pairs of passes. Its clock is poor (0, 10, 9 and 22 laps of clock 0 to 3) and 7 of its 8 corners are taken at 33 to 44 km/h, the other at 54. The yardsticks: gates fixed on the map, crossed by the raw fixes; the receiver's own speed; the accelerometer's forward axis, set to the scale of the GPS (r 0.74).

| | thirds | brakes longer, before → now |
|---|---|---|
| refused | 6,200 for the clock, 354 for a slow corner | 549 no braking found on one of them, 3,633 begin apart, 1,813 the poorest clock, 392 → 441 no one end |
| level | 6, all the bars there are | 163 → 120 under 10 m |
| told | **0** | 10 → 4 |
| told where the corner is level | 0 of 6 bars | 7 → 2 of 396 asked |
| borne out: that lap slows more between the two ends, by raw speed over fixed places; by the accelerometer | | 8 → 4; 6 → 4 |
| off, half / 90 of 100 / worst | 2σ against the gates 19 to 44 ms, in slow corners 41 to 65 (clock 1) | 0.9 / 2.1 / 3.3 m by raw speed (47 pairs), 2.2 / 3.6 / 5.1 by the accelerometer (13) |

- **A fault, repaired** (`release.ts`): a lap that braked at under 0.3 g, let go and slowed again at the apex was given that second end: "20 m longer" three times in C5, where neither lap slowed by 0.2 g in between. A slowing that sets in over 10 m past where the braking began has no end now. On synthetic truth it sets in within 4 m in 95 of 100, and the 90 of 100, the worst and the equal drivers above stay as they were. Of the six no longer told, raw speed bore out four, the accelerometer two.
- **No limit was moved.** On a track of slow corners the bar never comes. With the 210 ms that was tried there, 141 of the 354 would be lit, every third borne out by the gates; but the gates share the app's GPS, and by the truth above one case in twelve tells a wrong third.
- With four other laps as the line 2 to 7 are told, 0 thirds.
- **What it cannot show**: the true place or time, as only the accelerometer is not GPS, and it finds a clear end in few passes; the 110 ms and clock 0; quick corners, but for 6 pairs of 4 laps; how often two equal laps are told, as nobody knows which are; other drivers, tracks and cameras. The pairs share their laps: the 4 told are of 6.

**Seen on the way.** `partTruth.ts` takes a lap's start by the picture's clock, 0.46 s after the kart was there, so its true places lie some metres on. With that taken off, the 2σ behind the limits of a corner, a way and a third of the lap change by 7 ms at most, all the ways together by 11. No limit was moved, and that file is as it was.

### 9.8 What a driver usually loses, and a corner with its way out (WEB-333)

**The question.** The list ranks one lap. On the demo, lap 7 against lap 4, C5 was first and C1 level, while six of the eight laps lose 0.3 s in C1. So the list has a switch, This lap / Usual, where four clean laps of the driver or more are here.

**The rule** (`mostly.ts`): of each part, the middle of the driver's clean laps less the reference's one pass, this lap counted too. It is told where three laps of four are off that way by more than GPS can tell of one lap, and the middle is over a limit of its own, ms:

| clock | corner | slow corner | way | corner and way out | the same, slow |
|---|---|---|---|---|---|
| 0 | 170 | 190 | 200 | 190 | 200 |
| 1 | 190 | 310 | 270 | 250 | 330 |
| 2 | 300 | 550 | 490 | 440 | 620 |

By the poorest clock (3) there is no switch. The limits are wide because the error of the reference's one pass is in every difference and no number of laps takes it out: 2σ of the middle less that pass is still 0.7 to 0.9 of the limit for one lap.

**Measured** (`mostlyTruth.ts`; 3 tracks, 12 seeds, five receivers; other seeds than the limits were set on; 8 laps of the driver, in brackets 4). A habit of 0.2, 0.25 or 0.3 s is put into one corner of every lap; the slip is 0.6 s in another corner of the lap that is looked at. Shares where the habit is the first row:

| clock | pairs | equal drivers: a usual loss told by the error alone | habit and slip, Usual, 0.2 / 0.25 / 0.3 s | the same, This lap | something else first |
|---|---|---|---|---|---|
| 0 | 808 (806) | 1.1 % (1.0) | 68 / 88 / 95 % (68 / 89 / 96) | under 1 % | 0.7 to 2.1 % |
| 1 | 880 (847) | 0.3 % (1.2) | 33 / 57 / 74 % (41 / 63 / 76) | 1 to 3 % | 0.9 % |
| 2 | 876 (884) | 0.2 % (0.3) | 6 / 15 / 29 % (7 / 18 / 33) | 3 to 6 % | 0.2 % |
| 3 | 616 (697) | none is ever told | none | 6 to 11 % | none |

All clocks together 0.4 % (0.6) of equal drivers. A gain is told as well: a loss or a gain in 2.2 / 0.8 / 0.5 %. Where equal drivers' laps differ from lap to lap by some 0.05 s, a loss in 2.7 / 1.3 / 0.2 %; the reference's pass then truly was a little better than usual.

**What was asked and is not reached:** a habit of 0.2 to 0.3 s first in 95 %. By the best clock that holds for 0.3 s alone. With the limits of one lap it would be 94 to 96 % over the three sizes by the best clock, and there one pair of equal drivers in four would be told a loss or a gain. What is missed stands under "more, level", with its figure in grey.

**Which list is first.** Usual where it names a loss, else This lap. Without a slip This lap names the habit more often than Usual (81 / 92 / 98 % to 68 / 88 / 95 by clock 0, 62 / 77 / 89 to 33 / 57 / 74 by clock 1); with one, almost never. Opened by this rule: 68 / 88 / 95 % with a slip and 85 / 94 / 98 % without by clock 0; 34 / 58 / 74 and 64 / 81 / 91 by clock 1; at no clock less often than either list alone. A list somebody chose, or was sent (`by=`), stays.

**A corner and the way out of it** (`spread.ts` `outsOf`) are one row where each is told by itself and both go the same way; the headline counts them so too. 2σ of the sum, ms, in brackets the limit (no less than the corner's own):

| clock | a corner | a slow one | equal laps with such a row | told, the wrong way | truly under half as large | 0.2 s in the corner and 0.1 s on the way out, found |
|---|---|---|---|---|---|---|
| 0 | 90 (110) | 128 (150) | 14 of 10,759 | 0 of 6,707 | 1 % | 80 % |
| 1 | 131 (150) | 172 (200) | 10 of 11,675 | 0 of 2,621 | 2 % | 18 % |
| 2 | 191 (210) | 256 (300) | 11 of 11,713 | 2 of 696 | 12 % | 2 % |
| 3 | 361 (400) | 495 (500) | 16 of 9,126 | 3 of 87 | 75 % | 0.3 % |

**Lost, and won back (SRV-104).** A corner told by itself and its way out told the other way are one row as well, by what is left of the two. Under the limit of that sum it is a trade: neither loss nor gain, with no place in the ranking and nothing to try, under a heading of its own. And parts told together have those told by themselves inside their row: no time stands in two rows.

What is not found stands as before, the corner by itself. Neither by itself but together over §9.3's limits is still told there, a corner with its way out by the same name. Nothing is said of why.

**One answer on arrival.** The film that plays by itself, its line, the row under a phone's film, the headline and the first of the list are of one part, `first` in `walk.ts`, by the list that is open. The films wait up to 2.5 s for what is usual; begun without it, the list stays This lap. The row leaves out the time while the film's line says it; of a straight it has the speeds at its start, at the most and at its end.

**On one real recording (WEB-351).** The one of §9.7: one driver, 41 clean laps, 8 corners. Each lap in turn is the reference and all others are the driver's; or one half, or one quarter, is the reference's driver and another the other's. The yardstick is gates fixed on the map and crossed by the raw fixes, 27 / 122 ms (half / 90 of 100) from the app's parts. "Now" is what shipped then; "delay out" is the clock as §9.9 has it, which ships since WEB-354.

| | asked | no Usual list, now → delay out | a loss named, now → delay out | delay out: rows, the same way by the gates, and half as large | first place kept with half the laps left out |
|---|---|---|---|---|---|
| each lap against all others | 41 | **41** → 1 | 0 → 11 | 15, 15, 12 | 85 % |
| first half against second | 41 | 37 → 1 | 1 → 15 | 23, 23, 21 | 77 % |
| odd laps against even | 41 | 41 → 1 | 0 → 12 | 15, 15, 12 | 83 % |
| quarters | 123 | 100 → 3 | 4 → 45 | 77, 76, 69 | 73 % |

- **On this recording the list is almost never there**, always for the clock: the reference's (22 of 41) or that of the driver's middle lap (19). Nothing in the rule itself fails.
- Of the few rows told now (6 in all) every one is borne out. The delay taken out, a row is 0.44 to 0.52 s at the median and 0.06 to 0.07 s from the gates', in one of ten 0.27 to 0.33 s.
- **A corner with its way out** is one row in none of the 6 now, in 13 of 130 with the delay out (12 between quarters).
- Three other laps as the line: no list in as many cases; 14 or 15 named for 11 in the first row, and 92 of 100 rows or more the same way.
- **What it cannot show**: the gates share the app's GPS. Two "drivers" here are one, so a loss named is that the reference's one pass went well, and how often equal drivers are told one stays unknown.

### 9.9 What the clock of a lap really reads (WEB-351)

**The question.** On the recording of §9.7 the clock is 0, 10, 9 and 22 laps of 0 to 3, and that refuses most of what Compare could say. Is a lap's timing there truly that poor?

**No: the clock mostly reads that the speed comes late.** `steady.ts` holds the lap's time against the metres divided by the speed, and so takes the speed and the place of a fix to be of one instant. In this recording the speed is 0.25 / 0.45 / 0.55 s (10 / 50 / 90 of 100 laps) behind the place, more so later in the session. A constant delay changes no time of a lap or a corner, but it reads as noise wherever the speed changes.

| | clock 0, 1, 2, 3 | noise, 10 / 50 / 90 of 100 laps, ms |
|---|---|---|
| as it is | 0, 10, 9, 22 | 16 / 32 / 59 |
| each lap's own delay taken out | 12, 19, 9, 1 | 10 / 15 / 25 |

**What it is not.** The stamps: 19,955 of 19,956 steps in clean laps are 100 ms, give or take 1. The rounding and resampling: the fixes themselves, before any resampling, give 37 ms at the median, and 201 samples the same rows as 801. The smoothing of the places: with the speed smoothed alike 33 ms. One bad stretch: with each lap's worst 4 s left out still 0, 11, 17, 13. Corners cut short by the smoothing: the delay is as large where the road is straight (0.32 s in the first half of the session, 0.41 in the second) as where it turns (0.35, 0.42).

**Is it the delay that is graded?** Synthetic laps (3 tracks, noise 1.9 to 14, 324 laps a delay), the speed alone put late:

| | clock 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| 2σ of two lap times, ms: no delay, as it is | 80 | 188 | 290 | 506 |
| 0.2 to 0.6 s late, as it is | 56 | 120 | 166 | 396 |
| 0.2 to 0.6 s late, own delay taken out | 80 | 188 | 294 | 508 |

With the best receiver and 0.6 s, 54 of 81 laps are clock 3, and their times are as good as before (64 ms). Without a delay hardly a lap changes its row (GPS5: 4 of 108, net).

**By a sensor that is not GPS.** The gyro's turning against that of the places, 5 s either side of each corner edge: how far this differs from a lap to the next is 67, 84 and 89 ms (sigma) for laps of clock 1, 2 and 3. By the limits, clock 3 would be 177. The places fall behind the gyro as well, 0.45, 0.55 and 0.60 s, but slowly. The gyro's own error is in these figures, so they are an upper bound: 2σ of two laps is some 0.19 to 0.28 s at the most. That refutes 0.50 s, and **does not prove 0.07 s**.

**Can a lap be timed more steadily?** Not found. The receiver's stamps are used already, and the speed's delay wanders more than the place's (0.29 to 0.45 s behind it), so timing by it would add error. No lap time was touched.

**What ships (WEB-354).** `steady.ts` looks for the delay, 0.2 s early to 0.9 s late, that leaves the least noise; where it is over 0.1 s a lap is clock 1 at best, as the gyro does not bear out more. This recording then has 0, 31, 9 and 1. Of 6,560 corners in pairs of laps 50 % are told, before 24, and 3,253 of 3,285 go the same way by the gates (1,549 of 1,554). No limit moved. The tables above, and "now" in §9.8, are of the time before it.

**Are equal drivers told more?** No. Synthetic truth (3 tracks, five receivers, 15 sets), the speed 0 to 0.6 s late, constant, or coming and going by 0.1 s (sigma, over a minute):

| said of what did not differ | no delay | 0.1 s | 0.2 to 0.6 s, constant | 0.2, 0.45, 0.6 s, wandering |
|---|---|---|---|---|
| a corner of two laps, of 68,100 | 3.6 % | 3.4 | 3.0 | 3.0 |
| a usual loss, of 1,344 | 0.3 % | 0.3 | 0.2 to 0.3 | 0.2 |
| a corner between two sessions, of 1,007 | 3.7 % | 3.7 | 2.8 | 2.7 to 2.9 |
| a third, clock 0 / 1 | 0.5 / 0.8 % | 0.6 / 0.7 | none / 0.5 | none / 0.5 |
| brakes longer, of some 710 | 0 | 0 | 0 | 0 |

By single clock none is told more either (5.2 % for 5.1 at most), so no grade is held back.

**The speeds were shown in the wrong place.** Filed late, a speed stands where the kart no longer had it. Compare now reads each lap's speed, the g along the track made of it, and the brake points, that delay earlier. Off by, half / 90 of 100, a good receiver:

| 0.45 s late | entry, km/h | slowest | exit | brake point, m |
|---|---|---|---|---|
| one lap, before | 2.8 / 12.7 | 0.6 / 2.5 | 3.4 / 4.9 | 9.5 / 11.8 |
| one lap, now | 0.3 / 0.7 | 0.4 / 0.9 | 0.3 / 0.7 | 1.2 / 2.4 |
| two laps, the delay wandering, before | 0.9 / 3.4 | 0.4 / 1.0 | 0.8 / 2.1 | 2.3 / 6.0 |
| the same, now | 0.6 / 2.1 | 0.3 / 0.8 | 0.5 / 1.3 | 1.3 / 3.9 |

Two laps with one constant delay were hardly off against each other, and are as before; by a poor receiver (noise 8) two brake points are somewhat further off in one case of ten. On the real recording an exit moves by 3.2 km/h at the median, a brake point by 6.4 m, a slowest speed by 0.1. No time of a lap or a part moves. The analysis page shows the speed as the desktop app does, so there the same corner has another exit speed. The last 0.2 to 0.6 s before the line keep the speed at the line.

**Seen on the way.** The camera's 3D speed, which the app uses, is 0.10 s behind its 2D speed on every lap; the 2D speed alone gives 1, 14, 12, 14. The delays of two laps differ by 0.10 s at the median and 0.25 in one of ten, which at 15 m/s would move a brake point by 1.5 and 4 m; in the brake points themselves it shows only faintly (r -0.16).

**Not known.** Any other recording, camera or driver; official times; whether the receiver filters its speed or its places; how often equal drivers are told a difference on real laps.

**And they were not the kart's (SRV-63).** On the real recording the receiver's own speed also falls short in slow corners: to 11 km/h where the kart did some 40, at a sideways
force no such radius allows. "14 km/h slower at the slowest point" was told of two passes that were alike. A lap whose speed comes late is now given the speed of its places: the metres
from 0.4 s before a sample to 0.4 s after it. Beside the camera's accelerometer and the clock of the matched films, 40 laps, 8 corners:

| 1 sigma | the receiver's speed, moved | by places |
|---|---|---|
| agrees with the accelerometer (correlation, the middle lap) | 0.73 | 0.83 |
| slowest speed of one lap, beside the sideways force, km/h | 4.7 | 2.7 |
| difference of two laps by the films: slowest / entry / exit, km/h | 3.5 to 5.9 / 3.3 to 4.1 / 2.7 to 3.5 | 2.7 to 3.2 / 2.5 to 2.8 / 2.8 to 3.0 |
| brake point of one lap, beside the accelerometer's, m | 4.5 | 3.5 |

Made laps show its price: the slowest speed reads some 2 km/h low on every lap alike, as smoothed places cut a corner. So two speeds are level under 1.8 km/h on a steady clock and
under 5.4, 6.1 and 6.8 on clocks 1 to 3; two brake points under 0.15 s at the speed there, 3 m at the least, and on the other clocks under 0.5 s, 6 or 9 m at the least
(`types.ts` speedLevel, brakeLevel). A lap that has slowed already does not "brake later": beside a lap that lifted 60 m before a corner, the best one read
"brakes ~14 m earlier", and what differed was 7 km/h on the way in. Such a pair is told by the speed it came in with. Where much of the gap shows before the line or after it, which GPS places no
better than 0.5 to 1.2 s there, that is said too, and no longer "spread over the lap". Of 312 passes beside the best lap 236 were told as faster or slower at the slowest point, and now 29.

## 10. What stands where (WEB-334)

- **Under a phone's film, one line** (`Why.tsx`): the chosen corner, or on the whole lap the one the laps are at: time, slowest, exit, brake point, each less the reference's and by the same functions as the corner table. A press opens that table. A tab, once chosen, goes right under the pinned pictures.
- **One of each.** Race is the player's (on the whole lap it runs the race with its ranking, in a corner it locks the moment); the map's own is there only where one of the two has no film, and the drive tools' where neither has. "Whole lap" is the player's too. The open corner is not a card as well on a wide page; focus goes to its panel. A duel is in the menu of the lap in focus, and in Send.
- **While a talk is recorded** the pencil is on the recorder. The lap runs until the pen touches a picture; the lines go as it runs on, the pencil stays. `npm run smoke -- talk-draw` holds a stroke's time in the talk to 150 ms of when the pen was lifted.
- **The session card** says what the driver changed ("You: no change"), then the way to the other driver. Both are one lap beside one lap, so both go by the limits of two laps (§9.2, WEB-334.1), and the usual pass under them by those between sessions (§9.6). The card calls no change what Compare calls level for the same two laps, nor the other way round: `npm run check -- compare` holds it over the sample laps. On a track with no line of its own the two are asked by themselves, the earlier one first, as the edges are then the first lap's: by the other driver's, 559 of 10,860 corners were told otherwise than in Compare.

A single lap since, measured (`npm run check -- truth`; pairs of laps of two synthetic recordings, 31,602 corners, five receivers; a true change of 0, and of 0.1, 0.2 and 0.3 s either way, put on each corner's own error):

| limits | unchanged, told as changed | 0.1 s missed | 0.2 s missed | 0.3 s missed |
|---|---|---|---|---|
| between sessions (before) | 4,341 (13.7 %) | 35,913 of 63,204 (57 %) | 13,973 (22 %) | 6,175 (10 %) |
| of two laps (now) | 1,177 (3.7 %) | 50,277 (80 %) | 27,285 (43 %) | 14,255 (23 %) |
| before, steady clock only | 770 of 10,676 (7.2 %) | 8,988 of 21,352 (42 %) | 1,054 (4.9 %) | 37 (0.2 %) |
| now, steady clock only | 360 (3.4 %) | 12,909 (60 %) | 2,033 (9.5 %) | 114 (0.5 %) |

So by a poor GPS a single lap rarely shows a change under 0.3 s; the usual pass is what tells it. Synthetic laps only.
