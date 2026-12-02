"""What a SECOND launch says about what the first one left (wave 36, "the second launch").

WHY. A driver sets a recording up, quits, and opens it again — or opens it after renaming or moving
the file, or after a store was damaged in between. Driven on the real StudioWindow offscreen, one
jailed app-support folder shared by two processes, on synthetic recordings of the demo circuit
(14 laps), three things came back different from what was left, and nothing said so:

  1. RENAMED: the demo recording renamed in Finder ("GX019001.MP4" -> "Race day.MP4") is a new
     Library key (a file name is the key, `library.fingerprint`), so its open is a first open, and
     its focus verdict judged the heat against ITSELF: "C1, C5 and C6 — can't say. There's no
     session record for either session on 1 Jun" beside a "Mark both dry" that would write two
     records for one session. A second camera on the heat reads the same. `focus.verdict` now
     treats a baseline from this heat (`library.same_heat`) as set here, the coordinator's wave-28
     rule for twins ("never the previous session") carried to the focus list.
  2. DAMAGED LIBRARY: library.json truncated between launches reads as empty, and the next open at
     the track said "First session logged at Synthetic demo circuit: best lap 0:44.949, the time to
     beat next time." about its third session there. No PB is judged on that open now, and the
     session notice says the Library could not be read (tracks.json already had that notice).
  3. MOVED OR COPIED: the timing lines live beside the MP4, so moving the MP4 alone reopened it on
     the track's line (the dragged start line and a sector line gone), and on an unknown circuit
     as provisional again, its Library row re-measured unverified. Under the CTO's ruling (the
     owner can reverse it) the open now carries the lines over from beside the Library row's
     earlier path, writes them beside the opened file, says so once, and never touches the old
     sidecar; a copy leaves the original's sidecar byte-identical, the sidecar beside the opened
     file always wins, and an open with nothing to carry still writes nothing.

Run: python tests/test_second_launch.py   (~2 min)
"""
import contextlib
import os
import shutil
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_debrief_landing import (  # noqa: E402
    _APP,
    _fresh_app_support,
    _open,
    _two_recordings,
)

from studio import focus, library  # noqa: E402

_T = 1_780_308_025_700          # the demo recording's first fix, epoch ms


def _item(fp: str, start_ms: int, cid: int = 1) -> focus.FocusItem:
    return focus.item_from_dict({
        "cid": cid, "direction": -1, "enter_frac": 0.1 * cid, "exit_frac": 0.1 * cid + 0.05,
        "median_s": 3.46, "iqr_s": 0.1, "n_laps": 14, "time_lost": 0.39, "reason": "",
        "reach": "", "fingerprint": fp, "date": "2026-06-01", "lap_total": 737.0,
        "verified": True, "degraded": False, "n_of": 14, "method": focus.METHOD_MATCHED,
        "start_ms": start_ms, "rotation": -1})


def _ctx(fp: str, start_ms: int) -> dict:
    return {"list_track": "Synthetic demo circuit", "track": "Synthetic demo circuit",
            "fingerprint": fp, "date": "2026-06-01", "start_ms": start_ms, "lap_total": 737.0,
            "corners": None, "rotation": -1, "verified": True, "degraded": False, "untrusted": ""}


# ------------------------------------------------------------------ 1. renamed: no self-verdict
def test_a_renamed_recording_is_not_judged_against_itself():
    sample = focus.CornerSample(median=3.46, iqr=0.1, n_laps=14, n_of=14)
    items = [_item("GX9001", _T, cid) for cid in (1, 5, 6)]
    # The same heat under another key: the file renamed (same first fix to the ms), or a second
    # camera switched on 20 s later.
    for fp, start in (("Race day", _T), ("GX9101", _T + 20_000)):
        report = focus.verdict(items, _ctx(fp, start), [sample] * 3, {})
        kinds = [o.kind for o in report.outcomes]
        assert kinds == [focus.OUTCOME_SET_HERE] * 3, (fp, kinds, focus.report_lines(report))
        assert report.unrecorded == (), f"{fp}: offered to mark one heat's two files dry"
    # The control: a session an hour later is the next session, and still asks for its record.
    later = focus.verdict(items, _ctx("GX9002", _T + 3_600_000), [sample] * 3, {})
    assert [o.blocker for o in later.outcomes] == [focus.BLOCK_NO_RECORD] * 3, later.outcomes
    print("ok renamed: a heat's own baseline reads as set here; the next session still asks")


