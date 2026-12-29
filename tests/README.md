# `tests/` — the suite, the equivalence gates and the real-footage checks

Every test here is a CTest registration in [CMakeLists.txt](CMakeLists.txt); the pixi tasks that
run them, and the measurements behind their levels, exclusions and timeouts, are in
[pyproject.toml](../pyproject.toml). [AGENTS.md](../AGENTS.md) has the everyday commands; their
timings are kept here, each with its date, on the M1 Pro dev Mac: `test` 510.6 s wall with 5 of
the 16 footage checks and all 6 VideoToolbox checks running, 11 footage checks and the soak
Skipped (2026-11-27, the v0.26.0 release gate, 206 registrations, load not recorded; 281.3 s on
2026-09-25 with all 16 footage checks and 165 registrations, load ~3), `test-fast`
183–215 s on quiet gate runs (2026-09-26/27, 167–180 registrations; up to 488 s under load;
408 s at -j2 and load 7–10 on 2026-09-30, 182 of 184),
`test-footage` 139.1 s (2026-09-23, warm page cache;
`footage.test_real_render_quality_levels_if_media` is the slowest, at 67 s), `test-soak`
92.0–100.3 s (2026-09-27, the two release gates; 116.6 s at load ~10 on 2026-09-30; 98.7 s at
the v0.26.0 gate, 2026-11-27), `golden`
8–14 s (2026-09-27, README.md's figure; 11.9 s at load ~11 on 2026-09-30) and `typecheck`
6.7–9.2 s (2026-09-29, 40 modules, load ~6; 12.5 s for 43 at load ~11 on 2026-09-30).
The six slowest plain suites were trimmed on 2026-11-18 to do the same checking in less time,
each held to the same kills of 84 planted defects (the pull request has the matrices). Each run
alone, as CTest runs it, mean of two rounds at load 5–13 (195 registrations), before → after:
`test_export_broadcast` 90.6 → 63.1 s, `test_central_view_realqt` 78.8 → 54.4 s,
`test_race_controller` 71.5 → 59.5 s, `test_export_gates` 47.5 → 35.0 s, `test_export_ghost`
36.1 → 32.9 s and `test_export_corner_cards` 27.1 → 17.9 s: 351.6 → 262.8 s in all.
In CI (macos-15, 3 vCPU, `-j4`, 206 registrations, no footage, no soak) the test step took
969–1031 s on 2026-11-20 (two green pull-request runs; 773–1141 s across that day's runs, the
same suite 1.5× apart between runner VMs), with 3.9 of 4 lanes busy: the floor is the sum of the
test-seconds over four, not the slowest test. The same day `test_coaching` (302–342 → 187 s) and
`test_export_broadcast` (234–240 → 152 s) were cut in CI, each with the same checks, and a
cost-first start order was measured and dropped: it started the four heaviest window suites
together, which then ran 33 % slower. On 2026-11-27 (206 registrations) three green runs' ctest
wall time was 865–1135 s, two of them pushes carrying the soak (225 and 380 s of it).

**The 2-3 minute ruling (2026-12-12).** The owner ruled the suite must take 2-3 minutes; the 0.51.0
gate took 714 s wall, 2821 test-seconds over 306 registrations at -j4. `pixi run test-budget [log]`
([studio/dev/test_budget.py](../studio/dev/test_budget.py)) reads a finished run (LastTest.log, or
a saved ctest log) and prints the projected wall at the local level (-j6 since 2026-12-13) against
180 s and every registration over its budget: a report, not a gate (its docstring says why). The first cut, cool/tests-in-three-minutes,
measured 37 files alone on the dev Mac, before → after (best of two, load 3-4):
1218 → 797 s; `test_lap_column_width` 169.9 → 76.9, `test_quickest_passes`
142.1 → 111.4, `test_coaching` 75.2 → 36.6, `test_welcome_first_touch` 37.4 → 2.2. Two shared
levers, both in every registration:
* **Synthetic recordings are generated once per build** ([studio/dev/synth_cache.py](../studio/dev/synth_cache.py)):
  `synth_gopro.generate` keys each call on everything its bytes depend on and copies a cached
  entry into the caller's directory; CMake points `PACER_TEST_CACHE` at `build/Release/test-cache`
  (conftest.py at `build/test-cache`). A test of the generator says `with synth_gopro.fresh():`.
  CI (2026-12-13, a probe run of four shards): every runner started COLD, and generation was
  429 s of 2107 test-seconds, 278 s of it x264 encoding the flat placeholder picture
  (`test_focus_list` 50 of 63 s, `test_debrief_landing` 43 of 76, `test_corners` 26 of 34,
  `test_lap_column_width` 25 of 65). Two fixes: each shard restores its cache from main's latest
  run (`actions/cache` in ci.yml, keyed on pixi.lock: an encoder library bump starts it cold),
  and a chapter's placeholder is CUT from one long stored clip (`synth_cache.placeholder`): a
  stream-copied prefix of a longer encode carries the direct encode's packets
  (`test_a_picture_cut_from_a_longer_clip_carries_the_direct_encode_s_packets`).
  Entries under one generator version are never pruned (a new version drops the old ones on its
  first store); on CI, GitHub evicts the least-recently-used caches past the repository's quota.
  The same probe found no wait that ended by its timeout (`PACER_WAIT_LOG`, below), and one more
  CI-only cost: `QApplication.setStyleSheet` repolishes every live widget, so a test that applies
  the theme late in a file repolishes every window the file's earlier tests left alive (the
  splitter test, 13.4 s in CI, 0.26 s alone): release them first (`_release_earlier_windows`).
