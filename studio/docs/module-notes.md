# Studio module notes

The long form of the [module map](../README.md): the design notes, rationale and measurement history that used to fill each row of `studio/README.md`, moved here word for word when the map went back to one line per module (ARCH-9). One section per module, in the map's order, then the notes that span several modules and the dev tools. New rationale belongs in the module's own docstring, next to the code it explains; correct a section here when a claim in it stops being true.

This is a presented doc (`tests/_stale.py`): a sentence here that quotes a table marked stale must date itself, as it had to in the map. This note headed the map while these figures lived there, and it covers every figure in this file:

> **Which recording a figure here comes from.** The app was built and measured on **D24** — two
> recordings of the Daytona 24-hour race, `GX0*0060` and `GX0*0062`, May 2026 — and most figures in
> this map name it (D24, 0060, 0062), as a few name `Sandown_09_05_2026`. Both left the development
> machine on 2026-09-19. Those figures are the measurements that set each design and are kept as
> that record, not re-measured; a figure quoting a table marked `⚠ STALE` carries the mark's date.
> Since 2026-09-23 the working set is the Desktop recordings `Sandown 3h 2026` (`GX0*0064`),
> `SD_19_09_26` (`GX0*0068`), `SD_30_08_26` (`GX0*0065`) and `MK_18_09_26` (`GX0*0067`, the only
> anticlockwise one — the same Daytona Milton Keynes circuit as D24), and a figure re-measured on it
> names its recording (T16b; `corner_model.IdealSample` is the first table re-based).

## `session.py`

The loaded **session**: trace/lap/delta/sector accessors + timing-line write-back over `pacer.Laps`, with the per-lap caches the 30 Hz tick reads. `Session.load` is the public load entry point — it delegates the pipeline to `load.py` and wraps the result (one of the four modules that may name `pacer`). **`load_reference(paths)`** (F7) loads a SECOND session headless and adopts its best lap as the cross-recording reference baseline for the Δ charts / map overlay / sector guides / per-corner Δ (same-track guarded; see `cross_reference.py`); the delta seam falls back to the local best lap when none is loaded (dormant = byte-identical).

- **Sectors write-back:** assign wholesale — `laps.sectors = pacer.Sectors(start_line=…, sector_lines=[…])` — then `laps.update()`. (Verified to propagate across the binding.)

- **Lap validity is adaptive** (`session.valid_lap_ids`): laps within a band around the median lap
  time, so short double-crossings of the start line don't pollute the "best" lap.

