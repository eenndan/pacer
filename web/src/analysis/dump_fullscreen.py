"""WEB-155: what the desktop says over a video that fills the screen — fixtures/fullscreen.json, read by check.mjs (and,
for the accelerometer's dial, by gmeter_check.ts).

  lines   per valid lap of dump_report_html.py's sessions (its loads, edited recordings, sector lines and seeded stand-ins),
          at places of the lap: what `CentralView._push_live_lap` and `_update_diff_box` hand to
          `VideoView.set_live_lap` / `set_live_delta`, in km/h and in mph; between laps; and at rest on the best lap;
  passes  `CentralView._live_pass_line` for corners and sectors, looping and not;
  g       `Session.g_at_time` there (and on the committed two-chapter GoPro, whose lateral is the accelerometer's);
  dial    `gmeter_overlay.DialFilter` fed a seeded run (a lap change, a dead sample, pauses): its dot, number, trail,
          peaks and hull; `dial_geom`, `dial_to_screen` and the card's size at every width that matters.

Runs in UTC, jailed:
  QT_QPA_PLATFORM=offscreen PACER_APP_SUPPORT_JAIL=1 .pixi/envs/default/bin/python web/src/analysis/dump_fullscreen.py [out.json]
"""

import glob
import json
import os
import random
import sys
import tempfile
from types import MethodType, SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_report_html as rh  # noqa: E402  (puts the repo root on sys.path, asserts the jail)
from PySide6.QtCore import QRect  # noqa: E402

from studio import gmeter_overlay as go  # noqa: E402
from studio import theme  # noqa: E402
from studio._signal import PrintedGap  # noqa: E402
from studio.central_view import CentralView, _level_readout  # noqa: E402
from studio.player_pane import PlayerPane  # noqa: E402
from studio.session import Session  # noqa: E402
from studio.stats import sector_key  # noqa: E402
from studio.video_view import VideoView  # noqa: E402

FRACTIONS = (0.0031, 0.233, 0.617, 0.941)
FLAG_INSIDE_S = 5e-7   # inside timeline.LAP_END_INSIDE_S: the finished gap


def stand_for(session):
    """The real methods on a stand-in that holds the session and records what reaches the video."""
    said = SimpleNamespace(lap=None, delta=None)
    video = SimpleNamespace(_live_delta=None, live_readout_shown=lambda: False, _push_live_readout=lambda: None,
                            pane=SimpleNamespace(is_looping=lambda: said.loop))
    said.loop = False
    video.set_live_delta = MethodType(VideoView.set_live_delta, video)
    video.set_live_lap = lambda *a: setattr(said, "lap", a)
    label = SimpleNamespace(setToolTip=lambda _t: None, set_lap_prefix=lambda _t: None, setText=lambda _t: None, set_delta_colour=lambda _c: None)
    chip = SimpleNamespace(isChecked=lambda: True)
    donor, total = session.ideal_donor_lap_id(), session.ideal_total()   # _sync_ideal_readout's rule
    stand = SimpleNamespace(session=session, video=video, diff_box=label, ideal_readout_btn=chip, _speed_unit="kmh",
                            _ideal_state="none" if total is None else "one_lap" if donor is not None else "stitched",
                            _plots_baseline_kind=None, _comparing=lambda: False, _corner_readout=lambda _t: None,
                            _hero_rest_t=None, subject=None)
    stand.pass_subject = lambda: stand.subject
    stand._roll_diff = lambda lead, paint, _baseline: paint(lead)   # the roll ends on paint(lead)
    for name in ("_update_diff_box", "_set_diff_text", "_hero_delta_time", "_push_live_lap", "_live_pass_line", "_ideal_clamp_note", "_ideal_unavailable"):
        setattr(stand, name, MethodType(getattr(CentralView, name), stand))
    return stand, said


def tone_of(colour):
    return {None: 0, theme.delta_colour(-1.0): -1, theme.delta_colour(1.0): 1}[colour]


def case(session, _names, _tokens, synthetic=False):
    laps = list(session.valid_lap_ids())
    if not laps:
        return None
    stand, said = stand_for(session)

    def at(t, lap):
        i = session.index_at_time(t)
        tails = []
        for unit in ("kmh", "mph"):
            stand._speed_unit = unit
            stand._update_diff_box(t, None if i is None else float(session.tv[i]), lap)
            delta, colour, tail = stand.video._live_delta
            tails.append(tail)
        stand._push_live_lap(t, lap)
        return [said.lap[0], delta, tone_of(colour), *tails]
    rows = []
    for lap in laps:
        lo, hi = session.lap_window(lap)
        for off in [f * (hi - lo) for f in FRACTIONS] + [hi - lo - FLAG_INSIDE_S]:
            t = lo + off
            assert session.lap_at_time(t) == lap
            g = session.g_at_time(t)
            row = [lap + 1, off, at(t, lap), None if g is None else [g[0], g[1]]]
            was, stand._ideal_state = stand._ideal_state, "one_lap"   # no ideal to lead with: the gap to the best lap
            rows.append([*row, at(t, lap)[1:3]])
            stand._ideal_state = was
    best = session.best_lap_id()
    rest = None
    if best is not None:
        t = session.lap_window(best)[0] + 0.01
        stand._hero_rest_t = t
        rest = [best + 1, at(t, best)]
        stand._hero_rest_t = None
        # the only valid lap, against nothing: no gap at all
        alone, _said = stand_for(rh.dt._Proxy(session, has_delta_baseline=lambda: False, ideal_donor_lap_id=lambda: best))
        alone._update_diff_box(t, 0.0, best)
        rest.append(alone.video._live_delta[0])
    before = session.lap_window(laps[0])[0] - 1.0
    none = at(before, None) if session.lap_at_time(before) is None else None
    passes = []
    keys = [c.cid for c in session.corners.corner_list()]
    n = session.effective_sector_count()
    sectors = [sector_key(c) for c in range(n + 1)] if n else []
    for lap in laps[:3]:
        for cid in keys + sectors:
            stand.subject = (lap, cid, f"C{cid}" if cid in keys else f"S{sectors.index(cid) + 1}")
            stand._pass_line_cache = None
            said.loop = not said.loop
            passes.append([lap + 1, cid, said.loop, stand._live_pass_line()])
    return {"dim": bool(said.lap[1]), "rows": rows, "rest": rest, "none": none, "passes": passes}


