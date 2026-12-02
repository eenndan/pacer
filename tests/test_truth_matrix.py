"""THE TRUTH MATRIX: every number above the timing core against the ground truth it was generated
from (TRUTH-1; next-level review 2026-09-28, moves 4 and 10).

WHY. Until this file no test compared a sector split, the ideal lap, the gap to it, a corner's time
or minimum speed, the rise of the Δ trace through a corner or the time on the brakes with TRUTH:
`test_synth_gopro.py` holds lap times at one seed and noise 0/1, the corner count and direction,
and whether the Stats tiles are "populated". A number can be populated and wrong. The review found
three that are (sector splits snapped to the 10 Hz fixes until TRUTH-5; the ideal lap reads fast
under noise; the Δ trace put half of a corner's line loss elsewhere until TRUTH-10), none of which
any test could see.

THE GRID. `studio/dev/synth_gopro.py`'s recording through the REAL loader (`discover_siblings` ->
`Session.load`), at SEEDS × NOISES: three seeds (the CI seed is among the least biased for the ideal
lap, seed 2 among the worst) × GPS noise 0, 2 and 4.5 (pooled calibration: the owner's real lap
σ of 25/53/87 ms reads as noise ≈ 2.1/4.4/7.2). Each recording keeps the app's own start line and
gets the golden gate's two sector lines (mid-straight on `Circuit.straights[2]` and `[5]`), placed
through `apply_timing_lines_latlon` as a user places them. App laps are matched to true laps by
their START TIME, so a noise level that segments a different lap count fails by name instead of
comparing lap k with lap k+1. Row 6 adds two bare-Session fixtures with a planted one-corner line
change (`tests/_synthetic.line_change_session`): the stadium, and the GoPro's 7-corner circuit —
a non-stadium shape, so a fix proven here is not a fix for one geometry.

ONE TABLE, `ROWS`: per statistic and noise level (or fixture), the value MEASURED on the tree that
wrote it, a status and its bounds. Every value is a truth error — app minus truth — never a pinned
app output (review §7), and every bound is the measured value with at most 1.5× headroom
(`test_the_table_keeps_its_own_rules` holds that):
  * green     — stat ≤ tol.
  * known-red — tol < stat ≤ ceiling. `tol` is what the named fix (`fixed_by`) must reach and
                `ceiling` is today's value with headroom, so the row is strict BOTH ways: a fix
                that turns it green fails here until it flips the status, and a change that makes
                it worse fails too.
  * stated    — a known effect pinned under its ceiling, to be said in words on its surface. A
                stated row whose size is already written somewhere, or whose fix has a named
                target (row 7: TRUTH-12's), also carries a floor (`tol`, stat > tol), so the words
                cannot outlive the effect.
Braking truth (row 7) is the app's OWN pipeline — its session threshold, its COAST_SMOOTH_S
boxcar, its event detector — run on the noise-free TRUE speed at the same instants, so the row
isolates what GPS noise adds and nothing definitional. It is therefore blind to the detector's own
logic, which tests/test_driving.py's known-answer tests hold.

Rows: 1 lap time · 2 sector split · 3 ideal lap (mean bias over seeds) · 4 gap to ideal · 5 corner
time and minimum speed (p18's truth window) · 6 rise of Δ through each corner, on the GoPro and on
the line-change fixtures (trace, Corners table, and the two against each other), and 6c the
de-drift's tilt from a line change against the leave-one-window-out noise floor (refusal §21) · 7
time on the brakes and brake events per lap · 8-10 the Stats page (TRUTH-2), below.

THE STATS PAGE (rows 8-10), against every `SessionStats` field the golden `stats` leaf carries:
  lap_stats  Vmax, average, Vmin, peak lateral g, peak braking g → row 8 (`lap.*`); brake_s and
             brake_n → row 7; coast_s → `coast.per_lap`. The lap table's distance and entry speed
             (`Session.lap_rows`) are row 8 too; the average reads that same odometer.
  totals     distance_m, moving_s → row 9 (`session.*`). duration_s, start_clock and end_clock
             have no measured truth: the file's own span and its GPS9 clock read back.
  speed_bands_kmh, lateral_g_bands → row 9 (`bands.*`), each binned on the APP's own edges for
             the same laps, so the row measures the channel and not the binning. speed_bands_mph
             is the same `_band_report` path in another unit and follows from the km/h row.
  gg_envelope (and the gg_cloud under it) → `gg.envelope`, truth from v²κ and dv/dt.
  longest_coast_s → `coast.longest`. The generator has no coast phase and the app's pipeline on
             the true speed finds none, so every coasting second is GPS noise: stated per noise.
  session_vmax, slowest_corner, and the SPEED · G peak tiles are maxima and medians of row 8's
             per-lap values; pace, pace_trend, race_pace, stints, stint_break_s, stint_count,
             pace_cov and laps_within_1pct are functions of row 1's lap times and windows.
  The DATA TRUST card's lateral gain → row 10 (`gcheck.lat_gain`), stated with a floor: the
             comment at `studio/gmeter.py`'s _GAIN_* constants states its size and cause.

Run: python tests/test_truth_matrix.py [--measure]   (--measure prints every statistic, for a
re-measure after an intentional change; ~10 s alone on a quiet Mac, needs the pixi env's ffmpeg)
"""
import dataclasses
import os
import re
import shutil
import sys
import tempfile
import time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)

import numpy as np  # noqa: E402
from _synthetic import line_change_delta, line_change_session  # noqa: E402

import pacer  # noqa: E402  (app-local metres -> GPS, the Session's own coordinate system)
from studio import chapters, corners, driving  # noqa: E402
from studio import session as session_mod  # noqa: E402
from studio import stats as stats_service  # noqa: E402
from studio._signal import speed_long_g  # noqa: E402
from studio.corner_model import SegmentBests  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

SEEDS = (sg.DEFAULT_SEED, 1, 2)
NOISES = (0.0, 2.0, 4.5)
SECTOR_STRAIGHTS = (2, 5)        # the golden gate's placement (test_golden_synthetic)
LINE_CHANGES = {"stadium": dict(amp_m=1.0, corner=1, layout="stadium"),
                "circuit": dict(amp_m=2.0, corner=4, layout="circuit")}
LINE_CHANGE_GRID_AMPS = (0.5, 1.0, 2.0)   # row 6c: metres wide, through every circuit corner


@dataclasses.dataclass(frozen=True)
class Row:
    stat: str
    level: object                # a GPS noise level, or a line-change fixture's name
    measured: float              # this tree's value (see MEASURED_ON)
    status: str                  # green | known-red | stated
    tol: float | None = None     # green: stat <= tol; known-red: the fix's target, stat > tol;
                                 # stated: an optional floor, stat > tol
    ceiling: float | None = None  # known-red / stated: stat <= ceiling
    fixed_by: str = ""


MEASURED_ON = ("2026-09-29 on main 95694b9 (rows 1-7 first on 6301923, identical); row 2 on "
               "cool/sector-dedrift's tree (2026-11-21); row 6c 2026-09-30 on main cc725ac; row 6's Δ trace 2026-09-30 on "
               "TRUTH-10's tree (main 696cb81); row 9's gg.envelope on "
               "cool/g-and-speed-on-one-clock's tree (2026-12-02)")
G, R, S = "green", "known-red", "stated"
_T9 = ("refused: the leave-one-window-out refit (TRUTH-9) cannot tell the stadium's two turns "
       "apart (studio/docs/refused-2026-09.md §21)")