- **Delta-to-best** (`session.delta`) is aligned **on track** (TRUTH-10): each lap is read where its
  warp onto the best lap (`CornerModel.lap_alignment`, the Corners table's own) puts each place, so
  the rise through a corner is the table's time lost there, and the warp anchors both timing lines,
  so a lap's delta *ends exactly at its laptime difference*; raw cum-distance alignment did not,
  and equal odometer FRACTION (the frame before) spread a line change's metres round the lap. The
  speed + delta plots share **one x-axis** driven by the dist/time toggle and kept x-linked
  (`delta(ids, x_mode=…)`: distance = s×best_distance metres, time = time-into-lap), so the two
  cursors always line up vertically at the same moment. `session.delta_at_time(t)` gives the
  current-moment Δ-to-best; the live readout box **leads with Δ-to-IDEAL**
  (`session.delta_to_ideal_at`) and keeps this one in its tooltip.

- **The IDEAL lap (D1)** is the other baseline, and the one the product is built around:
  `session.ideal_segment_bests` → `ideal_lap_elapsed` / `ideal_total` / `delta_to_ideal`. It is the
  **corner/straight partition composite** — the per-segment minimum over the clean laps, stitched.
  Because corners + straights *partition* the lap exactly (`corners.py` asserts Σ segment Δ == lap
  Δ), the composite is a real drive: `ideal_total` is the exact sum of its pieces, and
  `ideal_sample` reports what that minimum was taken over (donors / laps / corners) so no surface
  states the number without stating its sample. When ONE lap is quickest through every segment the
  minimum IS that lap — `ideal_donor_lap_id` is then non-None, and **every** ideal surface must
  gate on it rather than print a flat zero / `Δideal +0.00 s`. That gate had to be applied to the
  Δ chart, the ideal toggle, the Stats IDEAL LAP block, the laps.csv trailer, the share card, the
  Library cell **and** the hero readout: if you add a surface that shows the ideal, gate it.

- **Per-sector splits** (`session.lap_sector_splits`) project each sector line to a cum-distance on
  each lap and split the time there — correct (sums to lap time) for every lap, no reliance on
  fragile geometric crossing of short lines.

- **GPS-dropout low-confidence flag (`session.dropout_lap_ids`, UI-only):** a valid lap whose
  kept-point times have an interior gap > `gapfill.GAP_TIME_S` (0.35 s) had a real dropout, so its
  time/distance/map are less reliable. A pure, read-only helper (changes no analysis value); the
  table shows the ⚠ marker + tooltip.

## `load.py`

The **load pipeline** behind `Session.load` (one of the four modules that may name `pacer`): single-pass read via `ingest.py`, GPS quality gate + trace cleaning (`_clean`), the **GPS9 true-clock time axis** (`_gps9_times`), load-time boxcar smoothing (`_smooth_track`), and segmentation + start-line placement (`_fit_start_line`, on known and unknown tracks alike: it widens a line only when that counts more laps AND more driving — a wider line that reaches a second stretch of track cuts every lap into pieces, T13). Returns the segmented `pacer.Laps` + coordinate system + `ChapterMap` + the IMU streams for the g-meter. It also fits the **telemetry→media clock** ([`media_clock.py`](../media_clock.py)) from the two time axes it has in hand and hangs it on the `ChapterMap` — the axis STAYS on the GPS clock, and the drift is undone at the seek instead.

- **Data cleaning (`load._clean`):** real GoPro sessions have a stationary lead-in where
  GPS isn't locked and spikes wildly (jumps up to ~80 km). We trim the non-moving lead-in/cool-down
  and drop lone teleport glitches. Without this the trace, map zoom, and lap segmentation all break.

- **GPS track smoothing (`load._smooth_track`, `_signal.SMOOTH_WINDOW=13`):** the original map plotted
  RAW GPS coords, so ~3 m position jitter made the trace look noisy. We now apply the boxcar moving
  average proven in the upstream interpolation notebook (since removed) — edge-corrected and split at
  time gaps — to lat/lon/alt ONCE at load, *before* the points reach the core. Because the source
  coordinates are smoothed, the trace and every derived quantity (distances, segmentation, delta,
  sector splits) stay consistent. w=13 (~1.3 s @ 10 Hz) cuts the high-frequency jitter ~39% / the
  heading jitter ~91% while preserving genuine lap-to-lap racing-line differences and NOT clipping
  corner apexes (w≥21 starts cutting corners). Tune/measure with `studio/dev/denoise_check.py`.

- **Lap time = two interpolated crossing instants.** The C++ core (`pacer::Split`) already
  interpolates each start/finish (and sector) crossing TIME along the chord between the two GPS
  points that straddle the line — `t = t0 + f·(t1−t0)` for the geometric fraction `f` — so lap
  times are sub-sample accurate, NOT snapped to the nearest fix. Accuracy is therefore set by the
  per-sample TIME AXIS that those crossing times interpolate on (next bullet).

- **Timing uses the GPS9 true wall clock by default** (`load._gps9_times`). The old `naive`
  axis spread each GPMF payload's MEDIA span across `i/n`: a 1.001 s payload of 10 fixes runs ~0.1%
  off the true rate (~9.990 Hz) until a payload of 11 resets it, so the naive axis **mis-placed
  fixes by about ±0.05 s** (28 ms rms, up to 73 ms; `media_clock.py`) and a lap could read up to
  ~0.15 s off, with no average bias. The GPS9 stream carries the true GPS fix time
  (`timestamp_ms`) — a clean 10.000 Hz **wall clock** (the transponder's clock). We take only its
  per-sample SPACING and re-anchor each contiguous run to that run's media time, so video sync /
  chapter offsets are unchanged while inter-sample spacing is the real wall-clock spacing.
  Degrades to naive wherever no contiguous GPS9 run is found — which is what a GPS5-era stream
  does, but **not** because its fixes are
  unstamped: they carry the ~1 s GPSU, so it is the SPACING that rejects them, never `ts == 0`
  (measured on all nine bundled GPS5-era clips). (A C++ Adam timestamp-fit path was tried here but **diverged**
  on long/noisy sessions and has since been removed — GPS9's true per-fix clock supersedes it.)

- **GPS9 true-clock timing is unbiased — VALIDATED OUT-OF-SAMPLE, no calibration factor** (rate =
  1.0). Validated in June 2026 (D24)
  against the kart's real lap-timing **transponder** on a SECOND, independent recording (0062) by `studio/dev/_validate_wallclock.py`: clean-lap residual mean **+0.0015 s /
  ±0.053 s over 59 clean laps** (0060: +0.0030 s / 0.087 s over 48), each recording's own best-fit
  rate ≈1.0 (−22 / −46 ppm). Re-validated in September 2026 on the working set: MK_18_09_26's race
  against the circuit's Club Speed timing (lock-only mode, no race start), **+0.0010 s / 0.0247 s
  over 14 clean laps**, rate 0.999983 — docs/ACCURACY.md row C, re-measured by `footage.accuracy_mk`. **`csv_lap_range` in the dump is an ID range, not a count** — the
  transponder log runs a 24 h race, so 0062's lock `856–920` is **65 aligned laps**, not 850+
  (`csv_ids = [start + k for k in range(len(valid))]`, so its LENGTH is the aligned count).
  A previously-committed clock-rate factor (0.999514) was **REMOVED** as an overfit to dropout-tail
  skew (it worsened the clean-lap RMS on both recordings). GPS-dropout laps are inherently ±noisy
  (their dropout is mid-lap) → **flagged** low-confidence, not absorbed into a clock rate. Full
  evidence + reproduction in [docs/upstream-20ms-investigation.md](upstream-20ms-investigation.md)
  and [docs/gps-accuracy-research.md](gps-accuracy-research.md); re-validate any recording with
  `pixi run python -m studio.dev._validate_wallclock -- <rec.MP4> <transponder.csv> --race-start <UTC>`.

## `ingest.py`

The GoPro/GPMF **data-loading layer** (one of the four modules that may name `pacer`): builds the `SequentialGPSSource` chain over one or more chapters and reads the raw GPS+IMU streams on the continuous global clock. The load path is **`read_recording`** — single-pass: one shared chain, so each chapter MP4 is opened/GPMF-parsed ONCE for both GPS and IMU (`read_gpmf`/`read_imu` remain for dev scripts). Returns raw samples + per-chapter **video** durations (the offset table) **and** GPMF durations (the sync check, `ChapterMap.desynced_chapters`); `load.py` cleans/smooths/segments on top. `read_recording` also returns the **`GYRO`** stream (rad/s, for `rotation.py`) and the camera's own **`DVNM`** device name off that same shared chain — they moved onto it when `Session` began building the measured rotation channel at load, because the standalone **`read_gyro`** / **`read_device_name`** readers (kept for dev scripts) each build a chain of their own, i.e. a second full GPMF parse of an 11.9 GB recording. Both of those also unpacked `chain_sources`' 4-tuple into three names and would have raised on their first real call; nothing had ever called them. A data/control-layer module, not a view.

- **Telemetry chaining (`ingest.py`).** The per-file `GPMFSource`s are folded into a chain of
  the C++ `SequentialGPSSource`, whose time spans are already **cumulative** — so the trace lands
  on **one continuous, monotonic global clock** with no per-chapter reset, and lap segmentation,
  cum-distances, delta, sectors, smoothing and gap-fill all span boundaries automatically. A lap
  that crosses a seam is one correct lap. **There is no GPS gap at a seam** — measured on all
  three real D24 seams, the GPS9 wall-clock step across a seam is one ordinary 0.100 s sample
  period and the media clock agrees with it to **−0.000127 s**; the "~1 s gap" this line used to
  claim was the export's own keyframe-granular `inpoint` seek (fixed in #202–#208), not the camera.
  The shift the chain applies is the left chapter's **video** duration, not its GPMF duration —
  see `RawGPSSource::GetVideoDuration`.

- **Sources:** GPMF/GoPro `.MP4` only. pacer supplies the telemetry time axis; the app brings its own video player (pacer doesn't decode pixels).

## `tracks.py`

**Detection adapter** over the track database: matches a trace centroid to a known track and turns its DB entry into the fixed start/finish (+ sector) line `pacer.Segment`s. One of the few modules that name `pacer` (geometry only).

## `_signal.py`

Pure-numpy **signal/clean helpers** shared by the session pipeline and the g-meter: the edge-corrected boxcar smoother, gap segmentation, the GPS quality gate, the real-lap band filter, and the `fmt_time` lap-time formatter the views use. Pacer-free by contract (no `pacer`, no Qt).

- **GPS quality gating (`_signal._gate_quality`):** the C++ core surfaces the GoPro **GPS9 DOP +
  fix-type** on `GPSSample` (new `.dop`/`.fix`; parsed in `pacer/gps-source/gps-source.cpp`). At
  load we drop fixes with no 3D lock (`fix<3`) or poor geometry (`dop>10`) — conservative. The
  older GPS5 stream carries neither (sentinels `fix=-1`, `dop=-1.0`) → "unknown" is always KEPT.

## `corners.py`

**Corner model** — pure numpy, pacer-free, **not map-matching** (everything runs on our own trace; no external centerline). Curvature κ(s) from the unwrapped heading vs arc length, **median-pooled over the session's clean laps** on the best lap's normalized-distance grid; corner spans = |κ| above a threshold **derived from the track's own κ distribution** (log-domain Otsu split) with hysteresis, sign-splitting (S-complexes), merge-within-gap and min-length/min-turn filters; apex = the |κ|-weighted centroid. Projection mirrors `lap_sector_splits` (normalized distance), and corners + straights **partition** each lap so Σ segment Δ == lap Δ exactly (asserted). Session caches `corners()` / `lap_corner_stats()` per segmentation.

## `corner_model.py`

**CornerModel** (F1) — the Session-bound caching **service** over the pure `corners.py` algorithm: the detected corner list + reference total, the per-lap projected corner stats (incl. the cross-recording reference's), and the per-corner session-best times, all derived from the current segmentation. Session composes + delegates. Pacer-free. Also `lap_corner_resolved` — per corner, whether BOTH edges of a lap's window are knots of that lap's memoized warp (matched on track) rather than interpolated; the CORNERS BY LAP grid marks only those cells (an interpolated-edge cell was off an independent gate-crossing time by a median 0.219 s on the D24 0060 pair before #335, a matched one by 0.004 s — stale since, T16).

## `driving.py`

**Driving channels (F5)** — pure numpy, pacer-free. **Brake and coast run on the longitudinal g derived from the GPS SPEED trace** (`_signal.speed_long_g`, `d|v|/dt`), **not** the IMU forward axis: on the real recordings that axis is vibration-dominated (~2× RMS, r≈0.4 against the GPS-derived signal — [docs/gmeter-validation.md](gmeter-validation.md)), so it mis-scales the threshold and misses about **a third of the braking**. (The often-quoted **r≈1.00, ~4–6 m median offset** is the track-position agreement between the two methods *on the onsets they both find* — a cross-method agreement, not a validation of the shipped channel, and blind to the events the IMU never fires on.) Channels: **brake events** (onset where the smoothed long-g drops below −θ_b, Schmitt release hysteresis; fragments of ONE maneuver re-fused by `merge_brake_maneuvers` unless the driver got clearly back on the throttle → peak decel + duration), **coasting spans** (off power, *decelerating* from drag/engine braking: `COAST_DRAG_MIN < decel < θ_b` while moving — the throttle-off-to-brake gap; the earlier "speed stays flat" test rejected real coasts). **The coast band and the brake onset run on the same g through DIFFERENT windows, and that asymmetry is the point**: an onset is a *step*, which a boxcar moves, so `SMOOTH_S` stays a no-op at 10 Hz; a coast is *sustained membership of a band 0.13 g wide*, which the bare derivative's own 0.10–0.12 g of noise breaks apart (runs of 2 samples where `MIN_COAST_S` needs 4 → the reported coast was 5.9 % / 4.5 % of the real band time), so it runs on `COAST_SMOOTH_S` = 0.50 s — a window bounded from below by that noise and from above by the brake→throttle ramps a wider one smears into the band. `coast_instrument()` is the sentence every coasting figure ships with. Then the **D3 brake/throttle band** (a visualisation, not a second detector: the brake half is the brake detector's OWN Schmitt fragments that last `MIN_BRAKE_S`, painted full from their first sample past −θ_b to their last — binary on purpose — and the throttle half is forward g over a fixed 0.5 g envelope. It used to threshold each sample itself at 0.18 g with no hysteresis and painted 36.5–50 % of independently-defined braking zones as 2+ pieces; see the D3 block in `driving.py`), the **D4 braking-point optimizer** (`estimate_a_max` + `optimal_brake_distance` vs the matched event → `metres_later`; ESTIMATED, constant-decel physics), and **per-corner grip utilization** (median `|g|` inside each F2 corner window / the **SESSION** grip envelope — not the lap's own peak, so a slow lap reads lower and the values are comparable across laps; clamped to `driving.CORNER_GRIP_CLIP`, which is deliberately **above 1.0** so a corner at the session's own limit can say so) — the one channel still fed by the **IMU lateral** g, the axis that *does* validate (r≈+0.90 vs GPS, 96.5 % sign agreement). **θ_b is the only derived threshold and comes from the session's OWN braking-decel distribution — no magic constants** (floored to a physical brake application, adapted up to a low percentile of that distribution, clamped; documented with the measured D24 numbers + the load-time `describe()` print). Session caches `lap_brake_events()` / `lap_coasting_spans()` / `lap_corner_grip()` per segmentation. **The Stats braking figure is `lap_brake_time()` (`driving.brake_time`), not the events' summed `duration`**: the time inside each event that the coast band's 0.50 s series is at or past θ_b, because the release hysteresis holds an event open through its lift-off tail (MK 0067 read 26.0 s a lap where 17.8 s was braking) and brake and coast are then the two sides of one threshold on one series (LOOK-2).

## `driving_channels.py`

**DrivingChannels** (F5) — the Session-bound caching **service** over the pure `driving.py` algorithm: brake events, coasting spans, per-corner grip + the session thresholds. Thresholds are cached for the recording (the g series is constant); only the per-lap results drop on re-segment. numpy-only.

## `consistency.py`

**Consistency statistics** (F6) — pure numpy, pacer-free: sample σ (ddof=1) of lap times / per-sector splits / per-corner times, the per-corner **median time lost** vs that corner's session best, and the **inconsistency ranking** — score = σ × median-loss (the product is the AND: a corner must be BOTH erratic and slow to rank; rationale in the module doc) — plus the running-PB mask for the trend sparkline. Every statistic runs over `Session.consistency_lap_ids()` — the valid, GPS-dropout-free laps (the ⚠ rule).

## `coaching.py`

**Auto coaching summary (F10)** — pure numpy, pacer-free; the capstone that **composes** the corner model (F2), driving channels (F5) and consistency stats (F6) WITHOUT recomputing any of them. Per corner, the **median time lost vs the best lap's same corner** over the consistency laps (the ⚠-clean set) — ranked **biggest realistic gain first**. **Every ranked row** gets the **dominant MEASURED reason**, chosen deterministically as the largest seconds-of-loss contribution among five signals: **apex** (the apex/min speed deficit vs best ⇒ "carry more apex speed"), **braking** (more time on the brakes than best in the corner's approach window — the **overlap** of each brake event with that window, integrated on the lap's own `elapsed`→`dist` clock, so an application that begins upstream of the cut still counts its in-window part ⇒ "brake later/shorter"), **coasting** (a coast inside the corner the best lap lacks ⇒ "back to throttle sooner"), **line** (a MEASURED signature since COACHING-5: the best lap slower at the apex AND faster out than the laps' habit, each by `LINE_APEX_DELTA_KMH` / `LINE_EXIT_DELTA_KMH`, set above a pseudo-best null on the working set ⇒ "take your best lap's line") and **consistency** (the fallback on high cross-lap σ — named "line" until COACHING-5, though nothing positional fired it ⇒ "consistency: middle half of laps spans …", the IQR the evidence gate reads, ADV-4); ties broken by a fixed reason priority, `REASON_NONE` only when nothing fires. **The three levers are the driver's HABIT (ADV-1)**: per corner, the median over the same counted laps `time_lost` is a median of, of each lap's signed difference from the best lap (`lap_window_inputs` per lap, each through its memoized warp), then floored at 0 — never one lap's anecdote (4 of the 5 concrete levers on the working set were the median-time lap's alone). The **Entry·Apex·Exit thirds** are the median over the laps too since COACHING-2: each row takes `Session.phase_report`'s per-corner median triple, the numbers the Stats CORNERS tooltip shows, instead of the median-lap-time lap's own thirds (they disagreed on every synthetic row); both per-lap cell sets are memoized on their whole input set, so the five `coaching_opportunities()` calls of a refresh derive them once. Every row also carries **`Evidence`** — the two questions a bare `time_lost` cannot answer. **Reach** (`REACH_REPEAT` / `REACH_RARE` / `REACH_NEVER`) is how many clean laps ALREADY matched that corner's target: many ⇒ execution work ("you have already done this"), few ⇒ pace work ("new ground"), and the two get DIFFERENT sentences off the same lever. **The per-corner abstain** (`ABSTAIN_SPREAD` / `ABSTAIN_ONE_OFF` / `ABSTAIN_FEW_LAPS` / `ABSTAIN_LEVEL`) refuses to make a claim when the loss is inside the corner's own **interquartile** spread (σ is not robust — on 0064's C4 it reads 1.051 s against a 0.231 s IQR), when only the baseline reached the target and the typical pass is level with the next-quickest pass too (cool/coaching-reach-within-the-step), or when the corner has too few clean instances; and the loss itself inside the 0.07 s timing step (`loss_is_level`) is checked right after the too-few test, so a row under the step is level whatever the reach and spread tests say (cool/level-is-level); an abstained row keeps its number, loses its lever, and sinks below every ranked row (`Opportunities.ranked_rows()`). **`session_theme`** then clusters the ranked rows into ONE `Theme` on SHARE OF RANKED TIME — the execution/pace axis first, the five causes second — and reports `THEME_SPLIT` / `REASON_NONE` rather than crowning a plurality; the page, the debrief and the report state **`headline_theme`** — `session_theme` over the headline's shortlist (`shortlist_of`: the top 3 ranked rows that print), so its shares are of the time the headline sums (owner ruling 2026-11-18), and the sentence names that base ("the time in your top 3 corners") when more ranked corners are listed below it; `theme_sentence` + `theme_actions` (at most **two**) are the words. MEASURED on the working set (T16b: 0068 is SD_19_09_26, 0064 is Sandown 3h 2026): σ ≥ `time_lost` on **12 of 13** shown rows, 3 abstain inside their own spread and 3 more are level with the best lap, and the two recordings come out with OPPOSITE themes (0068 61 % execution, 0064 100 % pace; 0064's rows predate the corner split) — the tables are in coaching.py. **The braking habit** — the **median** `driving.BrakePoint.metres_later` over the clean laps, off the rows `Session._brake_rows` builds — is ONE number, and since L8 it lives in one place: Stats ▸ BRAKING's `Bound m (est)` column (`stats.brake_consistency` via `Session.brake_report`), labelled as the brake-point model's bound rather than room to gain (refused-2026-09.md §16). `BrakeHabit` / `brake_habits` / `Session.coaching_brake_points`, which carried the same median to the Coaching hint, were retired in L8 once L7 had taken that hint off the rows. The two surfaces had once been two numbers (the hint read the BEST lap's single application — up to 20.4 m apart on the working-set recordings, and at 0064's C4 the opposite instruction: the best lap braked 14.2 m past its own optimum while the 53-lap habit was 6.3 m early); coaching.py keeps that table as the record. Everything numbers-only — no ML, no randomness; `summarize()` is byte-identical across calls. Excluded (`enough=False`) under `MIN_LAPS` (3) clean laps. `Session.coaching_opportunities()` owns the pacer-side extraction; `Session.corner_entry_media_time(lap, cid)` gives the jump-to seek target.

## `focus.py`

**The focus list (the training loop)** — pacer-free AND Qt-free: the driver promotes one to three corners off the coaching ranking and, on a LATER session at the same track, pacer measures the same stretch of track again and says whether it moved. Stored per track in `focus.json` beside the library, to `library.py`'s persistence discipline (version + forward migration, `.bak`, atomic write, one bad item dropped not the file, the `_app_support_dir` seam — registered in `dev/_jail.py` and the golden dump). **A focus item is a WINDOW, not a corner id**: the corner partition is re-derived per session, so between the two working-set recordings focus.py measures, C1's window grew 173.4 m → 179.5 m and its own-window median time by +0.170 s — "you got slower" on a corner the driver took quicker (over one stored window the same corner is −0.029 s). The window travels as a FRACTION of the lap odometer and both sides are measured by the same `window_times`; the corner id is only a label. **The gate is the feature**: `verdict` refuses — and carries `delta=None`, so the refusal is structural rather than editorial — when the track differs, when either side has a provisional start line or ESTIMATED timing, when the lap totals disagree by more than `MAX_LAP_TOTAL_DRIFT` (2 %; the working-set pair is 0.93 % apart), when **either session has no session record** (PR #258's rule, said out loud instead of silently: a coach puts up to 4 s a lap on conditions alone), when the two records say the days were not alike, or when too few clean laps went through the window. A change smaller than `coaching.SPREAD_MARGIN` × the wider of the two sessions' IQRs over that window is `OUTCOME_UNCHANGED` — the same statistic and the same constant the within-session evidence gate uses, not a second notion of significance. MEASURED end-to-end on the working set (T16b and Q2; 0064 19 Jul → 0068 19 Sep, both at Sandown): promote 0064's top three (C1 +0.229 s, C4 +0.193 s, C7 +0.178 s) and 0068 moves them −0.029 / −0.170 / +0.004 s — C4 "improved" (past half the wider of its two spreads), C1 and C7 "unchanged", with the gates forced open, measured since QA LOOK-10 the way the CORNERS table measures a corner (the fraction instrument before it read all three unchanged). Both start lines are trusted now (Sandown Park is a built-in track), so the app passes the start line and refuses at the session records, which neither side has. Before Q2 both lines were the loader's own fit, about 10 m apart, and the same test read two of the three "improved" over windows that were not the same stretch of track — the app refused those at the start line. `Session.focus_items` / `focus_samples` / `focus_report` own the pacer-side extraction.

## `stats.py`

**Session statistics** (the Stats page) — pure numpy reducers (moving time with a dropout-gap skip, path distance, wall-clock rendering, the pace distribution, peak-g conventions, the half-open lap-window mask, sector medians) + **SessionStats**, the Session-bound DI **service**: whole-recording totals (survive a re-segment), per-lap vmax/avg/peak-g/brake/coast reductions (dropped on re-segment, like the driving channels), session Vmax, the g-g friction-circle cloud, and the **corner-by-corner session report** (`corner_report` — best/median/σ/loss + apex speeds + median grip per corner, composed from the corner model + driving channels without recomputing them). Everything is a REDUCTION of already-validated channels (peak longitudinal g reads the GPS speed-derivative, never the vibration-inflated IMU forward axis); a signal-absent statistic is `None`, never a fake 0. Pacer-free. Also the **band DISTRIBUTIONS** behind the Stats page's histograms (`speed_bands` / `lateral_g_bands` -> `BandReport`): TIME-WEIGHTED profiles in **seconds per lap** (`sample_durations` is trapezoidal so a chart's bands sum to the lap's measured time, and a >1 s step is a dropout that belongs to neither of its endpoints), binned in the unit the page displays, with a fastest-vs-slowest **quartile** split (`pace_split`). The split is pooled rather than best-lap-vs-median-lap because the PAIR was measured and does not separate - over the clean laps of both D24 recordings the two named laps differ by no more than two laps picked at random (the 60th/54th percentile of every clean pair), while the quartile split clears a shuffled-label null at z = +3.5 to +6.6. Also **STINTS** (`stints()` -> `Stint`), the one reduction here that is of the SEGMENTATION rather than of a channel: laps TILE the trace (pacer cuts at crossings, so the media gap between two adjacent analysed laps is exactly 0.000 s — measured on all 101 adjacencies of the two D24 recordings), which means a run on track can only end where laps are MISSING, and the width of that hole is the signal a lap-id gap cannot give (one dropped lap ~69 s vs a six-lap pit stop ~7 min). The threshold is `STINT_GAP_LAPS` median laps floored at `STINT_GAP_MIN_S`, so it means the same thing at any lap length; the absolute GPS epoch is NOT consulted (load.py does not trust it across a seam, and it costs nothing — epoch and analysis clock agree to 0.000 s end to end on both recordings). Each `Stint` carries lap count / best / median / σ and TWO Theil-Sen slopes — lap time and `vmin_kmh` — which together separate grip going off from the driver going off, with no verdict attached (`VMIN_STEADY_BAND` = 0.15 km/h/lap is the wider of the two recordings' own shuffled-label nulls; both read INSIDE it, i.e. grip held). **Both D24 recordings are ONE stint at every threshold from 15 s to 600 s.** And `split_matrix()` -> `SplitMatrix`, pure presentation over `Session.lap_sector_splits` for the SPLITS heat grid: per-column bests / medians / owning lap plus a PER-COLUMN tint scale (that column's p90 above its own median, floored at `MATRIX_SCALE_MIN_S`). **Two anchors on purpose** — ★ marks the column's BEST (the target), the behind mark is measured against its MEDIAN — and both were arrived at by rendering the grid, not by reasoning: anchored on the best, D24 0060's S2 (best 15.40 s against a 16.70 median, one lap 0.8 s clear) flagged 14 of 38 cells for being ordinary, and per-column scaling alone does not fix it because a TIGHT column behind a freak best has its p90 sitting on that same gap. `is_behind()` / `is_best()` are METHODS because both compare the value the reader is PRINTED (`MATRIX_DECIMALS`): measured on D24 while an interior boundary still snapped to the nearest fix (so interior splits stepped on the 10 Hz grid), the threshold landed ON one of those steps (two cells printing `17.10` came out one marked, one plain) and a column minimum tied at print (SIX cells read 11.30 in 0062's five-line S3). A boundary is now where the lap crosses the line, between two fixes (`Session._project_sector_lines`), and a print tie needs no grid. `MATRIX_SCALE_MIN_S` (0.30 s) is a design floor above one split's GPS noise, not a resolution. `MATRIX_MIN_LAPS` = 5: a heat grid over three laps is decoration. And `corner_matrix()` -> `CornerMatrix`, the same grid over the detected corners (`Session.corner_matrix`): the SAME ▼ rule (`_typical_and_scale` / `_behind_at_print`, shared with `split_matrix` so a ▼ means one thing on the page), but the typical and the scale are taken over the RESOLVED cells only and an unresolved cell is never marked; a column with fewer than `MATRIX_MIN_LAPS` resolved cells gets no typical. No ★ — see the class docstring for the measurement.

## `bests.py`

**Bests** (F1) — the session-summary "best" cluster extracted from Session: the headline best lap, the per-column session-best splits (the purple cells), the **theoretical best** (which *delegates* to `Session.ideal_total` — the corner/straight partition composite, NOT the sum of the sector splits it once was; the docstring holds the full WHY-NOT), and the best rolling lap. DI over Session's own primitives (like `render_cache` / `corner_model`); numpy-only, no pacer.

- **Theoretical best = THE IDEAL LAP (`session.theoretical_best` → `session.ideal_total`), + best
  rolling lap (`session.best_rolling_lap`), target tiles in `stats_panel.py`:** the theoretical
  best is the sum of the per-segment minima of the **corner/straight partition**
  (`corner_model.SegmentBests`) — the lap you would drive by stitching your quickest run through
  each corner and each straight. **ONE definition of the ideal lap for every surface**; every
  `Session.ideal_*` accessor and `Bests.theoretical_best` reach the same cached number.
  It is **no longer** the sum of the session-best SECTOR splits, which it used to be: sector lines
  default to NONE, so with no line a lap is one sub-sector whose split *is* its lap time — the old
  definition was identically the BEST LAP TIME on every recording anyone owns (the flat-zero Δ),
  and it moved the wrong way when a line was added, because each lap projected the same midpoint
  onto its OWN odometer. See `bests.theoretical_best`'s docstring for the full WHY-NOT, incl. which
  of its old supporting figures were measured on a since-destroyed recording and were re-measured.
  The best rolling lap is the fastest start-ANYWHERE full loop (the MoTeC/RS3 "rolling lap"):
  per consecutive valid-lap pair, every sample is an anchor whose window ends when the next lap
  passes the **same spatial point** (nearest same-direction point within a narrow arc + chord
  refinement — pure φ- and odometer-alignment were measured optimistically biased by the laps'
  line-length differences and rejected; constants carry the measured WHYs). Windows straddling a
  ⚠ dropout lap are excluded; complete laps always count, so rolling ≤ best lap time. Both
  render as Stats tiles that mute + italicise while the timing is provisional or the clock is
  degraded (they are stitched targets, not laps anyone drove). The theoretical tile moved **out of
  SECTORS into its own IDEAL LAP section** when the definition changed — it used to inherit that
  section's 0-sector hide, which hid the ideal on exactly the recordings that have no sector lines.

## `timeline.py`

**Timeline** (E2) — the per-Session cursor / plot / video-sync coordinate conversions grouped off the Session facade: plot-x↔media-time (both axis modes), index / lap-at-time (half-open windows), map-nearest (whole-trace vs lap-scoped). Pure numpy over Session-injected callables; Session keeps thin delegators.

## `render_cache.py`

**LapRenderCache** — the per-lap MAP-RENDERING cache cluster extracted from `Session`: the gap-aware draw segments (`lap_trace_segments`, via `gapfill`) + the lazily-built reference-centerline fallback donor. Pacer-free (Session injects callables over its cached per-lap arrays); invalidated from `Session.set_timing_lines` on re-segment. Session keeps thin delegators, so callers are unchanged.

## `gapfill.py`

**GPS-gap reconstruction (map only)** — pure numpy. Detects interior dropouts and fills them with cross-lap borrow (primary) / reference centerline (fallback) / spline, tagged measured-vs-inferred. No `pacer`.

- **GPS gap reconstruction (`session.lap_trace_segments` → `gapfill.py`, MAP ONLY):** where a lap's
  GPS has an interior dropout (a gate-removed run or a real outage), each lap is drawn as measured
  runs + inferred fills instead of a straight chord across the hole. A gap = an interior point-to-point
  time jump > ~0.35 s (≥3 missing samples @ 10 Hz); the lap's open ends are not gaps. Filled in order:
  (1) **cross-lap borrow** — pin a donor lap's sub-polyline between the gap mouths with a similarity
  transform (the real corner shape); (2) a georeferenced **reference centerline** where no lap covers
  the section (`reference.py`); (3) a **spline** for very short gaps. Inferred segments draw **dashed
  + dimmed**; cached per lap (never per frame). On `GX010060.MP4`: 7 gaps / 222 m → 6 borrow + 1
  spline, 0 reference. **MAP-ONLY guarantee:** `gapfill`/`reference` are pure numpy reading the
  unchanged kept-point arrays — `delta`, `lap_sector_splits`, `cum_distances`, `valid_lap_ids` are
  byte-identical (same JSON MD5 vs the base branch). Inspect via `denoise_check --gaps`.

## `reference.py` (+ `mk_centerline.json`)

Georeferenced Daytona MK centerline (traced from `gmaps_pict.png`, similarity-ICP aligned to the GPS aggregate) — the gap-fill fallback for sections no lap covers. Rebuild via [dev/build_reference.py](../dev/build_reference.py).

## `cross_reference.py`

**Cross-recording reference lap (F7)** — pure numpy, pacer-free. A `ReferenceLap` value object holding ANOTHER recording's best lap as the primary session consumes it: its arc-length curves `(dist, speed, elapsed)` for the Δ charts / lap-table per-corner Δ, plus its racing line **pre-aligned into the primary's local frame** via `reference.fit_loop_to_loop` for the map overlay (suppressed if the closed-loop fit RMS or scale fails its gate). The same transform on its own points (`trace_xy`) is what the Δ family aligns it by **on track** (TRUTH-10): `CornerModel.reference_alignment` matches it against the best lap at the corner boundaries, so a start line placed a few metres elsewhere, or a longer line, is compared where it was driven; with no drawable fit it falls back to the normalized distance fraction. `Session.load_reference(paths)` does the one pacer-backed step (load the 2nd Session headless) + the same-track / has-laps guard; everything else lives here. **Dormant when absent** — no reference ⇒ every "vs best" path falls back to the local best lap, byte-identical.

## `track_match.py`

**Geometry track-match** — decide whether two recordings were shot at the SAME circuit purely from GPS footprint (haversine + location / footprint-size checks): the admission gate for the cross-recording reference ("race a friend's GoPro" off an unknown track). Pure numpy, no pacer / Qt.

## `gmeter.py`

**Vehicle-frame g** — pure numpy, pacer-free. Transforms `ACCL`/`GRAV`/`CORI` (camera frame) into kart-frame lateral/longitudinal g (gravity removed via GRAV; rotate by `conj(CORI)`; project horizontal; align to GPS ENU **per chapter**, then **de-drift the yaw across the chapter** — CORI is gyro-integrated with no magnetometer and creeps 0.08–0.15 °/s, so ONE fit per chapter is only right in the middle laps; the yaw is fitted in overlapping 90 s windows and interpolated per sample). The shipped meter is **MIXED**: lateral is the IMU (r≈+0.90 vs GPS, 96.5 % sign agreement), **longitudinal is the GPS speed derivative** (`long_g_gps`) because the IMU forward axis is vibration-inflated (r≈+0.36) — `long_source()` says so and `gmeter_overlay.source_label` prints `"IMU lat · GPS long"` rather than one sensor's name. Cross-checks both against GPS-derived g and falls back **wholly** to GPS (`source="gps"`) if the IMU is absent, the lateral correlation is below 0.4 (a helmet cam), or the recording's own `GRAV` disagrees with its own `ACCL` by more than 20° (`axis_check` — the guard on the one assumption no downstream fit can absorb; see the axis-convention bullet below). Precomputed at load; `at_time(t)` is a cheap lookup. The output series is **not the sensor's raw rate**: ACCL arrives at 200 Hz and is boxcar-filtered over `LAT_SMOOTH_S` (0.15 s) and resampled to `OUTPUT_HZ` (50 Hz) before anything downstream sees it. Both constants are PUBLIC for the same reason `LONG_SMOOTH_S` is - the Stats page's lateral-g distribution is a distribution of this series and owes the reader its filter, read here rather than retyped there. The two axes are **not on one window** (0.15 s lateral against 0.35 s longitudinal), so everything built on `hypot(lat, long)` - the g-g cloud, its p98 envelope ring, the dial's `|g|` - mixes two bandwidths; measured on both D24 pairs and KEPT (matching them moves the envelope ~1 % and costs 12-20 % of peak lateral g), with the asymmetry stated in the friction circle's own tooltip instead - see gmeter's ONE MAGNITUDE, TWO WINDOWS block. See [docs/gmeter-validation.md](gmeter-validation.md).

A classic friction-circle g-meter overlaid on the video, synced to playback. Toggle with the
**`G`** button under the video. Its **lateral** axis is the GoPro's real accelerometer (`ACCL`);
its **longitudinal** axis is the GPS speed derivative — see "Mixed on purpose" below.

- **Core binding (additive).** `pacer/gps-source` now parses, alongside GPS, three IMU streams on
  the **media clock** (so they sync to the video / span chapters like GPS): `ACCL` (200 Hz, m/s²),
  `GRAV` (60 Hz, gravity unit vector), `CORI` (60 Hz, camera-orientation quaternion). New
  datatypes `IMUSample` (t,x,y,z) and `QuatSample` (t,w,x,y,z); read via
  `read_accl/read_grav/read_cori`. GPS parsing/timing is untouched.

- **The axis convention is fitted, not read — and is now GUARDED (`gmeter.axis_check`).** GoPro
  moved the IMU between models, so the raw element order differs by camera and the container says
  so in GPMF's `ORIN`/`ORIO` (readable as `pacer.RawGPSSource.read_imu_orientation`, printed by
  `studio.dev.diagnose`, pinned per camera generation by `tests/test_imu_orientation.py`). The
  transform deliberately does **not** reorder by it: those fields exist only on `ACCL`/`GYRO` —
  `GRAV`/`CORI`/`IORI` carry none on any camera — and `GRAV`/`CORI` ride the **raw** frame, so the
  one fitted permutation is rank 1 of 48 on a HERO8 (`zxY`), a Max (`XzY`) and a HERO13 (`ZXY`)
  alike, while the ORIN-honouring alternative ranks 36th/17th/15th. What the field was standing in
  for is measured per recording instead: while the kart is unloaded the accelerometer *is* gravity,
  so `GRAV_PERM(GRAV)` must point where `ACCL` points (measured 1.5–9.4° on six real recordings;
  the nearest damaging frame error is 32–82°). Over 20° the IMU path is refused and the meter falls
  back to GPS — a wrong axis map is otherwise **silent**, since `ACCL − 9.81·ĝ` with a mis-framed ĝ
  *adds* gravity and Pearson r cannot see the constant it leaves behind.

- **Camera→kart transform (`gmeter.py`).** Remove gravity (`ACCL − 9.81·ĝ`, ĝ from `GRAV`
  permuted onto the ACCL axes), rotate to world by `conj(CORI)` (CORI stores world→camera),
  project onto the horizontal plane, then split per-sample into **longitudinal** (along the GPS
  velocity) and **lateral** (perpendicular) g. The one free DOF — CORI-world yaw vs GPS north —
  is fit **per chapter** against the GPS-derived g (CORI resets each chapter; a single global fit
  fails: lateral r collapses 0.90 → 0.10). All precomputed at load; the overlay does a cheap
  `session.g_at_time(t)` lookup at the ~30 Hz tick.

- **…and the yaw DRIFTS inside a chapter, so one fit per chapter is not enough.** CORI is
  gyro-integrated with no magnetometer, so its world reference creeps — measured **+0.08 °/s**
  (D24) and **+0.15 °/s** (Sandown), i.e. 130–200° end-to-end over a ~27 min chapter. A single
  per-chapter fit is therefore only correct where the drift crosses its mean (the middle laps);
  toward either end the g comes out rotated, which scales lateral g by `cos(error)` and eventually
  **inverts** it — the per-lap lateral *gain* tracked `cos(residual yaw)` on every lap of both
  recordings, which is why **r alone cannot catch this** (r stayed high while the gain fell to
  0.28). So the yaw is fitted in **overlapping 90 s windows** and interpolated per sample, with
  gates on moving samples / real cornering / acceleration-direction spread (near-collinear vectors
  fit noise). Lap-1 gain on D24 went 0.28 → 1.05.

- **Mixed on purpose, and the dial says so.** The loader also derives g from the GPS trajectory
  (`long = d|v|/dt`, `lat = v²·curvature`) and prints the agreement at startup. On the test
  recording (kart-mounted cam) **lateral r ≈ 0.90 with 96.5 % sign agreement** — so lateral ships
  from the IMU. Longitudinal does **not**: the forward axis is vibration-inflated (r ≈ +0.36,
  ~2× RMS), so the dial's braking/accel axis is the **GPS speed derivative** instead
  (`GMeter.long_g_gps` / `long_source()`). A bare source name would misattribute one of the two
  axes, so `gmeter_overlay.source_label` composes **`"IMU lat · GPS long"`** — stated in a sentence
  on the g-meter toggle's tooltip (`source_sentence`), which is where the dial's face used to print
  it at 6.5 px. If the lateral correlation is below 0.4 (a head-dominated **helmet cam**) or the IMU is
  absent (older GoPro), the meter **falls back wholly to GPS-derived g** (`source="gps"`) rather
  than shipping garbage. See [docs/gmeter-validation.md](gmeter-validation.md) for the full
  numbers.

## `rotation.py`

**Measured body yaw rate** — pure numpy, pacer-free, Qt-free. The app's FIRST measured rotation channel: it projects the GoPro's `GYRO` vector (rad/s, ~200 Hz, read by `ingest.read_gyro` — pacer read ACCL/GRAV/CORI for eight releases and never read the gyroscope) onto the gravity direction from `GRAV`, permuted onto the gyro's element order by the SHARED `gmeter.GRAV_PERM`. That makes it a road-plane yaw rate independent of camera tilt; roll and pitch do not leak in. `+ = left`, the same sign as `corners.lap_curvature` and `gmeter.lat_g`. **No integrated angle and no bias subtraction** — rate is drift-free where an angle is not (CORI's own gyro-integrated yaw creeps 0.08–0.15 °/s), and a bias estimated from the straights measures ~7× larger than the bias the closed-loop test bounds. The **cross-check is the point**: the app already infers rotation twice from geometry (`gmeter`'s GPS yaw rate, `corners.lap_curvature`'s κ) and had no measurement to check them against. `RotationCheck` reports the correlation and the gain against the path-derived rate (`corners.lap_yaw_rate`), and — the only statistic with a GROUND TRUTH — the **closed-lap ratio**: a lap is a closed loop, so the integrated yaw over it is exactly 2π. Measured on the D24 pairs the gyro lands at **0.983 / 0.975 × 2π** and the path-derived rate at **1.001 / 1.001 × 2π**, so the ~×0.89/×0.92 gain between them is the sensor's. (This row read **1.102 / 1.065** for the inferred channel until #259: that was a basis error in the reference — κ against the odometer times the GPS Doppler speed — and reading it as a property of the app's geometry is what the exact target caught.) That ratio, not the correlation, is what fails a halved channel (r is bit-identical under ×0.5). **The two channels are also on different CLOCKS, and the row now says so**: `measure_lag` sweeps them against each other at load and reports how far the GPS trace runs behind the gyroscope — **+0.4764 s / +0.4589 s** on the D24 pairs, the whole-recording figure the app installs (the module doc tables every other statistic of it, and why "0.483" names two of them). That is a CONSTANT on the media clock (per chapter +0.499/+0.470 and +0.466/+0.472/+0.444, no seam step larger than the per-lap spread), not the drift a telemetry-axis sweep reads: the two axes differ by ~27 ppm, which slid the old ~0.35–0.40 s figure by 0.10–0.17 s across a session. It is not the filters either (every window here is centred; switching each off moves it ≤ 0.05 s), and **which stream is late was settled against the PICTURE** — yaw measured from the decoded frames sits with the gyro (−0.096…+0.073 s over 13 one-lap windows spanning every chapter of both recordings) and not with the GPS (+0.03…+0.49 s). Nothing is shifted to match; the offset is STATED beside the correlation it depresses. Built at load off `read_recording`'s shared chain, re-taken over the valid laps when the timing lines change (`rotation.recheck`, the load's lag measurement carried over, never swept again), and read through `Session.rotation_cross()`, which the Stats page's DATA TRUST **Rotation cross-check** row surfaces. `Session.yaw_rate_at_time()` / `has_rotation` have **no app caller yet**: the golden dump samples them, which is what pins the channel's per-sample series. Tested in [`tests/test_rotation.py`](../../tests/test_rotation.py) and [`tests/test_quality_strip.py`](../../tests/test_quality_strip.py).

