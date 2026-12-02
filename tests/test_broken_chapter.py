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
    assert said == f"Skipped GX01{_REC}.MP4 (incomplete copy): the recording starts at chapter 2"
    assert data_quality.unread_line(s) == (
        f"1 chapter could not be read and was left out (chapter 1, GX01{_REC}.MP4: its telemetry "
        "track couldn't be read, so the copy is probably incomplete), so the recording starts at "
        "chapter 2 and its first minutes are missing.")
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
        assert said == (f"Skipped GX02{_REC}.MP4 (no permission to read it): the recording "
                        "jumps across it, so a lap timed across the gap is wrong"), said
    finally:
        os.chmod(paths[1], 0o644)
    gone = _copy("gone", {})
    os.remove(gone[2])                       # a recent row's chapter deleted since
    s = Session.load(gone)
    assert s.skip_reasons == {gone[2]: chapters.SKIP_GONE}, s.skip_reasons
    said = chapters.skipped_notice(s.skipped_chapters, reasons=s.skip_reasons,
                                   loaded=[c.path for c in s.chapters.chapters])
    assert said == f"Skipped GX03{_REC}.MP4 (not there any more): the recording ends at chapter 2"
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


def _main_row(entry: dict, paths: list[str], best: float, track: str | None = None) -> dict:
    """A Library row exactly as v0.44.0 (`origin/main`) writes one — the key set and order of its
    `library._norm_entry`, captured as a literal, not imported: EVERY chapter path it was handed
    (a 0-byte one too, which its load skipped), and no `unread`. Its clock and lap count are those
    of the load `entry` measured, which is what v0.44.0 measured of the same files."""
    return {"fingerprint": entry["fingerprint"], "stem": entry["stem"], "track": track,
            "date": entry["date"], "start_ms": entry["start_ms"], "rotation": -1,
            "lap_count": entry["lap_count"], "best": best, "theoretical": None,
            "ideal_version": 2, "verified": True, "degraded": False, "dropout": False,
            "paths": [os.path.abspath(p) for p in paths]}


def _upsert(row: dict, entry: dict) -> dict:
    """The stored row after `entry` is upserted over `row` (the Library's own `upsert`)."""
    index = {"version": library.VERSION, "entries": [row]}
    library.upsert(index, entry)
    return index["entries"][0]


