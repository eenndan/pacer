"""What the exported clip says to someone who was not there: what its Δ is measured against, and
where and when (wave 46).

WHY A FILE OF ITS OWN. Two promises about the file that leaves the app, seen cold by a stranger:
  * THE CLASSIC Δ NAMES ITS BASELINE. The strip printed a bare "Δ +6.18" where Broadcast's tower
    printed "Δbest +6.18" and the app's hero "Δbest +6.18 s": against the best lap, the previous
    one, an ideal? It now prints the name Broadcast prints (`export_video.delta_name`, which IS
    `overlay.broadcast.baseline_name`): "Δbest", or "Δref" with a reference loaded. Its pill is
    still fitted ONCE per clip to the widest string the clip burns — the name included — so it
    neither jitters nor lets a tail out;
  * THE CLIP SAYS WHERE AND WHEN. One static line, "Track · date" (`overlay/track_date.py`, the
    words `export_data.track_date_line`), under the strip or the tower, clear of every plate at
    every frame the dialog offers, and the same pixels on every frame.

WHAT IS CHECKED:
  * the words, with no frame: the line is the lap card's track and date, the date alone with no
    track name, nothing with neither, nothing invented; a long name is cut at its END with an
    ellipsis and the date is never cut;
  * the label, on every frame of a lap: the Classic tail is the tower's Δ row, word for word, and
    says "Δbest" (or "Δref" with a reference; `★ BEST` on the best lap's own file);
  * no jitter, through the REAL renderer with a null sink (decode → composite → `ffmpeg -f null`,
    nothing encoded): the pill's width is the widest string over the clip's own frames, every
    frame's runs fit inside it, and the line's pixels are identical on every frame;
  * the rects, over every frame the export dialog can produce, Classic and Broadcast, with a
    three-line honesty stamp off/on and the corner cards on: the line inside the safe area, clear
    of the strip / tower / Δ bar, the stamp, the g-meter, the readout / big speed, the minimap and
    the corner card, its face at least the pill's own; at 1920x1080, 1080x1920 and 1080x1080 a
    72-character name fits inside its row (elided where it must) and the pill stays in the frame;
  * nothing else moves: with the line on, every pixel outside it is the line-off frame's;
  * its place: the same rect with the ghost / corner cards / mph / overlay-only / a reference /
    another lap as with none; the honesty stamp moves it by one pinned rule;
  * a Hebrew or Arabic name: the date still drawn last, right of the name, digits in order;
  * the name's glyphs pre-rendered once per clip draw the very pixels of the direct draw.

THE FIXTURE is the demo's telemetry (`make_demo`'s seed and origin: the built-in "Synthetic demo
circuit", verified timing) for four laps under a flat 640x360 picture.

Run: python tests/test_export_track_date.py
"""
import contextlib
import functools
import os
import subprocess
import sys
import tempfile
from dataclasses import replace

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

import numpy as np  # noqa: E402

from studio.dev._jail import divert_app_support  # noqa: E402

_JAIL = divert_app_support("pacer-test-export-track-date-")

from PySide6.QtCore import QRectF  # noqa: E402
from PySide6.QtGui import QFontMetricsF, QImage  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from studio import chapters, data_quality, export_data, theme  # noqa: E402
from studio import export_video as ev  # noqa: E402
from studio.dev import make_demo as md  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.overlay import broadcast, corner_cards, layout  # noqa: E402
from studio.session import Session  # noqa: E402

theme.apply_theme(_APP)   # the export's face is Inter: the layout is measured in it

LONG = "Circuit International de la Sarthe Bugatti Kart Loop — Endurance Layouts"   # 72
STAMP_LINES = [data_quality.STAMP_PROVISIONAL, data_quality.STAMP_ESTIMATED,
               data_quality.STAMP_LOW_GPS.format(pct=12)]
# A 9:16 crop of 540p footage and one smaller: below the dialog's own sizes (QA #565/#558).
SMALL_FRAMES = ((304, 540), (270, 480))
_FIX: dict = {}


def _flat_picture(path, truth, first_payload, n_payloads, ffmpeg):
    subprocess.run([ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i",
                    "color=c=0x1d2330:s=640x360:r=30000/1001",
                    "-frames:v", str(n_payloads * sg.FRAMES_PER_PAYLOAD), "-c:v", "libx264",
                    "-preset", "ultrafast", "-tune", "stillimage", "-pix_fmt", "yuv420p",
                    "-x264-params", "keyint=300:min-keyint=300:scenecut=0",
                    "-video_track_timescale", "30000", "-an", "-n", path],
                   check=True, capture_output=True)


