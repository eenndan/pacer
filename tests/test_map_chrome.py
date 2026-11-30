"""Track-map chrome: the cue, the legend and the sector controls (QA MAP-05/07/09/10 + MAP-11).

Four things the map said (or failed to say) about itself, all offscreen on stub sessions:

  * MAP-05 — the "drag to set start/finish — lap timing provisional" callout is centred on the
    start line, so a line near an edge painted the caption's outer half off-canvas: measured at
    x = −39.8 px in a 1272 px panel, rendering as "o set start/finish".
  * MAP-10 — a re-segmentation left a 2-sample segment whose speed was 43.24 km/h at both ends,
    and the map painted a full red→green ramp under the labels "43" → "43 km/h".
  * MAP-09 — the Elevation legend quoted two ABSOLUTE GPS altitudes to the metre. Across 21 laps
    of one recording its low end ranged 79.9..83.0 m — a 3.2 m disagreement about the same track,
    against a lap profile only ~4.5 m tall. The colours are min/max normalised per lap, i.e. they
    encode the within-lap SHAPE, so that is what the two labels now claim.
  * MAP-07 — "Reset sectors" discarded three hand-placed lines in 59 ms with no dialog, no status
    line and nothing on the map to say it happened (it IS ⌘Z-reversible, which nothing said).
  * MAP-11 — "Add sector" appended at 1/2, then 2/3, then 3/4 of what was LEFT, giving sub-sectors
    of 49.9 / 16.8 / 8.6 / 24.7 % of the lap.
  * W2R-06 — a cross-recording reference whose racing line was refused (too far off, or the wrong
    SIZE) left no ring and said nothing, so "the reference loaded" and "the reference's line is
    untrustworthy" looked identical: the faint line silently reverted to the local best lap.

Run: python tests/test_map_chrome.py
"""
import math
import os
import sys
from types import SimpleNamespace

import numpy as np
import pyqtgraph as pg

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from PySide6.QtCore import QEvent, Qt  # noqa: E402
from PySide6.QtGui import QColor  # noqa: E402
from PySide6.QtWidgets import QApplication, QMessageBox  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from _synthetic import bare_session  # noqa: E402

from studio import map_view as _mv  # noqa: E402
from studio import theme  # noqa: E402
from studio.map_render import ELEVATION_LO_LABEL, rainbow_channel  # noqa: E402
from studio.map_view import CORNER_LEFT_COLOR, MapView, _segs_equal  # noqa: E402


def _session(n=240, y_amp=40.0, start_x=-200.0, speed=None):
    """A bare Session with the read surface MapView touches.

    The loop is deliberately WIDE and flat (y_amp ≪ x) so that in a letterbox map panel the
    aspect-locked fit is bound by x — which is what puts a start line at the trace's x extreme
    hard against the panel edge, the MAP-05 geometry. `start_x` places the start line's midpoint.
    Timing reads PROVISIONAL (no track_name, no confirmation), which is the state that shows the
    on-canvas cue at all."""
    t = np.arange(n) * 0.1
    xs = np.cos(np.linspace(0, 2 * math.pi, n)) * 200.0
    ys = np.sin(np.linspace(0, 2 * math.pi, n)) * y_amp
    sp = np.linspace(20.0, 60.0, n) if speed is None else np.asarray(speed, float)
    s = bare_session(best=0, valid=[0])
    s._best_cache = 0
    s.tx, s.ty, s.tt, s.tv = xs, ys, t, sp
    line = SimpleNamespace(first=SimpleNamespace(x=start_x - 10.0, y=0.0),
                           second=SimpleNamespace(x=start_x + 10.0, y=0.0))
    s.laps = SimpleNamespace(sectors=SimpleNamespace(start_line=line, sector_lines=[]))
    s.lap_trace_segments = lambda lid: [SimpleNamespace(xs=xs, ys=ys, measured=True)]
    s.lap_trace_xy = lambda lid: (xs, ys)
    s.lap_channels = lambda lid: {"t_telemetry_s": t, "x_m": xs, "y_m": ys, "speed_kmh": sp,
                                  "dist_m": np.linspace(0.0, 500.0, n)}
    s.delta = lambda ids, x_mode="distance": (0, {}, {})
    return s


def _sized_map(session, w=900, h=240):
    """A MapView with a REAL px size — the default quadrant's letterbox shape."""
    mv = MapView(session)
    mv.resize(w, h)
    mv.show()
    _APP.processEvents()
    _APP.processEvents()
    return mv


def _cue_span(mv):
    """(left, right) of the provisional caption and of the plot, in scene px."""
    lbl = mv._provisional_label
    assert lbl is not None, "this state is meant to show the provisional cue"
    box, view = lbl.sceneBoundingRect(), mv.plot.getViewBox().sceneBoundingRect()
    return (box.left(), box.right()), (view.left(), view.right())


# --------------------------------------------------------------- MAP-05: the cue fits
def test_provisional_cue_is_not_clipped_by_the_panel_edge():
    """MAP-05. A start line at either x extreme of the fitted view: the callout must be entirely
    inside the plot, whichever edge it is against. On the shipped code the caption is centred on
    the line, so ~half of it hangs off the canvas and the user reads "o set start/finish"."""
    for start_x, edge in ((-200.0, "left"), (200.0, "right")):
        mv = _sized_map(_session(start_x=start_x))
        (lo, hi), (vlo, vhi) = _cue_span(mv)
        assert lo >= vlo and hi <= vhi, (
            f"the provisional cue is clipped at the {edge} edge: caption {lo:.1f}..{hi:.1f} px "
            f"in a plot spanning {vlo:.1f}..{vhi:.1f} px")
        assert abs(mv._provisional_label.anchor.x() - 0.5) > 1e-3, \
            f"the {edge}-edge cue kept its centred anchor — nothing moved"
    print("test_provisional_cue_is_not_clipped_by_the_panel_edge OK")


def test_a_cue_with_room_keeps_its_centred_anchor():
    """The control: a start line in the middle of the map has room for a centred caption, so the
    clamp must leave it exactly where it was — no gratuitous asymmetry."""
    mv = _sized_map(_session(start_x=0.0))
    (lo, hi), (vlo, vhi) = _cue_span(mv)
    assert lo >= vlo and hi <= vhi
    assert abs(mv._provisional_label.anchor.x() - 0.5) < 1e-3, \
        "a cue with room on both sides was moved anyway"
    print("test_a_cue_with_room_keeps_its_centred_anchor OK")


def test_the_cue_re_fits_when_the_panel_is_reshaped():
    """The clamp is not a one-shot at build: dragging the splitter to a much narrower map re-runs
    it, because the same line is now much closer to the edge in px."""
    mv = _sized_map(_session(start_x=-200.0))
    mv.resize(320, 240)
    _APP.processEvents()
    _APP.processEvents()
    (lo, hi), (vlo, vhi) = _cue_span(mv)
    assert lo >= vlo and hi <= vhi, f"cue {lo:.1f}..{hi:.1f} outside plot {vlo:.1f}..{vhi:.1f}"
    print("test_the_cue_re_fits_when_the_panel_is_reshaped OK")


