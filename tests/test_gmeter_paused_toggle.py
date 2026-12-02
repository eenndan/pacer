"""The g-meter turned on while the video is PAUSED shows the playhead's g at once.

Wave 37's sweep saw the dial empty over the inert media stand-in and could not say why. Driven on
the REAL player (software decode, the demo, paused at lap 6's start after a Laps-table click, where
`Session.g_at_time` is 0.05 g), the gauge button showed the dial's rings with no dot and no
number — the face `GMeterOverlay` keeps for a recording with NO g series (`DialState.seen` False) —
and the dot appeared only once ▶ moved the playhead. The cause is not the player: the dial is fed
only by the ~30 Hz tick, and the tick applies a position only when the playhead ADVANCES (the
`latest_t != applied_t` gate, and compare's own early-out for pane B). So a dial switched on while
paused had never been handed a sample, and one switched off and on again showed the dot of
wherever it was last fed. `CentralView._feed_gmeter_now` hands it the playhead's g on the toggle.

Pinned on the real CentralView over the two-lap stadium synthetic (inert media: the state is
"paused at t, no further tick", which the inert player holds exactly), through the button's own
click: paused in lap 1, then — off, a seek into lap 2, on — paused in lap 2, then pane B's dial in
compare.

Run: QT_QPA_PLATFORM=offscreen python tests/test_gmeter_paused_toggle.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtWidgets import QApplication, QMainWindow  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from test_central_view_realqt import _real_central_view, _seek  # noqa: E402


def _dial(overlay, tag):
    st = overlay._dial_state()
    assert overlay.isVisible(), f"{tag}: the dial is not shown"
    assert st.seen and st.have, (
        f"{tag}: the dial shows its no-signal face (seen={st.seen}, have={st.have}) on a "
        "recording with g")
    return st


def test_the_dial_turned_on_while_paused_shows_the_playheads_g():
    view, s, t0, t1 = _real_central_view()
    win = QMainWindow()
    win.setCentralWidget(view)
    win.resize(1200, 800)
    win.show()
    _APP.processEvents()
    overlay = view.video.pane.gmeter
    try:
        assert s.has_gmeter and view.video.gmeter_btn.isEnabled()
        for k, t in enumerate((float(t0[len(t0) // 2]), float(t1[len(t1) // 3]))):
            _seek(view, t)                       # paused here: no later tick moves anything
            view.video.gmeter_btn.click()
            _APP.processEvents()
            st = _dial(overlay, f"lap {k + 1} at {t:.2f} s")
            g = s.g_at_time(t)
            # A lap's first sample seeds the dot's EMA, so the dot IS the playhead's g.
            assert abs(st.fx - g[0]) < 1e-9 and abs(st.fy - g[1]) < 1e-9, (
                f"lap {k + 1}: the dot is at ({st.fx:+.3f}, {st.fy:+.3f}), the playhead's g is "
                f"({g[0]:+.3f}, {g[1]:+.3f})")
            view.video.gmeter_btn.click()        # off again, for the next lap's check
            _APP.processEvents()
            assert not overlay.isVisible()

        view.video.compare_btn.click()
        _APP.processEvents()
        view.tick()
        assert view._comparing() and view.video.secondary is not None
        view.video.gmeter_btn.click()
        _APP.processEvents()
        _dial(view.video.secondary.gmeter, "compare, pane B")
        view.video.gmeter_btn.click()
        view.video.compare_btn.click()
        _APP.processEvents()
    finally:
        win.hide()
        _APP.processEvents()
    print("test_the_dial_turned_on_while_paused_shows_the_playheads_g OK")


if __name__ == "__main__":
    test_the_dial_turned_on_while_paused_shows_the_playheads_g()
    print("test_gmeter_paused_toggle: all OK")