## `media_clock.py`

The **telemetry→media clock conversion** — pure numpy, pacer-free, Qt-free. Laps are timed on the GPS9 **true** clock (that is what `docs/ACCURACY.md` validates against a transponder) and the video plays on the **media** clock; the media clock runs **~27 ppm fast**, so the two drift apart by **up to 0.15 s on D24's 0060 and 0.22 s on 0062, growing with position through the recording** — the app's largest overlay-vs-picture error, and *not* a seam effect (it steps by 0.0001 s across a chapter boundary). `fit(telemetry, media)` reduces the two axes `load.py` already has to **ONE affine map per recording**; the exporter and `player_pane` convert through it at their seam, and **nothing upstream of the seam changes** (the golden gate moves by 0 over 164,289 leaves). It is a **fit, not a per-sample lookup**, because the naive per-sample media time is itself quantised: a 1.001 s GPMF payload holds 9, 10 or 11 fixes laid out evenly, so an individual fix's media time is wrong by up to ±0.05 s whenever the count is not 10 (28 ms rms on both recordings) while the relation underneath is affine to **1.5–2.5 ms** (the residual smoothed over 300 s; a quadratic term buys nothing). Refuses a fit and returns IDENTITY when there is nothing to convert (a GPS5 camera), too little trace, or an implausible rate/offset/residual. Tested in [`tests/test_media_clock.py`](../../tests/test_media_clock.py).

## `chapters.py`

Pure-Python (no `pacer`): the GoPro chaptered-filename parser, sibling **discovery/grouping** (same recording number, same folder, ordered by chapter), the **not-video guard** (`is_mp4_container`/`split_non_mp4`/`skipped_notice` — an 8-byte ISO-box-header probe, so one file wearing a chapter's name and holding something else cannot take a whole recording's load down), and the **`ChapterMap`** global↔chapter time mapping (per-chapter offset table) — which also **carries the recording's `MediaClock`** (below), because the map is the object the video layer receives per recording. Unit-tested in [`tests/test_chapters.py`](../../tests/test_chapters.py) + [`tests/test_unreadable_chapter.py`](../../tests/test_unreadable_chapter.py).