# --------------------------------------------------------------- MAP-10: no gradient, no ramp
def test_a_flat_speed_channel_reports_one_label_instead_of_a_fake_gradient():
    """MAP-10, at the pure-math seam: both ends rounding to the same number is not a gradient."""
    n = 6
    t, xs, ys = np.arange(n) * 0.1, np.linspace(0, 10, n), np.zeros(n)
    cum = np.linspace(0, 10, n)
    flat = np.full(n, 43.24)
    seg, lo, hi = rainbow_channel("speed", t, xs, ys, flat, cum, None, None)
    assert seg is None, "a flat channel must not paint a red→green ramp"
    assert hi == "", "an empty high label is what hides the colour strip"
    assert "43 km/h" in lo and "no gradient" in lo, lo
    # …and a channel with a real spread is untouched.
    seg, lo, hi = rainbow_channel("speed", t, xs, ys, np.linspace(30.0, 60.0, n), cum, None, None)
    assert seg is not None and lo == "30" and hi == "60 km/h", (lo, hi)
    print("test_a_flat_speed_channel_reports_one_label_instead_of_a_fake_gradient OK")


def test_the_map_hides_the_colour_ramp_when_there_is_no_gradient_to_label():
    """MAP-10 in the widget: the legend keeps ONE explanatory label and drops the strip — exactly
    what the Δ channel already does on the best lap. Measured before: a full ramp under '43' →
    '43 km/h'."""
    mv = _sized_map(_session(speed=np.full(240, 43.24)))
    mv.set_current_lap(0)
    mv.set_rainbow_mode("speed")
    _APP.processEvents()
    lg = mv._legend
    assert lg.isVisibleTo(mv), "the explanation must still be shown"
    assert not lg._strip.isVisibleTo(lg), "a colour ramp is painted for a channel with no gradient"
    assert lg.hi_label.text() == "" and "43" in lg.lo_label.text(), \
        (lg.lo_label.text(), lg.hi_label.text())
    assert lg.lo_label.text() != lg.hi_label.text(), "two ends labelled the same"
    print("test_the_map_hides_the_colour_ramp_when_there_is_no_gradient_to_label OK")


# --------------------------------------------------------------- MAP-09: relative elevation
def test_elevation_legend_is_relative_to_the_lap_not_an_absolute_altitude():
    """MAP-09. GPS altitude carries a drifting bias, so the same lap shape recorded 3 m 'higher'
    is the same lap: the legend must read identically. The colours are unchanged — this is what
    the two end labels claim about them."""
    n = 20
    t, xs, ys = np.arange(n) * 0.1, np.linspace(0, 10, n), np.zeros(n)
    cum = np.linspace(0, 10, n)
    # A curved climb (not a linear ramp): the segment means then sit clear of the bucket edges,
    # where a floor() is one ulp from flipping.
    profile = 10.0 + 30.0 * np.sin(np.linspace(0.0, math.pi / 2, n))
    seg, lo, hi = rainbow_channel("elevation", t, xs, ys, np.full(n, 50.0), cum, None, None,
                                  elevation=profile)
    assert lo == ELEVATION_LO_LABEL and hi == "+30 m", (lo, hi)
    assert "40 m" not in hi, "the absolute altitude is back in the legend"
    # The same shape, 3.2 m of GPS drift later (the measured cross-lap spread on the D24 fixture).
    seg2, lo2, hi2 = rainbow_channel("elevation", t, xs, ys, np.full(n, 50.0), cum, None, None,
                                     elevation=profile + 3.2)
    assert (lo2, hi2) == (lo, hi), (
        f"the same lap 3.2 m of GPS drift later labelled itself {lo2!r} → {hi2!r} "
        f"instead of {lo!r} → {hi!r}")
    assert seg2.tolist() == seg.tolist(), "the drift must not change the painted colours either"
    print("test_elevation_legend_is_relative_to_the_lap_not_an_absolute_altitude OK")


def test_a_flat_lap_reports_no_elevation_gradient():
    """MAP-10's other channel: a rise under half a metre is GPS noise, not relief."""
    n = 20
    t, xs, ys = np.arange(n) * 0.1, np.linspace(0, 10, n), np.zeros(n)
    cum = np.linspace(0, 10, n)
    seg, lo, hi = rainbow_channel("elevation", t, xs, ys, np.full(n, 50.0), cum, None, None,
                                  elevation=np.full(n, 81.0))
    assert seg is None and hi == "" and "no gradient" in lo, (seg, lo, hi)
    print("test_a_flat_lap_reports_no_elevation_gradient OK")


# ------------------------------------------------- Δ RATE: where the time is going RIGHT HERE
def _delta_session(grid, n=240):
    """`_session` with a real Δ-vs-best curve on the 400-grid, so the two Δ channels can paint."""
    s = _session(n=n)
    g = np.asarray(grid, float)
    x = np.linspace(0.0, 1.0, len(g))
    s.delta = lambda ids, x_mode="distance": (1, {}, {i: (x, g) for i in ids})
    return s


def test_the_map_can_paint_where_time_is_going_not_only_how_far_behind_you_are():
    """The cumulative Δ channel answers "how far behind am I by this point", which on a map is
    dominated by where you ALREADY were behind: this fixture is 2 s down for the whole lap and
    only its middle third is actually slow, and Δ paints the last two thirds identically red.

    The Δ RATE channel is that curve's slope. Same baseline, same alignment, same widget seam — it
    just paints the derivative, so the stretch where the driver is at pace reads neutral and the
    stretch where he is losing reads red, whatever the running total says."""
    g = np.linspace(0.0, 1.0, 400)
    # flat at +2 s -> loses 1.5 s across the middle third -> flat again at +3.5 s.
    grid = np.clip((g - 1 / 3) / (1 / 3), 0.0, 1.0) * 1.5 + 2.0
    mv = _sized_map(_delta_session(grid))
    mv.set_current_lap(0)

    mv.set_rainbow_mode("delta")
    _APP.processEvents()
    cum_lo, cum_hi = mv._legend.lo_label.text(), mv._legend.hi_label.text()
    assert cum_lo == "+3.50 s" and cum_hi == "+2.00 s", (cum_lo, cum_hi)

    mv.set_rainbow_mode("delta_rate")
    _APP.processEvents()
    lg = mv._legend
    assert lg.isVisibleTo(mv) and lg._strip.isVisibleTo(lg), "a painted rate needs its ramp"
    lo, hi = lg.lo_label.text(), lg.hi_label.text()
    # The unit is on the legend, in the s/s the channel is actually computed in, and the direction
    # is in words (the non-hue cue) rather than in a sign.
    assert "s/s" in lo and "s/s" in hi, (lo, hi)
    assert lo.startswith("losing") and hi.startswith("gaining"), (lo, hi)
    # The two Δ channels disagree about this lap, which is the entire reason both exist.
    assert (lo, hi) != (cum_lo, cum_hi)
    print("test_the_map_can_paint_where_time_is_going_not_only_how_far_behind_you_are OK")


