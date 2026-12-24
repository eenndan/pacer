"""WEB-210: the focus list as the desktop measures, judges and says it — fixtures/focus.json, replayed by check.mjs through ./focus.ts.

    TZ=UTC PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen <main checkout env python> web/src/analysis/dump_focus.py [OUT.json]

Everything is the REAL desktop code (studio/focus.py, Session.focus_samples / focus_items / focus_context):
  sessions  dump_oracle.py's synthetic sessions: every corner promoted (its item), the session's context, and the samples of windows
            no corner of today's has (shifted, one edge on a corner's, narrower, wider) — another day's stretch laid on this lap
  cases     seeded lists, contexts, samples and session records, hitting every outcome and blocker: each outcome, the lines, the
            headline (null where two reasons are as common: Python picks one by its hash), the record prompt, the Replace offer, the
            refusal of a baseline, the ids a save writes and the corners the list covers"""
import dataclasses as dc
import datetime as dt
import json
import os
import random
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import dump_oracle as do  # noqa: E402  (jailed; puts the repository on the path)

from studio import focus, ingest, load  # noqa: E402
from studio import session_record as sr  # noqa: E402
from studio.dev import synth_gopro as sg  # noqa: E402
from studio.session import Session  # noqa: E402

TODAY = dt.date(2026, 9, 19)


def sample(s):
    return None if s is None else [s.median, s.iqr, s.n_laps, s.n_of]


def item(i):
    return {"cid": i.cid, "direction": i.direction, "enter": i.enter_frac, "exit": i.exit_frac, "median": i.median_s, "iqr": i.iqr_s, "n": i.n_laps,
            "of": i.n_of, "fp": i.fingerprint, "date": i.date, "startMs": i.start_ms, "lapTotal": i.lap_total, "rotation": i.rotation,
            "verified": i.verified, "degraded": i.degraded}


def session_case(s):
    entry = {"fingerprint": "me", "track": "T", "date": s.session_date(), "verified": True, "degraded": False}
    ctx = s.focus_context(entry)
    cs = [c[:2] for c in ctx["corners"] or []]
    windows = [w for a, b in cs for w in ((a + 0.004, b + 0.004), (a, b - 0.003), (a - 0.006, b), (a + 0.002, b + 0.007))]
    windows = [(a, b) for a, b in windows if 0 < a < b < 1]
    items = [i for a, _b in enumerate(cs, 1) for i in s.focus_items([a], entry)]
    return {"items": [item(i) for i in items], "lapTotal": ctx["lap_total"], "corners": ctx["corners"], "rotation": ctx["rotation"],
            "startMs": ctx["start_ms"], "date": entry["date"], "windows": windows, "samples": [sample(x) for x in s.focus_samples(windows)]}


def record(rng):
    r = {"conditions": rng.choice(("dry", "dry", "dry", "damp", "")), "kart_no": rng.choice(("7", "12", "", ""))}
    if rng.random() < 0.2:
        r["air_temp_c"] = rng.choice((18, 24.5))
    return r


def store_of(records):
    store = sr.empty_store()
    for f, r in records.items():
        sr.put(store, f, r)
    return store


