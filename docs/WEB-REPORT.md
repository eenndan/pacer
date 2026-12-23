# Pacer on the web — the status report (WEB-75, 2026-12-20; brought up to date by WEB-86, WEB-99 and WEB-101, 2026-12-21, and by WEB-110, 2026-12-22)

What the browser rebuild (`web/`, owner ruling WEB-1 in [DECISIONS.md](DECISIONS.md)) has
delivered against its brief, from the merged pull requests, [WEB-PLAN.md](WEB-PLAN.md),
`web/budgets.json` and the `changes/web-*.md` fragments. Every figure names its pull request or
file. Figures from the owner's recording are counts, differences and timings only.

## Verdict

The journey works end to end in Chrome on a local production build. You open the page, drop a
GoPro recording, see the laps and the fastest lap, play it synced, seek anywhere in it, export it
with its overlay and reopen it the next day. Every journey budget passes at the median in Chrome 159
on the dev Mac, on the synthetic recordings and on the owner's 24 GB three-chapter recording: drop →
first lap took 626 ms median (657 max of 7) on the real recording in the latest pass (WEB-101),
against 1 s. Beyond the MVP, the desktop's analysis is ported and held string-equal to the
desktop. That covers corners, Δ to best, the ideal lap and coaching, the channels, compare with a
second video pane, the g-meter, the whole Stats page with a complete DATA TRUST card and its hovers
(all but three kinds), sectors, the map's line modes, a seek bar with the GPS quality bar under
it and the lap ruler on it, and the slow-lap notes. Both of the desktop's reports are there, the
copied stats summary and the saved HTML session report, and so is the comparison video. The brief's
done criteria are **not met**. Deploy (WEB-26, Cloudflare Pages) was deferred by the owner, so there
is no production URL. Everything was measured on `vite preview` over loopback. "Safari" means
Playwright's WebKit build, never real Safari, and there is no screen recording. One budget line,
"+10 % with compare on", fails in Chrome on ≤ 30 fps footage, and whether to keep it is the owner's
call. Batches 1–23 are on `main`, #1072 (WEB-105 to WEB-108) the last. Beside the analysis there is now
a social front end, local only: Home is the first screen, with lap, track, driver, records and Activity
pages, and "Share lap…" with its video. It has no backend and no accounts, and nothing leaves the
machine.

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
  2.9–6.9× on both builds (#1058), against the 6.75× in the table.

### Bundle sizes

**Since the table** (gzipped bytes, from the pull requests): `boot.js` 22,025 on the batch 23 head, under
its 22,300 (#1072), and the critical path unchanged by batch 23 with the chunks' hashed names masked
(#1072). The social pages are lazy chunks, none fetched before the drop screen is interactive. After
WEB-107 (#1075): `ui.js` 17,353, `SocialApp.js` 11,041 (1.4 % under its ceiling, the next to run out),
`ui.css` 5,054, `corners.worker.js` 7,820, `Study.js` 3,501, `SideBySide.js` 3,084, `Corners.js` 2,669,
`nav.js` 2,455. WEB-106 took `scan.worker.js` from 75,048 to 75,412 and `sessions.js` from 1,838 to 2,084
(#1073, counted with `gzip -9`).

The table itself is WEB-99's. Bytes, from a fresh `npm ci`, `npm run build` and `npm run size` on `web/main` at ebcd908e (Node
22.20.0, the major version CI uses). They are gzipped as `scripts/size.mjs` does it (Node's zlib,
level 9), against the ceilings in `web/budgets.json`. `npm run size` exits 0. It prints KiB labelled
"KB", so the bytes here come from the same calculation, unrounded. The chunks closest to their
ceilings, by share, then the ones new since WEB-86 and two others:

| file | bytes gz | ceiling | left | |
|---|---|---|---|---|
| critical path (`index.html` 3,435 + the entry chunk 4,107) | 7,542 | 51,200 | 43,658 | |
| `lapRuler.js` | 3,037 | 3,050 | 13 | the tightest |
| `boot.css` | 4,607 | 4,650 | 43 | |
| `Stats.js` | 6,911 | 7,000 | 89 | |
| `scan.worker.js` | 75,455 | 76,900 | 1,445 | |
| `boot.js` | 21,822 | 22,300 | 478 | |
| `StatsHovers.js` | 9,397 | 9,750 | 353 | |
| `ExportPanel.js` | 3,174 | 3,300 | 126 | |
| `report.js` | 5,878 | 6,250 | 372 | new: the copied summary, and builders the HTML report shares (#1050, #1057) |
| `reportPaint.js` | 24,002 | 27,600 | 3,598 | new: the HTML report, fetched on its click (#1057) |
| `mapLineModes.js` | 3,638 | 4,300 | 662 | new: split out of `MapLine.js`, so the Line control loads two files (#1057) |
| `MapLine.js` | 2,178 | 6,400 | 4,222 | its ceiling was not lowered after the split |
| `LapNotes.js` | 2,033 | 2,400 | 367 | new: the slow laps' hovers, footer and cue click (#1061) |
| `export.worker.js` | 80,179 | 87,250 | 7,071 | |

**The pull requests do not all count bytes the same way.** #1061 gives `boot.css` as 4,636 B, 14
under its ceiling. The same file here is 4,636 B from `gzip -9 file`, whose header carries the file's
name, 4,618 B without the name, and 4,607 B by the gate. #1061's `LapNotes.js` (2,051) and
`scan.worker.js` (75,048) are reproduced the same way. So the room the gate sees is 43 B, not 14.
The scan worker reads 74,239 B in #1053 (Node's zlib) and 73,793 B on the base of #1055, the next
package; its growth is best read inside one pull request, not across them.

## Merged pull requests, by wave and batch

As of 2026-12-22: packages merged one PR each into `web/main`, 100 PRs (66 through batch 12, 34
since). Batches merged `web/main` into `main`: 23 merged, #1072 the last.
#952 went to `main` directly, and #951 is open. That is 125 pull requests, #951 to #1075. (The first
edition's "78" counted the 66 packages and 12 batches only.) Waves 1–3 are the plan's (§6). Batches 1–5 carry no "Web batch" number in their
titles, and the numbering here is by merge order.

**Batch 1, #963: the MVP journey** (waves 1–3; plus #952, WEB-1: the plan, the ruling and its defaults)

| PR | package |
|---|---|
| #953 | WEB-10 scaffold: drop screen, perf marks, contracts |
| #954 | WEB-11 the C++ lap core as WebAssembly |
| #957 | WEB-12 MP4 + GPMF demux in TypeScript |
| #958 | WEB-13 the lap pipeline in TypeScript |
| #955 | WEB-14 session view: store, summary strip, lap table |
| #956 | WEB-15 track map and speed chart on Canvas 2D |
| #961 | WEB-16 synced video: media clock, lap seek, frame callback |
| #960 | WEB-17 export: overlay worker, mediabunny, Quick clip |
| #959 | WEB-18a drop → laps: scan worker, map and chart wired |
| #962 | WEB-18b the whole journey: video and export wired |
| #965 | WEB-20 sessions and PBs kept: the Recent list |
| #967 | WEB-21 service worker: warm and offline start |
| #968 | WEB-22 Try the demo |
| #969 | WEB-23 capability probe and the 720p proxy |
| #971 | WEB-24 the journey's budgets as a gate |
| #964 | WEB-25 the parity gates in web CI |
| #970 | WEB-27 the look: one visual system, phone-width layout |
| #966 | WEB-28 the GPS-to-video lag, measured from the gyro |
| #972 | format the web C++ sources (fmt-check) |
| #973 | web plan status, measured budgets, the changelog fragment |

**Batch 2, #978: corners, Δ, coaching, first real footage, the verifier's fixes** (wave 4 from here on)

| PR | package |
|---|---|
| #974 | WEB-30 corners and the clean-lap corridor |
| #975 | WEB-31 Δ to the best lap |
| #979 | WEB-32 the ideal lap and the coaching lines |
| #976 | WEB-40 first run on real footage |
| #977 | WEB-41 the verifier's 14 defects, a CSP |
| #980 | WEB-42 small fixes (page errors fail the edge run, WebKit first frame, Quick clip label) |
| #981 | lint: one import block in the oracle dump |

**Batch 3, #983:** #982 WEB-33 brake and coast channels, and the coaching reasons.

**Batch 4, #986:** #985 WEB-34 the braking-direction test (numpy's PCG64 reproduced); #984 WEB-43
coaching and channels on real footage.

**Batch 5, #989:** #987 WEB-35 compare, any lap against any other; #988 WEB-36 the g-meter and the
Stats tables.

**Batch 6, #992**

| PR | package |
|---|---|
| #993 | WEB-37 compare: the second video pane |
| #991 | WEB-38 the rest of the Stats tables, three real-recording fixes |
| #994 | WEB-39 the export/drop race, COASTING and STRAIGHTS |
| #990 | WEB-44 compare, g-meter and Stats on real footage |
| #995 | WEB-45 the video pane and Stats on real footage |
| #998 | WEB-46 compare pane B's paused-seek races |
| #997 | WEB-47 Stats PACE and DATA TRUST tabs |
| #996 | WEB-48 the missing-chapter line from chapter 2; Quick clip label |

**Batch 7, #1002:** #1001 WEB-49 compare pane B in WebKit; #999 WEB-50 fifth real-recording pass;
#1000 WEB-51 the CORNERS and STRAIGHTS notes.

**Batch 8, #1006:** #1004 WEB-52 a lap click with a reference, and Chrome's 30 Hz traced; #1003
WEB-53 sector timing, SECTORS and SPLITS; #1005 WEB-54 sector lines on the map, kept per recording.

**Batch 9, #1010:** #1007 WEB-55 S columns, chart guides, line drag, undo; #1008 WEB-56 sixth
real-footage pass; #1009 WEB-57 the real oracle carries the S cells and guides.

**Batch 10, #1017**

| PR | package |
|---|---|
| #1012 | WEB-58 pane B made before layout, and ahead of the pick on a "vs" hint |
| #1011 | WEB-59 the map's line modes: Speed, Off, Δ, Δ rate, Pedal |
| #1013 | WEB-60 the Grip (est) and Elevation line modes |
| #1014 | WEB-61 Quickest passes and the CORNERS BY LAP note |
| #1016 | WEB-62 pane B aims where pane A is going |
| #1015 | WEB-63 seventh real-footage pass |

**Batch 11, #1022**

| PR | package |
|---|---|
| #1019 | WEB-64 the SESSION, SPEED · G and DRIVING tiles |
| #1018 | WEB-65 Stints, Moments and Ideal lap |
| #1020 | WEB-66 one exact Python rounding; PER LAP's g window |
| #1021 | WEB-67 the PACE sparkline, DISTRIBUTIONS, friction circle |
| #1023 | WEB-68 GPS timing quality, DATA TRUST Timing, no-laps prose |
| #1025 | WEB-69 eighth real-footage pass; a drop during export held |
| #1024 | WEB-70 the tiles fixture runs in UTC |
| #1026 | WEB-71 GPS quality over time, Video sync, partial-GPS clauses |
| #1027 | WEB-72 the no-laps edge case without the desktop |

**Batch 12, #1030** (merged 2026-12-20, every check green, both journey runs included):
#1028 WEB-74, which skips an unreadable chapter and adds DATA TRUST's Break in series and Chapter
not read; and #1029 WEB-73, the Rotation cross-check.

**Batch 13, #1035** (merged 2026-12-20)

| PR | package |
|---|---|
| #1031 | WEB-75 this status report; WEB-PLAN's package tables carry their PRs |
| #1032 | WEB-76 the Stats page's hovers: the mechanism, DATA TRUST, the tables' explanations |
| #1033 | WEB-78 the status report says batch 12 merged |
| #1034 | WEB-77 the tiles' and charts' hovers |

**Batch 14, #1038** (merged 2026-12-21): #1036 WEB-79, per-cell hovers for PER LAP, CORNERS BY LAP,
STINTS, IDEAL LAP and MOMENTS; #1037 WEB-80, the rest of the per-cell hovers (SECTORS, SPLITS,
CORNERS, BRAKING, STRAIGHTS, Quickest passes).

**Batch 15, #1042** (merged 2026-12-21)

| PR | package |
|---|---|
| #1039 | WEB-83 a whole-session seek bar on the player |
| #1040 | WEB-81 ninth real-footage pass; three Stats-hover fixes |
| #1041 | WEB-82 the GPS quality bar under the seek bar |

**Batch 16, #1044** (merged 2026-12-21): #1043 WEB-84, the seek bar and the quality bar on the real
recording; the clock no longer resizes the bar.

**Batch 17, #1046** (merged 2026-12-21, every check green, both journey runs included): #1045 WEB-85, the lap ruler on the seek bar
and the ⌥⇧←/→ frame step.

**Batch 18, #1049** (merged 2026-12-21): #1047 WEB-86, this report up to batch 17; #1048 WEB-87, the
lap ruler and the frame step on the real recording.

**Batch 19, #1052** (merged 2026-12-21): #1050 WEB-88, Copy stats summary; #1051 WEB-89, a keyboard
focus's Stats tooltip no longer vanishes.

**Batch 20, #1054** (merged 2026-12-21): #1053 WEB-90, the slow-lap notes on the lap ruler and the
lap table.

**Batch 21, #1064** (merged 2026-12-21)

| PR | package |
|---|---|
| #1055 | WEB-91 the HTML session report's text sections |
| #1056 | WEB-92 the report's lap card and lap strip |
| #1057 | WEB-93 Save session report…, whole |
| #1059 | WEB-94 the card map's corner names |
| #1060 | WEB-95 the report's rare text branches |
| #1058 | WEB-97 the comparison video |
| #1061 | WEB-96 the slow-lap table: trust lines, the Time cell's note, the finder footer, the cue click |
| #1063 | WEB-99 this report up to WEB-97 |

**Batch 22, #1066** (merged 2026-12-22): the social front end, local only

| PR | package |
|---|---|
| #1062 | WEB-98 the data contract, the local answer with sample content, feed, lap, track and driver pages, Share lap… |
| #1065 | WEB-100 video on a shared lap, compare with the open recording, Following, Tracks, direct links |
| #1067 | WEB-102 Home as the first screen, a shared lap in the analysis views, the lap records |
| #1068 | WEB-101 the newer features driven on the real recording |
| #1069 | WEB-103 the lap page's table of thirds fits 360 px in any system font |
| #1070 | WEB-104 the wide-font check accepts CI's font |

**Batch 23, #1072** (merged 2026-12-22): the social front end, third round

| PR | package |
|---|---|
| #1071 | WEB-105 two laps' videos side by side, filters and search, Activity, mph |
| #1073 | WEB-106 mph in the Stats tables, hovers, coaching and the report |
| #1074 | WEB-108 the social edge cases wait for the share sheet's tracks (tests only) |
| #1075 | WEB-107 where the time goes: corners, pinned comments, saved laps |

Not merged: #951, the Phase 1 spikes, kept open as a reference (WEB-PLAN §2). No package used the
ids WEB-19, WEB-26 (deploy, deferred) or WEB-29.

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
| playing a pass: a Quickest passes row or a slow lap's cue plays it, the chart and the map framed on it, with Loop, Slow, the desktop's status lines, the speed ladder and the N walk over the Δ losses. 287 clips within 4.7e-11 s, 60 framings within 9.6e-10 m, 85 stops of the walk in order, 476 strings equal; the edge case `play-pass` measures the loop (back within a frame of the pass's end) and Slow (0.25× by the clock) | WEB-113.1 to .7 |
| the marks band over the seek bar with the marks Pacer finds, its hover and the , / . jumps: 18 cases string- and pixel-equal | WEB-113.20 to .24 |
| the comparison video's layouts, resolutions and qualities; the report map's chequered start/finish mark; NEW PB on the lap card | WEB-113.10 to .19 |
| the selected lap's corners (the desktop's Corners ▸ "Lap N") as a Stats tab: 9,184 cells with their colours and hovers equal, in km/h and mph; the corner walk ⌥←/→: 2,262 steps land on or say the same; the lap times CSV: 14 files byte-equal | WEB-150.2, .3, .5 |
| playback into the next lap takes the chart, the map and the table along; ← and → move the video from anywhere on the page: edge case `follow-lap`, not a parity check | WEB-150.1, .4 |
| every corner under "Where the time is", with the reason for each not ranked | WEB-150.7 |
| the analysis in mph: tables, tiles, hovers, coaching, the summary, the report and its pictures: 5 sessions and the seeded cases, 528 texts and 487 figures of the speed distribution equal to the desktop's mph mode, and no other text changes | WEB-106.x |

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
| where the time goes: a corner table whose rows and straights are the lap's Δ to the millisecond on all 60 sample laps (502 corners), and one sentence over it; comments pinned to a place; saved laps | #1075 (WEB-107.x) |
| the contract as a test: `npm run contract` | WEB-110 |
| who sees a lap, enforced in every list and address; mute, block, report; Privacy on Me; a retry makes no second lap | WEB-111 |
| a track's leaderboard by class, conditions and period; the best of everyone, whose parts are its time to the millisecond in all 16 classes and tracks; two drivers head to head; Explore | WEB-112 |
| a driver's progress by track and class, the parts of the best lap against the first adding up to it; goals, with the gap left and the corners with the most of it; up to five rivals, private | WEB-119 |
| clubs, with a leaderboard per track and class; challenges at a track, in a class, for a time, whose standings follow every lap shared, hidden or edited; nobody runs a club yet | WEB-126 |

**Deferred** (not built; each is a default applied or a "not done" in a PR, not an owner ruling,
unless it says so):

| what | where recorded |
|---|---|
| deploy to Cloudflare Pages, a preview per PR, the production URL | WEB-26; deferred by the owner (WEB-PLAN §9; no DECISIONS row) |
| the lap table's S-cell hovers and the right-click "Inspect this number" (the lap table is in `boot.js`) | WEB-80.3, WEB-55.2 |
| the CORNERS phase tile and so its hover (the tile is not on the web page) | WEB-80.4 |
| Quickest passes' not-counted and legend hovers (not cells) | WEB-61.4; #1037, #1038 "Known, not fixed" |
| the timing quality's `detail()` as the lap-table and footer hovers, the map banner's `summary()`. Since WEB-96 a noted slow lap's hover does carry `detail()` on a degraded clock | WEB-68.3, WEB-96.1 |
| Quickest passes' "Every lap" strip, ⌘K rows, right-click menu; "playing" and "looping" in its Level cell | WEB-61.4, WEB-61.3 |
| the driver's own marks: B, the Marks page and its store | WEB-85.4, WEB-113.20 |
| the chart's datum cursor (D) and window statistics, its ideal-Δ overlay, a time axis; panning and zooming the charts or the map by hand; dragging the marker on the map | WEB-113's inventory; WEB-113.6 |
| compare at a corner and its loop in both videos | WEB-113.4 |
| the lap channels CSV; exporting a pass with its run-up, all laps or the whole session | WEB-150.6; WEB-97.3 |
| in the lap table while the timing is provisional: the desktop drops the ★, "best" and the red gaps; sorting, the gap bar and the strip of excluded laps with their reasons | found by WEB-150 |
| the live brake points (▼) on the map and chart, gain and loss shading on the Δ chart, more than two laps on the charts, the g-meter over the full-screen video, the grip envelope | found by WEB-150 |
| the video full screen (F) and its live readout (I); a lap race (R); several laps selected at once; ⌘K | WEB-113's inventory |
| of the slow-lap finder: the ↓ key walking on from the landed row, the ⌘K command | WEB-96.2 |
| of the comparison video: the "This pass" scope, laps from two recordings, the size-and-time line | WEB-97.3, WEB-113.11 |
| of the report's map and chart: the speed range widened for a legend inside the plot, the two panes' x axes up to ~11 m out of line, the desktop's label placement | WEB-93.2 |
| the seek bar's wheel (on a page it would trap the page's scroll) | WEB-85.5 |
| the colour-blind palette | WEB-59.5, WEB-61.5 |
| "Snap to track" for sector handles; redo | WEB-55.4, WEB-54.8 |
| a start/finish line drag | WEB-73.2 (the web has none) |
| the lap ⚠ sentence for an unread chapter, the chapter chip | #1030 "Known, not fixed" |
| delta bar and g-meter in the export overlay | WEB-4 |
| the focus loop, other sessions' history, race-day features | #979 |
| video in the demo (a drawn view stands in) and the demo's export | WEB-PLAN §9 |
| phones | WEB-1 ("Phones come later") |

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

## Risks

- **Real Safari, real Firefox, a real phone.** Still not run (WEB-123: the dev Mac has no Xcode, so no
  iOS Simulator; WebKit with an iPhone's window and Chrome with an Android's were walked by touch).
  Only Playwright's WebKit and Firefox builds have
  run the journey, and only Chrome with phone emulation for the narrow layout (#970). In WebKit,
  two 4K HEVC streams drop frames after ~2.4 s of dual play, and pane B falls back to stills. WebKit
  has no proxy (WEB-PLAN §9).
- **The production host is untested.** The COOP/COEP headers (`web/public/_headers`) and the
  service worker's handling of Pages' `/index.html` redirect (#967) have never run on Cloudflare.
- **The reference pick without a hover has no margin.** On 4K footage it takes up to 296 ms
  against 300 ms (#1017), because the decoder works forward from the last keyframe.
- **WebKit's first lap on the real recording** went over 1 s at its max (1,059 ms), under heavy
  load (#1025).
- **CI cannot see the real path.** The real-recording oracle (`--real`) and `journey.mjs`'s real
  runs never run in CI. Two PRs that merged cleanly broke the oracle together once (#1009).
  `dump_oracle.py --real` still cannot dump a recording with a cut chapter (its reader raises on
  it), so the skipped-chapter DATA TRUST rows were compared with the desktop's `Session.load` by
  hand and the skipped-chapter seek bar against the web's own model only (#1040, #1044).
- **Bugs that only real data showed.** Every synthetic gate passed four bugs that passes 9 and
  WEB-84 found on the real recording: Escape left a mouse-rest tooltip up unless the focus was in
  the panel, a tap on a cell swapped its words for the table's, tall tooltips at 360 px could not be
  scrolled to their end (#1040), and past 10 minutes the lap clock gained a digit and narrowed the
  seek bar, so a press missed the pointer by ~3 % and a drag ended 60 s off (#1043). That one was on
  `main` for one batch (#1042 to #1044). The lesson: a synthetic gate proves only the shapes its
  recordings and scripts have. No synthetic recording ran past 10 minutes, and the hover edge case
  never tapped a cell. The guards now: the `stats-hovers` edge case's five new checks and the
  `seek-clock` edge case on a 13-lap synthetic recording past 10 minutes, each failing on the
  unfixed build (#1040, #1043); the quality bar and the lap ruler in the `--real` oracle (#1043,
  #1045); `journey.mjs --hovers`, `--tab-open`, `--late-profile`, `--unread` and `--seek` for the next
  pass. All of these but the edge cases are manual. The lap ruler and the frame step ran in a
  browser on the real recording in WEB-87 (#1048); its bracket never shows there (a lap is narrower
  than the bracket needs at any bar width the layout allows), so the bracket was checked on a
  forced-wide bar only.
- **Rare flakes.** The WebKit compare-pane repeat failed once in 55 runs and has not been reproduced
  since (#1017). `seek-ruler` failed once, on one long task in 20 s of play, in a run with a
  numpy-only Python, and passed in the final runs (#1057). `stats-hovers` looked like a flake too,
  26 of 30 runs, but it was a product bug: a keyboard focus's tooltip was hidden 3 ms after it was
  shown. It is fixed, and passes 100 of 100 (#1051).
- **The scan worker keeps growing**, from 11.9 KB gz at WEB-18a (#959) to 75,455 B gz now, against
  a ceiling of 76,900 B (`budgets.json`): 98 % of it, with 1,445 B left. Its ceiling has been raised
  by each large port, and the next one will need another raise. It costs ~4 ms of a ~630 ms first
  lap on real footage (#1015), 18 ms in WEB-81's run (#1040).
- **Several chunks have almost no room.** `lapRuler.js` has 13 B left, `boot.css` 43 (#1061 says 14:
  see "Bundle sizes"), `Stats.js` 89 and `ExportPanel.js` 126. The next change to any of them will
  probably need its ceiling raised, or a chunk of its own.
- **The lazy chunks multiply.** `budgets.json` has 28 chunk rows: `boot.js`, `boot.css`, three
  workers and 23 other chunks. Four are new since WEB-86: `report.js`, `reportPaint.js`,
  `mapLineModes.js` and `LapNotes.js`. A cell hover can wait on `StatsHovers.js` and then a cell
  chunk, fetched one after the other: 1 ms each over loopback (#1040), not measured over a network
  because there is no production host.
- **A session cached before a build lacks what the build added.** One stored before WEB-93 does not
  offer Save session report… (WEB-93.1), and one stored before WEB-96 has no trust lines and a cue
  click that is only the row's own (WEB-96.1). Scanning the recording again brings them.
- **The proxy needs OPFS quota**, which a private window may not grant (#976).

## What only the owner's footage or hardware can confirm

Checked against the PRs. None of these has been run. Pass 9 and WEB-84 removed two items: the
seek bar and the quality bar on real files (#1043), and a real unreadable chapter by way of a
truncated copy (#1040, #1043).

- reads from an SD card or a USB reader: every real figure is from the internal disk (WEB-PLAN §8);
- real Safari and real Firefox, and a real phone with touch and safe areas (#970, #1002);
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
- the corner table's braking points on real footage: synthetic laps only, a dash in 103 of 502 rows
  (#1072);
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
time measured here is in the table above**: they are further down, taken again later. What does not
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

**Its times**, taken again on 278df0c6 (WEB-140) at load 4 to 13: the walk's own video work, and for part of
it one other agent's checks. Read them as upper values. Medians, with the slowest in brackets:

| step | time |
|---|---|
| drop → first lap, three chapters | 628 ms (680 of 5) |
| the library's row → its 58 laps | 32 ms (32 of 5) |
| Share → posted; its clip made | 8–36 ms; 4.5–4.6× real time |
| Home → first card with its picture; a card in sight → its video plays | 64 ms (64 of 5); 399 (429 of 5) |
| a lap opened from Home → its video's first frame | 31 ms (64 of 10) |
| Watch, press → the next lap's first frame | 64 ms (95 of 15) |
| Learn: opened; back at a corner's start | 117 and 154 ms; 26–34 (35 of 8) |
| the session's page; the analysis page | 12 ms (13 of 5); 176 |
| Me, Activity, a track; Records, Explore, goals, progress | 29–31 ms (50 of 5); 14 (17 of 5) |
| side by side, opened; two of the user's own laps apart | 19–33 ms; 0.26 frames (1.03 at p99, 1.94 at most) |
| a lap file with its video: saved; opened in a fresh browser | 127 ms; 440 |
| vertical clip, 1080 × 1920 at 59.94 fps: a lap; a corner | 3.33×; 2.34× real time |

Side by side, the second video dropped 8 to 77 frames over a lap, the most against a sample lap, whose rates reach 3.5×. The
walk stopped once at "Side by side": between two of the user's own laps, which open by themselves, that button was there
for a moment and gone before the press. It is no longer drawn then (`social-side-by-side`).

Closing Watch in mid-swipe threw on this walk as well; WEB-132 had fixed it by then, and `watch-closed-gliding` holds it.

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
- **The defaults applied for him** (WEB-2 to WEB-8, WEB-54.1 to WEB-132.k). Each is a default
  applied between 2026-12-19 and 2026-12-22, not a ruling, and is his to confirm or overturn.

## Next direction

The owner has said that accounts and real sharing will be asked for later. Until he lifts "nothing
leaves the machine" nothing is built that talks to a network, and nothing is deployed. What makes that
step smaller is in place: one interface (`web/src/social/contracts.ts`), chosen in one line
(`api.ts`); a suite that holds any implementation of it to what the pages rely on (`npm run contract`,
WEB-110); and [BACKEND.md](../web/docs/social/BACKEND.md), which lists what a backend must provide, what the
interface still lacks, and what only he can decide.

Known and not fixed (#1072): Share pressed before the tracks have loaded needs a second press; a session
cached by an older build and already open when mph is chosen keeps its tables in km/h, labelled so.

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

**About the process**

- Two PRs that merge without a textual conflict are not thereby compatible: the synthetic gates
  cannot see the `--real` path (#1009).
- An edge case that passes locally may not run on CI, where the desktop cannot be imported
  (#1027). A fixture cut on one machine is not proven machine-independent either (#1024).
- The drop-during-export line was checked, but nothing checked that the drop then opened (#1025).
- The hover edge case pressed Escape only with the focus in the panel, and tapped no cell. On real
  data, Escape after a mouse rest and a tap on a cell both failed (WEB-81).
- The synthetic seek-bar proof could not catch the clock resizing the bar: no synthetic recording
  ran past 10 minutes (#1043). The `--real` oracle did not compare the quality bar: #1041 skipped its
  block under a real oracle (#1043).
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
