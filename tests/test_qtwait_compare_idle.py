"""`_qtwait.settle`'s reading of a compare: a still pair is idle, anything its tick would act on is
not (`_compare_work`, cool/tests-wait-on-the-condition).

WHY. A settle used to wait the full fixed time whenever a compare was on, its tick being "per-tick
badges, every tick". That predicate now reads the compare's own early-outs, so a still pair lets a
settle end early. A predicate that says "idle" when the tick would still act lets a test read the
window before the compare has caught up, and no window test was seen to catch that: they call
`tick()` themselves after their settles. So the predicate is pinned here directly, on stand-ins,
with no window and no QApplication: a still pair is idle; each pane moving alone, a pause's seek
due and a playing pane are not (a playing one is the full wait). Both panes are read at one
instant (10.0 s each) where a mix-up of the two would go unseen, and at two different times where
a swap would.

And the source-hash guard (`_qtwait._TICK_SOURCES`): the methods the predicate was read from hash
as recorded. When one changes, every settle silently falls back to the full wait (slower, never
wrong); this says so loudly, so the predicate is re-read against the new code and re-recorded.

Run: QT_QPA_PLATFORM=offscreen python tests/test_qtwait_compare_idle.py
"""
import os
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import _qtwait  # noqa: E402


class _Pane:
    def __init__(self, t: float, playing: bool = False):
        self.t, self.playing = t, playing

    def is_playing(self) -> bool:
        return self.playing

    def current_global_time(self) -> float:
        return self.t


def _view(t_a: float, t_b: float, **compare):
    """A compare that last ticked with pane A at `t_a` and pane B at `t_b`, nothing pending: the
    state `CompareController.tick` and `keep_pair_together` leave behind on a still pair."""
    a, b = _Pane(t_a), _Pane(t_b)
    video = SimpleNamespace(pane=a, secondary=b,
                            current_pane_time=lambda side: (a, b)[side].current_global_time())
    state = dict(_compare=True, _compare_a=3, _compare_b=5, _compare_last_t=(t_a, t_b),
                 _pane_was_playing=[False, False], _parked=[None, None], _pair_loop=False,
                 _was_playing=False, _shown_playing=False, _settle_due=False, _correction=None,
                 _last_t_a=t_a)
    state.update(compare)
    c = SimpleNamespace(**state)
    c.pass_clips = lambda: None
    c.pair_parked = lambda: False
    return SimpleNamespace(compare=c, video=video)


def test_a_still_pair_is_idle():
    assert _qtwait._compare_work(_view(10.0, 20.0)) is None
    print("ok a still pair: idle")


def test_pane_b_moved_alone_is_pending():
    v = _view(10.0, 10.0)
    v.video.secondary.t = 10.5
    assert _qtwait._compare_work(v) == "tick: compare badges", _qtwait._compare_work(v)
    print("ok pane B moved: the badges are due")


def test_pane_a_moved_alone_is_pending():
    v = _view(10.0, 10.0)
    v.video.pane.t = 10.5
    assert _qtwait._compare_work(v) is not None
    print(f"ok pane A moved: {_qtwait._compare_work(v)}")


def test_a_pause_seek_due_is_pending():
    assert _qtwait._compare_work(_view(10.0, 20.0, _settle_due=True)) == "tick: compare pause"
    print("ok a pause's seek due: pending")


def test_a_playing_pane_is_the_full_wait():
    v = _view(10.0, 20.0)
    v.video.secondary.playing = True
    why = _qtwait._compare_work(v)
    assert why is not None and why.startswith(_qtwait._FULL), why
    print(f"ok a playing pane: {why}")


def test_the_guard_reads_the_methods_as_recorded():
    got = _qtwait._tick_sources()
    changed = {k: v for k, v in got.items() if v != _qtwait._TICK_SOURCES[k]}
    assert not changed, (
        f"{sorted(changed)} changed since tests/_qtwait.py's idle predicates were read against "
        f"them: every settle now waits its full time. Re-read `_tick_work` / `_compare_work` "
        f"against the new code, then record {changed} in `_TICK_SOURCES`")
    print(f"ok the guard: {len(got)} methods hash as recorded")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} QTWAIT COMPARE-IDLE TESTS PASSED")
