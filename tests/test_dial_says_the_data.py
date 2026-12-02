"""The g-meter's number is the stated quantity at the playhead, and the rotation log says the card's word.

WHY THIS FILE EXISTS. Two surfaces said something the data underneath did not.

  A. THE DIAL. Its number is the radius of its dot: total g (lateral and longitudinal combined),
     through a per-tick low-pass (`DialFilter`, α 0.3 at ~30 Hz, ~0.1 s). The low-pass is per
     FEED, and a paused playhead gets one feed — so a dial sought within a lap, or switched on
     there, kept 70 % of wherever it was before (on a synthetic lap: "1.0 g" over a playhead at
     0.6 g, "0.5 g" over 1.56 g), and a dial paused after playing kept the low-pass of the last
     ~0.1 s (0.42.0's release QA read "1.4 g" over a series at 1.64 g; the clean synthetic lap
     differs by up to 0.37 g at a corner entry). Paused, the dial now SETTLES on the playhead's
     sample; playing, it is the low-pass it always was (the exporter's burned dial is unchanged),
     and the g-meter toggle's tooltip says what the number is.
  B. THE ROTATION LOG LINE. Since 0.42.0 DATA TRUST says "gyro agrees, path off" when the GPS
     path's printed closed-lap error is past ±10 %, while the load log (`pacer.log`, what the crash
     dialog points to) still bracketed `[AGREE]`. The judgement is `RotationCheck.path_out` now,
     read by the card (whose hover now names the row's word too) and by `RotationCheck.summary()`
     (the line `Session.load` logs), so the three can never disagree. `ok` and every figure are
     unchanged.

A runs on the real CentralView over the two-lap stadium synthetic with the inert media stand-in
(the state "paused at t, no further tick" is exact there; playing is the view's own `is_playing`
turned on). B runs on stand-in checks at the printed boundary (path 1.1004 prints 10.0 %, inside;
1.1006 prints 10.1 %, out) and on one real `Session.load` of a path-off synthetic.

Run: QT_QPA_PLATFORM=offscreen python tests/test_dial_says_the_data.py
"""
import math
import os
import re
import sys
from types import SimpleNamespace

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(_HERE))
sys.path.insert(0, _HERE)

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from PySide6.QtWidgets import QMainWindow  # noqa: E402

from studio import data_quality as dq  # noqa: E402
from studio import gmeter_overlay, rotation  # noqa: E402
from studio.stats_trust import TrustSection  # noqa: E402

ROT = "Rotation cross-check"


# ------------------------------------------------------------------------------- A. the dial
def _reads(overlay, s, t, tag):
    """The dial at rest on telemetry time `t`: its dot IS the playhead's g and its number that
    g's |g| at one decimal."""
    st = overlay._dial_state()
    g = s.g_at_time(t)
    assert abs(st.fx - g[0]) < 1e-9 and abs(st.fy - g[1]) < 1e-9, (
        f"{tag}: the dial reads {gmeter_overlay.readout_text(st)} at ({st.fx:+.3f}, {st.fy:+.3f}); "
        f"the playhead's g is ({g[0]:+.3f}, {g[1]:+.3f}), |g| {g[2]:.3f}")
    assert gmeter_overlay.readout_text(st) == f"{math.hypot(g[0], g[1]):.1f} g", tag
    return g


class _Dial:
    """The real CentralView in a window, the g-meter on, closed on exit (one window at a time)."""

    def __enter__(self):
        from test_central_view_realqt import _real_central_view, _seek
        self.seek = lambda t: _seek(self.view, t)
        self.view, self.s, self.t0, _t1 = _real_central_view()
        self.win = QMainWindow()
        self.win.setCentralWidget(self.view)
        self.win.resize(1200, 800)
        self.win.show()
        _APP.processEvents()
        self.overlay = self.view.video.pane.gmeter
        return self

    def contrast(self):
        """Two instants of ONE lap whose |g| differ most, so a blend of the two cannot pass."""
        g = self.s.g_at_time
        cand = [float(self.t0[int(len(self.t0) * f)]) for f in (0.15, 0.3, 0.45, 0.6, 0.75, 0.9)]
        ta, tb = max(((a, b) for a in cand for b in cand),
                     key=lambda p: abs(g(p[0])[2] - g(p[1])[2]))
        assert abs(g(ta)[2] - g(tb)[2]) > 0.3, "no contrast to test on"
        return ta, tb

    def __exit__(self, *exc):
        self.view.video.__dict__.pop("is_playing", None)
        self.win.hide()
        self.win.deleteLater()
        _APP.processEvents()


def test_a_a_paused_seek_reads_the_playheads_g():
    with _Dial() as d:
        ta, tb = d.contrast()
        d.seek(ta)
        d.view.video.gmeter_btn.click()                  # on, paused
        _APP.processEvents()
        _reads(d.overlay, d.s, ta, f"switched on paused at {ta:.2f} s")
        d.seek(tb)                                       # a paused seek inside the same lap
        _reads(d.overlay, d.s, tb, f"paused, sought {ta:.2f} -> {tb:.2f} s in one lap")
    print("test_a_a_paused_seek_reads_the_playheads_g OK")


