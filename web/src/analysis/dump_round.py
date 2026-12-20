"""WEB-66: the fixture that pins statsTables.pyRound / ideal.pyFixed to CPython's rounding.

Every cell the desktop prints through `f"{x:.{d}f}"` (or decides on `round(x, d)`) is correctly
rounded from the double's EXACT binary value, an exact tie to even. The web's pyRound once found a
tie on x·10^d, whose own rounding makes ties that are not there (3.45 → "3.4", Python "3.5"). Per
case: x, d (0..3), `round(x, d)` and `format(x, f".{d}f")`, over the doubles that break formatters
— the magnitudes the tables print (seconds 0–200, km/h 0–250, g 0–3, percentages, small deltas),
k/10^n and its two neighbouring doubles, decimal halves, exact binary ties (j/2^k), signed zeros.

    python web/src/analysis/dump_round.py web/src/analysis/fixtures/round.json
"""

import json
import math
import random
import sys

N = 120   # per family: ~1.5 k doubles × 4 decimals — a few thousand cases


def doubles() -> list[float]:
    rnd = random.Random(66)
    xs = [0.0, -0.0, 0.5, 1.5, 2.5, -0.5, 0.125, 0.375, 2.675, 3.45, 1.005, -0.001, -0.0049, 1e-9]
    for m in (200.0, 250.0, 3.0, 100.0, 1.0, 0.05):
        xs += [rnd.uniform(0, m) for _ in range(N // 2)] + [rnd.uniform(-m, m) for _ in range(N // 4)]
    for _ in range(N * 2):
        n = rnd.randint(1, 4)
        x = rnd.randint(0, 250 * 10**n) / 10**n
        xs += [x, math.nextafter(x, math.inf), math.nextafter(x, -math.inf)]
    for _ in range(N):
        d = rnd.randint(0, 3)
        x = (rnd.randint(0, 2500 * 10**d) + 0.5) / 10**d
        xs += [x, -x]
    for _ in range(N):
        k = rnd.randint(1, 6)
        xs.append(rnd.randint(0, 300 * 2**k) / 2**k)
    return xs


def main(out: str) -> None:
    cases = [[x, d, round(x, d), format(x, f".{d}f")] for x in doubles() for d in range(4)]
    with open(out, "w") as f:
        json.dump({"generator": "web/src/analysis/dump_round.py", "cases": cases}, f, separators=(",", ":"))
    print(f"{len(cases)} cases -> {out}")


if __name__ == "__main__":
    main(sys.argv[1])
