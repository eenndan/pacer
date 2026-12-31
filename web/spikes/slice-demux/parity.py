"""Spike (b): the JS decode (bench.mjs --keep) against the native loader (pacer.GPMFSource) on the
same file(s): max |diff| per channel. Usage: python parity.py JS.json FILE.MP4 [FILE...]"""
import json
import sys

import numpy as np
import pacer

js = {f["name"]: f["cols"] for f in json.load(open(sys.argv[1]))}
for path in sys.argv[2:]:
    src = pacer.GPMFSource(path)
    rows = []
    src.seek(0)
    while not src.is_end():
        a, b = src.current_time_span()
        chunk = []
        src.read_samples(lambda s, i, n, _c=chunk: _c.append((s, i, n)))
        for s, i, n in chunk:
            rows.append((s.lat, s.lon, s.altitude, s.ground_speed, s.full_speed, s.timestamp_ms, s.dop,
                         s.fix, a + (b - a) * (i / n if n else 0.0)))
        src.next()
    nat = np.array(rows)
    c = js[path.rsplit("/", 1)[1]]
    keys = ["lat", "lon", "alt", "v2d", "v3d", "tms", "dop", "fix", "tmedia"]
    j = np.column_stack([np.array(c[k]) for k in keys])
    print(path.rsplit("/", 1)[1], "native fixes", len(nat), "js fixes", len(j))
    if len(nat) == len(j):
        print("  max|diff|:", {k: float(np.max(np.abs(nat[:, i] - j[:, i]))) for i, k in enumerate(keys)})