def test_the_rate_channel_is_offered_next_to_the_cumulative_one_and_fits_its_control():
    """The channel is reachable (a labelled entry next to "Δ to best", not a blind cycle step),
    its dropdown documents what it means and states the smoothing window in the same breath — and
    its label FITS. The map header is width-budgeted (tests/test_charts_header_budget.py), and a
    combo whose new entry is wider than the box paints a centre-clipped fragment, so the entry is
    measured against the control's own font rather than assumed to fit."""
    from studio import map_render
    from studio.map_view import _RAINBOW_COMBO_LABELS, _RAINBOW_ORDER

    mv = _sized_map(_session())
    combo = mv.rainbow_combo
    modes = [combo.itemData(i) for i in range(combo.count())]
    assert modes == list(_RAINBOW_ORDER), modes
    assert modes.index("delta_rate") == modes.index("delta") + 1, modes
    # The new entry may not be the one that widens the control: measured, not eyeballed.
    fm = combo.fontMetrics()
    widest_before = max(fm.horizontalAdvance(_RAINBOW_COMBO_LABELS[m])
                        for m in _RAINBOW_ORDER if m != "delta_rate")
    need = fm.horizontalAdvance(_RAINBOW_COMBO_LABELS["delta_rate"])
    assert need <= widest_before, (
        f"'{_RAINBOW_COMBO_LABELS['delta_rate']}' needs {need}px, more than the {widest_before}px "
        "the widest existing channel label needs — it would widen the budgeted map header")
    tip = combo.toolTip()
    assert "Δ rate" in tip, "the new channel is undocumented in its own control"
    assert "CUMULATIVE" in tip, "the tooltip has to say what the OTHER Δ channel does differently"
    assert f"{map_render.RATE_WINDOW_S:.1f} s" in tip, (
        "the smoothing window is a property of the number on screen — state it")
    assert "s/s" not in tip or "per second" in tip, tip
    print("test_the_rate_channel_is_offered_next_to_the_cumulative_one_and_fits_its_control OK")


def test_the_rate_channel_says_nothing_rather_than_painting_noise():
    """The two informationless states reach the WIDGET as the hint shape (one label, no ramp), the
    same treatment the cumulative Δ gets on the best lap — not as a full-contrast rainbow of a
    per-lap scale applied to a flat channel."""
    mv = _sized_map(_delta_session(np.zeros(400)))
    mv.set_current_lap(0)
    before = mv._rainbow.rebuilds        # the map opens on the Speed channel, which does paint
    mv.set_rainbow_mode("delta_rate")
    _APP.processEvents()
    lg = mv._legend
    assert lg.isVisibleTo(mv) and not lg._strip.isVisibleTo(lg), "the best lap has no rate to paint"
    assert "best lap" in lg.lo_label.text() and lg.hi_label.text() == ""
    assert mv._rainbow.rebuilds == before, "a flat channel must fill no bucket items"
    # A Δ that creeps 0.06 s across the whole lap: real, but under the printable 0.01 s/s.
    mv2 = _sized_map(_delta_session(np.linspace(0.0, 0.06, 400)))
    mv2.set_current_lap(0)
    mv2.set_rainbow_mode("delta_rate")
    _APP.processEvents()
    assert not mv2._legend._strip.isVisibleTo(mv2._legend)
    assert "no gradient" in mv2._legend.lo_label.text(), mv2._legend.lo_label.text()
    print("test_the_rate_channel_says_nothing_rather_than_painting_noise OK")


def test_the_channel_dropdown_documents_elevation():
    """The dropdown's tooltip described Speed, Δ and Grip and said nothing at all about the fifth
    channel — including that its altitudes are only meaningful relative to the lap."""
    mv = _sized_map(_session())
    tip = mv.rainbow_combo.toolTip()
    assert "Elevation" in tip, "the Elevation channel is undocumented in its own control"
    assert "RELATIVE" in tip or "relative" in tip, tip
    print("test_the_channel_dropdown_documents_elevation OK")


# --------------------------------------------------------------- MAP-07: say what you did
def test_reset_sectors_says_what_it_did_and_names_the_way_back():
    """MAP-07. The click is allowed to be immediate — it is fully undoable — but not silent."""
    mv = _sized_map(_session())
    mv.add_sector_btn.click()
    mv.add_sector_btn.click()
    _APP.processEvents()
    assert len(mv._sectors) == 2
    raised = []
    for name in ("question", "warning", "information", "critical"):
        setattr(QMessageBox, name, lambda *a, _n=name, **k: raised.append(_n))
    try:
        mv.reset_sectors_btn.click()
        _APP.processEvents()
    finally:
        for name in ("question", "warning", "information", "critical"):
            delattr(QMessageBox, name)
    assert mv._sectors == [], "the reset must still clear the lines"
    assert raised == [], f"a confirmation dialog was added: {raised}"
    notice = getattr(mv, "_notice", None)
    assert notice is not None and notice.isVisibleTo(mv.widget), \
        "nothing on the map says the sector lines were cleared"
    text = notice.text()
    assert "2 sector lines cleared" in text, text
    assert "⌘Z" in text or "Undo" in text, f"the notice does not name the way back: {text!r}"
    # …and it is laid out over the plot, not left at an unsized default at the origin.
    g, host = notice.geometry(), mv.widget.rect()
    assert host.contains(g), f"the notice is outside the map: {g} in {host}"
    assert g.x() == 8 and g.y() == 8 and g.height() > 0, g
    print("test_reset_sectors_says_what_it_did_and_names_the_way_back OK")


def test_reset_with_no_sectors_says_so_instead_of_re_segmenting():
    """The empty case was a 74 ms no-op re-segmentation that pushed an undo entry and told the
    user nothing. Now it reports, and emits nothing."""
    mv = _sized_map(_session())
    emitted = []
    mv.timing_lines_changed.connect(lambda *a: emitted.append(a))
    mv.reset_sectors_btn.click()
    _APP.processEvents()
    assert emitted == [], "clearing zero sector lines re-segmented the session"
    assert "No sector lines to clear" in mv._notice.text(), mv._notice.text()
    print("test_reset_with_no_sectors_says_so_instead_of_re_segmenting OK")


