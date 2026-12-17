"""Every time printed on or beside the transport bar is on the timecode's clock: a mark placed with
B prints the second the timecode shows.

WHY. The transport timecode prints the footage position (`CentralView._transport_readout`,
`Session.media_time`), but the marks around it printed their telemetry `t`, the GPS lag (~0.43 s on
the demo) later, and ROUNDED it: at 10 of 25 positions on the demo the timecode said 0:34.370 and
the mark B put there said "0:35". Now every surface prints `marks.when_text`: the footage position
(`CentralView._footage_time`, the timecode's own conversion) TRUNCATED to the whole second, the
second a clock showing 0:34.370 is in. The GPS-quality hover on the same bar does the same.

What is pinned, on the demo's telemetry (the real window, offscreen, the stand-in player):
  * at 25 positions, B's mark prints the timecode's whole second on every surface: the Marks
    page row, the scrub-band hover, the Add-a-mark dialog and the `.` jump line;
  * the GPS-quality hover at 25 pixels prints its span on the same clock;
  * PRINTED ONLY: what B stores is the playhead's telemetry time (anchored to its chapter, as
    on main), and a mark stored in main's format is left byte-for-byte in `marks.json` and
    jumped to at its stored second, the seek main made.
  * Edit → Save, three times unchanged and once with a new note, leaves the stored `t`
    bit-identical: the dialog shows the footage time, the save writes the anchor;
  * a range reads as long as its note says (a 15 s run from the first second is "0:00–0:15"):
    its end is the start plus its length, as is the quality hover's.

Run: QT_QPA_PLATFORM=offscreen python tests/test_marks_print_the_footage_clock.py
"""

import contextlib
import json
import os
import shutil
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ["PACER_NO_MEDIA"] = "1"
_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _qtapp import themed_app  # noqa: E402
from _qtwait import pump_until, settle  # noqa: E402
from PySide6.QtWidgets import QDialog, QLabel  # noqa: E402

from studio import app_support  # noqa: E402
from studio import marks as marks_model  # noqa: E402
from studio._signal import fmt_clock  # noqa: E402

_APP = themed_app()
_N = 25


@contextlib.contextmanager
def _window():
    """The demo's telemetry under an ordinary recording's name, in a fresh app-support folder."""
    from studio.app import StudioWindow
    from studio.dev import make_demo
    saved = os.environ.get(app_support.DIR_ENV)
    with tempfile.TemporaryDirectory(prefix="marks_clock_") as d:
        os.environ[app_support.DIR_ENV] = os.path.join(d, "support")
        os.makedirs(os.environ[app_support.DIR_ENV])
        rec = os.path.join(d, "rec", "GX019007.MP4")
        make_demo.make(os.path.join(d, "demo.mp4"), render=False)
        os.makedirs(os.path.dirname(rec))
        shutil.copyfile(os.path.join(d, "demo.mp4"), rec)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        done = {"v": False}
        win.loadFinished.connect(lambda: done.__setitem__("v", True))
        win._open_recordings([rec])
        try:
            pump_until(lambda: done["v"], 120, "the demo's telemetry to load")
            settle(0.3)
            yield win
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
            if saved is None:
                os.environ.pop(app_support.DIR_ENV, None)
            else:
                os.environ[app_support.DIR_ENV] = saved


def _play_to(win, media_s: float) -> str:
    """The stand-in player reports the frame at footage position `media_s`; returns the timecode."""
    pane = win.view.video.pane
    pane._current_chapter, pane._reopening, pane._unopened = 0, False, None
    pane._on_position(round(media_s * 1000))
    settle(0.06)
    return win.view.video.readout.text()


def _add_mark(win) -> tuple[dict, str]:
    """B at the playhead, accepted as is; (the new runtime mark, what its dialog printed)."""
    from studio.marks_panel import MarkDialog
    before = {m["id"] for m in win._marks}
    seen = {}

    def accept(dlg):
        seen["labels"] = [w.text() for w in dlg.findChildren(QLabel)]
        return QDialog.Accepted
    orig = MarkDialog.exec
    MarkDialog.exec = accept
    try:
        win.add_mark_at_playhead()
    finally:
        MarkDialog.exec = orig
    settle(0.05)
    (new,) = [m for m in win._marks if m["id"] not in before]
    return new, " | ".join(seen["labels"])


