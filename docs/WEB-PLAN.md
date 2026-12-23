# Pacer on the web — the plan

Pacer is rebuilt as a page that runs in the browser, under owner ruling WEB-1
([DECISIONS.md](DECISIONS.md)). Priority, in order: the speed the user feels, zero friction,
features. No recording, telemetry or user data ever leaves the machine; the site is static files
with no analytics and no third-party scripts.

The desktop app (`studio/`) stays as it is, frozen, and stays the oracle for every number the page
prints. `web/` never imports from `studio/`.

Ids: WEB-1 to WEB-9 are rows in DECISIONS.md. WEB-10 upward are the work packages below.

---

## 1. The journey (the MVP and its acceptance test)

| # | the user does | they see | budget |
|---|---|---|---|
| 1 | opens the URL | a full-window drop zone, **Choose files**, **Try the demo** | interactive < 1 s cold, < 300 ms warm |
| 2 | drops a chapter, several, or the folder | file name, size, "reading GPS…" and a moving bar | < 100 ms |
| 3 | nothing | the lap table fills and the map draws | first lap < 1 s; a 4 GB chapter < 3 s |
| 4 | nothing | the summary strip; the fastest lap selected on map and chart | when the scan ends |
| 5 | Space, or a click on a lap | the video from that lap's start, synced to marker and chart | < 300 ms to first frame |
| 6 | **Export fastest lap** | a save dialog, then progress with an ETA, in the background | faster than real time |
| 7 | comes back tomorrow | the session on the start screen; one click reopens it | < 1 s to the lap table |

No question is ever asked. A failure is one line and never a dead end.

## 2. Spike results (Phase 1, 2026-12-19)

Measured on an Apple M3 Pro in Chrome 159, on synthetic files. The code is the draft pull request
"Web spikes a–d" (branch `web/spikes`), kept as a reference and not merged.

| spike | question | measured | budget | verdict |
|---|---|---|---|---|
| a | the C++ core as WASM, equal to native | builds with no source change; lap times within 3.5e-10 s of the desktop core; exactly equal to a portable native build; 32 KB gz at `-O3` | `max|Δ| = 0` | go, two-part gate (§3.3) |
| b | a 4.0 GB chapter, drop to all GPS | 67–74 ms, 2.48 MB read in 558 slices; 161 ms at 4× CPU throttle; decode bit-identical to the native reader | 3 s | go |
| c | the original file in `<video>`, synced | seek to first frame ≤ 80 ms at p95; 0 frames of sync error; 0 dropped (H.264 1080p60 and 4K30, HEVC 4K60 and 5.3K30) | 300 ms | go |
| c | the 720p proxy | HEVC 4K60 at 4.3–5.5× real time, first chunk in 45–170 ms | none | go, Chrome only |
| d | a 60 s 1080p export with overlay | 3.4× real time (H.264 1080p60, HEVC 4K60), 6.9× (4K30); audio packets bit-identical; 0 main-thread long tasks | > 1× | go |

Not measured, and named again in §8: real GoPro files, an SD card or USB disk, real Safari and
Firefox, a machine with no hardware HEVC, a slow machine for export.

## 3. Architecture

The brief's defaults stand except where a number below says otherwise.

### 3.1 Loading

- Static site on Cloudflare Pages, with `Cross-Origin-Opener-Policy: same-origin` and
  `Cross-Origin-Embedder-Policy: require-corp` from `web/public/_headers`.
- The critical path is the drop screen: `index.html` with inline CSS and one entry script,
  ≤ 50 KB gz in total. It has no framework in it. Everything else is a lazy chunk, prefetched
  when the browser is idle after first paint: the scan worker, the WASM core, the session view,
  the video sync, the export worker.
- A service worker precaches the shell, the chunks and the WASM.
- UI layer: Preact (about 4 KB gz), only inside the lazy session view.

### 3.2 Reading the file

- Plain TypeScript reads `moov` (found from the top-level box walk, usually at the tail) and the
  GPMF samples with `File.slice()`, one slice per sample, 16 at a time. Spike (b): samples are
  never adjacent, so coalescing reads gains nothing.
- **Deviation: the MP4 and GPMF reading is TypeScript, not gpmf-parser in WASM.** The spike's
  JS decode matched `pacer.GPMFSource` bit for bit on 5,540 fixes, and the C reader needs
  `fopen`/`fseeko`, which would mean WORKERFS and a larger module.
- One scan worker per recording; inside it, chapters are read in parallel.
- **Deviation: no streaming lap detection.** All GPS is in memory about 70 ms after the drop and
  the whole pipeline runs in under 20 ms, so the desktop's whole-trace pipeline runs once.
  Validity needs the session medians, so a streamed lap could change after it was shown. Step 3
  is still met: the table and map appear in well under 1 s.
- Results cross to the main thread as typed arrays, transferred.

### 3.3 Computing

- `pacer/datatypes`, `geometry` and `laps` compile to WASM with emsdk 4.0.9 (`-O3`, no threads:
  the spike measured no gain from SIMD or threads on 1.5 ms of work), behind a small C ABI. The
  TypeScript wrapper bounds-checks its inputs, so wasm exceptions stay off (saves about 4 KB gz).
- The built `core.wasm` is committed under `web/public/`, with the script that builds it. CI
  rebuilds it and fails on a difference once the gates are in (WEB-25).
- **Deviation: the golden gate is two-part.** Native arm64 and WASM differ in the last bits
  (Apple's libm against musl's, and fused multiply-add). (1) WASM equals a portable native build
  of the same sources (contraction off, musl trig) with `max|Δ| = 0`. (2) WASM lap times are
  within 1e-9 s of fixtures dumped from the desktop core, the tolerance `golden_compare.py`
  already uses. Lap counts and crossing indices must be identical.
- The Python analysis the MVP needs is ported to TypeScript: the signal cleaning and GPS clock
  (`_signal.py`, `load.py`), chapter chaining (`chapters.py`), the track seeds and the
  unknown-track start line (`tracks.py`), validity and clean laps, bests, the media clock, and
  the consistency figures. Python stays the oracle.
- Pyodide is rejected: its runtime alone is about 10 MB compressed before numpy, against a 50 KB
  critical path and a 1 s cold budget.
- The main thread never computes. Views rebuild on an event, never per frame.

### 3.4 Video

- The original file plays from an object URL in `<video>`. Sync reads the `mediaTime` of
  `requestVideoFrameCallback`, never `currentTime` (the spike found it one frame behind).