def test_a_reference_whose_line_cannot_be_drawn_is_explained_not_silent():
    """QA-W2R-06's other half. When the cross-recording reference's spatial fit is refused (too
    far off, or — the new half — the wrong SIZE), `reference_overlay_xy()` is None and the map
    silently falls back to the local best-lap ghost: two different states that looked identical.
    The map now says which one it is, once, on the canvas the line is missing from."""
    s = _session()
    s.reference_overlay_xy = lambda: None
    s.reference_label = lambda: "recording 0059 · 3 chapters"
    mv = _sized_map(s)
    mv._refresh_best()
    _APP.processEvents()
    notice = mv._notice
    assert notice.isVisibleTo(mv.widget), \
        "a reference whose racing line cannot be drawn vanished without a word"
    text = notice.text()
    assert "recording 0059 · 3 chapters" in text, text
    assert "not drawn" in text and "size" in text, text
    assert "your own best lap" in text, f"the notice must say what the faint line IS: {text!r}"
    assert "lap table" in text or "charts" in text, \
        f"the notice must say the Δ side still works: {text!r}"
    # …and the plate is big enough to SHOW it. adjustSize() sizes a word-wrapped QLabel to its
    # one-line hint, which sliced this four-line notice through the middle (measured: 70 px of
    # plate for 5 wrapped lines) — the message was there and unreadable.
    need = notice.heightForWidth(notice.width())
    assert notice.height() >= need, \
        f"the notice plate is {notice.height()} px for {need} px of wrapped text — it clips"
    assert mv.widget.rect().contains(notice.geometry()), \
        f"the notice is outside the map: {notice.geometry()} in {mv.widget.rect()}"
    # Idempotent: the 30 Hz tick re-runs this path and must not re-post (the plate would never
    # time out). Hide it by hand and check nothing puts it back while the state is unchanged.
    notice.hide()
    for _ in range(3):
        mv.set_current_lap(0)
        mv.refresh_overlays()
    _APP.processEvents()
    assert not notice.isVisibleTo(mv.widget), "the notice re-posts on every tick"

    # A reference that DOES draw says nothing at all — no notice on the happy path.
    s2 = _session()
    ring = np.column_stack([np.cos(np.linspace(0, 2 * math.pi, 80)) * 200.0,
                            np.sin(np.linspace(0, 2 * math.pi, 80)) * 40.0])
    s2.reference_overlay_xy = lambda: ring
    s2.reference_label = lambda: "recording 0059 · 3 chapters"
    mv2 = _sized_map(s2)
    mv2._refresh_best()
    _APP.processEvents()
    assert not mv2._notice.isVisibleTo(mv2.widget), "a drawn reference must not post a notice"
    print("test_a_reference_whose_line_cannot_be_drawn_is_explained_not_silent OK")


def test_the_action_notice_never_reaches_the_share_card():
    """The notice is interaction chrome, like the Fit button: grab_clean must hide it."""
    mv = _sized_map(_session())
    mv.add_sector_btn.click()
    _APP.processEvents()
    assert mv._notice.isVisibleTo(mv.widget)
    with mv.grab_clean():
        assert not mv._notice.isVisibleTo(mv.widget), "the notice burned into the share image"
    assert mv._notice.isVisibleTo(mv.widget), "grab_clean must restore what it hid"
    print("test_the_action_notice_never_reaches_the_share_card OK")


def _accent_px(img, rect) -> int:
    """Pixels inside `rect` (scene px) painted in the provisional cue's accent ink."""
    from PySide6.QtCore import QRect
    want = QColor(theme.C.accent)
    box = rect.toAlignedRect().intersected(QRect(0, 0, img.width(), img.height()))
    n = 0
    for y in range(box.top(), box.bottom() + 1):
        for x in range(box.left(), box.right() + 1):
            c = img.pixelColor(x, y)
            if (abs(c.red() - want.red()) + abs(c.green() - want.green())
                    + abs(c.blue() - want.blue())) < 40:
                n += 1
    return n


def test_the_report_map_drops_the_drag_instruction_and_the_keys_for_what_it_hides():
    """QA w5: an exported report on a PROVISIONAL session carried the map's "drag to set
    start/finish · lap timing provisional" caption and its dashed line — an instruction to drag, in
    a document where nothing can be dragged — and its key still listed "Video position" for a
    marker the grab hides. The report's own Timing row and stamps say "provisional"; the picture
    no longer gives an order. Checked on the GRABBED IMAGE (the caption's accent ink in its own
    box), on the scene items, and on the key rows the report grab paints; all restored after."""
    from studio import app as app_mod
    mv = _sized_map(_session(start_x=0.0))
    label, line = mv._provisional_label, mv._provisional_line
    assert label is not None and label.isVisible() and line.isVisible(), "no provisional cue"
    box = label.sceneBoundingRect()
    live = mv.widget.grab().toImage()
    assert _accent_px(live, box) > 20, "the live caption is not where the test looks for it"
    seen = {}

    def grab_png(widget):
        assert widget is mv
        seen["img"] = mv.widget.grab().toImage()    # the canvas, in the scene's own px
        seen["items"] = (label.isVisible(), line.isVisible())
        seen["rows"] = [kind for kind, _label in mv._map_key._ROWS]
        seen["key"] = not mv._map_key.isHidden()
        return b"\x89PNG"
    owner = SimpleNamespace(exports=SimpleNamespace(grab_png=grab_png))
    assert app_mod.StudioWindow._grab_report_map_png(owner, mv) == b"\x89PNG"
    assert seen["items"] == (False, False), f"the cue reached the report: {seen['items']}"
    ink = _accent_px(seen["img"], box)
    assert ink == 0, f"{ink} px of the provisional caption's ink in the report's map"
    assert seen["key"], "the report lost its map key"
    assert "marker" not in seen["rows"] and "start" not in seen["rows"], seen["rows"]
    assert "corner" in seen["rows"], seen["rows"]
    # This stub session draws no brake glyph, so the key does not promise one.
    assert not mv._map_key.brake_glyphs and "brake" not in seen["rows"], seen["rows"]
    # ...and with brake glyphs on the map, their row stays.
    mv._map_key.brake_glyphs = [("t", "#ffffff", "#000000")]
    app_mod.StudioWindow._grab_report_map_png(owner, mv)
    assert "brake" in seen["rows"], seen["rows"]
    # The live map is untouched: the cue, its line and the key's own rows are back.
    assert label.isVisible() and line.isVisible()
    assert "_ROWS" not in mv._map_key.__dict__ and len(mv._map_key._ROWS) == 4
    print(f"test_the_report_map_drops_the_drag_instruction_and_the_keys_for_what_it_hides OK "
          f"(live caption {_accent_px(live, box)} px of ink, report 0)")


