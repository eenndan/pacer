"""CornerModel — the per-segmentation corner analysis extracted from Session: the detected
corner list + reference total, the per-lap projected corner stats (incl. the cross-recording
reference's under reference_id), the per-corner session-best times, and the IDEAL-LAP segment
composite (`segment_bests`). All derive from the current segmentation, so Session composes this
service + delegates.

PACER-FREE (numpy on Session's cached per-lap primitives). `invalidate()` (from
set_timing_lines) drops every cache on re-segment; `invalidate_stats()` drops only the
per-lap stats when a cross-recording reference changes (the detection windows are unchanged).

DEPENDENCY INJECTION (like studio/render_cache.py): the constructor takes Session-bound
callables over Session's own primitives, so NO method here reaches a `_`-private attribute of
Session — Session owns the pacer side + wires its privates into the callables.
"""

from __future__ import annotations

import enum
from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Final, NamedTuple

import numpy as np

from . import corners
from ._signal import plural

if TYPE_CHECKING:  # the injected reference lap — typed for the checker, not imported at runtime
    from .cross_reference import ReferenceLap


# "not yet computed" sentinel (None is a legal cached value); module-local to avoid importing
# Session. An enum member rather than a bare object() so that `is _UNSET` narrows a cache's type
# for pyright; it is compared only by identity, as the object() was.
class _Unset(enum.Enum):
    TOKEN = 0


_UNSET: Final = _Unset.TOKEN

# THE IDEAL LAP'S VERSION: bump it in the PR that changes what `SegmentBests.total` comes to on an
# unchanged recording — corner detection, the partition, donor admission or resolution, the
# clean-lap set. Every Library row is stamped with the version that measured its ideal
# (`Session.library_entry`), and the Library mutes a row from any other version, because a stored
# ideal is only recomputed when its recording is opened again (QA NEW-8 / LOOK-4). Re-measured on
# the owner's four present recordings under one build, the ideals older builds had written sat
# 0.133 / 0.017 / 0.004 / 0.000 s from today's, while their best laps matched to the last bit.
# 1 is the first stamped version; a row written before stamps existed carries none and reads as
# older. tests/test_library_truth.py pins the golden baseline's ideal leaves to this number, so a
# re-cut that moves one cannot land without the bump.
# 2: the load-time smoother reads a fix beside a missing one at its own time (`_signal._smooth_timed`).
# A recording with no missing fix measures the same ideal as under 1, to the bit (the real-recording
# golden is equivalent); one with a hole can move — the demo's moved 19 ms, toward its truth — and a
# stored row cannot say which it was, so every row measured under 1 reads as older until reopened.
# 3: the detector cuts a span at a pronounced same-direction valley (`corners.VALLEY_RATIO`), so a
# track with a sweeper running into a hairpin has one more corner and the partition one more
# segment: Sandown Park's 7 corners become 8 and SD_19_09's ideal moves 46.196 -> 46.143 s. A
# track with no such span measures the same ideal as under 2, to the bit (the golden is
# equivalent), but a stored row cannot say which track it was measured on.
IDEAL_VERSION = 3

# The clip a Quickest-passes row plays (`CornerModel.pass_clip`): a lead-in long enough to see the
# approach (2 s at the demo's 75-95 km/h is 40-55 m; its brake points sit 0-0.2 s before the entry
# Pacer uses) and a second after the exit to see it unwind. A 4-6.5 s clip on the demo.
PASS_LEAD_S = 2.0
PASS_TAIL_S = 1.0

# ------------------------------------------------------- ideal-lap donor admission (D1)
# A partition edge pair closer together than this ON THE REFERENCE ODOMETER is a POINT, not a
# segment. Two cases produce one: the first corner can begin on the start line (and the last can
# end on it), and the detector can leave a sub-metre sliver between two corners it did not merge.
# A point carries ~0 s on every lap, so every lap "wins" it with 0 and it contributes nothing to
# the composite either way — it must NOT be mistaken for a lap that collapsed (below).
POINT_SPAN_M = 0.5
# A lap may donate a segment only if it drove a COMPARABLE PIECE OF TRACK there. Every lap's
# segment times sum exactly to its lap time (corners.segment_times asserts it), so a segment whose
# projected window is short on one lap has simply pushed that time into its neighbour — the pair
# still sums, and a per-segment minimum over the laps then banks the short window's time without
# ever paying for the long one. The minimum buys the measurement window, not the driving.
#
# The test is SYMMETRIC and against the lap's OWN expected span: a segment is comparable when its
# projected width is within MAX_DONOR_SPAN_DEV of `ref_span × total_lap / total_ref` — the width
# the reference segment has after this lap's uniform line-length scaling. Inflated windows are
# refused for the same reason shrunken ones are: they are the other half of every shrink, and their
# time pollutes the neighbouring corner's Δ.
#
# THIS REPLACES `MIN_DONOR_SPAN_FRAC = 0.5`, A ONE-SIDED FLOOR CALIBRATED ON A FIXTURE THAT COULD
# NOT EXPRESS THE PROBLEM. Its note claimed "every cell that is not a hard collapse carries ≥ 0.93
# of the segment's reference span, and every collapsed one ≤ 0.0001 … a separator, not a tuned
# knob". That is true of the recording it was measured on (D24 0062: 1 cell in 1,625 below 0.93)
# and false of the owner's other one: on the D24 0060 pair 58 of its 874 non-point cells sit
# outside ±7 %, the per-segment WINNERS run down to 0.729 of the reference span, and 10 of 23
# winners are below 0.93. The floor at 0.5 admitted every one of them. (Non-point cells only: a
# POINT column has ref_span 0, so "deviation from expected" is 0/0 there and the ratio is not
# defined — every all-950 count of this quantity is a category error.)
#
# ── WHAT THIS TEST IS: A BIAS TRIMMER, NOT A CLASSIFIER ───────────────────────────────────────
# It measures deviation from UNIFORM line-length scaling, which is not the same quantity as
# projection error, and the gap is measurable. Scoring every (lap, segment) cell against the
# directly matched spatial position of BOTH its edges — ground truth to within
# corners.SPATIAL_MATCH_MAX_M — on the three D24 fixtures:
#
#   fixture     cells w/ true span err >5 %   of those REFUSED    clean cells REFUSED (FPR)
#   0060 pair              59                     0   (0 %)          39 / 399   (10 %)
#   0060 ch 1              42                     0   (0 %)          28 / 286   (10 %)
#   0062                   25                     0   (0 %)          10 / 1462  ( 1 %)
#
# Recall was 0 % STRUCTURALLY when this was measured: every convictable cell sat on a lap below the
# then-current `corners.NORMALIZED_DRIFT_MAX`, whose projection IS `ref_span × total_lap/total_ref`,
# so its deviation from that was zero by construction and this test could never reject it however
# misaligned the window was. And those laps were not clean: they carried a median 1.16 % / p90
# 9.02 % true span error on the pair (1.03 / 9.42 on ch 1, 0.48 / 2.92 on 0062), 5 cells worse than
# −10 %. THAT GATE IS GONE (every lap is warped now), so those cells are live here — which is what
# the DEFERRED note below was asking for and what drops admitted cells 880 → 780 on the pair.
# Conversely, of the cells it DOES refuse, every one that can be scored at all was refused on
# directly measured track: pair 39 scorable of 70 refusals, all 39 with both edges on matched
# knots; ch 1 28 of 50, all 28; 0062 10 of 10. (The rest — 31 and 22 — have at least one
# interpolated edge, so there is no ground truth to convict or acquit them with.) It removes a
# downward bias from the minimum; it does not identify bad cells, and nothing here should be read
# as if it did.
#
# ── CALIBRATION, AND HOW WIDE IT REALLY IS ────────────────────────────────────────────────────
# The arbiter is each recording's own order statistic, fitted on its BELOW-gate laps (which every
# candidate projects identically) and extrapolated to the full lap count. On the 0060 pair it reads
# 0.623 s per doubling → 65.228 s at N = 38, and the candidates score:
#
#   admission         ideal      vs arbiter    winner span-fraction min
#   0.5 floor (old)   62.869 s     −2.359 s           0.729
#   ±10 %             64.321 s     −0.907 s           0.905
#   ±7 %              64.854 s     −0.374 s           0.930
#   ±5 % (shipped)    65.149 s     −0.079 s           0.950
#   ±3 %              65.291 s     +0.063 s           0.970
#
# DO NOT READ −0.079 AS "THE BIAS". The same measurement is +0.252 on 0060 chapter 1 (same track,
# same car, same session) and −0.255 on 0062: the cross-fixture spread is ±0.25 s, three times the
# pair's residual, and that spread — not the pair's number — is this constant's honest width.
# The arbiter is not artifact-free either; it is fitted on exactly the laps the paragraph above
# shows this test cannot police. 0.05 is where the pair's bias is smallest while the other two
# straddle zero; anything in [0.03, 0.07] is defensible on this evidence.
#
# ── WHAT IT IS WORTH, SPLIT HONESTLY ──────────────────────────────────────────────────────────
# Against the pre-fix number, frame repair vs this constant: 0060 pair +0.981 / +1.299 s
# (43 % / 57 %); 0060 ch 1 +0.824 / +1.607 (34 % / 66 %); 0062 +0.000 / +0.217 (0 % / 100 %).
# THIS CONSTANT IS THE LARGER HALF ON ALL THREE. The frame repair is what makes it meaningful — it
# is what stops one lap carrying two frames — but crediting the headline move to the projection
# alone is wrong.
#
# ── THE DEFERRED HALF, NOW DONE ──────────────────────────────────────────────────────────────
# This block used to record that `corners.NORMALIZED_DRIFT_MAX` kept below-drift laps on the
# normalized projection, leaving this test inert on 22 of the pair's 38 laps, and what that cost
# measured LIKE FOR LIKE — gated vs warp-every-lap at the SAME admission tolerance, so the two
# changes were not conflated:
#
#              pair      ch 1      0062
#   at ±5 %   +0.316 s  +0.347 s  −0.071 s
#   at ±3 %   +0.501 s  +0.670 s  +0.060 s
#
# (The ±5 % row is also the move against the then-shipped number, since that is the shipped
# tolerance. An earlier draft quoted +0.644/+0.712/+0.110 for the ±3 % row by differencing against
# the ±5 % shipped value, which folds the tolerance change into the gate's residual.) THE GATE IS
# NOW GONE and the ±5 % row is realised: the pair's ideal reads 65.464 s and 0062's 66.709 s.
#
# CALIBRATION NOTE, because removing the gate moved the arbiter too. The table above is fitted on
# the BELOW-gate laps, which under the gate every candidate projected identically — that is what
# made it a neutral yardstick. Warping every lap moves those very laps, so the arbiter has to be
# REFITTED per candidate before the two ideals can be compared. Refitted, it does NOT discriminate:
# the gated ideal sits −0.046 s from its own arbiter on the pair and −0.182 s on 0062, the
# warp-every-lap ideal +0.068 s and +0.176 s from its own — same order, opposite signs, all inside
# the ±0.25 s cross-fixture spread above. Comparing warp-every-lap against the GATED arbiter reads
# a spurious +0.236 s on the pair, which is a moved yardstick, not a bias. The case for warping
# every lap rests on the boundary residual in corners.py, not on the ideal.
MAX_DONOR_SPAN_DEV = 0.05
# ── SUB-RESOLUTION SEGMENTS: RE-MEASURED AFTER #300, AND STILL NOT "FIXED" ────────────────────
# On a 2.3 m sliver the ±5 % band is ±0.11 m, far under the ±corners.SPATIAL_MATCH_MAX_M a
# boundary match is GUARANTEED to, and 16 of the 0060 pair's 23 real segments have a band under
# that tolerance at all. But that gate is the WORST CASE a match may pass, not the error it
# carries. #300 warps every lap, and the measured per-boundary longitudinal residual is now a
# median 0.099 m on the pair, 0.077 m on ch 1 and 0.010 m on 0062 — so scored against the
# projection's OWN error the count is 7, 4 and 0 of 23. On the 65-lap recording the app
# headlines, the class this paragraph is about no longer exists at all; the pair's segment 4
# (C2-C3, 2.25 m) refuses 6 of its 38 laps, 5 of them within one cell-residual of the threshold.
#
# Exempting them (as POINT segments are exempt) was implemented and MEASURED, then reverted. The
# rows below are that measurement RE-RUN on today's tree; the ones they replace predate #300:
#
#   exempt ref_span ≤ 3.0 m   pair 65.461 (−0.004)  ch1 66.450 (0.000)  0062 66.709 (0.000)
#     …but the pair's WINNER span-fraction floor falls 0.950 → 0.841, because a 2.3 m segment is
#     then won on a window 0.35 m off — noise, admitted into a MINIMUM.
#   exempt band < 3.0 m       pair 64.265 (−1.200)  ch1 65.370 (−1.080)  0062 66.525 (−0.184)
#     …which exempts the 42.8 m straight this whole repair is about (band ±2.14 m) and reverts
#     most of the fix.
#
# The narrow version buys 0.004 s of principle and costs a downward bias; the wide version undoes
# the repair. AN ADMISSION RULE FEEDING A MINIMUM MUST FAIL CLOSED: rejecting a lap arbitrarily
# only removes a candidate (bounded here by one 0.15 s segment), while admitting one arbitrarily
# lets noise win the segment — the same failure direction as the defect this constant exists for.
#
# AND THE PARTITION-DESIGN CHANGE THIS BLOCK USED TO ASK FOR WAS BUILT AND REFUSED. "Stop cutting
# sub-sample segments" = absorb every straight under 5 m into the corner before it, so the sliver
# is never a segment; corner and segment counts are unchanged, because merging the corner PAIR
# instead is a re-cut, and a coarser partition raises the ideal +0.2 … +1.5 s for the reason
# IdealSample's last paragraph gives. It moves the ideal +0.036 / +0.030 / +0.026 s on the three
# fixtures and DOES NOT REMOVE THE NOISE IT WAS PROPOSED FOR: bootstrapping the admission over
# each boundary's OWN measured residual, the ideal's spread goes sd 0.294 → 0.289 s on the pair,
# 0.324 → 0.325 on ch 1 and 0.005 → 0.006 on 0062. The noise is not a property of SHORT segments —
# holding the sub-resolution ones at their shipped decision takes the pair's sd to 0.183, and its
# worst-flipping segments include a 17.3 m and a 61.6 m one, because the pair's badly matched
# boundaries sit around C7-C9 (median residual 2-3 m) and not on its slivers. The price is paid on
# screen: the best lap's time-in-corner moves up to +0.29 s on 5 of 12 corners, and every
# corner-derived leaf moves with it. Nothing is missing from the reader's surface either way — on
# all three fixtures the best lap is admitted on all 25 segments, so its decomposition drops no
# row. Measured 2026-09-17; the full refusal is in studio/docs/refused-2026-09.md.

