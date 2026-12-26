"""compare.py A B — diff two record files (driver / export_fixtures format) bit for bit.

Prints, per tag, how many doubles differ in their BITS, the max |Δ| and the max ULP distance, and
exits 1 if any differ. Lap-time-bearing tags: lap[0]=LapTime [1]=StartTimestamp (s), sector[0..1]
(s); distances: lap[3], lapcols/track 5th column (m)."""
import struct
import sys
from collections import defaultdict

import numpy as np


def read(path):
    recs = []
    with open(path, "rb") as f:
        data = f.read()
    o = 0
    while o < len(data):
        tag = data[o:o + 8].rstrip(b"\0").decode()
        idx, n = struct.unpack_from("<II", data, o + 8)
        o += 16
        v = np.frombuffer(data, "<f8", n, o)
        o += 8 * n
        recs.append((tag, idx, v))
    return recs


def ulps(a, b):
    ia = a.view("<i8").astype(np.int64)
    ib = b.view("<i8").astype(np.int64)
    ia = np.where(ia < 0, np.int64(-2**63) - ia, ia)
    ib = np.where(ib < 0, np.int64(-2**63) - ib, ib)
    return np.abs(ia - ib)


def main(a, b):
    ra, rb = read(a), read(b)
    if [(t, i, len(v)) for t, i, v in ra] != [(t, i, len(v)) for t, i, v in rb]:
        print("STRUCTURE DIFFERS (record tags / counts / lengths)")
        for x, y in zip(ra, rb, strict=False):
            if (x[0], x[1], len(x[2])) != (y[0], y[1], len(y[2])):
                print("  first:", (x[0], x[1], len(x[2])), "vs", (y[0], y[1], len(y[2])))
                break
        return 1
    stats = defaultdict(lambda: [0, 0, 0.0, 0])  # n, ndiff, max|d|, max ulp
    split = {"lap": ("lap.time_s", "lap.start_s", "lap.entry_mps", "lap.dist_m", "lap.samples"),
             "sector": ("sec.time_s", "sec.start_s", "sec.entry_mps")}
    pairs = []
    for (t, _, va), (_, _, vb) in zip(ra, rb, strict=True):
        if t in split:
            pairs += [(nm, va[k:k + 1], vb[k:k + 1]) for k, nm in enumerate(split[t])]
        elif t in ("lapcols", "track"):
            n = len(va) // 5
            pairs += [(f"{t}.{c}", va[k * n:(k + 1) * n], vb[k * n:(k + 1) * n])
                      for k, c in enumerate(("t", "x", "y", "v", "cum"))]
        else:
            pairs.append((t, va, vb))
    for t, va, vb in pairs:
        s = stats[t]
        s[0] += len(va)
        neq = va.view("<u8") != vb.view("<u8")
        if neq.any():
            s[1] += int(neq.sum())
            d = np.abs(va[neq] - vb[neq])
            s[2] = max(s[2], float(np.nanmax(d)) if np.isfinite(d).any() else float("nan"))
            s[3] = max(s[3], int(ulps(va[neq], vb[neq]).max()))
    bad = 0
    for t, (n, nd, md, mu) in stats.items():
        bad += nd
        print(f"  {t:14s} n={n:8d} bit-diff={nd:7d} max|d|={md:.3e} max_ulp={mu}")
    print("IDENTICAL" if not bad else f"DIFFER: {bad} doubles")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