_T6 = "TRUTH-6 (said in words on the IDEAL LAP tooltips; TRUTH-11's de-bias closed)"
_T12 = "TRUTH-12 (noise-aware brake threshold, noise 0-2; row 7's stated floor is its target)"
# Seconds unless named; `level` is the GPS noise, or the line-change fixture. Every value is an
# ERROR against truth (app − truth), so it is the size of the error that is bounded.
ROWS: tuple[Row, ...] = (
    # 1 · lap time at the app's own line: every matched lap, pooled over the seeds
    Row("lap_time.max", 0.0, 0.00401213, G, tol=0.0060),
    Row("lap_time.max", 2.0, 0.0551679, G, tol=0.080),
    Row("lap_time.max", 4.5, 0.123078, G, tol=0.180),
    Row("lap_time.mean", 0.0, 0.000161181, G, tol=0.00024),
    Row("lap_time.mean", 2.0, 0.00157637, G, tol=0.0023),
    Row("lap_time.mean", 4.5, 0.00357036, G, tol=0.0053),
    # 2 · sector split at the golden placement. Each boundary is where the lap crosses the line,
    # between two fixes (TRUTH-5). Snapped to the nearest 10 Hz fix, as it was, the interior
    # split (S2) read 54 ms sd and 85 ms worst at noise 0 (`test_every_row_has_teeth` plants that
    # snap back). Left at noise 0: a bias of a few ms at each line, the same on every lap (the
    # column mean) — ~3.5 ms early at both as loaded, 1-3 ms either way with the boxcar off, so
    # not all the boxcar's. At noise 2 and 4.5 the spread is the GPS noise's.
    # Since cool/sector-dedrift each lap's rigid receiver shift is taken off before the lines are
    # crossed (`Session._sector_drift`), and the noisy rows fell to a quarter: interior sd 0.1066 →
    # 0.0237 s at noise 2, 0.241 → 0.051 s at 4.5 (refusal §26's chip gate keeps the old figures,
    # `clip_refusals.ROW2_SIGMA_BEFORE_DEDRIFT`).
    Row("sector.interior_sd", 0.0, 0.0006249, G, tol=0.0009),
    Row("sector.interior_sd", 2.0, 0.0236525, G, tol=0.034),
    Row("sector.interior_sd", 4.5, 0.0508206, G, tol=0.074),
    Row("sector.max", 0.0, 0.00876564, G, tol=0.012),
    Row("sector.max", 2.0, 0.1154, G, tol=0.17),
    Row("sector.max", 4.5, 0.266468, G, tol=0.39),
    Row("sector.col_mean", 0.0, 0.00440983, G, tol=0.0064),
    Row("sector.col_mean", 2.0, 0.00554892, G, tol=0.0080),
    Row("sector.col_mean", 4.5, 0.0120714, G, tol=0.017),
    # 3 · the ideal lap: |mean over the seeds| of app − true ideal (an order statistic of noisy
    # cells reads fast). Stated, in words and with no figure, by both IDEAL LAP tooltips
    # (TRUTH-6: stats_ideal.IDEAL_NOISE_SENTENCE). The de-bias that was to fix it (TRUTH-11) is
    # closed: its size is not estimable per recording (studio/docs/falsification-2026-09.md §1).
    # The floor is that fix's old 30 ms target, so an effect that shrinks under it fails here
    # until the sentence and refusal §2's figures are re-read.
    Row("ideal.mean_bias", 0.0, 0.00739398, G, tol=0.011),
    Row("ideal.mean_bias", 2.0, 0.160903, S, tol=0.030, ceiling=0.240, fixed_by=_T6),
    Row("ideal.mean_bias", 4.5, 0.698047, S, tol=0.030, ceiling=1.04, fixed_by=_T6),
    # 4 · the gap to ideal (best lap − ideal): worst seed. Stated with row 3, by the same sentence.
    Row("gap.max", 0.0, 0.00946271, G, tol=0.014),
    Row("gap.max", 2.0, 0.302574, S, tol=0.030, ceiling=0.45, fixed_by=_T6),
    Row("gap.max", 4.5, 0.799545, S, tol=0.030, ceiling=1.19, fixed_by=_T6),
    # 5 · corner time (s) and minimum speed (km/h) per (lap, corner) over p18's truth window: rms
    Row("corner.time_rms", 0.0, 0.02221, G, tol=0.033),
    Row("corner.time_rms", 2.0, 0.0936704, G, tol=0.14),
    Row("corner.time_rms", 4.5, 0.128161, G, tol=0.19),
    Row("corner.vmin_rms", 0.0, 0.0189383, G, tol=0.028),
    Row("corner.vmin_rms", 2.0, 0.994005, G, tol=1.49),
    Row("corner.vmin_rms", 4.5, 2.26322, G, tol=3.39),
    # 6a · rise of Δ through each corner on the GoPro, worst (lap, corner): the Δ trace, the
    # Corners table, and the two against each other. Since TRUTH-10 the trace reads the table's
    # own warp, so trace vs table is only the DRAWN curve's 400-point grid (2.5 m) read at the
    # corner edges: the same warp evaluated at the edges (`delta_at_lap`, the per-frame readout)
    # equals the table to 1e-9 at every noise (tests/test_delta_engine.py). Before it the trace
    # paired laps at equal odometer fraction and read 121 / 128 / 386 ms off the table — the slow
    # lap's half-spin at C5 changes its odometer where the others' does not. At noise 4.5 the grid
    # alone puts 2 of 273 cells past 10 ms (10.3, 11.1): stated here, no fix scheduled.
    Row("delta.trace", 0.0, 0.0285749, G, tol=0.040),
    Row("delta.trace", 2.0, 0.112088, G, tol=0.168),
    Row("delta.trace", 4.5, 0.210539, G, tol=0.31),
    Row("delta.table", 0.0, 0.0267495, G, tol=0.040),
    Row("delta.table", 2.0, 0.113373, G, tol=0.17),
    Row("delta.table", 4.5, 0.211276, G, tol=0.31),
    Row("delta.trace_vs_table", 0.0, 0.00271514, G, tol=0.0040),
    Row("delta.trace_vs_table", 2.0, 0.0041819, G, tol=0.0062),
    Row("delta.trace_vs_table", 4.5, 0.0111334, R, tol=0.010, ceiling=0.0167,
        fixed_by="none scheduled: the drawn Δ's 400-point grid, not its frame (6a's comment)"),
    # 6b · the planted one-corner line change (truth: stadium C1 0.128 s, circuit C4 0.114 s),
    # worst corner. Off the stadium the table is already true; on it the de-drift absorbs half,
    # and stays red: the refit that was to fix it was measured and refused (_T9). Since TRUTH-10
    # the trace IS the table (trace vs table ≤ 0.5 ms on both): off the stadium it is true, and on
    # it it carries exactly the table's de-drift error, nothing of its own.
    Row("line_change.trace", "stadium", 0.0627058, R, tol=0.010, ceiling=0.094, fixed_by=_T9),
    Row("line_change.trace", "circuit", 0.0033264, G, tol=0.0049),
    Row("line_change.table", "stadium", 0.0627417, R, tol=0.010, ceiling=0.094, fixed_by=_T9),
    Row("line_change.table", "circuit", 0.00285145, G, tol=0.0042),
    Row("line_change.trace_vs_table", "stadium", 8.30489e-05, G, tol=0.00012),
    Row("line_change.trace_vs_table", "circuit", 0.000474952, G, tol=0.0007),
    # 6c · refusal §21's evidence, noise-free. A line change of 0.5, 1 and 2 m through EACH of the
    # circuit's 7 corners: the Corners table's worst corner, and the tilt the de-drift puts on the
    # changed lap's shift (m) — against the leave-one-window-out change GPS noise alone makes on
    # the GoPro's clean laps (m, the largest per noise level), which a detector for that tilt
    # would have to clear. The tilt is under the noise-2 floor: `test_row6_...` holds that. §21
    # and `corners._rigid_shift` quote these values (and 6b's stadium table): `_PROSE_QUOTES`.
    Row("line_change.grid_table", "circuit", 0.00782267, G, tol=0.010),
    Row("line_change.grid_tilt", "circuit", 0.082135, S, tol=0.055, ceiling=0.12),
    Row("drift.loo_floor", 0.0, 0.0657999, S, tol=0.044, ceiling=0.098),
    Row("drift.loo_floor", 2.0, 0.180677, S, tol=0.12, ceiling=0.27),
    Row("drift.loo_floor", 4.5, 0.37258, S, tol=0.25, ceiling=0.55),
    # 7 · time on the brakes per lap (s), and brake events per lap (the Stats tile's count), |mean|
    # of app − the app's own pipeline on the true speed: exactly what GPS noise adds. The row
    # isolates GPS noise and is blind to the detector's own logic (tests/test_driving.py has that).
    # Noise adds time on the brakes on almost every lap (measured 2026-09-29, and no check
    # re-counts it: 42 of 42 at noise 2, 41 of 42 at 4.5): stated, in words and with no figure, by
    # both DRIVING tooltips (TRUTH-7; tests/test_stats.py holds the sentence). The floor is
    # TRUTH-12's target, so a noise-aware threshold that reaches it fails here until the row goes
    # green and that sentence is re-read.
    Row("brake.mean", 0.0, 0.00238095, G, tol=0.0035),
    Row("brake.mean", 2.0, 0.696424, S, tol=0.30, ceiling=1.04, fixed_by=_T12),
    Row("brake.mean", 4.5, 0.76616, S, tol=0.30, ceiling=1.14, fixed_by=_T12),
    Row("brake.count", 0.0, 0.0, G, tol=0.0),
    Row("brake.count", 2.0, 0.0238095, G, tol=0.035),
    Row("brake.count", 4.5, 0.261905, G, tol=0.39),
    # 8 · the Stats page per lap: every matched lap pooled over the seeds, max |app − truth|. Speeds
    # in km/h against Truth.v_nodes over the lap's true window (exact extremes: speed is linear in
    # time between nodes); peak g against v²κ and dv/dt; distance (m) against the centreline the
    # kart drives. The load-time position boxcar rounds every corner off, so the odometer — the lap
    # table's distance and the average speed both read it — is ~1.1 % short at noise 0 (10.4 m of
    # 971 m; noise adds length back): stated, and since TRUTH2-ODO every surface that quotes a
    # distance or an average speed says so (`stats.ODOMETER_NOTE`, "about 1-3% short").
    Row("lap.vmax", 0.0, 0.0787918, G, tol=0.118),
    Row("lap.vmax", 2.0, 1.46684, G, tol=2.2),
    Row("lap.vmax", 4.5, 3.80899, G, tol=5.7),
    Row("lap.vmin", 0.0, 0.0179453, G, tol=0.026),
    Row("lap.vmin", 2.0, 1.5606, G, tol=2.3),
    Row("lap.vmin", 4.5, 3.5406, G, tol=5.3),
    Row("lap.avg", 0.0, 0.859496, S, ceiling=1.28),
    Row("lap.avg", 2.0, 0.898457, S, ceiling=1.34),
    Row("lap.avg", 4.5, 0.880122, S, ceiling=1.32),
    Row("lap.dist", 0.0, 10.7419, S, ceiling=16.1),
    Row("lap.dist", 2.0, 12.3037, S, ceiling=18.4),
    Row("lap.dist", 4.5, 12.7748, S, ceiling=19.1),
    Row("lap.entry", 0.0, 0.017847, G, tol=0.026),
    Row("lap.entry", 2.0, 1.86739, G, tol=2.8),
    Row("lap.entry", 4.5, 2.68017, G, tol=4.0),
    Row("lap.peak_lat_g", 0.0, 0.0541882, G, tol=0.081),
    Row("lap.peak_lat_g", 2.0, 0.0493137, G, tol=0.073),
    Row("lap.peak_lat_g", 4.5, 0.0470888, G, tol=0.070),
    Row("lap.peak_brake_g", 0.0, 0.105356, G, tol=0.158),
    Row("lap.peak_brake_g", 2.0, 0.11971, G, tol=0.179),
    Row("lap.peak_brake_g", 4.5, 0.249212, G, tol=0.37),
    # 9 · the Stats page per session, worst seed: the recording's distance (m; the same rounded
    # odometer, stated) and moving time (s); the speed and lateral-g bands (s/lap, the worst band,
    # on the app's own edges); the p98 grip envelope (g); coasting (s/lap and the longest span,
    # truth 0 — every second of it is GPS noise, stated). The lateral bands move ~1.4 s/lap into
    # the next 0.2 g bar at noise 0: the IMU lateral reads 0.98 of v²κ, and the corner plateaus
    # (1.6 g × grip) sit on the 1.5 and 1.7 g edges, so a 2 % scale moves whole corners across.
    Row("session.distance", 0.0, 161.828, S, ceiling=242),
    Row("session.distance", 2.0, 160.347, S, ceiling=240),
    Row("session.distance", 4.5, 141.971, S, ceiling=212),
    Row("session.moving", 0.0, 0.0644998, G, tol=0.096),
    Row("session.moving", 2.0, 0.101238, G, tol=0.15),
    Row("session.moving", 4.5, 0.1355, G, tol=0.20),
    Row("bands.speed", 0.0, 0.188678, G, tol=0.28),
    Row("bands.speed", 2.0, 0.248832, G, tol=0.37),
    Row("bands.speed", 4.5, 0.347876, G, tol=0.52),
    Row("bands.lat_g", 0.0, 1.42037, G, tol=2.1),
    Row("bands.lat_g", 2.0, 1.37467, G, tol=2.0),
    Row("bands.lat_g", 4.5, 1.35097, G, tol=2.0),
    Row("gg.envelope", 0.0, 0.0658077, G, tol=0.098),
    Row("gg.envelope", 2.0, 0.0729034, G, tol=0.109),
    Row("gg.envelope", 4.5, 0.071656, G, tol=0.107),
    Row("coast.per_lap", 0.0, 0.0, S, ceiling=0.0),
    Row("coast.per_lap", 2.0, 0.0997296, S, ceiling=0.149),
    Row("coast.per_lap", 4.5, 0.453987, S, ceiling=0.68),
    Row("coast.longest", 0.0, 0.0, S, ceiling=0.0),
    Row("coast.longest", 2.0, 0.4, S, ceiling=0.6),
    Row("coast.longest", 4.5, 0.6, S, ceiling=0.89),
    # 10 · the g cross-check's lateral gain − 1, mean over the seeds. The IMU here IS the GPS
    # trajectory (truth 1.0), yet it reads 1.14-1.15: the GPS reference is what is low (studio/
    # gmeter.py's _GAIN_* comment has the cause). Stated with a floor, because that comment
    # states its size; no correction (it would move the 0.8-1.25 verdict gate on real mounts).
    Row("gcheck.lat_gain", 0.0, 0.146912, S, tol=0.10, ceiling=0.20),
    Row("gcheck.lat_gain", 2.0, 0.146248, S, tol=0.10, ceiling=0.20),
    Row("gcheck.lat_gain", 4.5, 0.141493, S, tol=0.10, ceiling=0.20),
)