def test_the_report_map_key_keeps_its_title_and_loses_the_collapse_caret():
    """QA v0.13.0: the report's map key read "⌄ Map key" — a disclosure caret, in a still picture
    where a click opens nothing (and since #586 the plate is forced open, so it could only say
    "collapse"). The report's grab paints the title without the caret, on the title's own column;
    the live plate keeps its caret before and after. Checked on the key's own pixels: the caret
    cell's text_dim ink, and the title column's. On main the report key carried the caret."""
    from PySide6.QtCore import QRectF

    from studio import app as app_mod
    mv = _sized_map(_session())
    key = mv._map_key
    # The user's choice open; the plate itself may be folded on this wide loop (no corner of the
    # canvas is clear of it, MapView._place_key) — a document's key is open regardless, below.
    assert key._fits and not key.collapsed(), "the plate must be open for this check"
    folded_live = key.painted_collapsed()
    row = (_mv._LEGEND_PAD, _mv._LEGEND_PAD + _mv._LEGEND_ROW_H)
    caret_cell = QRectF(_mv._LEGEND_PAD, row[0], _mv._LEGEND_GLYPH_W, _mv._LEGEND_ROW_H)
    tx = _mv._LEGEND_PAD + _mv._LEGEND_GLYPH_W + _mv._LEGEND_GAP
    title_cell = QRectF(tx, row[0], 40, _mv._LEGEND_ROW_H)

    def ink(img, rect):
        """Pixels in `rect` (logical px) that differ from the plate under them (the cell's corner):
        the caret's and the title's glyphs, whatever their antialiasing."""
        dpr = img.devicePixelRatio()
        x0, y0 = int(rect.x() * dpr), int(rect.y() * dpr)
        x1, y1 = int(rect.right() * dpr), int(rect.bottom() * dpr)
        plate = img.pixelColor(x0, y0)
        n = 0
        for y in range(y0, min(y1, img.height())):
            for x in range(x0, min(x1, img.width())):
                c = img.pixelColor(x, y)
                n += (abs(c.red() - plate.red()) + abs(c.green() - plate.green())
                      + abs(c.blue() - plate.blue()) + abs(c.alpha() - plate.alpha())) > 60
        return n

    live = key.grab().toImage()
    assert ink(live, caret_cell) > 5, "the live plate's caret is not where the test looks"
    seen = {}

    def grab_png(widget):
        img = key.grab().toImage()
        seen["caret"], seen["title"] = ink(img, caret_cell), ink(img, title_cell)
        seen["open"] = not key.painted_collapsed()
        return b"\x89PNG"
    owner = SimpleNamespace(exports=SimpleNamespace(grab_png=grab_png))
    app_mod.StudioWindow._grab_report_map_png(owner, mv)
    assert seen["caret"] == 0, f"{seen['caret']} px of collapse caret in the report's map key"
    assert seen["title"] > 5, "the report's map key lost its title"
    assert seen["open"], "the report's map key is folded: a document's key says what each mark is"
    assert key.painted_collapsed() is folded_live, "the report grab changed the live plate's fold"
    assert key._document is False and ink(key.grab().toImage(), caret_cell) > 5, (
        "the live map key lost its caret after the report grab")
    print(f"test_the_report_map_key_keeps_its_title_and_loses_the_collapse_caret OK "
          f"(live caret {ink(live, caret_cell)} px, report 0)")


# --------------------------------------------------------------- MAP-11: even sectors
def test_three_add_sector_clicks_divide_the_lap_evenly():
    """MAP-11. Appending one line at a time can only bisect what is LEFT, so three clicks gave
    49.9 / 16.8 / 8.6 / 24.7 % of the lap — the third click carving an 8.6 % sliver. While the
    lines are still the app's own suggestions, the whole set is re-spaced instead."""
    mv = _sized_map(_session())
    for _ in range(3):
        mv.add_sector_btn.click()
        _APP.processEvents()
    got = [tl.seg() for tl in mv._sectors]
    assert len(got) == 3
    assert _segs_equal(got, mv.session.suggest_sectors(3)), \
        "three clicks did not leave an evenly-spaced set"
    # …and that set really is the quarters: each line sits at k/4 of the trace.
    xs, _ys = mv.session.lap_trace_xy(0)
    want = [mv.session._sector_seg_at(k / 4) for k in (1, 2, 3)]
    assert _segs_equal(got, want)
    print("test_three_add_sector_clicks_divide_the_lap_evenly OK")


def test_adding_a_sector_never_moves_a_line_the_user_placed():
    """The safety half of the same change: re-spacing is only for lines nobody has touched. Once
    a line is dragged, Add appends and leaves every existing line exactly where it was — the map
    must not silently undo a placement (which is MAP-07's concern, one click earlier)."""
    mv = _sized_map(_session())
    mv.add_sector_btn.click()
    mv.add_sector_btn.click()
    _APP.processEvents()
    dragged = mv._sectors[0]
    seg = dragged.seg()
    dragged.h1.setPos((seg.x1 + 37.0, seg.y1 + 11.0))     # the user drags one line
    dragged.h2.setPos((seg.x2 + 37.0, seg.y2 + 11.0))
    _APP.processEvents()
    placed = [tl.seg() for tl in mv._sectors]
    mv.add_sector_btn.click()
    _APP.processEvents()
    after = [tl.seg() for tl in mv._sectors]
    assert len(after) == 3, "the click must still add a line"
    assert _segs_equal(after[:2], placed), \
        "adding a sector moved lines the user had already placed"
    assert "left where you put them" in mv._notice.text(), mv._notice.text()
    print("test_adding_a_sector_never_moves_a_line_the_user_placed OK")


# ------------------------------------------------- W11-01: one glyph, one meaning, one key
def _scatters(mv):
    """Every populated ScatterPlotItem on the map plot as (symbol, brush hex, z)."""
    out = []
    for it in mv.plot.items:
        if isinstance(it, pg.ScatterPlotItem) and len(it.data):
            brush = it.opts.get("brush")
            colour = QColor(brush.color()).name().lower() if hasattr(brush, "color") else "?"
            out.append((it.opts.get("symbol"), colour, it.zValue()))
    return out


def _compare_map():
    """A map in the state two clicks reach: corner apexes drawn, and brake glyphs for TWO laps —
    the best lap (slot 0's hue) and a compare lap on identity slot 1, whose hue IS the corner-apex
    dots' hue (map_view.CORNER_LEFT_COLOR is theme.CHART_SERIES[1], and always has been)."""
    mv = _sized_map(_session())
    mv.set_corners([("C1", -150.0, 10.0, 1), ("C2", 150.0, -10.0, -1),
                    ("C3", 0.0, 38.0, 1)])
    brakes = [([(-100.0, 20.0, 0.4), (60.0, -20.0, 0.2)], theme.CHART_SERIES[0]),
              ([(-40.0, 30.0, 0.5), (120.0, 5.0, 0.3)], theme.CHART_SERIES[1])]
    mv.set_brake_markers(brakes)
    _APP.processEvents()
    return mv


def test_no_two_map_marker_classes_share_a_symbol_and_a_hue():
    """QA W11-01. #175 gave each identity slot its own glyph SHAPE so compare's laps stay apart with
    no colour vision — and handed slot 1 the circle. The map's corner-apex dot is a circle too, in
    map_view.CORNER_LEFT_COLOR, which *is* CHART_SERIES[1]: the same hex. Hue had never separated
    those two classes; shape was the only thing that did, and #175 spent it. Measured on the shipped
    plot, `('o', '#5bc8e0')` was drawn by two different marker classes at once — 8 corner apexes at
    z=5 and 11 of lap B's brake points at z=7.

    The contract is per PLOT, not per layer: two marks a user can see in one frame must differ in
    shape or in hue. Asserted on the live items, so it holds however the colours are plumbed."""
    mv = _compare_map()
    seen = [(sym, colour) for sym, colour, _z in _scatters(mv)]
    dupes = sorted({p for p in seen if seen.count(p) > 1})
    assert not dupes, (
        f"two marker classes on one map draw the identical glyph: {dupes} — of {_scatters(mv)}")
    # …and the reservation that keeps it that way is stated, not just currently true.
    assert not set(theme.SERIES_SYMBOL) & set(theme.RESERVED_SYMBOLS), (
        f"a lap glyph took a shape another marker class owns: "
        f"{set(theme.SERIES_SYMBOL) & set(theme.RESERVED_SYMBOLS)}")
    assert theme.series_symbol(CORNER_LEFT_COLOR) not in ("o",), (
        "the corner-apex hue is an identity hue, so its slot's glyph must not be the apex dot")
    mv.hide()
    mv.deleteLater()
    print("test_no_two_map_marker_classes_share_a_symbol_and_a_hue OK")