def test_a_library_row_is_kept_back_only_for_chapters_it_read():
    """A stored row is kept back only when it DEMONSTRABLY read a chapter the new load did not
    (`library._keeps`). `paths` stays every chapter the load was handed, as every version wrote it;
    `unread` says which were not read, and a chapter the new load finds NOT VIDEO was never read by
    any version, so it is coverage on neither side (wave 42 review: a row v0.44.0 wrote for a
    recording with a 0-byte chapter could never be updated again)."""
    # (i) a row v0.44.0 wrote — a 0-byte chapter 1 (S) or 3 (E) among its paths — re-measured by
    # this build after a start-line edit: the row takes the new best and gains `unread`.
    for case, chapter in (("row_S", 1), ("row_E", 3)):
        paths = _copy(case, {chapter: "zero"})
        entry = Session.load(paths).library_entry(paths)
        assert _names(entry["paths"]) == _names(paths) and entry["unread"] == [chapter], entry
        stored = _upsert(_main_row(entry, paths, 99.0), dict(entry, best=44.870))
        assert stored["best"] == 44.870 and stored["unread"] == [chapter], (case, stored)
        assert "never_read" not in stored, "a transient key was stored"
        # (ii) …that row rewritten in v0.44.0's shape (the field dropped on its save), then
        # re-opened here: still updated.
        main_shape = {k: v for k, v in stored.items() if k != "unread"}
        again = _upsert(main_shape, dict(entry, best=44.860))
        assert again["best"] == 44.860 and again["unread"] == [chapter], (case, again)
    # (iii) the whole recording first, then a re-open with chapter 3 now truncated: the fuller
    # row is kept, and the store's bytes do not change.
    import json
    paths = _copy("row_T", {3: "trunc"})
    entry = Session.load(paths).library_entry(paths)
    assert entry["unread"] == [3] and "never_read" not in entry, entry
    index = {"version": library.VERSION, "entries": [_main_row(entry, paths, 44.874)]}
    before = json.dumps(index, sort_keys=False)
    library.upsert(index, entry)
    assert json.dumps(index, sort_keys=False) == before, "a partial re-open displaced the fuller row"
    # (iv) truncated first, then re-copied whole: the row is replaced and `unread` goes.
    partial = library._norm_entry(entry)
    whole_paths = _copy("row_W", {})
    whole = Session.load(whole_paths).library_entry(whole_paths)
    stored = _upsert(partial, dict(whole, fingerprint=partial["fingerprint"]))
    assert "unread" not in stored and stored["best"] == whole["best"], stored
    # (v) THE DATA LOSS the third review found: the WHOLE recording filed, then re-opened with
    # chapter 3 — or chapter 2 — replaced by a 0-byte file. `never_read` must not discount a
    # chapter the stored row really read: the 6-lap row and its best are kept, the store's bytes
    # do not change, the open is a re-open, and it claims no PB.
    whole_paths = _copy("row_full", {})
    whole = Session.load(whole_paths).library_entry(whole_paths)
    filed = _main_row(whole, whole_paths, whole["best"], track="Atlantic Test")
    for chapter in (3, 2):
        paths = _copy(f"row_stub{chapter}", {chapter: "zero"})
        entry = dict(Session.load(paths).library_entry(paths), track="Atlantic Test")
        assert entry["never_read"] == [f"GX0{chapter}{_REC}.MP4"], entry
        assert entry["lap_count"] < filed["lap_count"] and entry["best"] > filed["best"], entry
        index = {"version": library.VERSION, "entries": [dict(filed)]}
        before = json.dumps(index)
        library.upsert(index, entry)
        assert json.dumps(index) == before, f"chapter {chapter} stubbed displaced the whole row"
        assert library.first_open_verdict(
            demo=False, excluded=False, new=False,
            partial=chapters.part_of_recording(paths, [paths[chapter - 1]]), verified=True,
            track="Atlantic Test") in (library.Verdict.REOPEN, library.Verdict.PART_KNOWN)
        assert library.pb_moment_for(True, index, "Atlantic Test", entry["best"],
                                     fingerprint_key=entry["fingerprint"]) is None, chapter
    # …and the transient key never reaches a stored file.
    store = os.path.join(_ROOT, "never_read_store.json")
    library.upsert_and_save(entry, store)
    with open(store, encoding="utf-8") as f:
        assert "never_read" not in f.read()
    print("test_a_library_row_is_kept_back_only_for_chapters_it_read OK")


def test_skipped_notice_words_per_reason_and_place():
    """Names only, no load: the sentence for each reason, and what the skip did to the chain."""
    d = "/r"
    one = [f"{d}/GX01{_REC}.MP4", f"{d}/GX02{_REC}.MP4", f"{d}/GX03{_REC}.MP4"]
    # THE STATUS LINE'S CLAUSE: short, what waits on it FIRST — the bar clips (wave 42 review).
    gap = chapters.skipped_notice([one[1]], reasons={one[1]: chapters.SKIP_INCOMPLETE},
                                  loaded=[one[0], one[2]],
                                  wait="your PB and focus list wait until chapter 2 can be read")
    assert gap == (f"Skipped GX02{_REC}.MP4 (incomplete copy): your PB and focus list wait until "
                   "chapter 2 can be read; the recording jumps across it"), gap
    # No place to judge (no loaded chapters given): the rest was analysed.
    assert chapters.skipped_notice([one[1]]) == (
        f"Skipped GX02{_REC}.MP4 (not video); analysed the rest of the recording")
    ref = chapters.skipped_notice([one[2]], where="the reference recording",
                                  reasons={one[2]: chapters.SKIP_NO_PERMISSION}, loaded=one[:2])
    assert ref == (f"Skipped GX03{_REC}.MP4 from the reference recording (no permission to read "
                   "it): the reference recording ends at chapter 2"), ref
    two = chapters.skipped_notice(one[1:], reasons=dict.fromkeys(one[1:], chapters.SKIP_GONE),
                                  loaded=one[:1])
    assert two == (f"Skipped 2 files (GX02{_REC}.MP4, GX03{_REC}.MP4; not there any more): the "
                   "recording ends at chapter 1"), two
    # THE FULL SENTENCE, by place (`chapters.unread_parts`): what DATA TRUST, the report and the
    # copied summary say.
    loaded = {chapters.PLACE_LEAD: one[1:], chapters.PLACE_GAP: [one[0], one[2]],
              chapters.PLACE_TRAIL: one[:2]}
    want = {chapters.PLACE_LEAD: "the recording starts at chapter 2 and its first minutes are "
                                 "missing",
            chapters.PLACE_GAP: "the recording closes over the gap: a lap timed across it is "
                                "wrong, and no personal best is judged until chapter 2 can be read",
            chapters.PLACE_TRAIL: "the recording ends at chapter 2 and its last minutes are "
                                  "missing"}
    for place, which in ((chapters.PLACE_LEAD, one[0]), (chapters.PLACE_GAP, one[1]),
                         (chapters.PLACE_TRAIL, one[2])):
        n = chapters.unread_numbers([which])[0]
        assert chapters.unread_parts([which], loaded=loaded[place]) == (
            "1 chapter", f" could not be read and was left out (chapter {n}, "
            f"{os.path.basename(which)}: not a readable video file), so {want[place]}"), place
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