def _fixture() -> dict:
    if _FIX:
        return _FIX
    tmp = tempfile.TemporaryDirectory(prefix="pacer-export-track-date-")
    rec = sg.generate(os.path.join(tmp.name, "rec"), md.DEMO_SEED, 4, chapters=1,
                      origin=md.DEMO_ORIGIN, video=_flat_picture)
    s = Session.load(chapters.discover_siblings(rec.paths[0]))
    assert s.timing_verified and s.track_name, "the demo circuit is not detected"
    best = s.best_lap_id()
    lap = max((i for i in s.valid_lap_ids() if i != best), key=s.lap_time)
    _FIX.update(tmp=tmp, src=rec.paths[0], s=s, best=best, lap=lap)
    return _FIX


def _spec(s, lap, style="classic", extras=("track_date",), **kw):
    cfg = broadcast.styled(ev.OverlayConfig(encoder="libx264", hwaccel_decode=False,
                                            elements=extras, **kw), style)
    return ev.build_lap_spec(s, os.path.join(_fixture()["tmp"].name, "never.mp4"), lap,
                             config=cfg)


def _element(painter, name="track_date"):
    return next((e for e in painter.elements if e.name == name), None)


class _Session:
    """Only what the line reads."""

    def __init__(self, track, date):
        self.track_name, self._date = track, date

    def session_date(self):
        return self._date


@contextlib.contextmanager
def _walk_once():
    """The geometric checks build hundreds of painters on one session, and each walks every frame
    of its clip (`_burned_runs`, the tower's widest strings) — the SAME values every time. Within
    this block those walks are memoised: `overlay_values_at` per (session state, media time, the
    spec fields it reads), `_burned_runs` and `_frame_strip_runs` per (session state, fps or the
    frame's value, palette, the spec with its overlay elements blanked — the one field neither
    reads). Every painter is built from
    exactly the values it would compute itself, once per clip instead of once per painter (the
    file ran past CI's 60 s on the macos runner)."""
    real_vals, real_runs, real_strip = ev.overlay_values_at, ev._burned_runs, ev._frame_strip_runs
    vals_memo: dict = {}
    runs_memo: dict = {}
    strip_memo: dict = {}
    spec_keys: dict = {}

    def spec_key(spec):        # held with the spec, so an id is never reused within the block
        hit = spec_keys.get(id(spec))
        if hit is None:
            hit = spec_keys[id(spec)] = (spec, repr(replace(spec, config=replace(spec.config,
                                                                              elements=()))))
        return hit[1]

    def state(session):
        return (id(session), session.track_name, "has_reference" in vars(session),
                "session_date" in vars(session))

    def vals(session, t, spec=None):
        key = (state(session), float(t), None if spec is None else (
            spec.follow_laps, spec.lap_id, spec.lap_t0, spec.lap_t1, repr(spec.pass_subject)))
        hit = vals_memo.get(key)
        if hit is None:
            hit = vals_memo[key] = real_vals(session, t, spec)
        return hit

    def runs(session, spec, fps):
        key = (state(session), float(fps), spec_key(spec))
        hit = runs_memo.get(key)
        if hit is None:
            hit = runs_memo[key] = real_runs(session, spec, fps)
        return tuple(list(r) for r in hit)

    def strip(session, v, spec, palette):     # `v` is a memoised value: its id is stable
        key = (state(session), id(v), None if spec is None else spec_key(spec), palette)
        hit = strip_memo.get(key, strip_memo)
        if hit is strip_memo:
            hit = strip_memo[key] = (v, real_strip(session, v, spec, palette))
        return hit[1]

    # ...and the pure measures and pictures a painter's prepare repeats: the pill fitted to the
    # same strings, the tower's advances, a corner card's plate (a function of the card and its
    # size alone; the painter only blits it).
    real_pill, real_adv, real_card = ev.strip_pill_width, broadcast._adv, corner_cards.render_card
    pill_memo: dict = {}
    adv_memo: dict = {}
    card_memo: dict = {}

    def pill(sh, labels, tails):
        key = (sh, tuple(labels), tuple(tails))
        if key not in pill_memo:
            pill_memo[key] = real_pill(sh, labels, tails)
        return pill_memo[key]

    def adv(font, text):
        key = (font.key(), text)
        if key not in adv_memo:
            adv_memo[key] = real_adv(font, text)
        return adv_memo[key]

    def card(c, w, h):
        key = (repr(c), w, h)
        if key not in card_memo:
            card_memo[key] = real_card(c, w, h)
        return card_memo[key]

    ev.overlay_values_at, ev._burned_runs, ev._frame_strip_runs = vals, runs, strip
    ev.strip_pill_width, broadcast._adv, corner_cards.render_card = pill, adv, card
    try:
        yield
    finally:
        ev.overlay_values_at, ev._burned_runs, ev._frame_strip_runs = (real_vals, real_runs,
                                                                       real_strip)
        ev.strip_pill_width, broadcast._adv, corner_cards.render_card = (real_pill, real_adv,
                                                                         real_card)