def runs():
    """[ideal, value, printed ms or null, flagged, text, tone]: the two formatters through the hero's level rule."""
    out = []
    values = [None, 0.0, 0.004, -0.005, 0.0051, -0.0051, 0.0649, 0.065, -0.0651, 0.07, -0.0699, 0.0751, -0.31, 1.205, -12.3449, 61.0]
    gaps = [0, 4, 5, -5, 64, 65, -65, 69, 70, -314, 315, -1195, 61005]
    for v, ms in [(v, None) for v in values] + [(g / 1000, g) for g in gaps]:
        d = v if ms is None else PrintedGap.of_ms(ms)
        for flagged in (False, True):
            text, colour = _level_readout(f"{theme.format_delta_run(d)}     x", theme.delta_colour(d), d, flagged)
            out.append([0, v, ms, flagged, "Δbest" + text.split("     ")[0][1:], tone_of(colour)])
            text, colour = theme.format_ideal_readout(d, None, None)
            text, colour = _level_readout(text, colour, d, flagged)
            out.append([1, v, ms, flagged, text.split("     ")[0], tone_of(colour)])
    return out


def dial():
    rng = random.Random(155)
    f, feed, want = go.DialFilter(), [], []
    x = y = 0.0
    for k in range(420):
        x, y = 0.93 * x + rng.gauss(0, 0.22), 0.93 * y + rng.gauss(0, 0.2)
        lap = None if k < 4 else 3 if k < 300 else None if k < 306 else 4
        g = None if k == 120 else [round(x, 6), round(y, 6)]
        settle = k in (60, 61, 200, 340)
        f.set_lap(lap)
        f.set_g(None if g is None else (g[0], g[1], 0.0), settle=settle)
        feed.append([lap, g, settle])
        if k % 35 == 0 or k in (120, 121, 299, 306, 419):
            st = f.snapshot()
            hull = go._convex_hull(st.hull_pts)
            want.append([k, st.fx, st.fy, st.have, go.readout_text(st), st.trail, [st.peak_right, st.peak_left, st.peak_back, st.peak_fwd], hull])
    sizes = []
    for w in (320, 360, 500, 640, 667, 844, 1000, 1280, 1920, 2560):
        pane = SimpleNamespace(video=SimpleNamespace(width=lambda w=w: w, height=lambda w=w: w * 9 // 16, mapToGlobal=lambda p: p),
                               _video_is_on_screen=lambda: True, gmeter=SimpleNamespace(minimumWidth=lambda: 120, minimumHeight=lambda: 140))
        r = card(pane)
        cx, cy, rad = go.dial_geom(*r)
        pts = [[gx, gy, *go.dial_to_screen(0.0, 0.0, rad, gx, gy)] for gx, gy in ((0.4, -0.9), (-1.2, 0.1), (2.0, -1.5), (0.0, 0.0))]
        sizes.append([w, *r, cx, cy, rad, pts])
    return {"feed": feed, "want": want, "sizes": sizes}


def card(pane):
    r = PlayerPane._gmeter_target_rect(pane)
    assert isinstance(r, QRect), r
    return r.width(), r.height()


def accl():
    """The committed two-chapter GoPro: [offset into the trace, lateral, longitudinal]."""
    s = Session.load(sorted(glob.glob(os.path.join(HERE, "..", "demux", "fixtures", "*.MP4"))))
    assert s._gmeter.source == "accl"
    lo, hi = float(s.tt[0]), float(s.tt[-1])
    out = []
    for k in range(60):
        off = (hi - lo) * (k + 0.37) / 60
        out.append([off, *s.g_at_time(lo + off)[:2]])
    return out


def main(out_path):
    rh.page = case
    rh.COACH = []   # its rankings reach none of this
    with tempfile.TemporaryDirectory(prefix="pacer-web-fullscreen-") as tmp:
        rh.main(os.path.join(tmp, "all.json"))
        with open(os.path.join(tmp, "all.json"), encoding="utf-8") as f:
            got = json.load(f)
    wants = {**{k: v["want"] for k, v in got["sessions"].items()}, **{k: v["want"] for k, v in got["recordings"].items()},
             **{f'seeded "{c["name"]}"': c["want"] for c in got["seeded"]}, **{f'sectors "{c["name"]}"': c["want"] for c in got["sectors"]}}
    out = {"generator": "web/src/analysis/dump_fullscreen.py", "sessions": wants, "runs": runs(), "dial": dial(), "accl": accl()}

    def short(v):   # 1e-9 g and seconds are far inside the checks' tolerances
        return round(v, 9) if isinstance(v, float) else [short(x) for x in v] if isinstance(v, (list, tuple)) else {k: short(x) for k, x in v.items()} if isinstance(v, dict) else v
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(short(out), f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {sum(len(w['rows']) for w in wants.values() if w)} places, "
          f"{sum(len(w['passes']) for w in wants.values() if w)} passes")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "fullscreen.json"))
