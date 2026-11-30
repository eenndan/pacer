"""The speed chart's y-range is the traces', never the legend's (cool/speed-axis-keeps-the-data).

WHY. The speed legend is an opaque plate inside the plot, placed per refresh and per resize in the
first corner clear of the trace, else in the corner needing the least headroom added to the frozen
y-range (`plots_view.place_legend`). That headroom is (data − r·edge) / (1 − r) for a plate
covering a share r of the plot height, so it grows without bound as r nears 1 — and r nears 1
whenever the chart is short: at the window's 1069x546 minimum, or with the map/charts splitter
dragged down at any size. Measured on the demo before this change: a 2-lap compare at the minimum
read −677 to 103 km/h (the 43–103 km/h traces in about 8 of 114 px), the same compare at 1280x800
with the charts dragged short −589 to 103, and the single best lap at the minimum 3.8 to 101 km/h.

THE RULE NOW. A corner is a candidate only if clearing the plate there adds at most
LEGEND_MAX_HEADROOM (0.4) of the data's own span, and never pushes the axis below zero. When no
corner qualifies the y-range stays the data's own and the plate overlaps the trace at the corner
covering the fewest samples. It is not hidden: no other surface maps a hue or dash to a lap or
names the gain shading. The sizes the app is tuned at need at most 0.14 of the span on the demo, so
their placement and range are unchanged (pinned below on the real window); the four-corner trace of
test_fits_his_screen needs 0.26 and keeps its clear plate.

Run: QT_QPA_PLATFORM=offscreen python tests/test_speed_axis_keeps_the_data.py
"""
import os
import sys
import tempfile

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")

from test_debrief_landing import _fresh_app_support, _open, _settle  # noqa: E402

from studio import plots_view, sidecar  # noqa: E402
from studio.plots_view import LEGEND_CORNERS, LEGEND_MAX_HEADROOM, place_legend  # noqa: E402

# A lap-shaped trace that crosses every corner of the plot: 44–101 km/h, the demo's own span.
_XS = np.linspace(0.0, 960.0, 400)
_YS = 72.5 + 28.5 * np.sin(_XS / 960.0 * 14 * np.pi)
_FIT = (44.0, 101.0)
_PLATE = (175.0, 41.0)          # a 1-lap plate, px
_WIDTH = 480.0


def _bounded(rng, fit=_FIT, floor=0.0):
    lo, hi = rng
    span = fit[1] - fit[0]
    assert lo <= fit[0] + 1e-9 and hi >= fit[1] - 1e-9, f"{rng} cuts the data's own range {fit}"
    assert (hi - lo) <= span * (1 + LEGEND_MAX_HEADROOM) + 1e-6, (
        f"{rng} is {(hi - lo) / span:.2f}x the data's span; the cap is {1 + LEGEND_MAX_HEADROOM}")
    assert lo >= min(floor, fit[0]) - 1e-9, f"{rng}: a negative-speed axis"


def test_the_legend_never_widens_the_axis_past_the_cap_at_any_plot_height():
    """The plate's share r of the plot height from 0.1 to past 1 (the plot shrinking under a fixed
    plate): the range always holds the data, never exceeds its span by more than the cap and never
    goes below zero. On the unfixed arithmetic r = 0.94 alone asked 11.9x the span."""
    clear = plots_view.LEGEND_CLEAR_PX
    shares = (0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1.0, 1.2)
    widened = 0
    for r in shares:
        height = (8 + _PLATE[1] + clear) / r
        k, rng, _offset = place_legend(_XS, _YS, (0.0, 960.0), _FIT, (_WIDTH, height), _PLATE,
                                       floor=0.0)
        _bounded(rng)
        widened += rng != _FIT
    assert widened, "the fixture never needed headroom: it does not exercise the bound"
    print(f"test_the_legend_never_widens_the_axis_past_the_cap_at_any_plot_height OK "
          f"({widened} of {len(shares)} heights widened)")


