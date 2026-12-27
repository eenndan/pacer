"""Runs of one day at one track by one made-up driver, with what truly changed between them (SRV-103): make_faults.py's kart and drivers, the same corner's fault kept or
mended, and a track that gives more or less grip to every corner.

  python3 web/scripts/faults/make_day.py --set pairs --out DIR [--from i] [--to j]     two runs each, for `npm run check -- runs` (pairs.mts, pack)
  python3 web/scripts/faults/make_day.py --set days --out DIR [--from i] [--to j]      four runs each, for `npm run check -- oneday` (days.mts, packdays)
  python3 web/scripts/faults/make_day.py --set day --out DIR                           four runs of one day, to be opened by hand"""

import argparse
import datetime as dt
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_faults as mf

DAY = dt.datetime(2026, 12, 12, 9, 0, 0, tzinfo=dt.UTC)
KINDS = {  # what the second run is: (the fault is still there, grip of the track)
    "mended": (False, 1.0),
    "kept": (True, 1.0),
    "mended, quicker track": (False, 1.02),
    "kept, quicker track": (True, 1.02),
    "mended, slower track": (False, 0.98),
}

DAYS = {  # four runs: which fault is there, the first or the second or none, and the grip of the track
    "mended at the third": ("1100", (1, 1, 1, 1)),
    "mended at the third, worn by the fourth": ("1100", (0.98, 1, 1, 0.98)),
    "one mended, another open": ("1222", (1, 1, 1, 1)),
    "open all day": ("1111", (1, 1, 1, 1)),
    "nothing the matter": ("0000", (1, 1, 1, 1)),
}


def run(out, name, track, seed, fault, k, size, grip, at, laps=13, noise=1.5):
    mf.sg.START_UTC = at
    case = dict(id=name, fault=fault, size=size, track=track, noise=noise, seed=seed, laps=laps, grip=grip)
    if k is not None:
        case["k"] = k
    mf.make(case, out)
    return json.load(open(f"{out}/{name}/truth.json"))


def pairs(tracks):
    i = 0
    for track in tracks:
        for fault in range(1, 7):
            for size in (0.2, 0.4):
                for kind, (still, grip) in KINDS.items():
                    yield i, track, fault, size, kind, still, grip
                    i += 1


def days(tracks):
    i = 0
    for fault in range(1, 7):
        for size in (0.2, 0.4):
            for kind, (what, grips) in DAYS.items():
                yield i, tracks[i % len(tracks)], fault, size, kind, what, grips
                i += 1


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--set", required=True, choices=["pairs", "days", "day", "pack", "packdays"])
    ap.add_argument("--tracks", default="next7,next8m,next9r")
    ap.add_argument("--out", required=True)
    ap.add_argument("--from", dest="a", type=int, default=0)
    ap.add_argument("--to", dest="b", type=int, default=10**6)
    o = ap.parse_args()
    if o.set == "pack":
        import pack

        rows = []
        for line in open(f"{o.out}/pairs.jsonl"):
            r = json.loads(line)
            t = json.load(open(f"{o.out}/{r['id']}.json"))
            r["corner"] = pack.corner_of(mf.Kart(t["track"]).c, t["apex_s"], r.pop("corners"), r.pop("centroid"))
            rows.append(json.loads(json.dumps(r), parse_float=lambda x: round(float(x), 4)))
        rows.sort(key=lambda r: r["id"])
        print("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]")
        sys.exit()
    if o.set == "packdays":
        import pack

        rows = []
        for line in open(f"{o.out}/days.jsonl"):
            r = json.loads(line)
            t = json.load(open(f"{o.out}/{r['id']}.json"))
            c, centroid = r.pop("corners"), r.pop("centroid")
            r.update(kind=t["kind"], what=t["what"], corner=[pack.corner_of(mf.Kart(t["track"]).c, a, c, centroid) if a is not None else None for a in t["apex_s"]])
            rows.append(json.loads(json.dumps(r), parse_float=lambda x: round(float(x), 4)))
        rows.sort(key=lambda r: r["id"])
        print("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]")
        sys.exit()
    os.makedirs(o.out, exist_ok=True)
    if o.set == "pairs":
        for i, track, fault, size, kind, still, grip in pairs(o.tracks.split(",")):
            if not o.a <= i < o.b:
                continue
            seed = 211_000 + 41 * i + sum(map(ord, track))
            a = run(o.out, f"d{i:03d}a", track, seed, fault, None, size, 1.0, DAY)
            b = run(o.out, f"d{i:03d}b", track, seed + 7, fault if still else 10, a["corner"] - 1, size, grip, DAY + dt.timedelta(hours=2), laps=15)
            gone = float(np.median(b["lap_true"]) - np.median(a["lap_true"]))
            json.dump(dict(id=f"d{i:03d}", kind=kind, fault=fault, size=size, apex_s=a["apex_s"], track=track, lap=gone, loss=a["loss_faulty"], still=b["loss_faulty"] if still else 0.0), open(f"{o.out}/d{i:03d}.json", "w"))
    elif o.set == "days":
        for i, track, fault, size, kind, what, grips in days(o.tracks.split(",")):
            if not o.a <= i < o.b:
                continue
            seed, apex, k1 = 377_000 + 53 * i, [None, None], None
            for q, (w, grip) in enumerate(zip(what, grips, strict=True)):
                name, at = f"e{i:03d}{q + 1}", DAY + dt.timedelta(hours=2 * q)
                if w == "2" and apex[1] is None:
                    k2 = next(x for x in (4, 2, 5, 1) if x != k1)
                f, k = {"0": (10, k1), "1": (fault, k1), "2": (fault % 6 + 1, k2 if w == "2" else None)}[w]
                t = run(o.out, name, track, seed + 7 * q, f, k, size, grip, at, laps=12)
                if w != "0" and apex[int(w) - 1] is None:
                    apex[int(w) - 1] = t["apex_s"]
                    k1 = t["corner"] - 1 if w == "1" else k1
            json.dump(dict(id=f"e{i:03d}", kind=kind, fault=fault, size=size, what=what, apex_s=apex, track=track), open(f"{o.out}/e{i:03d}.json", "w"))
    else:
        # A cold morning, braking early in one corner; before noon that is mended and the track is warm; after noon the way out of another corner is slow, was said, and stays so;
        # by the evening the tyres are worn.
        t = "next7"
        first = run(o.out, "run1", t, 881, 1, None, 0.4, 0.975, DAY, laps=11)
        k = next(q for q in (4, 2, 5, 1) if q != first["corner"] - 1)
        run(o.out, "run2", t, 882, 5, k, 0.4, 1.0, DAY + dt.timedelta(hours=1, minutes=40), laps=12)
        run(o.out, "run3", t, 883, 5, k, 0.4, 1.0, DAY + dt.timedelta(hours=4, minutes=15), laps=14)
        run(o.out, "run4", t, 884, 10, None, 0.0, 0.98, DAY + dt.timedelta(hours=7, minutes=30), laps=12)