def _walks_once(fn):
    """`fn` run inside `_walk_once` (a geometric check: it builds painters, it paints nothing)."""
    @functools.wraps(fn)
    def run():
        with _walk_once():
            return fn()
    return run


# ------------------------------------------------------------------------- the words (no Qt)
def test_the_line_names_the_lap_cards_track_and_date_and_invents_nothing():
    cases = {("Synthetic demo circuit", "2026-06-01"): "Synthetic demo circuit · 2026-06-01",
             (None, "2026-06-01"): "2026-06-01", ("  ", "2026-06-01"): "2026-06-01",
             ("Lydd", None): "Lydd", (None, None): "", ("", ""): ""}
    for (track, date), want in cases.items():
        got = export_data.track_date_line(_Session(track, date))
        assert got == want, ((track, date), got)
    assert "Unknown" not in export_data.track_date_line(_Session(None, None))
    s = _fixture()["s"]
    assert export_data.track_date_parts(s) == (s.track_name, s.session_date()), \
        export_data.track_date_parts(s)
    print("ok the words: track · date, the date alone, nothing invented")


def test_a_long_name_is_cut_at_its_end_and_the_date_never():
    def adv(t):         # one unit a character
        return float(len(t))

    def elide(t, w):    # Qt's ElideRight on that advance: keep what fits with the ellipsis
        n = int(w) - 1
        return t if len(t) <= w else (t[:n] + "…" if n > 0 else "")
    date = "2026-06-01"
    full = f"{LONG} · {date}"
    assert export_data.fit_track_date(LONG, date, len(full), adv, elide) == full
    cut = export_data.fit_track_date(LONG, date, 40, adv, elide)
    assert cut.endswith(" · " + date) and "…" in cut and len(cut) <= 40, cut
    assert cut.startswith(LONG[:20]), cut
    # no room for even one letter beside the date: the date alone; less than the date: nothing
    assert export_data.fit_track_date(LONG, date, 14, adv, elide) == date
    assert export_data.fit_track_date(LONG, date, 9, adv, elide) == ""
    assert export_data.fit_track_date("", date, 9, adv, elide) == ""     # a date is never cut
    assert export_data.fit_track_date(LONG, "", 10, adv, elide) == LONG[:9] + "…"
    assert export_data.track_date_shortest(LONG, date) == date
    assert export_data.track_date_shortest(LONG, "") == "C…"
    print(f"ok elision: {cut!r}")


# ----------------------------------------------------------------------------- the Δ label
def test_the_classic_delta_names_its_baseline_as_the_tower_does():
    """On every frame of a lap the Classic strip's Δ is the tower's Δ row, word for word: it was a
    bare "Δ +6.18" beside the tower's "Δbest +6.18"."""
    f = _fixture()
    s, lap = f["s"], f["lap"]
    spec = _spec(s, lap, extras=())
    named = 0
    for t in ev.frame_times(spec.lap_t0, spec.lap_t1, 30000 / 1001):
        vals = ev.overlay_values_at(s, float(t), spec)
        runs = ev._frame_strip_runs(s, vals, spec, None)
        if runs is None or not runs[1]:
            continue
        tower = broadcast.tower_texts(runs[0], runs[1], broadcast.baseline_name(s))[2]
        assert runs[1] == tower, (t, runs[1], tower)
        assert runs[1].startswith("Δbest "), runs[1]
        named += 1
    assert named > 1000, named
    assert ev.delta_name(s) == broadcast.baseline_name(s) == "Δbest"
    # a reference loaded (another recording's lap, or this one's): "Δref", as the hero says
    s.has_reference = lambda: True
    try:
        vals = ev.overlay_values_at(s, spec.lap_t0 + 20.0, spec)
        assert ev._frame_strip_runs(s, vals, spec, None)[1].startswith("Δref "), \
            ev._frame_strip_runs(s, vals, spec, None)
    finally:
        del s.has_reference
    # the best lap's own file: the mark, no Δ to name
    best = _spec(s, f["best"], extras=())
    vals = ev.overlay_values_at(s, best.lap_t0 + 20.0, best)
    assert ev._frame_strip_runs(s, vals, best, None)[1] == "★ BEST"
    print(f"ok the Classic Δ names its baseline on {named} frames")


