"""A chapter the loader cannot read takes only ITSELF out of a recording, never the whole outing.

THE DEFECT (wave 42, measured through the real doors on damaged copies of a synthetic GoPro):
`ingest.chain_sources` refuses the whole chain at its first chapter the GPMF opener refuses, so a
recording whose chapter 2 or 3 was truncated, locked (chmod 000) or deleted could not be opened at
all — the intact chapters with it — and the app then blamed the intact chapter 1 ("the copy is
probably incomplete"). A camera that dies mid-outing leaves exactly that: a truncated last chapter
behind intact earlier ones. A ZERO-BYTE chapter, by contrast, was already skipped and named — and
then a skipped MIDDLE chapter still wrote a Library row and judged a personal best from the laps
either side of it (0:45.53 from 2 of 6 laps; the lost chapter held 0:44.87), where the same
recording with that chapter simply absent from the folder correctly decides nothing.

Pinned here, Qt-free, on a 3-chapter / 6-lap synthetic recording (`studio/dev/synth_gopro.py`)
whose COPIES in a temp folder are truncated, emptied, locked or removed:
  * `Session.load` skips a chapter it cannot chain — with THAT chapter's reason (incomplete, no
    permission, gone) — and loads the rest; nothing loadable raises naming the file it refused;
  * a skipped chapter is measured exactly like one not in the folder: the same chapter map, the
    same lap times, the lap at a skipped MIDDLE chapter's join never a valid lap (THE JOIN: it reads
    57.06 s over 1346 m of a ~961 m circuit, and the band leaves it out);
  * a skip between two loaded chapters is a gap (`chapters.part_of_recording`: no verdict), one at
    either end is not (a truncated start or end, every lap timed right) — the rule missing chapters
    already follow; the Library row covers only the chapters read, so it never displaces one that
    read more, and the export's [b] break is only the gap;
  * the session notice's words, per reason and per place.

Run: python tests/test_broken_chapter.py   (~6 s; the pixi env's ffmpeg writes the video traks)
"""
import atexit
import os
import shutil
import sys
import tempfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from studio import chapters, data_quality, ingest, library  # noqa: E402
from studio.session import Session  # noqa: E402

_ROOT = tempfile.mkdtemp(prefix="pacer-broken-chapter-")
atexit.register(shutil.rmtree, _ROOT, ignore_errors=True)
_REC = "9301"
_SRC = os.path.join(_ROOT, "src")


def _source() -> list[str]:
    """The intact 3-chapter, 6-lap recording, generated once per process."""
    if not os.path.exists(os.path.join(_SRC, f"GX03{_REC}.MP4")):
        from studio.dev import synth_gopro as sg
        saved = sg.RECORDING_NUMBER
        sg.RECORDING_NUMBER = int(_REC)
        try:
            sg.generate(_SRC, laps=6, chapters=3)
        finally:
            sg.RECORDING_NUMBER = saved
    return [os.path.join(_SRC, f"GX0{c}{_REC}.MP4") for c in (1, 2, 3)]