def case(rng):
    days = ("2026-09-19", "2026-09-19", "2026-08-30", "2025-08-30", "2026-07-19", None, "2026-00-15")
    corners = [(round(0.05 + 0.13 * k, 2), round(0.05 + 0.13 * k + rng.uniform(0.04, 0.1), 3), rng.choice((1, 1, -1))) for k in range(7)]
    calm = rng.random() < 0.7  # most lists are about this very layout, with records
    now_day = rng.choice(days)

    def ms(day):
        if day is None or "-00-" in day or rng.random() < 0.15:
            return 0
        return int(dt.datetime.fromisoformat(f"{day}T{rng.randrange(8, 18):02d}:{rng.choice((0, 0, 30)):02d}:00+00:00").timestamp() * 1000)
    fps = ["a", "b", "c"]
    dates = {f: rng.choice(days) for f in fps}
    clocks = {f: ms(dates[f]) for f in fps}
    ctx = {"list_track": "T", "track": "T" if rng.random() < 0.96 else rng.choice((None, "U")), "fingerprint": "me", "date": now_day, "start_ms": ms(now_day),
           "lap_total": 800.0, "corners": corners if rng.random() < 0.95 else rng.choice((None, [])), "rotation": rng.choice((1, 1, 1, 0) if calm else (1, -1, 0)),
           "verified": rng.random() < 0.95, "degraded": rng.random() < 0.05, "untrusted": rng.choice(("", "GPS quality low (10% of fixes rejected)"))}
    items, samples = [], []
    same = rng.random() < 0.5
    for _ in range(rng.choice((1, 2, 3, 3))):
        k = rng.randrange(7)
        a, b, d = corners[k]
        shift = 0 if calm else rng.choice((0, 0.02, 0.06, 0.11))
        fp = fps[0] if same else rng.choice((*fps, "me"))
        med, iqr, n = round(rng.uniform(2, 6), 4), rng.choice((0.04, 0.1, 0.3)), rng.randrange(3, 40)
        items.append(focus.FocusItem(
            cid=k + 1 + (not calm and rng.random() < 0.3), direction=d if calm or rng.random() < 0.8 else rng.choice((-d, 0)), enter_frac=a + shift, exit_frac=b + shift + (0 if calm else rng.choice((0, 0.12))),
            median_s=med, iqr_s=iqr, n_laps=n, time_lost=0.2, reason="", reach="", fingerprint=fp, date=now_day if fp == "me" else dates[fp],
            lap_total=800.0 * rng.choice((1, 1, 1, 1.01, 1.03)) if not calm else 804.0, verified=rng.random() < 0.96, degraded=rng.random() < 0.04,
            n_of=rng.choice((0, n, n + 2)), start_ms=ctx["start_ms"] if fp == "me" else clocks[fp], rotation=1 if calm else rng.choice((1, -1, 0))))
        m = rng.choice((0, 2, 3, 18, 25, 25, 25))
        samples.append(None if not m else focus.CornerSample(median=med + rng.choice((-0.4, -0.12, -0.0699, -0.065, 0.01, 0.0649, 0.08, 0.25)), iqr=rng.choice((0.03, 0.12, 0.25)), n_laps=m, n_of=m))
    records = {f: record(rng) for f in (*fps, "me") if rng.random() < (0.85 if calm else 0.5)}
    records = {f: r for f, r in records.items() if not sr.is_empty(r)}
    kept = rng.random() < 0.9
    r = dc.replace(focus.verdict(items, ctx, samples, store_of(records), TODAY), kept=kept)
    blocks = [o.blocker for o in r.outcomes if o.kind == focus.OUTCOME_NO_VERDICT]
    common = sorted((blocks.count(b) for b in set(blocks)), reverse=True)
    dry, top = focus.mark_dry_prompt(r), rng.sample(range(1, 8), rng.choice((1, 2, 3)))
    offer = focus.replace_offer(r, top)
    return {"items": [item(i) for i in items], "samples": [sample(s) for s in samples], "records": {f: {k: v for k, v in q.items() if v != ""} for f, q in records.items()}, "kept": kept, "top": top,
            "ctx": {"listTrack": "T", "track": ctx["track"], "fp": "me", "date": now_day, "startMs": ctx["start_ms"], "lapTotal": 800.0, "corners": ctx["corners"], "rotation": ctx["rotation"],
                    "verified": ctx["verified"], "degraded": ctx["degraded"], "untrusted": ctx["untrusted"]},
            "want": {"outcomes": [[o.kind, o.blocker, o.delta, o.label] for o in r.outcomes], "lines": focus.report_lines(r),
                     "headline": None if len(common) > 1 and common[0] == common[1] else focus.report_headline(r).removeprefix("Focus list · "),
                     "unrecorded": [list(u) for u in r.unrecorded], "dry": dry and list(dry[:2]), "offer": offer, "offerLabel": offer and focus.replace_label(offer, r.now_day),
                     "refusal": r.baseline_refusal, "ids": [i.cid for i in focus.today_ids(items, ctx)], "covered": sorted(focus.covered(items, ctx["corners"]))}}


def main(out_path):
    from studio.dev._jail import divert_app_support
    divert_app_support("pacer-web-focus-")
    from PySide6.QtWidgets import QApplication
    _app = QApplication.instance() or QApplication([])  # noqa: F841
    sessions = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name, args in do.CASES:
            rec = sg.generate(os.path.join(tmp, name), **args)
            ingest.read_recording = load.read_recording = (lambda p: do.damage(do.READ(p))) if name == "damaged" else do.READ
            sessions[name] = session_case(Session.load(list(rec.paths)))
        ingest.read_recording = load.read_recording = do.READ
    rng = random.Random(210)
    cases = [case(rng) for _ in range(320)]
    with open(out_path, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_focus.py", "today": TODAY.isoformat(), "sessions": sessions, "cases": cases}, f, separators=(",", ":"), ensure_ascii=False)
    seen = {}
    for c in cases:
        for k, b, *_ in c["want"]["outcomes"]:
            seen[f"{k} {b}".strip()] = seen.get(f"{k} {b}".strip(), 0) + 1
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes): {seen}; " + ", ".join(f"{k} {len(v['items'])} items {sum(x is not None for x in v['samples'])}/{len(v['samples'])}" for k, v in sessions.items()))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "fixtures", "focus.json"))