def test_a_playing_is_the_low_pass_and_a_pause_settles_it():
    with _Dial() as d:
        # Start where |g| moves most over the six ticks (a corner entry), so the low-pass lags.
        g_of = d.s.g_at_time
        tb = max((float(t) for t in d.t0[:-30:max(1, len(d.t0) // 60)]),
                 key=lambda t: abs(g_of(t + 0.2)[2] - g_of(t)[2]))
        d.view.video.is_playing = lambda: True
        d.seek(tb)
        d.view.video.gmeter_btn.click()                  # on, playing: seeded on its first sample
        _APP.processEvents()
        fx, fy = d.s.g_at_time(tb)[:2]
        t = tb
        for _ in range(6):                               # the dot is the stated low-pass, per tick
            t += 1.0 / 30.0
            d.seek(t)
            g = d.s.g_at_time(t)
            fx += gmeter_overlay._DOT_EMA_ALPHA * (g[0] - fx)
            fy += gmeter_overlay._DOT_EMA_ALPHA * (g[1] - fy)
            st = d.overlay._dial_state()
            assert abs(st.fx - fx) < 1e-9 and abs(st.fy - fy) < 1e-9, f"playing at {t:.2f} s"
            assert gmeter_overlay.readout_text(st) == f"{math.hypot(fx, fy):.1f} g"
        g = d.s.g_at_time(t)
        assert abs(math.hypot(fx, fy) - g[2]) > 0.01, "the low-pass equals the sample: no test"
        d.view.video.is_playing = lambda: False          # paused where it stands …
        d.view.tick()                                    # … and the next tick settles it
        _reads(d.overlay, d.s, t, f"paused after playing, at {t:.2f} s")
    print("test_a_playing_is_the_low_pass_and_a_pause_settles_it OK")


def test_a_the_toggle_says_what_the_number_is():
    tip = gmeter_overlay.source_sentence("accl", "gps")  # the g-meter toggle's tooltip body
    for words in ("distance from the centre", "cornering and braking or acceleration combined",
                  "smoothed over about 0.1 s while the video plays", "when paused"):
        assert words in tip, f"the toggle does not say {words!r}: {tip!r}"
    print("test_a_the_toggle_says_what_the_number_is OK")


# --------------------------------------------------------------------- B. the rotation line
def _check(gyro, path):
    """A stand-in RotationCheck: `ok` by the app's own rule on the gyro's closed-lap ratio."""
    return rotation.RotationCheck(
        n=4000, corr=0.9, gain=1.0, corner_n=900, corner_corr=0.9, corner_gain=1.0,
        straight_n=900, straight_rms_gyro=0.05, straight_rms_path=0.05, straight_mean_gyro=0.0,
        loop_n=4, loop_ratio_gyro=gyro, loop_ratio_path=path,
        ok=rotation._LOOP_MIN <= abs(gyro) <= rotation._LOOP_MAX)


def _card_session(rot):
    return SimpleNamespace(
        valid_lap_ids=lambda: [0, 1], excluded_lap_ids=lambda: [], timing_verified=True,
        track_name="Test Circuit", timing_quality=dq.TimingQuality(), has_gmeter=False,
        quality_timeline=dq.empty_timeline(), lap_quality=lambda lid: None,
        gmeter_cross=lambda: None, dropout_lap_ids=lambda: set(), rotation_cross=lambda: rot,
        rotation_device=lambda: None)


def _bracket(line):
    m = re.search(r"rotation cross-check \[([^\]]+)\]", line)
    return m.group(1) if m else None


def _word(card_word):
    """The card's verdict as the log brackets it: upper case, the verb without its "s"."""
    return card_word.upper().removesuffix("S")


def test_b_the_log_and_the_hover_say_the_cards_word():
    cases = {   # name: (gyro, path, the card's word)
        "clean": (1.003, 1.004, "agrees"),
        "path printed 10.0 %, inside": (1.003, 1.1004, "agrees"),
        "path printed 10.1 %, off": (1.003, 1.1006, "gyro agrees, path off"),
        "gyro out": (1.2, 1.004, "DISAGREES"),
    }
    for name, (gyro, path, word) in cases.items():
        rot = _check(gyro, path)
        sec = TrustSection()
        sec.refresh(_card_session(rot))
        card = {t: v.words for (t, _val, _c), v in
                zip(sec.card.rows(), sec.card.verdicts(), strict=True) if v is not None}
        assert card[ROT] == word, (name, card[ROT])
        log = _bracket(rot.summary())
        m = re.search(r"Rotation, measured \(([^)]+)\):", sec.card.toolTip())
        hover = m.group(1) if m else None
        assert log == _word(word), f"{name}: the card says {word!r}, the log [{log}]"
        assert hover == word, f"{name}: the hover says {hover!r}, the card {word!r}"
        print(f"  {name}: card {word!r} · log [{log}] · hover {hover!r}")
    print("test_b_the_log_and_the_hover_say_the_cards_word OK")


def test_b_the_real_load_logs_the_cards_word():
    """One real `Session.load` with the GPS path reference 30 % off: the line it logs."""
    import test_agree_is_earned as earned
    s = earned._session("path_off")
    rot = s.rotation_cross()
    lines = [m for m in earned._LOG["path_off"] if m.startswith("rotation cross-check [")]
    assert len(lines) == 1 and _bracket(lines[0]) == "GYRO AGREES, PATH OFF", lines
    assert rot.ok and rot.path_out and lines == [rot.summary()], lines
    print(f"  logged: {lines[0][:80]}…")
    print("test_b_the_real_load_logs_the_cards_word OK")


if __name__ == "__main__":
    test_a_a_paused_seek_reads_the_playheads_g()
    test_a_playing_is_the_low_pass_and_a_pause_settles_it()
    test_a_the_toggle_says_what_the_number_is()
    test_b_the_log_and_the_hover_say_the_cards_word()
    test_b_the_real_load_logs_the_cards_word()
    print("test_dial_says_the_data: all OK")