# ------------------------------------------------------------- no jitter, through the renderer
def _null_render(s, spec):
    """The REAL renderer, its encoder a null sink: (painter, {frame index: RGB array})."""
    real = ev.build_encode_cmd

    def null(spec_, out_w, out_h, fps, encoder, timecode=None):
        return [ev.FFMPEG, "-nostdin", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt",
                "rgb24", "-s", f"{out_w}x{out_h}", "-r", f"{fps:.6f}", "-i", "pipe:0", "-f",
                "null", "-"]
    ev.build_encode_cmd = null
    try:
        r = ev.Renderer(s, spec)
        frames = {}
        compose = r._compose_frame

        def grab(raw):
            out = compose(raw)
            frames[r._i] = np.frombuffer(bytes(out), np.uint8).reshape(r._out_h, r._out_w, 3)
            return out
        r._compose_frame = grab
        r.run()
    finally:
        ev.build_encode_cmd = real
    assert not os.path.exists(spec.out_path), "the null sink wrote a file"
    return r._painter, frames


def test_the_pill_is_fitted_once_and_the_line_never_moves():
    f = _fixture()
    s, lap = f["s"], f["lap"]
    spec = _spec(s, lap)
    # four seconds that cross a level Δ and a coloured one: the tail changes width
    spec = replace(spec, t0=spec.lap_t0 + 0.5, t1=spec.lap_t0 + 4.5, ends_on_finish=False)
    painter, frames = _null_render(s, spec)
    assert len(frames) >= 119, len(frames)
    strip = painter._strip_rect
    sh = strip.height()
    widths = []
    for t in ev.frame_times(spec.t0, spec.t1, painter._fps):
        runs = ev._frame_strip_runs(s, ev.overlay_values_at(s, float(t), spec), spec, None)
        widths.append(ev.strip_pill_width(sh, [runs[0]], [runs[1]]))
    assert max(widths) <= strip.width() + 1e-9, (max(widths), strip.width())
    assert abs(max(widths) - strip.width()) < 1e-6, "the pill is not the clip's widest string"
    assert len({round(w, 3) for w in widths}) > 1, "the window never changed the tail's width"
    el = _element(painter)
    r = el.rect.toAlignedRect().adjusted(-4, -4, 4, 4)
    patch = {i: fr[r.top():r.bottom() + 1, r.left():r.right() + 1] for i, fr in frames.items()}
    first = patch[min(patch)]
    moved = [i for i, p in patch.items() if not np.array_equal(p, first)]
    assert not moved, f"the line's pixels changed on frames {moved[:5]}"
    assert (first.max(axis=2) > 200).sum() > 50, "no line in frame"
    # the pill's right edge holds still: the column pair across it is the same on every frame
    y, x = int(strip.center().y()), int(strip.right())
    edge = {i: fr[y - 3:y + 4, x - 2:x + 3].copy() for i, fr in frames.items()}
    assert all(np.array_equal(e, edge[min(edge)]) for e in edge.values()), "the pill jitters"
    print(f"ok no jitter: {len(frames)} frames, pill {strip.width():.1f} px "
          f"({min(widths):.1f}..{max(widths):.1f} needed), the line {el.text!r} static")


# -------------------------------------------------------------------------------- the rects
def _dialog_frames():
    from studio.export_controller import ExportController as EC
    sources = [(1920, 1080), (1280, 720), (2704, 1520), (3840, 2160), (1440, 1080), (4000, 3000),
               (1080, 1920), (2160, 3840)]
    frames = set()
    for sw, sh in sources:
        for _l, res in EC._EXPORT_RES_OPTIONS:
            for _a, aspect in EC._EXPORT_ASPECT_OPTIONS:
                for _f, fit in EC._EXPORT_FIT_OPTIONS:
                    geo = ev.frame_geometry(sw, sh, ev.OverlayConfig(out_height=res, aspect=aspect,
                                                                     frame_fit=fit))
                    frames.add((geo.out_w, geo.out_h))
    return sorted(frames)


