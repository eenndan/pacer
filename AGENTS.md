# AGENTS.md — `pacer` repository context

`pacer` analyzes **race telemetry** (go-kart / motorsport GPS data) from GoPro videos (GPMF): it
segments **laps and sectors** and visualizes them. The product is **`studio/`**, a local
**PySide6 + pyqtgraph** desktop app (track map, speed/Δ charts, lap table, synced video, g-meter),
pure Python on a **C++23 core** (`pacer/`) through litgen-generated nanobind bindings
(`bindings/pacer`).

This file is loaded into every session; the rest is read on demand:
- **App work:** [studio/README.md](studio/README.md) — module map, layering, perf invariants.
- **C++ core and bindings:** [pacer/README.md](pacer/README.md) — data flow, modules, codegen.
- **Tests, the golden gate, real footage:** [tests/README.md](tests/README.md).
- **Working rules:** [docs/AGENT-PLAYBOOK.md](docs/AGENT-PLAYBOOK.md) — gates, evidence, delivery,
  and how waves, QA rounds and releases run (§5).
- **Owner rulings and the freeze:** [docs/DECISIONS.md](docs/DECISIONS.md) — what he ruled, or the
  default applied; cite a row when a PR relies on one.
- **Before proposing a feature:** [studio/docs/refused-2026-09.md](studio/docs/refused-2026-09.md)
  — the ones measured and refused, with the numbers that killed them.

---

## Directory map

```
pacer/                # repo root: CMakeLists.txt (C++23), pyproject.toml (pixi manifest: deps + tasks),
│                     #   pixi.lock (osx-arm64 ONLY), .github/ (CI)
├── pacer/            # C++ core — one folder = one static lib pacer::<name>: datatypes, geometry,
│                     #   gps-source (GPMF: GPS5/GPS9 + ACCL/GYRO/GRAV/CORI), laps
├── studio/           # THE APP; dev/ = probes and validation scripts; docs/ = write-ups + refusals
├── bindings/pacer/   # the `pacer` Python package (litgen-generated, nanobind runtime)
├── tests/            # Catch2 C++ suites + Python studio tests, all CTest registrations
├── packaging/        # an ungated .app recipe (pacer.spec, build_macos.sh) — see docs/PACKAGING.md
├── docs/             # the PUBLIC pages: ACCURACY.md, FIRST_LAP.md, index.html + media/
└── 3rdparty/         # submodules gpmf-parser + nanobind: `git submodule update --init --recursive`
```

---

## Build, run & test

`osx-arm64` only. `pixi install` builds the env and the editable `bindings/pacer` package.

| task | does |
|---|---|
| `pixi run build` | configure + build everything (cmake + Ninja → `build/Release`), binding codegen included |
| `pixi run test` | **the pre-PR gate**: every CTest registration (a bundled file once, inside its bundle) — on the dev Mac the 6 `videotoolbox.*` export checks run, and each of the 44 real-footage checks whose recording is on disk (CI reports the footage Skipped, and runs 5 of the 6: the hardware-relay check needs a real Mac); the crash soak and the 14 slow checks are reported Skipped by name (see `test-soak`, `test-slow`) |
| `pixi run test-fast` | the inner loop: `test` minus `test_export_video` and `test_compare_lifecycle`, footage, the soak and the slow tier reported Skipped by name; the `videotoolbox.*` export checks run (5 of the 6 in CI) |
| `pixi run test-footage` | only the 44 real-footage checks (`ctest -L footage`) |
| `pixi run test-soak` | only the soaks (`ctest -L soak` with `PACER_SOAK=1`): the compare-toggle crash soak. CI runs it on pushes to main, tags, manual runs and the weekly schedule |
| `pixi run test-slow` | only the slow tier (`ctest -L slow` with `PACER_SLOW=1`, `tests/_slow.py`): the three re-measurements the owner ruled off the PR path (the quickest-pass luck probe, the four refusal probes, the 20-recording lap-column sweep) and the full matrices of eight exhaustive sweeps, each with a per-PR cut left in its file (the sweep rule, tests/README.md). CI runs them on pushes to main, tags, manual runs and the weekly schedule |
| `pixi run test-long` | the soak and the slow tier in one ctest, three at a time: what CI's `long` job runs (off the PR path) |
| `pixi run test-core` | optional, not a gate: between core-math edits, the 11 registrations that kill all 34 planted core defects (the mutant cover; why: `pyproject.toml`) |
| `pixi run test-ciworld` | optional, not a gate: before pushing a player or compare change, the registrations that build a real `QMediaPlayer`, in CI's software-decode world |
| `pixi run golden` | only the core-math equivalence gate (`test_golden_synthetic`: seeded sessions + the synthetic GoPro through the real loader) — ~8 s |
| `pixi run verify` | the truth test a visitor runs, no footage: the real loader on a synthetic two-chapter GoPro with known truth, then the golden gate, measurements printed |
| `pixi run smoke` | the CI E2E gate: full `StudioWindow` offscreen on the bundled sample |
| `pixi run studio [-- files]` | the app, on the recordings you name |
| `pixi run gen-bindings` | regenerate the bindings |
| `pixi run lint` · `fmt` · `fmt-check` | `ruff check .` · clang-format in place · its non-mutating CI check (both skip the generated `nanobind_pacer.cpp`) |
| `pixi run typecheck` | pyright (basic) over the allow-listed Qt-free core modules in `pyrightconfig.json` — ~7 s, no build needed. A module joins the list in the PR that makes it clean, a new Qt-free module in the PR that creates it; `pixi run typecheck studio/<m>.py` lists one module's errors |

