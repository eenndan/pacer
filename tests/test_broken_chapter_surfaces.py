"""Every surface that states what a recording covers says when a chapter could not be read — which,
and where — in the one sentence `chapters.unread_parts` builds.

THE DEFECT (wave 42 review): a chapter skipped at the START or the END of a recording left no trace
on anything saved or exported. With chapter 3 truncated the report said "recording 9401 · 2
chapters", the copied summary "on track 11:00–11:04", and DATA TRUST nothing; and with chapter 1
replaced by a text file the Break-in-series row main printed was gone — a regression — because a
skip at either end is no break. Each surface now says it, in words true for the place: a first
chapter makes the recording start later, a last one end earlier, one between two that loaded
closes the clock over a gap.

Per place (start, middle, end), on a real load of a damaged copy of a 3-chapter / 6-lap synthetic
(`studio/dev/synth_gopro.py`): the DATA TRUST card, the session report's header, the copied stats
summary, and the Library row's label. Offscreen Qt for the card; no window.

Run: python tests/test_broken_chapter_surfaces.py   (~6 s)
"""
import atexit
import os
import shutil
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from studio import export_data, library  # noqa: E402
from studio.session import Session  # noqa: E402
from studio.stats_trust import TrustSection  # noqa: E402

_ROOT = tempfile.mkdtemp(prefix="pacer-broken-surfaces-")
atexit.register(shutil.rmtree, _ROOT, ignore_errors=True)
_REC = 9311


def _recording() -> list[str]:
    src = os.path.join(_ROOT, "src")
    if not os.path.isdir(src):
        from studio.dev import synth_gopro as sg
        saved = sg.RECORDING_NUMBER
        sg.RECORDING_NUMBER = _REC
        try:
            sg.generate(src, laps=6, chapters=3)
        finally:
            sg.RECORDING_NUMBER = saved
    return [os.path.join(src, f"GX0{c}{_REC}.MP4") for c in (1, 2, 3)]


def _damaged(case: str, chapter: int, how: str = "trunc") -> list[str]:
    folder = os.path.join(_ROOT, case)
    os.makedirs(folder)
    out = []
    for n, src in enumerate(_recording(), 1):
        dst = os.path.join(folder, os.path.basename(src))
        with open(src, "rb") as f:
            data = f.read()
        if n == chapter:
            data = data[: len(data) // 2] if how == "trunc" else b"notes from the day\n" * 64
        with open(dst, "wb") as f:
            f.write(data)
        out.append(dst)
    return out


def _surfaces(paths: list[str]) -> dict[str, str]:
    """What each surface says, on a real load of `paths`."""
    s = Session.load(paths)
    trust = TrustSection()
    trust.refresh(s)
    card = {term: value for term, value, _caveat in trust.card.rows()}
    report = os.path.join(_ROOT, f"{os.path.basename(os.path.dirname(paths[0]))}.html")
    export_data.write_report_html(report, s, source_label="recording")
    with open(report, encoding="utf-8") as f:
        html = f.read()
    row = library._norm_entry(s.library_entry(paths))
    return {"card": card, "report": html, "summary": export_data.stats_summary_text(s),
            "label": library.track_text(row, set())[0]}


_FILE = "{n}, GX0{n}" + f"{_REC}.MP4"
_CASES = (
    # (place, chapter, how, the card row, the place's words, the reason's words)
    ("start", 1, "trunc", "Chapter not read", "so the recording starts at chapter 2 and its first "
     "minutes are missing", "its telemetry track couldn't be read, so the copy is probably "
     "incomplete"),
    ("start, a text file", 1, "text", "Chapter not read", "so the recording starts at chapter 2 and "
     "its first minutes are missing", "not a readable video file"),
    ("middle", 2, "trunc", "Break in series", "so the recording closes over the gap: a lap timed "
     "across it is wrong, and no personal best is judged until chapter 2 can be read",
     "its telemetry track couldn't be read, so the copy is probably incomplete"),
    ("end", 3, "trunc", "Chapter not read", "so the recording ends at chapter 2 and its last "
     "minutes are missing", "its telemetry track couldn't be read, so the copy is probably "
     "incomplete"),
)


def test_each_surface_says_which_chapter_could_not_be_read_and_where():
    for k, (place, chapter, how, term, where, why) in enumerate(_CASES):
        said = _surfaces(_damaged(f"case{k}", chapter, how))
        sentence = (f"1 chapter could not be read and was left out (chapter "
                    f"{_FILE.format(n=chapter)}: {why}), {where}")
        assert said["card"].get(term, "").startswith(sentence), (place, said["card"])
        if term == "Chapter not read":
            assert "Break in series" not in said["card"], (place, "an end is no break")
        assert f"Not read: {sentence[:1].upper()}{sentence[1:]}." in said["summary"], \
            (place, said["summary"][:600])
        # The report's header row, HTML-escaped as the page prints it.
        assert sentence.replace("'", "&#x27;") in said["report"], place
        assert said["label"].endswith(f"· chapter {chapter} not read"), (place, said["label"])
    print("test_each_surface_says_which_chapter_could_not_be_read_and_where OK")


def test_a_whole_recording_says_nothing_of_the_kind():
    """The negative control: every chapter read, no surface mentions one that was not."""
    said = _surfaces(_recording())
    assert "Chapter not read" not in said["card"] and "Break in series" not in said["card"]
    assert "Not read" not in said["summary"] and "Not read" not in said["report"]
    assert "not read" not in said["label"], said["label"]
    print("test_a_whole_recording_says_nothing_of_the_kind OK")


def test_the_single_file_dialog_does_not_call_a_complete_video_incomplete():
    """The open's own failure dialog, for one file: a COMPLETE video that carries no GoPro
    telemetry (an edited or exported copy wearing a chapter name) gets the reason the load gives it
    (`ingest.chapter_refusal`), not "the copy is probably incomplete" — which a copy cut short
    still gets (wave 42 review)."""
    import subprocess

    from studio import ingest
    from studio.app import StudioWindow
    folder = os.path.join(_ROOT, "dialog")
    os.makedirs(folder)
    exported = os.path.join(folder, f"GX01{_REC}.MP4")
    subprocess.run([shutil.which("ffmpeg") or "ffmpeg", "-nostdin", "-loglevel", "error", "-y",
                    "-f", "lavfi", "-i", "color=c=black:s=160x90:r=30", "-t", "1", "-c:v",
                    "libx264", "-pix_fmt", "yuv420p", "-f", "mp4", exported], check=True)
    cut = _damaged("dialog_cut", 1)[0]
    said = {}
    for name, path in (("exported", exported), ("cut", cut)):
        try:
            Session.load([path])
            exc = None
        except ingest.TelemetryUnreadable as e:
            exc = e
        assert exc is not None, name
        said[name] = StudioWindow._load_failure_message([path], exc)
    assert said["exported"] == ("This is a complete video, but it carries no GoPro telemetry — it "
                                "may be an edited or exported copy. Open the original .MP4 the "
                                "camera wrote."), said
    assert "the copy is probably incomplete" in said["cut"], said
    print("test_the_single_file_dialog_does_not_call_a_complete_video_incomplete OK")


if __name__ == "__main__":
    test_each_surface_says_which_chapter_could_not_be_read_and_where()
    test_a_whole_recording_says_nothing_of_the_kind()
    test_the_single_file_dialog_does_not_call_a_complete_video_incomplete()