def _plates(p):
    """Every rect the line must keep clear of, by name."""
    out = {"gmeter": p._g_rect, "map": p._map._box, "stamp": p._stamp_rect}
    names = {e.name for e in p.elements}
    if "broadcast" in names:
        b = _element(p, "broadcast")
        out.update(tower=b.tower, dbar=b.dbar, speed=b.speed)
    else:
        out.update(strip=p._strip_rect, readout=p._readout_rect)
    card = _element(p, "corner_cards")
    if card is not None:
        out["card"] = card.rect
    return out


@_walks_once
def test_the_line_lands_clear_of_every_plate_at_every_frame_the_dialog_offers():
    f = _fixture()
    s, lap = f["s"], f["lap"]
    frames = _dialog_frames()
    assert (1080, 1080) in frames and (1080, 1920) in frames and (1920, 1080) in frames, frames
    frames += list(SMALL_FRAMES)
    specs = {style: _spec(s, lap, style=style, extras=("track_date", "corner_cards"))
             for style in (broadcast.STYLE_CLASSIC, broadcast.STYLE_BROADCAST)}
    real_stamp = data_quality.burned_timing_stamp
    n = skipped = 0
    try:
        for stamped in (False, True):
            data_quality.burned_timing_stamp = (lambda _s: list(STAMP_LINES)) if stamped \
                else real_stamp
            for style, spec in specs.items():
                for w, h in frames:
                    p = ev.OverlayPainter(s, spec, w, h, 30000 / 1001)
                    what = f"{style} {w}x{h} stamp={stamped}"
                    el = _element(p)
                    if el is None and (w, h) in SMALL_FRAMES:
                        # Below every size the dialog offers, the line may sit out — said so.
                        from studio.overlay import track_date
                        assert track_date.SKIPPED in p.notes, (what, p.notes)
                        skipped += 1
                        continue
                    assert el is not None, f"{what}: the line sat out ({p.notes})"
                    r = el.rect
                    sa = layout.safe_area(w, h)
                    safe = QRectF(sa.x, sa.y, sa.w, sa.h)
                    assert safe.contains(r), (what, r, safe)
                    for name, q in _plates(p).items():
                        assert not (q.intersects(r) and not q.isEmpty()), (what, name, q, r)
                    # its face: at least the pill's own (the Classic strip label's size)
                    sh = max(spec.config.strip_h_frac * min(w, h), ev._MIN_STRIP_H_PX)
                    pill = QFontMetricsF(ev._font(sh * 0.54, bold=True))
                    line = QFontMetricsF(ev._font(el.px, bold=True))
                    assert line.capHeight() >= pill.capHeight() - 1e-9, (what, el.px)
                    assert line.horizontalAdvance(el.text) <= r.width() + 1e-6, what
                    full = export_data.track_date_line(s)
                    if (w, h) in SMALL_FRAMES:      # elided at the name's end, the date whole
                        head = el.text.removesuffix(" · " + s.session_date())
                        assert el.text == full or (head.endswith("…")
                                                   and s.track_name.startswith(head[:-1])), el.text
                    else:
                        assert el.text == full, (what, el.text)
                    n += 1
    finally:
        data_quality.burned_timing_stamp = real_stamp
    print(f"ok the line is clear and safe in {n} layouts ({skipped} below the dialog's sizes sat "
          "out, said so)")


@_walks_once
def test_a_long_name_stays_in_its_row_and_the_pill_in_the_frame():
    f = _fixture()
    s, lap = f["s"], f["lap"]
    track = s.track_name
    s.track_name = LONG
    seen = {}
    try:
        for style in (broadcast.STYLE_CLASSIC, broadcast.STYLE_BROADCAST):
            for unit in ("km/h", "mph"):
                spec = _spec(s, lap, style=style, speed_unit=unit,
                             extras=("track_date", "corner_cards"))
                for w, h in ((1920, 1080), (1080, 1920), (1080, 1080)):
                    p = ev.OverlayPainter(s, spec, w, h, 30000 / 1001)
                    el, what = _element(p), f"{style} {unit} {w}x{h}"
                    sa = layout.safe_area(w, h)
                    assert el.rect.right() <= sa.x + sa.w + 1e-6, (what, el.rect)
                    for name, q in _plates(p).items():
                        assert not q.intersects(el.rect), (what, name)
                    assert el.text.endswith(" · " + s.session_date()), (what, el.text)
                    assert el.text == f"{LONG} · {s.session_date()}" or "…" in el.text, el.text
                    assert p._strip_rect.right() <= w, (what, p._strip_rect)
                    seen[what] = el.text
    finally:
        s.track_name = track
    assert any("…" in t for t in seen.values()) and any("…" not in t for t in seen.values()), seen
    print(f"ok a 72-character name: {seen['classic km/h 1080x1920']!r} at 1080x1920")


