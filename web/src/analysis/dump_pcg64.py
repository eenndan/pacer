"""WEB-34: the fixture that pins ./pcg64.ts to numpy's generator, draw for draw.

For each (seed, n): the first 64 `PCG64(seed).random_raw()` outputs (SeedSequence + the 128-bit
LCG + XSL-RR) and three successive rows of `default_rng(seed).permuted(np.tile(arange(n), (3, 1)),
axis=1)` — the exact call `studio/coaching.brake_direction` makes, at a small draw count. The seeds
cover the corner ids the test is seeded with, 0 and a multi-word seed; the sizes the lap counts.

    python web/src/analysis/dump_pcg64.py web/src/analysis/fixtures/pcg64.json
"""

import json
import sys

import numpy as np

CASES = [(0, 2), (1, 5), (3, 22), (7, 57), (12, 17), (2**40 + 5, 31), (8, 300)]


def main(out: str) -> None:
    cases = []
    for seed, n in CASES:
        raw = np.random.PCG64(seed).random_raw(64)
        rows = np.random.default_rng(seed).permuted(np.tile(np.arange(n), (3, 1)), axis=1)
        cases.append({"seed": str(seed), "n": n, "raw": [str(int(x)) for x in raw],
                      "perms": rows.tolist()})
    with open(out, "w") as f:
        json.dump({"numpy": np.__version__, "cases": cases}, f, separators=(",", ":"))
        f.write("\n")


if __name__ == "__main__":
    main(sys.argv[1])
