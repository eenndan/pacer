"""Which of several items handed over at once opens, and what is said about the others — Qt-free.

THE DEFECT (wave 42): `StudioWindow._open_recordings` opened the FIRST group blindly. A drop of a
file that is not video followed by a real recording loaded the junk, failed, and never tried or
mentioned the recording; over an open session the status line said "Dropped 2 recordings — opened
recording 0002…" for 6 s while 0002 had failed. The rule now: open the first item that CAN be
opened, in the order given; say which only once it has loaded, and name every other item set aside
with a few words of why; if none can be opened, say so once, naming each.

Pinned here, without a window:
  * `ingest.load_refusals` is `Session.load`'s own first gate asked ahead of the load: on a junk
    file + a real two-chapter recording it refuses exactly what the load then skips, with the same
    reason codes, and refusing EVERY path is exactly when the load raises;
  * `chapters.open_candidates` / `open_order`: a recording is refused only when every chapter is;
    the try order skips refused items and keeps the order given; all refused -> the first alone;
    a folder with no .MP4 is its own item and its own reason;
  * `chapters.opened_notice` / `none_opened_message`: the words, grouped by reason, capped like a
    skip sentence, in the skip sentences' vocabulary;
  * `chapters.folder_mp4s`: one level, .MP4 files only, sorted — the drop's folder rule, which the
    command line now shares.

Small synthetics only (one 2-chapter, 4-lap synth_gopro recording). Run:
    python tests/test_open_choice.py
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from studio import chapters  # noqa: E402

_NOT_VIDEO = b'{"this": "is json, not video"}' + b"\x00" * 64


def _write(path: str, blob: bytes = _NOT_VIDEO) -> str:
    with open(path, "wb") as f:
        f.write(blob)
    return path


def _recording(out: str, rec: int = 9411) -> list[str]:
    from studio.dev import synth_gopro as sg
    saved = sg.RECORDING_NUMBER
    sg.RECORDING_NUMBER = rec
    try:
        sg.generate(out, laps=4, chapters=2)
    finally:
        sg.RECORDING_NUMBER = saved
    return [os.path.join(out, f"GX{c:02d}{rec:04d}.MP4") for c in (1, 2)]


def test_the_gate_asked_ahead_is_the_loads_own():
    """`load_refusals` must agree with `Session.load` — the reason codes it skips with, and the
    all-refused case in which it raises — or the app would set aside a recording that opens, or
    try one it already knows fails."""
    from studio import ingest
    from studio.session import Session
    with tempfile.TemporaryDirectory(prefix="open_choice_") as d:
        good = _recording(os.path.join(d, "rec"))
        junk = _write(os.path.join(d, "rec", "notes.MP4"))
        gone = os.path.join(d, "rec", "GX039411.MP4")      # never written
        asked = [*good, junk, gone]
        refused = ingest.load_refusals(asked)
        assert refused == {junk: chapters.SKIP_NOT_VIDEO, gone: chapters.SKIP_GONE}, refused
        session = Session.load(asked)
        assert session.skip_reasons == refused, (session.skip_reasons, refused)
        # Every path refused: the gate says so, and the load raises at that very gate.
        assert ingest.load_refusals([junk, gone]) == {junk: chapters.SKIP_NOT_VIDEO,
                                                      gone: chapters.SKIP_GONE}
        try:
            Session.load([junk, gone])
        except (ValueError, ingest.TelemetryUnreadable):
            pass
        else:
            raise AssertionError("a load the gate refuses entirely opened")
    print("test_the_gate_asked_ahead_is_the_loads_own OK")


def test_the_first_item_that_can_open_is_the_one_tried():
    """Refused items are set aside without a load; the order given is kept; a recording with ONE
    readable chapter is not refused (the load skips the rest); all refused -> the first alone, so
    the user is shown the loader's own failure."""
    with tempfile.TemporaryDirectory(prefix="open_choice_") as d:
        empty = os.path.join(d, "empty")
        os.makedirs(empty)
        groups = [["/r/GX010002.MP4"], ["/r/GX010001.MP4", "/r/GX020001.MP4"], ["/r/notes.MP4"],
                  [empty]]
        refusals = {"/r/GX010002.MP4": chapters.SKIP_NOT_VIDEO,
                    "/r/GX010001.MP4": chapters.SKIP_INCOMPLETE,   # chapter 2 still reads
                    "/r/notes.MP4": chapters.SKIP_NOT_VIDEO}
        cands = chapters.open_candidates(
            groups, list, lambda paths: {p: refusals[p] for p in paths if p in refusals})
        assert [c.refused for c in cands] == [chapters.SKIP_NOT_VIDEO, None,
                                              chapters.SKIP_NOT_VIDEO,
                                              chapters.ASIDE_EMPTY_FOLDER], cands
        assert chapters.open_order(cands) == [1]
        # The expansion is what is gated: a lone chapter whose sibling on disk reads is NOT refused.
        cands = chapters.open_candidates([["/r/GX010001.MP4"]],
                                         lambda g: [*g, "/r/GX020001.MP4"],
                                         lambda paths: {"/r/GX010001.MP4": chapters.SKIP_GONE})
        assert cands[0].refused is None and cands[0].paths == ("/r/GX010001.MP4",
                                                                "/r/GX020001.MP4")
        # Two refused with DIFFERENT reasons: the recording is refused, said as "unreadable".
        cands = chapters.open_candidates(
            [["/r/GX010007.MP4", "/r/GX020007.MP4"], ["/r/b.MP4"]], list,
            lambda paths: {p: (chapters.SKIP_GONE if "GX01" in p else chapters.SKIP_NO_PERMISSION)
                           for p in paths})
        assert [c.refused for c in cands] == [chapters.SKIP_UNREADABLE,
                                              chapters.SKIP_NO_PERMISSION]
        assert chapters.open_order(cands) == [0]
        assert chapters.open_order([]) == []
    print("test_the_first_item_that_can_open_is_the_one_tried OK")