def test_a_frame_too_small_for_the_line_leaves_it_out_and_says_so():
    from studio.overlay import track_date
    f = _fixture()
    s, lap = f["s"], f["lap"]
    real = track_date.place
    track_date.place = lambda *a, **k: None
    try:
        p = ev.OverlayPainter(s, _spec(s, lap), 640, 360, 30000 / 1001)
    finally:
        track_date.place = real
    assert _element(p) is None and track_date.SKIPPED in p.notes, p.notes
    # nothing to print: no line, and no note (there was nothing to leave out)
    track = s.track_name
    s.track_name = None
    s.session_date = lambda: None
    try:
        p = ev.OverlayPainter(s, _spec(s, lap), 640, 360, 30000 / 1001)
    finally:
        s.track_name = track
        del s.session_date
    assert _element(p) is None and not p.notes, p.notes
    print("ok too small: left out, said so; nothing to print: nothing, silently")


def test_nothing_else_in_the_frame_moves():
    """With the line on, every pixel outside its rect is the line-off frame's, both styles, and
    the line-off frame is the Classic of before but for the strip (the Δ's name)."""
    f = _fixture()
    s, lap = f["s"], f["lap"]
    rng = np.random.default_rng(46)
    bg = rng.integers(0, 256, (1080, 1920, 3), dtype=np.uint8)
    for style in (broadcast.STYLE_CLASSIC, broadcast.STYLE_BROADCAST):
        on, off = (_spec(s, lap, style=style, extras=e) for e in (("track_date",), ()))
        imgs = []
        for spec in (on, off):
            p = ev.OverlayPainter(s, spec, 1920, 1080, 30000 / 1001)
            buf = bytearray(bg.tobytes())
            img = QImage(buf, 1920, 1080, 3 * 1920, QImage.Format_RGB888)
            for t in (spec.lap_t0 + 3.0, spec.lap_t0 + 20.0):
                vals = ev.overlay_values_at(s, t, spec)
                p.paint_frame_with_state(img, vals, p.advance_and_snapshot(vals))
            imgs.append((np.frombuffer(bytes(buf), np.uint8).reshape(1080, 1920, 3), p))
        (a, pa), (b, _pb) = imgs
        r = _element(pa).rect.toAlignedRect().adjusted(-6, -6, 6, 6)
        mask = np.ones((1080, 1920), bool)
        mask[r.top():r.bottom() + 1, r.left():r.right() + 1] = False
        diff = (a != b).any(axis=2)
        assert not diff[mask].any(), f"{style}: {int(diff[mask].sum())} px moved outside the line"
        assert diff[~mask].any(), f"{style}: no line"
    print("ok nothing else moves: outside the line, the line-off frame")


# --------------------------------------------------------- its place, whatever else is ticked
PLACE_FRAMES = ((1920, 1080), (1080, 1920), (1080, 1080), (1280, 720))
# The pixel pin's frames: a full-size one and one at the strip's minimum height.
PIXEL_FRAMES = ((1920, 1080), (320, 180))


def _line_rect(s, spec, w, h):
    p = ev.OverlayPainter(s, spec, w, h, 30000 / 1001)
    el = _element(p)
    assert el is not None, p.notes
    return p, (el.rect.x(), el.rect.y(), el.rect.width(), el.rect.height())