# ------------------------------------------------------------------------------------ harness
_TMP = tempfile.TemporaryDirectory(prefix="truth_matrix_")
_PICTURES: dict = {}
_CASES: dict = {}


def _picture(path, truth, first, n, ffmpeg):
    """One chapter's placeholder picture, encoded once per (first payload, payload count) and
    copied after: the three noise levels of a seed share their timeline, so they share pictures
    (the analyses never read a pixel)."""
    key = (first, n)
    if key not in _PICTURES:
        _PICTURES[key] = os.path.join(_TMP.name, f"picture_{first}_{n}.mp4")
        sg._encode_video(_PICTURES[key], n * sg.FRAMES_PER_PAYLOAD, ffmpeg)
    shutil.copyfile(_PICTURES[key], path)


@dataclasses.dataclass
class Case:
    seed: int
    noise: float
    truth: sg.Truth
    s: Session
    tl: np.ndarray               # true crossings of the app's start line
    match: dict                  # app lap id -> true lap index k (lap k spans tl[k] .. tl[k+1])
    offset: float                # app clock minus true clock (s)
    sector_lines: list


def _case(seed: int, noise: float) -> Case:
    key = (seed, noise)
    if key in _CASES:
        return _CASES[key]
    rec = sg.generate(os.path.join(_TMP.name, f"rec_{seed}_{noise:g}"), seed=seed, gps_noise=noise,
                      video=_picture)
    s = Session.load(chapters.discover_siblings(rec.paths[0]))
    t = rec.truth
    start, _ = s.timing_lines_latlon()
    lines = [t.line_at(sum(t.circuit.straights[j]) / 2.0) for j in SECTOR_STRAIGHTS]
    assert s.apply_timing_lines_latlon(start, lines, confirmed=True), (
        f"seed {seed} noise {noise:g}: the golden sector lines were refused")
    tl = t.crossings(s.timing_lines_latlon()[0])
    starts = {i: float(s._lap_columns(i)[0][0]) for i in s.valid_lap_ids()}
    near = {i: int(np.argmin(np.abs(tl - t0))) for i, t0 in starts.items()}
    offset = float(np.median([starts[i] - tl[k] for i, k in near.items()]))
    match = {}
    for i, t0 in starts.items():
        k = int(np.argmin(np.abs(tl - (t0 - offset))))
        if abs(tl[k] - (t0 - offset)) < 0.25 and k + 1 < len(tl):
            match[i] = k
    unmatched = sorted(set(starts) - set(match))
    missing = sorted(set(range(len(tl) - 1)) - set(match.values()))
    assert not unmatched and not missing and len(set(match.values())) == len(match), (
        f"seed {seed} noise {noise:g}: app laps {unmatched} start at no true crossing; true laps "
        f"{missing} have no app lap ({len(starts)} valid app laps, {len(tl) - 1} true laps)")
    _CASES[key] = Case(seed, noise, t, s, tl, match, offset, lines)
    return _CASES[key]