def test_the_map_key_draws_the_brake_glyphs_that_are_on_the_map():
    """QA W11-01, second half. The key promised a ▼ in `MARKER_COLOR` for "Brake point" — the VIDEO
    MARKER's coral, a colour no brake glyph is ever drawn in — and one fixed shape, while compare
    draws two glyphs in two shapes in two other hues. So the row described no lap on the canvas, and
    its "Corner apex" cyan dot was a picture of lap B's brake points instead.

    The key now takes its brake glyphs from the same argument the markers are built from."""
    mv = _compare_map()
    key = mv._map_key
    brake = QColor(theme.MAP_BRAKE_COLOR).name().upper()
    plate = QColor(_mv.BRAKE_HOLLOW_PLATE).name().upper()
    canvas = QColor(theme.C.canvas).name().upper()
    # cool/map-hero: one brake hue on the map; lap A filled, lap B hollow, shapes by slot.
    assert key.brake_glyphs == [(theme.series_symbol(theme.CHART_SERIES[0]), brake, canvas),
                                (theme.series_symbol(theme.CHART_SERIES[1]), plate, brake)], (
        f"the key's brake row says {key.brake_glyphs}, the map draws {_scatters(mv)}")
    on_map = {(sym, colour) for sym, colour, z in _scatters(mv) if z == 7.0}
    assert {(s, f.lower()) for s, f, _e in key.brake_glyphs} == on_map, (
        f"key {key.brake_glyphs} vs map {on_map}")
    # A single-lap map draws one glyph, and clearing the layer must not leave a stale pair behind.
    mv.set_brake_markers([([(0.0, 0.0, 0.3)], theme.CHART_SERIES[0])])
    assert len(key.brake_glyphs) == 1, key.brake_glyphs
    mv.set_brake_markers([])
    assert key.brake_glyphs == [], key.brake_glyphs
    mv.hide()
    mv.deleteLater()
    print("test_the_map_key_draws_the_brake_glyphs_that_are_on_the_map OK")


# ------------------------------------------- L1: the key describes BOTH timing lines, not one
def _glyph_cell_pixels(key, kind):
    """Every colour the key actually PAINTS inside one row's glyph cell, as hex -> count.

    Asked of the rendered plate rather than of the painter's source, because the row's whole job
    is to be a picture of what is on the canvas — see test_the_map_key_draws_the_brake_glyphs."""
    import studio.map_view as MV

    pix = key.grab()
    img = pix.toImage()
    dpr = pix.devicePixelRatio()
    row = [k for k, _label in key._ROWS].index(kind)
    top = MV._LEGEND_PAD + MV._LEGEND_ROW_H * (1 + row)
    seen: dict[str, int] = {}
    for py in range(top, top + MV._LEGEND_ROW_H):
        for px in range(MV._LEGEND_PAD, MV._LEGEND_PAD + MV._LEGEND_GLYPH_W):
            c = QColor(img.pixel(int(px * dpr), int(py * dpr))).name().lower()
            seen[c] = seen.get(c, 0) + 1
    return seen


def _nearest(seen, target):
    """The smallest RGB distance from any painted pixel to `target`. Distance, not an exact hex
    match: the glyphs are antialiased, so the pure token colour need never appear as a pixel."""
    t = QColor(target)
    best = 1e9
    for hexc in seen:
        q = QColor(hexc)
        d = ((q.red() - t.red()) ** 2 + (q.green() - t.green()) ** 2
             + (q.blue() - t.blue()) ** 2) ** 0.5
        best = min(best, d)
    return best


def test_the_map_key_paints_both_timing_line_colours_not_only_the_start_lines():
    """The key's one row reads "Drag = start / sector line" and painted a single START_COLOR
    crosshair — while the map draws start lines in START_COLOR (amber) and SECTOR lines in
    SECTOR_COLOR (grey). So the row named two things and was a picture of one of them.

    This is W11-01's defect, one row along: that row promised a brake glyph in a colour no brake
    glyph is ever drawn in. Measured on the shipped plate, the grey the map paints every sector
    line in was nowhere in the key's glyph cell (nearest painted pixel 145 units away in RGB),
    while the amber was 13 away. Asserted against the pens the plot is REALLY carrying, so the key
    cannot drift from the canvas however the colours are plumbed."""
    mv = _sized_map(_session())
    mv.add_sector_btn.click()
    mv.add_sector_btn.click()
    _APP.processEvents()
    assert len(mv._sectors) == 2, "this test needs sector lines on the canvas"

    # This file does NOT jail studio.prefs (tests/test_map_key.py does), so the plate's collapse
    # is whatever the developer last chose. Pin the expanded form: a collapsed plate paints no key
    # rows at all, and the cell sampling below would then read past the plate's own height and
    # "fail" on garbage instead of on the defect.
    key = mv._map_key
    key._collapsed = False
    key._fits = True
    # ...and this wide loop is under every corner of the canvas, which folds the plate on its own
    # (MapView._place_key); a user's click is what opens it for good, so stand in for that click.
    key._crowd_waived = True
    key._relayout()
    _APP.processEvents()
    assert not key.painted_collapsed() and key.height() == key.expanded_height(), (
        f"the key plate is not painting its rows (h={key.height()}, "
        f"collapsed={key.painted_collapsed()}) — the sampling below would be meaningless")

    painted = {QColor(mv._start.line.opts["pen"].color()).name().lower(): "start line"}
    for tl in mv._sectors:
        painted[QColor(tl.line.opts["pen"].color()).name().lower()] = "sector line"
    assert len(painted) == 2, (
        f"the map no longer draws start and sector lines in two different colours: {painted} — "
        "if that is deliberate, this row's premise is gone and the test should go with it")

    seen = _glyph_cell_pixels(key, "start")
    missing = {colour: round(_nearest(seen, colour), 1)
               for colour, what in painted.items() if _nearest(seen, colour) > 60.0}
    assert not missing, (
        f"the map key's 'Drag = start / sector line' row names both lines but paints only some of "
        f"them: {missing} (colour -> RGB distance to the nearest pixel the key actually paints). "
        f"The map draws {painted}; the key's glyph cell holds "
        f"{sorted(seen, key=seen.get, reverse=True)[:4]}")
    mv.hide()
    mv.deleteLater()
    print("test_the_map_key_paints_both_timing_line_colours_not_only_the_start_lines OK "
          f"— key paints both {sorted(painted)}")