- **Deviation: a plain seek, not keyframe-then-refine.** Plain seeks measured ≤ 80 ms at p95.
- Chapters are separate `<video>` sources switched at the chapter boundary.
- A probe (`MediaCapabilities.decodingInfo`, `VideoDecoder.isConfigSupported`) runs at drop. If
  the file can't play smoothly, a 720p H.264 proxy is made with WebCodecs into OPFS, fastest lap
  first. Where neither works (Firefox with HEVC), the page says so in one line and the laps, map
  and chart still work.

### 3.5 Export

- A worker decodes the lap's span, draws the overlay on an `OffscreenCanvas`, encodes with
  `VideoEncoder` (`prefer-hardware`), and muxes with mediabunny (`fastStart: 'reserve'`). Audio
  packets are copied. Output goes to `showSaveFilePicker`, or a download.
- **mediabunny, not mp4-muxer:** mp4-muxer is deprecated, cannot demux, and shifted audio by
  3.3 ms in the spike. mediabunny costs 71 KB gz, all of it in the lazy export chunk.
- The overlay: lap timer with "★ BEST", speed, mini-map, the honesty stamp. No delta bar (the
  fastest lap has none) and no g-meter in the MVP.
- "Quick clip (no overlay)" is in the MVP as the secondary option: 0.2–0.4 s in the spike, and it
  loads with the export chunk.

### 3.6 Layout of `web/`

```
web/
  package.json, package-lock.json, vite.config.ts, tsconfig.json
  index.html            the drop screen, inline CSS
  public/_headers       COOP/COEP
  public/core.wasm      built by core/build.sh
  core/                 api.cpp (C ABI over pacer/laps), build.sh
  src/
    main.ts             drop, file picking, ack, idle prefetch — the critical path
    perf.ts             performance.mark helpers and the ?perf overlay
    contracts.ts        the types below; shared by every package
    demux/              mp4.ts, gpmf.ts, chapters.ts
    core/               the WASM wrapper
    analysis/           signal.ts, clock.ts, track.ts, laps.ts, stats.ts
    worker/scan.worker.ts
    app/                store.ts, App.tsx, LapTable, SummaryStrip, TrackMap, SpeedChart
    video/              mediaClock.ts, Player.tsx
    export/             export.worker.ts, overlay.ts, ExportButton.tsx
    store/              IndexedDB: sessions, handles, PBs
```

### 3.7 The contracts

Every package codes against `web/src/contracts.ts`. Speeds are m/s, angles degrees, times
seconds; x/y are local metres. Arrays of one object share a length.

```ts
export interface ChapterFile { file: File; name: string; handle?: FileSystemFileHandle }
export interface Recording { key: string; chapters: ChapterFile[] }   // chained, in order

export interface RawTelemetry {
  t: Float64Array        // GPS clock, seconds from the first fix of the recording
  mediaT: Float64Array   // the same fixes on the chained media clock, seconds
  lat: Float64Array; lon: Float64Array; alt: Float64Array
  speed: Float64Array    // m/s, 2D
  dop: Float32Array; fix: Uint8Array
  chapterFirstIdx: Uint32Array
  chapterMediaStartS: Float64Array   // media time at which each chapter starts
  chapterDurationS: Float64Array     // from the video track
  camera: string                     // e.g. "HERO11 Black", '' if unknown
  gps: 'GPS9' | 'GPS5' | 'none'
}

export interface Lap {
  n: number                 // 1-based, as shown
  startT: number; endT: number; timeS: number     // GPS clock
  startMediaT: number; endMediaT: number
  startIdx: number; endIdx: number
  distanceM: number
  valid: boolean; clean: boolean
}

export interface Summary {
  fastestN: number | null; fastestS: number | null
  gapToSecondS: number | null
  lapCount: number; cleanCount: number
  spreadS: number | null; sigmaS: number | null
}

export interface Session {
  key: string; name: string; bytes: number
  t: Float64Array; mediaT: Float64Array
  x: Float64Array; y: Float64Array; dist: Float64Array; speed: Float64Array
  laps: Lap[]
  track: { name: string | null; provisional: boolean; line: [number, number, number, number] }
  summary: Summary
  raw: RawTelemetry
}

export type ScanMessage =
  | { type: 'progress'; done: number; total: number }
  | { type: 'session'; session: Session }
  | { type: 'error'; code: 'no-gps' | 'not-gopro' | 'read-failed'; line: string }
```

### 3.8 Speed as a gate

`perf.ts` marks `drop`, `ack`, `first-lap`, `scan-done`, `first-frame`, `export-done`. `?perf`
shows them. Playwright (WEB-24) reads the same marks on synthetic files (one 4 GB chapter, one
3-chapter recording) in Chrome, once more at 4× CPU throttle, cold and warm, and fails the build
on a broken budget. CI also holds the bundle sizes and Lighthouse on the drop screen (performance
≥ 95, TBT < 50 ms). Web CI is its own workflow, `.github/workflows/web.yml`, on Ubuntu.

## 4. The port table

| desktop module | what the page takes | when |
|---|---|---|
| `pacer/laps`, `geometry`, `datatypes` | all, as WASM | MVP |
| `pacer/gps-source`, gpmf-parser | the format knowledge, rewritten in TypeScript | MVP |
| `load.py`, `_signal.py` | quality gate, cleaning, GPS9 clock, smoothing, local metres | MVP |
| `chapters.py` | chapter grouping and chaining | MVP |
| `tracks.py` | the three track seeds, matching, the unknown-track start line | MVP |
| `bests.py`, part of `stats.py`, `gapfill.find_gaps` | valid and clean laps, best, consistency | MVP |
| `media_clock.py`, `timeline.py`, `playback_state.py` | the video clock and its lookups | MVP |
| `map_render.py`, map, chart and lap-table views | rewritten on Canvas 2D | MVP |
| the Classic export overlay | lap timer, speed, mini-map, honesty stamp | MVP |
| library and PBs | sessions and PBs in IndexedDB | MVP (step 7) |
| the demo session | a synthetic session behind **Try the demo** | MVP |
| `corners.py`, Δ-to-best, compare, coaching and debrief | in this order | later |
| brake and coast channels, Stats, g-meter, rainbow modes | | later |
| the corner-anchored chart warp, sectors editor, reports | | later |
| everything in `studio/docs/refused-2026-09.md` | | dropped |
| Qt infrastructure, packaging, the app-support stores | | dropped |

Since then all the rows marked "later" are built (§10), but for what §10 lists as not ported.

The corridor test of `corners.py` (an off-line lap is not clean) was not in the MVP; WEB-30 brought it.

## 5. Packages

Each is one branch and one pull request, about 800 changed lines at most, built by one agent in
its own worktree. On the owner's instruction of 2026-12-19 ("Don't worry about tests yet —
develop quickly and save progress") the tests and the separate verifier come in wave 2, not with
each package.

