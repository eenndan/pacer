# Pacer on the web — the status report

As of 2026-12-25, `web/main` at 2f7f9549. What the browser app (`web/`, owner ruling WEB-1 in
[DECISIONS.md](DECISIONS.md)) does, what of it is proven, and what is not. Each figure names its pull
request, file or run. Figures from the owner's recording are counts, differences and timings only.

**Which parts are of today.** This first section, "The checks today" and "Long use and smoothness" (2026-12-25) describe the app after the redesign of
2026-12-24 ([WEB-NEXT.md](WEB-NEXT.md), WEB-203 to 346). Everything from "Budgets" on was measured
before it, on the builds it names, and has not been measured again.

## The server (2026-12-25, SRV-1 to SRV-28)

**It runs on this Mac and nowhere else.** `cd server && npm install && npm run dev`, then http://localhost:8787: accounts, shared laps with
their clips, feeds, tracks and records, comments, messages, clubs, challenges, duels, stories, comparisons and Activity as it happens, in a
database, for more than one person. How it is built: [BACKEND-PLAN.md](BACKEND-PLAN.md). The page people have today (`npm run build`) is not
touched by it and still keeps everything in the browser. All 180 questions of the page are answered (#1390 to #1422).

*Walked on 2026-12-25 on a fresh database* (`web/scripts/online/two.mjs`, #1422): two people in two browsers, with real clicks: a lap with its
video posted, found, followed, liked and answered, told as it happens, compared, messages both ways, then made private and gone.
Its recordings are synthetic.

*Somebody new* (#1429, #1438, #1441, `first.mjs`): an empty server says on each page what to do next, a friend is invited by a link, a line that
breaks is told and nothing typed is lost. *One browser, two people* (#1434, #1443, `keep.mjs`): each account has its own recordings and settings
there; both apps save to a file and restore it, with the film marks. *Shut by itself* (#1430, #1435, #1439): outside this machine the server
answers nothing until mail, the secret, the texts and the least age are set and the sample drivers are gone ([DEPLOY.md](DEPLOY.md)).

*Many people* (#1428, #1431): on 5,000 invented people and 50,000 laps Home asks 52 questions, not 427; a profile, Me and Compare, refused
before, ask 24 to 39; 300 at once lose nothing. *Security review* (#1414, #1421, #1424, #1440, #1442): its findings are fixed; the last hostile
run asked 38,272 questions and none broke the server.

*Not proven, or not there:* no mail is sent (the code is on the screen); nothing ran on a real host; laps of real recordings were not sent.
The texts and the least age are not written. After signing out, recordings stay in that browser's storage.

## In one screen

**What it does.** Home is a feed of laps with pictures, stories and comparisons, and your own last session. You add a GoPro recording and it opens on
what costs you time (#1328), then its laps, the video with map and charts, and exports with an overlay. Laps of other loggers open from
VBO and CSV files, without video (#1326). **Compare**
puts up to four laps side by side, yours or other drivers': videos locked by place on the track, one cursor over video, map and charts,
and a list of where the time goes that loops each corner. A comparison can be posted, sent, reviewed, turned into a duel or saved as a
short clip with pauses at corners (#1253, #1304), or talked over: the voice and what was done while talking, replayed (#1277, #1292).
Two to four films play together (#1304); each can stand where its own driver starts braking (#1315); laps without film are driven on a
large map (#1323); a film without telemetry is lined up by hand and gives times only (#1320). A corner shows whether the other driver
always does that (#1317) and says so where the lap compared was a one-off there (#1341), and up to three corners go on a card for the
next session (#1325), with the driver's usual and best time (#1345). Since batch 36 it opens on the biggest loss, playing (#1370), ranks by what is usually lost where
four laps or more tell it (#1372), shows in which third of a corner the time goes and who brakes longer (#1374), and has its reasons under a
phone's film (#1366). Home begins with laps and a daily puzzle (#1364); a posted lap is shown as a win, with one true fact (#1367). Clubs have telemetry
days (#1283). Friends exchange laps as files (`#/friends`): an answer carries the talk so far (#1331), and the app says a file was made, never that
it was sent (#1322); what a file holds is read back from what was packed (#1343). Of the 27 desktop functions once missing and 26 hidden, all are
there, an overlay alone only as pictures (#1281). The other drivers are invented
sample content. **There is no backend and no account, nothing is uploaded, and nothing is deployed.**

**Run it** (Node 22, Chrome):

```bash
cd web && npm ci && npm run build && npm run preview     # then open the address it prints
```

"Try the demo", under Create, needs no recording. `npm run dev` is the same with live reload.

**Proven on this build**

- The calculations: `npm run check`, 23 parts, passes. On one real recording, SD_12_12, 58 of 58 laps agree with the desktop
  app, the largest difference in a lap time 4.5e-13 s (WEB-233).
- Compare refused 328 of that recording's 1,176 valid pairs of laps; it takes them since #1254.
- The redesigned app walked with SD_12_12 from opening to deleting (#1289): first laps in about 1.9 s, two clips of a pair saved, whole,
  0.02 and 0.06 s from the promised length.
- What Compare calls level follows measured error, on synthetic truth: DECISIONS WEB-269.1. A corner measured on another lap's line
  moved by 0.44 s at p90 on that recording; it moves by 0.11 s since #1298.
- A cancelled export lets go of its file in 10 ms, also with a stuck worker (7.0 s before #1293).
- With a season of synthetic data, at 4x CPU slowdown: Me opens in 398 ms (1,019 before), the lap picker in 370 (505) (#1290).
- 73 walks through the pages in Chrome (`npm run smoke`), with no request beyond the page's own address.
- Neighbouring parts told together: under 1 % of 53,509 synthetic pairs of equal laps get one (WEB-290.1). Its size is less sure: truly under
  half of what is told in 4 to 6 % of cases with a good clock, 16 to 25 % with a poor one.
- A pass told to be unusual for its driver (WEB-306.1, #1355): asked of all clean laps, so both ways: 5 "usually quicker" and 3 "usually
  slower" on 75 synthetic recordings of 40 laps (118 and 0 before). A planted 0.6 s one-off is found every time with a steady clock, in about
  one of five with the poorest: no line does not mean there is nothing.
- Two sessions side by side (the card, focus corners, #1354, #1356), on synthetic pairs: half of the corner changes are within 0.028 s of the
  truth, 90 % within 0.077 s; 21 of 615 unchanged corners are told as changed (21 of 605 before WEB-326), and 46 % of
  true changes of 0.1 s are not told. Another layout is known by the road itself now (WEB-326.1): of 5,720 changes that a synthetic chicane made
  none is told as gained or lost (1,913 by the laps' lengths); a corner moved by only 4 or 6 m still is, 98 times of 338.
- Both, measured again on the one real recording after those changes (WEB-325): 2 of 328 passes get the line, both borne out; between two
  sessions made of its laps the focus corners were mostly refused, or told on a few of the laps, and are repaired. By the road's
  rule the two halves have all 16 figures (none before), the quarters 76 of 96 (64 before); every change told is borne out, none is false (WEB-328).
- Told on synthetic truth only: the usual loss (WEB-333.1: equal drivers told one 0.4 %; a 0.3 s habit is ranked first in 95 % on the best clock,
  29 % on the third), the third of a corner (WEB-335.1) and the end of braking (WEB-335.2, within 4.5 m in 90 %).
- The card's single lap goes by Compare's limits (WEB-334.1): 3.7 % of unchanged corners are told as changed, 80 % of true 0.1 s changes are not told.
- A new version of the app takes over also when a tab asks for something in that moment, where Chrome 159 forgot it (#1377).
  Below, ["Again on the real recording"](#again-on-the-real-recording-web-325).
- Sizes: first load 228.2 of 230 KB, the largest later step 95.8 of 96 (#1380): little room in either. All code together may be 1640 KB (#1342).
- Long use: 15 mixed rounds with a recording open end at 2,535 page nodes, as they were at round 4 (#1271).

**Not proven**

- **Real Safari, real Firefox, a real phone.** Those engines were Playwright's builds, the phones profiles in them.
- **Two different real recordings against each other**: this Mac has one. Nor a real recording of an older GoPro (GPS5).
- **The true error of a corner's figure on real laps**: that recording has no official times. What a whole lap calls level now follows its
  clock's noise, 0.07 to 0.50 s, on synthetic truth only (WEB-275.1).
- **"Same place" in Compare is about 2 m off at the median**, 7 frames, 4.7 m at p90, by the pictures of that recording; it is the GPS (WEB-321).
- **A real file of another logger**: only synthetic ones, and the CSV layouts of RaceChrono and AiM were not confirmed by any public page.
  With very noisy GPS (14) or one fix a second, corner figures go beyond even the widest limits.
- **A real helmet camera's or phone's film**, and a second real recording at one track for the session card.
- **A real voice**: Talk over was fed a tone, never a microphone. And the system's share sheet.
- **A lap over two of the camera's files** plays in Compare in Chrome, and in a clip (#1273), on synthetic video only.
- **The budgets** below, on this build. Contrast and the visible focus are checked again (#1275), and the app follows the browser's text
  size (#1310, #1316). No real screen reader was tried.
- **A production host.** The deploy (WEB-26) is deferred by the owner, so the brief's done criteria are **not met**.

**Where the code is.** `main` has batches 1 to 33 (#1218, #1280, #1313); what came after is on `web/main`.

## The checks today

| command | what | how long |
|---|---|---|
| `npm run check` | the calculations, the changelog's rules, 20 parts | 10 to 40 s |
| `npm run smoke` | 60 walks through the pages, by role and visible name | 2 to 4 min |
| `npm run size` | what the first load, a later step and a worker weigh, gzipped, against `budgets.json` | seconds |
| `npm run edge` | 28 cases of odd files, storage, updates and exports, of 242 before (#1246 says why each went) | minutes |

GitHub runs them on every push to `web/main`, but for three exports that need a Mac: `npm run edge -- --only
export-no-room,sw-old-deploy-export,compare-export`, with `PACER_PYTHON` and `PACER_FFMPEG` set to the desktop app's env.

## Long use and smoothness

Measured 2026-12-25 for WEB-312: production builds in headless Chrome 159 on the M3 Pro, one browser at a time, synthetic data only, the
Mac at load 2 to 12 beside other work (to 19 for the first figures of scrubbing, which were taken again at 3). "4×" is Chrome's CPU slowdown of the page; it does not slow
workers. Before this the report had such figures for one or two films only ("play with the bars on screen", "two shared videos side by
side", below).

**Memory**, on `#/about` after each round, after a forced collection. 15 rounds of each, then 60 (30 of the talk). All but the last row on the build before the fix.

| a round | JS heap, MB: round 1, 20, 60 | page nodes: 20, 60 | listeners: 20, 60 |
|---|---|---|---|
| Compare, two films | 9.3, 11.2, 11.9 | 2,163, 2,163 | 317, 317 |
| Compare, three films | 9.9, 12.1, 12.6 | 2,661, 2,661 | 318, 318 |
| Compare, four films | 10.2, 12.4, 12.9 | 3,193, 3,193 | 321, 321 |
| three films started together at three parts of the lap | 10.9, 13.2, 14.0 | 3,009, 3,010 | 330, 330 |
| each at their own brake point | 11.0, 13.5, 14.1 | 3,438, 3,438 | 357, 355 |
| laps without film on the large map, and raced | 9.7, 12.0, 12.5 | 2,134, 2,132 | 324, 324 |
| a plain film: marked by hand once, then opened and played again | 13.7, 15.8, 16.3 | 3,160, 3,160 | 705, 705 |
| a talk recorded (a tone) and played; rounds 1, 20, 30 | 10.3, 12.2, 12.5 | 2,195, 2,195 | 339, 339 |
| the send sheet | 13.8, 16.4, 17.0 | 2,823, 2,848 | 713, 713 |
| a friend's file, two in turn | 11.3, 14.3, 15.1 | 2,127, 2,127 | 364, 364 |
| the session card, seen as a sample driver, before the fix | **19.9, 38.1, 75.9** | 825, 855 | 271, 317 |
| the same, after it | 17.5, 17.7, 18.0 | 826, 854 | 244, 242 |

- **One leak, fixed.** Each time a sample driver drove a lap for a duel, a second local store was made with the whole sample in it, and its
  listeners on the window were never let go: 0.95 MB of heap and 1.5 MB of buffers a round, straight through 60 rounds (buffers 12.8 to
  101.7 MB; after the fix 8.9 to 4.9). It is not the card's: Explore grew alike. It came at every page only when the app is read as a sample driver
  (`?social-as=`), whose own duel was driven anew at each look. For everybody else, by the code, it was one copy for each lap a rival
  drives, two to a duel at most; that case was not measured.
- **Caches with a limit.** Track pictures: 48 at most (the send sheet and the card add one a round and stop there). The sample's films, one
  to a lap; the last 16 comparisons. Blob addresses, workers (at most 4, two of them for the sample's films) and `<video>`s
  stay level; none of the videos left behind had a film loaded, but for the open recording's own two.
- **What still climbs**, 0.01 to 0.02 MB a round from round 20 on, is not the app's data: two heap snapshots 12 rounds apart (the plain film, the send sheet,
  a friend's file) hold compiled code, media queries, the browser's own performance entries and history. No page content among it but the pictures above.
- WebGL: no context is left on the page; the sample's films are drawn in workers, whose inside was not counted.

**Smoothness.** Sample films, 1280 × 720 at 30 a second, whole before they are watched. No task over 50 ms while they play, are dragged or change corner.

| | 1440 × 900 | at 4× | 390 × 844 | at 4× |
|---|---|---|---|---|
| two films, 8 s: frames drawn a second; dropped | 30.0 and 30.5; 0 and 2 | 30.0 and 30.3; 0 and 5 | 30.0 and 30.5; 0 and 2 | 30.0 and 30.3; 0 and 5 |
| four films, 8 s: the same | 30.0 to 41.2; 0 | 30.0 to 41.0; 0 | 30.0 to 41.2; 0 | 30.0 to 41.2; 0 |
| dragging the bar, two / four films: page frames a second | 59.7 / 59.9 | 60.0 / 59.8 | 59.8 / 59.9 | 60.0 / 59.8 |
| 16 corners in turn, two / four films: page frames a second | 48.9 / 54.8 | 43.9 / 49.2 | 58.6 / 57.2 | 55.4 / 55.2 |
| the longest from a press on a corner to the next picture, ms | 88 / 64 | 80 / 80 | 32 / 48 | 72 / 48 |
| Compare pressed on Home, first time: figures; first picture; both films, ms | 77; 142; 224 | 222; 418; 562 | 74; 109; 192 | 205; 312; 422 |
| the same again | 47; 47; 83 | 66; 66; 207 | 48; 48; 81 | 59; 59; 143 |

The fourth film draws 41 a second because its lap is slower and runs at 1.37× to stay level. A jump to a corner drops less than one frame of a film on average.
While two films play, the page's own frames came at 41 to 42 a second, at 1× as at 4×. That is this headless Chrome's pacing, not the page's work: an
empty page with one film gave 30, and the studio with four 60. The opening times are medians of 5; at 4×, 13 tasks
over 50 ms in 20 openings, 71 ms at most; none at 1×.

**The debrief of a long recording**: 24 laps in three chapters, 2.4 GB, 1080p H.264, each a fresh browser, medians of 5 (slowest).

| from the last read to, ms | 1440 × 900 | at 4× | 390 × 844 | at 4× |
|---|---|---|---|---|
| the laps are there | 137 (138) | 139 (147) | 136 (138) | 138 (139) |
| the best lap drawn: its first picture | 216 (223) | 459 (510) | 207 (209) | 383 (389) |
| the film's first frame | 298 (461) | 783 (803) | 290 (293) | 655 (678) |

The files are read 125 ms after the drop (186 at 4×). One or two tasks over 50 ms at 4×, 87 ms at most; none at 1×.

Not measured: a visible window or a real phone, Safari and Firefox, a real recording, films of 4K or 60 frames a second in the studio, memory in one tab over hours.

## Budgets

The budgets are WEB-PLAN §1 and `web/budgets.json`. All rows are Chrome 159 on an Apple M3 Pro,
over loopback from `vite preview`, median (max) unless stated. "Synthetic" means the generated
2-chapter, 3-chapter and 4.2 GB single-chapter recordings (`npm run budgets`, median of 5, or of 3
in a package's interleaved base / branch runs). "Real" means the owner's one recording: 24 GB in
three chapters, 4K HEVC 59.94 fps, read from the internal disk. "Batch 17 head" means the figures
#1046 gives for its merged head (7d0e306a), "batch 20 head" those of #1054 (ad8389ce),
and "batch 23 head" those of #1072 (9f39fe80).
Rows with "none" as the budget have no line in WEB-PLAN §1 or
`budgets.json`; most were measured against their base build.

| step | budget | synthetic | real recording | source | verdict |
|---|---|---|---|---|---|
| open → interactive, cold | < 1000 ms | 18 ms (33 at 4×) | 18 ms (same page, no file yet) | WEB-PLAN §9 (#971); #1025 | pass |
| open → interactive, warm | < 300 ms | 7 ms (17 at 4×) | 7 ms | WEB-PLAN §9; #1025 | pass |
| drop → acknowledgement | < 100 ms | 8 ms (16 at 4×) | 7 ms (8 max of 7), WEB-101; 5 (13) in WEB-81 | WEB-PLAN §9; #1040 | pass |
| drop → first lap, cold 1× | < 1 s | 135 ms 2-chapter, 131 ms 3-chapter (batch 23 head; 143 and 133 at batch 20's, 136 and 142 at batch 17's); 201–202 ms 2-chapter at 4× (#1045) | 626 ms (657 max of 7), load 2.6–2.8 (WEB-101); 622 (639), load 2.1 (WEB-84); 855 (1,129) at load 3.2–3.9 in WEB-81, and interleaved with pass 8's build 769 (1,098) against 779 (1,018) ms, load 4.9–8.8 | #1072, #1054, #1046, #1045; #1043; #1040 | pass; WEB-81's max went over under load, as pass 8's build did |
| drop → first lap, warm | < 1 s | 130–136 ms 2-chapter (#1045); 153 / 149 ms (#1029) | 699–773 ms (6 reloads + drops); 964–1,035 ms traced at load ~6 | #1045, #1029; #1040 | pass untraced |
| drop → first lap, 4 GB chapter | < 3 s | 330 ms (batch 23 head; 329 at batch 20's); 394–399 ms at 4× (#1034, #1036) | the real chapters are larger than 4 GB: see the cold row | #1072, #1054; #1034, #1036 | pass |
| drop → first lap, Playwright WebKit | < 1 s | not measured as a budget row | 925 ms (1,059 max of 5), load 5.9–8.1 | #1025, WEB-PLAN §9 | median passes, max over |
| late message (g-meter, PACE, DATA TRUST, the quality bar's cells) | none | not found as a current figure | 1,017 ms (1,058 max of 7), WEB-101; 988 (1,071), WEB-84; 1,316 (1,682) in WEB-81, 1,212 against pass 8's build's 1,242 interleaved | #1043; #1040 | — |
| lap click → first frame | < 300 ms | 59 ms (batch 23 head; 59 / 64 at batch 20's); 108–129 ms at 4× (#1045) | 114 ms (196 max of 12), load 2.6–2.8 (WEB-101); 97 (195 max of 12), load 2.1–3.3 (WEB-84); 113 ms (196 max of 12), load 2.2–3.6 (WEB-87); 113 (197 max of 10) in WEB-81; WebKit 192 (244 max of 4) | #1072, #1054, #1045; #1043; #1048; #1040; #1025 | pass |
| seek bar press → first frame | < 300 ms (the lap click's) | 31 ms (33 max of 30; 29 at 4×) | 109 ms (210 p95, 239 max of 40, all three chapters), WEB-101; 112 (209, 237) in WEB-84: 118 / 237 ms for the 19 that change chapter; 139 / 271 ms of 12 with chapter 3 a cut copy | #1039; #1043 | pass |
| lap ruler click → first frame | < 300 ms (the lap click's) | — | 90 ms (226 p95, 228 max of 12), WEB-101; 94 (210, 223) in WEB-87 | #1048 | pass |
| frame step (⌥⇧←/→) → its frame | < 300 ms (the lap click's) | one frame per step (#1045) | 72 ms (267 max of 180, three places, across a join), WEB-101; 81 (265) in WEB-87; each step exactly one frame | #1045; WEB-87 (#1048) | pass |
| "▼ C5" cue click → its first frame | < 300 ms (the lap click's) | 29–82 ms; 43–97 at 4×, over every run | 164, 148 and 115 ms: one cue in each of three subsets of its chapters. The whole recording has no cue (WEB-101) | #1061 | pass |
| lap click with a reference on | ≤ +10 % of none | ~60 against ~30 ms at 29.97 fps (+85 to +127 %) | 78 / 79 against 77 / 79 ms at 59.94 fps | #1004; WEB-PLAN §9 | **fails in Chrome at ≤ 30 fps; printed, not gated** |
| pane B's first frame after "vs" | < 300 ms | 44–49 ms | first pick 296, 246, 230 ms with no hover (one earlier pick 347); 32 ms with the pointer resting on "vs" | #1012; #1010 | passes with no margin without a hover |
| Stats tab open (click → next frame) | none | at 4×: 14.8 ms (#1032), 9.0–10.0 (#1034), 15.2–15.5 (#1036), each within noise of its base | 1.2–4.1 ms, the Session tab 35 (57 max); at 4× 4.5–18 ms, the Session tab 136–149 | #1032, #1034, #1036; #1040 | — |
| Stats hover → tooltip text | none (the desktop's 500 ms mouse rest) | at 4×: the first, fetching its chunks, 8.0–12.3 ms; warm 0.17–0.8 ms (keyboard focus or tap, which show at once) | 501–524 ms after the mouse comes to rest, each lazy chunk's first fetch (1 ms) included; warm 502–508 ms; 392 PER LAP cells crossed, slowest event 24 ms, 0 long tasks | #1034, #1036; #1040 | — |
| quality bar draw | none | 0.09 ms (0.18 max); 0.12 (1.09) at 4× | first draw 999 ms after the drop, 16 ms after the late message; 0 draws in 10 s of play; one on a resize | #1041; #1043 | — |
| lap ruler draw | none | 0.08 ms; 1.30 ms at 4× (1.39 max); 0 redraws in 20 s of play | first draw 645 ms after the drop, 16 ms after the first lap; 0 redraws in 20 s of play (WEB-87); the `--real` oracle's ruler block equal (74 ticks, 300 brackets, 14 hovers) | #1045; #1046 | — |
| play with the bars on screen | none | 0 long tasks in 10 s (#1039) and in 20 s with the ruler (#1045), at 1× and 4× | 20 s: 0 of 1,199 frames dropped, and 0 of 1,198 with the ruler and Stats open; rAF 16.7 ms at p50, p95 and max, 0 long tasks (WEB-101) | #1039, #1045; #1043 | — |
| export, overlay, 1080p out | > 1× real time | 6.75× | 3.38× (2.2–3.4× over earlier passes) | WEB-PLAN §9; #1025 | pass |
| Quick clip | none | — | 0.62 s, 77× real time | #1025 | — |
| comparison video, two laps stacked, 1920 × 2160 out | none (the single-lap export's is > 1×) | 3.5–3.6× with 1080p H.264 laps and with 4K HEVC laps; 28.6–36.0× on the edge case's 320 × 180 recording | 1.77, 1.77 and 1.69× (three runs), 4K HEVC in, H.264 at 59.94 fps out | #1058; WEB-101 | — |
| Copy stats summary, click → copied | none | 17–18 ms the first time (the chunk fetched), 15.7–15.9 after | 15.0–15.8 ms over 6 clicks | #1050; WEB-101 | — |
| Save session report…, click → written | none | 120 ms first, 76 again, 171 at 4×; a 667 KB file for 6 laps | 152–236 ms first, 111–117 after; a 1,319,107-byte file | #1057; WEB-101 | — |
| Share lap… with video, the clip made | none (the export's is > 1×) | 10.8× on the 1080p H.264 journey recording (WEB-101) | 5.35–5.47×; the post in 77–96 ms, its video on the page 8.8–9.5 s after Share | WEB-101 | — |
| Lap page → the clip's first frame, after a reload | < 300 ms (the lap click's) | 37–53 ms | 21–53 ms over 12 opens | WEB-101 | pass |
| reopen → lap table | < 1 s | 52 ms | 39 ms (53 max of 7) | #1005; #1025 | pass |
| two shared videos side by side | none | at rest 0 frames apart, playing at most 1, at 1× and at 4× CPU, and on CI | two of its own laps, played whole: 0.2 frames apart at the median, 0.8–0.9 at p99, 1.5 at most (WEB-125, at load 10) | #1071; WEB-125 | — |
| critical path | ≤ 51,200 B gz | 7,542 B gz | — | `budgets.json`; WEB-99's build | pass |
| core.wasm | ≤ 46,080 B gz | 19,437 B gz | — | `budgets.json`; WEB-99's build | pass |
| scan worker | its ceiling, 76,900 B gz | 75,455 B gz | ~4 ms of the first lap; 18 ms (29 max) from the drop to its first message, cold | `budgets.json`, WEB-99's build; #1040; #1015 | pass, at 98 % of its ceiling |
| Lighthouse, drop screen | ≥ 95, TBT < 50 ms | 100, TBT 0 ms (median of 3) | — | WEB-PLAN §9 (#971) | pass |
| production URL, Chrome and Safari, recorded | the brief's done criterion | — | — | WEB-26 not built | **not met** |

What the table does not show:

- **Workers run unthrottled.** Chrome cannot throttle a worker, so the 4× column slows the page
  only. `budgets.json` reports a 4 × 1× projection for scan-done instead (#971).
- **CI enforces less than the dev Mac does.** CI runs on `ubuntu-latest`, which decodes video in
  software, so first frame and export are report-only there (`budgets.json`).
- **The 4.2 GB chapter is held to 3 s, not 1 s.** One chapter's laps arrive when its scan ends, and
  GitHub's runners measured 1,001–1,010 ms at 4× (#971).
- **The real column is not one run.** WEB-81 (#1040) and WEB-84 (#1043) re-measured the cold first
  lap, the late message and the lap click, and WEB-87 (#1048) added the lap ruler and the frame
  step. WEB-101 re-measured all five, the seek bar and 20 s of play on the head that has WEB-100, and
  timed what WEB-88 to WEB-100 added; the other real rows are older passes'.
- **The export figure swings with load.** Interleaved base and branch runs on a busy Mac gave

### Bundle sizes

Bytes from `npm ci` and `npm run build` on c0001adf (Node 22.20.0, the major version CI uses), gzipped as
`scripts/size.mjs` does it (Node's zlib, level 9), against the ceilings in `web/budgets.json`. `npm run size` exits 0;
it prints KiB labelled "KB". The three size rows of the table above are older (WEB-99's build). Every other chunk of
the 122 has more than 3 % left, or is a stylesheet.

| file | bytes gz | ceiling | left | |
|---|---|---|---|---|
| critical path (`index.html` 3,394 + the entry chunk 3,730) | 7,124 | 51,200 | 44,076 | 7,542 at WEB-99 |
| `core.wasm` | 19,437 | 46,080 | 26,643 | |
| `scan.worker.js` | 76,748 | 76,900 | 152 | full: the next port into it needs a raise or a chunk of its own |
| `lapRuler.js` | 3,037 | 3,050 | 13 | |
| `boot.js` | 21,852 | 22,300 | 448 | |
| `SocialApp.js` | 16,833 | 17,000 | 167 | the social pages' shell |
| `ui.js` | 29,847 | 30,200 | 353 | what those pages share, the local store included; Home loads it |
| `ui.css`, `nav.css`, `SocialApp.css` | 5,929, 1,069, 1,511 | 6,100, 1,100, 1,550 | 171, 31, 39 | |
| `export.worker.js` | 84,037 | 87,250 | 3,213 | fetched for an export, a shared clip, a vertical clip |
| `proxy.worker.js` | 73,952 | 84,550 | 10,598 | |

No social chunk is fetched before the drop screen is interactive. Pull requests do not all count bytes alike:
`gzip -9 file` puts the file's name in the header, and `boot.js` changes by some bytes whenever a chunk it names does
("hashes masked" leaves that out). Growth is best read inside one pull request.

## The checks before the redesign

| command (in `web/`) | what it holds | last known result |
|---|---|---|
| `npm run check` | the numbers and texts against the desktop's dumped answers | passes in each package; in the web CI |
| `npm run contract` | the social contract: 67 cases, against the local store, the same behind JSON, and a reference server | holds on 5b1a60e2; the server skips 16 by name |
| `npm run edge` | 241 cases in a real browser (137 at batch 26's head, 191 at 27's, 231 at 28's) | 241 of 241, twice, on 5b1a60e2 |
| `npm run budgets` | the journey's and the feed's times | exit 0 on 5b1a60e2: first lap 135 and 134 ms, the 4 GB chapter 332, first frame 80 and 63, reopen 53, Home's first card 100 cold |
| `npm run size`, `npm run lighthouse` | the ceilings; the drop screen's score | pass; 100 on GitHub, desktop and mobile |

`edge` and `budgets` need ffmpeg and a Python with numpy (`PACER_FFMPEG`, `PACER_PYTHON`) for their synthetic recordings.
The owner asked on 2026-12-23 to merge web work without waiting for the web checks (#1104), so a merge is not itself
a sign that they passed.

### On GitHub's machine

Run 51346861043, on 702df8e1 (WEB-139, 140, 143 and 144 in; not WEB-142, 146, 150 or 151). It has no video hardware. Medians of 5:

| step | budget | 1× | 4× CPU |
|---|---|---|---|
| drop → first lap: 2 chapters; 3 chapters; one 4 GB chapter | 1 s; 1 s; 3 s | 291; 350; 993 ms | 422; 562; 1,363 ms |
| Home → first card, cold; warm | 1 s; 500 ms | 317; 140 ms | 692; 363 ms |
| back to the same place in 500 laps | 100 ms | 31 ms | 61 ms |
| scrolling 500 laps, longest gap (reported only) | 50 ms | 17 ms (67 max) | 50 ms (67 max), **over** |
| play → first frame, 2; 3 chapters (reported only) | 300 ms | 97; 101 ms | 336; 322 ms, **over** |
| export with overlay (reported only) | > 1× real time | 0.78×, **over** | 0.65×, **over** |
| Lighthouse blocking time, mobile | < 50 ms | 15 ms | — |

WebKit on Linux is not settled. Its journey shows the first lap (1,562 ms, reported only) and then no frame of the video in
time; why is not known (#1106). Its job of seven cases may fail without failing the run: it passed on a30093fd, and on
702df8e1 `social-mouse-at-rest` failed; on c7616ba2 it passed.

**On c7616ba2** (run 51356298029; the 2-chapter budgets were cancelled by a newer head) 145 of 146 cases passed. The other is a question of who sees
what: `social-gone-everywhere` found a lap that had been closed in another tab still in an open "Save a picture" dialog in
two of its looks, where it should be gone at once (WEB-142.2). It passed on the Mac (#1111). Whether the page or the case is slow there is not known.

## What was merged

190 pull requests have merged into `web/main`, nearly all one a package, and 28 batches from there into `main`. Each package with
its pull request is in [WEB-PLAN.md](WEB-PLAN.md) §5 and §10; what each batch brought:

| batch | merged | brought |
|---|---|---|
| 1, #963 | 2026-12-19 | the MVP journey: WEB-10 to 18, 20 to 25, 27, 28 |
| 2 to 5, #978, #983, #986, #989 | 12-20 | corners, Δ, ideal lap, coaching, channels, compare, g-meter, first Stats tables; first run on real footage |
| 6 to 8, #992, #1002, #1006 | 12-20 | compare's second video pane, the rest of the Stats tables, sectors |
| 9 to 12, #1010, #1017, #1022, #1030 | 12-20 | sector lines dragged, the map's line modes, Quickest passes, tiles, charts, DATA TRUST |
| 13 to 17, #1035, #1038, #1042, #1044, #1046 | 12-20, 12-21 | the Stats hovers, the seek bar with the quality bar and the lap ruler, the frame step |
| 18 to 21, #1049, #1052, #1054, #1064 | 12-21 | the copied summary, slow-lap notes, the HTML report, the comparison video |
| 22, #1066 | 12-22 | the social front end: Home first, lap, track and driver pages, sharing with video |
| 23, #1072 | 12-22 | two videos side by side, where the time goes, filters, Activity, mph |
| 24, #1078 | 12-23 | sessions, profiles, track pages, Explore, lap files, the feed at length, visibility and blocking: WEB-109 to 112, 114, 115 (its title says 109…115; WEB-113 came with batch 25) |
| 25, #1104 | 12-23 | played passes and the marks band, Watch, Learn, editing and threads, goals and rivals, clubs and challenges, the library, pictures and vertical clips, one-press sharing, phones: WEB-113, 116 to 123, 126 to 128, 130 to 132 |
| 26, #1108 | 12-23 | the design and accessibility pass, safer storage, faster Back, WebKit fixes, a real-recording walk: WEB-124, 125, 133 to 138 |
| 27, #1137 | 12-23 | WEB-139 to 166: a lap's corners and playback that follows it, comparing whole laps, kept data, a reference server, odd files |
| 28, #1162 | 12-24 | WEB-167 to 189: the chart and map by hand, exports of any length, the logbook, the demo's video, ⌘K, the lap race, phones: "Closed" below |
| 29, #1172 | 12-24 | WEB-190 to 198: what is pressed plays in sight, the time axis, comparison videos of two recordings, loops in WebKit |

#952 (the plan) went to `main` directly. #951, the spikes, stays open as a reference; #1091 was closed in favour of #1104.
No merged package has the ids WEB-19, 26 (the deploy),
29, 129 or 147.

### Closed since the last edition

| it was open | closed by |
|---|---|
| Share pressed before the tracks had loaded needed a second press | WEB-109 (#1077) |
| mph chosen over a session cached by an older build left its tables in km/h | WEB-121 (#1086): the files are read once more; if they cannot be, it stays, labelled |
| Quickest passes only moved the marker; no marks band; the comparison video had one layout; no NEW PB on the report | WEB-113 (#1082) |
| no view of one lap's corners, no lap times CSV; the page stayed on its lap when playback ran into the next | WEB-150 (#1115) |
| the feed's Back was 119 to 135 ms at 4× on GitHub, over its 100 | WEB-135 (#1105): 61 ms there |
| WebKit: lost typing, refused `blob:`, parts of a page that did not come, clips in full range | WEB-133 (#1101), WEB-137 (#1106) |
| two tabs could lose each other's changes | WEB-134 (#1102) |
| a kept page could show a lap its reader may see no more | WEB-138 (#1107) for Home, its records and Watch; WEB-142 (#1111) for every other page |
| Home's cards cut enlarged text; Home had two `h1`; the lap table's `vs` was too faint | WEB-143 (#1112); WEB-137; WEB-136 (#1103) |
| the social journey and vertical clips had not been driven, or timed, on the real recording | WEB-125 (#1100), WEB-140 (#1109) |
| a card's odd, cut or foreign files opened wrongly or without a word | WEB-151 (#1117), on synthetic files |
| the chart: no zoom, no datum, two laps at most, no live brake points, shading or ideal Δ; the map not zoomed by hand | WEB-168 (#1142), WEB-169 (#1143), WEB-186 (#1155) |
| export: one lap at a time, no Δ bar or g-meter, no channels CSV; a full disk left a part of a file | WEB-170 (#1141), WEB-180 (#1154) |
| another recording's lap was a reference in some tables only | WEB-155 (#1128), WEB-171 (#1139) |
| no notes on a session, no tracks of one's own, no chart of best laps; a moved line was lost when chapters were joined | WEB-172 (#1144), WEB-179 (#1147) |
| clubs and challenges could not be edited or reported | WEB-173 (#1146) |
| the demo had no video and no export; no ⌘K; no lap race | WEB-176 (#1145), WEB-181 (#1151) |
| cases that failed on GitHub only: passes running past their end, a page waiting up to 40 s after an update | WEB-174 (#1150): faults of the app, not of the machine |
| a press before its part of the page had come was lost, or opened over the next page | WEB-185 (#1156) |
| on a phone the video was out of sight when a lap was pressed | WEB-183 (#1152), WEB-188 (#1158) |
| faults where these meet: old laps on the chart after a moved line, notes lost between two tabs or chapters, two tracks' bests mixed | the reviews WEB-175 (#1140), 177 (#1149), 184 (#1153), 187 (#1159) |
| the new features had not been run in Playwright's WebKit and Firefox | WEB-182 (#1157) |
| ⌥→ and ⌥← right after a lap was picked could walk the corners of the lap before; Stats' tabs moved as the last figures came | WEB-199 (#1173), WEB-200 (#1174) |
| in WebKit a looped pass went round once, and the map's track washed out the laps over it | WEB-197 (#1170) |
| no time axis, no grip shape on the g-meter's panel, the marker not to be dragged on the map, the slow-lap finder's keys | WEB-193 (#1167) |
| the comparison video of laps from two recordings, its size and time beforehand; a lap's export against a loaded reference | WEB-192 (#1164). The reference lap itself is not drawn, as on the desktop |
| a row pressed far down the analysis page played out of sight on a computer | WEB-191 (#1163), WEB-194 (#1166) |
| four cases that failed on GitHub only | WEB-190 (#1165): most were faults of the app; WEB-196 (#1168) |
| "Best of everyone" with 800 laps in the class was 221 ms from Home, 406 ms by its address | WEB-195 (#1169): 157 and 368 ms |

## Ported, deferred, dropped

**Ported**, each held to the desktop by a parity check (`npm run check` against the Python
oracle) unless noted:

| what | PR |
|---|---|
| the C++ lap core as WASM; equal to a portable native build, within 1.9e-11 s of the desktop | #954, #964 (WEB-6) |
| MP4/GPMF demux (GPS5/GPS9, ACCL, GYRO, GRAV, CORI) in TypeScript, equal to `pacer.GPMFSource` | #957, #966, #988 |
| cleaning, GPS clock, chapters, tracks and start line, validity, bests, consistency | #958 |
| GPS-to-video lag from the gyro | #966 |
| lap table, summary strip, map, speed chart, synced video, chapter switching | #955, #956, #961, #962 |
| export with the overlay (WEB-4, WEB-5, WEB-8) and Quick clip | #960, #962 |
| Recent list, PBs and a cached Session; service worker; demo; 720p proxy (Chrome only) | #965, #967, #968, #969 |
| corners, clean-lap corridor, corner-warped Δ to best | #974, #975 |
| ideal lap, coaching lines and reasons, brake and coast channels, braking-direction test | #979, #982, #985 |
| compare: any pair, the second video pane | #987, #993, #998, #1001, #1004, #1012, #1016 |
| the comparison video: two laps in one MP4, locked to the track, lap a above lap b, with the desktop's captions, speeds and Δ. The plan is equal on 28 pairs (7870 strings); the edge case `compare-export` reads numbered source frames back out of the file, right at 39 of 39 sampled | #1058 (WEB-97.x) |
| g-meter | #988 |
| the whole desktop Stats page: CORNERS, BRAKING, PER LAP, CORNERS BY LAP, COASTING, STRAIGHTS, PACE, DATA TRUST, the notes, Quickest passes, SESSION / SPEED · G / DRIVING tiles, STINTS, MOMENTS, IDEAL LAP, the three charts, the no-laps prose | #988, #991, #994, #997, #1000, #1014, #1019, #1018, #1021, #1023 |
| DATA TRUST, every row: Timing, GPS quality over time, Video sync, Break in series, Chapter not read, Rotation | #1023, #1026, #1028, #1029 (WEB-71.4, WEB-73.4) |
| sectors: Add / Reset, SECTORS and SPLITS, S columns, chart guides, line drag, undo | #1003, #1005, #1007 (WEB-54.x, WEB-55.x) |
| the map's seven line modes | #1011, #1013 (WEB-59.2) |
| missing, skipped and desynced chapters, in the desktop's words | #977, #996, #1028 (WEB-74.x) |
| the Stats page's hovers: the DATA TRUST card, the tables' explanations, every tile and the three charts, the MOMENTS heading, and the cells of PER LAP, CORNERS BY LAP, STINTS, IDEAL LAP, MOMENTS, SECTORS, SPLITS, CORNERS, BRAKING, STRAIGHTS and Quickest passes: 74, 295 and 2,468 strings and 796 Quickest hovers string-equal on the synthetic sessions and seeded cases; 2,264 cell hovers on the real recording | #1032, #1034, #1036, #1037 (WEB-76.x to WEB-80.x); #1038; three fixes from real data, #1040 |
| a whole-session seek bar: press and drag, ←/→, Shift, PageUp/PageDown, Home/End; lap A's window in a compare. Held by edge cases (`seek-bar`, `seek-clock`) and the real recording, not by a parity check: the bar is the orchestrator's default (WEB-83.1), not a desktop widget ported line for line | #1039, #1043 (WEB-83.x, WEB-84.1) |
| the GPS quality bar under it, with its shapes and per-pixel hover: 14 of 14 strips equal synthetic, 1 of 1 on the real recording (93 segments, 58 hovers) | #1041, #1043 (WEB-82.x; closes WEB-71.2) |
| the lap ruler on the seek bar: ticks, decimation, the bracket on the playhead's lap, the ★, the resting tooltip, the span note, the per-lap hover: 12 of 12 rulers equal synthetic; the `--real` oracle's ruler equal | #1045 (WEB-85.1, .2, .k); #1046 |
| the ⌥⇧←/→ frame step on the chapter's container rate, across a chapter boundary: an edge case checked against ffmpeg's frame times, not a parity check | #1045 (WEB-85.3) |
| Copy stats summary: 10 cases, 354 lines string-equal in three time zones; its 43 lines equal on the real recording | #1050 (WEB-88.x); #1052 |
| the slow-lap notes: 12 cases, 14 notes, 52 strings equal; 8 notes and 25 strings on the real recording. On the lap ruler as ▼ (15 of 15 rulers equal: 408 ticks, 2,778 brackets, 210 hovers) and on the lap table as "▼ C5" | #1053 (WEB-90.x); #1054 |
| the slow-lap table: the trust lines, the note on the Time cell, the "N slow laps marked ▼ · next ›" footer, and the cue click that rings the corner and plays the pass. 43 tables, 326 hovers and footers string-equal, 28 landings of "next ›" equal, 214 pass clips within 5.2e-10 s | #1061 (WEB-96.x) |
| Save session report…: the desktop's HTML report as one self-contained file, equal to `write_report_html`'s character for character on the four synthetic sessions but for the generator tag and the pictures' bytes. The edge case `report-save` opens it with the network blocked: 0 requests, 333 text blocks equal, 4 pictures | #1057 (WEB-93.x) |
| the report's text: 19 cases, 151 blocks string-equal (7 and 59 when first built) | #1055, #1060 (WEB-91.x, WEB-95.x) |
| the report's lap card, its map and the lap strip, call for call: 35 renders, 1,991 draw calls and 116 data fields equal synthetic; 11 renders, 755 calls and 29 fields on the real recording | #1056, #1059 (WEB-92.x, WEB-94.1) |
| the report's track map and Speed · Δ chart: the web's own rendering, with their models compared, not their pixels; the Δ-to-ideal curve's 11,724 samples within 1e-6 of the desktop's, worst 3.1e-8 | #1057 (WEB-93.2, WEB-93.3) |
| playing a pass: a Quickest passes row or a slow lap's cue plays it, the chart and the map framed on it, with Loop, Slow, the desktop's status lines, the speed ladder and the N walk over the Δ losses. 287 clips within 4.7e-11 s, 60 framings within 9.6e-10 m, 85 stops of the walk in order, 476 strings equal; the edge case `play-pass` measures the loop (back within a frame of the pass's end) and Slow (0.25× by the clock) | #1082 (WEB-113.1 to .7) |
| the marks band over the seek bar with the marks Pacer finds, its hover and the , / . jumps: 18 cases string- and pixel-equal | #1082 (WEB-113.20 to .24) |
| the comparison video's layouts, resolutions and qualities; the report map's chequered start/finish mark; NEW PB on the lap card | #1082 (WEB-113.10 to .19) |
| the selected lap's corners (the desktop's Corners ▸ "Lap N") as a Stats tab: 9,184 cells with their colours and hovers equal, in km/h and mph; the corner walk ⌥←/→: 2,262 steps land on or say the same; the lap times CSV: 14 files byte-equal | #1115 (WEB-150.2, .3, .5) |
| playback into the next lap takes the chart, the map and the table along; ← and → move the video from anywhere on the page: edge case `follow-lap`, not a parity check | #1115 (WEB-150.1, .4) |
| the start/finish line: dragged by mouse, finger or arrow keys, undone, reverted, kept with the recording; while timing is provisional the lap table has no ★, "best" or gap. 88 edits, undos and reverts over 4 sessions, 8 of them with no lap: lines, laps, words and 18,893 report lines equal to the desktop's | #1123 (WEB-154.x) |
| every corner under "Where the time is", with the reason for each not ranked | #1115 (WEB-150.7) |
| two laps compared at one pass, in both videos: a corner's typical pass beside the best lap's, and the pass being played beside the typical one; which laps, the refusals, the words and the readout through the clip equal the desktop's | #1128 (WEB-155.1 to .5) |
| a lap of another recording as the reference: the chart's Δ and dashed lap, the map's line, the second video | #1128 (WEB-155.10 to .17) |
| the video full screen (F), with the lap clock, Δ, speed and g dial over it; the page filled where a browser has no full screen | #1128 (WEB-155.20 to .25) |
| the analysis in mph: tables, tiles, hovers, coaching, the summary, the report and its pictures: 5 sessions and the seeded cases, 528 texts and 487 figures of the speed distribution equal to the desktop's mph mode, and no other text changes | #1073 (WEB-106.x) |

**New, not ported: the social front end** (the desktop has none; what it does and its contract:
[web/docs/social/README.md](../web/docs/social/README.md)). Every edge case of it counts 0 requests
beyond the page's origin.

| what | PR |
|---|---|
| the contract (`SocialApi`), answered in this browser from invented sample content and the user's own laps in IndexedDB; feed, lap, track and driver pages; Share lap… | #1062 (WEB-98.x) |
| the lap's video, at most 1280×720, made after the share and kept in this browser; compare with a lap of the open recording; Following; Tracks | #1065 (WEB-100.x) |
| Home as the first screen, layout shift 0; a shared lap in the analysis views, read only; Records, "New record" and "Personal best" | #1067 (WEB-102.x) |
| two videos locked to one place on the track: 0 frames apart at rest, at most 1 playing; filters in the address, search, Activity | #1071 (WEB-105.x) |
| km/h or mph everywhere: 528 texts and 487 distribution figures equal to the desktop's mph mode; switching costs 0 scans | #1071, #1073 (WEB-106.x) |
| where the time goes: a corner table whose rows and straights are the lap's Δ to the millisecond on every sample lap, and one sentence over it; comments pinned to a place; saved laps | #1075 (WEB-107.x) |
| the contract as a test: `npm run contract` | #1076 (WEB-110.x) |
| a whole session shared; profiles; one numbering of corners per track | #1077 (WEB-109.x) |
| who sees a lap, enforced in every list and address; mute, block, report; Privacy on Me; a retry makes no second lap | #1080 (WEB-111.x) |
| a track's leaderboard by class, conditions and period; the best of everyone, whose parts are its time to the millisecond in all 16 classes and tracks; two drivers head to head; Explore | #1079 (WEB-112.x) |
| Home at any length: 263 elements after 500 laps; a lap as a `.pacerlap` file, saved and opened | #1083, #1081 (WEB-114.x, WEB-115.x) |
| editing a shared lap, replies, `@` names, undo; Watch, one lap to a screen; Learn, a lap corner by corner | #1087, #1088, #1085 (WEB-117.x, 118.x, 120.x) |
| a driver's progress by track and class, the parts of the best lap against the first adding up to it; goals, with the gap left and the corners with the most of it; up to five rivals, private | #1084 (WEB-119.x) |
| clubs, with a leaderboard per track and class; challenges at a track, in a class, for a time, whose standings follow every lap shared, hidden or edited; nobody runs a club yet | #1096 (WEB-126.x) |
| the library of one's own recordings and two of one's own laps compared, nothing shared; the page as an app to install | #1095 (WEB-127.x) |
| a lap as a picture (PNG) or an upright clip (MP4), saved as a file for the user to post | #1099 (WEB-128.x) |
| sharing in one press; what a shared lap says; whose lap to learn from | #1098 (WEB-131.x) |
| a server for developers on 127.0.0.1, to try the contract over HTTP: `npm run reference`; in no build that ships | #1120 (WEB-146.x) |

**Deferred** (not built; each is a default applied or a "not done" in a PR, not an owner ruling,
unless it says so):

| what | where recorded |
|---|---|
| deploy to Cloudflare Pages, a preview per PR, the production URL | WEB-26; deferred by the owner (WEB-PLAN §9; there is no DECISIONS row with his words) |
| the lap table's S-cell hovers and the right-click "Inspect this number" (the lap table is in `boot.js`) | WEB-80.3, WEB-55.2 |
| the CORNERS phase tile and so its hover (the tile is not on the web page) | WEB-80.4 |
| Quickest passes' not-counted and legend hovers (not cells) | WEB-61.4; #1037, #1038 "Known, not fixed" |
| the timing quality's `detail()` as the lap-table and footer hovers, the map banner's `summary()`. Since WEB-96 a noted slow lap's hover does carry `detail()` on a degraded clock | WEB-68.3, WEB-96.1 |
| Quickest passes' "Every lap" strip, ⌘K rows, right-click menu; "playing" and "looping" in its Level cell | WEB-61.4, WEB-61.3; #1082's inventory |
| in the lap table: the Dist and Entry columns, View ▸ Show excluded laps (their list opens under the table instead) | WEB-161.8 |
| of the report's map and chart: the speed range widened for a legend inside the plot, the two panes' x axes up to ~11 m out of line, the desktop's label placement | WEB-93.2 |
| the seek bar's wheel (on a page it would trap the page's scroll) | WEB-85.5 |
| "Snap to track" for sector handles; redo | WEB-55.4, WEB-54.8 |
| the lap ⚠ sentence for an unread chapter, the chapter chip | #1030 "Known, not fixed" |
| the focus loop, other sessions' history, race-day features | #979 |
| phones as a target of their own. The pages are laid out for 360 px up and answer to touch (WEB-183, 188), seen in emulation only | WEB-1 ("Phones come later"); #970, #1094 |
| opening files from the system's share menu (`share_target`): its POST could reach a server | WEB-127.10 |
| inviting to a club; a vertical clip that follows the action | WEB-173; WEB-128.8 |

**Dropped**

| what | where recorded |
|---|---|
| everything in `studio/docs/refused-2026-09.md` | WEB-PLAN §4 |
| Qt infrastructure, packaging, the app-support stores | WEB-PLAN §4 |
| Pyodide (≈10 MB before numpy, against a 50 KB critical path) | WEB-PLAN §3.3 |
| gpmf-parser in WASM (TypeScript reads the file instead) | WEB-PLAN §3.2 |
| streaming lap detection (all GPS is in memory ~70 ms after the drop) | WEB-PLAN §3.2 |
| keyframe-then-refine seeks (a plain seek measured ≤ 80 ms p95) | WEB-PLAN §3.4 |
| mp4-muxer (mediabunny instead) | WEB-PLAN §3.5 |
| the desktop's 30 fps export cap | WEB-8 |

## Risks and known limits

- **Browsers.** In WebKit two 4K HEVC streams drop frames after ~2.4 s of dual play, and pane B falls back to stills; WebKit
  has no proxy (WEB-PLAN §9). Its first lap on the real recording was 925 ms, 1,059 at most, under load (#1025). A swipe is
  tested in Chrome only: Playwright's mobile WebKit cannot scroll by touch (#1094).
- **The production host is untested.** The COOP/COEP headers (`web/public/_headers`) and the service worker's handling
  of Pages' `/index.html` redirect (#967) have never run on Cloudflare.
- **CI cannot see the real path.** The real-recording oracle (`--real`), `journey.mjs`'s real runs and `social-walk.mjs` are run
  by hand. Two PRs that merged cleanly broke the oracle together once (#1009). `dump_oracle.py --real` cannot dump a
  recording with a cut chapter: its DATA TRUST rows were compared by hand (#1040, #1044).
- **Synthetic checks prove only the shapes they have.** The real recording found what every gate had passed: four faults of
  hovers and the seek bar (#1040, #1043), a pass played that the desktop refuses to time (#1090), and a last corner that
  looped from the start of the lap (#1100). A synthetic recording has to have the shape before a case can hold it.
- **Little room is left** in `scan.worker.js`, `lapRuler.js` and `SocialApp.js` ("Bundle sizes"). The scan worker has grown from
  11.9 KB (#959); it cost ~4 ms of a ~630 ms first lap in #1015 and 18 ms in #1040.
- **The reference pick without a hover has no margin**: up to 296 ms against 300 on 4K footage (#1017).
- **Side by side, the second video drops frames**: 12 over a lap between two of the user's own laps on the real recording, 82 for
  a sample lap against theirs, whose rates reach 3.47×. WEB-141 found that the second is the screen's doing.
- **Sessions and tabs of older builds.** A session cached before WEB-93 has no HTML report, one before WEB-113 no played
  passes, and one before WEB-154 no Rotation or IMU row once its line is moved, until it is scanned again. The store's number went to 4 with WEB-172, one way: a tab of an older build writes no more (WEB-172.3).
- **Unexplained failures.** `home-drop-during-feed` times out now and then: 1 of 12 runs before WEB-135, 1 of 20 with it (#1105). The WebKit
  compare-pane repeat failed once in 55 (#1017), `social-side-by-side` once, two frames off (#1082). None was explained.
- **The reference server's checks were not shown to fail on a planted defect** (#1120), though the rule for a new case asks for it.
- **In the social pages.** Reports go to nobody. A GPS gap in a shared lap is inferred from its trace, and most under about
  0.8 s are missed (#1085). A lap with no video does not say so on its own page or in Watch (#1112). The analysis and a shared
  session can differ by 1 ms in a gap, unrounded against printed (#1086). Beside good files, a dropped file that is no `.MP4`
  is passed over in silence, as on the desktop (#1117). Closing a club deletes it for its members too (WEB-173.3).
- **The proxy needs OPFS quota**, which a private window may not grant (#976); nor can such a window in Safari keep a lap's
  video, and the page says so (WEB-123.4).


## What only the owner's footage or hardware can confirm

Checked against the PRs. None of these has been run:

- reads from an SD card or a USB reader: every real figure is from the internal disk (WEB-PLAN §8);
- real Safari and real Firefox, and a real phone with touch and safe areas (#970, #1094);
- a real install, and a file opened with the installed app (#1095);
- a card pulled out while it is read, and a HERO5's, HERO7's or HERO13's own files: made up or simulated (#1117);
- a real screen reader and Windows' own high contrast (#1097);
- a machine without hardware HEVC, where the proxy path matters: built and tested on synthetic
  files only (WEB-PLAN §8, #969);
- a slow machine for export (WEB-PLAN §2);
- other cameras: one GoPro model's files have been measured (WEB-PLAN §8);
- a valid lap across a chapter join, and a reference crossing a join while it plays. On the real
  recording the only lap across a join is not valid, so it was played with pane A alone: 0 of
  1,181 frames dropped (#999, #1025);
- a lap timed across a missing chapter (a gap): none qualifies on the real recording (#999, #1002);
- a chapter the camera itself left unreadable. WEB-81 and WEB-84 drove a truncated copy of chapter
  3: the skipped line, the laps, DATA TRUST's rows (equal to the desktop's) and the seek bar's range
  (#1040, #1043). `dump_oracle.py --real` cannot compare such a recording (#1044);
- the lap ruler's bracket at a real viewport width: on the ~59-minute real session a lap is too
  narrow for it, so it ran on a forced-wide bar only (#1048);
- a walk over several ▼ cues, and a cue click that changes chapter: the real recording has none, and
  its subsets one each (below);
- a shared clip, or a comparison, of a lap across a chapter join: the only such lap is not valid;
- the comparison video, the shared clip and the lap page in WebKit on 4K HEVC: not run;
- #1061's text against the `--real` oracle, and #1060's sector page on footage: not run;
- the hovers in WebKit, the 360 px taps on SECTORS and SPLITS, and a tap on the last MOMENTS cell
  at 360 px after the fix (#1040, "Not exercised");
- two 720p clips decoding side by side on a phone (#1072);
- the corner table's braking points on real footage: a dash in 103 of 502 rows on sample laps (#1072).
  WEB-125 walked a lap's corners on the real recording, but nothing there checks where they say it brakes;
- the real `showSaveFilePicker` dialog: stubbed in the headless runs (#962);
- the 4K60 proxy speed: the spike's 4.3–5.5× was not re-measured (#969);
- the STRAIGHTS note and the cross-check's non-"agree" wordings: seeded cases only (#1002).

### What WEB-101 drove on the real recording

`node scripts/journey.mjs --features report,copy,slow,compare,share` on the owner's three chapters, in
headless Chrome 159, load 2.6–4.0. No check failed, with 0 page errors and 0 requests beyond the page's
origin. Its picture and cursor checks were seen to fail with a planted two-frame shift.

| feature | result |
|---|---|
| Save session report… | written in 152–236 ms, then 111–117; longest page task 78 ms in one run, none over 50 in the others; opened with the network blocked: 0 requests, 4 pictures decoded at their expected sizes, 13 sections in the synthetic case's order |
| Copy stats summary | 43 lines each time |
| slow-lap table | 8 notes, their hovers on 8 Lap and 8 Time cells; 0 cues, so no footer. Three subsets of its chapters have 1 cue each: the footer's count equal, "next ›" reaches it and wraps, the click's first frame within 13 ms of the pass's start, the ring 0.00 px off its corner |
| comparison video | two valid laps of two chapters: H.264, 1920 × 2160 at 59.94 fps, 151 MB; 0 frames off the plan, its length equal. Matched to the source by picture: pane A 0 frames off at 5 places, pane B 0 and −1 at its two ends. Cancelled: 0 files left, the control back in 61 ms |
| its memory | page JS heap 8 MB at the peak; renderer process 647–724 MB, at most 64 over its start; GPU process 144–152 MB (resident size only: the video hardware's own surfaces may not be in it) |
| Share lap… with video, two laps | the post at once; H.264, 1280 × 720, 26 MB, every 2nd frame of 59.94 fps (29.97), evenly 33.37 ms apart, 0 frames off the count; 0 source frames off at 5 places each |
| the cursor and the picture | by hand, the cursor's time inside the frame shown at 5 of 5 places, both laps; playing, within 0.01 of a clip frame over ~295 frames; 0 frames dropped in 10 s |
| after a reload, compare, delete | plays from OPFS; "Compare with my lap" in 49–52 ms, all 48 other valid laps offered, thirds and Δ consistent; the delete takes both files |
| Playwright WebKit | the files load. The report 144–170 ms first, 96–112 after (a download: WebKit has no save picker), 4 pictures, 13 sections, 0 requests; the summary 43 lines; 8 notes, 8 and 8 hovers. Long tasks cannot be measured there |

### What WEB-125 drove on the real recording

`node scripts/social-walk.mjs --profile DIR` (the social journey) and `node scripts/journey.mjs --features vertical` on the
owner's three chapters (4K HEVC, 59.94 fps), in headless Chrome 159. The Mac was at load 8 to 54 throughout, so **no
time measured here is in the budgets' table**, but for the side-by-side row: the others were taken again later, below. What does not
depend on the load:

| step | result |
|---|---|
| drop, library | 58 laps, 49 valid; one row however often it is dropped, with its 3 file links; reopened from its row with another recording open: all laps, a picture, 0 scans |
| a pass on Loop and Slow | 8 corners; round again at the same frame each time; 0 of 2,841 frames dropped; Slow at 0.25× |
| share: 4 laps and a session, with video | each clip 1280 × 720 at 29.97 fps, its length within 14 ms of the lap's; 201 clock samples, never back, both ends within 0.4 of a frame |
| Home's preview, a lap's page, Watch | 0 frames dropped; the clock at most 0.02 of a frame off the picture, over a lap's end and on from its start too |
| Learn, two videos and one | 8 corners round and round. The one that ends at the finish line went back to the start of the lap: fixed (`social-learn-line-corner`) |
| side by side | own laps: the row above; 16–23 frames dropped by the second video. Against a sample lap: whole, both at rest at the end, up to 83 dropped at rates up to 3.5×; how far apart they were was not measured |
| a clip cut short, then the recording reopened | said so, 0 bytes left, made again |
| goals, progress and the lists | a goal set, 6 laps in the progress, every page there |
| a lap file into a fresh browser | the video, the trace and the clock identical |
| vertical clip of a lap and of a corner (WEB-128) | H.264, 1080 × 1920 at 59.94 fps, 0 frames off the lap's; the clock read off the pixels within 1.3 ms of the frames' spacing, its last frame the lap's own time; 0 source frames off at 5 places each |
| delete everything | 0 of the user's clips left; a sample lap's own (4 MB) may stay |
| throughout | 0 page errors on the fixed build, 0 requests beyond the origin, page JS heap 4–10 MB |

**Its times**, taken again on 5b1a60e2 at load 3, nothing else running. Medians, with the slowest in brackets:

| step | time |
|---|---|
| drop → first lap, three chapters | 603 ms (612 of 5) |
| the library's row → its 49 laps | 31 ms (33 of 5) |
| Share → posted; its clip made | 8–26 ms; 4.5× real time |
| Home → first card with its picture; a card in sight → its video plays | 66 ms (72 of 5); 413 (430 of 5) |
| a lap opened from Home → its video's first frame | 43 ms (48 of 10) |
| Watch, press → the next lap's first frame | 60 ms (128 of 15) |
| Learn: opened; back at a corner's start | 87 and 151 ms; 26–34 (35 of 8) |
| the session's page; the analysis page | 13 ms (16 of 5); 62 |
| Me, Activity, a track; Records, Explore, goals, progress | 28–44 ms (46 of 5); 12–17 (30 of 5) |
| side by side, opened; two of the user's own laps apart | 39–44 ms; 0.25 frames (1.02 at p99, 1.44 at most) |
| a lap file with its video: saved; opened in a fresh browser | 118 ms; 368 |
| vertical clip, 1080 × 1920 at 59.94 fps: a lap; a corner | 3.38×; 3.21× real time, 0 source frames off at 5 places each |
| comparison video, laps of two of its chapters opened as two recordings (on c8903069) | 1.76×; 151 MB where 154 was said |
| the whole recording exported (WEB-180, agents at work beside it) | 59.2 min in 1,205 s, 2.95×: 212,787 frames, 0 off, 6.85 GB, 3,550.00 s; sound 2 ms off the picture; renderer 490 MB at most |

The walk's script and `journey.mjs` had fallen behind the page in four places (the laps left out are no rows of the table; a lap's line has a record
of its own; one's own lap says "my other lap"; the sheet's status line stays), so their first runs failed where the app did not.

Before WEB-141, side by side, the second video dropped 8 to 77 frames over a lap, the most against a sample lap, whose rates reach 3.5×
(WEB-141 found why on two synthetic clips of the same shape, 1280 × 720 at 29.97 fps and 33 MB a minute, 40 s a run, Chrome at 60 Hz). Between two
laps alike it was ours: the rate shook with how late each frame was told of, and 25–33 frames were lost; steadied, 7–14, the two as close as
before. How often the rate is set costs nothing: one that glides and is set at every refresh loses 2 of 600. Where the rate runs from 0.3× to 3.3× it is the screen:
103 of 1,417 frames come and go between two refreshes, and 148 are lost with no correction at all as with ours (143–151). The decoder keeps up: at a steady 4×, 7 of 1,206. The
walk stopped once at "Side by side": between two of the user's own laps, which open by themselves, that button was there
for a moment and gone before the press. It is no longer drawn then (`social-side-by-side`).

Closing Watch in mid-swipe threw on this walk as well; WEB-132 had fixed it by then, and `watch-closed-gliding` holds it.
### How near "Same place" is on the real recording (WEB-321)

Where the second lap's film really is level with the first was read from the pictures: nine of each lap fitted into one 3D scene, its size
taken from the GPS speed. 248 pairs of laps and places were tried; 93 gave an answer that its own cross-checks bore out, and only those count.

| the app against the pictures | median | 90 % within |
|---|---|---|
| all 93 | 2.1 m, 7 frames of 59.94 fps | 4.7 m, 18 frames |
| neighbouring laps (35) | 4 frames | 12 |
| laps 2 to 13 apart (23) | 8 frames | 17 |
| laps further apart (35) | 8 frames | 21 |

- **No side is favoured**: the mean is -0.1 m (-0.7 to 0.5, 5 to 95 %). By sixths of the lap the median goes from 4 to 10 frames, on 10 to 20
  pairs each. In metres it is much the same in slow and fast parts, and it does not follow the difference in speed (r 0.07).
- **It is the GPS, as far as this can tell.** Level by the GPS places alone is 2.4 m off at the median, and *across* the track, where no clock
  or matching comes in, the GPS differs from the pictures as much: 2.5 m. The app's stored times add under 0.3 of a frame in 95 % of pairs.
- **Nothing the app has does clearly better.** At the median: level on the map 2.4 m, on a smoothed map 2.7 or 3.6, by share of the distance
  2.7, by speed added up from the line 6.6. Lining up the gyro's turns 150 m either way gave 1.7 m, the best of nine settings, 0.4 better (0.2 to
  0.7). Not built: a small gain on one recording, and lining up turn-in hides who turns in earlier, which Compare is there to show.
- **How sure the measure is.** On made-up films with a planted offset it kept 26 of 66: 0.09 m off at the median, 19 within 0.25 m, but 5 over
  0.5 m and one 2.5 m. Not known: the error where the pictures gave no answer (155 of 248), and on any other recording or camera.

### Again on the real recording (WEB-325)

One recording, 41 clean laps, 8 corners; its clock is poor: 0, 10, 9 and 22 laps of clock 0 to 3. The yardstick is gates fixed on the map and
crossed by the receiver's raw fixes, in code of its own. The laps lie 2.2 m apart at the median and up to 7.6 m, so each lap is first moved as a
whole onto the best one; gates without that are 0.57 s off the app at p90, with it 0.12 s. The gates share the app's GPS: they are a second
reading, no truth.

**The line for an unusual pass** (WEB-306, #1355)

| | passes with a line, of 328 | usually quicker | usually slower | on laps |
|---|---|---|---|---|
| the 19 quickest others (before #1355) | 6 | 6 | 0 | 4 |
| all others, at this lap's pace (now) | 2 | 2 | 0 | 2 |

- Both are borne out by the moved gates, within 0.1 s; by the gates as they lie the way is the same, one of them much smaller.
- Of the 6 laps more than 2 % slower than the middle one, 4 are silent and 2 have one line each, not one in every corner.
- "Usually slower" never came. Here the limits are mostly 0.6 to 1.0 s: of passes set 0.6 s off the usual none is found, of 1.0 s 43 % (quicker)
  and 9 % (slower), of 1.5 s 97 and 100 %.

**A corner between two sessions made of its laps** (focus corners, the card's "Since then", the debrief: one calculation). Seconds are how far the
change shown is from the moved gates; "borne out": the same way and at least half as large.

| the laps split | corners | no figure, before → now | off: half / 90 % / worst, before | now | told and borne out, before | now |
|---|---|---|---|---|---|---|
| first and second half, either way | 16 | 16 → 16 | none | none | 0 | 0 |
| quarters, each against each | 96 | 48 → 32 | 0.09 / 0.36 / 0.74 | 0.02 / 0.08 / 0.22 | 13 of 25 | 15 of 15 |
| odd and even, either way | 16 | 16 → 0 | none | 0.03 / 0.06 / 0.06 | 0 | 0 |
| 40 random halves | 320 | 176 → 16 | 0.06 / 0.16 / 0.32 | 0.03 / 0.06 / 0.12 | 0 of 3 | 0 of 0 |

- **False alarms**: odd against even laps tell none in 16; 40 random halves none in 304 (3 of 144 before). The 40 share their laps, so they are
  not 40 independent trials.
- **Two faults, both shown on synthetic truth and repaired.** A usual pass was the middle of the laps the analysis finds within 3 m of its best
  lap, here at times 3 of 9; now every lap is laid on the earlier best lap as Compare does it. And two sessions were taken for two layouts where
  their *best* laps differed by over 2 % in length; one lap's length is off by up to 4 % by poor GPS, so the middle clean lap is asked now, with
  the same 2 %. Synthetic, poorest GPS, 105 corners: refused 15 → 0, 90 % within 0.135 → 0.098 s.
- **Still no figure**: all 16 of the halves and 32 of the quarters' for the length (the middle laps of the halves are 2.2 % apart, of one track);
  of the random halves 8 for that and 8 because the edge has no match on the later best lap.
- With the length rule off, the halves are off by 0.02 / 0.09 / 0.14 s, by shares of the lap as before #1354 by 0.28 / 0.51 / 0.54, and none of the 16 is told.
- **A corner picked in Compare** (the best lap of then against the best of now) was not changed: halves 1 told of 8, quarters 7 of 48, odd and even 0
  of 8, all 8 borne out; 0.04 / 0.17 / 0.23 s off on the quarters.

**Asked again with the road's rule (WEB-328).** WEB-326 took the 2 % away and asks the road at the corner and up to it instead
([compare.md §9.6](../web/docs/next/compare.md)). The same recording, the same splits and moved gates, both rules by one new probe. By the old rule it refuses
and tells what the table above has, but for other draws of the random halves; its errors differ from that table's by up to 0.05 s, as the gates' code is written anew.

| the laps split | corners | no figure, before → now | off: half / 90 % / worst, before | now | told and borne out, before → now | told where the gates say level |
|---|---|---|---|---|---|---|
| first and second half, either way | 16 | 16 → 0 | none | 0.02 / 0.10 / 0.15 | none → 0 of 0 | 0 |
| quarters, each against each | 96 | 32 → 20 | 0.02 / 0.05 / 0.17 | 0.02 / 0.08 / 0.17 | 15 of 15 → 15 of 15 | 0 |
| odd and even, either way | 16 | 0 → 0 | 0.03 / 0.10 / 0.11 | the same | 0 of 0 → 0 of 0 | 0 |
| 40 random halves | 320 | 6 → 6 | 0.02 / 0.06 / 0.15 | the same | 0 of 0 → 0 of 0 | 0 |

- **Why there is none**: before, all 48 for the length; now all 20 for the road; the 6 of the random halves are an edge without a match, either way.
- **The 20**: 14 for the speed alone, 3 for the heading alone, 3 for both, none for how far to the side. Each time one or two places of the 5 m steps are past a limit:
  the speed by just over 1.28 to 1.38 times (limit 1.28), the heading by 12.7 to 13.3° (12). It is one road, so all 20 are refused wrongly.
- **What that costs**: 15 of the 20 lie between quarters where the gates see a change past the limit. With a figure, 12 would be past it, 11 of them borne out; the 20 would be off by
  0.05 / 0.11 / 0.17 s. In the 76 that have a figure the gates see 22 such changes, and 15 are told.
- 14 corners of the quarters have a figure that had none, 2 lost theirs. No limit was moved for it: it is one recording, and the same limits keep other layouts out.

**Unknown**: a true second session on another day; any other track, camera or sky; the true time of a corner.

## Open owner decisions

- **Deploy.** WEB-26 waits for him to authorize Cloudflare. The address default is `*.pages.dev`,
  a default applied 2026-12-19 (WEB-2). The brief's done criteria need it, together with a run
  of the journey on the production URL in Chrome and real Safari, cold and warm, with a screen
  recording. Real Safari also needs him to allow remote automation (WEB-PLAN §7).
- **Real sharing.** WEB-1 says no recording, telemetry or user data ever leaves the machine. Sharing
  laps with other people needs him to lift that for the laps a user chooses to share. No agent may
  decide it (WEB-98.5). What else he alone can settle before a backend is built (who may sign in, how long
  things are kept, whose time counts as a record, sound in clips) is listed in
  [BACKEND.md](../web/docs/social/BACKEND.md).
- **Which page opens first.** Home with the drop screen as a band at its top, a default (WEB-102.1). It
  left the critical path 32 B smaller (7,603 to 7,571), and the drop's acknowledgement paints in 4.6 ms, not
  3.4 (#1066).
- **The "+10 % with compare on" lap-click bound.** Chrome drops the page to the video's frame
  rate while two videos play, and a bare page with no app code shows the same doubling (#1004).
  #1004 offers three options: keep +10 % and accept that Chrome breaks it at ≤ 30 fps; restate it
  in display frames; or hold it on 59.94 fps footage, where the doubling is absent (78 against
  77 ms on the real recording). Until he decides, the line is printed and not gated.
- **Whether a 296 ms reference pick without a hover is acceptable** against 300 ms (#1017).
- **The seek bar itself.** The web player had no way to seek outside a lap, and the quality bar
  needed an axis. The orchestrator added the bar first: WEB-83.1, a default applied 2026-12-21, not
  an owner ruling. Its range, steps, the clock's width and what it leaves out (WEB-83.2 to WEB-83.4,
  WEB-84.1, WEB-85.1 to WEB-85.5) are defaults too.
- **The defaults applied for him** (WEB-2 to WEB-8, and the rows WEB-54.1 to WEB-151.4). Each is a default
  applied between 2026-12-19 and 2026-12-23, not a ruling, and is his to confirm or overturn.

He has said that accounts and real sharing will be asked for later. Until he lifts "nothing leaves the
machine", nothing is built that talks to a network but the developers' server on 127.0.0.1. What makes the step
smaller is there: one interface (`web/src/social/contracts.ts`) chosen in one line (`api.ts`), a suite that holds any
implementation to it, and [BACKEND.md](../web/docs/social/BACKEND.md), which lists what a backend owes and, since
WEB-146, what trying one showed.

## Premises that turned out to be wrong

These are the ones that changed a design or a number. Each PR lists its own.

**About the desktop it copies**

- The desktop's default Δ uses the corner-anchored warp, not the plain distance Δ (#975).
- In compare, the desktop's charts show both laps' Δ to the best, not Δ against the reference
  (#987). Its pane sync runs from where the pair last showed the same place (#993).
- The desktop's Stats page has no tabs, and PACE and DATA TRUST are tiles and a card, not tables
  (#991, #997). Quickest passes is on its Corners tab, not on the Stats page (#1014).
- The desktop never places sector lines by itself, and it does not time sectors with the core's
  crossings (#1003).
- The desktop cuts a lap's g by the telemetry window. PER LAP matched on the real recording only
  because no peak sat within the 0.43 s lag of the line (#1020).
- The desktop's charts do not follow the selected lap (#1021). Its line mode is not remembered
  (#1011).
- The Entry·Apex·Exit thirds did not need the brake channels (#982). The channels read GPS speed,
  not ACCL (#982).
- The DATA TRUST card has one tooltip, its paragraphs joined, not one per row (#1032). The best and
  median lap, moving and on-track tiles have no tooltip unless dashed (#1034). A refreshed MOMENTS
  heading carries no Jump clause (#1036). The CORNERS and Quickest name cells carry a direction
  hover that the builder list missed; the gate found it (#1037).
- The desktop never hides the quality bar, even on an all-good recording (#1041).
- "The desktop's report" is two: a copied text summary and an HTML page (#1050). In the page, only
  the map and the chart are grabs of widgets; the lap card and the lap strip are painted on their own
  (#1055).
- A slow lap is judged against the median clean lap, not the best, and the reason given is only ever
  a corner (#1053). The finder's "next ›" scrolls and outlines; it selects nothing (#1061).
- The lap ruler brackets the lap the playhead is in, not the selected lap; a click on it seeks and
  selects nothing; invalid laps are not on it. The frame step works during play too, and the marks
  band shows the driver's own marks and derived data marks, not best-lap or coaching moments
  (#1045).

**About the numbers**

- "First lap < 1 s for every recording": the plan gives a single 4 GB chapter 3 s. This showed up
  only when CI at 4× measured 1,001–1,010 ms (#971).
- The Chrome lap-click penalty with compare on is not the page's work. It is Chrome's 30 Hz, and it
  is absent at 59.94 fps (#1004).
- The growing scan worker does not cost the first lap. It costs about 4 ms of 632 ms (#1015).
- The first reference pick's cost is the decode, not the lazy chunk (#1012).
- WebKit does not drop frames in dual play. Its counter reports ~11 % even with one video (#1001).
- The g-meter's 1e-9 g tolerance does not hold on a long real recording, which reached 1.06e-9 g
  (#990).
- "The late message slowed after twelve packages": pass 8's own build, run beside today's on the
  same machine, is as slow. The new worker pieces cost about 20–30 ms of its ~500 ms (WEB-81).
- PER LAP on the real recording has 49 rows, one per valid lap, not ~58 (WEB-81).
- The hover's "worst DOP 1.0" against the desktop's "1.1": the web read the DOP as float32. The
  DATA TRUST oracle could not see it, because its verdict reads only classes (#1041).
- "Within one frame" measured against VideoSync's `frameDt`, a 24 fps guess until playback measures
  the step, allowed three 59.94 fps frames; `aria-valuemax` is rounded up to a whole second. The
  journey now holds to 1/59.94 s and the true end (#1043).
- "One mismatch" on the real recording's card map was two, both desktop choices that rest on rounding
  noise (#1059).
- The tile prose (~12 KB, 6.4 KB gz) did not fit the first hover chunk, nor the six tables'
  builders (2.6 KB gz) the third: each became its own chunk (#1034, #1037).

**About the platform**

- Chrome cannot throttle a worker over CDP, so the 4× figures slow the page only (#971).
- Cloudflare Pages redirects `/index.html`, so the service worker caches the scope URL (#967).
- `fs.openAsBlob` is not a faithful `File` above 4 GiB. A source switch lost a frame at 59.94 fps
  (#976).
- Native float maths uses fused multiply-add on arm64. The demux and the g grid emulate `fma` to
  stay bit-exact (#966, #988).
- A new preact hook in `Stats.tsx` grows `boot.js` (+13 B gz), because preact lives in boot (#1032).
  `boot.js` cannot be held to the byte while a lazy chunk changes: it carries their hashed names
  (#1036).
- Chrome refused the encoder for two stacked 1080p panes: the H.264 level was picked from the pixel
  rate alone, and the frame size counts too (#1058).
- The first save of the report held the page 0.2–0.5 s on a cold GPU readback. Its canvases are now
  drawn in memory (#1057).
- The web player had no scrubber to draw the quality bar under (#1039, #1041).
- Importing the corner code into the social pages was not free: its shared modules moved into `boot.js`
  and put it over its ceiling, so it runs in a small worker (#1075).
- A `<select>` always on Home made Chrome lay the page out once more at a drop, +0.6 ms to the
  acknowledgement's paint. The filters are there once asked for (#1071).
- Chrome on Linux scrolls nothing for DevTools' touches: the feed's budget had never scrolled there (#1089).
- Playwright's ordinary WebKit contexts are private windows, with no private file system (#1094).
- Back was slow for sizing and drawing canvases, not for reading the store or decoding pictures (#1105).
- Full-range video is not WebKit's alone: Chrome writes it too when it encodes in software (#1101).

**About the process**

- Two PRs that merge without a textual conflict are not thereby compatible: the synthetic gates
  cannot see the `--real` path (#1009).
- An edge case that passes locally may not run on CI, where the desktop cannot be imported
  (#1027). A fixture cut on one machine is not proven machine-independent either (#1024).
- The drop-during-export line was checked, but nothing checked that the drop then opened (#1025).
- The lap ruler shipped with its ms range read as seconds. At 1× the next resize hid it; only the 4×
  run, where no resize followed, found it (#1045).
- The `social-video` failure on CI was not a clip that finished too fast: the step pressed Share before the
  tracks had loaded and never reached a clip (#1074). The 360 px overflow CI found was not a flake
  either: the table overflowed its panel on the Mac too (#1066).
- "Most of the loss is in two corners" is often untrue of the sample laps: a class slower, they lose
  about half on the straights (#1075).
- The `stats-hovers` flake was not a race in the test: the runs that passed were the lucky ones
  (#1051).
- None of the synthetic sessions reaches every hover branch (more than one stint, an off-line or gap
  lap, a lap timed as measured): those are seeded through the real widgets (#1036, #1037).