def test_the_corner_locate_ring_is_not_the_colour_of_the_lap_line_it_rings():
    """The consistency/coaching panels' click-to-locate cue rings one corner's apex. It was drawn
    in C.accent — which is ALSO CURRENT_COLOR, the current lap's own line, and START_COLOR, the
    start/finish crosshair.

    A corner apex sits ON the current lap, so with the rainbow off (a supported mode) the cue was
    amber drawn on amber. Measured on the shipped canvas by sampling the ring's own stroke:
    #f5a623 ring over a #f5a623 line, contrast 1.00:1 — the locate cue was invisible against the
    one thing it is pointing at. Read off the live items, not the tokens."""
    mv = _sized_map(_session())
    mv.set_current_lap(0)
    mv.set_rainbow_mode("off")      # the mode in which the lap line IS the accent
    mv.set_corners([("C1", -150.0, 10.0, 1), ("C2", 150.0, -10.0, -1)])
    mv.highlight_corner(2)
    _APP.processEvents()

    ring = mv._corner_markers._highlight_item
    assert ring is not None, "highlight_corner drew no ring at all"
    ring_hex = QColor(ring.opts["pen"].color()).name().lower()
    lap_items = mv._current_overlay._items
    assert lap_items, "this test needs the current lap actually drawn"
    lap_hex = QColor(lap_items[0].opts["pen"].color()).name().lower()

    assert ring_hex != lap_hex, (
        f"the corner locate ring is drawn in {ring_hex}, the same colour as the current lap line "
        f"it rings ({lap_hex}) — contrast 1.00:1, so the cue vanishes into its own subject")
    from studio.map_view import START_COLOR

    assert ring_hex != QColor(START_COLOR).name().lower(), (
        f"the locate ring shares the start/finish crosshair's colour ({ring_hex}): two different "
        "marks on one map in one hue")
    mv.hide()
    mv.deleteLater()
    print("test_the_corner_locate_ring_is_not_the_colour_of_the_lap_line_it_rings OK "
          f"— ring {ring_hex} vs lap line {lap_hex}")


# ------------------------------------------- cool/map-hero: brake hue, resting chrome, the mark
def test_brake_glyphs_wear_a_colour_no_line_mode_paints():
    """The map's brake glyphs wore their LAP's colour, and the app hands the best lap
    theme.best_lap_colour() — the Speed ramp's own top bucket ("fast"; "throttle" under Pedal). So on
    the map's default view a brake point was the colour of flat-out. In both palettes, the glyph
    the app pushes for the best lap (and for any identity lap) must be none of the ramp's colours,
    neither of its ends and not the best-lap hue."""
    mv = _sized_map(_session())
    try:
        for pal in (theme.PALETTE_STANDARD, theme.PALETTE_COLORBLIND):
            theme.set_palette(pal)
            mv.refresh_palette()
            ramp = [QColor(c).name().lower() for c in theme.rainbow_colors()]
            forbidden = {*ramp, QColor(theme.best_lap_colour()).name().lower()}
            for lap_colour in (theme.best_lap_colour(), *theme.CHART_SERIES):
                mv.set_brake_markers([([(0.0, 0.0, 0.5), (50.0, 10.0, 0.2)], lap_colour)])
                fills = {colour for _s, colour, z in _scatters(mv) if z == 7.0}
                assert fills, "no brake glyph was drawn"
                assert not fills & forbidden, (
                    f"{pal}: a brake glyph pushed for lap colour {lap_colour} is filled "
                    f"{sorted(fills)} — a colour the line modes paint (ramp ends {ramp[0]} / "
                    f"{ramp[-1]}, best lap {theme.best_lap_colour()})")
    finally:
        theme.set_palette(theme.PALETTE_STANDARD)
        mv.refresh_palette()
        mv.hide()
        mv.deleteLater()
    print("test_brake_glyphs_wear_a_colour_no_line_mode_paints OK")


def _verified(s):
    s.track_name = "Test circuit"     # a Session handed a name with no stored geometry: verified
    return s


def _scene_of(mv, x, y):
    return mv.plot.getViewBox().mapViewToScene(pg.Point(x, y))


def test_timing_handles_rest_hidden_and_appear_near_the_pointer():
    """The resting map drew the start line as an amber segment between two orange crosshairs. Now
    the handles (and the start segment) rest hidden and appear when the pointer comes near a line —
    with the grab cursor — and a drag still moves the line exactly as before."""
    mv = _sized_map(_verified(_session(start_x=-200.0)))
    try:
        assert mv._provisional_line is None, "the fixture must be VERIFIED (no drag prompt)"
        st = mv._start
        assert not st.h1.isVisible() and not st.h2.isVisible() and not st.line.isVisible(), (
            "the start line's handles/segment are drawn on the resting map")
        assert st.h1.cursor().shape() == Qt.OpenHandCursor
        assert st.h1.scale == 11, "the handle's hit target changed size"   # TargetItem's `size`

        scene = mv.widget.scene()
        scene.sigMouseMoved.emit(_scene_of(mv, -200.0, 5.0))       # near the line
        assert st.h1.isVisible() and st.h2.isVisible() and st.line.isVisible(), (
            "hovering the start line did not reveal its handles")
        got = []
        mv.timing_lines_changed.connect(lambda start, sectors: got.append(start))
        st.h1.setPos(pg.Point(-210.0, -10.0))                      # the drag itself …
        st.h1.sigPositionChangeFinished.emit(st.h1)                # … and its release
        assert got and (round(got[-1].x1, 6), round(got[-1].y1, 6)) == (-210.0, -10.0), got
        assert mv._finish_mark.at is not None, "the moved line lost its mark"

        scene.sigMouseMoved.emit(_scene_of(mv, 150.0, 0.0))        # far from every line
        assert not st.h1.isVisible() and not st.line.isVisible(), "the handles never re-hid"

        # Leaving the canvas sends no move: the Leave itself must clear the hover reveal.
        scene.sigMouseMoved.emit(_scene_of(mv, -200.0, 5.0))
        assert st.h1.isVisible()
        QApplication.sendEvent(mv.widget.viewport(), QEvent(QEvent.Leave))
        assert not st.h1.isVisible() and not st.line.isVisible(), (
            "the pointer left the map and the handles stayed up")

        mv._add_sector()                                           # editing is relevant now
        assert all(tl.h1.isVisible() for tl in [mv._start, *mv._sectors]), (
            "after Add sector the new line's handles are hidden")
        assert mv._sectors[0].line.isVisible()
        # …for a while, on a running timer — not forever.
        assert mv._pin_timer.isActive() and mv._pin_timer.interval() == _mv.NOTICE_MS, (
            "Add sector pinned the handles up with no timer to take them down")
        mv._pin_timer.timeout.emit()
        mv._pin_timer.stop()
        assert not mv._sectors[0].h1.isVisible() and mv._sectors[0].line.isVisible(), (
            "the pin timer's timeout must re-hide the handles; a resting sector line keeps its "
            "segment (it has no other mark)")
    finally:
        mv.hide()
        mv.deleteLater()
    # A PROVISIONAL start line is asking to be dragged: its handles stay up at rest.
    mv = _sized_map(_session(start_x=-200.0))
    try:
        assert mv._provisional_line is not None
        assert mv._start.h1.isVisible(), "the provisional prompt hides the handles it asks for"
    finally:
        mv.hide()
        mv.deleteLater()
    print("test_timing_handles_rest_hidden_and_appear_near_the_pointer OK")