@_walks_once
def test_the_line_keeps_its_place_whatever_else_is_ticked():
    """The line's rect is the same with the ghost, the corner cards, mph, an overlay-only track, a
    reference loaded and on another lap (a level or a coloured Δ, the best lap's ★) as with none,
    per style and frame. One rule moves it on purpose — the honesty stamp, which hangs under the
    strip: the line then starts a gap below the stamp — and that rule is pinned exactly. (A line
    shifted 3 px when the corner cards were on passed every other test.)"""
    f = _fixture()
    s, lap, best = f["s"], f["lap"], f["best"]
    real_stamp = data_quality.burned_timing_stamp
    n = 0
    for style in (broadcast.STYLE_CLASSIC, broadcast.STYLE_BROADCAST):
        for w, h in PLACE_FRAMES:
            what = f"{style} {w}x{h}"
            _p, base = _line_rect(s, _spec(s, lap, style=style), w, h)
            variants = {
                "ghost": _spec(s, lap, style=style, extras=("track_date", "ghost")),
                "cards": _spec(s, lap, style=style, extras=("track_date", "corner_cards")),
                "both": _spec(s, lap, style=style, extras=("track_date", "ghost", "corner_cards")),
                "mph": _spec(s, lap, style=style, speed_unit="mph"),
                "overlay only": _spec(s, lap, style=style, overlay_only=True),
                "best lap": _spec(s, best, style=style),
                "another lap": _spec(s, next(i for i in s.valid_lap_ids() if i not in (lap, best)),
                                     style=style),
            }
            for name, spec in variants.items():
                assert _line_rect(s, spec, w, h)[1] == base, (what, name, base)
                n += 1
            s.has_reference = lambda: True
            try:
                assert _line_rect(s, _spec(s, lap, style=style), w, h)[1] == base, (what, "ref")
            finally:
                del s.has_reference
            # THE STAMP'S RULE: the line starts one gap below the lowest plate of the top-left
            # block it hangs under (the strip or tower, the stamp, a portrait Δ bar), the same
            # x, width and height — and the same again with the extras ticked.
            data_quality.burned_timing_stamp = lambda _s: list(STAMP_LINES)
            try:
                p, stamped = _line_rect(s, _spec(s, lap, style=style), w, h)
                for extras in (("track_date", "ghost", "corner_cards"),):
                    assert _line_rect(s, _spec(s, lap, style=style, extras=extras), w, h)[1] \
                        == stamped, (what, "stamp + extras")
            finally:
                data_quality.burned_timing_stamp = real_stamp
            assert stamped[0] == base[0] and stamped[2:] == base[2:], (what, base, stamped)
            u = min(w, h)
            if style == broadcast.STYLE_BROADCAST:
                b = _element(p, "broadcast")
                block = [b.tower, p._stamp_rect] + ([b.dbar] if b.dbar.bottom() <= stamped[1]
                                                    and b.dbar.x() <= stamped[0] else [])
                gap = layout.GAP * u
            else:
                block = [p._strip_rect, p._stamp_rect]
                gap = max(p._spec.config.strip_h_frac * u, ev._MIN_STRIP_H_PX) * ev._STAMP_GAP_FRAC
            want = max(q.bottom() for q in block if not q.isEmpty()) + gap
            assert abs(stamped[1] - want) < 1e-9, (what, stamped[1], want)
            if p._stamp_rect.bottom() >= max(q.bottom() for q in block):   # the lowest plate
                assert stamped[1] > base[1], (what, "the stamp did not push the line down")
            else:                       # a portrait Δ bar under the stamp already held it down
                assert stamped[1] == base[1], (what, base, stamped)
            n += 1
    print(f"ok the line keeps its place over {n} option sets; the stamp moves it by its rule")


# ------------------------------------------------------------------ a right-to-left name
def _glyph_order(text, font):
    """[(x, glyph, same face as `font`)] of `text` laid out as `QPainterPath.addText` lays it."""
    from PySide6.QtGui import QRawFont, QTextLayout
    lay = QTextLayout(text, font)
    lay.beginLayout()
    line = lay.createLine()
    line.setLineWidth(1e6)
    lay.endLayout()
    family = QRawFont.fromFont(font).familyName()
    out = []
    for run in lay.glyphRuns():
        same = run.rawFont().familyName() == family
        out += [(pt.x(), g, same) for g, pt in zip(run.glyphIndexes(), run.positions(),
                                                   strict=True)]
    return sorted(out, key=lambda t: t[0])