# THE NOISE CLAUSE THE SAMPLE SENTENCE ENDS WITH (cool/luck-other-surfaces). The sample line was
# where the gap is read and said nothing of GPS noise; only the tiles' hover did
# (stats_ideal.IDEAL_NOISE_SENTENCE). This says the same thing in one plain clause, with NO FIGURE:
# the gap's selection bias was measured (studio/dev/probes/selection_surfaces.py: +0.17 s at 14
# laps at recording C's noise, +0.57 s at B's, and it moves with piece and lap count), and no one
# figure is true across them — refused-2026-09.md §39, upholding falsification-2026-09.md §1.
IDEAL_NOISE_CLAUSE = ("GPS noise lowers it too: a minimum keeps each piece's luckiest timing, so "
                      "part of the gap is timing luck, not time to find, and no single recording "
                      "can measure how much.")


class IdealSample(NamedTuple):
    """WHAT THE IDEAL LAP WAS MINIMISED OVER — the four counts any surface printing the composite
    has to print with it, because the composite is a function of all four.

    `SegmentBests.total` is a sum of per-segment MINIMA. A minimum over more laps is never larger
    and is usually smaller, so the "ideal" falls as a session accumulates laps, and it falls again
    when the partition is cut finer. Both are properties of an order statistic over a partition,
    not of the driving — so two ideals are only comparable when these counts are comparable.

    MEASURED on the owner's working set — four recordings, the primary one also as its first
    chapter alone — 20,000 random subsets of the clean laps per N, the per-segment minimum re-taken
    over each subset while the PARTITION stays the recording's own — so the table isolates the
    sample-size effect from the re-cut effect the last paragraph measures. The Monte-Carlo standard
    error is ≤ 0.003 s on every cell; the `all` column is the whole recording, i.e. the number the
    app itself prints on it. (Re-detecting the corners from each subset as well — what the app would
    do if that subset were the whole recording — moved the cells by −0.02 … +0.11 s when it was
    measured, on D24 before #300, and changed nothing about the shape. Holding the partition is what
    makes the fall a theorem rather than a trend: same pieces, more candidates.)

    ⚠ PRE-SPLIT — measured before the C1 split of v0.52.0 (7-corner numbering); not re-measured:
    the three ‡ rows (the paragraph after next says what that changes).

    | recording             | 5 laps | 10 | 20 | 40 | all | per doubling of N |
    |-----------------------|--------|----|----|----|-----|-------------------|
    | Sandown 3h 1 chapter ‡  | 47.892 | 46.914 | — | — | 46.582 (17) | 0.742 s |
    | Sandown 3h 3 chapters ‡ | 46.801 | 46.465 | 46.198 | 45.963 | 45.809 (62) | 0.273 s |
    | SD_19_09 2 chapters   | 46.624 | 46.436 | 46.280 | — | 46.143 (36) | 0.169 s |
    | SD_30_08 2 chapters ‡   | 46.731 | 46.523 | 46.352 | — | 46.218 (37) | 0.178 s |
    | MK_18_09 2 chapters   | 66.947 | 66.412 | — | — | 66.004 (19) | 0.490 s |

    WHICH RECORDINGS, AND AS WHAT (T16b, 2026-09-23). The recordings this table used to be measured
    on left the machine on 2026-09-19, and the owner made the recordings on his Desktop the working
    set; that table is kept below as the record. Every row now is one Desktop recording, and its
    chapter files are `tests/test_ideal_sample_table.ROW_RECORDINGS`: Sandown 3h is
    `Sandown 3h 2026/GX010064.MP4` alone and with `GX020064` + `GX030064`, SD_19_09 is `GX010068` +
    `GX020068`, SD_30_08 is `GX010065` + `GX020065`, MK_18_09 is `GX010067` + `GX020067`. The first
    three are Sandown Park, clockwise, 8 corners since the C1 split (v0.52.0; 7 before it, and the
    three ‡ rows were measured on those 7). MK_18_09 is Daytona Milton Keynes, anticlockwise,
    12 corners — the only track here that turns the other way. Each is measured AS THE APP OPENS IT
    ON A FRESH LIBRARY: `Session.load`, then the start line saved beside the recording, which
    `StudioWindow` applies before anything is drawn (SD_30_08 has one). Every row is timed on a
    BUILT-IN line: MK_18_09 on Daytona Milton Keynes', the Sandown rows on Sandown Park's, which is
    the owner's own saved line, copied into the app bit for bit (Q2, 2026-09-23). SD_30_08's saved
    line is that same line to within a micrometre. So the table is what a fresh install prints AND
    what the owner's app prints. Until Q2 a fresh library did not know Sandown Park and cut Sandown 3h
    and SD_19_09 on the loader's own line, and this table read 46.612 over 17 laps, 45.768 over 62
    and 46.176 over 36 there; on his line his app read what the table reads now. Every cell, gap,
    decrement and rate here is what tests/test_ideal_sample_table.py prints from its fixed seed when
    pointed at that footage, so re-running it reproduces them rather than approximating them. A row
    that has not been re-measured against the current app carries a ‡; three do.

    ‡ ROWS ARE NOT RE-MEASURED: the two Sandown 3h rows and SD_30_08's, and every figure below
    read off them (the Sandown 3h decrements and gaps, and their best-lap rates). The split cut
    Sandown Park's old C1 into a sweeper and a hairpin, one more partition piece, so their `all`
    cells would fall. SD_19_09 was re-measured on the 8 pieces' partition in that PR: its ideal moved
    46.196 → 46.143 s and every rung fell by 0.028 … 0.036 s; its best-lap rate did not move.

    THE RATE COLUMN IS THE WHOLE MEASURED RANGE — (5-lap cell − `all` cell) ÷ log2(laps ÷ 5) — so
    it is recomputable from the row's own two ends, and tests/test_ideal_sample_table.py recomputes
    it. It used to be the last rung alone, which on three of the record's rows was 20 → 21 laps: a
    ~0.01 s difference across a 5 % change in N, the noisiest quantity in the table, published as
    its headline.

    There is no plateau, and the decrement does NOT grow with N — this docstring once said it did,
    off the boundary projection #228 replaced. Measured, it stays large across the whole range: on
    Sandown 3h 3 chapters, 0.355 s per doubling over 5 → 8 laps, 0.284 over 8 → 15, 0.239 over
    20 → 30, and 0.252 over 50 → 62. A twelvefold range of N does not reach a floor. So on the whole
    recording the gap the app headlines ("on the table") keeps growing with lap count — Sandown 3h 3
    chapters reads −0.61 s at 5 laps and −1.27 s at 62, same driving, same recording. THAT IS NOT A
    LAW, and the first chapter alone breaks it: on Sandown 3h 1 chapter the gap at the fitted line
    is 0.87 s over its 17 laps, down from 0.95 s at five, because there the best lap falls faster
    than the ideal (next paragraph).

    THE BEST LAP HAS THE SAME PROPERTY, WHICH IS WHY THE DISCLOSURE IS PER RECORDING AND NOT PER
    COLUMN. The best lap is also a minimum over the session's laps: measured the same way, row for
    row, it falls 0.785 / 0.093 / 0.087 / 0.082 / 0.194 s per doubling on those five, against the
    ideal's 0.742 / 0.273 / 0.169 / 0.178 / 0.490 — LESS than the ideal on four of the five over the
    whole range, and MORE on Sandown 3h 1 chapter. That row is the first hour of a 3-hour session: 7 of its
    17 clean laps run 69.6 to 90.4 s against a 47.5 s best, so the best of five laps is often a slow
    lap and the best of seventeen never is. Until T16b this paragraph said the best lap falls less than
    the ideal on every recording; it did on all five of the record's rows, and it does not here. It
    was never the argument, which the new row only sharpens: the best lap is not a column a ranking
    can trust either, because it falls 0.08 … 0.79 s per doubling across these rows against the
    ideal's 0.17 … 0.74 — the same order of magnitude, and on one row the larger. Suppressing the
    ideal's ranking while leaving the best lap's alone would advertise a distinction the numbers do
    not support; naming the sample fixes both. See studio/library_dialog.py's Laps column.

    `corners` / `segments` are the partition's size, and they move when the corner detector re-runs
    — which it does on every start/finish-line drag. Measured over six start-line positions per
    recording on D24 and Sandown_09_05_2026 (both no longer on this machine), the detected corner
    count moved 11↔12 on D24 and 7↔8 on Sandown, and the headline gap moved with it. On D24 1
    chapter it was 0.94 s at the fitted line and 1.08 … 1.48 s over those six positions (+58 %). On
    Sandown 3 chapters it was 1.14 s at the fitted line and 1.16 … 1.93 s over the six (+69 %). A
    mechanical midpoint refinement (every segment split in two, no new information) bought another
    0.30 … 1.67 s. NONE OF THIS PARAGRAPH'S NUMBERS IS RE-MEASURED. They predate #228 and #300, the
    six positions were never recorded, and the recordings are gone, so they cannot be repeated as
    they were taken. Read them as the size of the effect, not as today's values. So a user who drags
    the line and sees the gap move is looking at a re-cut partition, not at their driving — and
    `corners`/`segments` on screen is what lets them see that.

    THE RECORD THIS TABLE REPLACES. ⚠ STALE — NOT RE-MEASURABLE (T16). Until T16b the table above
    was measured on D24 and Sandown_09_05_2026, which are no longer available on this machine, and
    on SD_30_08's first chapter alone. #335 then changed corner matching, and #339 found the `all`
    cells stale by 0.05–0.43 s. ‡ ROWS ARE NOT RE-MEASURED, and here that is every row: this is the
    table as it was last published, kept because the developer notes describing D24 investigations
    quote it and are checked against it. SD_30_08's first chapter CAN still be re-measured, and on
    2026-09-19 and again on 2026-09-23, as the app opens it, it read 46.764 / 46.570 / 46.435 / — /
    46.413 (23), a rate of 0.160 s, and a top rung of 0.107 ideal against 0.070 best. The working
    set tabulates that recording whole instead.

    | recording        | 5 laps | 10 | 20 | 40 | all | per doubling of N |
    |------------------|--------|----|----|----|-----|-------------------|
    | D24 1 chapter ‡  | 68.184 | 67.776 | 67.424 | — | 67.403 (21) | 0.377 s |
    | D24 3 chapters ‡ | 67.917 | 67.516 | 67.179 | 66.883 | 66.709 (65) | 0.326 s |
    | Sandown ch 1 ‡   | 48.867 | 48.408 | 48.151 | — | 48.097 (24) | 0.340 s |
    | Sandown 3 ch ‡   | 48.290 | 47.933 | 47.633 | 47.382 | 47.265 (59) | 0.288 s |
    | SD_30_08 ‡       | 46.768 | 46.594 | 46.455 | — | 46.430 (23) | 0.153 s |

    WHICH ROWS WERE TRUE OF THE APP, AND WHEN. All five, until #335: re-measured after #300 warped
    every lap (it removed the drift gate), as the app opened each recording then. D24 is
    `GX010062.MP4` alone (1 chapter) and with `GX020062` + `GX030062` (3 chapters), and has no saved
    line. Sandown is `GX010059` alone and with `GX020059` + `GX030059`, SD_30_08 is `GX010065`, and
    both have one. The D24 `all` cells had moved from 67.831 to 67.403 and from 66.781 to 66.709 —
    on 3 chapters the −0.071 s #300 measured for its own change (MAX_DONOR_SPAN_DEV's block), to
    rounding. The Sandown rows were measured before #300 on the loader's line and moved by +0.156 s
    (chapter 1, which counts 24 laps on the saved line and 23 on the loader's) and −0.110 s. THE
    SD_30_08 ROW WAS ONCE NOT A LAP. It read 12.862 s over 25 "laps", because until T13 the loader's
    line cut each 46 s Sandown Park lap into a 13.3 s and a 34 s piece and counted the short ones
    (`load._fit_start_line`).

    The record's shape: the decrement shrank and stayed large — on D24 3 chapters, 0.413 s per
    doubling over 5 → 8 laps, 0.357 over 8 → 15, 0.304 over 20 → 30, and still 0.233 over 50 → 65
    — so the headline gap kept growing: D24 3 chapters reads −0.95 s at 5 laps and −1.49 s at 65,
    and on D24 1 chapter the gap at the fitted line is 1.37 s over its 21 laps. The best-lap
    control, row for row, it falls 0.171 / 0.179 / 0.167 / 0.105 / 0.119 s per doubling on those
    five, against the ideal's 0.377 / 0.326 / 0.340 / 0.288 / 0.153 — LESS than the ideal on all
    five over the whole range (a best lap is a lap time, which #300 did not move; re-run on the two
    D24 rows it gave 0.170 … 0.172 and 0.178 … 0.179 across seeds), and at the top rung (20 → 21
    laps) D24 1 chapter reads 0.299 ideal against 0.189 best. An older note cited SD_30_08's last
    doubling, where the best lap moved more than the ideal (0.070 s against 0.060 over 20 → 25
    laps); those 25 laps were the 13 s pieces, and on its 23 real laps the top rung (20 → 23 laps)
    reads 0.124 ideal against 0.070 best."""

    donors: int    # distinct laps that won at least one segment (SegmentBests.donor_ids)
    laps: int      # clean laps the minimum ran over (SegmentBests.lap_ids)
    corners: int   # corners in the partition
    segments: int  # 2N+1 pieces the lap was cut into

    @property
    def straights(self) -> int:
        """The partition's straights: `segments - corners`. Named rather than re-derived at each
        call site, because the arithmetic is only obvious once you know the partition is 2N+1."""
        return self.segments - self.corners

    def caption(self) -> str:
        """The ideal's SAMPLE, as the tile caption states it: `ideal lap · 65 laps` — the one name
        every surface gives this number (copy #9, QA 2026-09-26: it was "theoretical best" here,
        "IDEAL LAP" over it, "Ideal lap" in the Library and the chart toggle).

        The Stats tile, the laps.csv trailer and the exported HTML report all print this — it is
        the disclosure §5.4 found the leaving-the-app surfaces skipping — so it is defined ONCE,
        on the value object that carries the counts. A surface that composes its own string from
        `.laps` is free to disagree about the wording the moment either is edited; this cannot."""
        return f"ideal lap · {self.laps} laps"

    def sentence(self) -> str:
        """The full disclosure paragraph under the tiles: what the minimum ran over, and why BOTH
        counts set it. Lives here for the same reason as `caption()` — the Stats page and the
        Qt-free export writer print the identical sentence, and export_data cannot import a view.

        Deliberately says nothing this class's own docstring cannot back: the measured per-doubling
        table and the partition-sensitivity numbers are there, not baked into shipping copy (§5.5
        is the standing lesson about empirical constants in honesty text)."""
        return (f"Stitched from {self.donors} of your {self.laps} clean laps, across the "
                f"{plural(self.corners, 'corner')} and {plural(self.straights, 'straight')} Pacer "
                "found here. Both counts set it: the ideal is the minimum over those laps of those "
                "pieces, so more laps find a lower one and a different set of corners cuts it "
                "differently. " + IDEAL_NOISE_CLAUSE)


