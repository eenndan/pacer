"""WEB-74: the desktop's words for the chapters a load skipped and the chapters whose telemetry does
not cover their video — fixtures/unread.json, replayed by check.mjs through ./unread.ts.

Each seeded case is the REAL desktop functions on a stand-in session: `skipped_chapters` /
`skip_reasons` as `Session.load` records them, and a real `chapters.ChapterMap` over the chained
paths with their video and GPMF lengths. Read off it: `data_quality.break_in_series_parts` and
`unread_end_parts` (the two DATA TRUST rows, which stats_trust wraps at :587-598),
`chapters.skipped_notice` and `chapters.desync_notice` (the status line's clauses) and
`ChapterMap.desynced_chapters`. `real_of` is the same read off a loaded Session (dump_oracle.py
--real). Synthetic names only; nothing here reads a recording.

    python web/src/analysis/dump_unread.py [OUT.json]
"""
import json
import os
import sys
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, "..", "..", "..")))

from studio import chapters, data_quality  # noqa: E402

DIR = "/seeded"


def g(n, rec=68, prefix="GX"):
    return f"{prefix}{n:02d}{rec:04d}.MP4"


def read(s):
    """What the web compares, off a Session (or a stand-in with the same fields)."""
    cmap = s.chapters
    loaded = [c.path for c in cmap.chapters]
    skipped = list(s.skipped_chapters)
    return {"brk": data_quality.break_in_series_parts(s), "ends": data_quality.unread_end_parts(s),
            "skippedNotice": chapters.skipped_notice(skipped, reasons=s.skip_reasons, loaded=loaded),
            "desynced": [[os.path.basename(p), d] for p, d in cmap.desynced_chapters()],
            "desyncNotice": chapters.desync_notice(cmap)}


def case(name, names, skipped, durations=None, meta=None):
    """`names` every chapter in chapter order; `skipped` {name: SKIP_* code}."""
    loaded = [n for n in names if n not in skipped]
    durations = durations or [60.0] * len(loaded)
    meta = meta if meta is not None else list(durations)
    cmap = chapters.ChapterMap([f"{DIR}/{n}" for n in loaded], durations, meta)
    s = SimpleNamespace(chapters=cmap, skipped_chapters=[f"{DIR}/{n}" for n in names if n in skipped],
                        skip_reasons={f"{DIR}/{n}": w for n, w in skipped.items()})
    return {"name": name, "input": {"skipped": [[n, skipped[n]] for n in names if n in skipped], "loaded": loaded,
                                    "durationS": durations, "metaS": meta}, "want": read(s)}


def cases():
    C = chapters
    five = [g(k) for k in range(1, 6)]
    six = [g(k) for k in range(1, 7)]
    out = [
        case("none", five[:3], {}),
        case("first, incomplete", five[:3], {five[0]: C.SKIP_INCOMPLETE}),
        case("middle, incomplete", five[:3], {five[1]: C.SKIP_INCOMPLETE}),
        case("last, incomplete", five[:3], {five[2]: C.SKIP_INCOMPLETE}),
        case("middle, not video", five[:3], {five[1]: C.SKIP_NOT_VIDEO}),
        case("first, no telemetry", five[:3], {five[0]: C.SKIP_NO_TELEMETRY}),
        case("last, no permission", five[:3], {five[2]: C.SKIP_NO_PERMISSION}),
        case("middle, gone", five[:4], {five[2]: C.SKIP_GONE}),
        case("last, unreadable", five[:2], {five[1]: C.SKIP_UNREADABLE}),
        case("two middle, one reason", five, {five[1]: C.SKIP_INCOMPLETE, five[3]: C.SKIP_INCOMPLETE}),
        case("first and middle, one reason", five[:4], {five[0]: C.SKIP_NO_PERMISSION, five[2]: C.SKIP_NO_PERMISSION}),
        case("middle and last, two reasons", five, {five[1]: C.SKIP_INCOMPLETE, five[4]: C.SKIP_GONE}),
        case("first and last", five[:4], {five[0]: C.SKIP_NOT_VIDEO, five[3]: C.SKIP_NOT_VIDEO}),
        case("first two", five[:4], {five[0]: C.SKIP_INCOMPLETE, five[1]: C.SKIP_INCOMPLETE}),
        case("four middle, more than three named", six, {n: C.SKIP_UNREADABLE for n in six[1:5]}),
        case("four, three reasons", six, {six[1]: C.SKIP_GONE, six[2]: C.SKIP_NOT_VIDEO, six[3]: C.SKIP_GONE,
                                          six[5]: C.SKIP_NO_TELEMETRY}),
        case("legacy GOPR, middle", ["GOPR0068.MP4", g(1, prefix="GP"), g(2, prefix="GP")],
             {g(1, prefix="GP"): C.SKIP_INCOMPLETE}),
        case("legacy GOPR, first", ["GOPR0068.MP4", g(1, prefix="GP")], {"GOPR0068.MP4": C.SKIP_INCOMPLETE}),
        case("another recording's chapter", [g(1), g(2), g(1, rec=70)], {g(1, rec=70): C.SKIP_INCOMPLETE}),
        case("a name with no chapter", ["clip.mp4", g(1), g(2)], {"clip.mp4": C.SKIP_NOT_VIDEO}),
        # the desync clause: a NON-last chapter off by more than CHAPTER_SYNC_TOLERANCE_S
        case("desynced first", five[:3], {}, [60.0, 60.0, 30.0], [61.5, 60.4, 32.0]),
        case("desynced short, the last exempt", five[:3], {}, [60.0, 60.0, 30.0], [60.0, 57.25, 25.0]),
        case("desync tie prints to even", five[:2], {}, [10.0, 5.0], [11.25, 5.0]),
        case("desync at the tolerance", five[:3], {}, [60.0, 60.0, 30.0], [61.001, 58.9989, 30.0]),
        case("no GPMF length", five[:3], {}, [60.0, 60.0, 30.0], [0.0, 60.0, 30.0]),
        case("two desynced, one skipped between", five, {five[2]: C.SKIP_INCOMPLETE},
             [60.0, 60.0, 60.0, 30.0], [62.0, 58.0, 60.0, 30.0]),
        case("four desynced", five, {}, [60.0] * 5, [63.0, 63.0, 63.0, 63.0, 60.0]),
        case("desynced, skipped last", five[:3], {five[2]: C.SKIP_INCOMPLETE}, [60.0, 60.0], [64.0, 60.0]),
    ]
    return out


def real_of(s):
    """WEB-74, for dump_oracle.py --real: the same read off the loaded Session, with what the web
    demux must reproduce (the skipped names and reasons, the chained names)."""
    return {"skipped": [[os.path.basename(p), s.skip_reasons.get(p, chapters.SKIP_NOT_VIDEO)]
                        for p in s.skipped_chapters],
            "loaded": [os.path.basename(c.path) for c in s.chapters.chapters], "want": read(s)}


def main(out_path):
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_unread.py", "cases": cases()}, f, indent=1, ensure_ascii=False)
        f.write("\n")
    print(f"wrote {out_path}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "unread.json"))