- **Suite timings**, each with its date, registration count and load, are in
  [tests/README.md](tests/README.md): the suite grows every week, and a time typed here went stale.
- **`test` and `test-fast` run six tests at once** (`CTEST_PARALLEL_LEVEL=6` in the task env;
  each 3-core CI shard appends `-j3`). Append `-j4` when a second suite must run beside it, `-j1`
  for a serial run to rule an interaction between tests in or out; never put a `-j` inside a
  task — ctest 4 rejects a second one. Why six: `pyproject.toml`.
- **Bundles:** 137 small files run five to ten to a process (`bundle.<name>`, listed in
  `tests/bundles.txt` with the rule for joining). Each keeps its own registration, labelled
  `bundled`, which `test`/`test-fast` skip (`-LE bundled`) — `ctest -R '^test_x$'` and pytest run
  it alone as before. A failure names `tests/<file>.py::<test>`. A new test file is alone by
  default; `python tests/_bundle.py <name> [--reverse] --strict` reproduces or proves one.
- **A `Timeout` far past `--timeout` is the Mac sleeping mid-run**, not a hang (both tasks run under
  `caffeinate -si`; check `pmset -g log`). One AT the limit while other lanes are busy is
  contention: check `uptime` and re-run the test alone.
- **Run one test:** `pixi run ctest --test-dir build/Release -R '^test_x$' --output-on-failure` —
  CTest injects the `QT_QPA_PLATFORM=offscreen` a bare `python tests/test_x.py` can miss (and
  `PYTHONPATH=bindings/pacer`, which no run needs: the build deploys the whole bindings package
  into the env, `tests/test_bindings_import.py`). **One test function:** `pixi run python -m pytest
  tests/test_x.py -k <part>` (jailed by `tests/conftest.py`; for iterating, not the gate).
  **In a worktree with no build** (no `.pixi`, nothing compiled): `QT_QPA_PLATFORM=offscreen
  PACER_APP_SUPPORT_JAIL=1 "$(git rev-parse --path-format=absolute --git-common-dir)/../.pixi/envs/default/bin/python"
  -m pytest tests/test_x.py` — the main checkout's env, its deployed `pacer` and ffmpeg; first
  `git submodule update --init --recursive` (what each symptom means: [tests/README.md](tests/README.md)).
- **Which tests read a module:** `pixi run python -m studio.dev.tests_for studio/<m>.py` prints the
  test files importing it directly (a ready `ctest -R` and pytest line) and how many reach it
  transitively, with ctest's recorded times when the build has them. An inner loop, not a gate.