def test_a_bottom_corner_never_takes_the_axis_below_zero():
    """A slow hairpin (8 km/h) under the bottom corners: clearing it from below would cost a
    negative axis, so the plate goes to a top corner or yields — the axis stays at or above 0."""
    ys = _YS.copy()
    ys[(_XS > 880)] = 8.0          # under bottom-right
    ys[(_XS < 80)] = 8.0           # under bottom-left
    fit = (8.0, 101.0)
    for height in (500.0, 260.0, 160.0):
        _k, rng, _o = place_legend(_XS, ys, (0.0, 960.0), fit, (_WIDTH, height), _PLATE, floor=0.0)
        _bounded(rng, fit)
    print("test_a_bottom_corner_never_takes_the_axis_below_zero OK")


def test_a_yielding_legend_keeps_the_data_range_and_sits_where_it_covers_least():
    """No corner can be cleared within the cap: the range is the data's own, and the plate goes to
    the corner covering the fewest samples — here bottom-left, under ONE slow corner, against
    bottom-right's three and the top corners' flat-out trace."""
    xs = np.linspace(0.0, 960.0, 400)
    ys = np.full_like(xs, 100.0)
    for centre in (120.0, 780.0, 850.0, 920.0):
        ys -= 55.0 * np.exp(-((xs - centre) / 12.0) ** 2)
    fit = (float(ys.min()), float(ys.max()))
    k, rng, _offset = place_legend(xs, ys, (0.0, 960.0), fit, (_WIDTH, 120.0), _PLATE, floor=0.0)
    assert rng == fit, f"a yielding legend widened the axis to {rng}"
    assert LEGEND_CORNERS[k][1] == (0, 1), f"corner {k}: expected bottom-left, the least covered"
    print("test_a_yielding_legend_keeps_the_data_range_and_sits_where_it_covers_least OK")


def test_the_real_window_at_its_minimum_keeps_the_speed_axis_on_the_traces():
    """The demo in the real window. At 1069x546 in a compare — the discovery case, −677 to 103 km/h
    on the unfixed tree — the axis is the traces' own; and at the two sizes the chart is tuned at,
    single and compare, the plate keeps its corner (bottom-right) and the range keeps its headroom
    (none, except the compare at 1280x800, which needs a little and still takes it)."""
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    with tempfile.TemporaryDirectory(prefix="speed_axis_") as folder, _fresh_app_support():
        path = os.path.join(folder, "demo", "GX019001.MP4")
        md.make(path, render=False)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            _open(win, path)
            v = win.view
            if v.is_debrief():                  # the demo lands on its debrief: back to the grid
                v._end_debrief(True)
            if v._maximized_panel is not None:
                v._toggle_panel_maximized(v._maximized_panel)
            pv = v.plots
            vb = pv.p_speed.getViewBox()

            def state(w, h):
                win.resize(w, h)
                _settle(0.4)
                fit = pv._fit_y_range
                lo, hi = vb.viewRange()[1]
                return fit, (lo, hi), pv._legend_corner

            tuned = {}
            for w, h in ((1440, 900), (1280, 800)):
                tuned[("single", w)] = state(w, h)
            v.video.compare_btn.click()
            _settle(0.5)
            assert v.compare.active, "setup: the compare did not open"
            fit_min, rng_min, _corner = state(1069, 546)
            _bounded(rng_min, fit_min)
            for w, h in ((1280, 800), (1440, 900)):
                tuned[("compare", w)] = state(w, h)
        finally:
            sidecar.save = saved
            win.close()
            win.deleteLater()
            _settle(0.1)
    for (mode, w), (fit, rng, corner) in tuned.items():
        assert corner == 2, f"{mode} at {w}: the plate moved to corner {corner}"
        _bounded(rng, fit)
        if (mode, w) == ("compare", 1280):
            assert rng[0] < fit[0] and rng[1] == fit[1], f"{mode} at {w}: lost its headroom {rng}"
        else:
            assert rng == fit, f"{mode} at {w}: headroom appeared {rng} over {fit}"
    print(f"test_the_real_window_at_its_minimum_keeps_the_speed_axis_on_the_traces OK "
          f"(compare at the minimum {rng_min[0]:.1f}–{rng_min[1]:.1f} km/h)")


if __name__ == "__main__":
    test_the_legend_never_widens_the_axis_past_the_cap_at_any_plot_height()
    test_a_bottom_corner_never_takes_the_axis_below_zero()
    test_a_yielding_legend_keeps_the_data_range_and_sits_where_it_covers_least()
    test_the_real_window_at_its_minimum_keeps_the_speed_axis_on_the_traces()
    print("\nAll speed-axis tests passed.")