def _row_text(win, mark_id: str) -> str:
    from studio.marks_panel import _ID_ROLE, COL_TIME
    table = win.view.marks_panel.table
    for row in range(table.rowCount()):
        item = table.item(row, COL_TIME)
        if item is not None and item.data(_ID_ROLE) == mark_id:
            return item.text()
    raise AssertionError(f"mark {mark_id} not listed")


def _band_text(win, mark_id: str) -> str:
    band = win.view.video.marks_band
    runs = band.runs()
    (left,) = [lft for lft, _w, m in runs if m["id"] == mark_id]
    # one line per mark under the pixel, in `runs` order: an auto (GPS) mark may share it
    under = [m["id"] for lft, w, m in runs if lft <= left < lft + w]
    return band.describe_at(left).split("\n")[under.index(mark_id)]


def _stored(win) -> list[dict]:
    with open(marks_model.marks_path()) as f:
        return json.load(f)["recordings"][win._marks_key()]["marks"]


def test_a_mark_prints_the_second_the_timecode_shows_on_every_surface():
    with _window() as win:
        s = win.session
        assert s.media_clock.gps_lag > 0.3, "the demo's lag is what this measures"
        last = s.chapters.chapters[-1]
        span = float(last.offset + last.duration)
        differ = 0
        for i in range(_N):
            media = 4.0 + i * (span - 12.0) / (_N - 1) + 0.137 * (i % 7)
            clock = _play_to(win, media)
            second = clock.split(".")[0]
            t = float(win.view._playback.applied_t)
            mark, dialog = _add_mark(win)
            # stored: the playhead's TELEMETRY time, anchored as on main
            (row,) = [m for m in _stored(win) if m["id"] == mark["id"]]
            assert abs(row["t"] - t) < 1e-6 and abs(mark["t"] - t) < 1e-6, (row, t)
            differ += fmt_clock(t) != second
            assert _row_text(win, mark["id"]) == second, (clock, _row_text(win, mark["id"]))
            assert _band_text(win, mark["id"]).startswith(f"{second} · "), (clock,
                                                                             _band_text(win, mark["id"]))
            assert f"{second}" in dialog.split(" | "), (clock, dialog)
            _play_to(win, media - 3.0)
            win._jump_to_mark(+1)
            line = win.statusBar().currentMessage()
            assert line.startswith(f"{second} · "), (clock, line)
        # the telemetry clock would have printed another second at many of them
        assert differ >= 5, f"only {differ} of {_N} positions tell the clocks apart"
    print(f"ok {_N} marks print the timecode's second on 4 surfaces ({differ} differ on telemetry)")


def test_the_quality_hover_prints_the_footage_clock():
    with _window() as win:
        s, strip = win.session, win.view.video.quality_strip
        tl = strip.timeline
        assert len(tl), "the demo has a quality timeline"
        x0, width, _h = strip._slider._travel()
        t0, t1 = strip._span_s()
        differ = 0
        for i in range(_N):
            px = int(i * (width - 1) / (_N - 1))    # pixel 0 too: where the map clamps
            a = t0 + (t1 - t0) * px / width
            b = t0 + (t1 - t0) * (px + 1) / width
            st = tl.stats_between(a, min(b, tl.span_s))
            text = strip.describe_at(x0 + px)
            start = max(0.0, s.media_time(st["t0"]))
            want = f"{fmt_clock(start)}–{fmt_clock(start + st['t1'] - st['t0'])} · "
            assert text.startswith(want), (px, text, want)
            differ += not text.startswith(f"{fmt_clock(st['t0'])}–{fmt_clock(st['t1'])} · ")
        assert differ >= 5, f"only {differ} of {_N} pixels tell the clocks apart"
    print(f"ok the quality hover prints the footage clock ({differ} of {_N} differ on telemetry)")