- **Real-footage checks** (`footage.<check>`) re-measure published figures on the owner's Desktop
  recordings. Without its recording a check is reported *Skipped* by name — a skip is not a pass,
  so **name every skipped `footage.*` when you report gates.** Variables, defaults and how to add
  one: [tests/README.md](tests/README.md).
- **Golden equivalence gate:** a timing / geometry / delta / Session change must keep the validated
  numbers. CI half: `pixi run golden` (re-cut its baseline only after a reviewed, intentional
  change: `python tests/test_golden_synthetic.py --write-baseline`). Manual half, on real footage:

  ```bash
  pixi run python -m studio.dev.golden_session_dump /tmp/before.json   # BEFORE the change
  # … make the change, then: pixi run build …
  pixi run python -m studio.dev.golden_session_dump /tmp/after.json    # AFTER
  pixi run python -m studio.dev.golden_compare /tmp/before.json /tmp/after.json   # expect max|Δ| = 0
  ```

  No `PYTHONPATH` needed. The dump's positional argument is its OUTPUT (it refuses anything but a
  new `.json`); the recording comes only from `PACER_GOLDEN_MP4` or its default.

---

## PR workflow (the CI sequence)

CI runs these on every push and PR — run them locally first, in this order:

1. `pixi run build` — compiles the core and regenerates the bindings.
2. **Bindings drift** — any `pacer/**/*.hpp` edit (even a comment) regenerates
   `bindings/pacer/nanobind_pacer.cpp` + `bindings/pacer/pacer/__init__.pyi`: **commit BOTH**, or
   `git diff --exit-code -- bindings/` fails.
3. `pixi run lint`.
4. `pixi run fmt-check` (`pixi run fmt` fixes it).
5. `pixi run typecheck`.
6. `pixi run test` — green.
7. `pixi run smoke`.

**CI runs the tests in 2 shards** (`.github/workflows/ci.yml`): two macos-15 jobs at once, each
building and running its part of `test`'s selection at `-j3`, bin-packed by CI seconds
(`tests/_ci_shards.py`, `tests/ci_costs.txt`). Shard 1 also runs steps 2–5 before its tests and 7 after them.
One status, `build + test + lint (macos-14 / arm64)`, needs every job, and its one deciding step
(`_ci_shards.py verdict`) fails unless every job succeeded and the shards' records prove each
registration ran, cleanly, exactly once. A push to main whose very tree its pull request tested
green is proved from that run's records instead (`_ci_shards.py proved`; in doubt the shards run).
On a push to main, a tag, a manual run or the
weekly schedule a `long` job runs the soak and the slow tier (`pixi run test-long`); on a PR the
shards report them Skipped by name. Reproduce shard 2 of 2 locally, after `pixi run build`:
`pixi run python tests/_ci_shards.py plan --shard 2/2 --out "$TMPDIR/shard.txt" && pixi run test --tests-from-file "$TMPDIR/shard.txt"`
— the split follows the listing, so it is CI's shard 2 only when `plan`'s printed "suite: N
registrations (digest)" matches the CI log's (a new test or a stale build moves names).

- **One focused change per PR.** Match the surrounding comment density, naming and idiom; favour
  "why" comments over restating the code.
- **Add or update a test for any behaviour change** — pure logic: a Qt-free module with a
  synthetic-data test ([tests/_synthetic.py](tests/_synthetic.py)); real-widget paths: an
  offscreen-Qt test. A new `tests/test_<name>.py` registers itself (offscreen Qt + the bindings
  on PYTHONPATH) and its "why" goes in its module docstring; `tests/CMakeLists.txt` is edited
  only for its exceptions table ([tests/README.md](tests/README.md)).
- **Refused features stay refused** unless you bring NEW evidence. A new refusal is the next free
  section of `studio/docs/refused-2026-09.md` on your base; `tests/test_measured_figures.py`
  checks the numbering and every citation of it.
- **Changelog:** a user-visible change (feature, fix, behaviour tweak) adds its own fragment,
  `changes/<branch-slug>.md` (branch `f1/foo` → `changes/f1-foo.md`), and never edits
  [CHANGELOG.md](CHANGELOG.md): a `### Added`, `### Changed` or `### Fixed` heading over `- `
  bullets of at most 2 lines × 100 characters, ending in `(#PR)` if you know it (the fold finds it
  otherwise). Internal refactors/tests/docs get none. `tests/test_version.py` parses every fragment
  and holds each section after 0.2.0 to Highlights/Added/Changed/Fixed entries of at most 3 lines.
  CI fails a PR that edits CHANGELOG.md unless its title starts with "release" or it deletes the
  fragments it folds.