def _pass(case: Case, k: int, s_lap: float) -> float:
    """True time lap k passed lap distance `s_lap`."""
    t = case.truth.times_at(s_lap)
    inside = t[(t > case.tl[k]) & (t < case.tl[k + 1])]
    assert len(inside) == 1, (case.seed, case.noise, k, s_lap, t)
    return float(inside[0])


def _true_s_of(case: Case, xs, ys) -> np.ndarray:
    """True lap distance of app-local points: the Session's own local -> GPS map, then the
    circuit's frame."""
    lat, lon = [], []
    for x, y in zip(xs, ys, strict=True):
        g = case.s.cs.global_(pacer.Vec3f(float(x), float(y), 0.0))
        lat.append(g.lat)
        lon.append(g.lon)
    return case.truth.s_at_latlon(np.array(lat), np.array(lon))


# ------------------------------------------------------------------------------------ the rows
def _lap_errors(case: Case) -> np.ndarray:
    return np.array([case.s.lap_time(i) - (case.tl[k + 1] - case.tl[k])
                     for i, k in case.match.items()])


def _sector_errors(case: Case) -> np.ndarray:
    """(laps, 3) app split minus true split."""
    xs = [case.truth.crossings(ln) for ln in case.sector_lines]
    out = []
    for i, k in case.match.items():
        lo, hi = case.tl[k], case.tl[k + 1]
        b = sorted(float(x[(x > lo) & (x < hi)][0]) for x in xs)
        out.append(np.array(case.s.lap_sector_splits(i)) - np.diff([lo, *b, hi]))
    return np.array(out)


def _ideal(case: Case) -> tuple[float, float]:
    """(app ideal − true ideal, app gap to ideal − true gap). The truth is the SAME composite on
    the true clock: each partition edge -> the true lap distance where the best lap passed it, every
    lap's true time between those distances, the minimum per segment over the same admitted and
    resolved cells (the review's moat3_verify mapping)."""
    s, t, L = case.s, case.truth, case.truth.circuit.length
    sb = s.ideal_segment_bests()
    best = s.best_lap_id()
    kb = case.match[best]
    times_b, _x, _y, _v, cum_b = s._lap_columns(best)
    total_ref = float(cum_b[-1])
    bounds = []
    for e in sb.s_edges:
        if e <= 0.0:
            bounds.append(case.tl[:-1])
        elif e >= 1.0:
            bounds.append(case.tl[1:])
        else:
            t_true = float(np.interp(e * total_ref, cum_b, times_b)) - case.offset
            s_lap = (t.s_start + float(np.interp(t_true, t.t_nodes, t.d_nodes))) % L
            bounds.append(np.array([_pass(case, k, s_lap) for k in range(len(case.tl) - 1)]))
    true_seg = np.diff(np.array(bounds).T, axis=1)
    mask = np.asarray(sb.admitted) & np.asarray(sb.resolved)
    cells = np.where(mask, true_seg[[case.match[i] for i in sb.lap_ids]], np.nan)
    ideal_true = float(np.nanmin(cells, axis=0).sum())
    gap_app = s.lap_time(best) - sb.total
    gap_true = (case.tl[kb + 1] - case.tl[kb]) - ideal_true
    return sb.total - ideal_true, gap_app - gap_true


def _corner_windows_true(case: Case):
    """Per detected corner: (enter, exit) true lap distances where the best lap's boundaries are,
    and p18's truth window — the model's own width centred on the TRUE corner's apex."""
    s, c = case.s, case.truth.circuit
    clist, _total = s.corners.basis()
    _t, bx, by, _v, bcum = s._lap_columns(s.best_lap_id())
    out = []
    for cn in clist:
        at = [cn.enter, cn.apex, cn.exit]
        se, sa, sx = _true_s_of(case, np.interp(at, bcum, bx), np.interp(at, bcum, by))
        apex = min((k.apex_s for k in c.corners),
                   key=lambda a, sa=sa: abs((sa - a + c.length / 2) % c.length - c.length / 2))
        width = float((sx - se) % c.length)
        out.append((cn, float(se), float(sx), apex - width / 2, apex + width / 2))
    return out


def _corner_errors(case: Case) -> tuple[np.ndarray, np.ndarray]:
    """(corner time errors s, minimum-speed errors km/h) over every (matched lap, corner)."""
    t = case.truth
    wins = _corner_windows_true(case)
    dt, dv = [], []
    for i, k in case.match.items():
        stats = case.s.corners.lap_corner_stats(i)
        assert len(stats) == len(wins), (case.seed, case.noise, i, len(stats), len(wins))
        for st, (_cn, _se, _sx, w0, w1) in zip(stats, wins, strict=True):
            ta, tb = _pass(case, k, w0 % t.circuit.length), _pass(case, k, w1 % t.circuit.length)
            inside = (t.t_nodes >= ta) & (t.t_nodes <= tb)
            vmin = min(float(t.v_nodes[inside].min()), *t.speed_at(np.array([ta, tb])))
            dt.append(st.time - (tb - ta))
            dv.append(st.apex_speed - 3.6 * vmin)
    return np.array(dt), np.array(dv)