def test_a_mark_stored_by_the_last_release_is_kept_and_seeks_where_it_did():
    with _window() as win:
        s = win.session
        stem = marks_model.chapter_stem(s.chapters.chapters[0].path)
        anchor = 124.2
        stored = marks_model.new_mark(stem, anchor, note="T3 late")
        marks_model.put_and_save(win._marks_key(), stored)
        with open(marks_model.marks_path(), "rb") as f:
            before = f.read()
        win._refresh_marks()
        seeks = []
        video = win.view.video
        orig = video.seek
        video.seek = lambda t, *a, **k: (seeks.append(float(t)), orig(t, *a, **k))[1]
        try:
            _play_to(win, 100.0)
            win._jump_to_mark(+1)
        finally:
            video.seek = orig
        with open(marks_model.marks_path(), "rb") as f:
            assert f.read() == before, "refreshing the marks rewrote the stored one"
        # main: `view.video.seek(float(target["t"]))`, the anchor plus chapter 0's offset (0)
        assert seeks == [anchor], seeks
        line = win.statusBar().currentMessage()
        want = fmt_clock(s.media_time(anchor))
        assert line.startswith(f"{want} · "), (line, want)
        assert want != fmt_clock(anchor), "pick an anchor the two clocks print apart"
    print(f"ok a stored mark: kept, sought at {anchor} s, printed {want}")


def _seconds(clock: str) -> int:
    out = 0
    for part in clock.split(":"):
        out = out * 60 + int(part)
    return out


def test_a_range_reads_as_long_as_its_note_says():
    """A GPS-degraded run from the recording's first second: "0:00–0:15 · … 15 s", not "0:00–0:14"
    — the media map clamps the start at the first frame, so the end is the start plus the length."""
    with _window() as win:
        ranges = [m for m in win._marks if m.get("placed") and m.get("t_end") is not None
                  and m["type"] == marks_model.TYPE_DEGRADED]
        assert ranges, "the demo has a degraded run"
        assert any(m["t"] < 0.5 for m in ranges), "one starts where the clamp bites"
        for m in ranges:
            a, b = marks_model.when_text(m).split("–")
            stated = int(f"{m['t_end'] - m['t']:.0f}")
            assert f"{stated} s" in m["note"], m["note"]
            assert _seconds(b) - _seconds(a) == stated, (marks_model.when_text(m), m["note"])
    print(f"ok {len(ranges)} degraded runs read as long as their notes say")


def test_saving_an_unchanged_mark_from_edit_keeps_it_to_the_bit():
    """Edit → Save writes the stored ANCHOR back, never the footage time the dialog shows: three
    unchanged saves and a note-only edit leave `t` bit-identical in `marks.json`."""
    from studio.marks_panel import MarkDialog
    with _window() as win:
        _play_to(win, 207.613)
        mark, _dialog = _add_mark(win)
        (first,) = [m for m in _stored(win) if m["id"] == mark["id"]]
        orig_exec, orig_result = MarkDialog.exec, MarkDialog.result_mark
        note = {"v": None}

        def result(dlg):
            out = orig_result(dlg)
            return out if note["v"] is None else {**out, "note": note["v"]}
        MarkDialog.exec = lambda dlg: QDialog.Accepted
        MarkDialog.result_mark = result
        try:
            for n in range(4):
                note["v"] = "late on the brakes" if n == 3 else None
                win._on_mark_edit(mark["id"])
                settle(0.05)
                (row,) = [m for m in _stored(win) if m["id"] == mark["id"]]
                assert row["t"] == first["t"] and row["t_end"] == first["t_end"], \
                    (n, row["t"].hex(), first["t"].hex())
                assert row["chapter"] == first["chapter"], row
            assert row["note"] == "late on the brakes", row
        finally:
            MarkDialog.exec, MarkDialog.result_mark = orig_exec, orig_result
    print(f"ok four Edit saves keep t = {first['t']!r} to the bit")


if __name__ == "__main__":
    test_a_mark_prints_the_second_the_timecode_shows_on_every_surface()
    test_the_quality_hover_prints_the_footage_clock()
    test_a_mark_stored_by_the_last_release_is_kept_and_seeks_where_it_did()
    test_a_range_reads_as_long_as_its_note_says()
    test_saving_an_unchanged_mark_from_edit_keeps_it_to_the_bit()