* **A settle waits for the app, not the clock** ([_qtwait.py](_qtwait.py)): the shared `_settle`
  helpers return once nothing a fixed wait of that length would have run is still due (owned
  timers due inside it, every started worker thread, transitions, the tick's pending work), and
  at the old deadline at the latest. So a wait FOR something (a load, a reference) is never a
  loop of settles: a settle before the worker starts has nothing to see. Wait on the thing itself,
  `pump_until(pred, timeout, what)`. A wait that depends on speed shows under `taskpolicy -b`
  (background QoS, a slow machine without loading this one): CI's one red on the first cut failed
  there too, and passed unthrottled. `PACER_WAIT_LOG=1` prints at exit every settle that ran to
  its deadline (and on what) and every `pump_until` that timed out or took 1 s or more, per caller:
  a wait that ends by its timeout on one machine only is a test not waiting on what it needs.
  `PACER_WAIT_LOG=sites` logs EVERY wait instead, summed per call site (the innermost tests/ frame
  and its caller): each settle with what it mostly waited on, each `pump_until`, and every
  main-thread `time.sleep`, `processEvents`, `QTest.qWait` and `QEventLoop.exec` a test makes (a
  hand-rolled loop shows as its two lines). Measured with it on 2026-12-13, 70 window files alone:
  ~250 s of waits, most of it the work waited on (a load's worker, a view built inside a
  `processEvents`); the waste was a drag-release timer slept through (12 s in one file, now fired),
  a still compare treated as unknowable (now read off its tick's early-outs) and a few fixed spins.

**No registration over ~45 CI-seconds** (cool/ci-under-45s-each, 2026-12-13). On a warm recording
cache five were over it at -j3: `test_quickest_passes` 69, `test_coaching` 57,
`test_quickest_sectors` 56, `test_export_video` 51, `test_race_controller` 48 s. Profiled per test,
none had a wait ending at its deadline or a sweep the rule lets go (the docked Coaching page's
every-width journey stays per PR in full), so four were split at a seam with no shared helper but
the window, every test moved unchanged: `test_quickest_strips_and_compares`,
`test_coaching_docked_page`, `test_quickest_sector_compares`, `test_export_watchdog`; and the race
window's second open of the demo went (the fingerprint was the same but the tab). A split moves
seconds between registrations, it removes none (alone, the five files summed 153.1 s, the nine
151.3 s): the wall is the shards' summed test-seconds over their lanes.

The second cut, cool/tests-in-three-minutes-2 (2026-12-13), each file alone as CTest runs it in the
same worktree and env on top of #859, origin/main's copy then the branch's, load 1.3-2.1, 306
registrations: `test_quickest_passes` 86.1 → 46.1-46.2 s, `test_lap_column_width` 56.9 → 21.0-21.1 s
and `test_measured_figures` 30.8 → 15.5 s (173.8 → 82.8 s). Two more levers:
* **A shared window per file** ([_shared_window.py](_shared_window.py)): `SharedWindow` keeps one
  StudioWindow (or a small pool keyed by what a test builds it from) across a file's tests and puts
  it back after each: popups closed, escapes out, compare and race ended, place, tab, size, chart
  ranges and focus restored, instance patches undone, then the whole fingerprint compared with the
  one taken at build. Any difference, a changed signal connection, a patched session or a test that
  calls `taint()` closes it and the next test builds a fresh one: a missed put-back costs a rebuild,
  never a wrong pass. `test_quickest_passes` uses it (one window for ~40 tests, a second for its
  luck-free ones; ~10 rebuilds a run, each a test that patched the session or tainted the window).
  `test_quickest_sectors` was measured with it and keeps fresh windows: its tests patch the session
  or move the timing lines, so nearly every release rebuilt, and the record and check cost more than
  the ~1 s a build saves (51.6 → 60-63 s, measured before #859). A test about open, close, first launch or persisted state
  asks for `fresh=True`. Every file that shares passes in its runner's order, in reverse and sorted
  under pytest.
* **A `slow` tier**, the soak's mechanism exactly ([_slow.py](_slow.py)): CTest label `slow`, one
  registration per check (`add_slow_test`), reported Skipped by name in `test` and `test-fast`, run
  by `pixi run test-slow` (`PACER_SLOW=1`), by CI on pushes to main, tags, manual runs and the
  weekly schedule, and before every tag. The owner ruled exactly three re-measurements into it
  (2026-12-13), alone, warm cache: the quickest-pass luck probe 25.3 s, the four refusal probes with
  their negative controls (clip 4.1, motion 6.0, story 5.7, corner 0.8 s; each 13-15 s on a cold
  cache) and the 20-recording lap-column sweep 58.4 s (re-timed 2026-12-13 after review measured
  89 s: 45.0 s alone, warm cache, load 1.4; a cold cache adds the 20 recordings' generation). The
  per-PR lap-column test sweeps four of the twenty (seeds 44, 52, 58, which still fail on the
  double-rounding defect the sweep exists for, and odd seed 53, so the no-habit headline runs per
  PR too).

  **The sweep rule** (2026-12-13) is the only other way into the tier. A test function's matrix
  moves here only when all four hold: (a) it takes >= 4 s alone; (b) it is a sweep, one assertion
  repeated over a matrix (sizes, widths, seeds, palettes, start fractions), not a journey, a
  render or a re-measurement; (c) a per-PR cut stays in its file and reaches every distinct branch
  the matrix reaches, each point explained in one comment; (d) a planted app defect is caught by
  the cut, and NO planted defect is caught only by the full matrix. A sweep whose whole point is
  every value (every width, where a few-px glitch between samples is the defect) fails (d) and
  stays per PR in full: the coaching docked page and the coaching pair, put back by
  cool/tests-sweeps-in-slow-tier when a 3 px glitch slipped both 10 px cuts. Moved by that PR,
  alone, warm cache, `PACER_SLOW=1`: the Quickest sectors windows 18.3 s, the broadcast dialog's
  frames 14.8, the level gap in both palettes 13.3, the pill sweep 8.3, the export's first frame
  from every start 10.9, the coaching theme over every seed 11.2, the PB toast's chrome 6.3 and
  row 6.8 at every size — 90 s, so `pixi run test-slow` takes ~3 minutes summed.
  `tests/test_slow_checks.py` holds the tier to those fourteen, each moved sweep to keeping its
  per-PR cut, and each file that declares one to dispatching it; anything else is proposed with
  its seconds first.

**CI in shards (2026-12-13).** One CI job ran the whole suite on one 3-core runner: 1052 s of a
~19-minute pull-request run (221 registrations, 4104 test-seconds at -j4, the longest
`test_quickest_sectors` at 229 s). Since then `.github/workflows/ci.yml` runs N shard jobs (its
matrix list; 5, GitHub's free-plan cap on concurrent macOS jobs), each building and running its
part of the `test` task's selection. [_ci_shards.py](_ci_shards.py) lists that selection through
ctest with the task's own flags (read off pyproject.toml), bin-packs it largest first by
[ci_costs.txt](ci_costs.txt) (CI seconds per registration; a missing one gets the median; shard 1
starts with its static checks' weight) and seeds the fresh build's ctest cost data from the same
file, so ctest starts the shard's longest tests first; each shard checks its JUnit file names exactly its
plan, with no test failed or not run but by its own skip — ctest silently ignores a
`--tests-from-file` name it does not know — and uploads that record as its LAST step, so a red
step anywhere (smoke included) leaves no record. The required check,
`build + test + lint (macos-14 / arm64)`, is an ubuntu job that needs every shard and the `long`
job (soak + slow tier, `pixi run test-long`, skipped only on a pull request) and runs ONE deciding
step, `_ci_shards.py verdict`: every shard succeeded, `long` succeeded (or was skipped on a PR),
and the records prove the names: one listing, shards 1..N once each, each record ok against its
own plan, the union of what ran equal to the listing by digest.
On a push to main the shards are not run a second time when the pull request that brought it has
tested this very tree (`_ci_shards.py proved`, since 2026-12-29: GitHub had dropped 68 of 169 Macs
asked for in three days, and all of the last 20 merges had their pull request's tree). The same
verdict then reads THAT run's records, each naming the tree it tested, and the run's summary links
to it. A record missing, red or of another tree, a newest run that is not green, a file the caches
are made from, anything unclear: the shards run. No step or job in ci.yml has
`continue-on-error` but two allow-listed warnings.
Each shard's build compiles through ccache (restored from main's latest run on the same pixi.lock,
saved by shard 1 on pushes to main): measured in CI, 13 s of compiling cold, 4 s warm. Only a push
to main saves any cache (`test_the_caches_are_saved_by_main_only_and_keyed_on_the_lock`).
Two setup waits run in the background ([_ci_bg.sh](_ci_bg.sh), each joined by a later step that
prints its output and fails as its own step would): the submodule fetch under setup-pixi, the build
under the recordings' restore (~11 s a shard, from step medians of ten green runs of 2026-12-13).
Refresh the costs from several runs of the same code, each registration's median over them:
`python tests/_ci_shards.py refresh-costs ci-1.log ci-2.log ci-3.log` over `gh run view <id> --log`
dumps (when `plan` warns that over 15 % have none, or the shards drift ~20 % apart). Reproduce shard k:
AGENTS.md. [test_ci_shards.py](test_ci_shards.py) holds the partition, the records and the
workflow's shape.

**Six lanes (2026-12-13).** `test` and `test-fast` run six at once on the dev Mac (its six
performance cores), each CI shard three (`pixi run test -j3`; pyproject.toml has why). Eight lanes ran from
earlier the same day (1c701aa4, 317 registrations: -j4 524.6 s wall, -j8 312.1 s) until, with the
idle BLAS pools gone and the small files bundled, a quiet green `test` of 221 registrations
measured -j6 289 s wall (1577 s summed) against -j8 310 s (2429 s): the seventh and eighth lanes
only put heavy suites on the efficiency cores. `test_budget.py`'s budgets are -j6 seconds since.

**Bundles (2026-12-13).** 108 small files run ten to a process: `bundle.qtfree1-2` and
`bundle.window1-8`, listed with the rule for joining in [bundles.txt](bundles.txt), run by
[_bundle.py](_bundle.py) through each file's own `__main__`. The floor they share, measured alone:
a bare interpreter 0.01 s, numpy + bindings + `studio.session` 0.27 s, a themed QApplication 0.55 s,
with `studio.app` 1.0 s; inside the suite a file costs ~1.0 × its time alone + 1.4 s at -j8
(+0.7 s at -j4; a fit over 111 small files at 1c701aa4, rms 0.7 s). Alone, the 108 files summed
137.2 s and the ten bundles 94.9 s (each 7.3-10.9 s, every one green in file order and reversed);
projected from that fit, the suite's summed seconds drop ~178 s at -j8 and ~118 s at -j4 — a
projection, until a full run re-times it. A member keeps its own registration, labelled `bundled`:
`test`/`test-fast` skip it (`-LE bundled`), and `ctest -R '^test_x$'` and pytest run it alone as
before (`test-core` and `test-ciworld` select by name, and the rule for joining keeps every name
they select out of a bundle, so they select what they did). A failure prints the file's own
traceback and `BUNDLE FAILED: tests/<file>.py::<test>`; a runner stopped early names each file it
never reached, `BUNDLE NOT RUN: …`; a dialog the modal watchdog rejects fails the file it opened in,
and the next file's dialogs are judged afresh. Between files the runner restores the environment,
cwd, `sys.path`, a fresh app-support jail, every module attribute a file rebound (the log lists
them: `put back: studio.prefs._app_support_dir, PySide6.QtWidgets.QMessageBox.exec (added), …` — the
seam-patch idiom of ~35 members, information only), and closes and deletes the top-level widgets
the file made (window2's peak RSS 484 → 459 MB, one run each). Process state no
namespace holds — the time zone, `warnings` filters, the root logger, the excepthooks,
`np.seterr`, and in a window bundle Qt's message handler, the app font, palette, style sheet and
pyqtgraph's options — is put back and printed `BUNDLE LEAK: tests/<file>.py: <what>`: it passes in
CTest, fails under `--strict` (the by-hand proof), and fails everywhere if it could not be put
back. TIMEOUT 120: the slowest bundle ~11 s alone × 2.5 for CI × 4. Measured and
kept ALONE: `test_a_failed_export_keeps_the_earlier_video` (makes a QCoreApplication: the next
widget file crashed), `test_import_ergonomics` (evicts `studio.app`/`workers`/`overlays` from
sys.modules: the next file's patch missed the copy the app held), `test_studio_features` (arms its
own faulthandler timer), `test_bindings_import` (unproven: needs a build); and by the rule, every
file a pixi task names, every `_no_media`/`_ctest`/TIMEOUT-table file, and every file over 5 s
at -j8. A NEW test file is alone until it joins with the proof; `tests/test_bundles.py` holds it all.
The second round (cool/tests-300-seconds, 2026-12-13) took every file the rule let in by then:
no exceptions-table entry but the harmless two, no task naming it, nothing poisoning, and under
3.6 s alone (so under 5 s at -j8 by the fit above), warm cache, load ~2: 30 files. 29 joined,
`bundle.qtfree3` and `bundle.window9-13` (64.3 s alone summed → the six bundles 53.1 s, each
4.4-11.9 s, every one green in file order and reversed under `--strict`; 137 members in 16
bundles). `test_qtwait_compare_idle` imports Qt, so it is in a window bundle. Kept ALONE:
`test_charts_panel`, which fails after its window9 neighbours (a dropped corner label answered a
hover, `['C2', None, 'C2']`) and passes alone. In CI terms the 29 cost 132.5 test-seconds in
ci_costs.txt; a bundle runs at ~2.0x its time alone there (window1 5.0 → 9.4 s, window3
10.0 → 20.8 s), so the six project to ~106: ~26 s saved, a projection until refresh-costs
re-times them.

**CPU, not waits (2026-12-13).** At -j8 the dev Mac is CPU-bound: wall ≈ the suite's CPU seconds
over ~7, so a speed-up is measured in CPU s (user + sys of the file's process tree), not wall alone.
The largest share found was not the tests' work: numpy's OpenBLAS started a pool of one thread per
core at import, and `studio.BLAS_THREADS`' setter left it idle but spinning in sched_yield around
every BLAS call. Every registration now runs with `OPENBLAS_NUM_THREADS=1` (the CMake environment
loop; studio/__init__.py sets it for the app; tests/test_blas_pool.py). cool/tests-less-cpu, 15
heavy files alone, warm cache, origin/main's copy then the branch's: 594.8 → 356.6 CPU s (e.g.
`test_coaching` 87.6 → 31.3, `test_lap_column_width` 62.2 → 20.3, `test_debrief_landing` 48.6 →
14.2; the 48 interpreters `test_footage_checks` starts 52.4 → 14.6), with the synthetic picture
encoded on one x264 thread and the boxcar's window counts counted, not convolved.

**Inner loops, not gates.** `pixi run test-core`, between edits to the core math, runs the 11
registrations that kill every one of the 34 core defects the 2026-09-28 review planted (re-run
2026-09-30: all 34; a nine-test greedy cover, plus `test_focus_list` and `test_truth_matrix`):
16.3 s wall at -j4 (2026-09-28, load 4). It is fitted to those mutants, so `test` stays the gate.
`pixi run test-ciworld`, before pushing a player or compare change, runs the registrations that
build a real `QMediaPlayer` in CI's software-decode world
(`QT_FFMPEG_DECODING_HW_DEVICE_TYPES=none`): 8–9 s wall (2026-09-29, load 19–20). It catches a
race, so one green run proves little, and it emulates neither CI's missing audio device nor its
encoder. Since 0.47.0 one of them, `test_player_seek_present`, also clicks the slider's groove back
across the two-chapter synthetic's seam with macOS's click rule and holds the landing to one frame
(#834). `test_parallel_suite` holds both lists to real registrations; why each is built so:
[pyproject.toml](../pyproject.toml).

**Adding a test.** A fix's test extends the existing test file of the surface it fixes. A new
`tests/test_<name>.py` is for a surface with none, and its pull request says why: after the board
review, test lines grew more than twice as fast as product lines
([AGENT-PLAYBOOK.md §5](../docs/AGENT-PLAYBOOK.md#5-waves-qa-releases-and-measures)). A new file
edits no shared file. Write it as a plain script whose `__main__` runs its tests (CTest runs no file
under pytest; `test_layering` fails a `def test_…` no runner calls, or one pytest and the runner
would disagree on), and put its "why" in the module docstring, with its seconds budget alone
(single digits: the suite has ~306 registrations and 180 s × 4 lanes). A test that only reads uses
its file's shared window where the file has one (`_shared_window.py`); a new window per test is for
open, close, first launch and persisted state.
**On a pull request into `web/main`** no Mac runs. What needs nothing built is asked on Linux
instead, in under a minute (`.github/workflows/web-python.yml`): `ruff`, the public pages, and the
files of `tests/unbuilt.txt`. `python tests/_unbuilt.py` runs those anywhere with Python and numpy,
and `--find` names files that could join. The Mac stays the gate and asks them again.

**A CI run that got no Mac** is asked for again by itself, at most six times
(`.github/workflows/ci-again.yml`, from `main` alone). `python tests/_ask_again.py --look <run>` says
what it makes of a run, and why it leaves one as it is.

To iterate on one test, `pixi run python -m pytest tests/test_<name>.py -k <part>` (add
`--durations=5` for timings): [conftest.py](conftest.py) jails it and makes it run what the file's
runner runs. Why pytest is not the gate: `studio/docs/refused-2026-09.md` §18. CMake registers every
`tests/test_*.py` by itself, as `python tests/<file>.py` with `QT_QPA_PLATFORM=offscreen` and the
bindings on `PYTHONPATH`. Edit [CMakeLists.txt](CMakeLists.txt) only to name the test in its
exceptions table (another environment, or a longer TIMEOUT), or to add a
footage or soak registration. The per-test notes that file carried until 2026-09-24 are history,
kept verbatim in [registration-notes.md](registration-notes.md).

**Two runs on one machine share no temp or app-support files** (they do share `build/Release`
and ctest's `Testing/`). Every process jails its app support
([test_app_support_jail.py](test_app_support_jail.py)) and no test writes a fixed name under the
shared `$TMPDIR` ([test_temp_isolation.py](test_temp_isolation.py), no carve-outs since
2026-11-16), so a `pixi run test*` beside another agent's is not a collision. They still share the
CPU and the VideoToolbox sessions: a check failing near its timeout or on a hardware encode under
that load is re-run alone before it is believed.

**Running tests in an unbuilt worktree.** A fresh agent worktree has no `.pixi` env, no compiled
`_pacer` beside `bindings/pacer/pacer/__init__.py`, no `build/` (so no CTest) and an EMPTY
`3rdparty/gpmf-parser`. Run `git submodule update --init --recursive`, then one file at a time with
the main checkout's interpreter and pytest, as AGENTS.md's "Run one test" spells out: conftest.py
then imports the env's deployed `pacer` (built from the main checkout, so a C++ edit here is not in
it) and puts the interpreter's `bin/` on PATH for ffmpeg/ffprobe. What each symptom means:
`bindings not built in this tree — using the env's deployed pacer at …` on stderr is that fallback
working ([studio/dev/_bindings.py](../studio/dev/_bindings.py)); `No module named 'pacer._pacer'` is
a `PYTHONPATH=bindings/pacer` you set by hand (drop it); `3rdparty/gpmf-parser is empty` at import
is [_samples.py](_samples.py) (a missing clip fails, never skips: CI always has the submodule);
`No such file or directory: 'ffprobe'` is a bare `python tests/test_x.py` with the env's `bin/`
off PATH (use pytest, or `PYTHONPATH=tests/_site`, whose sitecustomize.py adds it). Four files
stay red here, each saying "build first", and rightly: `test_bindings_import` compares the deployed
copy with this tree's build, and `test_app_support_jail`, `test_footage_checks` and
`test_parallel_suite` list this build's CTest registrations. A C++ change needs `pixi run build`.

**Timeouts fit the tests.** The suite tasks give every registration `--timeout 60`; the ones whose
slowest green CI run, times four, passes that carry a TIMEOUT of 120, 240 or 480 s (the exceptions
table in [CMakeLists.txt](CMakeLists.txt), cut 2026-11-29 from 48 green runs; never above 480).
A new test that takes over 15 s in CI joins the tier its own p99 × 4 names, in the PR that adds it.
A timeout is never retried automatically: a retry would hide the next real hang.

**Reading a hang dump.** A Python test still running 10 % (1 to 30 s) before its timeout writes
`==== HANG DUMP: timeout: see hang dump`, the running test (`running test: <test_…>
(<file>:<line>)`), every live child process with its age and command line (an ffmpeg or ffprobe
that never answered names itself), then every thread's stack (most recent
call first), into its log above `***Timeout` ([_hang_dump.py](_hang_dump.py), armed in every
registration by [_site/sitecustomize.py](_site/sitecustomize.py)). The stuck line is the top frame
of the thread whose stack runs through that test; a `Timeout (0:07:45)!` header with no banner
means the test held the GIL in a C call, and its `test_…` frame names it — or that two threads
deadlocked inside PySide6 (one holding the GIL): the 2026-11-27/28 CI timeouts at a first
`from PySide6.QtWidgets import …` were the modal watchdog's thread making a type at the same
moment as the main thread, fixed in `_modal_watchdog._watch`. A thread a test starts must not look
PySide6 names up while the main thread may still be making types. For one by hand, give
ctest a shorter ceiling: `pixi run ctest --test-dir build/Release -R '^test_x$' --timeout 60`.

**A dialog nobody closed.** A `QDialog` that stays the active modal for 20 s
(`PACER_MODAL_WATCHDOG_S`; 0 turns it off) prints `==== MODAL WATCHDOG`, the running test, the
dialog's class, title and text, and every thread's stack, then is rejected, and the process exits
1: the registration fails in ~20 s instead of timing out ([_modal_watchdog.py](_modal_watchdog.py),
armed with the hang dump and by `_qtapp.themed_app()`).

- **C++ Catch2 (5):** `test_ops`, `test_geometry`, `test_coordinate_system`, `test_laps`,
  `test_gps_source`.
- **Python studio (the rest):** pure-Python and registered with CTest — offscreen Qt where they
  import the studio widget tree: the studio-feature / controller / analytics suites incl.
  `test_scrub_conversion`, `test_lap_timing`, `test_chapters`, `test_gapfill`,
  `test_gps_source_bindings`, `test_ingest_equivalence`, `test_studio_features`, `test_compare`,
  `test_controllers`, `test_validate_wallclock`, `test_gmeter`, `test_gmeter_overlay`,
  `test_session_services`, `test_corners`, `test_driving`, `test_consistency`, `test_coaching`, ….

## The Session equivalence gate (two halves)

Every Session refactor (F1 god-object decomposition, E2, the #50 delta-engine dedup) is held to
WHOLE-public-API numerical equivalence via
[studio/dev/golden_session_dump.py](../studio/dev/golden_session_dump.py) (a dense fingerprint of
a Session's whole public analysis API) + [studio/dev/golden_compare.py](../studio/dev/golden_compare.py)
(leaf-by-leaf compare):
- **MANUAL, full-coverage half** — the dump loads one real recording, the chapter
  `PACER_GOLDEN_MP4` names, by default `MK_18_09_26/GX010067.MP4` (a working-set recording, below),
  and compares at eps 0: 182,422 leaves on that default in ~5 s, 171,343 on
  `Sandown 3h 2026/GX010064.MP4` and 180,702 on `SD_19_09_26/GX010068.MP4` (measured 2026-09-24,
  after B1b added the Stats tiles, the ideal-lap Δ family, BRAKING and the trust surfaces — a dump
  taken before that has fewer keys and will not compare with one taken after; on the MK default the
  156,659 leaves they share did not move). None of the three has a sector line, so the sector
  paths are fingerprinted only by the CI half's `gopro_sectors` phase.
  It is a dev-Desktop-only gate; it does NOT run in CI.
- **CI half** — `test_golden_synthetic` automates the SAME machinery
  (`fingerprint(strict=False)` + `golden_compare.walk`, eps 1e-9) over the deterministic SYNTHETIC
  session (`test_session_services._synthetic_session`: stadium loop + seeded g-meter, REAL
  corner/driving/delta/bests/consistency, no media file), across base/ref/ref_cleared phases, plus a
  `drift_noise` phase over `tests/_synthetic.drift_noise_session` (GPS speed noise at the measured
  sigma, one lap drifted 1 % with an unmatched corner boundary — the stadium laps have neither, so
  an alignment-driven or noise-driven change could not move them) and a `drift_median` phase over
  `tests/_synthetic.drift_median_session` (the same three geometries with the drift on the
  MEDIAN-time lap — coaching reads the median lap, so with the drift on the slowest one every
  coaching corner-window projection was the identity and #289's coaching-alignment fix moved 15
  real leaves and 0 synthetic ones), and a `drift_band` phase over
  `tests/_synthetic.drift_band_session` (a LADDER of three laps at 0.118 / 0.289 / 0.460 %
  line-length drift — the band the removed 0.5 % drift gate governed, which no lap of any other
  fixture sits in, so #300's removal of that gate moved 0 of all 24,859 leaves; restoring it moves
  68 of this phase's 15,451). Those are all SEEDED sessions (no GPMF, no `pacer.Laps`, 2-4 laps
  under the 5-8-lap gates), so two more phases run the REAL loader: `gopro` loads the synthetic
  GoPro recording below (generated once per run into a temp dir, fixed seed, jailed) and
  fingerprints it strict — 14 valid laps, one across the chapter seam, ranked coaching rows, no
  placeholder — and `gopro_sectors` places two sector lines on it. The recording's telemetry bytes
  are pinned by SHA-256 in the baseline, so a red gate says first whether the generator or the
  Session math moved. All of it is compared against a
  committed baseline (`golden_synthetic_baseline.json`). It runs with no big file, so it
  gates every future Session-math change in CI (~8 s). Regenerate the baseline only after an
  intentional, reviewed change: `python tests/test_golden_synthetic.py --write-baseline` — it
  prints the leaf / `__unsupported__` / null / NaN counts before vs after, how many of the old
  leaves moved or vanished and how many are new. Above the first 40 leaf lines, a red gate, a
  re-cut and `golden_compare` print EVERY moved family, uncapped: the path with lap / row indices
  and lap-id keys collapsed (`lap_rows[].entry`, `per_lap.<id>.lap_time`), its leaf count, max |Δ|
  and the phases it moved in.

Both halves count a leaf that is NaN on one side only as a difference, and the comparator's summary
line gives each side's NaN-leaf count. NaN compares false with everything, so until 2026-09 a value
that turned into NaN (0/0, the mean of an empty slice) passed the gate as equal.

Run the **manual real-footage gate** around a core-math change, on the **working set**: the
recordings on the dev Desktop the owner chose on 2026-09-23 (T16b) — `Sandown 3h 2026` (`GX0*0064`,
the primary), `SD_19_09_26` (`GX0*0068`), `SD_30_08_26` (`GX0*0065`) and `MK_18_09_26`
(`GX0*0067`, the only anticlockwise one, on the same Daytona Milton Keynes circuit as D24). Each is
~12 GB a chapter, **not committed**, and strictly read-only; CI never sees them and runs the
synthetic gate above instead. The dump defaults to chapter 1 of `MK_18_09_26` (G2): the
recording on D24's own circuit, so it fingerprints the 12 corners the D24 gate did, not Sandown's 7.
To use another, point `PACER_GOLDEN_MP4` at ONE chapter, and use the same one for both dumps of a
comparison. D24 left the dev machine on 2026-09-19 (the owner keeps it on an external drive — never
search for it or mount it). The dump's positional argument is its OUTPUT, and it refuses anything
but a new `.json`; the recording comes only from the variable or its default:

```bash
# export PACER_GOLDEN_MP4="$HOME/Desktop/Sandown 3h 2026/GX010064.MP4"  # optional: the INPUT, read-only
pixi run python -m studio.dev.golden_session_dump /tmp/before.json   # BEFORE the change
# … make the change, then: pixi run build …
pixi run python -m studio.dev.golden_session_dump /tmp/after.json    # AFTER
pixi run python -m studio.dev.golden_compare /tmp/before.json /tmp/after.json   # expect max|Δ| = 0
```

No `PYTHONPATH` is needed above — the dump puts the built `bindings/pacer` on `sys.path` itself,
and since 2026-09-27 the build deploys the whole package into the env, so no run needs one.
It used to be needed and was not documented, so the command as written **exited 2 on intact
footage**: from the repo root `import pacer` resolved to the C++ `pacer/` source directory (a
namespace package with no `GPMFSource`), and the tool reported that AttributeError as
"not readable as GPMF … a partial copy, or a file some tool overwrote". A refusal now names only
what it measured — missing, unreadable, not an MP4 container, not parseable as GPMF, or bindings
that are not importable in this run — and never guesses at a cause
(`studio.dev.golden_session_dump.preflight`, held by `test_golden_hermetic.py`).

## The synthetic GoPro recording (real loader, known truth)

[studio/dev/synth_gopro.py](../studio/dev/synth_gopro.py) writes a HERO13-shaped chaptered
recording (`GX019001.MP4`, `GX029001.MP4`) of a fictional ~971 m, 7-corner clockwise circuit in the
open Atlantic: an ffmpeg H.264 video trak plus a `GoPro MET` gpmd trak carrying GPS9 (10 Hz, UTC
clock, DOP/fix, noise, two teleport glitches), ACCL/GYRO (ZXY) and GRAV/CORI (XZY) from one
rigid-body motion, the 0.46 s GPS lag and 27 ppm media clock measured on the owner's cameras. No
person, kart or real place is in it. It returns the `Truth` it was built from: `Truth.lap_times(line)`
times the laps at ANY line (pass the app's own, `Session.timing_lines_latlon()[0]`),
`Truth.line_at(s)` makes one, and `build()` gives the telemetry bytes without writing files.
[test_synth_gopro.py](test_synth_gopro.py) (~9 s) generates it into a temp dir and runs the real
`Session.load` on it — the only CI fixture where the real loader segments laps (hero6 has none).
Measured on the fixed seed: noise-free at a mid-straight line every lap is within **0.41 ms** of
truth; with the default noise at the app's own line, max **23.4 ms**, mean +2.6 ms.

```bash
pixi run python -m studio.dev.synth_gopro --out /path/to/new-dir   # refuses a non-empty dir
```

Knobs: `--seed`, `--laps` (14), `--chapters` (2), `--gps-noise` (1.0; 0 is noise-free),
`--mirror` (anticlockwise: the circuit's mirror image, another circuit), `--reverse` (THIS circuit
driven the other way round: the same tarmac, built-in track and line, the corners reversed in order
and hand); from Python also `gps_lag_s`, `media_ppm` and `layout=sg.reprofiled(cid, *segments)`
(one corner rebuilt — tightened, a chicane, a kink before it — every other segment where it was),
which [test_focus_list.py](test_focus_list.py) drives the focus list's layout check over. Opt-in HERO13 tracks,
off by default so the default files stay byte for byte what the golden gate pins: `--fps60` (a
59.94 fps picture), `--audio` (a 1 kHz tone) and `--timecode HH:MM:SS:FF` (a GoPro-style NDF
`tmcd`, continued across chapters) — what [test_export_e2e.py](test_export_e2e.py) (~25 s) drives
the real export dialog over, then reads the files it writes.

## Real-footage checks

44 checks re-measure something on a real recording, and each is its own CTest registration,
`footage.<check>`. Without its recording CTest lists it under *"The following tests did not run: …
(Skipped)"* — a skip, never a pass, and never a failure (CI has no footage at all). **When you
report gates, name every `footage.*` that skipped.** Until 2026-09-19 each of them printed a skip
line inside its file and the file reported `Passed`, so when `~/Desktop/D24` went every real-footage
check in the repo became a green no-op. [_footage.py](_footage.py) has the mechanism;
[test_footage_checks.py](test_footage_checks.py) holds it, including the negative control.

| Variable | Points at | Checks | Default (G2), and why |
|---|---|---|---|
| `PACER_GOLDEN_MP4` | THE recording (any real one) | the golden dump; `footage.test_real_render_smoke_if_ffmpeg_and_media`, `…_real_chaptered_non_first_chapter_render_if_media`, `…_real_render_quality_levels_if_media`; `footage.test_pedal_mode_paints_the_chart_band`, `footage.test_pedal_band_holds_each_braking_zone_whole`; the primary of `footage.test_real_media_pane_b_is_reference_at_lap_start` | `~/Desktop/MK_18_09_26/GX010067.MP4`: chaptered (the chaptered render needs a lap inside chapter 2), D24's own circuit (the dump covers what it covered on D24), and the smallest chaptered recording. The compare proof's primary defaults to `~/Desktop/SD_19_09_26/GX010068.MP4` instead: MK has no second recording of its track |
| `PACER_GOLDEN_REF_MP4` | a second, DIFFERENT recording of the SAME track (a reference from another track is refused before pane B opens) | the reference of `footage.test_real_media_pane_b_is_reference_at_lap_start` | `~/Desktop/Sandown 3h 2026/GX010064.MP4`: SD_19_09 and Sandown 3h stand where D24 0060 and 0062 stood, and the three-chapter reference makes pane B resolve a later chapter |
| `PACER_IDEAL_TABLE_MP4` | comma-separated chapters of ONE recording, re-measured alone (how a new row is written) | `footage.test_the_table_still_matches_the_app` | every row of the ideal-lap table, on exactly the chapter files `tests/test_ideal_sample_table.ROW_RECORDINGS` names, under `~/Desktop` — the whole table in one run (~10 s) |
| `PACER_MEASURED_FIGURES_DIR` | a folder holding the working set's folders | the 35 `footage.test_the_*_footage` in `test_measured_figures` (31 of them one lap set of one table each); `footage.accuracy_mk` in `test_validate_wallclock` | `~/Desktop`, where `_LAP_SETS` says each table's recordings are: each check loads exactly the lap sets its table names |
| `PACER_TIMING_DIR` | a folder of official timing sheets (lap CSVs `studio/dev/clubspeed.py` writes from a circuit's heat pages) | `footage.accuracy_mk`: docs/ACCURACY.md's row C against `mk-2026-09-18.csv` | the main checkout's gitignored `.claude/reference/timing/`, found from any linked worktree: the sheets list other drivers, so they are never committed and no other machine has one |

The recordings and the reasons live in [studio/dev/footage.py](../studio/dev/footage.py), shared by
the dump and the tests; `_footage.py` does the lookup. The table checks keep their own variables
because their rows are named recordings (and chapter selections sibling discovery cannot express),
not "a recording". A default that is absent is a skip — for a table, if ANY of its recordings is
absent; every table but focus.py's two-session one is therefore split, one registration per lap
set (`footage.test_the_<table>_rows_of_<set>_match_the_footage`) and, where its prose needs every
set (the coaching tables, floor, brake habit), one for those figures, so a recording on disk
re-measures its own rows — and **a variable you set that
names something absent is a failure** (a folder holding one recording fails every other set's
registration: select the ones it holds with `-R`). Until G2
(2026-09-23) every default still named D24, deliberately, so all fourteen skipped until T16b had
re-measured the published tables on the working set. Which run depends on what is on disk: at the
v0.26.0 gate (2026-11-27) one working-set recording was, and with `PACER_GOLDEN_MP4` pointing at
it the five checks that take one recording ran and passed while the other eleven were reported
Skipped; without the variable, each check missed a default recording and all sixteen skip. (The
coaching tables were then one check, so the recording on disk never re-measured its rows: two stayed
stale through two releases until #768 re-measured them by hand, and the split followed, then the
same split for the braking-direction, beat-rate, floor, brake-habit and #272-record tables.)

Where they run: `pixi run test-footage` runs just these (by their `footage` CTest label);
`pixi run test` runs them with everything else, one at a time under a shared `RESOURCE_LOCK`;
`pixi run test-fast` sets `PACER_FOOTAGE_DEFAULTS=off` and reports each **Skipped by name**, with a
reason naming `test-footage`, rather than excluding them — an excluded test vanishes from the
report. A footage variable you set still runs its checks there. The recordings are the owner's and strictly read-only: record sizes and mtimes around a run.

```bash
pixi run test-footage                                           # all 44; those without their recording skip
PACER_GOLDEN_MP4="$HOME/Desktop/SD_30_08_26/GX010065.MP4" \
  pixi run ctest --test-dir build/Release -R '^footage\.test_real_render' --output-on-failure
```

A new real-footage check goes in its file's `FOOTAGE_CHECKS`, finds its recording through
`_footage.py` (which raises `FootageMissing` rather than printing a skip), and gets an
`add_footage_test(<file> <check>)` line in [CMakeLists.txt](CMakeLists.txt)'s footage block.
`test_footage_checks` fails the build when a declaration and a registration disagree or a declared
check passes without its recording, and a check left in its file's ordinary run fails that run
with `FootageMissing`.

## Soaks

A soak is a probabilistic check too slow for every pull request, kept beside a fast deterministic
guard that does run there. It is its own registration, `soak.<check>` (`<file>.py --soak <check>`,
`add_soak_test` in [CMakeLists.txt](CMakeLists.txt), `LABELS soak`), and it runs only where
`PACER_SOAK=1`: `pixi run test-soak`, and CI on every push to main and every tag. Everywhere else
it is reported *Skipped* by name. There is one: the compare-toggle crash soak in
[test_compare_lifecycle.py](test_compare_lifecycle.py) — 107 s on the dev Mac and 184 s in CI
(2026-09-23/24), for a SIGSEGV whose root cause that file's AST guard catches in 22 ms.

## VideoToolbox checks

The export paths that run through VideoToolbox — h264_videotoolbox, the ProRes VideoToolbox
encoder, and the decode relay that turns itself on over `-hwaccel videotoolbox` — are checks of
their own. Each is its own registration, `videotoolbox.<check>` (`<file>.py --videotoolbox
<check>`, `add_videotoolbox_test` in [CMakeLists.txt](CMakeLists.txt), `LABELS videotoolbox`):
without the session it needs it exits 77 and is reported *Skipped* by name, where it used to
return early and read as a pass. 4 of them need an H.264 VideoToolbox session (the decode relay
among them), which CI's macos-14 runner could not open (CI run 36680230363, 2026-09-30: 2 Passed, 4
Skipped); its macos-15 runner opens it and ran all six (CI run 43304033240, 2026-11-12: 6 Passed), but as
a VM its concurrent decode sessions do not always hold, so the hardware-relay check is reported
Skipped there and runs on the dev Mac (test_export_pipeline.py; #538's run 43348339477; the same
5 Passed and 1 Skipped in the three green runs of 2026-11-27). On the dev Mac
all six run, in `test-fast` and `test`; a file lists them in its `VIDEOTOOLBOX_CHECKS` and leaves
them out of its ordinary run, and a check with a software half keeps that half there.
[_videotoolbox.py](_videotoolbox.py) is the mechanism; `test_videotoolbox_checks` holds the
declarations and registrations one to one. To see CI's H.264 shape here, point `PACER_FFMPEG` at
an ffmpeg wrapper that hides VideoToolbox (it hides the ProRes encoder too, which CI has).