def _delta_rise_errors(case: Case) -> np.ndarray:
    """(n, 3) over every non-best matched lap × corner: the rise of `Session.delta` across the
    corner window minus the true rise, the Corners table's Δ minus the true rise, and the trace
    minus the table. True Δ at a boundary: the lap's true time at the physical position the best
    lap had there, minus the best lap's, each from its own true start."""
    s = case.s
    best = s.best_lap_id()
    kb = case.match[best]
    ids = [i for i in case.match if i != best]
    _b, _spd, delta = s.delta(ids)
    table = {i: s.corners.lap_corner_stats(i) for i in ids}
    out = []
    for c, (cn, se, sx, _w0, _w1) in enumerate(_corner_windows_true(case)):
        for i in ids:
            k = case.match[i]
            x, dl = delta[i]
            trace = float(np.interp(cn.exit, x, dl) - np.interp(cn.enter, x, dl))
            d0, d1 = ((_pass(case, k, q) - case.tl[k]) - (_pass(case, kb, q) - case.tl[kb])
                      for q in (se, sx))
            out.append((trace - (d1 - d0), table[i][c].delta - (d1 - d0), trace - table[i][c].delta))
    return np.array(out)


def _brake_errors(case: Case) -> np.ndarray:
    """(laps, 2) per matched lap: the app's time on the brakes and its brake-event count, each
    minus the SAME pipeline's on the true speed."""
    s = case.s
    theta = s.driving.thresholds().theta_b
    rows = {r.idx: r for r in s.stats.lap_stats()}
    out = []
    for i in case.match:
        dists, _kmh, elapsed = s._lap_arrays(i)
        t_true = float(s._lap_columns(i)[0][0]) - case.offset + elapsed
        g = speed_long_g(3.6 * case.truth.speed_at(t_true), elapsed)
        events = driving.brake_events(dists, elapsed, g, theta,
                                      corner_windows=s.driving._corner_windows(i, float(dists[-1])))
        out.append((rows[i].brake_s - driving.brake_time(elapsed, g, theta, events),
                    rows[i].brake_n - len(events)))
    return np.array(out, float)


# ------------------------------------------------------------------------------ the Stats rows
GRID_S = 0.002                   # the truth's time step for time-weighted statistics


def _true_motion(case: Case, tau) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(speed m/s, lateral g + left, longitudinal g) at true times `tau`: v, v²κ and dv/dt, exact
    between the truth's nodes (the IMU the generator writes is this same motion)."""
    s_abs, v, acc = sg._kinematics(case.truth, tau)
    return v, v * v * case.truth.circuit.at(s_abs)[3] / sg.G, acc / sg.G


def _lap_grid(case: Case, k: int) -> tuple[np.ndarray, np.ndarray]:
    """True lap k cut into GRID_S steps: (midpoint times, durations) — the truth's own
    time-weighting, to set against the app's trapezoidal `sample_durations`."""
    a, b = case.tl[k], case.tl[k + 1]
    edges = np.linspace(a, b, int(np.ceil((b - a) / GRID_S)) + 1)
    return 0.5 * (edges[:-1] + edges[1:]), np.diff(edges)


def _lap_stat_errors(case: Case) -> dict:
    """Row 8, per matched lap: app minus truth for each per-lap Stats value (see ROWS)."""
    s, t = case.s, case.truth
    L = t.circuit.length
    rows = {r.idx: r for r in s.stats.lap_stats()}
    table = {r["idx"]: r for r in s.lap_rows()}
    out: dict = {k: [] for k in ("vmax", "vmin", "avg", "dist", "entry", "peak_lat_g",
                                 "peak_brake_g", "coast")}
    for i, k in case.match.items():
        a, b = case.tl[k], case.tl[k + 1]
        # The truth's nodes inside the lap plus its two ends: speed is linear in time and dv/dt
        # constant between nodes, so the extremes of both are among these instants (κ, smoothed
        # over SMOOTH_M on a 0.25 m grid, varies well inside a node's step).
        at = np.concatenate([t.t_nodes[(t.t_nodes > a) & (t.t_nodes < b)], [a, b]])
        v, lat, lon = _true_motion(case, at)
        r = rows[i]
        out["vmax"].append(r.vmax_kmh - 3.6 * v.max())
        out["vmin"].append(r.vmin_kmh - 3.6 * v.min())
        out["avg"].append(r.avg_kmh - 3.6 * L / (b - a))
        out["dist"].append(table[i]["dist"] - L)
        out["entry"].append(table[i]["entry"] - 3.6 * float(v[-2]))    # v at the start crossing
        out["peak_lat_g"].append(r.peak_lat_g - float(np.abs(lat).max()))
        out["peak_brake_g"].append(r.peak_brake_g - max(0.0, -float(lon.min())))
        out["coast"].append(r.coast_s)
    return {key: np.array(vals, float) for key, vals in out.items()}


def _true_bands(case: Case, report, values_of) -> np.ndarray:
    """The truth's mean seconds per lap in each of `report`'s bands, over the SAME laps, binned on
    the SAME edges by the app's own `band_seconds`: only the channel can differ, not the binning."""
    got = []
    for i in report.lap_ids:
        tau, w = _lap_grid(case, case.match[i])
        got.append(stats_service.band_seconds(values_of(tau), w, report.edges))
    return np.mean(got, axis=0)


def _session_errors(case: Case) -> dict:
    """Rows 9 and 10, one recording: app minus truth for each session-level Stats value."""
    s, t = case.s, case.truth
    st = s.stats
    out = {}
    tot = st.totals()
    out["distance"] = tot.distance_m - float(t.d_nodes[-1] - t.d_nodes[0])
    # moving time: speed is linear in time between nodes, so each interval's share at or above
    # the threshold is exact (0 before the kart moves and after it stops)
    v0, v1, dt = t.v_nodes[:-1], t.v_nodes[1:], np.diff(t.t_nodes)
    lo, hi, thr = np.minimum(v0, v1), np.maximum(v0, v1), stats_service.MOVING_MS
    share = np.where(hi > lo, np.clip((hi - thr) / np.maximum(hi - lo, 1e-12), 0.0, 1.0),
                     (lo >= thr).astype(float))
    out["moving"] = tot.moving_s - float(np.sum(share * dt))
    speed = st.speed_bands().all
    out["bands.speed"] = speed.seconds - _true_bands(
        case, speed, lambda tau: 3.6 * _true_motion(case, tau)[0])
    lat = st.lateral_g_bands().all
    out["bands.lat_g"] = lat.seconds - _true_bands(case, lat, lambda tau: _true_motion(case, tau)[1])
    cloud = []
    for i in s.valid_lap_ids():
        _v, la, lo_g = _true_motion(case, _lap_grid(case, case.match[i])[0])
        cloud.append(np.hypot(la, lo_g))
    out["envelope"] = st.gg_envelope() - float(np.percentile(np.concatenate(cloud),
                                                            stats_service.ENVELOPE_PCT))
    out["longest_coast"] = st.longest_coast_s()
    out["lat_gain"] = s.gmeter_cross().lat_gain - 1.0
    return out


def _line_change_errors(name: str) -> dict:
    """The planted line change: per corner, |trace rise − truth|, |table − truth|, |trace − table|."""
    s, laps = line_change_session(**LINE_CHANGES[name])
    clist, _total = s.corners.basis()
    _b, _spd, delta = s.delta([1])
    x, dl = delta[1]
    table = [st.delta for st in s.corners.lap_corner_stats(1)]
    trace, true = [], []
    for cn in clist:
        trace.append(float(np.interp(cn.exit, x, dl) - np.interp(cn.enter, x, dl)))
        true.append(float(line_change_delta(laps, 1, cn.exit) - line_change_delta(laps, 1, cn.enter)))
    trace, true, table = np.array(trace), np.array(true), np.array(table)
    return {"planted": LINE_CHANGES[name]["corner"], "truth": true, "trace": trace, "table": table,
            "line_change.trace": float(np.abs(trace - true).max()),
            "line_change.table": float(np.abs(table - true).max()),
            "line_change.trace_vs_table": float(np.abs(trace - table).max())}