# ------------------------------------------------------------------ the real window, twice
@contextlib.contextmanager
def _launch(path: str):
    """One "launch": a fresh StudioWindow on the shared jailed folder, `path` opened, closed the way
    the app closes (closeEvent) on the way out. Any modal fails the test instead of blocking it."""
    from PySide6.QtWidgets import QMessageBox

    from studio.app import StudioWindow

    def _no_modal(*args, **_kwargs):
        raise AssertionError(f"a modal opened: {args[1:3]}")

    boxes = {k: getattr(QMessageBox, k) for k in ("critical", "warning", "information", "question")}
    for k in boxes:
        setattr(QMessageBox, k, staticmethod(_no_modal))
    win = StudioWindow([])
    win.resize(1440, 900)
    win.show()
    try:
        _open(win, path)
        yield win
    finally:
        win.close()
        win.deleteLater()
        _APP.processEvents()
        for k, fn in boxes.items():
            setattr(QMessageBox, k, fn)


def test_a_damaged_library_judges_no_personal_best():
    from studio import app

    with tempfile.TemporaryDirectory(prefix="second_launch_") as folder, _fresh_app_support():
        a, b = _two_recordings(folder)
        with _launch(a) as win:
            assert "library.json is damaged" not in (win._session_notice() or ""), \
                "an absent Library is a first launch, not a damaged one"
        path = library.library_path()
        with open(path, "rb") as fh:
            raw = fh.read()
        with open(path, "wb") as fh:                 # damaged between the two launches
            fh.write(raw[: len(raw) // 2])
        with _launch(b) as win:
            standing = win.library_ctl.pb_standing
            line = win.library_ctl.debrief_pb_line()
            assert standing is None, f"judged a PB against a damaged Library: {standing}, {line!r}"
            notice = win._session_notice() or ""
            assert app.LIBRARY_UNREADABLE_NOTICE in notice, notice
        # Kept in a file of its own, never the .bak Restore… reads (test_damaged_store_own_copy).
        with open(path + ".damaged.bak", "rb") as fh:
            assert fh.read() == raw[: len(raw) // 2], "the damaged index was not kept"
        assert not os.path.exists(library.backup_path(path)), "the damaged index took the .bak"
    print("ok damaged library: no 'First session logged', and the notice says why")


def _lines(win):
    start, sectors = win.session.timing_lines_latlon()
    return [start, *sectors]


def _same(a, b) -> bool:
    flat = lambda ls: [x for line in ls for pt in line for x in pt]  # noqa: E731
    fa, fb = flat(a), flat(b)
    return len(fa) == len(fb) and all(abs(x - y) < 1e-9 for x, y in zip(fa, fb, strict=True))


def _bytes(path: str) -> bytes:
    with open(path, "rb") as fh:
        return fh.read()


def _best(win) -> float:
    return float(win.session.lap_time(win.session.best_lap_id()))


def _place(win, nudge: float):
    from test_debrief_lands_right import _drag_start_line
    start, _ = win.session.timing_lines_latlon()
    _drag_start_line(win, [(lat, lon + nudge) for lat, lon in start])
    return _lines(win)


def test_a_moved_recording_keeps_its_lines():
    """Defect 1 as the review reproduced it, under the ruling: the lines are carried over (and
    written beside the moved file), and once the driver drags a new line here, nothing more is
    said about the old folder."""
    from studio import app, sidecar

    with tempfile.TemporaryDirectory(prefix="second_launch_") as folder, _fresh_app_support():
        a, _b = _two_recordings(folder)
        with _launch(a) as win:
            placed, best = _place(win, 0.0003), _best(win)
        left = sidecar.sidecar_path(a)
        kept = _bytes(left)
        moved = os.path.join(folder, "sorted", os.path.basename(a))
        os.makedirs(os.path.dirname(moved))
        os.rename(a, moved)                            # the MP4 alone, as a Finder drag moves it
        with _launch(moved) as win:
            assert _same(_lines(win), placed), "the moved recording lost its placed lines"
            carried_best = _best(win)
            assert abs(carried_best - best) < 5e-4, (carried_best, best)
            notice = win._session_notice() or ""
            assert app.lines_carried_notice(left) in notice, notice
            assert "move " not in notice, f"still advises a move: {notice!r}"
            beside = sidecar.sidecar_path(moved)
            assert os.path.isfile(beside), "the carried lines were not written beside the file"
            again = _place(win, 0.0006)
            notice = win._session_notice() or ""
            assert os.path.dirname(left) not in notice, f"still points at the old folder: {notice!r}"
        assert _bytes(left) == kept, "the old sidecar was modified"
        with _launch(moved) as win:                    # its own sidecar now: the latest drag
            assert _same(_lines(win), again), "the drag made after the carry was not kept"
            assert os.path.dirname(left) not in (win._session_notice() or "")
    print(f"ok moved: lines carried (best {best:.4f} s before the move, {carried_best:.4f} s after) "
          "and written beside it; a new drag ends the clause")


def test_a_copied_recording_keeps_the_original_whole():
    """Defect 2 as the review reproduced it: a COPY carries the lines, the original's sidecar stays
    byte-identical and the original reopens on it, silently; where both folders hold different
    lines, the one beside the opened file wins; a recording with no earlier sidecar gets none."""
    from studio import sidecar

    with tempfile.TemporaryDirectory(prefix="second_launch_") as folder, _fresh_app_support():
        a, b = _two_recordings(folder)
        with _launch(a) as win:
            placed = _place(win, 0.0003)
        original = sidecar.sidecar_path(a)
        kept = _bytes(original)
        copy = os.path.join(folder, "copies", os.path.basename(a))
        os.makedirs(os.path.dirname(copy))
        shutil.copyfile(a, copy)
        with _launch(copy) as win:
            assert _same(_lines(win), placed), "the copy did not carry the lines"
            mine = _place(win, -0.0003)                # the copy gets lines of its own
        assert _bytes(original) == kept, "the original's sidecar was modified"
        with _launch(a) as win:
            assert _same(_lines(win), placed), "the original lost its own lines"
            assert "brought" not in (win._session_notice() or ""), win._session_notice()
        with _launch(copy) as win:
            assert _same(_lines(win), mine), "the copy's own sidecar did not win"
            assert "brought" not in (win._session_notice() or ""), win._session_notice()
        # The guard still holds where there is nothing to carry: an untouched open writes nothing.
        b_copy = os.path.join(folder, "copies", os.path.basename(b))
        shutil.copyfile(b, b_copy)
        for path in (b, b_copy):
            with _launch(path) as win:
                pass
        assert not os.path.exists(sidecar.sidecar_path(b)), "an untouched open wrote a sidecar"
        assert not os.path.exists(sidecar.sidecar_path(b_copy)), "an untouched copy wrote one"
    print("ok copied: the copy carries, the original keeps its sidecar byte for byte")


def _other_recording(folder: str, hours: int, origin, seed: int) -> str:
    """Another recording under the SAME file name (GX019001.MP4): its own seed and start clock."""
    import datetime as dt

    from studio.dev import synth_gopro as sg
    keep_t, keep_n = sg.START_UTC, sg.RECORDING_NUMBER
    sg.START_UTC, sg.RECORDING_NUMBER = keep_t + dt.timedelta(hours=hours), 9001
    try:
        return sg.generate(folder, seed, 6, chapters=1, origin=origin).paths[0]
    finally:
        sg.START_UTC, sg.RECORDING_NUMBER = keep_t, keep_n


def _as_opened(path: str) -> tuple:
    """(verified, best lap, a sidecar beside it, said "brought …") for one launch of `path`."""
    from studio import sidecar
    with _launch(path) as win:
        said = "brought" in (win._session_notice() or "")
        got = (win.session.timing_verified, round(_best(win), 5))
    return (*got, os.path.exists(sidecar.sidecar_path(path)), said)


def test_a_same_name_recording_gets_no_lines():
    """The re-review's two reproductions: another recording with the same GoPro file name, hours
    later the same day, in another folder. `library.identity` files both under one key (12 h), and
    the carry handed it the first recording's hand-placed line: on an unknown circuit (A) it opened
    verified on another recording's line and wrote a sidecar; on the demo circuit (B) that line
    replaced the track's (+1.5 ms on the best lap). Now it opens exactly as with nothing to carry
    (measured here in a fresh Library, which is main's behaviour): same verified flag, same best
    lap, no sidecar written, nothing said."""
    from studio import sidecar
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg

    with tempfile.TemporaryDirectory(prefix="second_launch_") as folder:
        os.makedirs(os.path.join(folder, "rec"))
        a, _b = _two_recordings(os.path.join(folder, "rec"))
        cases = (
            ("A unknown circuit, +5 h",
             _other_recording(os.path.join(folder, "x"), 0, sg.ORIGIN, 11),
             _other_recording(os.path.join(folder, "y"), 5, sg.ORIGIN, 12), 0.0001),
            ("B demo circuit, +5 h", a,
             _other_recording(os.path.join(folder, "y1"), 5, md.DEMO_ORIGIN, 7), 0.0003),
        )
        for name, x, y, nudge in cases:
            with _fresh_app_support():
                alone = _as_opened(y)                  # nothing to carry from: main's behaviour
            assert not alone[2], f"{name}: an untouched open wrote a sidecar"
            with _fresh_app_support():
                with _launch(x) as win:
                    _place(win, nudge)
                kept = _bytes(sidecar.sidecar_path(x))
                after = _as_opened(y)
                assert after == alone, f"{name}: opened {after}, alone {alone}"
                assert not after[2] and not after[3], f"{name}: carried another recording's lines"
                assert _bytes(sidecar.sidecar_path(x)) == kept
            print(f"ok same name, other recording ({name}): {after} as alone")


if __name__ == "__main__":
    test_a_renamed_recording_is_not_judged_against_itself()
    test_a_damaged_library_judges_no_personal_best()
    test_a_moved_recording_keeps_its_lines()
    test_a_copied_recording_keeps_the_original_whole()
    test_a_same_name_recording_gets_no_lines()
    print("all second-launch tests passed")