def _arrow_tip(mv):
    """The arrow's tip in SCREEN px relative to the mark's centre (y down), off the drawn path."""
    item = mv._finish_mark.item
    spots = item.points()
    assert len(spots) == 3, f"the mark is {len(spots)} spots, not backing + squares + arrow"
    path, size = spots[2].symbol(), spots[2].size()
    pts = [path.elementAt(i) for i in range(path.elementCount())]
    far = max(pts, key=lambda e: e.x * e.x + e.y * e.y)
    return far.x * size, far.y * size


def test_the_start_finish_mark_sits_on_the_crossing_and_points_the_way_the_laps_run():
    """A chequered mark where the start line crosses the track, and an arrow past it along the
    direction of travel — checked both ways round the same loop."""
    for reverse in (False, True):
        s = _verified(_session(start_x=-200.0))
        if reverse:
            s.tx, s.ty = s.tx[::-1].copy(), s.ty[::-1].copy()
        mv = _sized_map(s)
        try:
            at = mv._finish_mark.at
            assert at is not None, "no mark where the start line crosses the trace"
            x, y, ux, uy = at
            assert abs(x + 200.0) < 0.5 and abs(y) < 0.5, f"mark at ({x:.2f}, {y:.2f})"
            # The loop runs (cos, sin): at x = -200 it heads -y; reversed, +y.
            want = 1.0 if reverse else -1.0
            assert abs(ux) < 0.05 and abs(uy - want) < 0.05, (reverse, ux, uy)
            tx, ty = _arrow_tip(mv)
            # screen y is down: data -y (heading down the map) is screen +y
            assert ty * -want > 10.0 and abs(tx) < 2.0, (
                f"the arrow points ({tx:.1f}, {ty:.1f}) px, not along travel ({ux:.2f}, {uy:.2f})")
            assert mv._finish_mark.item.isVisible()
        finally:
            mv.hide()
            mv.deleteLater()
    print("test_the_start_finish_mark_sits_on_the_crossing_and_points_the_way_the_laps_run OK")


def test_the_live_marks_geometry_is_the_shared_one_the_card_and_hero_paint():
    """cool/share-card: the share card and the debrief hero paint the start/finish mark from
    `map_render.finish_mark_geometry`; the live map's pxMode symbols must be that same geometry
    (each symbol's path × its size is the shared polygon, point for point), so the three surfaces
    draw one mark. A private copy of the geometry in map_view would drift silently."""
    from studio import map_render
    s = _verified(_session(start_x=-200.0))
    mv = _sized_map(s)
    try:
        x, y, ux, uy = mv._finish_mark.at
        assert (x, y, ux, uy) == map_render.start_crossing(s.tx, s.ty, s.start_line)
        backing, squares, arrow, _reach = map_render.finish_mark_geometry(ux, uy)
        spots = mv._finish_mark.item.points()
        want = [[backing], squares, [arrow]]
        for spot, polys in zip(spots, want, strict=True):
            path, size = spot.symbol(), spot.size()
            got = [(path.elementAt(i).x * size, path.elementAt(i).y * size)
                   for i in range(path.elementCount())]
            flat = [pt for poly in polys for pt in [*poly, poly[0]]]   # each subpath closes
            assert len(got) == len(flat), (len(got), len(flat))
            for (gx, gy), (wx, wy) in zip(got, flat, strict=True):
                assert abs(gx - wx) < 1e-9 and abs(gy - wy) < 1e-9, ((gx, gy), (wx, wy))
    finally:
        mv.hide()
        mv.deleteLater()
    print("test_the_live_marks_geometry_is_the_shared_one_the_card_and_hero_paint OK")


def test_the_elevation_legend_says_it_is_gps_altitude_with_unmeasured_noise():
    """"lowest" → "+30 m" read like a surveyed relief. It is the GPS receiver's altitude, and its
    noise is not measured on the recording: the legend says both, and its tooltip cites the only
    figures the repo has (two other recordings)."""
    s = _session()
    s.lap_elevation_channel = lambda lid: 10.0 + 30.0 * np.sin(np.linspace(0.0, math.pi, 240))
    mv = _sized_map(s)
    try:
        mv.set_current_lap(0)
        mv.set_rainbow_mode("elevation")
        lg = mv._legend
        assert lg.isVisibleTo(mv), "the elevation legend is not shown"
        lo, hi = lg.lo_label.text(), lg.hi_label.text()
        assert "GPS altitude" in lo and ELEVATION_LO_LABEL in lo, lo
        assert hi.startswith("+30 m") and "noise not measured" in hi, hi
        assert "not measured" in lg.toolTip() and "2.40 m" in lg.toolTip(), lg.toolTip()
        mv.set_rainbow_mode("speed")
        assert "GPS altitude" not in mv._legend.lo_label.text() and not lg.toolTip(), (
            "the elevation wording leaked into another channel's legend")
    finally:
        mv.hide()
        mv.deleteLater()
    print("test_the_elevation_legend_says_it_is_gps_altitude_with_unmeasured_noise OK")


def test_a_narrow_map_keeps_the_legend_strip_and_moves_the_wording_to_the_tooltip():
    """The Elevation end labels are 107 and 141 px and never shrink, so a 380 px map squeezed the
    colour strip to 100 px. Below the width they need they fall back to a short pair, the strip
    keeps its share of the row, and the full wording stays in the tooltip."""
    s = _session()
    s.lap_elevation_channel = lambda lid: 10.0 + 30.0 * np.sin(np.linspace(0.0, math.pi, 240))
    mv = _sized_map(s, w=380, h=300)
    try:
        mv.set_current_lap(0)
        mv.set_rainbow_mode("elevation")
        _APP.processEvents()
        lg = mv._legend
        strip = lg._strip
        assert strip.width() >= 0.4 * lg.width(), (
            f"the colour strip got {strip.width()} of a {lg.width()} px legend row")
        for lab in (lg.lo_label, lg.hi_label):
            assert lab.width() >= lab.fontMetrics().horizontalAdvance(lab.text()), lab.text()
        assert "GPS altitude" not in lg.lo_label.text(), "the full label was kept and squeezed"
        assert "GPS" in lg.lo_label.text() and lg.hi_label.text().startswith("+30 m")
        assert "GPS altitude" in lg.toolTip() and "not measured" in lg.toolTip(), lg.toolTip()
        mv.resize(900, 300)                                  # room again: the full wording returns
        _APP.processEvents()
        _APP.processEvents()
        assert "GPS altitude" in lg.lo_label.text(), lg.lo_label.text()
    finally:
        mv.hide()
        mv.deleteLater()
    print("test_a_narrow_map_keeps_the_legend_strip_and_moves_the_wording_to_the_tooltip OK")


def _run_all():
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} MAP CHROME TESTS PASSED")


if __name__ == "__main__":
    _run_all()