@dataclass(frozen=True)
class SegmentGain:
    """One row of the ideal lap's DECOMPOSITION — where a subject lap's gap to the composite
    lives, and whether that gain is a PLAN or a taunt (`SegmentBests.decomposition`).

    `gain` is the seconds the subject gives away in this segment; the gains over all segments
    sum EXACTLY to `subject lap time − SegmentBests.total`, because a lap's segment times sum
    exactly to its lap time. `beat` is how many of the composite's laps drove this segment at
    least as fast as the subject did — the ACHIEVABILITY, and the difference between "you have
    done this 42 times" and "you did it once".

    `priority` is the order the surface presents: `gain × beat/n`. Both factors are on screen,
    so the ranking is checkable by eye against the two columns beside it."""

    index: int              # segment index into SegmentBests (0 … 2N)
    label: str              # "C4" / "C3 → C4" / "S/F → C1" — stats.straights_report's convention
    gain: float             # s the subject lap gives away here (≥ 0)
    beat: int               # laps that drove it at least as fast as the subject (includes it)
    n: int                  # laps admitted on this segment
    donor: int | None       # 0-based lap id owning the segment best (None on a POINT segment)
    ring_cid: int | None    # the corner a surface should point at for this row

    @property
    def priority(self) -> float:
        """gain × the share of laps that already matched the subject here. See the class note —
        and `SegmentBests.beat_counts` for why the share is not a fixed-tolerance hit rate."""
        return self.gain * self.beat / self.n if self.n else 0.0