| id | package | needs | done when | budgets | merged |
|---|---|---|---|---|---|
| WEB-10 | Scaffold: Vite + strict TypeScript, the drop screen, `perf.ts`, `contracts.ts`, `_headers`, a stub session view, `web.yml` building it | — | `npm run build` passes; the drop screen acknowledges a dropped file | 1, 2; critical path ≤ 50 KB gz | #953 |
| WEB-11 | The WASM core: `core/api.cpp`, `build.sh`, `core.wasm`, `src/core/` wrapper | 10 | Node script: laps on a fixture trace match the desktop fixture within 1e-9 s | WASM ≤ 45 KB gz | #954 |
| WEB-12 | Demux: `mp4.ts`, `gpmf.ts`, `chapters.ts` → `RawTelemetry` | 10 | a synthetic two-chapter GoPro decodes to the fixes `pacer.GPMFSource` gives | 3 | #957 |
| WEB-13 | Analysis: cleaning, clock, smoothing, local metres, track and start line, laps through the core, validity, summary; the scan worker | 10, 11, 12 | the synthetic GoPro gives the lap count and lap times of the desktop session | 3, 4 | #958 |
| WEB-14 | Session view: store, lap table, summary strip, selection, keyboard | 10 | a fixture `Session` renders; the fastest lap is selected | 4 | #955 |
| WEB-15 | Track map and speed chart on Canvas 2D, marker API | 10 | the fixture session draws; at most 2 laps on the map | 4 | #956 |
| WEB-16 | Synced video: media clock, chapter switching, Space and lap click, marker drive | 10 | a lap click shows its first frame; marker follows `mediaTime` | 5 | #961 |
| WEB-17 | Export: worker, overlay, mediabunny, Quick clip, the button and progress | 10 | a 60 s lap exports with overlay faster than real time; audio copied | 6 | #960 |
| WEB-18 | Integration: the real session through every view, end to end | 13–17 | the journey 1–6 works by hand on a synthetic recording | all | #959, #962 |
| WEB-20 | Persistence: IndexedDB sessions, file handles, PBs, the start-screen list | 18 | reload shows the session; one click reopens it | 7 | #965 |
| WEB-21 | Service worker and idle prefetch | 18 | second load works offline | 1 warm | #967 |
| WEB-22 | The demo: a synthetic session and clip behind **Try the demo** | 18 | the demo opens with no file | 1 | #968 |
| WEB-23 | Capability probe, 720p proxy to OPFS, the one-line failures | 18 | an undecodable file offers the proxy; no-GPS names the camera | 5 | #969 |
| WEB-24 | The journey in Playwright with budgets, at 1× and 4×; bundle-size and Lighthouse gates | 18 | a broken budget turns CI red | all | #971 |
| WEB-25 | Parity: the two-part WASM gate; TypeScript against Python on synthetic input | 18 | both gates in CI | — | #964 |
| WEB-26 | Deploy: Cloudflare Pages, preview per pull request, production | 18 | the page is live at its URL | 1 | not built: deferred by the owner |
| WEB-27 | Layout and look: responsive, pointer-only, the collapsed secondary panels | 18 | usable at 380 px wide | — | #970 |
| WEB-30+ | After the MVP, by the port table: corners and clean-lap corridor, Δ-to-best, compare, coaching | 2x | each with its parity test | — | §10 |

## 6. Waves

1. **Scaffold** — WEB-10 alone: every other package builds on its files.
2. **Skeleton** — WEB-11, 12, 14, 15, 16, 17 in parallel (each owns its folder), then WEB-13,
   then WEB-18. Ends with the ugly, complete journey.
3. **MVP** — WEB-20 to WEB-27. WEB-24 and WEB-25 bring the gates the skeleton skipped.
4. **After the MVP** — WEB-30 upward.

Merges go in dependency order; `main` is merged in, never rebased onto.

## 7. Risks

| risk | what is done about it |
|---|---|
| A real GoPro file differs from the synthetic ones (B-frames, GOP length, extra tracks) | the demux skips unknown tracks; the owner's one-line `?perf` check in §8 |
| An SD card or USB disk makes 558 reads slow (estimate 0.3–1 s) | reads are parallel; the bar moves from the first slice |
| No hardware HEVC: Chrome has no software decoder | the probe; one line saying the video can't play here; laps still work |
| Safari and Firefox were measured only through Playwright's builds | WEB-24 runs WebKit; real Safari needs the owner to allow remote automation |
| The TypeScript port drifts from Python | WEB-25's parity tests; Python stays the oracle |
| The desktop suite's meta-tests read files under `web/` and `docs/` | web CI is separate; fixes go in with the package that trips one |
| Cloudflare is not yet authorized on this machine | everything runs from `npm run preview` until it is |

## 8. What only the owner's footage or hardware can confirm

The real recording has answered the rest (§9, "On the real recording"). Still open:

- Reads from an SD card or a USB reader: every real figure so far is from the internal disk.
- Real Safari and real Firefox: only Playwright's WebKit and Firefox have run the journey.
- A machine without hardware HEVC decoding: the proxy path is built and tested on synthetic
  files, not on real 4K footage on such a machine.
- Other cameras: one GoPro model's files have been measured.
- A valid lap across a chapter join, a reference crossing one while it plays, and a lap timed
  across a missing chapter: the real recording has none (WEB-50, WEB-69).
