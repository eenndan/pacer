# Pacer on the web — the status report (WEB-75, 2026-12-20)

What the browser rebuild (`web/`, owner ruling WEB-1 in [DECISIONS.md](DECISIONS.md)) has
delivered against its brief, from the merged pull requests, [WEB-PLAN.md](WEB-PLAN.md),
`web/budgets.json` and the `changes/web-*.md` fragments. Every figure names its pull request or
file. Figures from the owner's recording are counts, differences and timings only.

## Verdict

The journey works end to end in Chrome on a local production build. You open the page, drop a
GoPro recording, see the laps and the fastest lap, play it synced, export it with its overlay and
reopen it the next day. Every journey budget passes in Chrome 159 on the dev Mac, on the
synthetic recordings and on the owner's 24 GB three-chapter recording: drop → first lap took 633 ms
median on the real recording, against 1 s. Beyond the MVP, the desktop's analysis is ported and
held string-equal to the desktop. That covers corners, Δ to best, the ideal lap and coaching,
the channels, compare with a second video pane, the g-meter, the whole Stats page with a complete
DATA TRUST card, sectors and the map's line modes. The brief's done criteria are **not met**. Deploy (WEB-26,
Cloudflare Pages) was deferred by the owner, so there is no production URL. Everything was
measured on `vite preview` over loopback. "Safari" means Playwright's WebKit build, never real
Safari, and there is no screen recording. One budget line, "+10 % with compare on", fails in
Chrome on ≤ 30 fps footage, and whether to keep it is the owner's call. Batch 12 (#1030) merged to `main` on 2026-12-20; this report and the Stats
hovers (#1032, WEB-76: the DATA TRUST card and the tables' explanations) wait in `web/main` for
batch 13.

## Budgets

The budgets are WEB-PLAN §1 and `web/budgets.json`. All rows are Chrome 159 on an Apple M3 Pro,
over loopback from `vite preview`, median (max) unless stated. "Synthetic" means the generated
2-chapter, 3-chapter and 4.2 GB single-chapter recordings (`npm run budgets`, median of 5). "Real"
means the owner's one recording: 24 GB in three chapters, 4K HEVC 59.94 fps, read from the
internal disk. "Batch 12 head" means a local run on the head of #1030 that is in no PR body. The
same build in #1029 measured 146 / 160 / 348 ms.

| step | budget | synthetic | real recording | source | verdict |
|---|---|---|---|---|---|
| open → interactive, cold | < 1000 ms | 18 ms (33 at 4×) | 18 ms (same page, no file yet) | WEB-PLAN §9 (#971); #1025 | pass |
| open → interactive, warm | < 300 ms | 7 ms (17 at 4×) | 7 ms | WEB-PLAN §9; #1025 | pass |
| drop → acknowledgement | < 100 ms | 8 ms (16 at 4×) | 5 ms (13 max of 7) | WEB-PLAN §9; WEB-81 | pass |
| drop → first lap, cold 1× | < 1 s | 140 ms 2-chapter, 135 ms 3-chapter (batch 12 head); 215 / 220 ms at 4× (#1029) | 855 ms (1,129 max of 7), load 3.2–3.9; interleaved with pass 8's build, 769 (1,098) against 779 (1,018) ms, load 4.9–8.8 | batch 12 head, #1029; WEB-81 | median passes; max over under load, as pass 8's build |
| drop → first lap, warm | < 1 s | 153 / 149 ms (#1029) | 699–773 ms (6 reloads + drops); 964–1,035 ms traced at load ~6 | #1029; WEB-81 | pass untraced |
| drop → first lap, 4 GB chapter | < 3 s | 328 ms (batch 12 head); 452 ms at 4× (#1029) | the real chapters are larger than 4 GB: 633 ms above | batch 12 head, #1029 | pass |
| drop → first lap, Playwright WebKit | < 1 s | not measured as a budget row | 925 ms (1,059 max of 5), load 5.9–8.1 | #1025, WEB-PLAN §9 | median passes, max over |
| late message (g-meter, PACE, DATA TRUST) | none | not found as a current figure | 1,316 ms (1,682 max); 1,212 against pass 8's build's 1,242 interleaved | WEB-81 | — |
| lap click → first frame | < 300 ms | 64 ms (122–127 at 4×) | 113 ms (197 max of 10); 97 ms (195 max of 12), load 2.1–3.3; 113 ms (196 max of 12), load 2.2–3.6 (WEB-87); WebKit 192 (244 max of 4) | #1007; WEB-81; WEB-84; #1025 | pass |
| seek bar press → first frame | < 300 ms (the lap click's) | 31 ms (32 max of 30; 29 at 4×) | 112 ms (209 p95, 237 max of 40, all three chapters) | #1039; WEB-84 | pass |
| lap ruler click → first frame | < 300 ms (the lap click's) | — | 94 ms (210 p95, 223 max of 12) | WEB-87 | pass |
| frame step (⌥⇧←/→) → its frame | < 300 ms (the lap click's) | one frame per step (#1045) | 81 ms (265 max of 180, three places, across a join); each step exactly one frame | WEB-87 | pass |
| lap click with a reference on | ≤ +10 % of none | ~60 against ~30 ms at 29.97 fps (+85 to +127 %) | 78 / 79 against 77 / 79 ms at 59.94 fps | #1004; WEB-PLAN §9 | **fails in Chrome at ≤ 30 fps; printed, not gated** |
| pane B's first frame after "vs" | < 300 ms | 44–49 ms | first pick 296, 246, 230 ms with no hover (one earlier pick 347); 32 ms with the pointer resting on "vs" | #1012; #1010 | passes with no margin without a hover |
| export, overlay, 1080p out | > 1× real time | 6.75× | 3.38× (2.2–3.4× over earlier passes) | WEB-PLAN §9; #1025 | pass |
| Quick clip | none | — | 0.62 s, 77× real time | #1025 | — |
| reopen → lap table | < 1 s | 52 ms | 39 ms (53 max of 7) | #1005; #1025 | pass |
| critical path | ≤ 50 KB gz | ~7.4 KB gz | — | `npm run size`, batch 12 head; #1025 | pass |
| core.wasm | ≤ 45 KB gz | 19,252 B gz | — | `web/public/core.wasm`; #954 | pass |
| scan worker | its ceiling, 75.1 KB gz | 71.3 KB gz | ~4 ms of the first lap; 18 ms (29 max) from the drop to its first message, cold | `npm run size`, WEB-81; #1015 | pass |
| Lighthouse, drop screen | ≥ 95, TBT < 50 ms | 100, TBT 0 ms (median of 3) | — | WEB-PLAN §9 (#971) | pass |
| production URL, Chrome and Safari, recorded | the brief's done criterion | — | — | WEB-26 not built | **not met** |

What the table does not show:

- **Workers run unthrottled.** Chrome cannot throttle a worker, so the 4× column slows the page
  only. `budgets.json` reports a 4 × 1× projection for scan-done instead (#971).
- **CI enforces less than the dev Mac does.** CI runs on `ubuntu-latest`, which decodes video in
  software, so first frame and export are report-only there (`budgets.json`).
- **The 4.2 GB chapter is held to 3 s, not 1 s.** One chapter's laps arrive when its scan ends, and
  GitHub's runners measured 1,001–1,010 ms at 4× (#971).

## Merged pull requests, by wave and batch

There were 78 pull requests when this was written, #1030 included. Packages merged one PR each
into `web/main`: 66 PRs. Batches merged `web/main` into `main`: 12 merged, #1030 the last. #952 went to
`main` directly. Waves 1–3 are the plan's (§6). Batches 1–5 carry no "Web batch" number in their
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
| g-meter | #988 |
| the whole desktop Stats page: CORNERS, BRAKING, PER LAP, CORNERS BY LAP, COASTING, STRAIGHTS, PACE, DATA TRUST, the notes, Quickest passes, SESSION / SPEED · G / DRIVING tiles, STINTS, MOMENTS, IDEAL LAP, the three charts, the no-laps prose | #988, #991, #994, #997, #1000, #1014, #1019, #1018, #1021, #1023 |
| DATA TRUST, every row: Timing, GPS quality over time, Video sync, Break in series, Chapter not read, Rotation | #1023, #1026, #1028, #1029 (WEB-71.4, WEB-73.4) |
| sectors: Add / Reset, SECTORS and SPLITS, S columns, chart guides, line drag, undo | #1003, #1005, #1007 (WEB-54.x, WEB-55.x) |
| the map's seven line modes | #1011, #1013 (WEB-59.2) |
| missing, skipped and desynced chapters, in the desktop's words | #977, #996, #1028 (WEB-74.x) |

**Deferred** (not built; each is a default applied or a "not done" in a PR, not an owner ruling,
unless it says so):

| what | where recorded |
|---|---|
| deploy to Cloudflare Pages, a preview per PR, the production URL | WEB-26; deferred by the owner (WEB-PLAN §9; no DECISIONS row) |
| hovers and tooltips: Stats cells, tiles, charts, S cells, Quickest passes, DATA TRUST rows, "Inspect this number" | WEB-54.5, WEB-55.2, WEB-61.4, WEB-64.4, WEB-65.3, WEB-67.3, WEB-68.3, WEB-73.3 |
| Quickest passes' "Every lap" strip, status line, ⌘K rows, right-click menu | WEB-61.4 |
| the colour-blind palette | WEB-59.5, WEB-61.5 |
| "Snap to track" for sector handles; redo | WEB-55.4, WEB-54.8 |
| the GPS quality bar under the scrubber (the row is stated) | WEB-71.2 |
| a start/finish line drag | WEB-73.2 (the web has none) |
| the lap ⚠ sentence for an unread chapter, the report's "Not read" line, the chapter chip | #1030 "Known, not fixed" |
| the mph band width | WEB-67.3 |
| delta bar and g-meter in the export overlay | WEB-4 |
| the focus loop, other sessions' history, race-day features | #979 |
| the desktop's reports | WEB-PLAN §4 "later"; no package ported them |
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

- **Real Safari, real Firefox, a real phone.** Only Playwright's WebKit and Firefox builds have
  run the journey, and only Chrome with phone emulation for the narrow layout (#970). In WebKit,
  two 4K HEVC streams drop frames after ~2.4 s of dual play, and pane B falls back to stills. WebKit
  has no proxy (WEB-PLAN §9).
- **The production host is untested.** The COOP/COEP headers (`web/public/_headers`) and the
  service worker's handling of Pages' `/index.html` redirect (#967) have never run on Cloudflare.
- **The reference pick without a hover has no margin.** On 4K footage it takes up to 296 ms
  against 300 ms (#1017), because the decoder works forward from the last keyframe.
- **WebKit's first lap on the real recording** went over 1 s at its max (1,059 ms), under heavy
  load (#1025).
- **CI cannot see the real path.** The real-recording oracle (`--real`) never runs in CI. Two PRs
  that merged cleanly broke it together once (#1009). `dump_oracle.py --real` cannot yet compare a
  recording with a damaged chapter (#1030).
- **Rare flake.** The WebKit compare-pane repeat failed once in 55 runs and has not been reproduced
  since (#1017).
- **The scan worker keeps growing**, from 11.9 KB gz at WEB-18a (#959) to 70.7 KB gz, with its
  ceiling raised by each port (`budgets.json`). It costs ~4 ms of a
  ~630 ms first lap on real footage (#1015).
- **The proxy needs OPFS quota**, which a private window may not grant (#976).

## What only the owner's footage or hardware can confirm

Checked against the PRs. None of these has been run:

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
- a real recording with an unreadable chapter: proven on 28 seeded cases only (#1028, #1030);
- the real `showSaveFilePicker` dialog: stubbed in the headless runs (#962);
- the 4K60 proxy speed: the spike's 4.3–5.5× was not re-measured (#969);
- the STRAIGHTS note and the cross-check's non-"agree" wordings: seeded cases only (#1002).

## Open owner decisions

- **Deploy.** WEB-26 waits for him to authorize Cloudflare. The address default is `*.pages.dev`,
  a default applied 2026-12-19 (WEB-2). The brief's done criteria need it, together with a run
  of the journey on the production URL in Chrome and real Safari, cold and warm, with a screen
  recording. Real Safari also needs him to allow remote automation (WEB-PLAN §7).
- **The "+10 % with compare on" lap-click bound.** Chrome drops the page to the video's frame
  rate while two videos play, and a bare page with no app code shows the same doubling (#1004).
  #1004 offers three options: keep +10 % and accept that Chrome breaks it at ≤ 30 fps; restate it
  in display frames; or hold it on 59.94 fps footage, where the doubling is absent (78 against
  77 ms on the real recording). Until he decides, the line is printed and not gated.
- **Whether a 296 ms reference pick without a hover is acceptable** against 300 ms (#1017).
- **The defaults applied for him** (WEB-2 to WEB-8, WEB-54.1 to WEB-74.4). Each is a default
  applied 2026-12-19 or 2026-12-20, not a ruling, and is his to confirm or overturn.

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

**About the platform**

- Chrome cannot throttle a worker over CDP, so the 4× figures slow the page only (#971).
- Cloudflare Pages redirects `/index.html`, so the service worker caches the scope URL (#967).
- `fs.openAsBlob` is not a faithful `File` above 4 GiB. A source switch lost a frame at 59.94 fps
  (#976).
- Native float maths uses fused multiply-add on arm64. The demux and the g grid emulate `fma` to
  stay bit-exact (#966, #988).

**About the process**

- Two PRs that merge without a textual conflict are not thereby compatible: the synthetic gates
  cannot see the `--real` path (#1009).
- An edge case that passes locally may not run on CI, where the desktop cannot be imported
  (#1027). A fixture cut on one machine is not proven machine-independent either (#1024).
- The drop-during-export line was checked, but nothing checked that the drop then opened (#1025).
- The hover edge case pressed Escape only with the focus in the panel, and tapped no cell. On real
  data, Escape after a mouse rest and a tap on a cell both failed (WEB-81).