def _line_change_grid(amps=LINE_CHANGE_GRID_AMPS) -> dict:
    """Row 6c: a line change of each amplitude in `amps` through each of the circuit's corners in
    turn (noise-free): the Corners table's worst |table − truth| over every detected corner, and
    the tilt the de-drift absorbs — |lap 1's applied shift|, since every other lap drives the
    reference line, so a rigid receiver shift here is zero."""
    table_err, tilt = 0.0, 0.0
    for corner in range(1, len(sg.build_circuit().corners) + 1):
        for amp in amps:
            s, laps = line_change_session(amp, corner, "circuit")
            table = np.array([st.delta for st in s.corners.lap_corner_stats(1)])
            true = np.array([float(line_change_delta(laps, 1, cn.exit)
                                   - line_change_delta(laps, 1, cn.enter))
                             for cn in s.corners.basis()[0]])
            table_err = max(table_err, float(np.abs(table - true).max()))
            tilt = max(tilt, float(np.hypot(*s.corners.lap_shift(1))))
    return {"line_change.grid_table": table_err, "line_change.grid_tilt": tilt}


def _loo_change(cm, lap_id: int) -> float:
    """max over the corner windows of ||T_-w − T||: lap `lap_id`'s shift relative to the reference
    lap (a fit of its offsets FROM that lap, so the consensus cancels), refitted with each
    `basis()` corner window's stations left out in turn — the test refusal §21's refit was built
    on. A pure function of the model's own geometry; nothing is patched."""
    geom = cm.geometry()
    _t, xs, ys, _v, cum = cm._lap_columns(lap_id)
    off = geom.offsets(xs, ys, cum)
    nx, ny = geom.frame[4], geom.frame[5]
    whole = corners._rigid_shift(off, nx, ny)[0]
    out = 0.0
    for cn in cm.basis()[0]:
        cut = (geom.stations >= cn.enter) & (geom.stations <= cn.exit)
        out = max(out, float(np.hypot(*(corners._rigid_shift(np.where(cut, np.nan, off), nx,
                                                              ny)[0] - whole))))
    return out


def _loo_floor(noise) -> float:
    """Row 6c: the largest leave-one-window-out change over the GoPro's clean non-reference laps,
    pooled over the seeds. The kart drives the centreline, so every metre of it is GPS noise (and,
    noise-free, the load-time boxcar blurring laps of different speed differently)."""
    out = 0.0
    for seed in SEEDS:
        cm = _case(seed, noise).s.corners
        best = cm._best_lap_id()
        out = max([out] + [_loo_change(cm, int(i)) for i in cm._clean_lap_ids() if i != best])
    return out


# ------------------------------------------------------------------------------------ statistics
_STATS: dict = {}


def _pool(fn, noise):
    return np.concatenate([np.ravel(fn(_case(seed, noise))) for seed in SEEDS])


def _stats_rows(noise) -> dict:
    """Rows 8-10 at one noise level (their reductions are in ROWS' comments)."""
    out = {}
    laps = [_lap_stat_errors(_case(seed, noise)) for seed in SEEDS]
    for key in ("vmax", "vmin", "avg", "dist", "entry", "peak_lat_g", "peak_brake_g"):
        out[f"lap.{key}", noise] = float(np.abs(np.concatenate([e[key] for e in laps])).max())
    out["coast.per_lap", noise] = float(np.concatenate([e["coast"] for e in laps]).mean())
    ses = [_session_errors(_case(seed, noise)) for seed in SEEDS]
    for key, name in (("distance", "session.distance"), ("moving", "session.moving"),
                      ("bands.speed", "bands.speed"), ("bands.lat_g", "bands.lat_g"),
                      ("envelope", "gg.envelope"), ("longest_coast", "coast.longest")):
        out[name, noise] = max(float(np.abs(e[key]).max()) for e in ses)
    out["gcheck.lat_gain", noise] = float(np.mean([e["lat_gain"] for e in ses]))
    out["_gain_by_seed", noise] = [round(1.0 + e["lat_gain"], 4) for e in ses]
    return out


def stats() -> dict:
    """{(stat, level): value} — every statistic the table rows, computed once per process."""
    if _STATS:
        return _STATS
    out = {}
    for noise in NOISES:
        lap = _pool(_lap_errors, noise)
        out["lap_time.max", noise] = float(np.abs(lap).max())
        out["lap_time.mean", noise] = abs(float(lap.mean()))
        sec = [_sector_errors(_case(seed, noise)) for seed in SEEDS]
        allsec = np.concatenate(sec)
        out["sector.col_mean", noise] = float(np.abs(allsec.mean(axis=0)).max())
        out["sector.interior_sd", noise] = max(float(e[:, 1].std()) for e in sec)
        out["sector.max", noise] = float(np.abs(allsec).max())
        ideal = np.array([_ideal(_case(seed, noise)) for seed in SEEDS])
        out["ideal.mean_bias", noise] = abs(float(ideal[:, 0].mean()))
        out["gap.max", noise] = float(np.abs(ideal[:, 1]).max())
        ct, cv = zip(*(_corner_errors(_case(seed, noise)) for seed in SEEDS), strict=True)
        ct, cv = np.concatenate(ct), np.concatenate(cv)
        out["corner.time_rms", noise] = float(np.sqrt(np.mean(ct ** 2)))
        out["corner.vmin_rms", noise] = float(np.sqrt(np.mean(cv ** 2)))
        rise = np.concatenate([_delta_rise_errors(_case(seed, noise)) for seed in SEEDS])
        for j, key in enumerate(("delta.trace", "delta.table", "delta.trace_vs_table")):
            out[key, noise] = float(np.abs(rise[:, j]).max())
        brake = np.concatenate([_brake_errors(_case(seed, noise)) for seed in SEEDS])
        out["brake.mean", noise] = abs(float(brake[:, 0].mean()))
        out["brake.count", noise] = abs(float(brake[:, 1].mean()))
        out.update(_stats_rows(noise))
        out["drift.loo_floor", noise] = _loo_floor(noise)
    for key, value in _line_change_grid().items():
        out[key, "circuit"] = value
    for name in LINE_CHANGES:
        got = _line_change_errors(name)
        for key in ("line_change.trace", "line_change.table", "line_change.trace_vs_table"):
            out[key, name] = got[key]
        out["_line_change", name] = got
    _STATS.update(out)
    return _STATS


# ------------------------------------------------------------------------------------ the tests
def check(row: Row, stat: float) -> str | None:
    """None when `stat` satisfies `row`, else why not (the row's semantics, module doc)."""
    where = f"{row.stat} @ {row.level}: {stat:.6g} (measured {row.measured:.6g} on {MEASURED_ON})"
    if row.status == G and not stat <= row.tol:
        return f"{where} is past its tolerance {row.tol:g} — the number moved away from truth"
    if row.status == R and not stat <= row.ceiling:
        return f"{where} is past its ceiling {row.ceiling:g} — a known error got worse"
    if row.status == R and not stat > row.tol:
        return (f"{where} is within {row.tol:g} now: {row.fixed_by or 'a fix'} turned it green — "
                f"flip its status to green and re-measure")
    if row.status == S and not stat <= row.ceiling:
        return f"{where} is past its ceiling {row.ceiling:g} — the stated effect grew"
    if row.status == S and row.tol is not None and not stat > row.tol:
        return (f"{where} is at or below its floor {row.tol:g} — the stated effect shrank: "
                f"re-measure it, and the words that state its size")
    return None