def _copy(case: str, damage: dict[int, str]) -> list[str]:
    """A copy of the recording in its own folder, chapter `n` damaged as `damage[n]` says:
    "trunc" (its first half, the moov at the end lost), "zero" (0 bytes) or "absent". Returns the
    chapter paths as a door hands them over (every one whose NAME is on disk)."""
    folder = os.path.join(_ROOT, case)
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    out = []
    for n, src in enumerate(_source(), 1):
        dst = os.path.join(folder, os.path.basename(src))
        how = damage.get(n)
        if how == "absent":
            continue
        if how == "zero":
            open(dst, "wb").close()
        elif how == "trunc":
            with open(src, "rb") as f:
                data = f.read()
            with open(dst, "wb") as f:
                f.write(data[: len(data) // 2])
        else:
            shutil.copyfile(src, dst)
        out.append(dst)
    return out


def _names(paths) -> list[str]:
    return [os.path.basename(p) for p in paths]


def _laps(s: Session) -> list[float]:
    return [round(s.lap_time(i), 6) for i in s.valid_lap_ids()]


def test_a_truncated_last_chapter_skips_itself_and_the_rest_loads():
    """THE CASE A CAMERA THAT DIES MID-OUTING LEAVES. On main the whole outing raised
    `TelemetryUnreadable` for chapter 3 and chapters 1-2 were unreachable."""
    whole = Session.load(_copy("whole", {}))
    paths = _copy("last_trunc", {3: "trunc"})
    s = Session.load(paths)
    assert _names(s.skipped_chapters) == [f"GX03{_REC}.MP4"], s.skipped_chapters
    assert s.skip_reasons == {paths[2]: chapters.SKIP_INCOMPLETE}, s.skip_reasons
    assert _names(c.path for c in s.chapters.chapters) == _names(paths[:2])
    # The laps the intact chapters hold are the whole recording's, to the microsecond.
    assert _laps(s) == _laps(whole)[: len(_laps(s))] and len(_laps(s)) == 4, (_laps(s), _laps(whole))
    # A skipped LAST chapter jumps across nothing: whole for the verdict, as a missing last one is.
    assert not chapters.part_of_recording(paths, s.skipped_chapters)
    assert data_quality.break_in_series(s) is None, "a truncated end is no break in the series"
    print("test_a_truncated_last_chapter_skips_itself_and_the_rest_loads OK")


def test_a_skipped_middle_chapter_is_the_missing_chapter_and_no_lap_is_timed_across_it():
    """Truncated or 0-byte, a middle chapter skipped yields exactly what that chapter ABSENT from
    the folder yields — same chapter map, same laps — and the lap at the join is not a valid lap.
    The verdict waits (`part_of_recording`), which on main it did not for the 0-byte chapter."""
    absent = Session.load(_copy("mid_absent", {2: "absent"}))
    want = _laps(absent)
    for how in ("trunc", "zero"):
        paths = _copy(f"mid_{how}", {2: how})
        s = Session.load(paths)
        assert _names(s.skipped_chapters) == [f"GX02{_REC}.MP4"], (how, s.skipped_chapters)
        assert s.skip_reasons[paths[1]] == (chapters.SKIP_INCOMPLETE if how == "trunc"
                                            else chapters.SKIP_NOT_VIDEO), s.skip_reasons
        assert [c.offset for c in s.chapters.chapters] == [c.offset for c in absent.chapters.chapters]
        assert _laps(s) == want, (how, _laps(s), want)
        # THE JOIN: the lap holding it is not a valid lap, and any valid lap that held it would be
        # flagged out of the bests (`chapter_gap_notes`, which reads the chained chapters' names).
        join = s.chapters.chapters[1].offset
        holding = [i for i in range(s.lap_count()) if s._lap_point_times(i).size
                   and s._lap_point_times(i)[0] < join < s._lap_point_times(i)[-1]]
        assert holding, "the case has no teeth: no lap holds the join"
        for i in holding:
            assert i not in s.valid_lap_ids() or s.lap_out_of_bests(i), (how, i, s.lap_time(i))
        assert chapters.part_of_recording(paths, s.skipped_chapters), how
        assert data_quality.break_in_series(s) is not None, how
    print("test_a_skipped_middle_chapter_is_the_missing_chapter_and_no_lap_is_timed_across_it OK")


def test_an_unreadable_first_chapter_starts_the_recording_at_chapter_2():
    """Each GoPro chapter carries its own complete GPMF stream (device name, GPS9 clock, IMU), so a
    recording whose chapter 1 cannot be read is timed exactly as one whose chapter 1 is not in the
    folder: it starts at chapter 2, every lap timed right, and its verdict is not withheld."""
    absent = Session.load(_copy("first_absent", {1: "absent"}))
    paths = _copy("first_trunc", {1: "trunc"})
    s = Session.load(paths)
    assert _names(s.skipped_chapters) == [f"GX01{_REC}.MP4"]
    assert _laps(s) == _laps(absent) and len(_laps(s)) == 4, (_laps(s), _laps(absent))
    assert not chapters.part_of_recording(paths, s.skipped_chapters)
    said = chapters.skipped_notice(s.skipped_chapters, reasons=s.skip_reasons,
                                   loaded=[c.path for c in s.chapters.chapters])
    assert said == (f"Skipped GX01{_REC}.MP4 — its telemetry track couldn't be read (the copy is "
                    "probably incomplete), so the recording starts at chapter 2 and its first "
                    "minutes are missing"), said
    print("test_an_unreadable_first_chapter_starts_the_recording_at_chapter_2 OK")


def test_a_locked_or_vanished_chapter_is_skipped_with_its_own_reason():
    """No permission and not there are not "incomplete": each skip carries the reason that is
    true of THAT file. chmod restored in a finally (a 000 file breaks the temp folder's cleanup)."""
    paths = _copy("locked", {})
    os.chmod(paths[1], 0o000)
    try:
        s = Session.load(paths)
        assert s.skip_reasons == {paths[1]: chapters.SKIP_NO_PERMISSION}, s.skip_reasons
        said = chapters.skipped_notice(s.skipped_chapters, reasons=s.skip_reasons,
                                       loaded=[c.path for c in s.chapters.chapters])
        assert said.startswith(f"Skipped GX02{_REC}.MP4 — Pacer has no permission to read it, so "
                               "the recording jumps across it"), said
    finally:
        os.chmod(paths[1], 0o644)
    gone = _copy("gone", {})
    os.remove(gone[2])                       # a recent row's chapter deleted since
    s = Session.load(gone)
    assert s.skip_reasons == {gone[2]: chapters.SKIP_GONE}, s.skip_reasons
    said = chapters.skipped_notice(s.skipped_chapters, reasons=s.skip_reasons,
                                   loaded=[c.path for c in s.chapters.chapters])
    assert said == (f"Skipped GX03{_REC}.MP4 — the file isn't there any more, so the recording "
                    "ends at chapter 2 and its last minutes are missing"), said
    print("test_a_locked_or_vanished_chapter_is_skipped_with_its_own_reason OK")


def test_nothing_loadable_raises_naming_the_file_it_refused():
    """When no chapter can be chained there is no session: the error carries the FIRST chapter it
    refused (`TelemetryUnreadable.path`), which is what the app names and classifies — on main the
    window named the first chapter that merely looked like video."""
    paths = _copy("all_bad", {1: "trunc", 2: "zero", 3: "absent"})
    try:
        Session.load(paths)
        raised = None
    except Exception as exc:  # noqa: BLE001 — mirrors SessionLoadWorker.run
        raised = exc
    assert isinstance(raised, ingest.TelemetryUnreadable), raised
    assert getattr(raised, "path", None) == paths[0], getattr(raised, "path", None)
    print("test_nothing_loadable_raises_naming_the_file_it_refused OK")


def test_the_library_row_covers_only_the_chapters_read():
    """A row stored from a load that skipped a chapter names only the chapters it MEASURED, as a
    load with that chapter missing does — so it never displaces a row that read the whole
    recording (`library._keeps`), and a later load that reads more replaces it."""
    paths = _copy("row", {3: "trunc"})
    s = Session.load(paths)
    entry = s.library_entry(paths)
    assert _names(entry["paths"]) == _names(paths[:2]), entry["paths"]
    stored = dict(entry, paths=[os.path.abspath(p) for p in paths])
    assert library._keeps(stored, entry), "a skipped-chapter load displaced the fuller row"
    assert not library._keeps(entry, stored)
    print("test_the_library_row_covers_only_the_chapters_read OK")


def test_skipped_notice_words_per_reason_and_place():
    """Names only, no load: the sentence for each reason, and what the skip did to the chain."""
    d = "/r"
    one = [f"{d}/GX01{_REC}.MP4", f"{d}/GX02{_REC}.MP4", f"{d}/GX03{_REC}.MP4"]
    gap = chapters.skipped_notice([one[1]], reasons={one[1]: chapters.SKIP_INCOMPLETE},
                                  loaded=[one[0], one[2]])
    assert gap == (f"Skipped GX02{_REC}.MP4 — its telemetry track couldn't be read (the copy is "
                   "probably incomplete), so the recording jumps across it and a lap timed across "
                   "the gap is wrong"), gap
    # No place to judge (no loaded chapters given): the original sentence, word for word.
    assert chapters.skipped_notice([one[1]]) == (
        f"Skipped GX02{_REC}.MP4 — not a readable video file; analysed the rest of the recording")
    ref = chapters.skipped_notice([one[2]], where="the reference recording",
                                  reasons={one[2]: chapters.SKIP_NO_PERMISSION}, loaded=one[:2])
    assert ref == (f"Skipped GX03{_REC}.MP4 from the reference recording — Pacer has no "
                   "permission to read it, so the reference recording ends at chapter 2 and its "
                   "last minutes are missing"), ref
    two = chapters.skipped_notice(one[1:], reasons=dict.fromkeys(one[1:], chapters.SKIP_GONE),
                                  loaded=one[:1])
    assert two == (f"Skipped 2 files that aren't there any more (GX02{_REC}.MP4, GX03{_REC}.MP4), "
                   "so the recording ends at chapter 1 and its last minutes are missing"), two
    assert chapters.skip_places([one[1]], [one[0], one[2]]) == {one[1]: chapters.PLACE_GAP}
    # The wait a gap puts on the PB says what ends it: the chapter READABLE, not "in this folder".
    absent = chapters.absent_chapters(one, [one[1]])
    assert chapters.gap_wait(absent, [one[1]]) == (
        "; your PB and focus list wait until chapter 2 can be read")
    print("test_skipped_notice_words_per_reason_and_place OK")


def test_absent_chapters_fold_skips_in_as_missing_ones():
    """On a real folder: a skip below the last loaded chapter is a hole like a missing one; past
    it, nothing is chained, so nothing is jumped across — even with a chapter missing below it."""
    folder = os.path.join(_ROOT, "names")
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    p = [os.path.join(folder, f"GX0{c}{_REC}.MP4") for c in (1, 2, 3, 4)]
    for x in (p[0], p[2], p[3]):            # chapter 2 not in the folder
        open(x, "wb").close()
    here = [p[0], p[2], p[3]]
    assert chapters.absent_chapters(here) == [(2, p[1])]
    assert chapters.part_of_recording(here)
    # Chapters 3 and 4 skipped: the load holds chapter 1 alone and jumps across nothing.
    assert chapters.absent_chapters(here, [p[2], p[3]]) == []
    assert not chapters.part_of_recording(here, [p[2], p[3]])
    # Chapter 1 skipped with chapter 2 missing: it starts at chapter 3 — whole for the verdict.
    assert chapters.absent_chapters(here, [p[0]]) == [(1, p[0]), (2, p[1])]
    assert not chapters.part_of_recording(here, [p[0]])
    print("test_absent_chapters_fold_skips_in_as_missing_ones OK")


if __name__ == "__main__":
    test_a_truncated_last_chapter_skips_itself_and_the_rest_loads()
    test_a_skipped_middle_chapter_is_the_missing_chapter_and_no_lap_is_timed_across_it()
    test_an_unreadable_first_chapter_starts_the_recording_at_chapter_2()
    test_a_locked_or_vanished_chapter_is_skipped_with_its_own_reason()
    test_nothing_loadable_raises_naming_the_file_it_refused()
    test_the_library_row_covers_only_the_chapters_read()
    test_skipped_notice_words_per_reason_and_place()
    test_absent_chapters_fold_skips_in_as_missing_ones()