def _cut(path: str, out: str, at: int) -> str:
    with open(path, "rb") as f:
        data = f.read()
    with open(out, "wb") as f:
        f.write(data[:at])
    return out


def _top_boxes(path: str) -> dict[bytes, tuple[int, int]]:
    with open(path, "rb") as f:
        data = f.read()
    at, out = 0, {}
    while at + 8 <= len(data):
        size = int.from_bytes(data[at:at + 4], "big")
        out[data[at + 4:at + 8]] = (at, size)
        at += size
    return out


def test_a_complete_video_without_telemetry_is_not_called_incomplete():
    """A COMPLETE video with no GoPro telemetry in it (an edited or exported copy wearing a chapter
    name) is not an incomplete copy; a copy cut short is, wherever it was cut. `chapters.mp4_shape`
    walks the top-level boxes: every box inside the file, one a `moov`, is complete. The first
    version only checked that the moov's HEADER fitted, so a chapter cut one byte inside its moov,
    or a fast-start remux (moov first) cut to 60 %, read as a video with no telemetry (the cases of
    the review's `moovcut.py`)."""
    import subprocess
    ffmpeg = shutil.which("ffmpeg") or "ffmpeg"
    paths = _copy("exported", {})
    subprocess.run([ffmpeg, "-nostdin", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
                    "color=c=black:s=160x90:r=30", "-t", "1", "-c:v", "libx264", "-pix_fmt",
                    "yuv420p", "-f", "mp4", paths[1]], check=True)
    assert chapters.mp4_shape(paths[1]) == chapters.MP4_COMPLETE
    s = Session.load(paths)
    assert s.skip_reasons == {paths[1]: chapters.SKIP_NO_TELEMETRY}, s.skip_reasons
    line = data_quality.unread_line(s)
    assert "a video with no GoPro telemetry in it, such as an edited or exported copy" in line, line
    assert "incomplete" not in line, line
    # A real chapter, cut short in every place the review cut one: always the incomplete copy.
    src = _source()[1]
    size = os.path.getsize(src)
    moov_at, moov_size = _top_boxes(src)[b"moov"]
    assert moov_at + moov_size == size, "the case has no teeth: the moov is not the last box"
    folder = os.path.join(_ROOT, "moovcut")
    os.makedirs(folder)
    for name, at in (("cut_moov_10", moov_at + 10), ("cut_moov_half", moov_at + moov_size // 2),
                     ("cut_last_byte", size - 1), ("cut_before_moov", moov_at - 1)):
        cut = _cut(src, os.path.join(folder, f"{name}_GX02{_REC}.MP4"), at)
        assert chapters.mp4_shape(cut) == chapters.MP4_CUT, name
        assert ingest.chapter_refusal(cut) == chapters.SKIP_INCOMPLETE, name
    assert ingest.chapter_refusal(src) is None and chapters.mp4_shape(src) == chapters.MP4_COMPLETE
    # A fast-start remux (moov FIRST), whole and cut to 60 %.
    fast = os.path.join(folder, f"fast_GX02{_REC}.MP4")
    subprocess.run([ffmpeg, "-nostdin", "-loglevel", "error", "-y", "-i", src, "-map", "0:v",
                    "-c", "copy", "-movflags", "+faststart", fast], check=True)
    boxes = _top_boxes(fast)
    assert boxes[b"moov"][0] < boxes[b"mdat"][0], "the case has no teeth: not fast-start"
    assert chapters.mp4_shape(fast) == chapters.MP4_COMPLETE
    assert ingest.chapter_refusal(fast) == chapters.SKIP_NO_TELEMETRY
    cut = _cut(fast, os.path.join(folder, f"fast60_GX02{_REC}.MP4"),
               int(os.path.getsize(fast) * 0.6))
    assert chapters.mp4_shape(cut) == chapters.MP4_CUT
    assert ingest.chapter_refusal(cut) == chapters.SKIP_INCOMPLETE
    print("test_a_complete_video_without_telemetry_is_not_called_incomplete OK")


def test_a_published_figure_is_never_measured_on_part_of_a_recording():
    """THE FOOTAGE GATE. Before wave 42 an unreadable chapter failed the load, and so every check
    that re-measures a published figure; now the app skips it, so every such loader goes through
    `Session.load_whole` (or `chapters.whole_or_raise` on a window's session), which refuses a load
    that skipped anything. Planted: a truncated chapter 3. And every loader of the real-footage
    checks, the golden dump and the measurement tools is that call, never a bare `Session.load`."""
    import ast
    paths = _copy("gate", {3: "trunc"})
    try:
        Session.load_whole(paths, "the planted set")
        raised = None
    except chapters.IncompleteRecording as exc:
        raised = str(exc)
    assert raised and raised.startswith("the planted set: 1 chapter could not be read") \
        and f"GX03{_REC}.MP4" in raised, raised
    assert Session.load_whole(_copy("gate_whole", {})).skipped_chapters == []
    # WHAT MAIN REFUSED, STILL REFUSES — and nothing more: a not-video chapter was skipped by the
    # load before wave 42 and the gates measured the rest, so it passes, at any place.
    for chapter in (1, 2, 3):
        s = Session.load_whole(_copy(f"gate_zero{chapter}", {chapter: "zero"}))
        assert _names(s.skipped_chapters) == [f"GX0{chapter}{_REC}.MP4"], s.skipped_chapters
    # …and every kind main raised on is refused, naming the file.
    locked = _copy("gate_locked", {})
    os.chmod(locked[1], 0o000)
    try:
        cases = [(locked, f"GX02{_REC}.MP4")]
        gone = _copy("gate_gone", {})
        os.remove(gone[2])
        cases.append((gone, f"GX03{_REC}.MP4"))
        for paths_k, name in cases:
            try:
                Session.load_whole(paths_k)
                refused = None
            except chapters.IncompleteRecording as exc:
                refused = str(exc)
            assert refused and name in refused, (name, refused)
    finally:
        os.chmod(locked[1], 0o644)
    # THE SCAN. The files come from where the footage checks are REGISTERED (tests/CMakeLists.txt's
    # `add_footage_test`), plus every tool under studio/dev and its probes; a call is found by the
    # AST, through any alias `Session` or the session module was imported as.
    import re
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with open(os.path.join(root, "tests", "CMakeLists.txt"), encoding="utf-8") as f:
        footage = sorted(set(re.findall(r"^\s*add_footage_test\((\w+)\s", f.read(), re.M)))
    assert len(footage) >= 8, footage
    dev = os.path.join(root, "studio", "dev")
    files = ([os.path.join(root, "tests", f"{n}.py") for n in footage]
             + [os.path.join(dev, n) for n in sorted(os.listdir(dev)) if n.endswith(".py")]
             + [os.path.join(dev, "probes", n) for n in sorted(os.listdir(os.path.join(dev, "probes")))
                if n.endswith(".py")])
    assert len(files) > 40, len(files)

    def calls(tree):
        cls, mods = {"Session"}, set()
        for n in ast.walk(tree):
            if isinstance(n, ast.ImportFrom) and (n.module or "").endswith("session"):
                cls |= {a.asname or a.name for a in n.names if a.name == "Session"}
            if isinstance(n, (ast.Import, ast.ImportFrom)):
                mods |= {a.asname or a.name.split(".")[-1] for a in n.names
                         if a.name.split(".")[-1] == "session"}
        bare, gated = [], 0
        for n in ast.walk(tree):
            f = n.func if isinstance(n, ast.Call) else n.value if isinstance(n, ast.Assign) else None
            if not isinstance(f, ast.Attribute):
                continue
            owner = f.value
            on_session = ((isinstance(owner, ast.Name) and owner.id in cls)
                          or (isinstance(owner, ast.Attribute) and owner.attr == "Session"
                              and isinstance(owner.value, ast.Name) and owner.value.id in mods))
            if f.attr == "load" and on_session:
                bare.append(n.lineno)
            if isinstance(n, ast.Call) and f.attr in ("load_whole", "whole_or_raise"):
                gated += 1
        return bare, gated

    for path in files:
        with open(path, encoding="utf-8") as f:
            source = f.read()
        tree = ast.parse(source)
        bare, gated = calls(tree)
        rel = os.path.relpath(path, root)
        assert not bare, f"{rel} loads with a bare Session.load at lines {bare}"
        window = any(isinstance(n, ast.Call) and getattr(n.func, "id", None) == "StudioWindow"
                     for n in ast.walk(tree))
        if window and (path.startswith(os.path.join(root, "tests"))
                       or path.endswith("media_capture.py")):
            assert gated, f"{rel} opens footage in a window with no whole_or_raise call"
    print("test_a_published_figure_is_never_measured_on_part_of_a_recording OK")


def test_an_in_band_join_lap_is_never_counted():
    """THE JOIN, IN BAND. On 3 chapters / 6 laps the lap at a skipped chapter's join falls out of
    the band; on 8 chapters / 14 laps with chapter 3 truncated it does not — 43.67 s over 960 m in
    the reviewer's probe, faster than the real best — so the second guard is the one that holds:
    `chapter_gap_notes` flags it (in the words for a chapter that could not be read) and it is kept
    out of the best, the ideal lap's donors, the consistency set PACE counts, and wears the CSV's
    chapter-gap flag."""
    from studio import export_data
    from studio.dev import synth_gopro as sg
    src = os.path.join(_ROOT, "src8")
    saved = sg.RECORDING_NUMBER
    sg.RECORDING_NUMBER = 9308
    try:
        sg.generate(src, laps=14, chapters=8)
    finally:
        sg.RECORDING_NUMBER = saved
    folder = os.path.join(_ROOT, "n8_cut3")
    os.makedirs(folder)
    paths = []
    for c in range(1, 9):
        name = f"GX{c:02d}9308.MP4"
        with open(os.path.join(src, name), "rb") as f:
            data = f.read()
        with open(os.path.join(folder, name), "wb") as f:
            f.write(data[: len(data) // 2] if c == 3 else data)
        paths.append(os.path.join(folder, name))
    s = Session.load(paths)
    notes = s.chapter_gap_notes()
    assert len(notes) == 1, notes
    (join, note), = notes.items()
    assert join in s.valid_lap_ids(), "the case has no teeth: the join lap is not in band"
    assert note == (f"Lap {join + 1} was timed across a chapter that could not be read "
                    "(chapter 3, GX039308.MP4), so its time is wrong and it is kept out of the "
                    "bests."), note
    assert s.lap_out_of_bests(join)
    assert s.best_lap_id() != join and join not in s.bests.best_candidate_ids()
    assert s.lap_time(join) < s.lap_time(s.best_lap_id()), "it would have been the best"
    sb = s.ideal_segment_bests()
    assert sb is not None and join not in sb.lap_ids, "the join lap donated to the ideal lap"
    assert join not in s.consistency_lap_ids()
    assert s.stats.pace().n == len(s.consistency_lap_ids())
    _headers, rows = export_data.laps_table(s)
    flags = {lap: cells[4] for lap, cells in rows}
    assert flags[join] == export_data.GAP_FLAG, flags
    assert [lap for lap, f in flags.items() if f == export_data.GAP_FLAG] == [join]
    print("test_an_in_band_join_lap_is_never_counted OK")


def test_every_personal_best_sentence_says_a_chapter_could_not_be_read():
    """The coordinator's ruling (wave 42, the owner can reverse it): a session that could not read
    a chapter keeps its row and its verdict — the laps read are real — but every PB sentence about
    it says it is the best among the laps that could be read, and so does its Library row, which
    records the chapters (`unread`, a new additive field a build from before reads and drops)."""
    fmt = "{:.3f}".format
    standing = {"kind": "behind", "track": "Atlantic Test", "best": 45.278, "prior": 45.0,
                "gap": 0.278, "unread": [3]}
    text = library.pb_standing_text(standing, fmt)
    assert text == ("Best lap 45.278 at Atlantic Test, 0.28 s off your personal best there "
                    "(45.000), among the laps that could be read — chapter 3 could not be."), text
    # The status line's clause: the SHORT qualifier right after the figure — the bar clips.
    assert library.pb_standing_notice(standing, fmt) == (
        "Best lap 45.278 at Atlantic Test, 0.28 s off your personal best there (45.000) — "
        "chapter 3 not read")
    # The share card's mark carries it too (`share_card.pb_mark`).
    from studio import share_card
    beat_one = {"kind": "beat", "track": "Atlantic Test", "best": 44.5, "prior": 45.0,
                "improvement": 0.5, "unread": [3]}
    assert share_card.pb_mark(beat_one, 44.5, "2026-08-30") == (
        "NEW PB · −0.50 s vs 30 Aug · chapter 3 not read")
    assert share_card.pb_mark({k: v for k, v in beat_one.items() if k != "unread"}, 44.5,
                              "2026-08-30") == "NEW PB · −0.50 s vs 30 Aug"
    beat = {"kind": "beat", "track": "Atlantic Test", "best": 44.5, "prior": 45.0,
            "improvement": 0.5, "unread": [1, 3]}
    title, body = library.pb_moment_text(beat, fmt)
    assert title == "New personal best!", title
    assert body.endswith(", among the laps that could be read — chapters 1 and 3 could not be."), body
    # Without the field, every sentence is what it always was.
    plain = {k: v for k, v in standing.items() if k != "unread"}
    assert "could be read" not in library.pb_standing_text(plain, fmt)
    # The row: written by the load, kept by the store, said in the Library and the welcome.
    paths = _copy("pbrow", {3: "trunc"})
    entry = Session.load(paths).library_entry(paths)
    assert entry["unread"] == [3], entry
    row = library._norm_entry(entry)
    assert row["unread"] == [3] and library._valid_entry(row)
    label, _way, tag = library.track_text(row, set())
    assert tag.endswith("· chapter 3 not read"), (label, tag)
    whole = Session.load(_copy("pbrow_whole", {}))
    clean = library._norm_entry(whole.library_entry(_copy("pbrow_whole", {})))
    assert "unread" not in clean, "a whole load's row gained a key"
    assert library._norm_entry({**clean, "unread": "3"}) == clean, "a bad value is dropped"
    print("test_every_personal_best_sentence_says_a_chapter_could_not_be_read OK")


def test_the_chip_and_the_sentences_count_chapters_alike():
    """The video chip counts the recording's own chapters when one was skipped (it said "chapter 1
    of 2" over GX02 while the notice beside it said chapter 1 was not read); a whole recording's
    chip is unchanged. Two chapters skipped for different reasons each keep their own; and the
    footage gate's refusal places an end skip as an end, not a gap (wave 42 review)."""
    loaded = [f"/r/GX0{c}{_REC}.MP4" for c in (2, 3)]
    assert chapters.chapter_chip(loaded, 0, [f"/r/GX01{_REC}.MP4"]) == "chapter 2"
    assert chapters.chapter_chip(loaded, 1, [f"/r/GX01{_REC}.MP4"]) == "chapter 3"
    whole = [f"/r/GX0{c}{_REC}.MP4" for c in (1, 2, 3)]
    assert chapters.chapter_chip(whole, 1) == chapters.format_chapter(1, 3) == "chapter 2 of 3"
    one, four = f"/r/GX01{_REC}.MP4", f"/r/GX04{_REC}.MP4"
    parts = chapters.unread_parts([one, four], reasons={one: chapters.SKIP_NOT_VIDEO,
                                                        four: chapters.SKIP_INCOMPLETE},
                                  loaded=[f"/r/GX0{c}{_REC}.MP4" for c in (2, 3)])
    assert parts == ("2 chapters", f" could not be read and were left out (chapter 1, GX01{_REC}.MP4: "
                     f"not a readable video file; chapter 4, GX04{_REC}.MP4: its telemetry track "
                     "couldn't be read, so the copy is probably incomplete), so the recording is "
                     "missing its first and last minutes"), parts
    paths = _copy("gate_end", {3: "trunc"})
    try:
        Session.load_whole(paths)
        said = ""
    except chapters.IncompleteRecording as exc:
        said = str(exc)
    assert "ends at chapter 2" in said and "closes over the gap" not in said, said
    print("test_the_chip_and_the_sentences_count_chapters_alike OK")


def test_one_two_and_three_chapters_each_read_right():
    """Every sentence this change added agrees with its count at one, two and three chapters —
    the class `tests/test_plural_copy.py` guards, rendered here for the reasons that change with
    it ("its telemetry track" / "their telemetry tracks", "read it" / "read them")."""
    loaded = [f"/r/GX01{_REC}.MP4", f"/r/GX05{_REC}.MP4"]
    for n, count, verb in ((1, "1 chapter", "was"), (2, "2 chapters", "were"),
                           (3, "3 chapters", "were")):
        skipped = [f"/r/GX0{c}{_REC}.MP4" for c in range(2, 2 + n)]
        for code, one, many in ((chapters.SKIP_INCOMPLETE, "its telemetry track couldn't be read, "
                                 "so the copy is", "their telemetry tracks couldn't be read, so "
                                 "the copies are"),
                                (chapters.SKIP_NO_PERMISSION, "Pacer has no permission to read it)",
                                 "Pacer has no permission to read them)"),
                                (chapters.SKIP_NOT_VIDEO, "not a readable video file)",
                                 "not readable video files)")):
            reasons = dict.fromkeys(skipped, code)
            text = chapters.unread_sentence(skipped, reasons=reasons, loaded=loaded)
            assert text.startswith(f"{count} could not be read and {verb} left out"), text
            assert (one if n == 1 else many) in text, (n, code, text)
            short = chapters.skipped_notice(skipped, reasons=reasons, loaded=loaded)
            assert short.startswith("Skipped GX02" if n == 1 else f"Skipped {n} files"), short
            if code == chapters.SKIP_NO_PERMISSION:
                assert ("read it)" if n == 1 else "read them)") in short, short
        nums = chapters.unread_numbers(skipped)
        which = {1: "chapter 2", 2: "chapters 2 and 3", 3: "chapters 2, 3 and 4"}[n]
        assert library.unread_short({"unread": nums}) == f"{which} not read"
        assert library.unread_qualifier({"unread": nums}).endswith(f"{which} could not be")
    print("test_one_two_and_three_chapters_each_read_right OK")


if __name__ == "__main__":
    test_a_truncated_last_chapter_skips_itself_and_the_rest_loads()
    test_a_skipped_middle_chapter_is_the_missing_chapter_and_no_lap_is_timed_across_it()
    test_an_unreadable_first_chapter_starts_the_recording_at_chapter_2()
    test_a_locked_or_vanished_chapter_is_skipped_with_its_own_reason()
    test_nothing_loadable_raises_naming_the_file_it_refused()
    test_a_library_row_is_kept_back_only_for_chapters_it_read()
    test_skipped_notice_words_per_reason_and_place()
    test_absent_chapters_fold_skips_in_as_missing_ones()
    test_a_complete_video_without_telemetry_is_not_called_incomplete()
    test_a_published_figure_is_never_measured_on_part_of_a_recording()
    test_an_in_band_join_lap_is_never_counted()
    test_every_personal_best_sentence_says_a_chapter_could_not_be_read()
    test_the_chip_and_the_sentences_count_chapters_alike()
    test_one_two_and_three_chapters_each_read_right()