def _check_rows(prefix: str) -> None:
    st = stats()
    rows = [r for r in ROWS if r.stat.startswith(prefix)]
    assert rows, f"no row for {prefix}"
    for r in rows:
        print(f"  {r.stat:28s} {r.level!s:>8}  {st[r.stat, r.level]:10.6g}  {r.status:9s}"
              + (f"  tol {r.tol:g}" if r.tol is not None else "")
              + (f"  ceiling {r.ceiling:g}" if r.ceiling is not None else ""))
    failed = [msg for r in rows if (msg := check(r, st[r.stat, r.level]))]
    assert not failed, "\n".join(failed)


def test_the_table_keeps_its_own_rules():
    """Every statistic has exactly one row and every row a statistic; every bound is the measured
    value with at most 1.5× headroom (a green tol, a known-red or stated ceiling); a known-red
    row names its fix and its target lies below today's value, and so does a stated floor."""
    keys = [(r.stat, r.level) for r in ROWS]
    assert len(keys) == len(set(keys)), "a statistic has two rows"
    computed = {k for k in stats() if not k[0].startswith("_")}
    assert computed == set(keys), (f"no row: {sorted(computed - set(keys), key=str)}; "
                                   f"no statistic: {sorted(set(keys) - computed, key=str)}")
    for r in ROWS:
        assert r.status in (G, R, S), r
        if r.status == G:
            assert r.ceiling is None and r.measured <= r.tol <= 1.5 * r.measured, r
        else:
            assert r.measured <= r.ceiling <= 1.5 * r.measured, r
        if r.status == R:
            assert r.fixed_by and r.tol < r.measured, r
        if r.status == S and r.tol is not None:
            assert r.tol < r.measured, r


def _refused(n: int) -> str:
    """Section n of studio/docs/refused-2026-09.md, from its heading to the next section's."""
    with open(os.path.join(_REPO, "studio", "docs", "refused-2026-09.md"), encoding="utf-8") as f:
        return f.read().split(f"\n## {n}.", 1)[1].split("\n## ", 1)[0]


# Figures written in prose elsewhere, quoted from the rows: (where, the text it sits in, a pattern
# whose groups are the quoted figures, the rows they quote, the unit they are quoted in). Each
# figure must be its row's measured value rounded to the decimals it is quoted with, so a
# re-measure that moves a row must move its words with it; this is what makes it. Whitespace is
# collapsed before matching, so a pattern reads the sentence across its line breaks.
_UNITS = {"ms": 1000.0, "s": 1.0, "m": 1.0}
_TILT, _GRID = ("line_change.grid_tilt", "circuit"), ("line_change.grid_table", "circuit")
_LOO = {noise: ("drift.loo_floor", noise) for noise in NOISES}
_STADIUM = ("line_change.table", "stadium")
_PROSE_QUOTES = (
    # Row 3 · the ideal lap's bias.
    ("studio/docs/refused-2026-09.md §2", lambda: _refused(2),
     r"reads \+(\d+) ms at noise 0 but (\d+) ms and (\d+) ms fast",
     (("ideal.mean_bias", 0.0), ("ideal.mean_bias", 2.0), ("ideal.mean_bias", 4.5)), "ms"),
    ("studio/corner_model.py SegmentBests.total", lambda: SegmentBests.total.__doc__ or "",
     r"(\d+) ms fast at synthetic noise 2", (("ideal.mean_bias", 2.0),), "ms"),
    # Rows 6c and 6b · refusal §21's evidence and the docstring that points to it. Row 6c is the
    # worst over the grid's amplitudes, which is §21's 2 m column (the error grows with the
    # change); row 6b plants 1 m at the stadium's C1, and §21 says C2's is the same. §21's other
    # figures (the stadium's tilt, the 0.5 and 1 m columns, the medians, the noise-grid cells
    # and the footage) are its probes', not a row's.
    ("studio/docs/refused-2026-09.md §21 (tilt table)", lambda: _refused(21),
     r"\| tilt the de-drift absorbs, 0\.5 / 1 / 2 m change \|[^|]*\| "
     r"≤ [\d.]+ / [\d.]+ / (\d+\.\d+) m \|", (_TILT,), "m"),
    ("studio/docs/refused-2026-09.md §21 (Corners table)", lambda: _refused(21),
     r"\| Corners table error, noise-free, worst corner \| \d+ / (\d+) / \d+ ms \| "
     r"≤ [\d.]+ / [\d.]+ / (\d+\.\d+) ms \|", (_STADIUM, _GRID), "ms"),
    ("studio/docs/refused-2026-09.md §21 (floor table)", lambda: _refused(21),
     r"\| synthetic GoPro, noise 0 / 2 / 4\.5 \(\d+ laps each\) \|[^|]*\| "
     r"\*\*(\d+\.\d+) / (\d+\.\d+) / (\d+\.\d+) m\*\* \|", (_LOO[0.0], _LOO[2.0], _LOO[4.5]),
     "m"),
    ("studio/docs/refused-2026-09.md §21 (off the stadium)", lambda: _refused(21),
     r"A line change's tilt, ≤ (\d+\.\d+) m, is smaller than the change noise 2 alone makes, "
     r"(\d+\.\d+) m\. Even noise-free it is barely above the (\d+\.\d+) m",
     (_TILT, _LOO[2.0], _LOO[0.0]), "m"),
    ("studio/docs/refused-2026-09.md §21 (on the stadium)", lambda: _refused(21),
     r"with 1 m at C1 it goes (\d+\.\d+) →", (_STADIUM,), "s"),
    ("studio/corners.py _rigid_shift", lambda: corners._rigid_shift.__doc__ or "",
     r"a 2 m line change tilts T by at most (\d+\.\d+) m, while noise alone moves a "
     r"leave-one-out T by (\d+\.\d+) m at synthetic noise 2", (_TILT, _LOO[2.0]), "m"),
)


def _decimals(q: str) -> int:
    return len(q.partition(".")[2])


def test_the_prose_quotes_the_rows():
    """Every figure in `_PROSE_QUOTES` is its row's measured value at the precision it is quoted
    to: the ideal-lap bias in refusal §2 and `SegmentBests.total` (row 3), and the de-drift's
    tilt, the Corners-table error and the leave-one-window-out floors in refusal §21 and
    `corners._rigid_shift` (rows 6b and 6c). So a re-measure cannot leave the words behind. The
    plant: each figure in turn, moved one unit in its last digit inside its own sentence, fails
    the same check, naming that row and no other."""
    rows = {(r.stat, r.level): r for r in ROWS}

    def misquotes(where, text, pattern, keys, unit):
        m = re.search(pattern, text)
        assert m, f"{where}: the sentence quoting {keys} is gone: /{pattern}/"
        return m, [f"{k[0]} @ {k[1]}: quoted {q} {unit}, measured "
                   f"{_UNITS[unit] * rows[k].measured:.4g} {unit}"
                   for q, k in zip(m.groups(), keys, strict=True)
                   if q != f"{_UNITS[unit] * rows[k].measured:.{_decimals(q)}f}"]
    figures = 0
    for where, text, pattern, keys, unit in _PROSE_QUOTES:
        text = " ".join(text().split())
        m, bad = misquotes(where, text, pattern, keys, unit)
        assert not bad, f"{where} misquotes its rows:\n  " + "\n  ".join(bad)
        for i, k in enumerate(keys, start=1):
            q = m.group(i)
            off = f"{float(q) + 10.0 ** -_decimals(q):.{_decimals(q)}f}"
            planted = text[:m.start(i)] + off + text[m.end(i):]
            got = misquotes(where, planted, pattern, keys, unit)[1]
            assert len(got) == 1 and got[0].startswith(f"{k[0]} @ {k[1]}:"), \
                f"{where} passes {k} quoted {off} instead of {q}: {got}"
            figures += 1
    print(f"  {figures} figures in {len(_PROSE_QUOTES)} texts quote rows 3, 6b and 6c; "
          f"each fails one unit off")