A long GoPro recording is split, at a file-size limit, into **chapters** (`GX<CC><NNNN>.MP4`:
prefix, 2-digit chapter `CC`, 4-digit recording `NNNN`). Every GUI door — a drop, **File ▸
Open…**, the welcome's **Open a recording…** — opens the whole recording: the chapter's siblings
(same recording `NNNN`, same folder, ordered by `CC`) chained into one continuous session. The
command line loads exactly the chapters it names; **`--full`** (or `--chaptered`), or **File ▸
Load full recording** in the UI, chains the rest — see [Chaptered sessions](#chapterspy).

A long GoPro recording is split at a file-size limit (≈12 GB ≈ 28 min for 4K) into **chapters**
that share a recording number and increment a chapter index, e.g. recording 0062 =
`GX010062.MP4` + `GX020062.MP4` + `GX030062.MP4`. They are contiguous in time (split mid-lap,
not at a lap), so a lap can span a chapter boundary.

- **Whole in the GUI, explicit on the command line.** A drop, File ▸ Open… and the welcome's
  Open a recording… all go through `StudioWindow._open_recordings`, which chains the siblings
  (`chapters.discover_siblings`: same recording `NNNN` + same prefix, same folder, ordered
  ascending by chapter `CC` — never mixes recordings; a single-chapter recording loads
  gracefully). File ▸ Open used to load the picked file alone, and on a new recording that
  decided the first-open debrief, PB and focus list on part of the session (QA NEW-1). The
  command line goes through the same door without the sibling expansion (`--full`/`--chaptered`
  adds it), and `chapters.load_order` — also `Session.load`'s backstop — chains any list in
  chapter order, once each (QA NEW-2). Part of a recording (`chapters.part_of_recording`: a strict
  subset of the chapters on disk, or a chapter missing — or skipped — between two on disk; a
  recording missing only its first chapters is whole) decides no verdict; **File ▸ Load full recording** reloads the whole, and a missing
  chapter is named in the notice.

- **A sibling that isn't video (`chapters.split_non_mp4`).** Discovery groups on NAMES, so a file
  wearing a chapter's name and holding something else is handed to the loader with the real ones,
  and `GPMFSource` then fails the WHOLE recording (`Failed to open file`). `Session.load` drops
  such a path first — an 8-byte ISO-box-header probe, never a decode — loads the intact chapters,
  records the rest on `session.skipped_chapters`, and the window NAMES them in its one untimed
  session notice. A chapter it cannot CHAIN — truncated (the opener refuses its telemetry), locked
  or gone (`ingest.chapter_refusal`) — is skipped the same way, with that reason on
  `session.skip_reasons`, and held to the missing-chapter rules: one between two loaded chapters
  is a gap (`chapters.absent_chapters`: no verdict, its join lap never a clean lap), one at either
  end leaves a recording that starts later or ends earlier. Discovery itself is left alone
  deliberately: `sidecar`/`library` key a recording on `discover_siblings(...)[0]`'s stem, so filtering there would re-key the user's saved timing
  lines onto the next chapter. Nothing loadable at all raises instead of returning an empty session.

- **Chapter offset table (`chapters.ChapterMap`).** Per-chapter **video-track** durations give each
  chapter a global `offset` (cumulative prior durations); chapter *i* covers global
  `[offset_i, offset_i+dur_i)`. `to_local(global_t) → (i, local_t)` and `to_global(i, local_t)`
  are the global↔chapter mapping the video layer drives source-switching with. The GPMF track's
  own duration rides along on each `Chapter` for `desynced_chapters()` — GoPro's contract is that
  the two match in every chapter but the last, and on the ten GoPro sample clips the last-chapter
  exception runs from −0.701 s to +0.934 s, so building offsets from the GPMF length was ~1 s of
  phantom offset waiting for a chaptered recording to exercise it.

## `data_quality.py`

**Data-quality signal** — the timing-**accuracy** axis (orthogonal to the timing-**trust** surface): classifies per-sample clock provenance (GPS9 true clock vs media-clock fallback) + the gate's dropped-fix fraction into the degraded verdict + banner lines. Pacer-free value object. Also **`QualityTimeline`** — the same fact per SECOND of recording rather than once for the whole of it, which is a different verdict often enough to be worth both: on the D24 pair the two come out INVERTED (0060 rejects **no** fix and yet 17 of its 38 laps contain a second outside the GNSS good band; 0062 rejects 1 % and every one of those is in the 48 s before the kart moves, so no lap inherits anything but good). Classes follow the standard GNSS DOP rating table, bounded by `_signal`'s own `MIN_FIX`/`MAX_DOP` so the strip and the quality gate cannot disagree; a GPS5-era camera that reports no per-sample quality grades `UNREPORTED`, never `GOOD`. `worst_between` is the single "a lap inherits its worst cell" fold, shared by `Session.lap_quality` and the strip's pixel columns. Also **the QUALITY-MARKER VOCABULARY** — the per-marker decision about which UK Government Analysis Function table symbols pacer adopts (`[e]` `[p]` `[u]` `[b]`, on the EXPORTS only), which it refuses and why (`[x]` `[z]` `[r]` `[f]` `[c]`), and the one house mark with no standard equivalent (⊘ EXCLUDED). `break_in_series` is the `[b]` condition — a skipped or desynced chapter, never a plain seam. The in-app marks stay where they are; read that note before adding one to either side. A THIRD surface family is decided there too — a **burned frame of video**, which has no key, no hover and no margin for a legend, so it takes **no codes at all**: `burned_timing_stamp` returns the app's own WORDS (PROVISIONAL / ESTIMATED / GPS LOW, the lap panel's own chip vocabulary) for the session-wide conditions that qualify something the frame actually shows, and refuses `[b]` (a clip is one window, not a series) and the per-lap dropout ⚠ (it would raise and drop mid-clip in the session scope).

## `chart_stats.py`

**Qt-free, pacer-free numpy** behind the charts' instrument layer: `interval_stats` (the datum interval, endpoints interpolated onto the cursors and counted, a trapezoidal mean, a least-squares slope per SECOND), `window_stat` (the six visible-range reductions), and `steepest_losses` (the Δ-loss ranking). It owns the two constants the feature is really about and the measurements that set them: `SLOPE_MIN_INTERVAL_S = 1.0` (below which a slope over 10 Hz GPS is mostly noise — a noise-injection sweep at 0.1–3.0 s on two real recordings) and `DEFAULT_LOSS_WINDOW_FRAC = 0.03` (the narrowest window clearing 10× the Δ curve's own noise, and just under the shortest detected corner; the two criteria that FAILED to decide it — pick stability and corner alignment — are recorded there too). Tested in [`tests/test_chart_instruments.py`](../../tests/test_chart_instruments.py).

## `map_render.py`

The **pure-numpy core of the track map** (extracted from `map_view.py`; every function is numpy-only and paints nothing, though the module is not Qt-free at import — its one `theme` constant, `MAP_RAINBOW_N`, pulls Qt in; pinned in `tests/test_layering.py`'s `QT_REACHING`): value→bucket quantization (`bucketize`), per-bucket draw-array grouping (`bucket_polylines`), grid→points Δ resampling, the local gain/loss rate (`delta_rate`), and the per-channel rainbow computation (speed / Δ / Δ rate / grip / brake-throttle / elevation). Unit-tested standalone (`test_map_render`).

## `units.py`

**Speed unit** — the single source of truth for km/h ↔ mph **display** (pacer-free AND Qt-free: pure math + string helpers). All analysis values stay km/h; this converts only at the display boundary. Distances stay metres.

## `gearing.py`

**Gearing arithmetic** (pacer-free AND Qt-free): engine RPM from road speed for a single-speed kart, speed ÷ tyre circumference × rear/front teeth × 60. The class gate is STRUCTURAL: `single_speed` hands out the only object that can make a number, and returns None for a shifter (six ratios, so a speed names none) or an unstated class. **Wired to no surface, on purpose**: the inputs would live in the session record and the owner has none, so a readout would show on 0 of 4 recordings (`docs/refused-2026-09.md` §11). Its one caller is `dev/probes/p14_rpm_audio.py`.

## `app_support.py`

**Where the seven stores (and the session log, `logsetup.py`) live, and the rule that keeps tests out** (stdlib only): every store's `_app_support_dir` seam resolves through `resolve()`. `PACER_APP_SUPPORT_DIR` wins; with `PACER_APP_SUPPORT_JAIL` set, or when the entry script is a file in `tests/`, the first resolution makes a temp jail, exports it to child processes and removes it at exit; otherwise it is the user's real `~/Library/Application Support/pacer`. CTest sets the flag on every registration and `dev/_jail.py` exports its jail, because an in-process patch never reaches a child process. Added after a `ctest` run wrote a `stadium` fixture row into a real `library.json` (H8); pinned by `tests/test_app_support_jail.py`, including the control that the app still resolves the real directory.

## `logsetup.py`

**Where the app's diagnostics go (E2)** — stdlib only, Qt-free: `configure()` (called first thing in `app.main`, and again, idempotently, by `app.install_excepthook`) points the root logger at stderr, in the format the dev console always had, AND a rotating `<app-support>/logs/pacer.log` (512 KB × 2 backups, 1.5 MB at most), because a Finder-launched `.app` has its stderr on /dev/null. The path resolves through its own `_app_support_dir` seam like every store (registered in `dev/_jail.py` and the golden dump; `tests/test_app_support_jail.py` opens it in a jailed child). Best effort: an unopenable log, or a write that fails mid-session (a full disk), leaves stderr and says so once. Idempotent. Each record is flushed as written, so it is on disk before a crash; the excepthook logs its traceback here, and the crash dialog names `active_log_path()`. Measured in bytes, and a record capped at 32 K characters, because the stdlib's rollover counts characters and writes an oversized record whole. **A native crash lands here too (RISK-6):** `configure()` points `faulthandler` (every thread) at the same file, through an append stream of its own that no rollover or failed write closes, re-armed onto the live file after each rollover (a stream opened before it follows the rename to `.1`, then to a deleted file); a process that enabled faulthandler itself (`PYTHONFAULTHANDLER`, a test file's own `enable()`) keeps it. Every `except` handler in the shipped app reports through `logging`, never `print()` — `tests/test_log_completeness.py` holds that. Pinned by `tests/test_session_log.py`, whose crash children really SIGSEGV but chain to `_exit`, so the suite leaves no macOS crash report.

## `library.py`

**Session library (F8)** — pure path/JSON, pacer-free (the sidecar's twin): a versioned local index at `~/Library/Application Support/pacer/library.json` (atomic tmp+`os.replace`, app-support dir auto-created). One entry per **recording fingerprint** (GoPro prefix + recording number, e.g. `GX0062`, so a single-chapter and a full chaptered open of the same recording share ONE entry — re-opening **updates in place**, no duplicate; the pre-2026-06-18 `<stem>|<duration>` rows are re-keyed and merged by the v4 migration). An open that covered **fewer of the recording's chapters** than the stored row never displaces it (the command line can load one chapter); the same chapters or more replace it, except that a provisional open (a load, or Library ▸ Update; never a timing edit in the open session) that detected no circuit leaves a verified row at a named circuit whole (re-pointing only its paths when the same files moved; Update counts it "kept" and does not offer it again), and keeps a provisional row's circuit name (`_verified_row_outlives`, `_keeps_its_circuit`). Each entry carries track / date (GPS9 wall clock) / lap count / best / theoretical / paths. `load` **self-heals to a safe empty index** on ANY corruption (same philosophy as the sidecar revert guard); `upsert_and_save` is the post-load call; `pb_series(track)` extracts the dated best-lap progression. `_app_support_dir` is the single seam the tests monkeypatch (never the real `~/Library`). The values are fed from **`Session.library_entry(paths)`** (pacer stays on the Session side).

## `track_db.py`

The persisted **track database** (pacer-free): a JSON store of named circuits — each with its start/finish (+ sector) lines in lat/lon and a detection centroid/bbox — in the app-support dir, plus the built-in Daytona MK seed. Auto-detect on load + File ▸ Save as track… write here. Mirrors `library.py` (atomic write, corrupt-file self-heal). It also owns the EDITING half — `rename_track` / `remove_track` / `restore` — which takes a `tracks.json.bak` copy before either destructive act and **refuses** a blank name, a name already in use, and any edit to a built-in the user's own file does not hold (the seed sits *under* that file, so the edit would silently do nothing or fork one place into two circuits). A delete deliberately leaves every analysed session alone; a rename must be carried into `library`/`focus`/`session_record`, which key on the name.

## `session_record.py`

The **session record** (pacer-free AND Qt-free): one record per recording — conditions + temperatures, tyre set + laps on it, cold/hot pressures with their unit, chassis / gearing / axle / seat, notes — keyed by the **library fingerprint**, in `session_records.json` beside the library. Why it exists: the index stores the RESULT and nothing about the conditions that produced it, so every cross-session comparison the app offers silently assumed like-for-like. **No network, ever** — conditions are typed by the driver (a weather API was considered and rejected; see the module docstring). Follows `library.py`'s persistence discipline (read schema version + forward migration, `.bak` before any un-round-trippable overwrite, atomic write, one bad record dropped not the file, clear/forget/restore each keeping a copy) and is **stricter in one place**: a newer file's unknown per-record fields survive a round-trip, because a library row is re-derivable from the footage and a hand-typed pressure is not. Also owns `prefill` — the carry-forward that makes the form fast enough to actually get filled in.

## `marks.py`

**Marks** (pacer-free AND Qt-free) — the one surface in the app that records a CONCLUSION rather than a measurement: a moment or a range on the recording with a type, a colour and a note ("baulked here", "kerb", "that was the one"), modelled on Foxglove's Events. TWO KINDS, and only one is ever written: **manual** marks are the whole content of `marks.json` (keyed by the library fingerprint), while **auto** marks are DERIVED on every load from the detectors the app already ships — `gapfill.find_gaps` over a lap's kept points (the very call behind `Session.lap_has_dropout`), `Session.excluded_lap_ids`, and the `QualityTimeline` the scrub bar's quality strip paints. That split is the honesty rule made structural: a stored auto-mark could outlive or contradict its detector, so it has no independent existence and `_valid_mark`/`_kind` refuse one on the way back in. **A mark anchors to (chapter stem, seconds into that chapter)**, never to a global media second — the store key strips the chapter index, so one key serves a single-chapter and a full chaptered open whose global clocks differ by whole chapters, and the offsets are re-measured video durations. MEASURED on the owner's recordings: 0 dropout and 0 excluded-lap marks anywhere, and 1 degraded mark in total (the 49 s block where 0062's receiver acquires its lock) — `MIN_DEGRADED_S` carries the run-length census behind the 5 s cut, and what it suppresses is COUNTED, never silently dropped. Persistence follows `session_record.py` item for item, and is stricter in one: `_backup_unsafe` backs up everything `load` would have thrown away, not only what it could not parse.

## `sidecar.py`

**Sidecar JSON persistence** of the user's start / sector timing lines, saved next to the MP4 as `<first-chapter stem>.pacer.json` so they survive a restart. Endpoints stored as ABSOLUTE lat/lon (NOT local metres — the local origin shifts with the cleaned-trace bbox). The library's persistence twin.

## `prefs.py`

**User preferences** — a tiny JSON store next to the library (same app-support dir, same `_app_support_dir` monkeypatch seam, same atomic write). UI state (last-dir, units, palette, excluded-strip toggle, the lap panel's active tab, the grid-splitter sizes); kept separate from the library catalogue. **This is the store that did NOT have the discipline** — no version read, no backup — so one bad byte plus any write silently wiped every choice (fixed in #222). Copy `library.py` / `track_db.py` / `session_record.py`, not this file's history.

## `demo.py`

**Demo recording resolution** for `--demo` / the welcome's demo button: resolves the SYNTHETIC demo session (`studio/dev/make_demo.py`; fetched once at runtime, never committed) via `PACER_DEMO_MP4` → cache (one folder per pinned tag, so an older demo's copy is never found again) → the pinned demo-data pre-release's asset (`_DEMO_TAG`), kept only if its sha256 is the pinned one. The clips bundled in the `.app` have no real laps, so a first-run user would see an empty studio without this. `demo_available()` is the OFFLINE half (env/cache, no network) and picks the welcome button's LABEL — "Open the demo (synthetic session)", or "… · N MB download" (`download_mb()`, from the pinned size) when the click will download it. It was born as a gate while the asset was unpublished; once the demo was published, hiding the button left a fresh launch with no demo at all (LEFT-24). The app still reaches the network only on that click or `--demo`.

## `playback_state.py`

**PlaybackState** — the single owner of the per-frame playback / scrub / auto-follow cursor (the "what time / lap is shown" state that used to be smeared across StudioWindow + the two controllers via a callback web). Pacer-free.

## `scrub_controller.py`

**ScrubController** — the plot-cursor scrub cluster, extracted from `app.py`'s StudioWindow: owns the scrub state, scopes the drag to the lap captured at grab, and **coalesces** the seeks + cursor/marker/readout refresh to ≤1 per 30 Hz tick (`apply_tick`); in compare mode the drag is distance-locked across both panes. A Qt-free, pacer-free control-layer collaborator.

- **Draggable plot-cursor scrubber** (a fine, lap-scoped scrub; the full-video slider stays as-is):
  the speed + delta cursors are `movable` `InfiniteLine`s. Dragging either seeks the video **within
  the lap the playhead is currently in**, clamped to that lap. `plots_view` stays pacer-free — it
  emits only the raw plot-x + the shared axis mode (`scrubMoved(x, mode)`); `ScrubController`
  (`scrub_controller.py`, extracted from StudioWindow in PR #40) converts to a media time, seeks,
  and re-syncs both cursors + slider + map marker. The x↔media-time mapping lives
  in `session` (pure numpy on cached per-lap `(times, dists)`): `media_time_at_plot_x` /
  `plot_x_at_media_time`. Both plots share ONE x-axis and are permanently **x-linked**, so a given
  moment maps to the **same x** on both and the cursors coincide vertically. Source of truth is the
  media time. **Throttle + pause/resume:** seeks coalesced to **≤1 per 30 Hz tick** (latest target
  wins) so 4K HEVC stays responsive; pause-on-grab / resume-iff-was-playing. **No feedback loop:**
  the drag ignores the playback tick (`_user_dragging`) and programmatic `setValue` is
  `_suppress`-guarded. Tests in `tests/test_scrub_conversion.py` + `tests/test_controllers.py`.

## `compare_controller.py`

**CompareController** — the dual-lap compare-mode cluster, extracted from StudioWindow: owns the on/off flag + the pinned (A,B) lap ids, the enter/exit orchestration (suspend/restore auto-follow, re-seek both panes to their lap's start line) and the per-tick upkeep (pane times, "Δ vs other" badges, secondary g, and the map **ghost** — lap B's kart placed at `index_at_time(t_b)`, the same `t_b` the Δ badge used, cleared on exit). In a **cross-recording** compare pane B's picker lists every **comparable** lap of the reference recording (`Session.reference_lap_choices()`), opening on the adopted one; picking another moves pane B's footage, window, Δ badge and ghost but **not** the Δ charts/table, which stay on the adopted reference lap — the pane's own caption says so whenever the two differ, because the fit behind a ghost line costs 0.21–0.56 s a lap and the Δ baseline is a session-wide quantity, not a pane's. Pacer-free; its own code paints nothing, but it is **not** Qt-free at import — it takes the app's single Δ formatter from `theme` and `PaneSpec` from `video_view`, both of which import Qt (pinned in `tests/test_layering.py`'s `QT_REACHING`).

## `export_controller.py`

**ExportController** — every "this leaves the app" flow, lifted out of `StudioWindow` (§7.1): the File ▸ Export menu's enablement, the data writers' Qt side (laps / channels CSV, the HTML report, the clipboard summary), the shareable lap card, and the whole overlay-video flow — options picker, size estimate, worker, progress dialog, failure table, completion card. The first worker of every video queue carries `export_video.guard_free_space` over the WHOLE queue as its `preflight`, so the disk is asked once, off the UI thread, before a frame is decoded. The window holds it as `self.exports` and builds it BEFORE `_build_menu`, which wires the File ▸ Export actions straight to its methods. Same pattern as `scrub_controller` / `compare_controller`: one object, one cluster, and nothing reaches window state except through `self.win`. The import is one-way (app → controller), which is why `STATUS_MS` is passed in at construction and `ExportChoice` moved here and is re-exported from `app`. NOT Qt-free — it opens the dialogs (pinned in `tests/test_layering.py`'s `ALLOWED_QT`).

## `library_controller.py`

**LibraryController** — what pacer REMEMBERS about the driver, lifted out of `StudioWindow` (§7.1, after the export cluster): the session-library index (the load-time upsert and its **PB moment**, the post-drag / Save-as-track refresh, the exclusions both share), the PB card's lifecycle and keep-out, **File ▸ Library…** with the privacy controls injected into it (forget / clear / restore / reveal / back up), **Open Recent**, the **session records** (File ▸ Session record…, the Library's editor, the lap panel's chip), the per-track **focus list**, and the **saved-tracks manager** (the rename that re-keys library + focus + records, the delete that re-keys none). It holds the **first-open verdict**: every `update_library` resets and decides its flags (`opened_new`, `pb_standing`, `previous_pb`, `degraded_first_open`, `demo_preview`, `waiting_for_whole` / `_line` / `_name`), and the window reads them in `_land_on_debrief` (does this load land on the debrief, with which PB line) and `_session_notice` (what waits, and why) — all but `previous_pb`, the row a new PB beat, which is read where that PB is offered: `offers_pb_compare` (the debrief's compare button), the window's `_sync_coaching_menu`, `_compare_with_previous_pb` and `_build_share_card` (through `card_pb`: on a first open and a re-open alike, `_decide_card` judges the card against the Library as it stands, without the recording's own rows or its heat's other cameras, so the mark follows the session and the Library, not which open this is). Those paths are under [the first-open freeze](../../docs/DECISIONS.md#the-first-open-freeze). The boundary is MEASURED, not chosen: those pieces call each other in a cycle (the records call `_library_excludes`, the library dialog calls the records and the track manager, the refresh and the rename call the focus list), so the five library/PB methods alone were not separable. The window holds it as `self.library_ctl`, built BEFORE `_build_menu`; the marks, `_reveal_in_finder` (shared with the export controller) and Save as track stay on the window, as do the two facts the window itself reads (`_library_unwritable`, `_pb_toast`). One-way import like the export controller: `STATUS_MS` is passed in, and its logger keeps the `studio.app` channel name. NOT Qt-free — it opens the dialogs (pinned in `tests/test_layering.py`'s `ALLOWED_QT`).

## `app.py`

**StudioWindow** — the window SHELL, not the panels: the menu bar and shortcuts, the status bar's one untimed **session notice** (`_session_notice` composes it from live state — trust, skipped chapters, a partial recording, an unreadable track DB, a library or sidecar write that failed), the async load state machine + its workers and the welcome / loading overlays, the marks, and the top-level crash reporter (`sys.excepthook` + `threading.excepthook` + the Qt message handler). *Assembling the panels is `central_view.py`'s job* — this row said it was this one's for long enough to be worth stating. **File ▸ "Load reference recording…" / "Clear reference"** (F7) drive `Session.load_reference` / `clear_reference` and refresh the Δ charts / map / lap-table on the new baseline; a permanent status-bar **chip** shows which reference is active (hidden when dormant). **File ▸ "Library…"** (F8) opens the session-library dialog (built by `library_controller.py`); a successful `_load` **post-UI** hands the recording to `LibraryController.update_library`, which upserts it into the index — except part of a new recording and a new recording on an untrusted start line, which both wait (`waiting_for_whole` / `waiting_for_line`), the demo, which is never indexed, and the bundled sample or a recording with no valid lap (`_library_excludes`) (fully guarded — a library-write failure never disrupts the load; an OSError also raises a session-notice clause, because an unwritable app-support dir means the Library and the whole PB history silently never see this session, and anything else is our bug and is logged only). **File ▸ "Export overlay video…"** (F9, a separate dormant entry, greyed until a session loads) opens the **export picker** (`_ask_export_options`, every row **persisted** via `_remember_export_prefs` so the choice survives the relaunch, not just the window): **scope** (this lap / best lap / all laps as one file each / full session) × **run-up** × **shape** (source / 9:16 / 1:1) × **source frame** (crop / fit) × **contents** (burned in, or overlay-only with alpha as ProRes 4444 or a PNG sequence) × **resolution** × **quality** → an `OverlayConfig` + an `ExportChoice`. `export_video.build_scope_specs` turns that into ONE spec per output file, and `_run_video_export` renders them in order on a worker `QThread` behind a single cancellable `QProgressDialog`. **File ▸ "Export comparison video…"** is its own entry beside it, gated on a FOURTH predicate the others do not have — two panes actually pinned in compare mode right now — because it is the one export whose subject is live UI state rather than the session. It reads the pair off `CentralView.compare` (never asking for it a second time, so the dialog cannot disagree with what is on screen), asks only layout × resolution × quality, and reaches the SAME modal / cancel / failure / completion path through a renderer FACTORY on `VideoExportWorker` — injected rather than branched on the spec, because a compare needs a second Session (a cross-recording pane B's) and that has no business being on a spec.

## `central_view.py`

**CentralView** — the session-scoped central widget for ONE loaded recording: owns the panels (video / map / plots / the **tabbed lap panel** — one `QTabBar` over one `QStackedWidget`: Laps | Corners | Stats | Coaching | Marks, digits 1-5, every page full-height / diff-box / chapter banner), the compare + scrub controllers, the shared `PlaybackState`, the per-frame `tick()`, and the **layout gestures** — per-panel maximize (⛶ header button / double-click, splitter-size snapshot + restore), the video-focus fullscreen handoff, and **persisted layout** (active tab + debounced grid-splitter sizes via prefs). StudioWindow `setCentralWidget`s a fresh one per load (old one disposed as a unit).

- **Charts auto-follow the current lap (`central_view._follow_current_lap`, UI-only):** the charts always show
  **whichever lap the playhead is in vs the best lap** — as playback (or a main-slider scrub) crosses
  a lap boundary they switch to the now-current lap, keeping best as the reference overlay; the table
  `▶`/selection + map overlay stay coherent. It's a cheap **edge check** on `session.lap_at_time(t)`
  in the existing 30 Hz path (`_apply_readout`): re-selects only on an **actual lap change** (no
  per-tick thrash), **holds** the last lap through a lead-in/between-laps `None` region, and uses the
  **programmatic `table.select`** (signals blocked) so it emits **no seek** and never fights playback.
  A just-made manual selection (incl. a multi-lap comparison) is **preserved while paused** and
  replaced by `[current, best]` only once playback moves on. Because the current lap is always among
  the displayed laps, the **scrub cursor / Δ box / hover work in the followed lap**.

- **Live Δ/speed readout + delta-plot hover dot:** an always-on box above the plots
  (`central_view._update_diff_box`) shows the **current-moment Δ + speed**, updating live as the
  video plays or the cursor scrubs. Only the **Δ run** is coloured — green when meaningfully ahead,
  red when behind, neutral within ±`theme.DELTA_EVEN_EPS_S` of zero; the speed beside it stays the
  neutral text colour (`central_view._HeroReadout` paints the two runs). Its **default reference is
  the IDEAL lap**
  (`Δideal`, from `session.delta_to_ideal_at` on the memoized envelope grid), because that is the
  target the rest of the app is built around; a **`vs ideal` chip** flips it to lead with
  `session.delta_at_lap` instead, named `Δbest` (or `Δref` against a loaded reference lap). **Whichever number is not leading is in the box's
  tooltip** — re-prioritized, never removed. The lead is gated on the ideal being a real
  *composite*, and on the **state, not the chip**: where one lap is quickest through every segment
  the "ideal" IS that lap, so leading with it would print `Δideal +0.00 s` on the app's largest
  surface; `_sync_ideal_readout` disables + unchecks the chip there and says which case applies.
  The delta plot additionally shows a **hover dot**
  (`ScatterPlotItem` + `TextItem` on `scene().sigMouseMoved`) that snaps to the nearest delta-curve
  sample under the mouse and labels its Δ value (+ distance/time there), independent of the playback
  cursor, hidden on mouse-leave. The hover handler is a cheap nearest-index lookup on the cached
  curve arrays (no re-plot); `plots_view` stays pacer-free (the box's values come from `session`
  via `app`; the hover reads only the curve already drawn).

- **UI.** The window title and a banner above the video show e.g. `recording 0062 · 3 chapters`
  and the current chapter (`— chapter 2 of 3`); the banner is hidden for a single file.

## `video_view.py`

The player **shell**: the transport row (play/pause + the **mute/unmute toggle** (🔇/🔊, default muted) + the **playback-speed picker** (0.25×/0.5×/1×/2×, `[` / `]`) + the **g-meter toggle** (`G`) + the compare toggle) and the **global-time slider** around ONE [PlayerPane](../player_pane.py) — or, in **compare mode**, TWO equal panes side-by-side (primary drives all telemetry; secondary is video-only, with per-pane lap pickers + Δ badges). Re-exposes the same `seek`/`play`/`positionChanged` API the app drives. The **playback rate lives here, not on a pane**: `set_playback_rate` fans one rate over every live pane and a lazily-created compare secondary is seeded with it, so two side-by-side laps can never run at different speeds. The telemetry lock is untouched by it — the tick reads the decoder's OWN reported media position, so nothing downstream of the player knows a rate exists (pinned by `tests/test_playback_rate.py`). The scrub row is **two bands**: the groove + its lap ruler, and under it the **GPS-quality strip** (`_QualityStrip`, fed by `VideoView.set_quality_timeline`) — one cell per second of recording, folded WORST-first into each pixel column so a one-second dropout inside a fifty-minute recording still paints. Every x it draws comes from the slider's OWN travel geometry, so cells sit under the instants they grade and compare mode's one-lap confinement re-scales the strip for free. Pinned by [`tests/test_quality_strip.py`](../../tests/test_quality_strip.py).

- **Audio mute (`video_view.py`, UI-only):** a `QAudioOutput` (volume 0.6) + a 🔇/🔊 toggle; **default
  muted on launch** (telemetry tool), the button flips `QAudioOutput.setMuted`.

## `player_pane.py`

One self-contained single-lap player (extracted from the old `video_view.py`): `QMediaPlayer` + `QVideoWidget` + `QAudioOutput`; emits `positionChanged(s)` in **global session time**, exposes `seek(s)` (global) + `is_playing()`/`pause()`/`play()`. Hosts the **g-meter overlay** as a frameless translucent **top-level window** pinned over the `QVideoWidget`'s **top-right** corner and **scaled to a fraction of the video** (a plain child is painted behind the video's native surface on macOS and never shows; its own native window composites above it) and exposes `set_g(...)` / `set_gmeter_lap(...)` (app-fed at the tick, which also re-pins/re-scales the overlay). For a **chaptered** recording it holds the `ChapterMap`, switches source on a cross-chapter seek, and **auto-advances** to the next chapter at end-of-media — one source at a time, one continuous global clock. It is also **the app's one seam between the telemetry clock and the media clock**: every caller (lap seek, scrub, slider, compare fan-out) speaks the telemetry clock the rest of the app speaks, and `seek`/`_on_position` convert in and out through the recording's own [`MediaClock`](../media_clock.py) — so a lap start reaches the decoder as a media position instead of drifting up to 0.2 s away from it (and, within that of a seam, resolving to the wrong chapter file).

- **Video sync** uses `QMediaPlayer.positionChanged`. For sub-frame precision, `QVideoSink.videoFrameChanged` / `QVideoFrame.startTime()` are available (the spike measured them frame-accurate, ~29 ms vs pacer's clock).

- **Video across files (`player_pane.py`).** `QMediaPlayer` plays one source, so the pane keeps
  the ordered chapter list + offsets and: the **emitted position (and the shell's slider) is
  global** (spans the whole session); a `seek(global_t)` maps to (chapter, local) and **switches source** if the
  target chapter isn't loaded (the deferred local seek applies on `LoadedMedia`); and at
  `EndOfMedia` it **auto-advances** to the next chapter and keeps playing from 0. **Known
  limitation:** switching source at a seam reopens the file, so a brief hitch there is expected.

## `map_view.py`

Best lap (faint) + current/playing lap (highlighted) + **freely-draggable** start/sector timing lines + video marker (drag **constrained to the current lap** so it never jumps laps). An **opt-in "Snap" toggle** in the map header (default **off**) snaps just the **released** handle to the nearest trace point (`session.nearest_index`) before the one re-segmentation — the other endpoint never moves. Each lap is drawn as measured (solid) + reconstructed gap-fill (dashed/dimmed) segments. **Corner labels** (`C1…Cn`, from `session.corner_map_markers`) sit at the detected apexes with subtle direction-coloured dots (cyan = left, coral = right, each on a dark canvas rim so it reads on any line colour) — a self-contained overlay, app-pushed; `highlight_corner(cid)` rings ONE apex in the label colour over a dark rim (the consistency panel's click-to-locate cue, F6). **Brake-point glyphs (F5)** — a ▼ at each braking-zone onset (from `session.lap_brake_map_markers`), sized by peak decel, in the lap's series colour — are a second self-contained overlay, app-pushed on lap change and showing **both laps in compare** (the Circuit Tools braking-zone comparison). The full all-laps trace is intentionally not drawn (perf + clarity). A **rainbow track map** header dropdown (Off · Speed · Δ to best · Δ rate · Grip · Pedal · Elevation) paints the **current lap's** line as a channel colour gradient: the channel is quantized into 16 buckets drawn by ≤16 `PlotCurveItem`s (per-bucket pens from `theme.rainbow_colors` — red = slow/losing → green = fast/gaining; NaN breaks + `connect='finite'` hold each bucket's disjoint runs, and dropout gaps are never painted as chords). Speed comes from the cached lap columns; Δ resamples the **existing** 400-grid `delta()` onto the lap's point distances (one `np.interp` — never recomputed). **Δ rate** is that same curve's DERIVATIVE (`map_render.delta_rate`, a centred difference over `RATE_WINDOW_S` seconds of travel) in s/s — a **diverging** channel, so its scale is symmetric about zero (±the 98th percentile of |rate|, so one hairpin's alignment spike cannot own the ramp) and a rate of zero lands exactly on the ramp's mid anchor. It answers "where am I losing it" where the cumulative Δ answers "how far behind am I". **Pedal (est)** (F6) paints the speed chart's own Brake/Throttle band — `session.driving.lap_brake_throttle`'s intensity, fetched, never recomputed (one quantity, one source) — on the band's fixed symmetric [-1, 1], so full brake and full throttle are the band's own two fill colours in either palette; `footage.test_pedal_mode_paints_the_chart_band` checks every valid lap of a real recording. A slim min/max legend shows only while painted; the bucket items rebuild **only** on lap/channel change or re-segment (never on the 30 Hz tick), and OFF restores the exact normal rendering (the overlay items are only hidden — byte-identical). In **compare mode** a second **ghost marker** (smaller ring, lap-B accent `theme.CHART_SERIES[1]`, on a dark plate so the line never shows through it, not draggable) shows the other compared lap's kart at equal elapsed-into-lap — created lazily on the first compare tick, updated by `setPos` only (as cheap as the video marker), and **removed on exit** so the item state returns byte-identical; outside compare the tick path does zero ghost work (instrumented via `ghost_updates`). Unit-tested in [`tests/test_rainbow_map.py`](../../tests/test_rainbow_map.py) and [`tests/test_map_ghost.py`](../../tests/test_map_ghost.py).

- **Timing lines are placed freely** (no snap-to-trace); dragging redraws live and re-segments the
  laps once on release.

- **Lap-scoped marker drag (`session.nearest_index_in_lap`, UI-only):** the red map marker resolves
  to the nearest point **within the current lap** (pure numpy on the lap's cached points) and clamps
  to that lap's time window, so dragging never snaps to another lap across a spatial overlap;
  playback still moves the marker across laps normally. Lead-in (no current lap) falls back to the
  whole-trace nearest.

## `plots_view.py`

Speed (top) + delta (bottom) on **one shared, x-linked x-axis** (dist/time toggle drives both; delta aligned **on track** through each lap's warp → endpoint = laptime diff), so the two cursors always align. The lower chart's baseline is **Δ-to-best by default with the synthetic IDEAL lap drawn over it** (`session.ideal_delta_to_best`, its own pen), and it **switches wholesale to Δ-to-IDEAL — relabelling its axis `Δ to ideal (s)` — when the only lap drawn is the best lap**, whose Δ against itself is a flat zero line. The baseline is carried as a **string key** (`DELTA_BASELINE_*`), not a bool, so a third baseline never has to re-tangle it; the ideal overlay's toggle carries a tooltip for each of the two states where there is nothing to overlay (the ideal already IS the y=0 line; or one lap was quickest through every segment, so the composite is that lap). Downsampled/clipped curves + a synced cursor that is also a **draggable scrubber** + a **hover dot** on the delta curve + subtle **sector boundary guide lines** (`set_sector_lines`, app-fed) + **F5 driving overlays**: **brake-point glyphs** (▼ riding the speed curve at each onset, from `session.lap_brake_plot_positions`) and **shaded coasting bands** (`session.lap_coasting_plot_spans`), both app-fed in the current axis mode and showing **both laps in compare** — pacer-free, it only emits `scrubStarted`/`scrubMoved(x, mode)`/`scrubEnded`/`modeChanged(mode)` (mode = `time`|`distance`); the `ScrubController` converts + seeks, and app owns the live Δ/speed readout box. **THE INSTRUMENT LAYER** sits on top and shares one two-line **readout strip UNDER the charts** (never on them — every numeric surface tried inside the plot rectangle hides trace; see L6-06): a **datum (second) cursor** (`D`, dropped at the playhead, draggable without seeking, capped **A/B by POSITION** so the chart can never disagree with the `A→B` readout) whose interval readout gives Δtime, Δdistance, the value at each cursor, their difference, mean, min, max, the Δ given away across the interval, and a **least-squares slope that is REFUSED under 1.0 s** of true elapsed time (10 Hz GPS at ±0.62 km/h of speed noise — over half the answer one sample apart; the floor and the injection measurement behind it are in `chart_stats`); **window statistics** over the currently VISIBLE x-range (value/min/max/mean/range/delta via the exposed `stat_combo`, recomputed on `sigXRangeChanged` off the cached curve arrays, ~134 µs for the whole path); and the **Δ-loss tour** (`N`) — `chart_stats.steepest_losses` over the DRAWN Δ curves at 3% of the lap, five spans, worst first, wrapping back out to the whole lap — which zooms, drops the datum at the span's end and parks the playhead at its start by emitting the ordinary `scrubStarted`/`scrubMoved`/`scrubEnded` trio, so `ScrubController` fans the seek out to the map and video rather than this view reaching into either. Elapsed/distance for the readout come from a **companion `delta()` call in the OTHER axis mode** (the same 400 normalized-distance samples, so one `np.interp` is a fractional-index lookup) — the recording's true clock, never an ∫ds/v reconstruction of it.

- **Sector boundaries on the charts (`session.sector_plot_positions`, UI-only):** the sector lines
  draw as subtle dotted vertical guide lines on BOTH plots, labelled `S/F`/`S1`/`S2`…; positions are
  computed in `session` (the same best-lap line crossing the split times use) and mapped
  to the shared axis, so `plots_view` stays pacer-free. They update live on sector add/move/reset and
  reposition on the dist/time toggle, drawn behind the curves. No sectors → no lines.

## `lap_table.py`

Lap time / dist / entry speed + per-sector split columns (S1…Sn) once sectors are added. Multi-select to compare; **▶** marks the playing lap, blue = selection, green = best, **purple = per-sector session best**, **⚠ = GPS-dropout lap (low-confidence; time/distance/map less reliable, with a row tooltip)**. Base row text is the theme's primary off-white (dark table surface). **Every header is click-to-sort** by the underlying numeric value (asc/desc); highlights and the ⚠ flag follow the laps across a sort. The two stitched targets that used to sit in a SESSION-BESTS footer here now live on the Stats page (it cost the grid 63px — two lap rows — and could not be collapsed): **Theoretical best** in `stats_panel` ▸ IDEAL LAP, **Best rolling** in ▸ PACE. Also hosts **`CornerTable`** — the panel's "Corners" tab page: one row per detected corner for the selected lap (time-in-corner, Δ vs best, apex/entry/exit speeds; per-corner **session best in purple**; a **Grip (est)** column (F5) = ESTIMATED friction-circle utilisation from `session.driving.lap_corner_grip` (clean GPS-derived longitudinal + IMU lateral g vs the session envelope; ~100% = at the session's grip limit), a dash when there's no g signal; its tooltip, Stats ▸ CORNERS and the map's Grip line share `theme.GRIP_COMPARE_NOTE` — compare it lap to lap within the same corner, not corner to corner, per [grip-regrounding-2026-09.md](grip-regrounding-2026-09.md)), stacked with the laps table so Laps mode stays byte-identical.

- **Sortable lap table + purple session-best sectors (`lap_table.py`, UI-only):** cells carry a
  numeric sort key in `Qt.UserRole` (a `_NumItem.__lt__` sorts on it), so `"1:08.408"` sorts as
  68.408 s, not lexically; blanks/NaN sort last; every header toggles asc/desc and the chosen sort
  survives refreshes. The **purple** highlight is the per-column MINIMUM split across valid laps
  (motorsport "session best sector"). All visual state (green best lap, purple best-sector cells, the
  `▶` current-lap mark, the **⚠ GPS-dropout** flag) is keyed by **lap id** and re-applied after every
  sort, so it follows the right lap and coexists. Base row text is the theme's primary off-white
  (`theme.C.text`, dark table surface).

## `stats_panel.py`

**Being split by section (ARCH-3).** DATA TRUST lives in `stats_trust.py`, BRAKING in `stats_braking.py`, STRAIGHTS in `stats_straights.py`, and what sections share in `stats_common.py`; the page shell keeps layout, reflow and orchestration. Prove each further slice with `studio/dev/stats_view_dump.py` + `golden_compare` on two recordings.

**StatsView** — the session-statistics dashboard. Its report TABLES are CORNERS (with the reconciliation caption naming the loss baseline), **BRAKING** (per-corner onset σ / span / commit % / `Bound m (est)` — the brake-point model's bound, a constant-peak stop no ramped braking reaches, so never room to gain (L8)), **STRAIGHTS** (best / median / σ / trap speeds / exit Δ), **COASTING** (F5: `Session.coast_report` — each clean lap's coasting split over the same corner/straight pieces and ranked by seconds per lap, with a **vs top** word per row and a note saying whether the laps separate the leader at all; on both D24 recordings they do not, on all three Sandown recordings C1 leads) and PER LAP — none of which this row listed until the §7.4 docs pass. Also: the **Stats** page (3rd tab) of the lap panel's `QTabBar` → `QStackedWidget` (⛶ maximize = a full-window dashboard). Stat-tile groups (SESSION / PACE — incl. the **best rolling** target / SPEED·G / DRIVING), the **g-g friction circle**, its own **IDEAL LAP** section (the **theoretical best** + "on the table · vs your best" tiles, the per-segment gain table naming which lap donated each piece and how many clean laps already matched it — the gains sum **exactly** to the gap under the tile, with a note accounting for the rows below `IDEAL_GAIN_FLOOR` — and the `IdealSample` disclosure of what the minimum was taken over), per-sector best/median/σ under SECTORS, the **DATA TRUST card** — the IMU↔GPS cross-check's first in-app surface (it was stdout-only), and the **Video sync** row (`video_sync_row`), which states whether this recording's picture↔telemetry map is corrected by the measured GPS-timestamp lag, ⚠ says so when the lag could not be measured or the map could not be fitted, and on a GPS5 camera says the telemetry and the picture were on one clock all along — a per-lap statistics table (★ best lap, unit-aware speeds), the **lap-time trend sparkline** (PB dots + session-best baseline — absorbed from the retired ConsistencyPanel), and the **CORNERS session table** (sortable via the lap-table `_NumItem` idiom; worst-corner loss cells tinted; row click rings the apex on the map, maximize-aware). the **DISTRIBUTIONS** group (`_BandChart` x2: time at speed and signed time at lateral g, bars for the average clean lap with the fastest/slowest quartiles as solid/dashed step outlines - the dash is the non-colour half of the cue; it sits between the SPEED - G peaks and the friction circle because the tiles above are maxima and the cloud below has no time axis, and its note states the weighting, each channel's rate and the g-meter's own filter, read from `gmeter.LAT_SMOOTH_S`/`OUTPUT_HZ` rather than retyped). Plus the SESSION group's **runs** tile and, under the pace sparkline, the **STINTS** table — which appears ONLY at two runs or more (at one run, which is both D24 recordings at every threshold tried, it would repeat the PACE tiles directly above it inside a grid, so the tile carries the whole fact and the caption reads `runs · one continuous`); and, under the per-sector summary, the **SPLITS** grid (laps × sectors, ★ + best-sector purple on each column's quickest cell, `theme.DELTA_BEHIND_ARROW` + the behind hue at or past the session's own tint scale, the gap and the owning lap on hover, the sample + the 10 Hz interior-column floor in the note). SPLITS lives in section column 2 rather than 3 on purpose: group 2 already grows one row per lap (PER LAP), so a second lap-length grid there makes the balanced 2-column form band and fall through `_span_fits`. **The SECTORS heading now survives a session with no sector lines** — which is every recording the owner has — carrying one line naming the map control that fills it, because hiding the group outright meant these two surfaces were never once seen. Refreshed on load/re-segment only (zero per-tick cost) **and only while the page can be seen**: on D24's 65-lap recording this page was 200 ms of a 396 ms `rebuild_derived_views`, on one of five stack pages, so `refresh_when_shown()` defers the render on a hidden page and `showEvent` / the `CentralView.stats_view` property (the widget's only name outside this module, and read-only) pay the debt before anything can see or be handed the page — a figure here never predates the edit that changed it. `refresh()` itself is still the unconditional render. Signal-absent sections hide, absent values render an em-dash. And **CORNERS BY LAP** (laps × corners, `corner_grid_table`) — FULL WIDTH under the three section columns and deliberately not registered with the column packer: it wants 913-924 px on D24, and as a column member it knocked the composition down a form at every dashboard width. Resolved cells carry the behind hue + ▼ at the shared scale; interpolated ones are shown muted italic (the PROVISIONAL trust tier) and never marked; the note states the sample, the muted count and the ⊘ / ⚠ laps that are not rows.

## `coaching_panel.py`

**OpportunitiesPanel (F10)** — the coaching front door, a pacer-free consumer of `coaching.Opportunities`. It LEADS with a **`ThemeBlock`** — the session's one clustered theme plus at most two actions — and demote the per-corner list to the drill-down under it. The **panel** is the lap panel's **Coaching tab page** (corner · time lost · **Done it?** · reason at full height — no strip, no collapse, no height cap; the headline sentence frames the page). The modal Opportunities dialog that rendered the same ranking again was retired in R11 (one ranking, one place): full-window the page itself carries the dialog's **Entry·Apex·Exit** bars and **Jump** buttons, and narrow it drops them first (`_OPTIONAL_COLS`). **"Done it?"** ("Yes · 9/38") replaced the old ±σ column: σ was the raw dispersion printed for the reader to interpret, and interpreting it was the whole job — the count over its denominator states the conclusion and stays checkable (σ itself still lives in the Stats ▸ CORNERS table and the Consistency ranking; the `REASON_CONSISTENCY` sentence states the IQR the evidence gate reads since ADV-4). It is the first column the width budget drops, because the reason sentence spells the same fact out. **Abstained rows are shown, never dropped**: muted number, the sentence saying which evidence test failed, and no braking line — collapsing to "brake ~N m later" when there is nothing specific to say is exactly what the gate exists to prevent. **No row prints braking metres (L7).** The ESTIMATED "Brake ~N m later" line (the braking habit's median, whose `coaching.BrakeHabit` L8 retired) said "later" at 33 of 33 working-set corners by construction — a constant-peak-deceleration bound, not advice (refused-2026-09.md §16). A ranked row now carries `coaching.brake_direction_line` instead, only where the clean laps separate a direction: a Spearman rank test of each lap's brake onset against its own time through the corner (`Session.coaching_brake_direction`, a seeded permutation p, Holm-corrected over every corner the recording tested at α 0.05) — "Braking later went with quicker passes here (36 laps)", words and a count, never a distance. Where it fires on the working set is coaching.py's L7 table; its hover states ρ, p and the laps behind it. A row's **Jump** emits `jump_requested(cid, entry_dist)`: the app restores the grid if the page is full-window, **selects the corner** (map apex ring via `MapView.highlight_corner` + the Corners view on the best lap) and **seeks the video to the best lap's ENTRY** to that corner (`Session.corner_entry_media_time`). **Coaching ▸ "Opportunities"** (no ellipsis: it asks the user for nothing) opens the page full-window (`CentralView.show_coaching_maximized`; again restores the grid). The `<MIN_LAPS` excluded state and the "no corner loses time" case show a **friendly message** (no table, no crash). Unit-tested in [`tests/test_coaching.py`](../../tests/test_coaching.py). Above both, the **`FocusBlock`** is the training loop's face (`studio/focus.py`): the corners on this track's focus list and whether THIS session may say they moved. It is **dormant until the app hands it a report** (`set_focus_report`) — the window owns the app-support stores, the page only asks, via `focus_add_requested` / `focus_remove_requested` — and it yields its height to the ranked list exactly as the theme block does, the two now budgeted against each other (`BLOCKS_MAX_FRACTION`) rather than each taking a third of the page on its own. A refused verdict has no number to print (`Outcome.delta is None`), so the block states the reason instead: "no session record for 23 May and today, so nothing says the two days were comparable".

## `marks_panel.py`

**The Marks page + the mark editor** — the lap panel's 5th tab (`5`): a filterable, searchable table of what you wrote down and what pacer detected, with a page-level toolbar (add · edit · extend-to-playhead · delete, as icon buttons because the bar's width becomes the panel's minimum). Owns no store and writes no file — it emits intents and the window persists. The band that draws the same list is `video_view._MarksBand`, above the scrub groove, sharing the slider's own travel geometry (the quality strip's twin, on the other side). `B` marks the playhead, `,` / `.` jump.

## `gmeter_overlay.py`

The **"G meter"** dial (pacer-free Qt): **two rings** (a `1.0 g` reference + the `1.6 g` outer boundary), a **dot with a ~3 s trail**, the translucent **max-G envelope** (convex hull of the grip used this lap), **one tick label** and **one readout** — the live |g|, which is the dot's own radius. That is the whole face: it was **eleven** text items (title, four cardinal peak numbers, four direction words, two ring labels, a provenance tag) in a 120×140 px card until the §6.5 redesign, with the side numbers running off the card edge and the ring captions drawn **on** the strokes they named. The **felt force** convention (**brake→up, accel→down, right→left, left→right**) and the **axis provenance** are now one sentence on the g-meter toggle's **tooltip** (`source_sentence`, applied by `VideoView.set_gmeter_source`) rather than 6.5 px of type on the face. The dot is **EMA-low-passed** (chin-mount shake filter), the trail is **decimated** (one vertex per 3 ticks, head welded to the dot — storing every tick drew a scribble), and the peaks/hull are **robust** (high-percentile + clamped) so a helmet shake can't blow them out; envelope/peaks/trail accumulate **per lap** (`set_lap`). The four cardinal peaks are still computed and still in the snapshot — they clamp the hull and the exporter freezes them at the finish — they are just no longer painted one by one. A frameless translucent top-level window composited over the video, pinned **top-right** and **scaled to the video**; `set_g((lat,long,total))` + `set_lap(id)` each tick. The paint body is a module-level **`paint_dial(painter, w, h, DialState)`** the widget delegates to, so the **offline video exporter** (`export_video.py`) burns the SAME dial in; `export=True` restyles it for bright footage (no box, white haloed rings, brighter envelope and trail, a glowing dot, outlined text) but **both modes now share one `dial_geom` and paint the same two strings** — pinned as set equality in `tests/test_gmeter_overlay.py`. **No signal, no instrument:** a recording with no g series (`DialState.seen` False) gets **no exported dial at all** instead of rings, a legend and four burned-in `0.0`; on screen it rests at `—` and `central_view` disables the toggle with "No accelerometer data in this recording".

- **The widget (`gmeter_overlay.py`).** A **"G meter"** dial: a faint see-through backdrop, **two
  rings** (`1.0 g` reference + the `1.6 g` boundary), a soft white **dot with a ~3 s trail**, a
  translucent **max-G envelope** (convex hull of the grip used), one tick label on the reference
  ring and **one readout** — the live |g|. The four cardinal peak numbers, the four direction words
  and the provenance tag that used to share this 120×140 card are gone (§6.5); the conventions they
  carried are on the toggle's tooltip. Two display-only conventions live here (the validated
  `gmeter.py` g values are untouched):
  - **Felt-force pointer** — the dot is the inertial reaction the *driver's body* feels, not the
    acceleration vector: **braking → UP, accelerating → DOWN, turning right → LEFT, turning left →
    RIGHT**. (Screen `dx = +lateral`, `dy = +longitudinal`.)
  - **Chin-mount shake filter** — the GoPro is chin-mounted, so the accel carries helmet/mount
    jitter. The dot is an **EMA low-pass** of the felt g (smooth but responsive); the cardinal
    numbers track a **high percentile** of the recent magnitude and the hull points are **clamped
    to those robust peaks**, so a lone shake spike can't blow out the numbers or balloon the blob.
  The envelope + peaks accumulate over the **current lap** and reset at the lap boundary
  (`set_lap`; change `_RESET_ON_LAP` for other scopes). The dial is pinned to the video's
  **top-right** corner and **scaled to a fraction of the video** (re-pinned/re-scaled on
  move/resize). Implemented as a **frameless translucent top-level window** (not a child widget):
  macOS composites the `QVideoWidget`'s native video surface over ordinary child widgets, so a
  child overlay is invisible on screen even though it renders in an offscreen `widget.grab()`; its
  own native window composites above the video instead. Pacer-free — g values come from `session`
  via `app` (which also feeds the current lap id for the per-lap envelope reset).

## `overlays.py`

Presentational overlay widgets over StudioWindow: the no-recording state (**WelcomeView** — drop-zone + the brand mark, in two shapes: a FIRST VISIT says what Pacer does and leads with the demo, whose `demo_label` the app picks — "Open the demo (synthetic session)" or "… · N MB download"; a RETURNING one leads with Open a recording… and lists the Library's five newest rows (`library.recent_rows`, the Library window's own words), each reopening through `_load`, with the demo as a small link; `on_demo=None` still hides it, the same None-hides-this-action protocol PBToast uses) and the personal-best share toast (**PBToast**). Also owns `WelcomeView.anchors()` — the geometry the loading card is built on. Self-contained (DI callbacks; no reach into StudioWindow internals).

## `help_dialog.py`

The **Help-menu dialogs** + the app's **command registry**. `COMMANDS` is the single source of truth for the interaction model — one row per command (group · key · description · the StudioWindow attribute that runs it) — and `SHORTCUT_GROUPS`, which the shortcut card renders, is a derived VIEW of it. The otherwise-undiscoverable model (Space / M / G / C / `[` `]` toggles, ←/→ stepping, chart-cursor scrub) surfaced as themed `QDialog`s: the keyboard reference (also F1 / ?), the About card and the privacy card.

## `command_palette.py`

**CommandPalette (⌘K)** — type-to-run over everything the app can do, GENERATED not authored: every action on the live menu bar (each menu primed via its own `aboutToShow`, so enablement and Open Recent are current) plus the `COMMANDS` rows that carry a `run` and are not menu actions. A `QLineEdit` filter over a `QTableWidget`, the same pair `library_dialog` uses, so it takes the theme's own rules and needs no stylesheet. **Walk the menu bar with `findChildren(QMenu)`, never `action.menu()`** — a QMenu is Python-owned in this binding and `QAction.menu()` hands that ownership to the wrapper it returns, so the obvious recursive walk deletes the menus it descends into (measured: 29 of 31 actions dead one event-loop turn later).

## `library_dialog.py`

**The File ▸ Library… dialog (F8)** — self-contained, pacer-free, over a loaded `library` index. A **sortable** list (date / track / best / theoretical, numeric sort keys so times order by value); an **Open** button + double-click that re-open the selected recording through an injected callback (`app._load`); **missing-file rows greyed + disabled** (not openable); and a per-track **PB-progression mini-chart** (best-lap vs date, a pyqtgraph `DateAxisItem` plot) for the selected row. A missing/empty index just shows an empty library. It also joins the **session records** in on the row's fingerprint: sortable `Conditions` + `Tyres` columns beside the two time columns, a conditions filter (with a "No record" bucket), the selected row's whole record, and the like-for-like verdict against the row holding the track's best lap. Records are DATA here like the index is — the store is handed in, the editor is an injected callback, and the dialog still writes nothing.

## `session_record_dialog.py`

**The session-record editor** (File ▸ Session record…, and the Library's "Session record…" button / context item). A self-contained QDialog over ONE record dict — it does no file I/O; the caller hands in the record and takes `result_record()` / `deleted()` back, the same DI split `library_dialog` uses. Fast-to-fill is the design: a new record opens pre-populated by `session_record.prefill` with a line naming what was carried, nothing is required, blanks are stored as "not recorded" (never zero — which is why the numeric fields are validated `QLineEdit`s and not spin boxes), an empty save REMOVES the record, and Return saves / Escape cancels without adding an app shortcut.

## `track_dialog.py`

The **saved-tracks manager** (`Library… ▸ Saved tracks…`): lists the merged built-in + user circuits (the fictional `--demo` circuit only while it is open or refined) and renames or deletes the ones the user's own file holds. File-op-free and pacer-free like `library_dialog` — every act is an injected callback the app owns, and the REFUSAL messages come from `track_db` rather than being re-decided here. Built-ins are listed but not selectable.

## `widgets.py`

**Shared Qt widget primitives** (Qt-only, pacer-free, view-agnostic). `PanelHeader` — a panel's identity row (`identity · status* · ⛶`) at a **declared** `theme.PANEL_HDR_H`; `PanelToolbar` — its control row at `TOOLBAR_H`, every child at `CTRL_H`. Between them they are why the four quadrants share one header height instead of each ending up as tall as its tallest child. `WrapLabel`, a word-wrapping `QLabel` that asserts its wrapped height so a layout's *minimum* accounts for it — the fix for a trap that has bitten three surfaces (Help cards, the map's notice plate, the Library privacy note). Use it for any paragraph a layout has to make room for.

## `theme.py`

The **dark "Refined Minimal" design system** — single source of truth: the colour/scale tokens (`C`), Inter font registration, the dark `QPalette` + global QSS, the pyqtgraph background, `icon(...)` (Phosphor glyphs via `qtawesome`, lazily imported) and `brand_mark(...)` (the speed-chevron mark the welcome screen and `assets/pacer.icns` are both drawn from — `BRAND_*` is the one copy of that geometry). Pacer-free, LLM-editable.

## `workers.py`

Off-UI-thread **QThread workers**: the video-export renderer and the `Session.load` pipeline. `VideoExportWorker.preflight` runs before the renderer is built; its up-front refusal (`InsufficientSpaceError`) is the one failure that does NOT delete the output path, because nothing was written there. Self-contained (constructor DI + queued Qt signals), no reach into StudioWindow.

## `export_video.py`

**Video-overlay export (F9)** — pacer-free + **event-loop-free** offline renderer (`ffmpeg` dep): burns the on-screen overlays onto the GoPro footage → a shareable MP4. Two ffmpeg processes bracket a Python compositing loop — **decode** (`-ss t0 -t dur -vf scale,fps -pix_fmt rgb24 -f rawvideo pipe`, optionally `-hwaccel videotoolbox`) trims the selected lap's media window + scales to 1080p; **composite** paints each frame into a `QImage` with QPainter — the **g-meter dial** (via the shared `gmeter_overlay.paint_dial` on a headless dial driven exactly like the live tick), the **Δ/speed box**, a **track-map inset + marker**, and a **lap/sector strip**; plus, on a recording whose timing is provisional / estimated / GPS-degraded, the **honesty stamp** under that strip (`_paint_stamp`) — the app's own WORDS, never an `[e]`/`[p]`/`[u]`/`[b]` code, because a frame has no key to decode one; the condition list and the two refusals live in `data_quality`'s burned-frame block, and the export deliberately does NOT block the way the share card does. A clean recording burns nothing; **mux** re-encodes H.264 + carries the source **audio** trimmed to the same window (A/V in sync), padded to exactly the clip (`apad=whole_dur`) and with **no `-shortest`**: nothing may cut the video, and since E4 nothing endless enters ffmpeg's sync queue (the old `-shortest` + endless `apad` overflowed it behind a slow VideoToolbox start). **GPU offload (Apple Silicon):** by default the encode uses the Apple media engine (`h264_videotoolbox`) and the decode runs on it too (`-hwaccel videotoolbox`), so both heavy stages leave the CPU — with a software **libx264 fallback** if a VideoToolbox session won't open (runtime-probed; a mid-render VideoToolbox failure retries once on libx264 — except on a FULL DISK, where the retry is a second doomed render and the failure is surfaced immediately instead, `is_out_of_space`. A full disk is what the DISK says, not what ffmpeg's text says: ffmpeg 7.1 also printed "No space left on device" when its own `-shortest` sync queue overflowed on a slow VideoToolbox start (the mux before E4), so those words (`reports_no_space`) only make the renderer ask `free_bytes(purgeable=False)`, and only a disk without room for the export's floor raises `DiskFullError`); and before any of that, **`guard_free_space` refuses an export its destination plainly cannot hold** — the whole queue summed (an All-laps batch fits or fails as a batch), sized by `estimate_output_bytes` (the same model as the picker's "About N MB"), required only down to a per-codec FLOOR measured below every real file (so it never refuses an export that would have fitted), against `free_bytes` (the larger of `statvfs` and macOS's capacity for important usage, which counts purgeable space; None = unknown = refuse nothing). The renderer is **SINGLE-THREADED BY CONSTRUCTION** — `run_chunk` reads a frame, paints it and writes it, in order, one at a time (`export_video.py`: "Single-threaded pump") — and this row claimed the opposite for a long time: a "pipelined engine (reader thread + a small paint-worker pool + an ordered writer)" that has never existed in this file. The speed comes from the GPU offload above plus the default **30 fps cap**, which halves the frame count of 59.94 fps footage with no perceptible loss for an overlay. **Do not read this row as licence to touch Qt objects off the UI thread**: the only threads here are the two stderr drainers and the watchdog, none of which paints, and an off-thread QWidget has already been a real defect twice (#224's dial, #238's crash reporter). The painted values come from the SAME accessors the live readout reads (`overlay_values_at`: `index_at_time`→`tv`, `lap_at_time`+`delta_at_lap`, `g_at_time`), so a frame grab matches the app. **Export-tuned restyle (for burning over BRIGHT footage):** a vivid opaque palette (`EXPORT`) + a dark **outline/shadow** on every text/line/dial element (`_draw_text`/`_stroke_polyline`) so it reads over bright sky AND dark tarmac; the **map inset** drops its box + the full-session trace and draws ONLY the exported lap's haloed white line + a **glowing coral marker with a comet tail** — both read off the SESSION trace at the frame's telemetry time: the marker interpolated (held across a >0.35 s dropout), the tail the last 2.4 s ending on it at every resolution (`trace_point_at`/`trace_tail`; E6); the **g-meter** drops its box for white haloed rings, a brighter envelope and trail and a glowing dot (an `export=True` path in `paint_dial`; since the §6.5 redesign both modes share one geometry and paint the same two strings, and a recording with no g series gets no dial at all); the **readout** is a hero speed + punchy Δ cue and the **lap strip** a bold label + amber progress fill on slim dark HUD pills; sizes scale with `out_height`. **Selectable quality:** `OverlayConfig` gains `quality` (Standard/High → `quality_params` sets BOTH the VideoToolbox bits-per-pixel and the libx264 CRF) alongside `out_height`. The `Renderer` is pumped frame-by-frame (`run_chunk`) so app.py can run it off the UI thread, cancellable. **SCOPE:** `build_scope_specs` resolves this lap / the best lap / every valid lap (one spec per file, named by `lap_output_path`) / the whole session — the last through `build_session_spec`, whose `ExportSpec.follow_laps` makes the overlay name the lap each FRAME is in rather than one pinned lap (`is_best_at` moves the ★ BEST mark with it, and the map inset draws the whole trace). **SHAPE:** `frame_geometry(src_w, src_h, cfg)` turns `aspect` (source / 9:16 / 1:1) × `frame_fit` (crop / fit) into the output size AND the decode filter chain — a plain `scale` for the source aspect, `crop`-then-`scale` for a crop (that ORDER is worth 3x the render on a 4K source) and a contained `scale` + `pad` for a fit; `out_height` means the target SHORT side, so "1080p" is 1080x1920 vertical. An H.264 frame is then held to ONE 4K frame (`fits_one_frame`, the compare's rule): an over-sized "Source" (5.3K, 4K 4:3, 4K fitted whole into 9:16 or 1:1) becomes the frame a lower row would give, `FrameGeometry.capped` says so and the picker's Output line names it; overlay-only is exempt. **ALPHA:** `overlay_only` drops the decoder entirely and composites onto a transparent canvas (`_paint_alpha_frame`), encoded by `alpha_codec_args` as ProRes 4444 or an RGBA PNG sequence into a directory. The ProRes encoder is `resolve_alpha_encoder`'s: `prores_videotoolbox` fed `bgra` straight from a `Format_ARGB32` canvas where `prores_videotoolbox_usable` shows a session opens AND a half-transparent white pixel round-trips straight (2.2x faster on a 4K lap), else `prores_ks` (`yuva444p10le`); a failed or wedged VideoToolbox ProRes retries once on `prores_ks` like the H.264 path, and both label and convert Rec. 709 — no footage, no audio, and cheaper than the composited path because nothing is decoded. It is also the one path that must line up with its footage in an editor, so it DIVIDES the source rate instead of capping it (59.94 → 30000/1001, `resolve_fps`), snaps frame 0 onto a source frame its own timecode can name, writes the footage's NDF timecode as a `tmcd` track (`plan_source_sync`), and the finished box says where it starts (E6). **Overlay GEOMETRY is fractions of the frame's SHORT side** (`overlay_unit`), not its height, which is what makes a non-landscape frame reflow instead of being swamped; `_unstack_row` measures the two elements sharing a row and stacks them if they cannot both fit. Pure-logic parts unit-tested in [`tests/test_export_video.py`](../../tests/test_export_video.py) (trim math, per-frame lookup, ffmpeg-cmd construction, encoder/fps/hwaccel/**quality** resolution, the **export-palette + map-no-box + size-scale** logic; subprocess mocked — real VideoToolbox + libx264-fallback + **quality-level** renders gated behind `ffmpeg_available()`).

## `export_compare.py`

**The distance-locked two-lap COMPARE export** — `export_video.Renderer`'s two-pane subclass, reached through the six extension seams documented on that class (geometry, painter, frame source, frame composition, extra processes, and which class a software retry respawns as) rather than by copying its watchdog / cancel / VideoToolbox-retry / teardown machinery. **The primitive is a RESAMPLE, not an offset:** for each output frame `lock_to_track` walks pane A's media time → A's telemetry time → the track fraction `s` (the Δ baseline's, where lap A's on-track warp puts it — the SAME axis `delta()` and the charts align on, TRUTH-10) → lap B's telemetry time at that same `s` → pane B's media time **on session B's own clock** (#266 — a cross-recording pane B has its own telemetry↔media rate, and borrowing pane A's would put B's picture up to 0.22 s off its own overlay). The per-frame gap it burns is `Session.delta_between(a, b, t)` by construction, pinned to 1e-9 in the tests. **Different lap LENGTHS are a non-issue by design** — both laps traverse `s ∈ [0,1]` exactly once, so the clip starts with both panes on the start line and ends with both on the finish line whatever either lap measured in seconds or metres (literally: its last frame is lap A's FINISH FRAME, `with_finish_frame`, where both clocks read the lap table's times); the clip's length is lap A's, and what varies is how fast B's footage is consumed. **Two decoders, two seeks, for the whole render:** pane B is a `_PaneStream` opened once with the same accurate `-ss` and then read strictly FORWARD, dropping a frame when B runs slow against A and repeating one when it runs fast (the map is monotone, so one pass suffices). That is why the 2026-06 **~765 ms dual-seek** finding — which killed live distance-lock, where holding the lock during playback needs a corrective seek per frame — does not reach the exporter: measured on the D24 file one accurate seek+decode costs 289-473 ms, and this render does two of them for 2047 frames. **Audio is pane A's alone**, because pane B's is time-warped by the lock (a varying resample pitch-shifts the engine note) and two engine tracks a second apart is mush. `compare_geometry` sizes the PANE (`out_height` is the pane's short side) from pane A's footage and fits pane B into it, laid out `stack` (over/under, ≈8:9 — the default) or `side`, and then holds the two-pane frame inside ONE 4K frame (`MAX_FRAME_PIXELS` / `MAX_FRAME_SIDE`: 3840×2160's pixels, 4096 a side, H.264 level 5.1 — two 4K panes were 3840×4320, level 6.0, a frame VideoToolbox's hardware encoder refuses and phones do not play); the composite writes the two pane-sized rgb24 buffers straight into one mutable output frame as a row range (stacked) or a column range of every row (side by side) — no second scaler and no extra copy. The overlay (`ComparePainter`) is a per-pane caption with **that pane's own running clock**, a per-pane speed pill (reused verbatim from `export_video._paint_readout`), the coloured **gap pill on the seam**, and one track-position bar for both panes — every pill measured over the render's OWN precomputed strings, so the budget cannot disagree with the ink. No padding (there is no track position outside the lap) and no overlay-only mode (an alpha track has no second picture to lock to); both are refused in words. Tested in [`tests/test_export_compare.py`](../../tests/test_export_compare.py), including an END-TO-END check on real ffmpeg: two synthetic clips whose frames carry their own index as a bar POSITION are rendered, decoded back, and each pane's source frame read off the picture against an independently recomputed lock (measured 0.00 frames of error on both panes).

## `export_palette.py`

The **burn-over-footage palette** (`EXPORT`) — the vivid, opaque hex values every overlay drawn into the exported MP4 uses, as opposed to the dim-on-dark live tokens in `theme.C`. Its own module because it has **two owners that cannot import each other**: `export_video.py` composites the frame and `gmeter_overlay.py` paints the dial into it, and `export_video` imports `gmeter_overlay` — so the dial carried a hand-copied second definition of five of the colours. Not a `theme.py` token set: nothing on screen uses these, and the one palette-swappable axis (ahead/behind) is still resolved at draw time by `export_video.export_semantic_pair`. Pacer-free and Qt-free (plain hex strings).

## `export_data.py`

**Data export (F11)** — pure Python (no `pacer`, no Qt), fed only by Session accessors: `write_laps_csv` (one row per lap: time/dist/entry + S-splits + per-corner time/apex-speed + the ⚠ flag, human 3-decimals, plus a labeled **summary trailer** — theoretical-best / best-rolling, mirroring the Stats page's two target tiles, whose theoretical row carries the ideal's **sample disclosure** in two appended columns `over_laps`/`note` while columns 0-1 stay the pinned machine contract), `write_channels_csv` (per-sample t/elapsed/lat/lon/x/y/dist/speed m/s+km/h + kart-frame g — float-`repr` values, EXACT round-trip vs the Session arrays — then three APPENDED columns, the laps CSV's own `lap`/`flag`/`quality` cells for that lap, so a provisional lap's samples read `[p]`), `write_report_html` (one self-contained page: session header **+ a `Timing` trust row**, the **Stats groups** — SESSION/PACE/IDEAL LAP/SPEED·G/DRIVING via `stats_summary`, which reads the SAME `SessionStats` accessors the Stats page reads so the two cannot drift — the laps table, and embedded base64-PNG map+chart snapshots; no JS), and `stats_summary_text` (the same groups as plain text, behind **File ▸ Export ▸ Copy stats summary**). **Every write is atomic** (`mkstemp` in the destination dir + `os.replace`), the contract the four persistence stores hold — a failed export leaves the previous file intact and nothing beside it. `app.py`'s **File ▸ Export** submenu owns the save dialogs + widget grabs; nothing is written without an explicit save. Unit-tested in [`tests/test_export_data.py`](../../tests/test_export_data.py); the **exported-vs-in-app disclosure** and the atomic writes in [`tests/test_export_disclosures.py`](../../tests/test_export_disclosures.py).

## `share_card.py`

**Shareable lap card** (image) — the zero-hardware viral output: composes the session's headline numbers (track + date, best lap, Δ-to-ideal, #1 coaching opportunity, map thumb) into one portrait PNG. Palette- + unit-honouring; HONESTY-gated (provisional / no-lap ⇒ blocked).

## Across modules

The window and its gestures, as the map drew them before it was shortened:

```
┌──────────────┬───────────────────────────┐
│  VideoView   │   MapView (track + lines) │   video ⇄ telemetry sync:
├──────────────┼───────────────────────────┤   • video plays → red map marker sweeps
│  Lap panel   │   PlotsView (speed/delta) │   • drag the marker → video seeks
│  Laps·Corners│                           │   • drag a plot cursor → scrub within the lap
│  ·Stats      │                           │   • drag start/sector lines → re-segment laps
│  ·Coaching   │                           │     (sector lines also drawn on the charts)
│  ·Marks      │                           │   • click a lap-table header → sort numerically
└──────────────┴───────────────────────────┘   • digits 1-5 → switch the lap panel's tab
                                                • ⛶ / double-click a header → maximize a quadrant
                                                • 🔇/🔊 → mute/unmute the clip audio
                                                • the speed picker / [ ] → 0.25x-2x playback
                                                • ⌘K → the command palette (run anything by name)
                                                • ⌘L → the session library (past sessions + PBs)
```

- **Coordinate space:** the trace *and* the timing lines live in **local meters** (`cs.local`).
  `pick_random_start()` / `update()` must run **after** `set_coordinate_system()`. (See
  `pacer/laps/laps.cpp` — `Update` converts the lines back to GPS internally for crossing tests.)

- **Lap distance is gap-aware** (C++ `SegmentDistance` in `laps.cpp`, used by both
  `GetLapDistance` and the per-lap `cum_distances`). A normal segment is measured by the GPS chord
  (correct for well-sampled track); across a DROPOUT (a point-to-point time jump > 0.35 s) the
  straight chord cuts the corner and under-measures — one 6 s dropout cost ~100 m on the 0060
  session — so the gap segment uses the trapezoidal speed integral `½(v0+v1)·Δt` instead (the
  vehicle odometer, valid right across the hole), clamped to never fall below the chord. This cut
  the valid-lap distance spread from ~91 m → ~35 m (std 12.3 → 7.6 m) on the 0060 session; only
  the dropout laps change, so the delta / sector math stays consistent.

- **Performance:** UI sync runs on a ~30 Hz `QTimer` off the video present path; plot curves are
  downsampled+clipped with antialias off and autorange frozen; the map draws ≤2 laps. 4K HEVC
  decodes ~61 fps via VideoToolbox hardware decode — playback stays smooth, incl. with a lap selected.
  The new handlers are all cheap O(n) lookups (numeric sort, per-column min, lap-scoped nearest,
  sector-line redraw), never per-frame work.

- **Memory over a long session: read the footprint, not RSS** (QA2-J, 2026-09-26, `main` ffd921a).
  RSS climbs for the first few cycles of an evening and then plateaus, while the memory the system
  charges the app stays flat. Setup: the real window on four of the owner's recordings, driven
  inside `exec()`, 8 cycles each.

  | 8 cycles | RSS, start → cycles 1 … 8 (MB) | physical footprint (MB) |
  |---|---|---|
  | 4 opens each | 692 → 1,260 · 1,423 · 1,551 · 1,637 · 1,646 · 1,668 · 1,668 · 1,652 | 258 → 199-248 |
  | 4 compare pairs each | 714 → 1,174 · 1,235 · 1,265 · 1,271 · 1,283 · 1,271 · 1,341 · 1,388 | 282 → 255-257 |

  - **Where it lives.** `vmmap --summary` puts the climb in freed malloc pages that libmalloc keeps
    resident as reusable. After cycle 8: MALLOC_MEDIUM 848 MB resident, 22 MB dirty;
    MALLOC_LARGE_REUSABLE 335 MB resident, 0 dirty. `ps` counts these pages and Activity Monitor's
    Memory column does not. `malloc_zone_pressure_relief` releases only the large cache
    (−291 MB RSS); the medium pages go when the kernel needs them.
  - **Nothing of ours is retained.** After every open the old `Session` and `CentralView` were
    dead. Per-class object counts are 1:1 per rebuild, `leaks` finds 0 leaks, and the Python +
    numpy heap (`tracemalloc`) is 29.7 MB both before and after 8 opens. About 5 MB per cycle of
    reachable C/C++ allocations remains, outside Python.
  - **The trap.** A probe that pumps `processEvents()` never delivers the `deleteLater()` of a
    swap, so it shows a false leak. [`tests/test_reload_memory.py`](../../tests/test_reload_memory.py)
    pins the release: a reload frees the old session and view, and a compare exit frees pane B.

## Common changes, in full

The map's *Common changes* table in full: its rows before it was shortened, and each row added since.

| I want to… | Edit | Pin it with |
|---|---|---|
| Add / refine a track | `track_db.py` (the named-track JSON store + seed) ← `tracks.py` (the detect→segment adapter) | `tests/test_track_db.py` |
| Rename / delete a saved track | `track_db.py` (`rename_track`/`remove_track`/`restore` — the refusals + the `.bak`) + `track_dialog.py` (the manager) + `library_controller.py` (`LibraryController._rename_track` composes the four stores a name keys). A rename MUST carry `library`/`focus`/`session_record`; a delete deliberately carries none of them | `tests/test_track_db.py` |
| Tune GPS smoothing | `_signal.py` (`SMOOTH_WINDOW`, the boxcar) + `load._smooth_track` | `tests/test_session_pure.py`; measure with `dev/denoise_check.py` |
| Add / tune a driving channel (F5) | `driving.py` (algorithm) + `driving_channels.py` (the Session service) + the overlays in `plots_view.py` / `map_view.py` | `tests/test_driving.py` |
| Add a session statistic (Stats page) | `stats.py` (pure reducer + the `SessionStats` service) + the section's own `stats_*.py`, or `stats_panel.py` (the tile/table/chart) | `tests/test_stats.py` |
| Show the **ideal lap** on a new surface | read `session.ideal_total` / `ideal_lap_elapsed` / `delta_to_ideal` (never re-derive it) **and gate on `session.ideal_donor_lap_id() is None`**, printing `ideal_sample`'s counts beside the number — use `IdealSample.caption()` / `.sentence()` rather than composing your own string, so the tile, the CSV trailer, the HTML report and the share card cannot drift | `tests/test_session_pure.py`, `tests/test_export_gates.py`, `tests/test_export_disclosures.py` |
| Add a coaching reason | `coaching.py` (the reason selection + `reason_sentence`) | `tests/test_coaching.py` |
| Change what coaching will / won't claim | `coaching.py` (`corner_evidence` — the reach + abstain gate — and `session_theme`); the surfaces read them, they never re-derive | `tests/test_coaching.py`, `tests/test_coaching_panel_layout.py` |
| Change what a cross-session verdict may claim | `focus.py` (`verdict` — the block priority, `MAX_LAP_TOTAL_DRIFT` and the spread test, which reuses `coaching.SPREAD_MARGIN`); a blocked outcome carries `delta=None`, so the refusal is structural and no surface can print a number it did not earn | `tests/test_focus_list.py` |
| Change the **first-open verdict** (whether a load lands on the debrief, its PB standing, what waits), under [the first-open freeze](../../docs/DECISIONS.md#the-first-open-freeze) | `library_controller.py` (`LibraryController.update_library` resets and decides the flags; a verdict that waited is decided once by `_land_deferred_verdict` / `_land_named_verdict`) → `app.py` (`_land_on_debrief` and `_session_notice` read the flags; `previous_pb` is read where that PB is offered) → `central_view.py` (`show_debrief`) | the first-open journeys: `tests/test_debrief_lands_right.py`, `tests/test_debrief_landing.py`, `tests/test_plan_in_reach.py`, `tests/test_whole_recording_doors.py`, `tests/test_pb_compare.py`, `tests/test_degraded_first_open.py`, `tests/test_focus_forward_in_time.py`; plus `tests/test_pb_moment_lifecycle.py` (the PB moment it decides) and `tests/test_library.py` (what is never indexed), with `tests/test_first_run_path.py` beside them |
| Add a lap-table column | `lap_table.py` | `tests/test_studio_features.py` |
| Add a session-record field (setup / conditions) | `session_record.py` (the field lists + its normalizer + a `_migrate` block if the shape moves) → `session_record_dialog.py` (the form row) → the summaries the surfaces read | `tests/test_session_record.py` |
| Add a mark type, colour or auto-detector | `marks.py` (`MANUAL_TYPES` / `TYPE_COLOUR` / `TYPE_LABEL`, and `auto_marks` for a derived one — which must take its verdict FROM the surface that already reports it, never re-derive it) → `theme.mark_colour` if the hue is new | `tests/test_marks.py` |
| Add an export / overlay field | `export_video.py` (the composite) + `gmeter_overlay.py` | `tests/test_export_video.py` |
| Change how the two-lap comparison is exported | `export_compare.py` (the distance lock + the two-pane frame) | `tests/test_export_compare.py` |
| Add a keyboard shortcut or a command | `help_dialog.py` (**`COMMANDS`** — the one registry: group, key, description, and the StudioWindow method that runs it) + `app.py` (the named command method + the binding / menu action). The `?` card AND the ⌘K palette are both generated from `COMMANDS`, so neither is edited directly | `tests/test_help_dialog.py` (every live binding, incl. an AST sweep for `QShortcut` anywhere in `studio/`) + `tests/test_command_palette.py` |
| Change km/h ↔ mph handling | `units.py` (the source of truth) + its call sites (theme readouts, `lap_table`, `export_video`, `map_render` legend, `coaching`) | `tests/test_units.py` |
| Add a studio module | one row in the map's module table (`studio/README.md`, at most `MAP_ROW_MAX_CHARS`; a Stats section's `stats_*.py` is a one-word link in `stats_panel`'s row instead), with its long form in the module's docstring or a section here; `tests/test_layering.py`'s `ALLOWED_QT` if it imports Qt, `QT_REACHING` if it reaches Qt through another module; a Qt-free module joins `pyrightconfig.json`'s include list in the PR that creates it | `tests/test_layering.py` (a row per module, its layer, its test), `tests/test_typecheck_config.py` (every Qt-free module classified) |

## Running and dev tools

First `pixi run studio` resolves the env once (installs `pyside6`/`pyqtgraph` from the
manifest). Equivalent without pixi: `python -m studio [files]`.

Diagnose a file headlessly (sample stats, GPS noise, time axis, lap segmentation):

```bash
pixi run python -m studio.dev.diagnose -- /path/to/file.MP4 [--clean]
```

Render the map offscreen to PNG + print jitter/signal metrics (the GPS-denoise feedback loop;
`--window N` overrides `SMOOTH_WINDOW`, `--window 1` = raw baseline, `--notebook-ref` adds the
upstream notebook's w=9 reference overlay):

```bash
pixi run python -m studio.dev.denoise_check -- /path/to/file.MP4 [--window N] [--tag T] [--notebook-ref] [--gaps]
```

`--gaps` additionally prints per-lap GPS-gap reconstruction metrics (chord metres, borrow vs
reference vs spline fill) and renders the gap-filled map (measured solid + inferred dashed). Pure-Python
gap-fill unit tests live in [`tests/test_gapfill.py`](../../tests/test_gapfill.py) (`python tests/test_gapfill.py`).

- `dev/_smoke.py` is a headless self-test: `python -m studio.dev._smoke`.

### `dev/transponder.py`

Pure-Python (no `pacer`), **dev/validation-only**: defensive parser for a lap-timing **transponder CSV** (the ground truth the GPS9 timing is **validated** against, out of sample, by [`dev/_validate_wallclock.py`](../dev/_validate_wallclock.py)). Reads only the `Lap` + `Lap Time` columns (the later columns embed commas/quotes). A reference **input** only — the CSV is never committed.
