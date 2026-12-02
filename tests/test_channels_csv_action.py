"""File ▸ Export ▸ Lap channels (CSV), through the real window action, says what the window says.

W41 measured it through the menu: on a recording of an UNKNOWN circuit — an auto-fitted start/finish
line, the map's amber "unverified" banner, Δbest blank, the laps CSV marking every row `[p]` — the
exported `<stem>_lapN_channels.csv` carried no qualifier at all, though its `elapsed_s` and `dist_m`
count from that line. The Qt-free halves are pinned in tests/test_export_disclosures.py; this is the
one end-to-end check that the action the user clicks writes them: a real `StudioWindow` holding a
real `Session` of a `synth_gopro` recording, `_export_channels_action` triggered, and only the native
save panel patched to answer with a path in this test's own temp folder.

Two recordings, one window: the default synthetic circuit (no track in the database: PROVISIONAL)
must write `[p]` on every row, and the demo circuit (its built-in track: VERIFIED) must write an
empty `quality` on every row — the marker follows the session, not the writer.

Run: python tests/test_channels_csv_action.py   (two short synthetic recordings, one window)
"""
import contextlib
import csv
import os
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from studio.dev._jail import divert_app_support  # noqa: E402

_JAIL = divert_app_support("pacer-test-channels-action-")

from _qtapp import themed_app  # noqa: E402
from PySide6.QtWidgets import QFileDialog  # noqa: E402

from studio._signal import lap_label  # noqa: E402
from studio.dev import make_demo as md  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

_APP = themed_app()
LAPS = 4   # enough for a best lap and a median band; the whole point is the timing verdict


@contextlib.contextmanager
def _recording_number(n: int):
    """Two default recordings share a stem (GX019001) and so a Library fingerprint; give the second
    its own, and put synth_gopro's module state back."""
    saved = sg.RECORDING_NUMBER
    sg.RECORDING_NUMBER = n
    try:
        yield
    finally:
        sg.RECORDING_NUMBER = saved


def _export_channels(win, session, paths, out_dir) -> tuple[str, list[str], list[list[str]]]:
    """Hand the window `session`, trigger File ▸ Export ▸ Lap channels with the save panel answering
    `<out_dir>/<the default file name>`, and return (path, header, rows) of what it wrote."""
    win.session = session
    win._paths = list(paths)
    asked = {}

    def save_panel(parent, title, default="", filt="", *a, **k):
        asked["default"] = default
        return os.path.join(out_dir, os.path.basename(default)), filt

    real = QFileDialog.getSaveFileName
    QFileDialog.getSaveFileName = staticmethod(save_panel)
    try:
        win.exports.sync_menu()          # what opening the File menu does (its aboutToShow)
        assert win._export_channels_action.isEnabled(), "Lap channels is greyed out"
        win._export_channels_action.trigger()
        _APP.processEvents()
    finally:
        QFileDialog.getSaveFileName = real
    assert "default" in asked, "the action never asked where to save"
    path = os.path.join(out_dir, os.path.basename(asked["default"]))
    assert os.path.isfile(path), f"nothing written at {path}"
    with open(path, newline="", encoding="utf-8") as f:
        rows = list(csv.reader(f))
    return path, rows[0], rows[1:]


def test_the_exported_channels_carry_the_sessions_timing_marker():
    from studio.app import StudioWindow
    with tempfile.TemporaryDirectory(prefix="channels_action_") as tmp:
        out = os.path.join(tmp, "out")
        os.makedirs(out)
        unknown = sg.generate(os.path.join(tmp, "unknown"), laps=LAPS, chapters=1)
        with _recording_number(9002):
            demo = sg.generate(os.path.join(tmp, "demo"), md.DEMO_SEED, LAPS, chapters=1,
                               origin=md.DEMO_ORIGIN)
        provisional = Session.load(unknown.paths)
        verified = Session.load(demo.paths)
        assert not provisional.timing_verified, "the default circuit must be unknown here"
        assert verified.timing_verified and verified.track_name == md.DEMO_TRACK_NAME, \
            verified.track_name

        win = StudioWindow([])
        try:
            for session, rec, want in ((provisional, unknown, "[p]"), (verified, demo, "")):
                path, header, rows = _export_channels(win, session, rec.paths, out)
                lap = session.best_lap_id()   # no lap picked: the action exports the best lap
                assert os.path.basename(path).endswith(f"_lap{lap_label(lap)}_channels.csv"), path
                k = len(session.lap_channels(lap))
                assert header[k:] == ["lap", "flag", "quality"], \
                    f"{os.path.basename(path)} carries no lap or marker: {header[k:]}"
                assert rows, path
                quality = {r[header.index("quality")] for r in rows}
                laps = {r[header.index("lap")] for r in rows}
                assert laps == {lap_label(lap)}, laps
                if want:
                    assert all(want in q.split() for q in quality), (path, quality)
                else:
                    assert quality == {""}, (path, quality)
                print(f"ok {os.path.basename(path)}: {len(rows)} rows, quality {sorted(quality)}")
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()
    print("test_the_exported_channels_carry_the_sessions_timing_marker OK")


if __name__ == "__main__":
    test_the_exported_channels_carry_the_sessions_timing_marker()
    print("\nALL CHANNELS-CSV-ACTION TESTS PASSED")