- **Release:** `pixi run changelog` previews the fold; `pixi run changelog --write --release x.y.z`
  folds every fragment under `## [x.y.z] — today` with its compare link and deletes them. Write its
  Highlights (5–8 bullets), bump the version in its THREE places — `studio/__init__.py`
  `__version__` (canonical: read by `packaging/pacer.spec` and the About card), `pyproject.toml`
  (names the `.dmg`) and `bindings/pacer/pyproject.toml` — re-capture or re-waive `docs/media` per
  its `CAPTURED.json`, then tag. `tests/test_version.py` fails on any step missed. Run
  `pixi run test-soak` and `pixi run test-slow` before tagging; CI runs both again on the tag.

---

## Rules and gotchas

1. **Everything under `~/Desktop` is the owner's footage and strictly read-only** — never a path
   you pass as an output. D24 now lives on an external drive: never search for it or mount it.
2. **`~/Library/Application Support/pacer` is the owner's data, and no test or tool may resolve
   it.** Every store resolves through `studio/app_support.py`: CTest jails every registration (the
   loop that must stay LAST in `tests/CMakeLists.txt`), and a test file run by hand is jailed too.
   **An ad-hoc probe outside `tests/` is not** — call `studio/dev/_jail.py`'s
   `divert_app_support(...)` before building a window, or run it with `PACER_APP_SUPPORT_JAIL=1`.
   `tests/test_app_support_jail.py` holds this (H8: a `ctest` run once wrote a fixture row into the
   owner's real `library.json`).
3. **Never hand-edit generated bindings** (`bindings/pacer/nanobind_pacer.cpp` between the litgen
   markers, `*.pyi`) — change the header or litgen options and `pixi run gen-bindings`. The
   `#include` preamble at the top of `nanobind_pacer.cpp` is the one hand-kept region.
4. **Layering:** ingest → load → session → controllers → views. Only `session.py`, `load.py`,
   `ingest.py` and `tracks.py` may import `pacer`; views stay pacer-free; and only the view /
   Qt-infrastructure modules may import Qt, so the data core stays headless.
   `tests/test_layering.py` enforces both directions; the other studio rules (local-meter
   coordinates, perf invariants) are in studio/README.md.
5. **Units and coordinates:** speeds in m/s (×3.6 only at display), angles in degrees. Lap timing
   is purely geometric — the start/finish crossing interpolated along the chord — and the timing
   lines are in LOCAL metres: mixing local and GPS coordinates is the core's main hazard.
6. `assert()`-guarded invariants vanish under `NDEBUG`/Release — never rely on them at runtime.

---

## Key dependencies

pixi (conda-forge, osx-arm64) · CMake ≥ 3.28 + Ninja · scikit-build-core · litgen (git) →
nanobind 2.7 (`>=2.7,<2.8`, held on the line of the `3rdparty/nanobind` submodule, the copy
compiled into `_pacer.so`: a bump moves both in one PR; the 1.3.2 in the root `[build-system]` is
only the sdist build floor) · gpmf-parser (submodule) · Catch2 · PySide6 + pyqtgraph + qtawesome
(Phosphor icons, `studio/theme.py`) · Python 3.13 + numpy. `ninja` and `catch2` are **explicit**
pixi deps: an interrupted `pixi add` once pruned them and broke the build.

## gitnexus (optional code-graph index)

Often unavailable: its MCP server may not connect, and the index (`.gitnexus/`, only in the owner's
checkout, not in a worktree) may be months stale — read the code when it fails. Otherwise:
`gitnexus status` first, `gitnexus analyze` to refresh; then `gitnexus query "<concept>"`,
`gitnexus context "<symbol>"`, `gitnexus impact "<symbol>"`. The engine is LadybugDB/Kùzu, not
Neo4j — use `labels(n)` and `(n:Label)`; `type(r)` is unsupported.