@dataclass(frozen=True)
class SegmentBests:
    """The IDEAL LAP as a composite of the corner/straight partition — the per-segment minimum
    over the session's clean laps, and everything a caller needs to explain it.

    WHY a partition and not a distance envelope: `corners.segment_times` asserts that a lap's
    2N+1 segment times SUM EXACTLY to its lap time, so summing one lap's best C3 with another's
    best back straight double-counts nothing and drops nothing — the pieces tile the lap. A
    pointwise minimum of cumulative-elapsed curves (what this replaced) cannot make that claim:
    every lap's cumulative elapsed ends at its own lap time, so the min at the finish line is
    just the BEST LAP TIME and the "ideal" is a structural duplicate of it.

    Fields:
      labels    — 2N+1 segment names in track order, ["start", "C1", "C1-C2", …, "C{N}-finish"].
                  The MODEL's names; a surface prints `display_label`, which is the app's.
      cids      — the N corner ids in track order (Corner.cid), so a row can name the corner it
                  belongs to and point a map ring at it without re-reading the corner list.
      lap_ids   — the laps that contributed a row, in session order (see CornerModel.segment_bests
                  for the set).
      times     — (len(lap_ids), 2N+1) float: each lap's own segment times.
      admitted  — (len(lap_ids), 2N+1) bool: which cells cover their own segment (see
                  MAX_DONOR_SPAN_DEV). It is a function of the SPANS, never of the times.
      resolved  — (len(lap_ids), 2N+1) bool: which cells were MATCHED on track at both of their
                  boundaries (`CornerModel.lap_segment_resolved`) rather than interpolated
                  between neighbours. Also never a function of the times.
      bests     — 2N+1 minima over the cells that are BOTH admitted and resolved (C5).
      donors    — 2N+1 lap ids, the argmin per segment; None for a POINT segment (best == 0),
                  where every lap ties at 0 and naming a winner would be arbitrary.
      s_edges   — 2N+2 normalized distances [0…1] of the partition edges on the REFERENCE
                  odometer — the x positions the cumulative ideal is defined at.
      donor_span— 2N+1 (enter, exit) odometer metres of each segment ON ITS DONOR'S own lap, so
                  the ideal curve can follow the donor's real pace through the segment instead of
                  a straight line (CornerModel.ideal_elapsed).
    """

    labels: list[str]
    cids: list[int]
    lap_ids: list[int]
    times: np.ndarray
    admitted: np.ndarray
    resolved: np.ndarray
    bests: list[float]
    donors: list[int | None]
    s_edges: list[float]
    donor_span: list[tuple[float, float]]

    @property
    def total(self) -> float:
        """The ideal lap time (s) — the sum of the per-segment minima. ≤ every donor lap's time,
        because each donor's own segments sum exactly to its lap time and a sum of minima can
        never exceed the minimum of those sums.

        IT IS AN ORDER STATISTIC, NOT A FLOOR, and every surface that prints it must print
        `sample` beside it. A minimum over more laps is never larger, so this number keeps falling
        as the session grows and moves again when the partition is re-cut — measured, tabulated
        and sourced in `IdealSample`. And each cell carries GPS noise, which the minimum picks the
        fast side of: 161 ms fast at synthetic noise 2 (tests/test_truth_matrix.py, row 3)."""
        return float(sum(self.bests))

    @property
    def sample(self) -> IdealSample:
        """The four counts this composite is a minimum over — see `IdealSample`, which carries the
        measured table. One accessor so the Stats block, the hero chip and any future surface print
        the same four numbers rather than each deriving their own."""
        return IdealSample(donors=len(self.donor_ids()), laps=len(self.lap_ids),
                           corners=len(self.cids), segments=len(self.bests))

    def cumulative(self) -> np.ndarray:
        """The ideal's elapsed time at each partition edge (2N+2 values, 0 … total) — the ideal
        LAP CURVE's y, sampled at `s_edges`. Non-decreasing by construction (every segment time
        is ≥ 0), which is why the old envelope's `np.maximum.accumulate` repair is gone."""
        return np.concatenate(([0.0], np.cumsum(np.asarray(self.bests, float))))

    def donor_ids(self) -> list[int]:
        """The distinct laps the composite actually draws on, sorted. A correct ideal draws on
        more than one; exactly one means the ideal IS that lap (see `single_donor_id`)."""
        return sorted({d for d in self.donors if d is not None})

    def single_donor_id(self) -> int | None:
        """The lap id when ONE lap wins every non-point segment — the ideal is then that lap, not
        a synthetic one, and a surface must say so rather than print a duplicate of it. None when
        the composite is genuinely stitched (the normal case) or draws on no segment at all."""
        ids = self.donor_ids()
        return ids[0] if len(ids) == 1 else None

    def gains_vs(self, lap_id: int) -> list[float] | None:
        """Per segment, how much time `lap_id` leaves on the table there (its own time minus the
        segment best, ≥ 0). None when that lap did not contribute a row. This is the ideal's
        DECOMPOSITION — where the gap lives, not just how big it is."""
        if lap_id not in self.lap_ids:
            return None
        row = self.times[self.lap_ids.index(lap_id)]
        return [float(row[j] - self.bests[j]) for j in range(len(self.bests))]

    def display_label(self, j: int) -> str:
        """Segment `j`'s name as the app writes it: a corner is "C4", a straight is "C3 → C4"
        with the timing line spelled "S/F" at both ends ("S/F → C1", "C12 → S/F").

        This is `stats.straights_report`'s convention, deliberately and not by coincidence: the
        STRAIGHTS table and the ideal-lap decomposition list the SAME pieces of track a few
        hundred pixels apart, and two spellings of one segment would read as two segments.
        tests/test_stats_panel_realqt.py pins the two against each other."""
        if j % 2:
            return f"C{self.cids[(j - 1) // 2]}"
        left = f"C{self.cids[j // 2 - 1]}" if j else "S/F"
        right = f"C{self.cids[j // 2]}" if j // 2 < len(self.cids) else "S/F"
        return f"{left} → {right}"

    def ring_cid(self, j: int) -> int | None:
        """The corner segment `j` should point a map ring at: itself if it is a corner, and the
        corner FEEDING it if it is a straight — including the wrap, where the S/F straight is fed
        by the last corner (again `stats.straights_report`'s rule, `ring_cid`)."""
        if not self.cids:
            return None
        return self.cids[(j - 1) // 2] if j % 2 else self.cids[j // 2 - 1]

    def beat_counts(self, lap_id: int) -> list[tuple[int, int]] | None:
        """Per segment, (laps that drove it at least as fast as `lap_id` did, laps admitted
        there) — ACHIEVABILITY. None when that lap did not contribute a row. Ties count, so the
        subject always counts itself and the first number is never 0.

        THIS REPLACES `hit_counts(tol)`, WHICH MEASURED SEGMENT LENGTH. That method counted laps
        within a FIXED 0.1 s of the segment best, over segments whose own duration on these
        recordings runs 0.16 s to 10.07 s — so the tolerance was 62 % of one segment and 1 % of
        another, and the "achievability" it reported correlated with segment DURATION at
        r = −0.95 / −0.82 / −0.80 / −0.95 on the four real recordings. Ranking by
        gain × that rate put a 0.039 s straight at the top of D24's plan, above a 0.213 s corner.

        THIS COUNT IS SCALE-FREE BY CONSTRUCTION, WHICH IS A STRONGER CLAIM THAN A CORRELATION AND
        IS THE ONE THAT IS TRUE. It is the subject's RANK among the admitted laps: multiply any
        segment's column by an arbitrary c > 0 and `times[:, j] <= row[j]` is unchanged, while
        `admitted` is a function of the SPANS and not of the times at all — so every pair this
        returns is identical. `hit_counts(0.1)` is not: the same rescaling changes its answer.
        Both halves are pinned, with the negative control, by
        tests/test_session_pure.py::test_beat_counts_are_not_a_fixed_tolerance_hit_rate.

        The correlation this docstring used to lead with ("r = −0.04 … −0.50 against the same
        durations") does not reproduce. Re-measured on seven lap sets of the owner's four working-set
        recordings as the app opens them (each on its circuit's built-in line — Sandown Park's is the
        owner's own since Q2 — and the line saved beside SD_30_08 restored, †): subject = the best lap; the segments longer than POINT_SPAN_M on the reference odometer;
        beat rate (beat / n) against the segment's mean duration over the composite laps; Spearman
        with tied ranks averaged; permutation p two-sided on Spearman, over 20,000 shuffles of the
        beat rates (seed 0). tests/test_measured_figures.py derives the sentence under the table from
        its cells and, given the footage, re-measures every cell. Sandown 3h is GX010064 alone and
        with GX020064 + GX030064; SD_19_09 is GX010068 alone and with GX020068; SD_30_08 is GX010065;
        MK_18_09, the one anticlockwise recording and the one not at Sandown, is GX010067 alone and
        with GX020067. T16b re-measured it there on 2026-09-23, after the D24 and
        Sandown_09_05_2026 edition went stale when #335 changed corner matching; that edition is
        kept in studio/docs/coaching-tables-on-d24.md. Q2 re-measured it the same day on the
        built-in Sandown Park line: until then a fresh library cut Sandown 3h and SD_19_09 on the
        loader's own line, and on those four rows the table read 14 segments, r −0.158 / −0.505 /
        −0.516 / −0.284 and p 0.689 / 0.093 / 0.055 / 0.253 — none of the seven under 0.05.

        ⚠ PRE-SPLIT — measured before the C1 split of v0.52.0 (7-corner numbering); not re-measured:
        the Sandown 3h and SD_30_08 rows, cut on 15 segments. The split gave Sandown Park one more
        corner and so one more segment; SD_19_09's two rows were re-measured on 16 in
        that PR (cool/a-sweeper-and-a-hairpin-are-two-corners): 2 ch went from r −0.577, Spearman
        −0.554, p 0.035 to the row below, and 1 ch from −0.384 / −0.436 / 0.104. The MK_18_09 rows
        are on its 12-corner track, which the split does not change.

        | recording       | n  | r      | Spearman | permutation p |
        |-----------------|----|--------|----------|---------------|
        | Sandown 3h 1 ch | 15 | −0.094 | −0.041   | 0.883 |
        | Sandown 3h 3 ch | 15 | −0.493 | −0.506   | 0.057 |
        | SD_19_09 1 ch   | 16 | −0.422 | −0.368   | 0.162 |
        | SD_19_09 2 ch   | 16 | −0.634 | −0.496   | 0.053 |
        | SD_30_08 †      | 15 | −0.297 | −0.335   | 0.218 |
        | MK_18_09 1 ch   | 23 | −0.281 | −0.198   | 0.364 |
        | MK_18_09 2 ch   | 23 | +0.196 | +0.250   | 0.248 |

        None of the seven is distinguishable from chance at p < 0.05, and the strongest r
        (SD_19_09 2 ch) explains 40 % of the variance in beat rate — against D24, where none of five
        was and the strongest explained 11 %. SD_19_09 2 ch at p = 0.053 (0.035 before the C1
        split) and Sandown 3h 3 ch at 0.057 (pre-split) are a hint of a coupling, not an established
        one: seven tests at 0.05 expect a third of a false positive. The table before that (#213, before #300, on the
        loader's start lines) found one of five under 0.05, and was not measured the way it said:
        every row kept one POINT segment (a zero-width edge segment of the reference lap that reads
        0 s on some laps and a sliver on others), its Spearman broke tied beat rates in sort order,
        and its SD_30_08 row was two corners of the 13 s pieces the loader cut from a 46 s lap until
        T13. Six of the seven r are negative, which is what a real track produces — a short piece of
        road has less room to differ, so more laps land level with the subject — and because the
        statistic is provably invariant to scale, that correlation is a fact about the driving, not
        about the units. The rejected `hit_counts` had no such defence: its coupling came from a
        tolerance measured in seconds against segments of unequal length.

        It is also the question a driver is actually asking: have I been here before, or was that
        once? And both of its factors are printed as columns beside the row, with the product in
        the row's own tooltip, so the ranking is checkable by eye — the app's standing answer to a
        ranking whose factor a reader cannot see (stats_panel's note at the CORNERS table).

        It is deliberately measured against the SUBJECT lap rather than against the segment best.
        The gain a row shows is the distance from the subject to the best, and the honest
        achievability question about that gain is how routinely the subject's own time there is
        beaten — not how many laps landed inside an arbitrary window around a single minimum."""
        if lap_id not in self.lap_ids:
            return None
        row = self.times[self.lap_ids.index(lap_id)]
        out = []
        for j in range(len(self.bests)):
            adm = self.admitted[:, j]
            out.append((int(((self.times[:, j] <= row[j]) & adm).sum()), int(adm.sum())))
        return out

    def decomposition(self, lap_id: int) -> list[SegmentGain] | None:
        """`lap_id`'s gap to the composite, segment by segment, ranked most-actionable first
        (`SegmentGain.priority` = gain × beat/n). None when that lap did not contribute a row.

        Every segment appears, including the 0.00 s ones — a caller decides what is worth
        showing and must account for the rest, because the gains SUM to the headline gap and a
        top-N slice that does not say so is a table contradicting the tile above it.

        One exception, and it is a correctness exception rather than a display one: a segment the
        subject lap is not ADMITTED on is dropped. A projected window that is materially narrower
        or wider than the lap's own expected span has pushed time across the boundary into its
        neighbour, so that lap's `gain` there is measured against a time it never drove (and its
        neighbour's is inflated by the same amount). The pair still sums correctly — which is why
        the headline is safe — but neither number is advice. Observed on 7.4 % of the D24 0060
        pair's cells; see MAX_DONOR_SPAN_DEV."""
        gains = self.gains_vs(lap_id)
        beats = self.beat_counts(lap_id)
        if gains is None or beats is None:
            return None
        i = self.lap_ids.index(lap_id)
        rows = [SegmentGain(index=j, label=self.display_label(j), gain=gains[j],
                            beat=beats[j][0], n=beats[j][1], donor=self.donors[j],
                            ring_cid=self.ring_cid(j))
                for j in range(len(self.bests)) if self.admitted[i, j]]
        return sorted(rows, key=lambda r: -r.priority)

    def donor_net(self, seg: int, lap_id: int) -> tuple[float, list[int]] | None:
        """(net, around): what segment `seg`'s donor still leads `lap_id` by across `seg` and the
        neighbours in `around` — Σ (lap_id's time − the donor's) over the cells BOTH laps drove
        admitted and resolved. None on a POINT segment, on the donor's own row, for a lap with no
        row, or when `seg` itself fails that mask. Segments 0 and 2N have one neighbour.

        A minimum books a donor's gain and not its price (ADV-6): a late brake is quick into the
        corner and slow out of it, and the row shows the quick half. The three-segment sum also
        has only its OUTER edges, so time that GPS error or a corner edge moved across `seg`'s own
        edges moves the gain and not the net."""
        donor = self.donors[seg]
        if donor is None or donor == lap_id or lap_id not in self.lap_ids:
            return None
        a, b = self.lap_ids.index(lap_id), self.lap_ids.index(donor)
        ok = self.admitted[[a, b]] & self.resolved[[a, b]]
        if not ok[:, seg].all():
            return None
        around = [j for j in (seg - 1, seg + 1) if 0 <= j < len(self.bests) and ok[:, j].all()]
        return float(sum(self.times[a, j] - self.times[b, j] for j in (seg, *around))), around


class CornerModel:
    """Corner detection + per-corner per-lap stats over Session-bound primitives.

    All inputs are Session-bound callables (Session owns the pacer side + its memoized lap sets /
    per-lap caches / active reference): `best_lap_id` / `valid_lap_ids` / `lap_out_of_bests` are the
    memoized lap-set accessors (`lap_out_of_bests`: a GPS dropout or a lap that cut the track); `lap_columns` / `lap_arrays` / `lap_time_dist` are the per-lap
    array fetches; `reference` returns the active cross-recording ReferenceLap (or None). The corner
    math is just numpy on those arrays. `reference_id` is Session.REFERENCE_ID, the sentinel the
    reference stats are parked under.
    """

    def __init__(self, *, reference_id: int,
                 best_lap_id: Callable[[], int | None],
                 valid_lap_ids: Callable[[], list[int]],
                 lap_out_of_bests: Callable[[int], bool],
                 lap_columns: Callable[[int], tuple],
                 lap_arrays: Callable[[int], tuple],
                 lap_time_dist: Callable[[int], tuple | None],
                 reference: Callable[[], ReferenceLap | None]):
        self._reference_id = reference_id
        self._best_lap_id = best_lap_id
        self._valid_lap_ids = valid_lap_ids
        self._lap_out_of_bests = lap_out_of_bests
        self._lap_columns = lap_columns
        self._lap_arrays = lap_arrays
        self._lap_time_dist = lap_time_dist
        self._reference = reference
        # (corners, total_ref) or None
        self._basis_cache: tuple[list[corners.Corner], float] | None | _Unset = _UNSET
        self._stats_cache: dict[int, list[corners.CornerStat]] = {}  # per-lap stats + the reference's own under reference_id
        self._bests_cache: list[float | None] | _Unset = _UNSET  # per-corner session-best time
        # the ideal-lap segment composite
        self._segment_bests_cache: SegmentBests | None | _Unset = _UNSET
        # Per-(lap, total_lap) monotone warp onto the reference odometer — see lap_alignment.
        self._align_cache: dict[tuple, corners.Alignment | None] = {}
        # corners.SessionGeometry or None — see geometry()
        self._geometry_cache: corners.SessionGeometry | None | _Unset = _UNSET
        self._shift_cache: dict[int, np.ndarray] = {}  # lap id -> its fitted rigid shift
        # lap id -> (its robust timing shift or None, why) — see sector_shift; plus the session's
        # residual scale under the key None
        self._timing_cache: dict = {}
        # (the ReferenceLap it was built for, its warp) — see reference_alignment
        self._ref_align_cache: tuple | None = None
        # A fresh token per invalidation (`invalidate` and `invalidate_stats` replace it): a memo
        # DOWNSTREAM of these caches (`Session._story`) keys on it by identity instead of walking
        # every lap's cached stats. An object, not a counter, so a new CornerModel can never
        # reproduce an old one's value.
        self.generation = object()

    def invalidate(self, keep_geometry: bool = False) -> None:
        """Drop EVERY corner cache — called from Session.set_timing_lines (the single
        re-segmentation point): the corner set is detected on + projected through the
        segmentation, so all of them are stale after a timing-line change.

        `keep_geometry`: the start line did NOT move (a sector line was drawn, dragged or
        removed), so the laps are the same laps and the session geometry, its per-lap shifts and
        the sector timing's robust shifts — functions of the laps' traces, the clean-lap set and
        the best lap only — are kept rather than refitted on every drag (cool/sector-dedrift-
        followup: they were about 6 ms of a sector drag's ~10)."""
        self._basis_cache = _UNSET
        self._stats_cache.clear()
        self._bests_cache = _UNSET
        self._segment_bests_cache = _UNSET
        self._align_cache.clear()
        if not keep_geometry:
            self._geometry_cache = _UNSET
            self._shift_cache.clear()
            self._timing_cache.clear()
        self._ref_align_cache = None
        self.generation = object()

    def invalidate_stats(self) -> None:
        """Drop ONLY the per-lap stats (not the corner detection) — called from
        Session.set_reference_session / clear_reference: the per-corner Δ baseline switched
        (best lap <-> reference lap), so every cached per-lap stat delta is stale, but the
        corner windows themselves are unchanged. Recomputed lazily against the new baseline.

        The warp memo goes with them. It does NOT depend on the Δ baseline (it is built from
        `basis()` + the LOCAL best lap's trace, neither of which a reference load moves), so
        keeping it here would be sound — but dropping it makes its lifetime a strict subset of
        `_stats_cache`'s, which is the invariant this file already documents and tests. The win
        is entirely WITHIN one refresh (one derivation instead of nine), so the extra clearing
        costs nothing measurable and removes a whole class of staleness argument.

        The session GEOMETRY memo goes with it for the same reason. Like the warp it does not
        depend on the Δ baseline — it is fitted from the clean laps' traces and the local best
        lap's — but tying its lifetime to `_stats_cache`'s keeps one invalidation story instead
        of two, and it is refitted once per refresh at worst."""
        self._stats_cache.clear()
        self._align_cache.clear()
        self._geometry_cache = _UNSET
        self._shift_cache.clear()
        self._timing_cache.clear()
        self._ref_align_cache = None
        self.generation = object()

    # -------------------------------------------------------- spatial traces for the per-lap warp
    def _best_trace(self) -> tuple | None:
        """The best (reference) lap's local-frame trace (xs, ys, cum) — the spatial anchor side of
        the per-lap warp (corners.project_boundaries). None when there is no usable best
        lap. The reference-odometer corner windows are expressed in this lap's frame, so it is the
        fixed half of every (ref, comparison) trace pair."""
        best = self._best_lap_id()
        if best is None:
            return None
        _t, xs, ys, _v, cum = self._lap_columns(best)
        if len(cum) < 2 or float(cum[-1]) <= 0:
            return None
        return xs, ys, cum

    def _lap_traces(self, lap_id: int, ref_trace: tuple | None) -> tuple | None:
        """The (ref_xs, ref_ys, ref_cum, lap_xs, lap_ys, lap_cum) trace pair the spatial
        alignment needs to map this session's corner windows onto `lap_id`. None (→ this lap
        keeps the normalized projection) when either trace is degenerate. A reference-lap
        (cross-recording) projection has no local trace pair, so it stays normalized."""
        if ref_trace is None:
            return None
        _t, xs, ys, _v, cum = self._lap_columns(lap_id)
        if len(cum) < 2 or float(cum[-1]) <= 0:
            return None
        return (*ref_trace, xs, ys, cum)

    # ------------------------------------------------- the session's geometry (receiver de-drift)
    def geometry(self):
        """This session's `corners.SessionGeometry` — the consensus line of its CLEAN laps plus
        each lap's rigid receiver shift against it — or None when there is nothing to fit one
        from (no usable best lap, fewer than `corners.DRIFT_MIN_LAPS` clean laps, too few stations
        answering). Memoized with the warps and dropped by the same two invalidations.

        WHAT IT IS FOR is in `corners.SessionGeometry`: a consumer receiver's position error is
        nearly constant over one lap, so each lap's whole trace sits displaced by one vector, and
        the spatial match's 3 m gate was being spent on that instead of on the driving. It is
        fitted from the clean laps only (`_clean_lap_ids` — the same set every "best" here is
        drawn from) so that one dropout lap's reconstructed trace cannot tilt the consensus; a lap
        outside that set is still measured against it, on demand, by `lap_shift`."""
        if self._geometry_cache is not _UNSET:
            return self._geometry_cache
        self._geometry_cache = None
        ref_trace = self._best_trace()
        if ref_trace is not None:
            traces = {}
            for lid in self._clean_lap_ids():
                _t, xs, ys, _v, cum = self._lap_columns(lid)
                if len(cum) >= 2 and float(cum[-1]) > 0:
                    traces[int(lid)] = (xs, ys, cum)
            self._geometry_cache = corners.session_geometry(ref_trace, traces)
        return self._geometry_cache

    def lap_shift(self, lap_id: int) -> tuple[float, float]:
        """The rigid translation to remove from `lap_id` before matching it against the reference
        lap — `SessionGeometry.relative_shift`, so the reference lap gets exactly (0, 0) against
        itself. (0, 0) when there is no geometry, or when the lap has no usable trace.

        A lap that was not in the consensus set (a GPS-dropout lap: excluded from every "best",
        still drawn) is FITTED HERE against that consensus rather than left uncorrected, so one
        session has one frame. Memoized per lap alongside the warps."""
        geom = self.geometry()
        best = self._best_lap_id()
        if geom is None or best is None:
            return 0.0, 0.0
        return geom.relative_shift(self._fitted_shift(geom, lap_id), best)

    # Why a lap's splits were or were not de-drifted (`sector_shift`), said in its provenance.
    SHIFT_APPLIED = "applied"
    SHIFT_NO_GEOMETRY = "no geometry"
    SHIFT_UNTRUSTED = "untrusted"

    def sector_shift(self, lap_id: int) -> tuple[tuple[float, float], str]:
        """The rigid translation that moves `lap_id` onto the session's CONSENSUS line before its
        trace is crossed with the sector lines (`Session._sector_drift`), and why: SHIFT_APPLIED,
        or (0, 0) with SHIFT_NO_GEOMETRY (no session geometry: every lap is timed as measured) or
        SHIFT_UNTRUSTED (this lap's robust refit kept too little of the lap, or too few headings,
        or the lap has no usable trace: THIS lap is timed as measured while the rest of the session
        is de-drifted, and its provenance says so).

        ROBUST, NOT `lap_shift`'s least squares (`corners.robust_shift`): a split turns a tilt of
        the shift straight into time, and one wide stretch of a lap tilts a least-squares shift
        (an 8 m excursion over 150 m: about 1 m, and 0.14 s at a slow line). The stations are
        trimmed at the SESSION's residual scale (`SessionGeometry.residual_scale`). Not relative
        to the reference lap either: a split is crossed with lines drawn on the map, not matched
        against another lap's trace, and the consensus frame's mean over the clean laps is about
        zero, so one lap's receiver error does not move a whole column. The corner cells keep
        `lap_shift`, untouched. Memoized per lap with the geometry."""
        geom = self.geometry()
        if geom is None or self._best_lap_id() is None:
            return (0.0, 0.0), self.SHIFT_NO_GEOMETRY
        lap_id = int(lap_id)
        got = self._timing_cache.get(lap_id)
        if got is None:
            if None not in self._timing_cache:
                self._timing_cache[None] = geom.residual_scale()
            off = geom.lap_offsets.get(lap_id)
            if off is None:
                _t, xs, ys, _v, cum = self._lap_columns(lap_id)
                off = (geom.offsets(xs, ys, cum) - geom.consensus
                       if len(cum) >= 2 and float(cum[-1]) > 0 else None)
            t = None if off is None else geom.timing_shift(off, self._timing_cache[None])
            got = (((0.0, 0.0), self.SHIFT_UNTRUSTED) if t is None
                   else ((float(t[0]), float(t[1])), self.SHIFT_APPLIED))
            self._timing_cache[lap_id] = got
        return got

    def _fitted_shift(self, geom, lap_id: int) -> np.ndarray:
        """`lap_id`'s own fitted translation against the consensus, memoized per lap."""
        lap_id = int(lap_id)
        got = self._shift_cache.get(lap_id, _UNSET)
        if got is _UNSET:
            got = geom.shift.get(lap_id)
            if got is None:
                _t, xs, ys, _v, cum = self._lap_columns(lap_id)
                got = (geom.fit(xs, ys, cum)[0] if len(cum) >= 2 and float(cum[-1]) > 0
                       else np.zeros(2))
            self._shift_cache[lap_id] = got
        return got

    def lap_alignment(self, lap_id: int, total_lap: float,
                      edges: tuple | None = None) -> corners.Alignment | None:
        """ONE lap's monotone warp onto the reference (best) lap's odometer — the thing every
        corner-window projection in the app is a read of — MEMOIZED per (lap, total_lap).
        Pass the result as `alignment=` to `corners.project_boundaries` / `segment_times` /
        `lap_corner_stats`.

        NONE IS A LEGAL VALUE, and it means "no warp could be built for this lap" — never "this
        lap drifted too little to need one". There are exactly three causes:
          * NO CORNER BASIS — no usable best lap, or no corner detected in the session (`basis`);
          * NO USABLE TRACE PAIR (`_lap_traces`) — this lap's or the best lap's local trace is
            degenerate, and a cross-recording reference lap has no local pair at all;
          * NO SPATIAL MATCH SURVIVED anywhere on the lap (`corners.lap_alignment`): every
            boundary failed the heading / SPATIAL_MATCH_MAX_M gates, leaving the two timing-line
            anchors, which ARE the normalized map.
        In all three the caller keeps the normalized projection — `project_boundaries` returns it
        verbatim — which is why None is passed through rather than raised on.

        This used to say None meant a lap whose own line length drifted under
        `corners.NORMALIZED_DRIFT_MAX`. #300 deleted that constant, so every lap with a trace pair
        has been warped since and the sentence was false from that commit. Measured on the owner's
        recordings, None is not reached at all: 0 of 38 laps (D24 0060 pair) and 0 of 65 (0062),
        carrying 12-22 and 22-22 matched interior knots of 24 corner boundaries (4-22 and 20-22
        before the session geometry below de-drifted them).
        `tests/test_corner_alignment_memo.py` drives all three causes and guards the wording.

        THE MATCH RUNS THROUGH THE SESSION'S GEOMETRY (M7). The comparison lap's trace is moved by
        `lap_shift` and the anchor sideways by `corners.anchor_offsets`, so the 3 m gate is spent on
        the two lines rather than on the receiver's own bias. On the D24 0060 pair that takes the
        interior boundaries matched from 61.8 % to 95.1 % and `lap_corner_resolved` from 220 to 422
        of 456 cells; on 0062, from 99.7 % to 100 % and 776 to 780 of 780.

        WHY THIS EXISTS. The warp is built from the WHOLE corner partition, so it is the same
        object for every window of a lap — but nine independent call paths each derived it for
        themselves. Measured on the real D24 0060 pair when a 0.5 % drift threshold still kept 22 of its
        38 laps off the spatial path, ONE `stats_view.refresh` ran `corners._spatial_matches`
        **144 times** — 9x per lap that needed it — against the 16 the memo cost. Every lap is
        warped now, so the memo costs one match per lap: 38 on the pair and 65 on 0062, which is
        what makes that refresh 30.4 → 40.0 ms and 42.5 → 65.7 ms of CPU. (Call counts
        are deterministic and are the honest evidence here; the wall/CPU figures in the PR were
        taken as min-of-9 CPU time because this box runs at load average 40-90 and one cProfile
        pass attributed the same work 97.7 ms in one run and 220.4 ms in another.)

        THE KEY IS THE WHOLE DEPENDENCY SET, which is why it is safe:
          * `lap_id` → the comparison lap's trace (`_lap_columns`, itself invalidated on
            re-segment) — and `total_lap` with it, keyed explicitly so a caller measuring the lap
            through a different accessor can never silently read a warp built for another length;
          * the reference half (`basis()`'s corner partition + total, `_best_trace()`) is NOT in
            the key because it is not per-lap — it is covered by INVALIDATION instead: both of the
            two events that can move it (`set_timing_lines` → `invalidate`, a reference change →
            `invalidate_stats`) clear this cache. There is no third writer of `Session._best_cache`.
        A stale warp after a start-line drag would be a far worse bug than the latency, so
        `tests/test_corner_alignment_memo.py` drives the drag / sector edit / undo / reference
        load and asserts the memoized answer equals a from-scratch recompute after each."""
        key = (int(lap_id), float(total_lap)) + ((tuple(edges),) if edges is not None else ())
        got = self._align_cache.get(key, _UNSET)
        if got is not _UNSET:
            return got
        basis = self.basis()
        if basis is None or not basis[0]:
            return None
        corner_list, total_ref = basis
        # The warp is fitted to the WHOLE partition (corners.project_boundaries' `frame`), so a
        # caller asking about one corner gets the alignment the whole-partition callers use.
        frame = [b for c in corner_list for b in (float(c.enter), float(c.exit))]
        # `edges`: the same warp built on OTHER reference-odometer boundaries instead — a stored
        # focus window's two edges (`Session.focus_samples`), matched on track by the same search,
        # geometry and gate as a corner's, so "both edges are knots" means what it means for one.
        if edges is not None:
            frame = [float(b) for b in edges]
        ref_trace = self._best_trace()
        # The receiver's rigid bias is taken out of the comparison lap, and the reference lap's own
        # NON-RIGID deviation from the session's consensus out of the anchor (corners.anchor_offsets
        # — sideways only, so the odometer frame is untouched). THE REFERENCE LAP IS EXEMPT FROM
        # BOTH: its odometer IS the frame, so it must keep matching its own trace exactly, and a
        # sideways anchor would put its own boundaries a metre or more from their definition — on
        # 0060, past the very gate this is widening (its residual runs to 4.9 m at the C8 exit) —
        # and `lap_corner_resolved(best)` would start reading False.
        shift, anchor = (0.0, 0.0), None
        # (A trace exists only for a best lap, so `best` is never None where ref_trace is not.)
        if ref_trace is not None and (best := self._best_lap_id()) is not None and lap_id != best:
            shift = self.lap_shift(lap_id)
            anchor = corners.anchor_offsets(frame, self.geometry(), best, *ref_trace)
        align = corners.lap_alignment(frame, total_ref, float(total_lap),
                                      traces=self._lap_traces(lap_id, ref_trace),
                                      lap_shift=shift, anchor_offset=anchor)
        self._align_cache[key] = align
        return align

    def reference_alignment(self) -> corners.Alignment | None:
        """The CROSS-RECORDING reference lap's warp onto the best lap's odometer, (knot_best,
        knot_ref) — `lap_alignment`'s search at the same corner boundaries, run against the
        reference's own trace moved into this session's frame (`ReferenceLap.trace_xy`, by the
        overlay's similarity fit). MEMOIZED per adopted reference and dropped with the warps.

        None — the normalized projection — when no reference is loaded, the fit was too poor to
        draw (`trace_xy` None), there is no corner basis, or no boundary matched. No rigid shift
        and no anchor offset: the similarity fit has already put the reference on the best lap's
        loop, and the two recordings share no consensus line.

        WHY (TRUTH-10): two recordings are cut at their own start lines and drive their own lines,
        so equal odometer FRACTION is not the same place on track; the Δ trace and this table's
        reference column must compare the same place, as they do for a local lap."""
        ref = self._reference()
        if ref is None:
            return None
        got = self._ref_align_cache
        if got is not None and got[0] is ref:
            return got[1]
        align = None
        basis = self.basis()
        ref_trace = self._best_trace()
        trace_xy = getattr(ref, "trace_xy", None)
        dist = np.asarray(ref.dist, float)
        if (basis is not None and basis[0] and ref_trace is not None and trace_xy is not None
                and len(dist) >= 2 and float(dist[-1]) > 0 and len(trace_xy) == len(dist)):
            corner_list, total_ref = basis
            frame = [b for c in corner_list for b in (float(c.enter), float(c.exit))]
            align = corners.lap_alignment(frame, total_ref, float(dist[-1]),
                                          traces=(*ref_trace, trace_xy[:, 0], trace_xy[:, 1], dist))
        self._ref_align_cache = (ref, align)
        return align

    # ------------------------------------------------------------------ basis + corners
    def basis(self) -> tuple[list[corners.Corner], float] | None:
        """The cached (corner list, reference total distance) pair, or None when there is no
        usable best lap. The reference total is the best lap's odometer length — the basis
        the corner windows (and the delta plot's distance axis) are expressed in."""
        if self._basis_cache is not _UNSET:
            return self._basis_cache
        self._basis_cache = None
        best = self._best_lap_id()
        if best is not None:
            _t, _xs, _ys, _v, cum_best = self._lap_columns(best)
            if len(cum_best) >= 8 and float(cum_best[-1]) > 0:
                total_ref = float(cum_best[-1])
                # The median curvature profile pools the session's clean laps (valid, no GPS
                # dropout), best lap always included — `_clean_lap_ids`, which is now the one
                # spelling of that rule rather than the first of three.
                ids = self._clean_lap_ids()
                traces = []
                for lid in ids:
                    _lt, xs, ys, _lv, cum = self._lap_columns(lid)
                    traces.append((xs, ys, cum))
                d_grid, kappa = corners.pooled_curvature(traces, total_ref)
                self._basis_cache = (corners.detect_corners(d_grid, kappa), total_ref)
        return self._basis_cache

    def corner_list(self) -> list[corners.Corner]:
        """The detected corners (C1… in track order) in best-lap odometer metres. [] when
        no best lap exists. Computed once per segmentation (see basis)."""
        basis = self.basis()
        return basis[0] if basis is not None else []

    # ------------------------------------------------------------------ per-lap stats
    def reference_corner_stats(self) -> list[corners.CornerStat] | None:
        """The cross-recording reference lap's per-corner stats projected onto THIS session's
        corner windows (through `reference_alignment`, the on-track warp; normalized without
        one), or None
        when no reference is loaded. Cached under the reference sentinel key; invalidated when
        the reference or the segmentation changes (invalidate_stats / invalidate)."""
        ref = self._reference()
        if ref is None:
            return None
        got = self._stats_cache.get(self._reference_id)
        if got is not None:
            return got
        basis = self.basis()
        if basis is None or not basis[0]:
            return None
        corner_list, total_ref = basis
        dist, speed_kmh, elapsed = ref.arrays()
        if len(dist) < 2 or float(dist[-1]) <= 0:
            return None
        # ref=None: the reference IS the baseline (self-deltas 0). Its windows are the corners'
        # places on ITS lap (reference_alignment), as a local lap's are on its own.
        stats = corners.lap_corner_stats(corner_list, total_ref, dist, speed_kmh, elapsed,
                                         ref=None, alignment=self.reference_alignment())
        self._stats_cache[self._reference_id] = stats
        return stats

    def lap_corner_stats(self, lap_id: int) -> list[corners.CornerStat]:
        """Per-corner metrics for one lap (time-in-corner, apex/entry/exit speeds, deltas vs
        the baseline's same corner). [] for a degenerate lap or when no corners were detected.
        Cached per lap; cleared on re-segment (and on a reference change via invalidate_stats).

        The Δ baseline is the local best lap normally, or the CROSS-RECORDING reference lap's
        projected corner stats when one is loaded (F7)."""
        got = self._stats_cache.get(lap_id)
        if got is not None:
            return got
        basis = self.basis()
        best = self._best_lap_id()
        if basis is None or not basis[0] or best is None:
            return []
        corner_list, total_ref = basis
        dist, speed_kmh, elapsed = self._lap_arrays(lap_id)
        if len(dist) < 2 or float(dist[-1]) <= 0:
            return []
        ref_stats = self.reference_corner_stats()
        if ref_stats is not None:
            ref = ref_stats
        else:
            ref = self.lap_corner_stats(best) if lap_id != best else None
        # Spatial traces: the best lap (the corner-window reference frame) + this lap.
        # The best lap itself projects onto its OWN odometer (zero drift → identity), so its trace
        # pair is harmless; a degenerate trace → None → normalized projection (unchanged).
        traces = self._lap_traces(lap_id, self._best_trace())
        stats = corners.lap_corner_stats(corner_list, total_ref, dist, speed_kmh, elapsed,
                                         ref=ref or None, traces=traces,
                                         alignment=self.lap_alignment(lap_id, float(dist[-1])))
        self._stats_cache[lap_id] = stats
        return stats

    def lap_corner_resolved(self, lap_id: int) -> list[bool]:
        """Per corner (track order, aligned to `lap_corner_stats`): were BOTH edges of this lap's
        window read off a direct spatial match, rather than interpolated between neighbouring ones?
        [] exactly where `lap_corner_stats` is [] (no basis / degenerate lap); all False when the
        lap has no warp at all (`lap_alignment` is None, so every edge is the normalized fraction).

        It is a read of the SAME memoized warp `lap_corner_stats` used: a boundary is resolved iff
        it is one of that warp's knots (the two timing-line anchors count — they are the same
        physical point on every lap by definition). A match that was dropped for crossing its
        neighbour is not a knot and is therefore not resolved, which is the fail-closed direction.

        WHAT IT SEPARATES, measured against an independent gate-crossing time per cell on the two
        D24 recordings before #335 changed corner matching (full table, stale since, in
        `stats.CornerMatrix`): resolved cells agreed with it to a median 0.004 s (max 0.024 s);
        cells with an interpolated edge disagreed by a median 0.219 s (max 0.886 s) on the 0060
        pair, where 236 of its 456 cells were unresolved (4 of 780 on 0062). #335 left 34.
        THE ONE RULE for which cells a cross-lap corner statistic may count. The CORNERS BY LAP
        grid marks by it; since C4 the CORNERS table (`Session.corner_report`), its Best's
        provenance, the Corners page ★ (`corner_session_bests`) and the phase split
        (`Session.phase_report`) count by it; the STRAIGHTS table and the ideal lap
        (`segment_bests`) by the same rule one and two levels finer (`lap_edge_resolved`,
        `lap_segment_resolved`); and since C5 coaching (`Session.coaching_opportunities` and the σ
        it reads from `Session.corner_consistency`) and the BRAKING table's brake points
        (`Session._brake_rows`) as well.

        TWO SURFACES STILL COUNT EVERY CELL ON PURPOSE, each with its measurement. The per-lap CSV
        writes every value and DISCLOSES which are interpolated instead
        (`export_data.INTERPOLATED_COLUMN` — it is an external format, and a reader diffing last
        week's file needs the rows to stay put). The COASTING table's places
        (`Session.coast_report`) keep every cell because masking them would break the column's own
        stated invariant — "s / lap … adds up to the MEAN coasting per lap" — to reorder places the
        table already prints as tied: on the D24 0060 pair the leader is unchanged, the per-lap
        total would read 2.883 s where the laps coasted 2.812, and the sum-preserving alternative
        (whole laps only) throws away 16 of 38 laps."""
        basis = self.basis()
        if basis is None or not basis[0] or self._best_lap_id() is None:
            return []
        corner_list, _total_ref = basis
        dist, _speed_kmh, _elapsed = self._lap_arrays(lap_id)
        if len(dist) < 2 or float(dist[-1]) <= 0:
            return []
        align = self.lap_alignment(lap_id, float(dist[-1]))
        if align is None:
            return [False] * len(corner_list)
        knots = align[0]
        edges = np.asarray([b for c in corner_list for b in (float(c.enter), float(c.exit))], float)
        on_knot = np.isin(edges, knots)
        return [bool(on_knot[2 * i] and on_knot[2 * i + 1]) for i in range(len(corner_list))]

    def lap_edge_resolved(self, lap_id: int) -> list[bool]:
        """Per corner EDGE, interleaved [C1 enter, C1 exit, C2 enter, …] (aligned to the corner
        partition): was it read off a direct spatial match — a knot of this lap's warp — rather
        than interpolated? The same read of the same memoized warp as `lap_corner_resolved`, one
        level finer, and `lap_corner_resolved(lap)[k]` is exactly `edges[2k] and edges[2k + 1]`.
        [] where that is []; all False without a warp.

        WHY AN EDGE AND NOT ONLY A CORNER. A time, an apex or a grip figure is measured OVER a
        window, so it needs both edges. A SPEED is read AT one edge — the Corners page's Entry and
        Exit columns, and the STRAIGHTS table's trap speed (the next corner's entry) and exit Δ
        (the previous corner's exit) — so it needs only that one. Measured against the Doppler speed
        at an independent line crossing on each edge, over the D24 0060 pair's 38 laps (C4):

            entry speed   matched 272   |Δ| median 0.014 km/h, p90 0.10, max 0.29
                          interpolated 155   median 1.57 km/h, p90 4.70, max 11.5
            exit speed    matched 297   |Δ| median 0.015 km/h, p90 0.09, max 0.66
                          interpolated 156   median 1.10 km/h, p90 4.42, max 7.1

        (0062: 1,447 matched edges at a median 0.004 km/h; 4 interpolated.) Holding a matched entry
        to its interpolated exit would throw away a speed that is good to 0.014 km/h, so the rule
        is one rule applied at the granularity each quantity is read at."""
        basis = self.basis()
        if basis is None or not basis[0] or self._best_lap_id() is None:
            return []
        corner_list, _total_ref = basis
        dist, _speed_kmh, _elapsed = self._lap_arrays(lap_id)
        if len(dist) < 2 or float(dist[-1]) <= 0:
            return []
        align = self.lap_alignment(lap_id, float(dist[-1]))
        if align is None:
            return [False] * (2 * len(corner_list))
        edges = np.asarray([b for c in corner_list for b in (float(c.enter), float(c.exit))], float)
        return [bool(x) for x in np.isin(edges, align[0])]

    def lap_segment_resolved(self, lap_id: int) -> list[bool]:
        """`lap_edge_resolved` read on the 2N+1 pieces of the corner/straight PARTITION rather
        than on the corner windows: piece j runs between partition edges j and j+1, so it is
        resolved iff both of those were matched on track. [] where `lap_edge_resolved` is [].

        The two end pieces are bounded by the TIMING LINE, which is the warp's fixed anchor — the
        same physical point on every lap by definition — so "S/F → C1" needs only C1's entry and
        "C{N} → finish" only C{N}'s exit. This is the same one rule at the granularity a SEGMENT
        time is read at, and it is what `segment_bests` (the ideal lap) and the STRAIGHTS table
        count by; `stats.straights_report` derives the identical mask from the edges itself,
        because it is handed the edges and not the model."""
        edges = self.lap_edge_resolved(lap_id)
        if not edges:
            return []
        e = np.asarray(edges, bool)
        return [bool(x) for x in (np.concatenate(([True], e)) & np.concatenate((e, [True])))]

    def corner_session_bests(self) -> list[float | None]:
        """Per-corner session-best time-in-corner over the CLEAN laps (`_clean_lap_ids`) — the
        purple-cell convention, and now actually matching the per-sector session bests its own
        docstring has always claimed parity with. [] when no corners. Cached; cleared on
        re-segment.

        C4: only cells matched on track at both edges (`lap_corner_resolved`) can be the best — the
        rule the Stats page's CORNERS table and CORNERS BY LAP grid count by. An interpolated window
        was a median 0.22 s off an independent crossing time on the D24 0060 pair before #335
        (0.004 s for a matched one), and a MINIMUM is the statistic that error favours: counting
        every cell, the Corners page ★ sat on an interpolated cell in C2, C6 and C8, whose crossing
        times were 0.53, 0.41 and 0.29 s slower than the starred time. None for a corner no clean
        lap matched: no cell there can be starred, rather than the least imprecise one being
        starred. (The best lap is matched against its own line, and resolves every corner on both
        D24 recordings.)

        §4.1: this ran on the raw valid set while `session_best_splits`, `best_lap_id`,
        `best_rolling_lap` and the ideal composite all excluded GPS-dropout laps. A dropout lap's
        distance is speed-integral reconstructed, so its corner boundaries — and therefore the
        time between them — are exactly what must not be allowed to win a corner. Latent on both
        fixtures (neither has a dropout lap), which is why it survived: nothing on screen was
        wrong until a recording with one arrived, and then only one column of it."""
        if self._bests_cache is not _UNSET:
            return self._bests_cache
        per_lap = [(self.lap_corner_stats(i), self.lap_corner_resolved(i))
                   for i in self._clean_lap_ids()]
        per_lap = [(st, res) for st, res in per_lap if st]
        n = len(self.corner_list())
        bests: list[float | None] = []
        for i in range(n):
            counted = [st[i].time for st, res in per_lap if res[i]]
            bests.append(min(counted) if counted else None)
        self._bests_cache = bests if per_lap and n else []
        return self._bests_cache

    # ------------------------------------------------------------------ ideal lap (D1)
    def _clean_lap_ids(self) -> list[int]:
        """The laps ANY "best" in this service may be drawn from: `Session.consistency_lap_ids()`
        — VALID and not ⚠ (`Session.lap_out_of_bests`), the same set every consistency statistic
        runs on. A dropout lap's distance is speed-integral reconstructed, so its segment
        boundaries (and therefore its segment TIMES) are exactly the ones that must not be allowed
        to win a segment; a lap that cut the track skipped part of the circuit they tile.

        The BEST lap is appended when the dropout rule excluded it — the same guarantee
        `basis()` makes for the detection profile. It is what keeps `total <= best lap time`
        true in the degenerate session where every valid lap is dropout-flagged and
        `best_candidate_ids` fell back to the flagged set.

        THREE SITES SPELLED THIS RULE OUT AND ONE OF THEM DID NOT (§4.1): the detection profile
        and the ideal composite both filtered dropouts and appended the best lap; the per-corner
        session bests — the purple cells, whose own docstring claimed parity with the per-sector
        bests — ran on the raw valid set. One name, one rule, and the odd one out cannot drift
        back."""
        ids = [i for i in self._valid_lap_ids() if not self._lap_out_of_bests(i)]
        best = self._best_lap_id()
        if best is not None and best not in ids:
            ids.append(best)
        return ids

    def segment_bests(self) -> SegmentBests | None:
        """The IDEAL LAP: the per-segment minimum of the corner/straight partition over the
        clean laps (`_clean_lap_ids`), with its donors, its per-lap matrix and the partition
        edges. None when there is no corner partition to composite on — no basis, or no corner
        detected, in which case the "partition" is the whole lap and its minimum is just the best
        lap time. That degenerate value is NOT returned dressed as an ideal: callers hide it,
        following the precedent at stats_panel/export_data.

        Each lap's times come from `corners.segment_times`, which asserts they sum exactly to
        that lap's time. That sum is NECESSARY for a cross-lap composite and not sufficient: it
        holds just as well when a projected window is short and its time has moved into the
        neighbour, which is exactly the defect `corners.project_boundaries` documents. A lap is
        refused any segment whose projected span is not comparable to its own expected span
        (MAX_DONOR_SPAN_DEV) — that is the sufficiency half.

        C5: AND IT MUST HAVE BEEN MEASURED. A segment whose boundaries this lap did not match on
        track (`lap_segment_resolved`) is timed between two guesses, a median 0.22 s off an
        independent line crossing against 0.004 s for a matched one (D24, before #335) — and the
        composite is a MINIMUM, the statistic that error favours, so it is the same argument
        `corner_session_bests` makes for the purple cells. Measured on the D24 0060 pair (38 laps,
        92.5 % of cells resolved after #335) the composite's winning donor sat on an interpolated
        boundary in 5 of its 25 segments and the ideal read **65.637 s where the matched cells say
        65.864 s** — 0.226 s of ideal that nobody drove, 0.133 s of it in C7→C8 alone. The other
        four recordings the `IdealSample` table publishes do not move by so much as a millisecond
        (0062 one and three chapters resolve 100 % of their cells; Sandown and SD_30_08 96.4-98.8 %,
        and none of their unresolved cells was winning anything).

        `admitted` KEEPS ITS OWN MEANING and is not merged with this. It is published as a count
        (`SegmentGain.n`, `beat_counts`) and the scale-free proof in `beat_counts` rests on it
        being a function of the SPANS alone; resolution is likewise not a function of the times,
        so folding it in would keep that proof — but it would move 22 of the 25 beat counts on the
        0060 pair, which is a different statistic on a separately published table (`beat_counts`'
        own). The two masks are therefore both carried, and only the MINIMUM — the one an
        interpolated cell can win by being wrong — takes both. That the plan's denominator still
        counts interpolated cells is a known gap, recorded here rather than fixed in passing.

        Cached; cleared on re-segment (`invalidate`)."""
        if self._segment_bests_cache is not _UNSET:
            return self._segment_bests_cache
        self._segment_bests_cache = None
        basis = self.basis()
        if basis is None or not basis[0]:
            return None
        corner_list, total_ref = basis

        # Partition edges on the REFERENCE odometer: start, each corner's enter/exit, finish.
        # This is the shared frame every lap's own edges are projected FROM, so it is where the
        # composite curve's x lives. (Each lap's own edges are `corners.project_boundaries` of
        # these onto its odometer — computed per lap inside segment_times.)
        ref_edges = [0.0]
        for c in corner_list:
            ref_edges.extend((float(c.enter), float(c.exit)))
        ref_edges.append(float(total_ref))
        ref_span = np.diff(np.asarray(ref_edges, float))
        # A POINT segment (corner starts on the line, or two corners nearly touch) carries ~0 s on
        # every lap; nobody can collapse it further, so every lap is admitted there. Sub-resolution
        # segments are deliberately NOT exempt — see MAX_DONOR_SPAN_DEV's sub-resolution paragraph
        # for the two exemptions that were implemented, measured and reverted.
        is_point = ref_span <= POINT_SPAN_M

        labels = ["start"]
        for i, c in enumerate(corner_list):
            labels.append(c.label)
            nxt = corner_list[i + 1].label if i + 1 < len(corner_list) else "finish"
            labels.append(f"{c.label}-{nxt}")

        ref_trace = self._best_trace()
        rows: list[np.ndarray] = []  # typed, or numpy's stubs take `times` below for 1-D
        spans, edges, lap_ids, expected, resolved = [], [], [], [], []
        for lid in self._clean_lap_ids():
            dist, _speed_kmh, elapsed = self._lap_arrays(lid)
            if len(dist) < 2 or float(dist[-1]) <= 0:
                continue
            traces = self._lap_traces(lid, ref_trace)
            total_lap = float(dist[-1])
            align = self.lap_alignment(lid, total_lap)
            rows.append(corners.segment_times(corner_list, total_ref, dist, elapsed, traces,
                                              align))
            # The same edges segment_times interpolates at — the admission test's input, and the
            # donor's own odometer frame for the ideal curve. project_boundaries is the public
            # half of corners._window_edges; the two constant endpoints (0, total_lap) are never
            # projected, so they cannot collapse. `ref_edges[1:-1]` IS the memo's frame, so the
            # shared warp reads exactly the boundaries it was fitted to.
            interior = corners.project_boundaries(ref_edges[1:-1], total_ref, total_lap,
                                                  traces=traces, alignment=align)
            lap_edges = np.concatenate(([0.0], interior, [total_lap]))
            edges.append(lap_edges)
            spans.append(np.diff(lap_edges))
            # The width each reference segment has on THIS lap under its uniform line-length
            # scaling — what the projected span is compared against (see MAX_DONOR_SPAN_DEV).
            expected.append(ref_span * (total_lap / total_ref) if total_ref > 0 else ref_span)
            resolved.append(self.lap_segment_resolved(lid))
            lap_ids.append(lid)
        if not rows:
            return None

        times = np.asarray(rows, float)
        edges = np.asarray(edges, float)
        expected = np.asarray(expected, float)
        admitted = (is_point[None, :]
                    | (np.abs(np.asarray(spans, float) - expected)
                       <= MAX_DONOR_SPAN_DEV * expected))
        # A segment no lap is admitted on cannot happen while a point segment admits everyone,
        # but a min over an empty set would be inf — fall back to the whole column rather than
        # poison the total.
        for j in range(times.shape[1]):
            if not admitted[:, j].any():
                admitted[:, j] = True
        # C5: …and of those, the cells whose two boundaries this lap actually MATCHED on track.
        may_donate = admitted & np.asarray(resolved, bool)
        for j in range(times.shape[1]):
            if not may_donate[:, j].any():
                may_donate[:, j] = admitted[:, j]
        masked = np.where(may_donate, times, np.inf)
        bests = [float(v) for v in masked.min(axis=0)]
        donors: list[int | None] = [
            None if bests[j] <= 0.0 else lap_ids[int(masked[:, j].argmin())]
            for j in range(times.shape[1])
        ]
        self._segment_bests_cache = SegmentBests(
            labels=labels, cids=[int(c.cid) for c in corner_list], lap_ids=lap_ids,
            times=times, admitted=admitted, resolved=np.asarray(resolved, bool), bests=bests,
            donors=donors,
            s_edges=[e / total_ref for e in ref_edges] if total_ref > 0 else ref_edges,
            donor_span=[(0.0, 0.0) if donors[j] is None else
                        (float(edges[lap_ids.index(donors[j]), j]),
                         float(edges[lap_ids.index(donors[j]), j + 1]))
                        for j in range(times.shape[1])],
        )
        return self._segment_bests_cache

    def ideal_elapsed(self, s_grid) -> np.ndarray | None:
        """The IDEAL LAP's elapsed-time curve sampled at normalized distances `s_grid` ∈ [0,1] —
        the y of `Session.ideal_lap_elapsed`. None when there is no composite.

        Inside each segment the curve follows THE DONOR'S OWN PACE, not a straight line: the ideal
        lap is a real drive (this lap's C3, that lap's back straight), so its shape through a
        segment is the shape its donor drove. The donor's segment time is already exactly the
        segment's best, so replaying its profile lands on the right value at both edges with no
        rescaling — the curve is exact at the edges and honest in between.

        WHY IT MATTERS, measured in #211: drawing each segment as a straight line in (distance,
        time) instead sent `Session.delta_to_ideal_at` to −0.87 s on 18.4 % of samples on the
        Sandown recording — a 163 m / 9.9 s corner is nowhere near constant pace, so the line is
        nowhere near anything anybody drove — and following the donor cut that to −0.159 s.
        Re-measured on the working set (T16b, again once Q2 made Sandown Park a built-in, and by
        TRUTH-10 once the lap side is read on its on-track warp), the worst excursion is
        **−0.022 s**, on SD_30_08 as measured before the corner split (SD_19_09, re-measured after
        it, reaches −0.017 s; 1.17 % of samples on SD_30_08 are negative, 0.11 % on
        SD_19_09 2 chapters and 0.14 % on Sandown 3h 3 chapters — the per-recording table is in
        `theme.format_ideal_run`'s note; −0.255 s and 8.32 % on SD_30_08 before the warp), which is
        then a real "you were up on the ideal through here" rather than an artefact of the
        drawing.

        Those figures read −0.052 s / "under 1 %" until #211 redid this sweep: the original was
        measured on a fixture set that substituted Sandown chapter **3** — one valid lap, so the
        excursion is identically zero — for chapter 1, which is where the real floor is. See
        `Session.delta_to_ideal` for the full note; the lesson is that the sweep passed because its
        fixture could not express the property, not because the bound held."""
        sb = self.segment_bests()
        if sb is None:
            return None
        s = np.asarray(s_grid, float)
        s_edges = np.asarray(sb.s_edges, float)
        cum = sb.cumulative()
        n_seg = len(sb.bests)
        # Each grid point belongs to the segment whose [s_edges[j], s_edges[j+1]) contains it.
        idx = np.clip(np.searchsorted(s_edges, s, side="right") - 1, 0, n_seg - 1)
        out = cum[idx].copy()
        for j in range(n_seg):
            here = idx == j
            lo_s, hi_s = float(s_edges[j]), float(s_edges[j + 1])
            donor = sb.donors[j]
            # A point segment (or a segment nobody donates) contributes its whole time at once:
            # the curve steps at the edge and there is no interior to shape.
            if not here.any() or donor is None or hi_s <= lo_s:
                continue
            d_lo, d_hi = sb.donor_span[j]
            if d_hi <= d_lo:
                continue
            dist, _speed_kmh, elapsed = self._lap_arrays(donor)
            frac = (s[here] - lo_s) / (hi_s - lo_s)
            d_on_donor = d_lo + frac * (d_hi - d_lo)
            t0 = float(np.interp(d_lo, dist, elapsed))
            out[here] = cum[j] + (np.interp(d_on_donor, dist, elapsed) - t0)
        return out

    # ------------------------------------------------------------------ map / seek glue
    def corner_map_markers(self) -> list[tuple[str, float, float, int]]:
        """(label, x, y, direction) per corner — the apex position in LOCAL metres on the
        best lap's trace, for the map's corner labels. [] when no corners/best lap."""
        basis = self.basis()
        best = self._best_lap_id()
        if basis is None or not basis[0] or best is None:
            return []
        corner_list, _total_ref = basis
        _t, xs, ys, _v, cum = self._lap_columns(best)
        apexes = np.asarray([c.apex for c in corner_list])
        mx = np.interp(apexes, cum, xs)
        my = np.interp(apexes, cum, ys)
        return [(c.label, float(mx[i]), float(my[i]), c.direction)
                for i, c in enumerate(corner_list)]

    def corner_entry_media_time(self, lap_id: int, cid: int) -> float | None:
        """TELEMETRY-clock time (s) `lap_id` enters corner `cid` — the jump-to seek target, which
        the player crosses to the media clock itself; the name predates the second clock. Projects
        the corner's enter point onto this lap's odometer and reads elapsed there. None if
        unknown/degenerate. Absolute (lap start + elapsed).

        Goes through the SAME spatial alignment as its siblings — since the memo it now reads
        (`lap_alignment`) is shared, the warp is LITERALLY the one `lap_corner_stats` used, not
        merely one built from the same frame. On
        a drifted lap the bare normalized fraction it used before landed the seek up to ~12 m from
        the corner entry the Corners table was pointing at; measured move on the D24 0060 pair,
        0.373 s.

        `coaching._win` — which scaled a corner window by `lap_total / corner_dist_total` with no
        alignment and no traces, so a coaching row could carry a warp-derived phase triple beside
        a normalized-frame reason — has since moved onto this memo too (`coaching._project_window`),
        which leaves every CORNER-WINDOW projection on one warp.

        One normalized projection remains, in the other direction and outside this family:
        `Session._brake_rows` maps each lap's brake ONSETS back into the reference odometer by
        `× ref_total/lap_total` (studio/session.py) for the Stats ▸ BRAKING table and the Coaching
        rows' braking-direction line. It projects samples, not windows, and is untouched here."""
        return self.corner_edge_media_time(lap_id, cid, "enter")

    def corner_edge_media_time(self, lap_id: int, cid: int, edge: str) -> float | None:
        """`corner_entry_media_time` for either edge: `edge` is "enter" or "exit". The same
        projection on the same warp, so a pass's entry and exit come off one alignment."""
        basis = self.basis()
        if basis is None or not basis[0]:
            return None
        corner_list, total_ref = basis
        corner = next((c for c in corner_list if c.cid == cid), None)
        if corner is None:
            return None
        td = self._lap_time_dist(lap_id)
        if td is None:
            return None
        times, dists = td
        total_lap = float(dists[-1])
        if total_lap <= 0:
            return None
        d_edge = float(corners.project_boundaries(
            [float(corner.enter if edge == "enter" else corner.exit)], total_ref, total_lap,
            alignment=self.lap_alignment(lap_id, total_lap))[0])
        return float(np.interp(d_edge, dists, times))

    def pass_clip(self, lap_id: int, cid: int) -> tuple[float, float] | None:
        """The TELEMETRY-clock (start, end) of the clip that shows `lap_id`'s pass through corner
        `cid` (the Corners tab's Quickest passes): from PASS_LEAD_S before the entry, or the
        previous corner's exit when that is later (on the demo the straights before C2, C4 and C7
        take 1.3-1.8 s, so a flat lead-in would open inside the corner before), to PASS_TAIL_S
        after the exit. The previous corner of the first one is the last corner of the lap before.
        None when the pass has no entry or exit."""
        basis = self.basis()
        if basis is None or not basis[0]:
            return None
        cids = [c.cid for c in basis[0]]
        if cid not in cids:
            return None
        enter = self.corner_edge_media_time(lap_id, cid, "enter")
        leave = self.corner_edge_media_time(lap_id, cid, "exit")
        if enter is None or leave is None or leave <= enter:
            return None
        k = cids.index(cid)
        prev = (self.corner_edge_media_time(lap_id, cids[k - 1], "exit") if k > 0 else
                self.corner_edge_media_time(lap_id - 1, cids[-1], "exit") if lap_id > 0 else None)
        start = enter - PASS_LEAD_S
        if prev is not None and start < prev < enter:
            start = prev
        return start, leave + PASS_TAIL_S