- A real recording with an unreadable chapter: WEB-81 drove one (a cut copy of chapter 3) and
  DATA TRUST's rows equal the desktop's, and WEB-84 drove the seek bar and the quality bar on it,
  but the `--real` oracle still cannot compare one: its reader raises on the cut chapter instead of
  skipping it (#1030, #1044). A chapter the camera itself left unreadable has not been met.
- A real phone (touch, safe areas): only phone profiles in Chrome and in Playwright's WebKit have run
  (WEB-27, WEB-123). Nor has a real install of the app (WEB-127). Two 720p clips
  decoding side by side on one were not measured either (WEB-105, #1072).
- The corner table's braking points on real footage: synthetic laps only, with a dash in 103 of 502
  rows (WEB-107, #1072).
- A walk over several ▼ cues: the full real recording has none (WEB-101, #1066).

The whole account, budgets and risks included, is [WEB-REPORT.md](WEB-REPORT.md).

## 9. Status

As of 2026-12-23 (`web/main` at c0001adf) the packages of §5 and §10 are merged on `web/main`, except WEB-26, the
deploy, deferred by the owner: nothing has run on a production URL or in real Safari. Batches 1 to 25
(#1104) are on `main`; batch 26 (#1108) is open. What else remains is listed under §10, and what is proven and what is not is
the first page of [WEB-REPORT.md](WEB-REPORT.md).

Two things were added that this plan did not have. The rest of the desktop's analysis: the copied summary, the slow-lap
notes, the HTML report, the comparison video, played passes, the marks band. And, on the owner's words of 2026-12-20 and 21, a social
front end that is local only: no backend, no accounts. [Its README](../web/docs/social/README.md) says what is there,
[BACKEND.md](../web/docs/social/BACKEND.md) what a backend must provide, and `npm run contract` (WEB-110) holds
an implementation to it.

Medians on the batch 23 head (#1072), synthetic, cold, 1×: interactive 18 ms; drop → first lap 135 ms
(2 chapters), 131 ms (3 chapters), 330 ms (4 GB chapter); play → first frame 59 ms; reopen 52 ms.

The measurements below were first written on 2026-12-19, the MVP run, and then extended by each
real-footage pass.

Measured on an Apple M3 Pro in Chrome 159, synthetic recordings, median of 5 (`npm run budgets`):

| step | 1× | 4× CPU (page only) | budget |
|---|---|---|---|
| interactive, cold / warm (loopback) | 18 / 7 ms | 33 / 17 ms | < 1000 / < 300 ms |
| drop → acknowledgement | 8 ms | 16 ms | < 100 ms |
| drop → laps, 2 and 3 chapters | 104 ms | 150–156 ms | < 1 s |
| drop → laps, one 4.2 GB chapter | 232 ms | 274 ms | < 3 s first lap and scan |
| lap click → first frame | 65 ms | 115 ms | < 300 ms |
| export with overlay, 1080p | 6.75× | 6.90× | faster than real time |
| reopen → lap table | 51 ms | 56 ms | < 1 s |
| critical path | 6.9 KB gz | | ≤ 50 KB |
| Lighthouse, drop screen | 100, TBT 0 ms (median of 3) | | ≥ 95, < 50 ms |

Parity with the desktop: the WASM core equals the portable native build bit for bit (104,658
values) and is within 1.9e-11 s of the desktop core's lap times; the demux equals
`pacer.GPMFSource` on every column; the TypeScript pipeline gives the same laps, flags and best
lap on three synthetic recordings, lap times within 2e-11 s (1.02e-11 s measured), and the GPS lag within 3.6e-11 s.

On the real recording (one GoPro recording, 24 GB in three chapters, read from the internal disk;
counts and timings only):

- Demux: equal to `pacer.GPMFSource` on every sample.
- Analysis: laps, best lap, clean laps, off-line laps, corners and Δ equal to the desktop app's.
- Stats (WEB-50): 1,059 cells of CORNERS, BRAKING, CORNERS BY LAP, PER LAP, STRAIGHTS and COASTING,
  13 of PACE and 4 DATA TRUST rows (the IMU↔GPS cross-check among them) string-equal to the desktop.
  The notes under CORNERS and STRAIGHTS (WEB-56) are string-equal too; the STRAIGHTS note, which
  no synthetic session produces, appears here.
- Missing chapters (WEB-50, chapters 1+3 and 2+3 opened alone): the desktop's notice (in the web's
  "not among these files" wording), its laps, ⊘ and ⚠ marks and fastest lap; no page error.
- Drop → laps: 640 ms median, 685 ms max of 7, then 618 / 627 ms of 5 (WEB-56, load average about
  4); the late g-meter message 1,004 / 1,070 ms. WEB-63, every module in: 632 / 640 ms of 7 (load
  about 2), 636 / 643 ms traced; the late message 976 / 1,003 ms. The scan worker's script (from the
  HTTP cache the idle prefetch filled) arrives about 9 ms after the drop, compiles in 3.0 ms and
  handles its first message at 16.6 ms; 10.0 ms after a reload. Chrome writes its code cache on
  every drop and never reads it back, so the 3–3.6 ms compile repeats.
- Lap click → first frame: 97 ms median, 196 ms max of 12 (WEB-56); 84 / 148 ms of 7 (WEB-63).
- Map line (WEB-63): the six channels on all 49 valid laps — Grip on the ACCL g-meter and Elevation
  on the recording's altitude, neither reachable synthetically — have the desktop's statuses, hints
  and legends, all 142,432 segment buckets, limits within 7.9e-11 relative and values within
  2.5e-10, the grip envelope within 4.8e-12. In Chrome each mode draws with its legend and the
  desktop's legend and bucket count; Grip and Pedal are disabled at the first lap and offered after
  the late message; a pick repaints the map in the next frame (0.6–1.2 ms in the change event); the
  marker's blit while a coloured lap plays is 0.02 ms median, 0.06 max; the mode survives a re-drop.
- Quickest passes (WEB-63): with no line and over seven line sets, 89 rows (39 ★), 518 cells and
  cycling texts, the legend, "laps not counted" and the CORNERS BY LAP note string-equal; in Chrome
  the table after each Add sector (1–4) matches cell for cell, a row selects its lap with the first
  frame in 101–122 ms, and the second click's "Level with" text is the desktop's.
- Everything on (WEB-63: Grip, four lines, a reference, Stats open): 10 s of play drops 0 of ~600
  frames in each pane; rAF frames 16.7 ms at p95 and max, no long task; map and chart draws
  0.03 and 0.01 ms a frame.
- Sectors (WEB-56): for 1 to 4 suggested lines the endpoints are within 1.1e-9 m of the desktop's;
  over seven line sets (even 1–4, one collapsing onto another, two slanted, four 2 m short) every
  valid lap's splits are within 8.5e-11 s, the collapsed line is the same, and all 1,699 SECTORS and
  SPLITS cells, columns and notes are string-equal. The de-drift is refused ("untrusted") on two
  laps, which are timed as the desktop times them. In Chrome: Add sector draws its line in 5–15 ms, the tables
  follow in 243 ms for the first line (the sectors worker re-derives the laps) and 24 ms after;
  reopen → lap table 38 ms median without lines, 39 ms with three, which are on the map with both
  tabs and no click; a re-drop of the same files restores them; Reset clears them for good. No page
  or console error.
- Compare, dual 4K (WEB-50): 0 of ~600 frames dropped per pane over 10 s; pane B's first frame
  247–281 ms; Space → B settled in 152–211 ms, within 0.31 frame of its target; the 250 ms
  `currentTime` fallback did not fire. No valid lap spans a chapter join here, so a reference
  crossing one while it plays is untested on real footage.
- Export, 4K60 HEVC in → 1080p60 out: 2.2–3.4× real time. The Quick clip cuts on keyframes, so it
  starts up to one keyframe interval before the lap (0.94 s measured here) and ends up to one
  after it; its button says "may start early and end late" (WEB-48: the interval is the file's).
- The files: moov at the tail; HEVC Main, 4K, 59.94 fps; I and P frames only, a keyframe every 60
  frames; four tracks, a timecode track among them.
- WEB-69, the whole journey again (`journey.mjs --measure`, load average 2.4–4.6): acknowledgement
  7 ms median, 8 max of 7; drop → laps 633 / 696 ms; the late message 998 / 1,105 ms; warm (three
  reloads + drops in one context, traced, load about 4.5) 758 ms median; lap click → first frame
  112 / 214 ms of 10; export with overlay 3.38× real time, the Quick clip 0.62 s (77× real time);
  reopen from Recent → lap table 39 / 53 ms of 7 (`--reopen --profile`: OPFS on disk).
- The Session tab and its neighbours (WEB-69, `--stats`): tiles 6 / 4 / 5 per group, 3 STINTS
  rows, 3 MOMENTS rows, 2 IDEAL LAP tiles and 10 rows, as `check.mjs --oracle` prints; the three
  Session charts and the Pace sparkline inked and labelled, drawn 47–63 ms after the tab's click
  (the charts chunk's fetch included on the first open); a MOMENTS row selects its lap with the
  first frame in 69–177 ms, an IDEAL LAP row moves the marker (first frame 26–171 ms); no
  horizontal page scroll at 360 px on any of the five tabs; no console error.
- Everything on (WEB-69, `--stress`: Grip, four lines, a reference, Stats on the Session tab, the
  g-meter): 20 s of play drops 0 of 1,190 frames in each pane, and 0 of 1,181 for a lap played
  across a chapter join (pane A alone: that lap is not valid, so no pair); rAF frames 16.7 ms at
  p95 and max, no long task. 50 lap clicks and 50 tab switches: the heap after a GC 5.3 → 5.8 →
  6.0 MB, two `<video>` elements and three live object URLs at the end.
- Mistakes (WEB-69, `--robust`): the chapters in the wrong order or one twice give the same 58
  laps; chapter 2 alone gives 30 laps and the missing-chapter notice; Cancel at 40 % leaves no file;
  a reload mid-scan returns to the drop screen; no page error. A drop during an export showed
  "…opens when it finishes or you cancel" but never opened, and the line stayed after the export:
  it is now held and opened when the export ends.
- WEB-81, the ninth pass, after twelve more packages (load average 2.4–8.8): drop → laps 855 ms
  median, 1,129 max of 7 (1,464 max in a traced run at load 6.0); interleaved with pass 8's own
  build on the same machine, 769 / 1,098 ms now against 779 / 1,018 ms then (9 drops each), so the
  max over 1 s is the machine's load, not the code. The late message 1,316 / 1,682 ms (1,212 against
  1,242 ms interleaved). The scan worker's script costs 18 ms of the first lap (29 max). Its CPU
  after the first lap (`--late-profile`, 8 drops, an unminified build) is 450–589 ms: the g-meter
  326–419, PER LAP and its neighbours 106–139, of which the tiles 36–41, the rotation cross-check
  10–16, the quality strip's row 3–6, CORNERS' cell figures about 1, DATA TRUST under 1. Timing
  quality and the strip add 3–6 ms before the first lap. Lap click → first frame 113 / 197 ms of 10.
  No long task while the late message lands with Stats open (6 drops). Stats tab open, click → next
  frame, median of 30: 1.2–4.1 ms (4.5–18 at 4×), the Session tab 35 ms (136–149 at 4×); WEB-80's
  tables open as fast as before it.
- The Stats hovers (WEB-81, `--hovers`): DATA TRUST's 8 rows in the desktop's order, no "not
  stated". 20 targets (every table, tile group and chart) show a non-empty tooltip 501–524 ms after
  the mouse comes to rest, each lazy chunk's first fetch included (1 ms). Escape and leaving hide
  it, and CLS is 0. A cell under the tooltip still takes its click: the lap is selected and the video
  moves. Crossing all 392 cells of PER LAP (49 rows) gives no long task; the slowest event is 24 ms.
  Three bugs, fixed: Escape did not hide a mouse-rest tooltip unless the focus was in the panel; a
  tap or click on a cell focused its table's box, which swapped the cell's words for the table's
  explanation (so a second tap showed them instead of hiding); and at 360 px four tooltips (DATA
  TRUST's 1,340 px tall) ran past the viewport's end for good. A tip taller than the viewport is now
  pinned to the page, so scrolling reaches its end.
- An unreadable chapter with real files (WEB-81, `--unread`): chapter 3 cut to 60 % in a copy.
  Chapters 1 + 2 + the cut copy give the one skipped line, 58 laps (the two chapters alone: 58),
  video plays (0 of 600 frames dropped), no error line, and drop → laps 619 / 624 ms of 5. Chapter 1
  + the cut copy give 27 laps, the skipped and missing-chapter clauses in one line, and 356 ms. In
  both, DATA TRUST's 9 rows (Chapter not read among them) equal the desktop's `Session.load` on the
  same files, in order.
- The seek bar and the GPS quality bar on the real recording (WEB-84, `journey.mjs --seek`, load
  average 2.1–3.3): a press → its first frame 112 ms median, 209 p95, 237 max of 40 presses over the
  three chapters (118 / 237 ms for the 19 that change chapter), each landing within one frame of the
  pointer's time. A 5 s drag across chapter 1's end: 205 seeks issued, 47 landed (latest wins), the
  last frame on target in chapter 2. ←/→, Shift, Home and End land within a frame. Over 20 s of play
  the playhead stays within 0.08 px of the presented frame, 0 of 1,198 frames drop, rAF frames 16.7 ms
  at p50, p95 and max, no long task, no quality-bar draw. In a compare the bar spans lap A and a
  press settles pane B in 50 ms, 1.4 ms from its target. The quality bar draws 16 ms after the late
  message (999 ms from the drop). Its non-good segments on the canvas equal the model's (16 at
  397 px, 10 at 90 px), and those runs equal the desktop's `_QualityStrip.runs()` at the same widths.
  The hover stays inside the viewport. A seek to the first non-good segment puts the playhead 0.00 px
  from its edge, and a resize redraws once. `dump_oracle.py --real` now carries the bar, and
  `check.mjs --oracle` finds the web's own 3,550 holed cells equal to `Session.quality_timeline`:
  93 segments at three widths, 58 hovers and the resting tooltip string-equal. With chapter 3 an
  unreadable copy, the bar ends at chapter 2's video, End lands in chapter 2 and nothing is inked
  past the strip. Regression against WEB-81: drop → laps 622 ms median, 639 max of 7; lap click →
  first frame 97 / 195 ms of 12. One bug, fixed: past 10 minutes the lap clock gains a digit, and
  the bar beside it narrowed by 11 px (408 → 397). A press then left the handle about 3 % off the
  pointer, and a drag across chapter 1's end ended 60 s away from it. The clock now holds the width
  of the widest time the session can show.
- The lap ruler and the frame step on the real recording (WEB-87, `journey.mjs --ruler`, load
  average 2.2–3.6): the ruler draws 16 ms after the first lap (645 ms from the drop). Its canvas
  equals the plan it drew, and that plan's boundaries equal the laps' own, at 397 px (28 ticks, every
  2nd boundary, one ★) and at 360 px (a 90 px bar, 6 ticks, every 10th): 0 lines without ink, 0 ink
  columns off. It, the seek bar and the quality bar share their left edge and width (Δ 0.00 px). The
  hover names a lap, stays inside the viewport and hides on leave. 12 clicks on the ruler: press →
  first frame 94 / 223 ms, each within a frame of the pointer, no lap selected. The bracket never
  shows on this recording: the bar stops at 569 px, and there the median lap is narrower than the
  32 px it needs (the 14 px head + 18). On a bar forced to 3,200 px it followed play across three lap boundaries, 896 frames
  with 0 off its lap (54 on the lap's start pixel, which brackets the lap before by design). 20 s of
  play with Stats open: 0 ruler draws, 0 of 1,199 frames dropped, rAF 16.7 ms at p50, p95 and max,
  0 long tasks. A compare clears it and says so. ⌥⇧→ ×30 then ⌥⇧← ×30 at three places (mid
  chapter 1, across the 1→2 join, near chapter 3's end): 180 steps, each exactly one frame
  (|error| ≤ 0.001 ms), 0 doubled or missed, one frame shown per press, no third chapter shown;
  press → frame 81 ms median, 265 max. Ten steps during play: no error, play goes on. Regression
  against WEB-84: drop → first lap 643 (720) ms of 6, lap click → first frame 113 (196) ms of 12.

In Playwright's WebKit and Firefox (report-only rows of `npm run budgets`, the 2-chapter synthetic
recording, 10 lap clicks): lap click → first frame about 30 ms median in WebKit, up to ~125 ms when
the click changes chapter (the new source's metadata load), and about 22 ms median in Firefox.
Compare's pane B in WebKit (`journey.mjs --compare-video`, WEB-49): it keeps playing the original
beside pane A (WebKit's `getVideoPlaybackQuality` calls 10-13 % of 1× frames dropped with every
frame presented, so the pane counts from requestVideoFrameCallback), and Space settles it in
23-57 ms, its frame within 9 ms of the target, none read from `currentTime`.
On the real recording in Playwright's WebKit (WEB-69, load average 5.9–8.1): drop → laps 925 ms
median, 1,059 max of 5; lap click → first frame 192 / 244 ms of 4 (51 / 95 ms of 6 in a quieter
run); pane B's first frame after "vs" 247 / 294 ms of 6; Space settles it in 84–109 ms. Two 4K
HEVC streams at once drop frames there, so after about 2.4 s of dual play pane B turns to stills
only, with its line (WebKit has no proxy).

A lap click with a reference on (WEB-52, `journey.mjs --compare-video --clicks 12`, the 2-chapter
synthetic recording at 29.97 fps): pane A's first frame takes about 60 ms median in Chrome, about
twice the 30 ms with none (59 against 43 ms at 4×). That doubling comes from Chrome, not the page.
While two videos play, Chrome slows the page's frames to the video's rate (BeginFrame every 33 ms,
not 16.7). A first frame always lands on the second frame after the click, so it waits about twice
as long. A bare page with two `<video>`s and no app code shows the same: 15 ms with one, 31 with two
playing. Pausing pane B at the click does not help, because the slower rate holds for a few frames
after. WebKit shows no difference, and neither does Chrome with 59.94 fps video, the GoPro's usual
rate (bare page: 25 ms with one, 27 with two). Pane B issues no seek before pane A's first frame
(the journey fails if it does). Whether the +10 % budget holds against Chrome's rate is the owner's
call.
On the real recording (59.94 fps, 12 clicks each way, two runs): pane A's first frame 78 / 79 ms
median with the reference on against 77 / 79 ms with none (max 164 / 163 against 179 / 164); pane
B never seeks before pane A's first frame (0 of 24 clicks). Pane B's first frame after "vs" took
247–347 ms (one of six over the 300 ms budget, the first pick of a run, load average about 4).

Pane B's first frame after "vs" (WEB-58, `journey.mjs --compare-video --picks 14`, pointerdown →
its frame, pane A paused). Most of it is one seek, decoded from the keyframe before the frame:
about 3 ms a frame for this 4K HEVC (60 frames between keyframes: 20 ms on a keyframe, 195 ms 57
frames past one), the same for a new `<video>` as for one already open. Before it: the pane's
render (~17 ms), its object URL and `loadedmetadata` (12 ms), the lazy chunk's fetch (~20 ms on
the first pick). Pane B is now made in layout effects (its source and seek go out before the first
paint), its chunk is fetched when idle after pane A's first frame, and with pane A paused a pointer
resting on "vs" (or focus on it) makes the pane detached and seeks it to where the pick would; the
pick adopts it. Real recording, 14 picks a run (12 same chapter, 6 other, 21 repeats in all), two
of the three runs each way interleaved, load average 2.1–3.3:

| pick (median / max, ms) | first | same chapter | other chapter | repeat |
|---|---|---|---|---|
| before, press with no hover, 3 runs | 264, 331, 300 | 190 / 247 | 197 / 199 | 198 / 266 |
| after, press with no hover, 3 runs | 296, 246, 230 | 173 / 231 | 182 / 197 | 182 / 246 |
| after, pointer on "vs" 250 ms first | 32 | 32 / 33 | 30 / 31 | 30 / 33 |

On the 2-chapter synthetic recording (1080p): 62 ms median, 64 max before; 44–49 ms after over
10 runs of 12 picks (load average 2.7–5.4). The journey fails above 100 ms there (300 with
--throttle). While pane A plays, nothing is made ahead (its decoder is not shared), so a pick then
is the no-hover row.

What the figures do not cover:
- Chrome cannot throttle a worker, so the 4× column slows the page only. Four times the 1× scan of
  the 4.2 GB chapter is about 0.9 s.
- The 4.2 GB chapter's first lap is held to 3 s, not 1 s, everywhere (`budgets.json`,
  `byRecording`): one chapter's laps all arrive when its scan ends, so its first lap is its scan.
  A 4× run on GitHub's runners measured 1.0 s; on the reference Mac it is 0.27 s.
- Cold start is on loopback, with no network.
- The table's recordings are synthetic; the real recording's figures are above, and §8 lists what
  is still open.
- Real Safari and Firefox were not run, only Playwright's builds of their engines. The demo has no
  video (a drawn view stands in), and its export is off.

## 10. Packages after the MVP

WEB-28 was added after the plan, and WEB-30 upward followed the port table (§4). Each row is one
pull request into `web/main`. "Batch" is the pull request that merged `web/main` into `main`.

| id | package | merged | batch |
|---|---|---|---|
| WEB-28 | the GPS-to-video lag, measured from the gyro | #966 | #963 |
| WEB-30 | corners, the clean-lap corridor, the corner-warped Δ | #974 | #978 |
| WEB-31 | Δ to the best lap: the trace, the chart strip | #975 | #978 |
| WEB-32 | the ideal lap and the coaching lines | #979 | #978 |
| WEB-33 | brake and coast channels, the coaching reasons | #982 | #983 |
| WEB-34 | the braking-direction test (numpy's PCG64) | #985 | #986 |
| WEB-35 | compare: any lap against any other | #987 | #989 |
| WEB-36 | the g-meter and the Stats tables | #988 | #989 |
| WEB-37 | compare: the second video pane | #993 | #992 |
| WEB-38 | the rest of the Stats tables | #991 | #992 |
| WEB-39 | the export/drop race; COASTING and STRAIGHTS | #994 | #992 |
| WEB-40 | first run on real footage | #976 | #978 |
| WEB-41 | the verifier's 14 defects, a CSP | #977 | #978 |
| WEB-42 | small fixes | #980 | #978 |
| WEB-43 | coaching and channels on real footage | #984 | #986 |
| WEB-44 | compare, g-meter and Stats on real footage | #990 | #992 |
| WEB-45 | the video pane and Stats on real footage | #995 | #992 |
| WEB-46 | compare pane B's paused-seek races | #998 | #992 |
| WEB-47 | Stats PACE and DATA TRUST | #997 | #992 |
| WEB-48 | the missing-chapter line from chapter 2 | #996 | #992 |
| WEB-49 | compare pane B in WebKit | #1001 | #1002 |
| WEB-50 | fifth real-recording pass | #999 | #1002 |
| WEB-51 | the CORNERS and STRAIGHTS notes | #1000 | #1002 |
| WEB-52 | a lap click with a reference; Chrome's 30 Hz | #1004 | #1006 |
| WEB-53 | sector timing, SECTORS and SPLITS | #1003 | #1006 |
| WEB-54 | sector lines on the map | #1005 | #1006 |
| WEB-55 | S columns, chart guides, line drag, undo | #1007 | #1010 |
| WEB-56 | sixth real-footage pass | #1008 | #1010 |
| WEB-57 | the real oracle carries the S cells and guides | #1009 | #1010 |
| WEB-58 | pane B made before layout and on a "vs" hint | #1012 | #1017 |
| WEB-59 | the map's line modes | #1011 | #1017 |
| WEB-60 | Grip (est) and Elevation line modes | #1013 | #1017 |
| WEB-61 | Quickest passes, the CORNERS BY LAP note | #1014 | #1017 |
| WEB-62 | pane B aims where pane A is going | #1016 | #1017 |
| WEB-63 | seventh real-footage pass | #1015 | #1017 |
| WEB-64 | SESSION, SPEED · G and DRIVING tiles | #1019 | #1022 |
| WEB-65 | Stints, Moments, Ideal lap | #1018 | #1022 |
| WEB-66 | one exact Python rounding; PER LAP's g window | #1020 | #1022 |
| WEB-67 | PACE sparkline, DISTRIBUTIONS, friction circle | #1021 | #1022 |
| WEB-68 | GPS timing quality, DATA TRUST Timing, no-laps prose | #1023 | #1022 |
| WEB-69 | eighth real-footage pass; a drop during export held | #1025 | #1022 |
| WEB-70 | the tiles fixture runs in UTC | #1024 | #1022 |
| WEB-71 | GPS quality over time, Video sync, partial GPS | #1026 | #1022 |
| WEB-72 | the no-laps edge case without the desktop | #1027 | #1022 |
| WEB-73 | the Rotation cross-check | #1029 | #1030 |
| WEB-74 | skip an unreadable chapter; Break in series, Chapter not read | #1028 | #1030 |
| WEB-75 | the status report ([WEB-REPORT.md](WEB-REPORT.md)) | #1031 | #1035 |
| WEB-76 | the Stats hovers: the mechanism, DATA TRUST, the tables' explanations | #1032 | #1035 |
| WEB-77 | the tiles' and charts' hovers | #1034 | #1035 |
| WEB-78 | the status report says batch 12 merged | #1033 | #1035 |
| WEB-79 | per-cell hovers: PER LAP, CORNERS BY LAP, STINTS, IDEAL LAP, MOMENTS | #1036 | #1038 |
| WEB-80 | the remaining per-cell hovers | #1037 | #1038 |
| WEB-81 | ninth real-footage pass; three hover fixes | #1040 | #1042 |
| WEB-82 | the GPS quality bar under the seek bar | #1041 | #1042 |
| WEB-83 | a whole-session seek bar | #1039 | #1042 |
| WEB-84 | the seek bar and the quality bar on real footage; the clock no longer resizes the bar | #1043 | #1044 |
| WEB-85 | the lap ruler on the seek bar, the ⌥⇧←/→ frame step | #1045 | #1046 |
| WEB-86 | the status report brought up to date | #1047 | #1049 |
| WEB-87 | the lap ruler and the frame step on the real recording | #1048 | #1049 |
| WEB-88 | Copy stats summary | #1050 | #1052 |
| WEB-89 | a keyboard focus's Stats tooltip no longer vanishes | #1051 | #1052 |
| WEB-90 | the slow-lap notes: the ruler's ▼ and its hover | #1053 | #1054 |
| WEB-91 | the HTML session report's text sections | #1055 | #1064 |
| WEB-92 | the report's lap card and lap strip | #1056 | #1064 |
| WEB-93 | Save session report…, whole | #1057 | #1064 |
| WEB-94 | the card map's corner names | #1059 | #1064 |
| WEB-95 | the report's rare text branches | #1060 | #1064 |
| WEB-96 | the slow-lap table: trust lines, the Time cell's note, the finder footer, the cue click | #1061 | #1064 |
| WEB-97 | the comparison video: two laps in one file | #1058 | #1064 |
| WEB-98 | the social front end, local only: feed, lap, track and profile pages, Share lap… | #1062 | #1066 |
| WEB-99 | the status report brought up to date through WEB-97 | #1063 | #1064 |
| WEB-100 | video on a shared lap, compare with the open recording, Following, Tracks, direct links | #1065 | #1066 |
| WEB-101 | the newer web features driven on the real recording | #1068 | #1066 |
| WEB-102 | Home as the first screen, a shared lap in the analysis views, the lap records | #1067 | #1066 |
| WEB-103 | the lap page's table of thirds fits 360 px in any system font | #1069 | #1066 |
| WEB-104 | the wide-font check accepts CI's 1.10× font | #1070 | #1066 |
| WEB-105 | two laps' videos side by side, filters and search, Activity, mph | #1071 | #1072 |
| WEB-106 | mph in the Stats tables, hovers, coaching and the report | #1073 | #1072 |
| WEB-107 | where the time goes: corners, pinned comments, saved laps | #1075 | #1072 |
| WEB-108 | the social edge cases press Share only once the sheet has its tracks | #1074 | #1072 |
| WEB-109 | share a session, profiles, one corner numbering per track | #1077 | #1078 |
| WEB-110 | `npm run contract`, a conformance suite; BACKEND.md; six store bugs it found | #1076 | #1078 |
| WEB-111 | visibility enforced, mute, block, report; retries that make no second lap | #1080 | #1078 |
| WEB-112 | track pages, the best of everyone, head to head, Explore | #1079 | #1078 |
| WEB-113 | played passes with Loop and Slow, the marks band, the comparison video's choices | #1082 | #1104 |
| WEB-114 | Home at any length, card previews, the feed's budgets | #1083 | #1078 |
| WEB-115 | a lap as a `.pacerlap` file | #1081 | #1078 |
| WEB-116 | Home's first card sooner; the feed probe scrolls on Linux | #1089 | #1104 |
| WEB-117 | edit a shared lap, replies, `@` names, undo | #1087 | #1104 |
| WEB-118 | Watch, one lap to a screen | #1088 | #1104 |
| WEB-119 | progress, goals, rivals | #1084 | #1104 |
| WEB-120 | Learn a lap corner by corner | #1085 | #1104 |
| WEB-121 | a bug round on the social pages | #1086 | #1104 |
| WEB-122 | an uncounted pass is refused; two stale cases | #1090 | #1104 |
| WEB-123 | phones and WebKit: menus, reach, notch, no room for files | #1094 | #1104 |
| WEB-124 | one design and accessibility pass over the social pages | #1097 | #1108, open |
| WEB-125 | the social journey on the real recording; two faults it found | #1100 | #1108, open |
| WEB-126 | clubs and challenges | #1096 | #1104 |
| WEB-127 | the library, two of my laps compared, Pacer as an app to install | #1095 | #1104 |
| WEB-128 | a picture and an upright clip of a lap | #1099 | #1104 |
| WEB-130 | the edge cases in parallel; one CI run per head | #1093 | #1104 |
| WEB-131 | sharing in one press, what a lap says, whose lap to learn from | #1098 | #1104 |
| WEB-132 | a review of batch 25, nine fixes | #1092 | #1104 |
| WEB-133 | what still failed in WebKit; clips in limited range | #1101 | #1108, open |
| WEB-134 | storage that is safe with two tabs, old builds and a full disk | #1102 | #1108, open |
| WEB-135 | Back to the feed, and between pages, on slow machines | #1105 | #1108, open |
| WEB-136 | the red cases of batch 25; Home's LCP on a phone | #1103 | #1108, open |
| WEB-137 | typed text stays; WebKit's last two faults | #1106 | #1108, open |
| WEB-138 | a lap one may not see goes from every kept list; a lighter cold start | #1107 | #1108, open |
| WEB-139 | Watch's clock is the shown frame's; two cases that failed on GitHub | #1110 | not yet in one |
| WEB-140 | the social journey's times on the real recording | #1109 | not yet in one |
| WEB-142 | such a lap goes from every page; the guard against tabs of older builds | #1111 | not yet in one |
| WEB-143 | what a newcomer meets | #1112 | not yet in one |
| WEB-144 | a review of the day's changes, four fixes | #1113 | not yet in one |
| WEB-146 | a reference server for developers | #1120 | not yet in one |
| WEB-150 | a lap's own corners, the lap times CSV, playback that follows the lap, the corner walk | #1115 | not yet in one |
| WEB-151 | whatever the camera's card holds opens, or one line says why not | #1117 | not yet in one |

What remains:

- **WEB-26, the deploy**, deferred by the owner. After it comes the brief's acceptance run: the
  journey on the production URL, cold and warm, in Chrome and real Safari, with a screen recording.
- **Real sharing**: accounts and a backend. Not an agent's to start: it needs the owner to lift
  "nothing leaves the machine" (WEB-1, WEB-98.5). The gaps and his decisions are listed in
  [BACKEND.md](../web/docs/social/BACKEND.md).
- **The open owner decisions**: the "+10 % with compare on" lap-click bound, which Chrome breaks on
  ≤ 30 fps footage (WEB-52, #1004); the seek bar itself, the orchestrator's default (WEB-83.1); and
  the defaults applied for him (DECISIONS WEB-2 to WEB-8, WEB-54.1 to WEB-151.4).
- **Not ported (defaults applied)**: the lap table's S-cell hovers and "Inspect this number"
  (WEB-80.3, WEB-55.2); the CORNERS phase tile (WEB-80.4); Quickest passes' not-counted and legend
  hovers, its "Every lap" strip, ⌘K rows and right-click menu (WEB-61.4); `detail()` as
  the lap-table and footer hovers, the banner's `summary()` (WEB-68.3); the driver's own marks
  (WEB-85.4, WEB-113.20) and the seek bar's wheel (WEB-85.5); panning and zooming the charts and the map by hand, the datum
  cursor, the video full screen, ⌘K and the rest of the lists in #1082 and #1115; the colour-blind palette (WEB-59.5); Snap to track and redo
  (WEB-55.4, WEB-54.8); the unread chapter's lap ⚠ sentence and chapter chip (#1030);
  parts of the slow-lap finder, the comparison video's dialog and the report's map and chart (WEB-96.2,
  WEB-97.3, WEB-113.11, WEB-93.2); video and export in the demo; phones as a target of their own (WEB-1).
- **What only the owner's footage or hardware can confirm**: §8.