def test_row1_lap_time():
    _check_rows("lap_time.")


def test_row2_sector_split():
    _check_rows("sector.")


def test_row3_ideal_lap():
    _check_rows("ideal.")


def test_row4_gap_to_ideal():
    _check_rows("gap.")


def test_row5_corner_time_and_minimum_speed():
    _check_rows("corner.")


def test_row6_delta_rise_through_each_corner():
    _check_rows("delta.")
    _check_rows("line_change.")
    _check_rows("drift.")
    # Refusal §21's argument, held: the tilt a 0.5-2 m line change off the stadium puts on the
    # de-drift's shift is smaller than the leave-one-window-out change noise 2 alone makes, so no
    # absolute threshold can see the one without acting on the other. If this fails, a detector
    # may now be possible: re-measure §21 before believing either row.
    st = stats()
    tilt, floor = st["line_change.grid_tilt", "circuit"], st["drift.loo_floor", 2.0]
    assert tilt < floor, (f"a line change's tilt {tilt:.3f} m now clears the noise-2 "
                          f"leave-one-out floor {floor:.3f} m: refusal §21's premise moved")


def test_row7_time_on_the_brakes():
    _check_rows("brake.")


def test_row8_stats_per_lap():
    _check_rows("lap.")


def test_row9_stats_per_session():
    for prefix in ("session.", "bands.", "gg.", "coast."):
        _check_rows(prefix)


def test_row10_g_cross_check_gain():
    _check_rows("gcheck.")


def test_every_row_has_teeth():
    """Each known-red row, and each stated row with a floor, fails if its status is flipped to
    green, and a planted defect turns a green row red: +20 ms on every lap time (row 1, noise 0),
    a +20 ms shift of the first sector boundary (row 2's column mean and worst split, noise 0),
    the boundaries snapped back to the nearest fix (row 2's interior spread and worst split),
    +3 % on every lap's Vmax (row 8, noise 0) and the Δ back on the equal-fraction pairing (row
    6's trace) — exercised through the same statistics."""
    st = stats()
    for r in ROWS:
        if r.status == R or (r.status == S and r.tol is not None):
            assert check(dataclasses.replace(r, status=G), st[r.stat, r.level]), r
    rows = {(r.stat, r.level): r for r in ROWS}
    lap_time, splits = Session.lap_time, Session.lap_sector_splits
    Session.lap_time = lambda self, i: lap_time(self, i) + 0.020
    try:
        lap = _pool(_lap_errors, 0.0)
    finally:
        Session.lap_time = lap_time
    assert check(rows["lap_time.max", 0.0], float(np.abs(lap).max()))
    assert check(rows["lap_time.mean", 0.0], abs(float(lap.mean())))
    Session.lap_sector_splits = lambda self, i: list(np.add(splits(self, i), (0.020, -0.020, 0.0)))
    try:
        sec = _pool(_sector_errors, 0.0).reshape(-1, 3)
    finally:
        Session.lap_sector_splits = splits
    assert check(rows["sector.col_mean", 0.0], float(np.abs(sec.mean(axis=0)).max()))
    assert check(rows["sector.max", 0.0], float(np.abs(sec).max()))
    # The defect row 2 was built for: each boundary snapped back to the fix nearest the line's
    # midpoint (the two helpers stood down so the projection keeps only that vertex).
    cross, near = session_mod.polyline_line_crossing, session_mod.nearest_on_polyline
    session_mod.polyline_line_crossing = lambda *_: None
    session_mod.nearest_on_polyline = lambda xs, ys, p: (
        int(np.argmin((np.asarray(xs) - p[0]) ** 2 + (np.asarray(ys) - p[1]) ** 2)), 0.0)
    try:
        snap = [_sector_errors(_case(seed, 0.0)) for seed in SEEDS]
    finally:
        session_mod.polyline_line_crossing, session_mod.nearest_on_polyline = cross, near
    assert check(rows["sector.interior_sd", 0.0], max(float(e[:, 1].std()) for e in snap))
    assert check(rows["sector.max", 0.0], float(np.abs(np.concatenate(snap)).max()))
    lap_stats = stats_service.SessionStats.lap_stats
    stats_service.SessionStats.lap_stats = lambda self: [
        dataclasses.replace(r, vmax_kmh=1.03 * r.vmax_kmh) for r in lap_stats(self)]
    try:
        vmax = np.concatenate([_lap_stat_errors(_case(seed, 0.0))["vmax"] for seed in SEEDS])
    finally:
        stats_service.SessionStats.lap_stats = lap_stats
    assert check(rows["lap.vmax", 0.0], float(np.abs(vmax).max()))
    # Row 6: the Δ family put back on the equal-fraction pairing (no lap has a warp — the frame
    # before TRUTH-10) turns the GoPro's trace-vs-table and the circuit line change's trace red.
    warp = Session._baseline_warp
    Session._baseline_warp = lambda self, lap_id: None
    try:
        rise = np.concatenate([_delta_rise_errors(_case(seed, 0.0)) for seed in SEEDS])
        changed = _line_change_errors("circuit")
    finally:
        Session._baseline_warp = warp
    assert check(rows["delta.trace_vs_table", 0.0], float(np.abs(rise[:, 2]).max()))
    assert check(rows["line_change.trace", "circuit"], changed["line_change.trace"])
    # Row 6c: a de-drift that absorbs three times the tilt it does (every applied shift × 3)
    # turns the circuit grid's table red, and its tilt clears the noise-2 floor §21 rests on
    # (the 2 m changes are the grid's worst, so they are enough to show it).
    relative = corners.SessionGeometry.relative_shift
    corners.SessionGeometry.relative_shift = lambda self, t, ref: tuple(
        3.0 * v for v in relative(self, t, ref))
    try:
        grid = _line_change_grid(amps=(2.0,))
    finally:
        corners.SessionGeometry.relative_shift = relative
    assert check(rows["line_change.grid_table", "circuit"], grid["line_change.grid_table"])
    assert grid["line_change.grid_tilt"] > st["drift.loo_floor", 2.0], grid


def _run_all():
    for fn in (test_the_table_keeps_its_own_rules, test_the_prose_quotes_the_rows,
               test_row1_lap_time, test_row2_sector_split, test_row3_ideal_lap,
               test_row4_gap_to_ideal, test_row5_corner_time_and_minimum_speed,
               test_row6_delta_rise_through_each_corner, test_row7_time_on_the_brakes,
               test_row8_stats_per_lap, test_row9_stats_per_session,
               test_row10_g_cross_check_gain, test_every_row_has_teeth):
        t0 = time.time()
        fn()
        print(f"ok {fn.__name__} ({time.time() - t0:.1f} s)")


def measure() -> None:
    t0 = time.time()
    st = stats()
    for (stat, level), v in sorted(st.items(), key=lambda kv: (kv[0][0], str(kv[0][1]))):
        if stat == "_line_change":
            print(f"  {stat} {level}: planted C{v['planted']}; truth {np.round(v['truth'], 3)}; "
                  f"trace {np.round(v['trace'], 3)}; table {np.round(v['table'], 3)}")
        elif stat.startswith("_"):
            print(f"  {stat} {level}: {v}")
        else:
            print(f"  {stat:28s} {level!s:>8}: {v:.6g}")
    print(f"({time.time() - t0:.1f} s)")


if __name__ == "__main__":
    if "--measure" in sys.argv:
        measure()
    else:
        _run_all()