def test_the_words_name_every_item_set_aside_and_why():
    C = chapters.OpenCandidate
    cands = [C(("/r/GX010002.MP4",), chapters.SKIP_NOT_VIDEO),
             C(("/r/GX010001.MP4", "/r/GX020001.MP4")),
             C(("/r/GX010009.MP4",)),
             C(("/r/GX019003.MP4", "/r/GX029003.MP4")),
             C(("/r/clip.mp4",), chapters.SKIP_NO_TELEMETRY)]
    # The third was TRIED before the second opened, and its load failed past the gate.
    failed = {("/r/GX010009.MP4",): chapters.ASIDE_FAILED}
    assert chapters.opened_notice(cands, 1, failed) == (
        "Opened recording 0001 · 2 chapters; set aside GX010002.MP4 (not video); GX010009.MP4 "
        "(couldn't be opened); recording 9003 · 2 chapters (another recording — open it "
        "separately); clip.mp4 (no GoPro telemetry).")
    # One item: nothing to set aside, nothing said beyond the load's own notice.
    assert chapters.opened_notice([cands[1]], 0, {}) is None
    # Nothing opened: each named once, grouped by reason, capped like a skip sentence.
    junk = [C((f"/r/notes{i:03d}.mp4",), chapters.SKIP_NOT_VIDEO) for i in range(100)]
    assert chapters.none_opened_message(junk, {}) == (
        "None of these could be opened: notes000.mp4, notes001.mp4, notes002.mp4, +97 more "
        "(not video).")
    with tempfile.TemporaryDirectory(prefix="open_choice_") as d:
        empty = os.path.join(d, "DCIM")
        os.makedirs(empty)
        both = [C((empty,), chapters.ASIDE_EMPTY_FOLDER),
                C(("/r/GX010002.MP4",), chapters.SKIP_GONE)]
        assert chapters.none_opened_message(both, {}) == (
            "None of these could be opened: DCIM/ (no .MP4 files in it); GX010002.MP4 (not there "
            "any more).")
    print("test_the_words_name_every_item_set_aside_and_why OK")


def test_items_nobody_named_that_are_not_recordings_are_set_aside_quietly():
    """What a FOLDER held that the gate proves is not a recording — ordinarily the app's own exports,
    saved beside the recording by default — is set aside and NOT named; only a refused item can be
    quiet; and when nothing opens and everything was quiet, they are named after all, or the
    failure would be about nothing."""
    C = chapters.OpenCandidate
    cands = chapters.open_candidates(
        [["/r/GX010001.MP4"], ["/r/GX010001_lap2_overlay.mp4"], ["/r/GX010009.MP4"]], list,
        lambda paths: {p: chapters.SKIP_NO_TELEMETRY for p in paths if "overlay" in p},
        quiet=lambda group: True)
    assert [c.quiet for c in cands] == [False, True, False], cands   # never one that can open
    assert chapters.opened_notice(cands, 0, {}) == (
        "Opened recording 0001; set aside GX010009.MP4 (another recording — open it separately).")
    assert chapters.opened_notice(cands[:2], 0, {}) is None
    quiet = [C(("/r/a_overlay.mp4",), chapters.SKIP_NO_TELEMETRY, quiet=True),
             C(("/r/notes.MP4",), chapters.SKIP_NOT_VIDEO, quiet=True)]
    assert chapters.none_opened_message(quiet, {}) == (
        "None of these could be opened: a_overlay.mp4 (no GoPro telemetry); notes.MP4 (not "
        "video).")
    mixed = [quiet[0], C(("/r/GX010002.MP4",), chapters.SKIP_GONE)]
    assert chapters.none_opened_message(mixed, {}) == (
        "None of these could be opened: GX010002.MP4 (not there any more).")
    print("test_items_nobody_named_that_are_not_recordings_are_set_aside_quietly OK")


def test_a_folder_opens_as_the_mp4_files_directly_inside_it():
    with tempfile.TemporaryDirectory(prefix="open_choice_") as d:
        for n in ("GX020001.MP4", "GX010001.MP4", "notes.txt", "clip.mp4"):
            _write(os.path.join(d, n))
        os.makedirs(os.path.join(d, "inner"))
        _write(os.path.join(d, "inner", "GX010005.MP4"))
        os.makedirs(os.path.join(d, "fake.MP4"))           # a folder wearing the name
        assert [os.path.basename(p) for p in chapters.folder_mp4s(d)] == [
            "GX010001.MP4", "GX020001.MP4", "clip.mp4"]
        assert chapters.folder_mp4s(os.path.join(d, "nowhere")) == []
    print("test_a_folder_opens_as_the_mp4_files_directly_inside_it OK")


if __name__ == "__main__":
    test_the_gate_asked_ahead_is_the_loads_own()
    test_the_first_item_that_can_open_is_the_one_tried()
    test_the_words_name_every_item_set_aside_and_why()
    test_items_nobody_named_that_are_not_recordings_are_set_aside_quietly()
    test_a_folder_opens_as_the_mp4_files_directly_inside_it()