def test_a_right_to_left_name_keeps_the_date_last_and_its_digits_in_order():
    """A Hebrew or Arabic name made the whole line right-to-left: the date drawn first, on the left,
    its digits reordered ("01-06-2026"; a day of 12 or less reads as a month). The line is drawn
    "name · date" left to right whatever the name's script: the date's glyphs are the last ones,
    right of every glyph of the name, in the order a Latin-named line draws them."""
    f = _fixture()
    s, lap = f["s"], f["lap"]
    date = s.session_date()
    track = s.track_name
    seen = {}
    try:
        for name in ("מסלול הכרמל", "حلبة دبي"):
            s.track_name = name
            p = ev.OverlayPainter(s, _spec(s, lap), 1920, 1080, 30000 / 1001)
            el = _element(p)
            assert el.text == f"{name} · {date}", el.text
            font = ev._font(el.px, bold=True)
            assert QFontMetricsF(font).horizontalAdvance(el.drawn) == \
                QFontMetricsF(font).horizontalAdvance(el.text), "the controls take room"
            ref = [g for _x, g, _f in _glyph_order(f"Lydd · {date}", font)][-len(date):]
            got = _glyph_order(el.drawn, font)
            tail = got[-len(date):]
            assert [g for _x, g, _f in tail] == ref, (name, "the date's glyphs out of order")
            name_x = [x for x, _g, same in got if not same]       # the name's (fallback) face
            assert name_x and max(name_x) < tail[0][0], (name, "the date is not right of the name")
            # and plain, the bug: the date does not come last
            plain = _glyph_order(el.text, font)
            seen[name] = [g for _x, g, _f in plain[-len(date):]] != ref
    finally:
        s.track_name = track
    print(f"ok a right-to-left name: the date last, its digits in order (plain text broke: {seen})")


# --------------------------------------------------- the name, rasterised once, the same pixels
def test_the_pre_rendered_name_draws_the_same_pixels():
    """The Classic Δ's name is blitted from layers rendered once per clip (`_PrerenderedRun`), so
    the strip costs what it did before it had a name. Every frame is byte-identical to the direct
    draw of the whole string, composited and overlay-only, at every shape, a coloured Δ, a level
    one and with a reference (Δref)."""
    f = _fixture()
    s, lap = f["s"], f["lap"]
    rng = np.random.default_rng(1046)
    n = 0
    for ref in (False, True):
        if ref:
            s.has_reference = lambda: True
        try:
            for w, h in PIXEL_FRAMES:
                for overlay_only in (False, True):
                    spec = _spec(s, lap, extras=(), overlay_only=overlay_only)
                    p = ev.OverlayPainter(s, spec, w, h, 30000 / 1001)
                    bg = rng.integers(0, 256, (h, w, 3), dtype=np.uint8)
                    for off in (1.0, 30.0):           # a level Δ, a coloured one
                        vals = ev.overlay_values_at(s, spec.lap_t0 + off, spec)
                        dial = p.advance_and_snapshot(vals)      # one state, painted twice
                        frames = []
                        for cached in (True, False):
                            run = p._name_run
                            if not cached:
                                p._name_run = None
                            try:
                                if overlay_only:
                                    img = QImage(w, h, QImage.Format_ARGB32_Premultiplied)
                                    img.fill(0)
                                    keep = None
                                else:
                                    keep = bytearray(bg.tobytes())
                                    img = QImage(keep, w, h, 3 * w, QImage.Format_RGB888)
                                p.paint_frame_with_state(img, vals, dial)
                                frames.append(bytes(keep) if keep is not None
                                              else bytes(img.constBits()))
                            finally:
                                p._name_run = run
                        assert frames[0] == frames[1], (w, h, overlay_only, ref, off)
                        n += 1
                    # one layer set per colour: the level (neutral) Δ and the coloured one
                    colours = {k[4] for k in p._name_run._cache}
                    assert len(colours) == 2 and ev.EXPORT.neutral in colours, colours
        finally:
            if ref:
                del s.has_reference
    print(f"ok the pre-rendered name: {n} frames byte-identical to the direct draw")


def _run_all():
    for fn in (test_the_line_names_the_lap_cards_track_and_date_and_invents_nothing,
               test_a_long_name_is_cut_at_its_end_and_the_date_never,
               test_the_classic_delta_names_its_baseline_as_the_tower_does,
               test_the_pill_is_fitted_once_and_the_line_never_moves,
               test_the_line_lands_clear_of_every_plate_at_every_frame_the_dialog_offers,
               test_a_long_name_stays_in_its_row_and_the_pill_in_the_frame,
               test_a_frame_too_small_for_the_line_leaves_it_out_and_says_so,
               test_nothing_else_in_the_frame_moves,
               test_the_line_keeps_its_place_whatever_else_is_ticked,
               test_a_right_to_left_name_keeps_the_date_last_and_its_digits_in_order,
               test_the_pre_rendered_name_draws_the_same_pixels):
        fn()
    print("test_export_track_date: all ok")


if __name__ == "__main__":
    _run_all()
