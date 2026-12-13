# Pacer

*The case study as a web page: [eenndan.github.io/pacer](https://eenndan.github.io/pacer/) · how
it was built, in eight measured stories: [docs/ENGINEERING.md](docs/ENGINEERING.md)*

**A macOS race-telemetry workstation built from a single GoPro file, whose lap times match official
timing to σ 0.025 s over 14 laps at one circuit, re-measured by a real-footage check — and the
engineering case study behind it.**

Open a GoPro `.MP4`. Pacer reads the 10 Hz GPS and 200 Hz IMU the camera already recorded and gives
you lap and sector times, the racing line, an **ideal lap** stitched from your own best segments,
and a ranked list of the corners where you give the most away. No transponder, no logger, no
cloud, no extra hardware.

It is a real, working app — and it is a **portfolio piece**, so this page is written as a case
study: what it claims, how each claim was measured, and the gates that keep it true. **Source is
the only distribution** — no download, no `.dmg`, no signed build (see [Non-goals](#non-goals)).
An idea is built far enough to measure before it ships, and
[**45+** features were built far enough to measure](studio/docs/refused-2026-09.md), then refused
with the number that said no.

<img src="docs/media/hero.png" width="880" alt="Pacer's four-panel window on the synthetic demo: the demo's generated picture in the video pane, the speed-coloured track map with violet brake points, seven named corners and a Lap race button, the speed and Δ-to-ideal charts reading lap 13 · Δideal +0.04 s at 93 km/h, and the Laps · Corners · Stats · Coaching · Marks panel with lap 13 starred as the best at 0:44.950">

*The window, the map, the debrief, the Stats moments, the lap-strip card and the report are the
synthetic demo's, the session anyone can open; the pictures that are not say so under them. All
are captured by one command, [`studio/dev/media_capture.py`](studio/dev/media_capture.py).*

*In motion: [20 seconds of the best lap of Sandown 3h as the app
exports it](docs/media/best-lap.mp4), captured at v0.2.0.*

**Try it** on an Apple Silicon Mac with [pixi](https://pixi.sh) — the demo needs no GoPro:

```bash
git clone --recursive https://github.com/eenndan/pacer && cd pacer
pixi install                 # environment + editable Python bindings, about 2 GB, once
pixi run studio -- --demo    # build + launch on a synthetic session: about 11 MB, downloaded once
```

Your own recording: [Run it from source](#run-it-from-source).

---

## Accuracy — the claim everything else rests on

Pacer's lap times are validated **out-of-sample against official timing** — a race's transponder
log, the ground truth a series scores a session with, and a circuit's published timing sheet. Over
**121 clean laps** across three recordings — a modest sample, and the honest one:

- mean error **+0.0010 to +0.0030 s** per recording — point estimates, not a bound;
- **σ 0.0247 s**, **0.0527 s** and **0.0871 s**.

Two recordings are D24's — the Daytona 24-hour race at Milton Keynes that Pacer was built on —
checked against the race's transponder log and reported as recorded; neither can be re-run from
this repository. The third, a sprint there, is re-measured against the circuit's Club Speed timing
by a real-footage check. The Sandown recordings wait for timing sheets behind a Club Speed sign-in.

<img src="docs/media/accuracy.png" width="880" alt="Lap-time error against official timing: recording A (D24, transponder) mean +0.0030 s, σ 0.0871 s, 48 clean of 57 aligned laps, median DOP 2.4; recording B (D24, transponder) mean +0.0015 s, σ 0.0527 s, 59 clean of 65 aligned, median DOP 1.4; recording C (MK sprint, Club Speed, September 2026) mean +0.0010 s, σ 0.0247 s, 14 clean of 15 aligned, median DOP 1.25">

No lap is hand-matched: the session's per-lap *duration* sequence is correlated against every
candidate window of the timing. Because the winning window is *chosen* to maximise `r`, that `r` is
not an accuracy statistic — the **margin** is, and
[docs/ACCURACY.md](docs/ACCURACY.md#how-its-measured) tabulates it.

Why it works: a GoPro writes GPS in packets, so a lap timed by spreading a packet's fixes evenly
can read up to ~0.15 s off, with no average bias. GPS9 stamps every fix, and Pacer times on that
**true clock**. The error budget, and the sensor fusion, Kalman/RTS smoothing, Doppler-aided
positioning and map-matching **rejected on evidence**, are in
**[docs/ACCURACY.md](docs/ACCURACY.md)**.

**Verify it yourself:** `pixi run verify` times a synthetic GoPro recording with known truth
through the real loader (noise-free: `max|Δ| 0.41 ms` at a line mid-straight, `0.80 ms` at the
app's own line) and runs the golden gate. It proves the clock, chapter seam and interpolation;
official timing measures the noise floor.

---

## What it does

- **Lap and sector timing you can audit.** True-clock timing needs the GPS9 stream, which GoPro's
  metadata spec lists for a **Hero 11, Hero 13, MAX2 or MISSION 1** (tested on a Hero 13; a spec
  entry is not a tested file); the Hero 12 has no GPS receiver at all and cannot be lap-timed, and
  Hero 5 through Hero 10, the Fusion and the original Max carry GPS5 only, so Pacer times those
  recordings on the video clock and labels it estimated.
- **An ideal lap that states its own sample.** A composite of your own fastest corners and
  straights, and the Stats page shows the decomposition.

<img src="docs/media/ideal-lap.png" width="610" alt="Stats ▸ IDEAL LAP on Sandown 3h: an ideal lap of 0:45.809 over 62 laps, 1.27 s on the table vs your best, stitched from 13 of your 62 clean laps across 7 corners and 8 straights, with a per-segment table of the gain, how many laps were already that fast there and which lap set the mark, whose nine rows hold 1.13 s of the 1.27 s">

*Sandown 3h, three hours at Sandown Park, captured at v0.6.0. Today's tile adds that GPS noise
lowers the ideal too, so part of the gap is timing luck.*

- **A racing line that is a data channel.** Colour it by speed, Δ to best, grip or elevation;
  scrub the chart and the footage follows, or play two laps side by side — including the best lap
  of *another* recording of the same track. **Lap race** (R) sets every clean lap off from the
  start line together on the map, each on its own lap clock, in packs of laps too close for GPS
  timing to tell apart. ⇧R follows the pack.

<img src="docs/media/map.png" width="620" alt="The map panel maximised on the synthetic demo: the racing line coloured by speed from 48 to 98 km/h over every lap's trace, seven named corner apexes, violet brake-point markers, the chequered start/finish line, the Lap race button, and the map key naming every glyph">

- **Coaching, and the loop it is built around.** A ranked shortlist of the corners where your laps
  *typically* give away the most to your *best* one, each with a dominant measured reason; a
  recording's first open, once its timing is trusted, lands on it as a **debrief** and puts its top
  corners on the track's **focus list**, for the next session there to re-measure.

<img src="docs/media/debrief.png" width="880" alt="The synthetic demo's first open, on its debrief: the Coaching page full-window, led by the best lap's time, large, with the first ranked corner, C1, its reason and a Jump under it, beside its speed-coloured line with its focus corner ringed; under it a first line saying nothing is saved, C1, the one corner Pacer put on the focus list, with its baseline and a Remove, and the one ranked corner with its reason, a Jump to the video and a Compare of your typical pass with your best lap's there">

- **Your quickest pass through each corner, one click from the video.** Corners ▸ **Quickest
  passes** lists each corner's quickest time and the lap it was on; a click plays that pass from
  just before the corner and pauses just after it. Where other laps are level within the
  [0.07 s timing step](docs/ACCURACY.md#the-timing-step) it says how many, with no ★, and the
  next click plays the next of them. The charts and the map zoom onto the corner while it plays;
  L loops it, Slow plays it at 0.25×, and a right-click sets it beside your typical pass through
  the same corner.

<img src="docs/media/quickest.png" width="880" alt="The window on the synthetic demo with Corners ▸ Quickest passes on: per corner the quickest time, its lap, how many laps are level with it and an Every lap strip of every lap's time through it, C3's row reading playing lap 13 (2.32) · 1 of 6, no ★ on any row (C5's 3.52 is 0.071 s clear of the next pass, still within timing noise: the step, plus the margin the quickest of 14 passes gains by luck alone), the speed chart and the map zoomed onto C3 with the marker and cursor in it, Loop and Slow beside the video's transport, and a status line saying 5 more laps are level there, to click C3 again for the next, Esc for the whole lap and ⌘K to export this pass">

- **Session statistics.** A full page, down to **DATA TRUST**, which states what the timing was
  derived from, how many fixes were rejected, and the IMU↔GPS cross-check with its **gain**
  (correlation alone cannot catch a mis-scaled channel). PACE puts the middle half of your laps
  beside σ, and **MOMENTS** names the best lap, the biggest single-corner loss and the best 5-lap
  run, each a Jump, with figures inside the timing precision named as level.

<img src="docs/media/moments.png" width="734" alt="Stats ▸ PACE and MOMENTS on the synthetic demo: best lap 0:44.950, median 0:45.626 over 14 clean laps, race pace · best 3-lap mean 0:45.246, σ lap 1.54 s with its middle half spanning 0.59 s, the lap-time sparkline, and three moments, each with a Jump: best lap, Lap 13 · 0:44.950; biggest single-corner loss, Lap 6 · C5 +2.84 s over your typical pass; best 5-lap run, Laps 9–13 · median 0:45.182, every 5-lap median in Laps 8–14 level within 0.07 s">

<img src="docs/media/data-trust.png" width="660" alt="Stats ▸ DATA TRUST on Sandown 3h: 62 of the 69 laps found used, GPS9 true clock with 0% of moving fixes rejected, video sync corrected for a measured 0.46 s GPS lag and 26.2 ppm of clock drift, g-meter from IMU lateral and GPS-derived longitudinal, an IMU↔GPS cross-check that agrees, the g-meter's cornering force matching the GPS path's within 9 %, and a gyroscope rotation cross-check that agrees within 2.7 % over 62 closed laps — above the friction circle, with a 1.50 g grip envelope">

*Sandown 3h, captured at v0.5.0. Today's app says "0% of fixes inside your laps rejected" where
this still says "0% of moving fixes rejected", and sets each row's verdict in bold and colour.*

- **Exports.** Lap times and per-lap channels as CSV, a session report as one self-contained HTML
  page (it opens on the lap card and the Coaching page's answer, then the Stats page's story: pace,
  moments, corners, slow laps, the lap strip), a shareable lap
  card as an image, and the telemetry burned onto the footage (via ffmpeg). A lap-strip card puts
  every lap of the session on one image, and the overlay comes in two styles, Classic or
  Broadcast, with a ghost of your best lap and corner cards as extras you tick.

<img src="docs/media/report.png" width="660" alt="The first screen of the synthetic demo's session report, as File ▸ Export ▸ Session report (HTML)… writes it: the recording, track, date, 14 laps, best lap 0:44.950 (lap 13) and verified timing; the lap card with its +0.30 s to the ideal lap and C1 +0.36 s as the biggest opportunity; and COACHING: 0.36 s in your worst corner, apex speed the common thread with all of that time in C1, its one ranked corner, and the corners held back, each with its reason: your typical pass level with your best lap, or only your best lap that quick">

<img src="docs/media/overlay.jpg" width="880" alt="A frame of a real exported overlay video on Sandown 3h: LAP 23, its elapsed 0:19.799 and a live Δ +0.05 burned into the top-left of the GoPro footage, a g-meter reading 0.3 g top-right, a mini track map bottom-right and 57 km/h bottom-left">

*Sandown 3h, captured at v0.6.0. Today's export draws this Δ +0.05 white, as level: it is inside
the 0.07 s step.*

<img src="docs/media/lapstrip.png" width="440" alt="The lap-strip card of the synthetic demo, as File ▸ Export ▸ Lap-strip card… saves it: the 14 laps as bars in the order driven, each as tall as its time off the best lap, lap 13's 0:44.950 marked with a star on the zero line, a dashed median 0.68 s off the best, and lap 6, 6.18 s off, clipped at the +1.26 s line and named in the legend">

The rest of the window is in the **[first-lap walkthrough](docs/FIRST_LAP.md)**.

What shipped when is in **[CHANGELOG.md](CHANGELOG.md)**.

---

## How it's built

One desktop app on a small C++ core, with the correctness moved out of code review and into gates.

- **A 2,199-line C++23 core** (`pacer/`) does the load-bearing work: GPMF ingest, geometry,
  lap/sector segmentation, and true-clock timing. It is a clean-room, independently authored
  implementation (see [Acknowledgements](#acknowledgements)).
- **Bindings that cannot drift.** The nanobind glue and stubs are litgen-generated, and CI runs
  `git diff --exit-code -- bindings/` after the build: a header edit that isn't regenerated and
  committed fails the pipeline.
- **A golden fingerprint at eps 0.** Every core-math change is compared leaf-by-leaf against a dense
  fingerprint of a real recording's *whole* analysis API, with no tolerance. The same machinery
  runs in CI over a deterministic synthetic session, so the gate never sleeps on a machine without
  the footage.
- **Design guards that fail the build.** Every spacing, radius and control height in the stylesheet
  must be a declared token (`tests/test_design_system.py`); no module may hand-pick a layout
  dimension or an inline style; every user-visible glyph must render in the app's own face rather
  than an OS fallback; and colour is checked for WCAG AA contrast plus a colour-blind ramp measured
  against a deuteranopia simulation.
- **A QA harness that drives the real app.** `studio/dev/ui_capture.py` builds the real
  `StudioWindow` offscreen on real footage, so a UI finding arrives as a measurement rather than an
  opinion. A companion guard proves the app never writes into its own source tree, from a tripwire
  on every write path Python and Qt expose.
- **325+ CTest registrations** — Catch2 over the C++ core, plus offscreen Qt suites that build real
  widgets and measure them. CI runs all of it on every pull request, split across five runners,
  three tests at a time on each, plus an end-to-end offscreen smoke. It skips what its runners
  cannot run: the 40+ `footage.*` checks,
  which need a real recording, and one crash soak that runs on every push to `main` instead. CTest
  lists each by name as *Skipped*. The 6 `videotoolbox.*` export checks need Apple's hardware
  encoders; CI runs 5, as the hardware decode relay's check needs a real Mac. `pixi run golden`, the
  gate you actually run after every maths change, takes seconds, not minutes (8–14 s on the development Mac, measured 27 September 2026).

Depth: **[AGENTS.md](AGENTS.md)** (the authoritative developer reference) and
**[studio/README.md](studio/README.md)** (the module map).

## Honesty as a design rule

The hard part of a tool like this is not computing a number, it is refusing to present one better
than it is. So that is a rule with an owner in the code:

- **one canonical `(est)`.** `theme.ESTIMATED_MARK` is the only place the wording lives, so the app
  cannot end up spelling it four ways — `(est)` here, `(EST)` there, `ESTIMATED` and `(est.)`
  elsewhere.
- **provisional timing demotes what depends on it** — an auto-fitted start line means no
  personal-best celebration and a lap table that says why.
- **the shareable outputs are gated.** The lap card, the lap-strip card and the overlay MP4 read
  the same trust verdict the UI does; the two cards refuse on provisional timing and the video
  warns before it burns a number into a file someone else will see.
- **the ideal lap discloses its sample**, because a sum of per-segment minima falls the longer you
  stay out. Same driving, same recording (SD_19_09, 36 clean laps at Sandown Park):
  46.624 s over 5 laps, 46.143 s over 36.
- **DATA TRUST** puts the accuracy story inside the product, not only on this page.
- **a citable marker vocabulary on the way out** — the exports' caveat marks, in
  [docs/ENGINEERING.md](docs/ENGINEERING.md#a-citable-marker-vocabulary-on-the-way-out).

## Built with LLM coding agents

Pacer is developed solo, with the implementation handed to LLM coding agents under a strict
discipline: one focused pull request per change, gated by CI's full suite, the golden-equivalence
check on a synthetic session among it, before it merges. A core-maths change is also checked for
equivalence on real footage on the development Mac, and a release runs the full gate locally. The
rigour above is what makes that workflow safe —
the guardrails do the trusting so the agents can do the typing.

What that looks like in practice, as eight times a measurement overturned the plan, is in
**[docs/ENGINEERING.md](docs/ENGINEERING.md)**. The rules the agents work by are in
[docs/AGENT-PLAYBOOK.md](docs/AGENT-PLAYBOOK.md).

## Built, measured, not shipped

An idea here gets built far enough to measure, and the measurement is allowed to say no.
**[Features measured and refused](studio/docs/refused-2026-09.md)** is the record of every one
that said no, each with the number that killed it, so whoever proposes it next starts from the
evidence. The longer investigations are kept the same way, and listed in
[docs/ENGINEERING.md](docs/ENGINEERING.md).

## Non-goals

Stating what Pacer deliberately *isn't* is part of the design.

- **Source is the only distribution.** No signed build, no notarization, no `.dmg`, no App Store, no
  Homebrew. `packaging/` holds an ungated local `.app` recipe ([docs/PACKAGING.md](docs/PACKAGING.md));
  no CI job builds or launches it, nothing is published and nothing is planned to be.
- **macOS Apple Silicon only.** No Windows, no Linux.
- **Not a mobile app** — an offline desktop deep-analysis tool, for sitting down with a session
  afterwards.
- **Not a live or in-car system.** No real-time HUD, no OBD-II or CAN. Pacer reads recorded footage.

## Run it from source

[pixi](https://pixi.sh) manages every external dependency — `cmake`, `ninja`, `catch2`, and
`ffmpeg` for video export — pinned by its lockfile. The C++ compiler is the one Apple's Xcode
command-line tools provide, the same install that provides `git`.

```bash
pixi run studio -- /path/to/GX010062.MP4    # your own recording, after the clone and install above
```

Cloned without `--recursive`? `git submodule update --init --recursive` fetches `3rdparty/`.

The environment `pixi install` puts on disk is about 2 GB (measured 3 October 2026, when clone to
the demo's debrief took 54 s from an empty cache on the development Mac and a 420 Mbit/s line). The
first `pixi run studio` builds the core and loads Qt for the first time, and says so; later launches
start in a second or two.

A path on the command line loads just that chapter of a recording; `--full` or
`File ▸ Load full recording` chains the rest. The **[first-lap walkthrough](docs/FIRST_LAP.md)** is
the path from footage to "where am I losing time?"; for a code change, start at
[AGENTS.md](AGENTS.md).

The demo is generated, not filmed, on a circuit Pacer ships, so its laps open with verified
timing. `pixi run smoke` needs no download: it builds the real app headless on a bundled sample
clip and ends in `SMOKE OK`. That clip holds no complete lap, so it proves the build and the
load, not the analysis.

## Acknowledgements

Pacer began as a fork of [dendi239/pacer](https://github.com/dendi239/pacer) by Denys Smirnov, with
its original C++ core.

GPS/IMU parsing uses GoPro's [gpmf-parser](https://github.com/gopro/gpmf-parser).

## License

Pacer © 2025-2026 eenndan, licensed under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) — see
[LICENSE](LICENSE). NonCommercial use only; derivatives must be shared alike.

This applies to Pacer's own code. Bundled and linked third-party components (GoPro gpmf-parser,
nanobind, Qt/PySide6, FFmpeg, …) keep their own licenses — see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), which a redistributed app must carry.
