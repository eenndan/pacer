"""The burned-in overlay's PILL BUDGET, and the clip's promised LENGTH — SW-EXPORT F2/F3/F4.

#202/#203 fitted both HUD pills to their own ink, and the regression sweep measured the fit as
EXACT: worst `need - pill` = +0.00 px across every frame of all 21 valid D24 laps x 3 heights x
2 units x 0/5/10 s of padding. Zero slack is the intended design — the pills were 35-46 % full
before — but it makes the WIDTH BUDGET load-bearing, and the budget was an estimate re-derived
from the same series the painter reads, under different conventions:

  * F4, `_speed_text_candidates` — masked `tt < spec.t1` while the per-frame lookup was
    `Session.index_at_time`, then `np.searchsorted`, a CEILING. Every frame past the last
    in-window sample read the first sample AT OR AFTER `t1`, which the mask excluded. At 10 Hz
    GPS / 30 fps that was the last 2-3 frames of every clip (the nearest-sample lookup that
    replaced the ceiling leaves the frames within half a GPS period of `t1`: still missed).
  * F3, `_peak_abs_delta` — sampled `np.linspace(lap_t0, lap_t1, 128, endpoint=False)`, so it
    never asked about `lap_t1 - _LAP_CLOCK_EPS`: the exact instant a lead-out FREEZES the clock
    and the Δ on, and holds for the whole run-off.

Both are now gone: `_burned_runs` walks the render's OWN frame times through the render's OWN
per-frame lookup and the painters' OWN run builders (`_readout_runs` / `_strip_runs`), so the set
of strings the pill is measured against IS the set the compositor draws. These tests pin that
end-to-end, on COMPOSITED pixels — a width computed from the same helper the fix uses would agree
with itself no matter what.

And F2, `build_encode_cmd` — a run-off clamped to the end of the footage delivered a clip ONE
FRAME short while every indicator said otherwise. Not the decoder: measured on real D24, the loop
requested 480 frames, WROTE 480, and the file held 479. `-shortest` ended the clip with the
shortest stream, and a GoPro chapter's audio can be shorter than its video (D24 chapter 3: video
1590.005083 s vs audio 1589.994667 s), so the muxer dropped the last video frame. Since E4 the mux
has no `-shortest` at all (it overflowed an ffmpeg queue), and the audio is padded to the clip.

Run: QT_QPA_PLATFORM=offscreen python tests/test_export_pill_budget.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()   # module scope, before any painting: the SHIPPED face

import numpy as np  # noqa: E402
from PySide6.QtGui import QImage  # noqa: E402

from studio import export_video as ev  # noqa: E402
from studio import theme  # noqa: E402
from studio.timeline import nearest_sample  # noqa: E402

FPS = 30.0
# A flat frame colour nothing in the overlay uses, so "differs from the background" == "ink".
BG = (17, 34, 51)
EDGES = ("left", "right", "top", "bottom")


class Stub:
    """A session built to order: a per-sample (tt, tv) km/h track, one lap window, a Δ curve.

    Exactly the accessors `overlay_values_at` / `_paint_strip` / `_MapInset` reach for — the same
    shape as tests/test_export_video.py's StubSession, with the trace and the Δ curve injectable
    so a worst case can be CONSTRUCTED (neither F3 nor F4 fires on the D24 fixture)."""

    def __init__(self, tt, tv, lap_t0, lap_t1, delta_fn, lap_id=7, has_g=False):
        self.tt = np.asarray(tt, dtype=float)
        self.tv = np.asarray(tv, dtype=float)
        self.tx = np.linspace(0.0, 100.0, len(self.tt))
        self.ty = np.zeros(len(self.tt))
        self._lap = lap_id
        self._w = (float(lap_t0), float(lap_t1))
        self._delta = delta_fn
        self.has_gmeter = has_g

    def lap_window(self, lap_id):
        return self._w if lap_id == self._lap else None

    def lap_at_time(self, t):
        return self._lap if self._w[0] <= t < self._w[1] else None

    def index_at_time(self, t):
        return nearest_sample(self.tt, t)   # the real Session's rule, not a copy of it

    def delta_at_lap(self, lap_id, t):
        return self._delta(float(t)) if lap_id == self._lap else None

    def g_at_time(self, t):
        """A g that MOVES with t. It used to be a constant, which composited a dial whose 240 hull
        points collapsed to one distinct value (envelope never painted) and whose 30 trail vertices
        were identical (29 zero-length segments) — two of the dial's four elements exercised. The
        sweep below is the only place the redesigned face meets the pills, so it should meet the
        whole face."""
        if not self.has_gmeter:
            return None
        lat = 0.85 * np.sin(0.7 * float(t))
        lon = 0.55 * np.cos(0.41 * float(t) + 0.6)
        return (float(lat), float(lon), float(np.hypot(lat, lon)))

    def gmeter_source(self):
        return "accl"

    def lap_trace_xy(self, lap_id):
        return (self.tx, self.ty) if lap_id == self._lap else None


def _spec(session, out_h, *, lead_in=0.0, lead_out=0.0, is_best=False,
          unit="kmh", palette=None):
    t0, t1 = ev.lap_window_for_export(session, session._lap, lead_in, lead_out)
    lap_t0, lap_t1 = session.lap_window(session._lap)
    return ev.ExportSpec(
        src_path="/x.MP4", out_path="/o.MP4", lap_id=session._lap, t0=t0, t1=t1,
        config=ev.OverlayConfig(out_height=out_h, speed_unit=unit, palette=palette),
        is_best=is_best, lead_in=lap_t0 - t0, lead_out=t1 - lap_t1)


def _composite(painter, out_w, out_h, vals):
    """One frame, painted onto a flat background exactly as `_paint_packed_frame` paints it.

    Read from the COMPOSITE, never from a per-element grab: the pill, the halo, the drop shadow
    and the glyph fill are four separate passes and only the composite knows where the ink ended
    up.

    The `.copy()` is load-bearing: `np.frombuffer(img.constBits())` is a VIEW into the QImage's
    buffer, and `img` dies with this frame. Returned uncopied, the array aliases freed memory —
    which at 480p..1080p still read back the right pixels and at 2160p came back as near-black,
    i.e. a harness bug that reports a 47.52 px overflow that is not there."""
    img = QImage(out_w, out_h, QImage.Format_RGB888)
    img.fill(BG[0] << 16 | BG[1] << 8 | BG[2])
    painter.paint_frame_with_state(img, vals, painter.advance_and_snapshot(vals))
    bpl = img.bytesPerLine()
    arr = np.frombuffer(img.constBits(), dtype=np.uint8, count=bpl * out_h).reshape(out_h, bpl)
    return arr[:, : 3 * out_w].reshape(out_h, out_w, 3).copy()


def _chrome_only(painter, out_w, out_h, vals):
    """The same frame with the two painters' RUNS emptied — the pill, its stroke and its progress
    fill, and nothing else.

    THIS IS THE CONTROL, and it is what makes the sweep below need no fudge factor. A pill draws a
    `1.0 * k` px rounded-rect stroke that Qt centres on the rect and antialiases, so some of the
    pill's OWN chrome always lands outside its rect — 1.37 px at a 22 px pill, 1.52 px at the
    86.4 px one 2160p asks for. Subtracting a measured control states the real question ("does the
    TEXT reach outside the pill?") instead of guessing a tolerance that is wrong at one end of the
    resolution range or the other.

    `_paint_readout` / `_paint_strip` look their runs up by module name, so swapping them here is
    the same call the painters make. `_strip_runs` keeps its progress FRACTION, so the amber fill
    still paints (it is clipped to the pill, so it cannot add ink outside either way)."""
    real_r, real_s = ev._readout_runs, ev._strip_runs

    def blank_strip(*a):
        runs = real_s(*a)
        return None if runs is None else ("", "", runs[2], runs[3])

    ev._readout_runs = lambda _v, _u: ("", "")
    ev._strip_runs = blank_strip
    try:
        return _composite(painter, out_w, out_h, vals)
    finally:
        ev._readout_runs, ev._strip_runs = real_r, real_s


def _outside(arr, rect):
    """Ink outside `rect` on each of the FOUR edges, in px (positive == outside), measured in a
    band around the pill so the dial / map inset / the other pill cannot be mistaken for it."""
    x0, y0, x1, y1 = rect.x(), rect.y(), rect.right(), rect.bottom()
    pad = 240
    ys0, xs0 = max(0, int(y0) - pad), max(0, int(x0) - pad)
    # crop BEFORE the comparison: a 2160p frame is 24 MB and this runs four times per frame
    crop = arr[ys0:int(y1) + pad, xs0:int(x1) + pad]
    # Per channel, then only the ink's extent: the same pixels and the same min/max as a full
    # (h, w, 3) comparison and `np.nonzero`, at a third of the cost (it was a fifth of the sweep).
    band = ((crop[..., 0] != BG[0]) | (crop[..., 1] != BG[1]) | (crop[..., 2] != BG[2]))
    cols, rows = band.any(axis=0), band.any(axis=1)
    if not cols.any():
        return {"left": 0.0, "right": 0.0, "top": 0.0, "bottom": 0.0}
    x_min, x_max = xs0 + int(cols.argmax()), xs0 + len(cols) - 1 - int(cols[::-1].argmax())
    y_min, y_max = ys0 + int(rows.argmax()), ys0 + len(rows) - 1 - int(rows[::-1].argmax())
    return {"left": float(x0 - x_min), "right": float(x_max + 1 - x1),
            "top": float(y0 - y_min), "bottom": float(y_max + 1 - y1)}


def _frames(session, spec):
    """(first, a mid-lap frame, the last frame) — the last one is the frozen run-off when the
    export carries a lead-out, which is the frame F3 is about."""
    times = ev.frame_times(spec.t0, spec.t1, FPS)
    picks = (times[0], times[len(times) // 2], times[-1])
    return [ev.overlay_values_at(session, float(t), spec) for t in picks]


def _frame_pair(painter, out_w, out_h, vals):
    """(real composite, chrome-only composite) for one frame — the two renders every measurement
    below is a difference of. Taken as a PAIR so a 2160p frame is composited twice, not eight
    times: both pills are read out of the same image."""
    return (_composite(painter, out_w, out_h, vals),
            _chrome_only(painter, out_w, out_h, vals))


def _text_beyond_chrome(pair, rect):
    """How much further outside `rect` the TEXT reaches than the pill's own chrome does, on each
    of the four edges. <= 0 everywhere == every run is inside the dark backing that the pill is."""
    real, chrome = _outside(pair[0], rect), _outside(pair[1], rect)
    return {e: real[e] - chrome[e] for e in EDGES}


def _worst_over(session, spec, out_w, out_h, painter):
    """The worst text-past-chrome overflow of EITHER pill over the sampled frames of this export."""
    worst = dict.fromkeys(EDGES, -1e9)
    where = {}
    for vals in _frames(session, spec):
        pair = _frame_pair(painter, out_w, out_h, vals)
        for name, rect in (("readout", painter._readout_rect), ("strip", painter._strip_rect)):
            for edge, v in _text_beyond_chrome(pair, rect).items():
                if v > worst[edge]:
                    worst[edge] = v
                    where[edge] = (name, round(float(vals.t), 4))
    return worst, where


# ------------------------------------------------------------------- F4: the readout's speed set
def _f4_session():
    """99.4 km/h ("99") everywhere inside [0, 10), 142 km/h ("142") from the sample AT t = 10.0 —
    the sample the lookup hands the closing frame(s) and the `tt < t1` mask dropped. (Under the
    old CEILING lookup that was the last two frames; the nearest-sample rule leaves the last one,
    t = 9.967, which is nearer 10.0 than 9.9. Either way the mask missed it.)"""
    tt = np.round(np.arange(0.0, 20.001, 0.1), 6)
    tv = np.where(tt < 10.0 - 1e-9, 99.4, 142.0)
    return Stub(tt, tv, 0.0, 10.0, lambda t: 0.0)


def test_the_readout_budget_reads_the_sample_the_render_reads():
    """`_burned_runs` (and so `readout_pill_width`) must budget for the sample the CLOSING FRAMES
    resolve to, not for the last sample strictly inside the window.

    The old `_speed_text_candidates` masked `tt >= t0 & tt < t1`; `Session.index_at_time` was then
    `np.searchsorted`, a ceiling. Constructed above, at 1080p/30 fps: the mask said `('99',)`,
    2 frames burned `142`, and the composite carried +9.57 px of ink right of the readout pill's
    right edge — one full digit cell at a 44 px pill (measured +21.34 px of ADVANCE in the sweep's
    own construction). The lookup is the NEAREST sample now (`timeline.nearest_sample`), so one
    frame burns `142`; a mask on `t < t1` would still miss it, which is why the budget asks the
    render's own lookup instead of re-deriving one."""
    s = _f4_session()
    out_h, out_w = 1080, 1920
    spec = _spec(s, out_h)
    speeds, _labels, _tails = ev._burned_runs(s, spec, FPS)
    burned = sorted(set(speeds))
    assert burned == ["142", "99"], burned
    n142 = speeds.count("142")
    assert n142 == 1, n142                       # the clip's last frame, nearest the sample at t1
    painter = ev.OverlayPainter(s, spec, out_w, out_h, FPS)
    times = ev.frame_times(spec.t0, spec.t1, FPS)
    worst_t = max(times, key=lambda t: ev.overlay_values_at(s, float(t), spec).speed_kmh or 0.0)
    vals = ev.overlay_values_at(s, float(worst_t), spec)
    assert theme.speed_number(vals.speed_kmh, vals.lap_id, None) == "142"
    over = _text_beyond_chrome(_frame_pair(painter, out_w, out_h, vals),
                               painter._readout_rect)
    assert over["right"] <= 0.0, over
    print(f"test_the_readout_budget_reads_the_sample_the_render_reads OK "
          f"(pill {painter._readout_rect.width():.2f} px holds {burned}; "
          f"{n142} frames burn '142'; text reaches {over['right']:+.2f} px past the pill's "
          f"own chrome, was +9.57)")


# ---------------------------------------------------------- F3: the Δ the lead-out freezes on
def _f3_session():
    """A Δ curve reaching 9.9995 s exactly at the flag. `linspace(..., 128, endpoint=False)`'s
    last sample lands at 9.92138 -> `Δ +9.92`; the frozen run burns `Δ +10.00`, one digit wider."""
    tt = np.round(np.arange(0.0, 80.001, 0.1), 6)
    tv = np.full(len(tt), 88.0)
    return Stub(tt, tv, 0.0, 60.0, lambda t: 9.9995 * (max(0.0, min(t, 60.0)) / 60.0))


def test_the_strip_budget_asks_about_the_instant_the_lead_out_freezes_on():
    """`_burned_runs` (and so `strip_pill_width`) must budget for the Δ the RUN-OFF holds.

    `overlay_values_at` clamps the lap clock to `lap_t1 - _LAP_CLOCK_EPS` for every frame past the
    flag, and the old `_peak_abs_delta` sampled `[lap_t0, lap_t1)` with `endpoint=False`, so that
    instant was provably never asked about. Constructed above, 1080p/30 fps with a 10 s run-off:
    the budget fitted `Δ ±9.92`, the clip burned `Δ +10.00` for 300 frames, and the composite
    carried +6.59 px of the final `0` outside the strip pill's dark backing — held there for the
    full 10.00 s, because `_text_at`/`_draw_text` draw an UNCLIPPED QPainterPath.

    The padding is what makes it ten seconds long, not one frame: at `lead_out=0` the same lap
    misses the boundary by a hair."""
    s = _f3_session()
    out_h, out_w = 1080, 1920
    spec = _spec(s, out_h, lead_out=10.0)
    assert spec.lead_out == 10.0, spec.lead_out
    _speeds, _labels, tails = ev._burned_runs(s, spec, FPS)
    # The strip names its baseline (wave 46): the run burned is "Δbest +10.00".
    frozen = ev.strip_tail(s.delta_at_lap(s._lap, spec.lap_t1 - ev._LAP_CLOCK_EPS), False, None,
                           ev.delta_name(s))[0]
    assert frozen == "Δbest +10.00", frozen
    assert frozen in tails, sorted(set(tails))[-4:]
    held = tails.count(frozen)
    assert held == 300, held                      # 10.00 s of run-off at 30 fps
    painter = ev.OverlayPainter(s, spec, out_w, out_h, FPS)
    times = ev.frame_times(spec.t0, spec.t1, FPS)
    vals = ev.overlay_values_at(s, float(times[-1]), spec)
    assert vals.lap_finished
    over = _text_beyond_chrome(_frame_pair(painter, out_w, out_h, vals),
                               painter._strip_rect)
    assert over["right"] <= 0.0, over
    print(f"test_the_strip_budget_asks_about_the_instant_the_lead_out_freezes_on OK "
          f"(pill {painter._strip_rect.width():.2f} px holds {frozen!r} for {held / FPS:.2f} s; "
          f"text reaches {over['right']:+.2f} px past the pill's own chrome, was +6.59)")


# ------------------------------------------------------- the sweep: nothing paints outside a pill
def _cases():
    """The content the sweep's own no-overflow check ran, rebuilt as constructible sessions.

    Each is a (name, session, spec kwargs) the two pills have to hold: a 3-digit speed, a
    double-digit Δ in both signs, the `★ BEST` mark, the all-ones values (`1` is the narrow digit,
    so a 1-heavy string is the widest departure a proportional face would make), a small negative
    Δ, and a 10-minute lap whose clock gains a digit.

    THE LAST CASE IS ABOUT THE OTHER OVERLAY. Every case here had `has_gmeter` false, so the sweep
    had never once composited a frame with a g-dial actually drawn on it — a gap that predates the
    §6.5 dial redesign and that the redesign makes conspicuous, because the dial now paints
    NOTHING at all without a g signal (a clip off a recording with no accelerometer gets no dial).
    Without a live case this sweep would have gone from measuring an idle dial to measuring no dial
    and still reported 720 green samples. `dial_g` turns the signal on so the redesigned face — its
    rings, trail, dot and readout — is in the composite the pill margins are measured against."""
    tt = np.round(np.arange(0.0, 200.001, 0.1), 6)
    n = len(tt)
    return [
        ("speed_3_digit", Stub(tt, np.full(n, 199.4), 0.0, 64.238, lambda t: 0.0), {}),
        ("delta_double", Stub(tt, np.full(n, 88.0), 0.0, 64.238, lambda t: -12.34),
         {"lead_in": 5.0, "lead_out": 10.0}),
        ("best_mark", Stub(tt, np.full(n, 88.0), 0.0, 64.238, lambda t: 0.0),
         {"is_best": True, "lead_out": 10.0}),
        ("all_ones", Stub(tt, np.full(n, 111.4), 0.0, 71.111, lambda t: 1.11), {}),
        ("delta_small_neg", Stub(tt, np.full(n, 88.0), 0.0, 64.238, lambda t: -0.31), {}),
        ("ten_minute_lap", Stub(tt, np.full(n, 88.0), 0.0, 190.0, lambda t: 0.0),
         {"lead_out": 5.0}),
        ("dial_g", Stub(tt, np.full(n, 88.0), 0.0, 64.238, lambda t: 0.0, has_g=True),
         {"lead_in": 5.0, "lead_out": 5.0}),
    ]


class _burned_runs_once_per_height:
    """`ev._burned_runs` computed once per (session, spec, fps) for the five output heights of the
    sweep below, rather than once per painter.

    It walks every frame of the export (`overlay_values_at` + the run builders) and its strings do
    not depend on the output size — `out_height` is read only by `frame_geometry`, and the painter
    is handed its size — so the sweep's 140 painters re-derived 28 answers five times each: 10.4 s
    of its 22 s under cProfile (2026-12-13). The real function still computes every answer, once;
    every painter still fits its own pills to them in its own face at its own size, and is
    composited and measured as before. The key is the spec BY VALUE with the height zeroed, so any
    other field that differs (unit, palette, padding, best) is its own entry."""

    def __enter__(self):
        import dataclasses
        self._real = real = ev._burned_runs
        memo = {}

        def burned_runs(session, spec, fps):
            key = (id(session), float(fps), repr(dataclasses.replace(
                spec, config=dataclasses.replace(spec.config, out_height=0))))
            if key not in memo:
                memo[key] = (session, real(session, spec, fps))   # the session kept: its id stays
            return memo[key][1]
        ev._burned_runs = burned_runs

    def __exit__(self, *_a):
        ev._burned_runs = self._real


# The sweep's per-PR cut: the smallest, the commonest and the largest height (the pills' sizes are
# fractions of the height, so 720 and 1440 sit between points already measured) and each unit and
# each palette once, paired (a unit changes the speed's digits, a palette only the ink's colours);
# every content case at each. The whole 5 x 2 x 2 sweep is `…_over_the_whole_sweep`, a slow
# registration (tests/_slow.py).
SWEEP_PR = [(h, unit, pal) for h in (480, 1080, 2160)
            for unit, pal in (("kmh", theme.PALETTE_STANDARD), ("mph", theme.PALETTE_COLORBLIND))]
SWEEP = [(h, unit, pal) for h in (480, 720, 1080, 1440, 2160) for unit in ("kmh", "mph")
         for pal in (theme.PALETTE_STANDARD, theme.PALETTE_COLORBLIND)]


def test_no_run_paints_outside_its_pill():
    """The sweep's assertion on SWEEP_PR, each content case at each point: `_no_run_outside`."""
    _no_run_outside(SWEEP_PR)


def test_no_run_paints_outside_its_pill_over_the_whole_sweep():
    """The same on every point of SWEEP, 5 heights x 2 units x 2 palettes (~7.5 s alone,
    2026-12-13): one assertion swept over the matrix, so a slow registration (tests/_slow.py)."""
    _no_run_outside(SWEEP)


def _no_run_outside(points):
    """The sweep's own assertion, re-run against the new budget: nothing either painter draws may
    land outside the pill it was fitted to, on ANY of the four edges.

    On the whole SWEEP, 840 composited samples — 5 output heights x 2 units x 2 palettes x 7
    content cases x 3 frames x 2 pills. The VERTICAL axis is in here because nothing in the export wave had ever measured
    it: the pills are fitted horizontally, and their height comes from a frame fraction, so a
    descender or a halo escaping the box is a separate failure mode from the one F3/F4 describe.

    Every sample is measured against a CHROME-ONLY control render of the same frame
    (`_chrome_only`), so the pill's own antialiased stroke — which legitimately lands 1.37-1.52 px
    outside its rect, depending on size — is subtracted rather than guessed at. The margins
    printed are px of TEXT past the furthest the pill's own chrome reaches."""
    total, worst = 0, dict.fromkeys(EDGES, -1e9)
    where = {}
    cases = _cases()        # stateless stubs: the dial's filter is each painter's own
    with _burned_runs_once_per_height():
        for out_h, unit, palette in points:
            out_w = int(out_h * 16 / 9)
            for name, s, kw in cases:
                spec = _spec(s, out_h, unit=unit, palette=palette, **kw)
                painter = ev.OverlayPainter(s, spec, out_w, out_h, FPS)
                w, wh = _worst_over(s, spec, out_w, out_h, painter)
                total += 3 * 2
                for edge, v in w.items():
                    if v > worst[edge]:
                        worst[edge] = v
                        where[edge] = (out_h, unit, palette, name, *wh[edge])
    for edge, v in worst.items():
        assert v <= 0.0, f"{edge}: {v:+.2f} px of text past the pill's own chrome at {where[edge]}"
    print(f"test_no_run_paints_outside_its_pill OK ({total} composited samples; worst margins "
          + ", ".join(f"{e} {v:+.2f}" for e, v in sorted(worst.items())) + " px)")


# ---------------------------------------------------------------- F2: the clip's promised length
def test_the_mux_never_lets_the_audio_decide_the_clip_length():
    """`build_encode_cmd` must never let the AUDIO end the clip, and never feed ffmpeg an endless
    stream to do it.

    F2 (#205): `-shortest` ended the output with whichever input ran out first, and at the end of a
    recording that is the audio (D24 chapter 3: video 1590.005083 s, audio 1589.994667 s), so the
    file held 479 of 480 composited frames while the bar said 100 %. `-af apad` fixed that by
    padding the audio WITHOUT END under `-shortest`.

    E4: that pair overflowed ffmpeg's sync queue behind a slow VideoToolbox start, "No space left
    on device" with the disk nearly empty (`build_encode_cmd`). So now there is no `-shortest` at
    all — nothing can cut the video — and the pad is BOUNDED at the plan's own `clip_seconds`, so
    the audio reaches the last frame and stops there. Both are OUTPUT options, after the last
    `-i`, on BOTH encoder paths (the audio filter is independent of -c:v). The end-to-end halves
    are in test_export_video: the recording's last frame and the audio both reach the file, and a
    slow VideoToolbox start keeps its hardware encode."""
    for t1 in (26.0, 26.0 + 0.45 / 30.0):     # a whole-frame window and a fractional one
        spec = ev.ExportSpec(src_path="/in.MP4", out_path="/out.mp4", lap_id=1, t0=10.0, t1=t1)
        clip = ev.clip_seconds(spec.t0, spec.t1, 30.0)
        for enc in (ev.SW_H264, ev.VT_H264):
            cmd = ev.build_encode_cmd(spec, 854, 480, 30.0, enc)
            assert "-shortest" not in cmd and not any("shortest" in a for a in cmd), (
                f"{enc}: `-shortest` is back in the mux — it lets the audio end the clip and it "
                f"is the queue a slow VideoToolbox start overflows: {cmd}")
            assert "-af" in cmd and cmd[cmd.index("-af") + 1] == f"apad=whole_dur={clip:.6f}", (
                f"{enc}: the audio pad must stop at the plan's {clip:.6f} s: {cmd}")
            last_i = max(i for i, a in enumerate(cmd) if a == "-i")
            assert last_i < cmd.index("-af") < len(cmd) - 1, cmd
            assert cmd[-1] == spec.out_path
    print("test_the_mux_never_lets_the_audio_decide_the_clip_length OK "
          "(no -shortest, apad bounded at the clip, both encoders)")


# ------------------------------------------------- the honesty stamp: the one run with no pill
def _ink_in(arr, rect):
    """How many pixels inside `rect` differ from the flat background — "is there ink here"."""
    x0, y0 = max(0, int(rect.x())), max(0, int(rect.y()))
    crop = arr[y0:int(rect.bottom()) + 1, x0:int(rect.right()) + 1]
    if not crop.size:
        return 0
    return int(np.count_nonzero(np.any(crop != np.array(BG, dtype=np.uint8), axis=2)))


def _stamped(out_h, *, provisional=True, media=False, low_gps=False, aspect=None):
    """(session, spec, painter, out_w) for a session carrying the given timing conditions."""
    from studio import data_quality as dq
    tt = np.round(np.arange(0.0, 200.001, 0.1), 6)
    s = Stub(tt, np.full(len(tt), 88.0), 0.0, 64.238, lambda t: -0.31, has_g=True)
    s.track_name = None
    s.timing_verified = not provisional
    s.timing_quality = dq.TimingQuality(
        clock=dq.MEDIA_CLOCK_FALLBACK if media else dq.GPS9_TRUECLOCK,
        dropped_fraction=0.12 if low_gps else 0.0)
    out_w = int(out_h * 16 / 9) if aspect is None else int(out_h * aspect)
    cfg = ev.OverlayConfig(out_height=out_h, palette=theme.PALETTE_STANDARD)
    t0, t1 = ev.lap_window_for_export(s, s._lap, 0.0, 0.0)
    spec = ev.ExportSpec(src_path="/x.MP4", out_path="/o.MP4", lap_id=s._lap, t0=t0, t1=t1,
                         config=cfg)
    return s, spec, ev.OverlayPainter(s, spec, out_w, out_h, FPS), out_w


def test_a_clean_recording_burns_no_stamp_at_all():
    """The clean case must be byte-identical to every export before this — no empty pill, no
    "verified" badge, no reserved space. Same rule the exports' quality key follows: a legend on a
    file that carries no codes teaches the reader that the marks are decoration."""
    for out_h in (480, 1080):
        out_w = int(out_h * 16 / 9)
        tt = np.round(np.arange(0.0, 200.001, 0.1), 6)
        s = Stub(tt, np.full(len(tt), 88.0), 0.0, 64.238, lambda t: 0.0)
        spec = _spec(s, out_h)
        painter = ev.OverlayPainter(s, spec, out_w, out_h, FPS)
        assert painter._stamp_lines == [], painter._stamp_lines
        assert painter._stamp_rect.isEmpty()
        arr = _composite(painter, out_w, out_h, _frames(s, spec)[1])
        # Nothing where a stamp WOULD have gone — asked of the geometry helper itself, with the
        # widest three lines this family can burn, rather than of a hand-picked band under the
        # pill (the pill's own antialiased stroke legitimately bleeds ~1.5 px past its rect, which
        # is what a naive "anything below the pill" band picks up).
        from studio import data_quality as dq
        would_be = ev.stamp_block(painter._strip_rect,
                                  [dq.STAMP_PROVISIONAL, dq.STAMP_ESTIMATED,
                                   dq.STAMP_LOW_GPS.format(pct=12)])
        assert _ink_in(arr, would_be) == 0, (out_h, _ink_in(arr, would_be))
    print("test_a_clean_recording_burns_no_stamp_at_all OK (2 heights)")


def test_a_provisional_recording_says_so_on_every_frame():
    """The gap #272 named and app.py's own warning dialog described in as many words — "that
    estimate gets burned into the video, with nothing in the frame to say so".

    Asserted on COMPOSITED PIXELS, at both ends of the resolution range, on the FIRST frame (a
    lead-in, where the strip's clock is still pending) and the last (the frozen run-off) as well as
    mid-lap: the caveat is about the recording, not a moment in it, so a single-frame grab from
    anywhere in the clip has to carry it."""
    for out_h in (480, 1080, 2160):
        s, spec, painter, out_w = _stamped(out_h)
        assert len(painter._stamp_lines) == 1, painter._stamp_lines
        assert painter._stamp_lines[0].startswith("PROVISIONAL")
        assert painter._stamp_rect.right() < out_w, (out_h, painter._stamp_rect)
        for vals in _frames(s, spec):
            arr = _composite(painter, out_w, out_h, vals)
            assert _ink_in(arr, painter._stamp_rect) > 0, (out_h, vals.t)
    print("test_a_provisional_recording_says_so_on_every_frame OK (3 heights x 3 frames)")


def test_the_stamp_never_collides_with_another_overlay_element():
    """The overlay is four corner-anchored elements and the stamp is a FIFTH thing hanging off one
    of them — so the union of the strip pill and the stamp is what the g-meter has to clear, not
    the pill alone. Passing the pill would drop the dial by exactly the pill's height on a narrow
    frame and land it on the disclosure, which is worse than no disclosure because it looks
    deliberate.

    Swept over the shapes the picker offers, with all three conditions live (the tallest stamp this
    family can produce) — 9:16 is the case that forces the unstack."""
    for aspect in (16 / 9, 1.0, 9 / 16):
        for out_h in (720, 1080):
            s, spec, painter, out_w = _stamped(out_h, media=True, low_gps=True, aspect=aspect)
            assert len(painter._stamp_lines) == 3, painter._stamp_lines
            stamp = painter._stamp_rect
            assert stamp.right() < out_w and stamp.bottom() < painter._h, (aspect, out_h, stamp)
            for name, rect in (("g-meter", painter._g_rect),
                               ("readout", painter._readout_rect),
                               ("map", painter._map._box)):
                assert not stamp.intersects(rect), (aspect, out_h, name, stamp, rect)
    print("test_the_stamp_never_collides_with_another_overlay_element OK (3 shapes x 2 heights)")


#: Where the whole sweep runs: its own registration, `slow.<name>`, where PACER_SLOW=1.
SLOW_CHECKS = (test_no_run_paints_outside_its_pill_over_the_whole_sweep,)


if __name__ == "__main__":
    import _slow
    if _slow.requested():
        sys.exit(_slow.run(SLOW_CHECKS))
    test_the_readout_budget_reads_the_sample_the_render_reads()
    test_the_strip_budget_asks_about_the_instant_the_lead_out_freezes_on()
    test_no_run_paints_outside_its_pill()
    test_the_mux_never_lets_the_audio_decide_the_clip_length()
    test_a_clean_recording_burns_no_stamp_at_all()
    test_a_provisional_recording_says_so_on_every_frame()
    test_the_stamp_never_collides_with_another_overlay_element()
    print("ALL EXPORT PILL-BUDGET TESTS OK")
