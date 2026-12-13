"""Auto coaching summary: the post-load "opportunities" model.

PACER-FREE BY CONTRACT (numpy only, no Qt). Does NOT recompute corner / driving / consistency
math; it COMPOSES the values Session already caches into a ranked, explainable shortlist of
"where to find time vs your own best lap" — every number measured and deterministic (no ML).

What it does: per corner, the median time lost vs your own best over the consistency laps
(valid, dropout-free); corners ranked by that loss, biggest first. For every ranked corner a
dominant reason (apex / braking / coasting / line / consistency) is picked from five signals, each
mapped to a comparable strength; the strongest wins (ties → a fixed reason priority), REASON_NONE
when none fires. The lever signals are the driver's HABIT, like the loss beside them: per corner,
the median over the same counted laps of each lap's apex speed, exit speed, time on the brakes and
time coasting against the best lap's (`lap_window_inputs`), never one lap's. "Line" is a MEASURED
signature (the best lap slower at the apex AND faster out, `LINE_APEX_DELTA_KMH`); "consistency" is
the lap-to-lap spread the row falls back on when no input explains the loss. summarize returns
enough=False under MIN_LAPS consistency laps. Pure + deterministic (corners in cid order, candidate
laps ascending).

Each row also carries `Evidence` — how many of your laps have ALREADY matched that corner's
target and how wide the corner's own interquartile spread is — which decides two things a bare
`time_lost` cannot: whether the corner is execution work or pace work (`REACH_*`), and whether
the row carries a claim at all (`ABSTAIN_*`). The session's rows then cluster into one `Theme`.
See the "spread, reach and the evidence gate" block below for the measured numbers.
"""

from __future__ import annotations

import math
from collections.abc import Iterable, Sized
from dataclasses import dataclass, field, replace
from typing import cast

import numpy as np

from . import corners as corners_mod
from . import data_quality, driving, units
from . import stats as stats_service
from ._signal import DASH, PrintedGap, fmt_unsigned, plural, printed_gap_ms
from .corners import project_boundaries

# Min clean laps before coaching; the per-corner loss is a MEDIAN, ill-defined/unstable below 3.
MIN_LAPS = 3

# D2: the three equal-distance phases a corner window is split into for the entry/apex/exit
# Δt-vs-best decomposition, in track order. The dominant phase is named in the reason sentence.
PHASE_ENTRY = "entry"
PHASE_APEX = "apex"
PHASE_EXIT = "exit"
PHASES = (PHASE_ENTRY, PHASE_APEX, PHASE_EXIT)

# m prepended to a corner window when matching brake events — braking starts on the straight
# before turn-in (~1 medium-kart brake zone), upstream of the model's cornering-start enter point.
BRAKE_APPROACH_M = 30.0

# Reason ids, ordered by the tie-break PRIORITY when two signals tie: a directly-actionable input
# (apex) over a process cue (braking, coasting), then the measured line signature; raw
# inconsistency last. CONSISTENCY is the id the lap-to-lap-spread fallback fires under — it was
# stored and shown as "line" until COACHING-5, a word nothing positional had measured (DOMAIN-5).
# "line" is kept, not renamed: a focus entry promoted under it keeps its id (`focus.py` stores the
# kind), and from now on the id means a MEASURED line difference (`LINE_APEX_DELTA_KMH`).
REASON_APEX = "apex"
REASON_BRAKING = "braking"
REASON_COASTING = "coasting"
REASON_LINE = "line"
REASON_CONSISTENCY = "consistency"
REASON_NONE = "none"  # a ranked corner with no positive signal (still shows the time lost)
# The spread would be the reason, but the corner's passes are level (see "the level step" below):
# the row keeps its rank and its time lost and names no cause. Never a theme's cause.
REASON_LEVEL = "level"
_REASON_PRIORITY = (REASON_APEX, REASON_BRAKING, REASON_COASTING, REASON_LINE, REASON_CONSISTENCY,
                    REASON_NONE)


@dataclass(frozen=True)
class Reason:
    """The dominant measured reason a corner is losing time, with the supporting numbers (only the
    kind-relevant fields are non-zero; all carried so UI/tests read them uniformly)."""

    kind: str
    contribution: float          # estimated s of loss attributed to this reason (the score)
    # The three levers are medians over the counted laps (the cells `time_lost` is a median of) of
    # each lap's difference from the best lap, floored at 0 — the habit, not one lap's anecdote.
    apex_speed_deficit: float    # median of (best apex − lap apex) (km/h, > 0: slower than best)
    brake_extra_s: float         # median of (lap − best) time on the brakes in the window (s)
    coast_extra_s: float         # median of (lap − best) coasting inside the corner (s)
    sigma: float                 # cross-lap σ of time-in-corner (s)
    # The line signature's two halves (COACHING-5), the same medians NOT floored: a best lap that
    # is SLOWER at the apex than the laps' habit reads < 0 here where `apex_speed_deficit` reads 0.
    # Defaults keep the positional constructors (kind … sigma) valid.
    apex_speed_gain: float = 0.0  # median of (best apex − lap apex), signed (km/h)
    exit_speed_gain: float = 0.0  # median of (best exit − lap exit), signed (km/h, > 0: best exits faster)


@dataclass(frozen=True)
class PhaseLoss:
    """D2: the entry / apex(mid) / exit Δt-vs-best decomposition of ONE corner (s): per third, the
    MEDIAN over the counted laps of that lap's clock over the third minus the best lap's
    (`Session.phase_report`'s row — COACHING-2; it was the median-TIME lap's thirds alone). A
    WHERE-IN-THE-CORNER profile, NOT the Opportunity's ``time_lost``: each third is its own median,
    so the three need not sum to it, nor even agree with it in sign (every third's median can sit
    below the best lap's while the corner's median time still loses). Each third is positive when
    the laps are typically slower than best over it, negative when faster."""

    entry: float             # median Δt over the entry third (first 1/3 of the corner window, s)
    apex: float              # median Δt over the apex/mid third (s)
    exit: float              # median Δt over the exit third (s)

    @property
    def total(self) -> float:
        """The sum of the three medians — the scale `dominant_phase_clause` weighs the worst third
        against. It is no lap's net and not ``time_lost`` (a median of whole-corner times): never
        present it as either."""
        return self.entry + self.apex + self.exit

    @property
    def dominant(self) -> str:
        """The phase id (PHASE_*) costing the most time — the largest of the three thirds. Ties
        resolve to track order (entry, then apex, then exit) for determinism."""
        vals = {PHASE_ENTRY: self.entry, PHASE_APEX: self.apex, PHASE_EXIT: self.exit}
        return max(PHASES, key=lambda p: vals[p])

    def as_tuple(self) -> tuple[float, float, float]:
        return (self.entry, self.apex, self.exit)


# A zero decomposition (no phase data available / window degenerate) — keeps every row uniform.
_NO_PHASES = PhaseLoss(entry=0.0, apex=0.0, exit=0.0)


# ------------------------------------------------ spread, reach and the per-corner evidence gate
#
# WHY THIS EXISTS. `time_lost` is median-minus-your-best-lap, and on its own it cannot tell two
# very different drivers apart. A driver who has hit the target here on 9 of 38 laps and one who
# has hit it twice in 65 get the identical row and the identical sentence — yet the first needs
# "do again what you already did" and the second needs "find something new". Worse, a median-minus-
# best gap can be smaller than the corner's own lap-to-lap scatter, in which case the row is not an
# opportunity at all, it is sampling noise wearing a number.
#
# MEASURED (T16b, 2026-09-23) on the two working-set recordings that stand where D24's 0060 and
# 0062 stood: 0068 is SD_19_09_26 (GX010068 + GX020068) and 0064 is Sandown 3h 2026 (GX010064 +
# GX020064 + GX030064), both read-only on the owner's Desktop (0068: 36 clean laps, 8 corners, 7 rows
# above the panel's display resolution; 0064: 62 clean laps, 7 corners, 6 rows). Rank is by time
# lost, before the gate sinks the abstained rows. "reached" is how many laps matched the best lap's
# own time through the corner, over the laps whose time through it counts — since C5, the ones
# matched on track at its entry and exit on the lap and on the best lap, so a corner can count fewer
# than the session's clean laps. The D24 edition, which #344 marked stale after #335 changed corner
# matching, is kept in studio/docs/coaching-tables-on-d24.md. Both are timed on the built-in Sandown
# Park line, which is the owner's own saved line (Q2, re-measured 2026-09-23); until Q2 a fresh
# library cut them on the loader's own line, which sat at C1's turn-in, about 100 m from the real
# start/finish, and every figure below moved when it went.
#
# ⚠ PRE-SPLIT — measured before the C1 split of v0.52.0 (7-corner numbering); not re-measured: the
# 0064 rows. The corner detector then cut Sandown Park's old C1 into a sweeper (C1) and a hairpin
# (C2), so the track has 8 corners and the old C2…C7 are C3…C8. 0068's rows were re-measured on
# the 8-corner partition in that PR (cool/a-sweeper-and-a-hairpin-are-two-corners, 2026-12-12);
# 0064's still number 7 corners and were cut on the old partition, and their footage checks refuse
# to compare them (tests/_stale.PRE_SPLIT). The bullets below are this table's arithmetic over all
# its rows, 0064's pre-split ones included.
#
#   rec   corner  rank  lost s  sigma s  IQR s  reached  gate
#   0068  C6         1   0.093    0.064  0.065     3/35  ranked
#   0068  C8         2   0.078    0.081  0.102     4/36  ranked
#   0068  C2         5   0.066    0.151  0.088     4/36  ranked
#   0068  C1         3   0.072    0.376  0.147     6/36  spread
#   0068  C5         4   0.072    0.163  0.171    10/35  spread
#   0068  C3         6   0.060    0.136  0.096     5/35  level
#   0068  C4         7   0.049    0.117  0.091     9/36  level
#   0064  C1         1   0.229    1.278  0.309     3/61  ranked
#   0064  C4         2   0.193    1.051  0.231     5/61  ranked
#   0064  C7         3   0.178    0.659  0.305     4/62  ranked
#   0064  C6         4   0.167    0.547  0.187     4/62  ranked
#   0064  C2         5   0.096    0.276  0.216    14/62  spread
#   0064  C3         6   0.010    0.815  0.227    26/62  level
#
# cool/level-is-level (2026-11-30) re-labelled 0064's C3 from spread to level, off its printed cells
# alone: its 0.010 s prints under the 0.07 s step, which is now checked before the spread test. No
# other row moves: 0068's C2 and C3 already read level, and every other loss is 0.072 s or more
# (0068's C4 prints "0.07", at the step, so stays spread). Not re-measured off the footage. (0068's
# corners in this paragraph are the 7-corner numbering of the time: the C1 split re-measured them.)
#
# (tests/test_measured_figures.py derives every figure below from this table, and re-measures the
# table itself when pointed at the footage — which CI does not have.)
#
#   * σ ≥ time_lost on 12 of those 13 rows. The worst: 0064 C3 lost 0.010 s against σ 0.815 s
#     (81.5x), 0064 C1 lost 0.229 s against σ 1.278 s (5.6x). Without the gates below, the first of
#     those would carry a live Jump button beside a number under a tenth of the corner's own
#     scatter.
#   * σ is NOT the right spread statistic: on 0064 C4 it reads 1.051 s while the interquartile
#     range is 0.231 s — five times the width of the whole middle half, where normal scatter would
#     put σ at three quarters of it — because a handful of slow laps drag the second moment and a
#     quartile does not. The gate below reads the IQR, and so does the line row's sentence.
#   * the reach rate (how many counted laps already matched the corner's target) runs 5 %..42 % and
#     splits at 1 lap in 10 — 8 of the 13 rows are corners the driver reaches routinely, 5 are
#     corners reached only a few times a session. The split is not a clean one: REACH_REPEAT_FRAC's
#     note below says how close to the line the rows sit.
#
# WHAT THE BRIEFED PREMISE GOT WRONG, and it is worth writing down: the target the ranking uses is
# the BEST LAP's time through the corner, and that is almost never a lone outlier. `z > 1.5` (the
# other laps' mean minus the target, over their σ) fires on none of the 13 rows, and every row has
# at least two OTHER laps strictly beating it (2..25 of them). (On the loader's line, before Q2, it
# fired on one, 0068 C5 at z 1.61, which one lap beat.) Nor is
# it "your optimal line": the best lap's corner time was slower than that corner's own best instance
# at every corner of each recording — on 0068 at all 8 of 8 (by 0.02..0.21 s), and on 0064, pre-split
# and in its 7-corner numbering, at all 7 of 7 (by 0.06..0.34 s; not re-measured since).
# So ABSTAIN_ONE_OFF below has not fired on either full recording, and a 3-lap session can
# trivially produce it. It fired on all five single chapters before cool/coaching-reach-within-the-
# step let a one-lap target rank when the typical pass loses the step against the next-quickest pass
# too (the full recordings cannot move — every row above has at least 3 laps at its target).
# Re-measured at 0dc14c48 (2026-11-29) on 0068's two chapters, it fires on neither: each one-off
# now ranks, sized to its next-quickest pass. 0064's three were not re-measured: if each still
# holds its one-off, it fires on three of the five single chapters, and their footage check will
# say.
# Since cool/level-is-level (2026-11-30) a one-off whose loss prints under the 0.07 s step reads
# level instead, so each of those three holds its one-off only if its loss prints 0.07 s or more;
# the count can only fall, and it moves no ranked or abstained cell of the THEME table below.

# A corner needs at least this many clean instances before ANY per-corner claim is made about it.
# (The session-level MIN_LAPS gate above is a different question — it asks whether the median is
# defined at all; this one asks whether THIS corner was actually driven enough times to talk about.)
MIN_CORNER_LAPS = 3

# "You have already done this" needs more than one lap saying so. The BEST LAP's own instance is
# always in the candidate set, so a reach count of 1 means nothing but the baseline itself ever got
# there — a target with no second witness is not a target. Since cool/coaching-reach-within-the-step
# the second witness may be slower than the target by less than the claim's own margin
# (`SECOND_PASS_STEP_S`, `loss_to_next_is_level`): this count is the exact one.
MIN_REACH_LAPS = 2

# ...and it needs to be more than a rounding-level rate: fewer than 1 lap in 10 at the target is a
# corner you have visited, not a pace you have established.
#
# THE MEASURED REASON FOR 10 % DOES NOT HOLD ON THE WORKING SET, AND THE VALUE IS CARRIED FORWARD
# UNVERIFIED (T16b). The line was put in a gap in the evidence table's reach rates. On D24 it sat in
# the widest gap before #300 and the second-widest after it, and #339 re-measured the rows after #335
# changed corner matching and found it in only the 4th-widest. On the working-set table above, the
# 13 real rows' reach rates sort as 4.9 6.5 6.5 8.2 8.6 | 11.1 11.1 14.3 16.7 22.6 25.0 28.6 41.9 % —
# the gap across 10 % runs from 8.6 to 11.1 %, 2.54 points, the 5th-widest of 12 (against 13.36 for
# 28.6 → 41.9 %), and three of the thirteen rows sit within one lap of the line: one lap more or fewer
# through the target moves each of them between execution and pace work. So no measurement puts the
# line at 10 % rather than somewhere else, on D24 or on the working set. The value is NOT moved here:
# re-deciding a behaviour constant is the owner's call, and T16b's pull request carries the
# measurement it would need.
REACH_REPEAT_FRAC = 0.10


def reach_line(n_laps: int) -> int:
    """The fewest laps at the target that make a corner of `n_laps` counted laps REACH_REPEAT — the
    one line rule `corner_evidence` classifies by and `theme_tipping_row` reads distances from.

    For integer counts `reach >= max(MIN_REACH_LAPS, ceil(f·n))` is exactly `reach >=
    MIN_REACH_LAPS and reach >= f·n` (an integer clears a real x iff it clears ceil(x)), with the
    same float product, so there is one rule and no rounding seam between its two readers."""
    return max(MIN_REACH_LAPS, math.ceil(REACH_REPEAT_FRAC * n_laps))

# A claim must clear half the corner's own INTERQUARTILE spread to be aimable. Not a significance
# test — with 36-62 laps the standard error of a median is ~0.03 s and almost nothing would abstain
# — but an ACTIONABILITY test: a driver cannot aim at 0.03 s inside a band whose middle half is
# 0.20 s wide, however real the 0.03 s is. Measured: 3 of the 13 real rows abstain here, and the
# highest-ranked is third on 0068 and fifth on 0064 (0068 C1, 0.072 s on offer against a 0.147 s
# interquartile band; 0064 C2, 0.096 s against 0.216 s); a fourth, 0064 C3 (0.010 s), reads level
# first since cool/level-is-level. The margin's case is the actionability
# argument above, not those counts.
SPREAD_MARGIN = 0.5

# The standard error of a median from its interquartile range, by the normal approximation
# SE ≈ 1.2533 σ / √n with σ ≈ IQR / 1.349 (the form focus.py's comment quotes). Public so the focus
# verdict can take the same SE when it is next revised. Nothing prints it: it only widens the
# "Start with" tie margin on short sessions (`lead_ties`).
SE_MEDIAN_K = 1.2533 / 1.349

# How many standard errors of two rows' difference their gap must clear before "Start with" may
# name one of them alone — measured on the working set's 22 ranked pairs above `lead_ties`.
TIE_SE_K = 1.5

# How a corner's target relates to what the driver has actually produced — the "can't vs didn't"
# axis, and the one thing that changes the instruction rather than only the number.
REACH_REPEAT = "repeat"    # reached routinely (>= REACH_REPEAT_FRAC of laps): EXECUTION work
REACH_RARE = "rare"        # reached, but seldom: PACE work — new ground, not a repeat
REACH_NEVER = "never"      # no clean lap has ever matched the target
REACH_UNKNOWN = "unknown"  # not measured (a row built without the per-lap times) — no claim either way

# Why a corner carries no ranked claim. "" is the ranked case; the rest are shown, never dropped —
# a row that says why it is not ranked is worth more than a row that silently disappears.
ABSTAIN_NONE = ""
ABSTAIN_FEW_LAPS = "few_laps"   # too few clean instances of this corner to say anything
ABSTAIN_ONE_OFF = "one_off"     # only the baseline reached the target, and the typical pass is
#                                 level with the next-quickest one (`loss_to_next_is_level`)
ABSTAIN_SPREAD = "spread"       # the claim is inside the corner's own lap-to-lap scatter
ABSTAIN_LEVEL = "level"         # the loss itself is inside the timing step (`loss_is_level`); wins
#                                 over ONE_OFF and SPREAD (cool/level-is-level)

# A LOSS INSIDE THE TIMING STEP IS NOT SOMETHING TO WORK ON (owner's ruling, cool/coaching-ranks-
# past-the-step). The demo's debrief put C2 (+0.04 s) and C7 (+0.03 s) on the focus list in the loss
# colour while each row said its passes were "level … under 0.07 s": the app's rule is that a claim
# must beat the step, and the time lost is a difference of two corner passes of ONE recording, so
# its step is `stats.corner_delta_step(False)`, the Corners table's Δbest step (0.07 s). No luck
# allowance: the best lap's selection bias on this figure is +0.008 s (refused-2026-09.md §39).
# Decided on the PRINTED loss, as `lap_table.corner_delta_colour` decides, so "+0.07 s" never reads
# level. It was checked LAST, so a row another test already gated kept that test's words.
#
# A GAP INSIDE THE STEP IS NOT A GAP (coordinator's ruling, cool/level-is-level, 2026-11-30). Checked
# last, a row under the step that only the best lap had matched said "only your best lap has been
# this quick here" — on a 5-lap synthetic session C4 +0.03 s read "1 of 5 laps" while Corners ▸
# Quickest passes put 3 more laps level with that very pass — and a session whose every loss sat
# under the step was headlined "no corner clears its own lap-to-lap spread". So the step is now
# checked right after FEW_LAPS: a row whose printed loss is under it is LEVEL whatever the reach and
# spread tests would say, and its "Done it?" cell says "level", not an exact count (`done_it_text`).
# Every test it moved ahead of also abstains, so no row's rank, size or order moves.
#
# MEASURED (habit-free synthetic days at the reference noise, the corners' TRUE loss timed on the
# truth over the same laps; 6 grids, 188 days at 9 / 14 / 20 laps and with C4 planted 0.05 /
# 0.10 / 0.20 s): of 375 corners on the focus list before, 156 (42 %) truly lost under 0.03 s and
# 127 more under 0.07 s; after, 1 and 19. Of the 92 that truly lost 0.07 s or more, 10 leave the
# list. A planted 0.10 or 0.20 s corner never leaves it (40 of 40 kept); a planted 0.05 s one
# leaves on 7 of 10 days. 103 of the 188 days rank no corner after (habit-free 14 laps: 28 of 40).
# CORRECTED (cool/coaching-reach-within-the-step, 2026-11-28): "never leaves it" counted only the
# planted corners the reach gate had already let onto the list. On that PR's grid (72 days per
# plant), of the planted corners the strict reach gate ranked, the level rule kept 46 of 46 at
# 0.20 s and 40 of 45 at 0.10 s; but the reach gate itself held the planted corner back on 26 of 72
# days at 0.20 s and 27 of 72 at 0.10 s, under 0.29.0. With `SECOND_PASS_STEP_S` it holds it back
# on 0 and 1 of 72 (the table above that constant).
LOSS_STEP_S = stats_service.PB_PRECISION_S   # = stats.corner_delta_step(False)


def loss_is_level(time_lost: float) -> bool:
    """Whether a corner's time lost, as its cell prints it ("+0.04 s"), is inside `LOSS_STEP_S`."""
    return float(f"{float(time_lost):.2f}") < LOSS_STEP_S


# THE SECOND WITNESS IS JUDGED AT THE TIMING STEP, NOT TO THE MILLISECOND (cool/coaching-reach-
# within-the-step). The second-witness test asked that a second lap "matched or beat" the best
# lap's pass, with no tolerance: a corner whose next-quickest pass was 0.001 s slower than the best
# lap's was held back as a one-off, however far the typical pass sat behind both. Now a corner the
# best lap alone has matched is still ranked when the typical pass loses the step AGAINST THE
# NEXT-QUICKEST PASS TOO (the quickest one that is not the best lap's own): the claim then holds
# against a pace reached on two laps, which is what "a repeatable target" asked for. The row's
# number, and its "Done it?" count, are unchanged: still against the best lap, still exact.
#
# MEASURED (on the synthetic grid #740 used: the demo circuit at the reference
# recording's GPS noise, 9 / 14 / 20 laps — 120 habit-free days and 72 days each with C4 planted
# 0.05 / 0.10 / 0.20 s slower on every lap but the three truly fastest; every corner's TRUE loss
# timed on the generator's truth over the same laps; the 0.29.0 level rule kept in every gate).
# "S" is the strict match this replaces, "R" this rule, "T70" a second lap within 0.07 s of the
# best lap's pass, "T35" within half the step, "Q70" the quickest pass within 0.07 s of the
# second-quickest. Ranked = ranked rows, all days; false = true loss under 0.03 s (one-sided Fisher
# p of a higher false share than S's); worst = days whose first ranked corner is the truly worst:
#
#   gate  ranked  true>=0.07  0.03-0.07  false        nothing ranked  worst    planted kept
#   S        200         147         51  2 (1.0 %)    165 of 336      119/171  14 / 40 / 46 of 72
#   R        368         288         74  6 (1.6 %)     78             218/258  21 / 66 / 72
#   T70      457         306        135  16 (3.5 %)    51             229/285  29 / 66 / 72
#   T35      367         252        104  11 (3.0 %)    84             192/252  27 / 60 / 68
#   Q70      449         300        134  15 (3.3 %)    54             227/282  29 / 66 / 71
#
# R was chosen on the first half of the days (S 1 false of 99, R 4 of 189, T70 9 of 231) and held
# on the second, disjoint half (S 1 of 101, R 2 of 179, T70 7 of 226), and again on a third batch
# whose seeds no other day and no other plant size shares (60 habit-free days, 36 per plant): S 4
# false of 106, R 5 of 201; planted kept 8 / 14 / 22 of 36 strict, 14 / 35 / 36 with R.
#
# A ROW RANKED ONLY THROUGH THIS STEP IS SIZED FROM THE NEXT-QUICKEST PASS (#750 review, M2;
# `Evidence.one_off_s`). Against the lone best pass, times [10.0, 10.30, 10.5 x6] ranked at
# +0.50 s where the pace two laps reached gives 0.20 s. Measured on all three batches (569 ranked
# rows, 263 of them such rows; the gate, and so the ranked set, false focus and planted corners
# kept, are unchanged): printed minus true loss on those rows went from +0.0125 s on average (max
# +0.084) to -0.0200 s (max +0.061), and the first ranked corner is the truly worst on 346 of 404
# days either way (the 16 days whose first corner changed split 8 / 8). Against S its false share
# is within noise (p 0.42; T70's is p 0.05, T35's 0.11), it keeps every planted 0.20 s corner (S:
# 46 of 72) and 66 of 72 planted 0.10 s ones (S: 40), and a habit-free day ranks nothing on 53 of
# 120 days instead of 86. A within-0.07 s tolerance alone ranks the most, but more than doubles the
# false share; half the step misses planted 0.20 s corners on 4 of 72 days. The demo does not
# move: its C3 (+0.08 s, only the best lap at its target) is 0.05 s behind its next-quickest pass.
#
# THE SWITCH, AND WHOSE RULING IT AMENDS. This amends the owner's COACHING-4 amendment (1) (a
# corner one lap short at the two-lap line takes itself off the ranking) by the coordinator's
# ruling on this measurement (wave 27; docs/DECISIONS.md). Set SECOND_PASS_STEP_S = None and the
# strict match is back exactly: no one-lap target ranks, `_one_lap_over` abstains again at the
# two-lap line and the theme says "one lap fewer at its target and it would not count" (the golden
# gate's `test_the_reach_switch_off_restores_the_strict_gate` holds that).
SECOND_PASS_STEP_S: float | None = LOSS_STEP_S


def loss_to_next_is_level(times, target: float, time_lost: float) -> bool:
    """Whether a corner the best lap alone has matched (its pass the quickest of `times`, every
    other one slower than `target`) is LEVEL against its next-quickest pass, at
    `SECOND_PASS_STEP_S` (never None here), on the printed figure as `loss_is_level` decides: the
    typical pass's
    loss to the best lap, less the next-quickest pass's own gap to it. True: no repeatable target
    (ABSTAIN_ONE_OFF). A corner no lap reached (the best lap's own pass not counted) stays a
    one-off in `corner_evidence` and never asks."""
    t = np.sort(np.asarray(times, float))
    gap = max(0.0, float(t[1]) - float(target))
    return float(f"{float(time_lost) - gap:.2f}") < float(SECOND_PASS_STEP_S or 0.0)


@dataclass(frozen=True)
class Evidence:
    """What is actually known about ONE corner: how repeatable its target is, how wide its own
    spread is, and whether that is enough to make a claim."""

    n_laps: int          # clean laps whose time through this corner COUNTS — since C5 (#339), the
    #                      ones matched on track at its entry and exit, on the lap and the best lap
    reach_laps: int     # how many of them matched or beat the target (the best lap's own time)
    reach: str           # REACH_* — the can't/didn't axis
    iqr: float           # interquartile range of time-in-corner (s); robust where sigma is not
    abstain: str         # ABSTAIN_* — "" when the row carries a ranked claim
    # On a row ranked ONLY through the next-pass step (reach 1, `loss_to_next_is_level`): how much
    # quicker the best lap's lone pass was than the next-quickest. The row's time lost is then
    # measured from that next-quickest pass, not the one-off (`summarize`), and its sentence says so
    # (`one_off_clause`). 0.0 on every other row.
    one_off_s: float = 0.0

    @property
    def ranked(self) -> bool:
        """True when this corner's row is a real opportunity (nothing gated it out)."""
        return not self.abstain


# The "not measured" evidence: a row built without per-lap times (a synthetic/legacy construction).
# It deliberately does NOT abstain and carries no reach claim — an unmeasured row must behave
# exactly as rows did before the gate existed, rather than being silently gated out.
_NO_EVIDENCE = Evidence(n_laps=0, reach_laps=0, reach=REACH_UNKNOWN, iqr=0.0,
                        abstain=ABSTAIN_NONE)


def _finite_median(values) -> float:
    """The median of the finite entries, NaN when there are none. `np.nanmedian` would do it but
    warns on an all-NaN column, and a corner nobody matched is a normal outcome here, not an
    anomaly to print at the user's terminal."""
    v = np.asarray(values, float)
    v = v[np.isfinite(v)]
    return float(np.median(v)) if v.size else float("nan")


def corner_evidence(times, target: float, time_lost: float) -> Evidence:
    """One corner's Evidence from its per-lap times and the target the loss is measured against.

    `times` are that corner's time-in-corner over the candidate laps (non-finite entries dropped);
    `target` is the BEST LAP's time through the same corner — the baseline `time_lost` is measured
    from, so "reached" means literally "drove this corner at least as fast as your best lap did".
    The second-witness test is not that count alone: a corner only the best lap has reached is
    still ranked when its typical pass loses the step against the next-quickest pass too
    (`loss_to_next_is_level`, `SECOND_PASS_STEP_S`).

    The abstain tests are applied in a FIXED priority so the reported reason is deterministic and
    the most fundamental objection wins: not enough instances beats inside-the-timing-step
    (`ABSTAIN_LEVEL`, cool/level-is-level) beats no-second-witness beats inside-the-scatter."""
    t = np.asarray(list(times), float)
    t = t[np.isfinite(t)]
    n = int(len(t))
    if n == 0:
        return Evidence(n_laps=0, reach_laps=0, reach=REACH_NEVER, iqr=0.0,
                        abstain=ABSTAIN_FEW_LAPS)
    # "Matched or beat" — the best lap's own instance sits exactly on the target, so the epsilon is
    # float slack on an identical computation, not a tolerance band. This COUNT stays exact (it is
    # the "Done it?" cell and the reach axis); only the second-witness test below has a margin.
    reach_laps = int(np.count_nonzero(t <= float(target) + 1e-9))
    q25, q75 = (np.percentile(t, [25, 75]) if n >= 2 else (t[0], t[0]))
    iqr = float(q75 - q25)
    if reach_laps == 0:
        reach = REACH_NEVER
    elif reach_laps >= reach_line(n):
        reach = REACH_REPEAT
    else:
        reach = REACH_RARE
    if n < MIN_CORNER_LAPS:
        abstain = ABSTAIN_FEW_LAPS
    elif loss_is_level(time_lost):
        # A gap inside the timing step is not a gap (the block above `loss_is_level`): before the
        # reach and spread tests, so such a row never says "only your best lap has been this quick".
        abstain = ABSTAIN_LEVEL
    elif reach_laps < MIN_REACH_LAPS and (
            reach_laps == 0 or SECOND_PASS_STEP_S is None or not math.isfinite(float(time_lost))
            or loss_to_next_is_level(t, float(target), float(time_lost))):
        # (A NaN loss would clear every later test, so a one-lap target never ranks on one.)
        abstain = ABSTAIN_ONE_OFF
    elif float(time_lost) < SPREAD_MARGIN * iqr:
        abstain = ABSTAIN_SPREAD
    else:
        abstain = ABSTAIN_NONE
    # A row ranked only through the next-pass step is sized from the next-quickest pass: the gain
    # the evidence supports is what two laps reached, not the lone best pass (#750 review, M2).
    one_off = (float(max(0.0, np.sort(t)[1] - float(target)))
               if abstain == ABSTAIN_NONE and reach_laps == 1 else 0.0)
    return Evidence(n_laps=n, reach_laps=reach_laps, reach=reach, iqr=iqr, abstain=abstain,
                    one_off_s=one_off)


# ------------------------------------------- the braking habit: ONE answer to "how much later?"
#
# A RECORD NOW, NOT A LIVE PATH. L7 took the hint below off the Coaching rows, and L8 retired
# the `BrakeHabit` that carried the cross-lap median to them (no app surface read it any more).
# What is left of the answer is Stats ▸ BRAKING's column — the same median, through
# `Session.brake_report` — headed `Bound m (est)` since L8, because it is a model's bound and not
# room to gain (studio/docs/refused-2026-09.md §16). The table below stays: it is what the
# retired hint printed, and tests/test_measured_figures.py still re-measures it off the footage.
#
# WHY IT EXISTED. The app answered the driver's plainest question — "how much later can I brake
# into this corner?" — with TWO different numbers on two surfaces, and named neither. The coaching
# row's hint read the BEST lap's single brake application (`driving.BrakePoint.metres_later` on
# `best_lap_id()`); Stats ▸ BRAKING's "m later" column read the MEDIAN of that same quantity over
# the clean laps. Nothing cross-referenced them, so the disagreement was invisible and unresolvable.
#
# MEASURED (T16b, 2026-09-23) on the evidence table's two working-set recordings, with D2 in (a
# string of brake blips with no sustained brake is not a brake event), over the rows whose hint the
# coaching panel would have shown had it still read the best lap (L7 has since taken the hint off
# every row): a row that RANKED while the hint lived (ranked, or since #740's timing step held back
# as level: 0068's C3, 0.060 s, kept as what the hint printed) whose best lap has a matched brake
# application, at least
# BRAKE_HINT_MIN_M of metres, and an optimum no more than one brake zone (BRAKE_APPROACH_M) past
# the turn-in, the gate that hint applied. "best lap" is that lap's single `metres_later`,
# "habit" is the median the BRAKING table prints (its `Bound m (est)` column since L8; + = the
# model's point lies past the onset), "laps" is how many clean laps matched an application, and
# "rank" is the row's place in the evidence table above. The D24 edition, which #344 marked stale after #335 changed corner matching (and D2
# moved again), is kept in studio/docs/coaching-tables-on-d24.md. Both are timed on the built-in
# Sandown Park line, the owner's own (Q2). tests/test_measured_figures.py derives the prose below
# from these cells and, given the footage, re-measures every one:
#
# ⚠ PRE-SPLIT — measured before the C1 split of v0.52.0 (7-corner numbering); not re-measured: the
# two 0064 rows (their C4 and C7 are today's C5 and C8). 0068's rows are on the 8-corner partition.
#
#   rec   corner  rank  best lap m  habit m   laps
#   0068  C6         1        20.2     17.1  35/36
#   0068  C8         2        19.0     15.0  36/36
#   0068  C2         5        14.3     13.5  35/36
#   0068  C3         6        12.6     16.5  34/36
#   0064  C4         2       -14.2      6.3  53/62
#   0064  C7         3         6.8     12.4  58/62
#
# The two answers sit 3.4 m apart at the median on 0068 (worst 4.0 m, C8) and 13.0 m apart on 0064
# (worst 20.4 m, C4).
#
# cool/footage-checks-per-set (2026-11-29) re-measured 0068's rows off the footage, cell for
# cell, counting the rows the hint read: a ranked row, or one #740's timing step now holds back as
# level (0068's C3, 0.060 s), which ranked while the hint lived. 0064's rows (0.193 s and 0.178 s
# in the evidence table, above the step, so #740 cannot move them) were last re-measured at T16b.
# The C1 split (2026-12-12) re-measured 0068's again on 8 corners: the hairpin, its own corner now,
# ranks fifth and joins the table (C2); the rest moved one number up and by at most 0.4 m (old C5
# 20.5 / 17.5 m, C7 19.1 / 15.2 m, C2 12.8 / 16.6 m).
#
# 0064's C4 is the one that shows what the split cost: the best lap braked 14.2 m past its own
# optimum, so coaching printed "~14 m earlier", while the driver's HABIT over 53 laps was 6.3 m
# early. The two point opposite ways: one lap of sampling noise turned "brake later" into "brake
# earlier". (On the loader's line, before Q2, the widest split was a single lap giving about half
# the habit's metres the same way; the start line moved which lap is best, and with it the lap the
# old hint read.) On D24 the same split turned an instruction into a shrug, a best lap barely over
# the BRAKE_HINT_MIN_M noise floor; on the working set no best lap in the table sits that close to
# it — the nearest is 6.8 m. The reverse case, a best lap with no matched brake event at all into a ranked
# or level corner the other laps DID brake into (D24's top-ranked row said nothing that way), does
# not occur on the working set. (Measured when that population was the ranked corners alone; since
# level ones joined it, cool/footage-checks-per-set, this sentence has not been re-measured.)
#
# THE RULE, therefore: a coaching instruction is about the driver's HABIT, so it is a cross-lap
# statistic over the same clean laps every other number on the row already uses (`time_lost` is a
# cross-lap median; "Done it?" is a count over those laps). The best lap's own application is one
# sample of a scattered distribution — the BRAKING table's σ and span columns exist precisely
# because that scatter is large — and it was the only number on the row that was not.

# A corner's braking is a habit — and its DIRECTION is tested (`brake_directions`, below) — only on
# at least this many matched applications. (Measured on the table above, a real recording is well
# clear of it: every corner on the two working-set recordings matched on at least 9 of its clean
# laps. This guards a 3-lap session, not a normal one.)
MIN_BRAKE_LAPS = 3


# ------------------------------------------- the braking DIRECTION: which way, never how far (L7)
#
# WHY THIS EXISTS. The Coaching rows used to end in an ESTIMATED "Brake ~N m later into Cx" line:
# the median `driving.BrakePoint.metres_later` (the retired `BrakeHabit`), the distance from the
# driver's median brake onset to the latest point at which the session's PEAK deceleration, held
# constant from the onset, still stops at the apex speed. A kart ramps into and trails off the brake and never holds its peak, so that point lies
# past the driver's braking by construction: the line said "later" at 33 of 33 corners on the four
# working-set recordings, and at 15 of them no clean lap ever braked as late as it asked. It was a
# bound of the model, not advice, and every relative restatement of it failed its own test
# (studio/docs/refused-2026-09.md §16). No Coaching row prints braking metres any more.
#
# What the laps DO say, at some corners, is a DIRECTION: rank each clean lap's brake onset against
# its own time through the corner, and where the two move together beyond chance the row says so, in
# words and with its lap count. Never with metres — at those same corners the fastest quarter of the
# passes brakes where a random quarter does (§16), so no distance is measured to print.
#
# THE TEST. Spearman ρ between the onset on the reference odometer (`Session._brake_rows`, the list
# Stats ▸ BRAKING medianizes) and the time through [enter, exit] (`lap_corner_stats`, the time every
# "Time lost" is a median of), over the clean laps that have both; a two-sided permutation p over
# BRAKE_DIRECTION_DRAWS shuffles, seeded per corner so a session renders the same verdict every time
# it opens. Its SIGN picks the word, so the line can say "earlier" as readily as "later": the
# defect it replaces was a line that could only ever say one of them.
#
# CORRECTED FOR THE FAMILY, because choosing WHERE to speak is itself a search. Every corner of the
# recording with a braking habit is tested, and a line is printed only where Holm's step-down
# (`holm_adjust`) over that recording's tested corners keeps it at BRAKE_DIRECTION_ALPHA, the house
# α (`stats.COAST_LEAD_ALPHA`): the chance that ANY line on a recording is noise stays under α. This
# repo holds coaching claims to that standard (#311 refused an interval that did not correct for its
# own search). Uncorrected, the same test fires at the six corners refused-2026-09.md §16 lists; at
# four of them the association could be chance, and a line a driver reads as "brake later here" at a
# chance corner is §16's problem again, in miniature.
#
# MEASURED (L7, 2026-09-24) on the four working-set recordings — 0068 (SD_19_09_26), 0064 (Sandown
# 3h 2026) and 0065 (SD_30_08_26), clockwise at Sandown Park, and 0067 (MK_18_09_26), the
# anticlockwise control on another track — over every corner with a braking habit. One row per
# corner whose line fires; "p Holm" is its adjusted p, "row" whether its Coaching row is ranked,
# the only rows that print it. tests/test_measured_figures.py derives the prose below from these
# cells and, given the footage, re-measures every one and that no other corner fires:
#
# ⚠ PRE-SPLIT — measured before the C1 split of v0.52.0 (7-corner numbering); not re-measured: the
# 0064 row (its C6 is today's C7) and the 0064 and 0065 counts. 0068 was re-measured on 8 corners
# in that PR (cool/a-sweeper-and-a-hairpin-are-two-corners) and still fires on none; 0067 is the
# 12-corner MK track, which the split does not touch.
#
#   rec   corner  laps       ρ        p   p Holm   line    row
#   0064  C6        57  -0.419   0.0019   0.0133   later   ranked
#   0067  C8        17  -0.740   0.0011   0.0132   later   ranked
#
# The line fires at 2 of the 34 corners — 0 of 8 on 0068, 1 of 7 on 0064 and 0 of 7 on 0065 (both
# pre-split, in the 7-corner numbering) and 1 of 12 on 0067 — every one "later"; no corner
# separates "earlier". Every one sits on a ranked row, so every one is printed.
BRAKE_DIRECTION_ALPHA = 0.05
# Shuffles per corner; the house figure (`stats.COAST_SIGNFLIP_DRAWS`). 10,000 resolve a p down to
# 1/10,001, well under α/12, the first threshold Holm sets on the 12-corner track.
BRAKE_DIRECTION_DRAWS = 10_000

BRAKE_LATER = "later"      # later onsets went with quicker passes
BRAKE_EARLIER = "earlier"  # earlier onsets went with quicker passes


@dataclass(frozen=True)
class BrakeDirection:
    """One corner's brake onset against its time through the corner, over the clean laps that have
    both. MEASURED: nothing here is modelled, so nothing here is labelled (est)."""

    cid: int
    n_laps: int   # clean laps with a matched brake onset AND a matched time through this corner
    rho: float    # Spearman ρ(onset on the reference odometer, time through the corner)
    p: float      # two-sided permutation p for rho (BRAKE_DIRECTION_DRAWS seeded shuffles)
    family: int   # corners tested on this recording — the family `p_holm` is corrected over
    p_holm: float  # Holm-adjusted p over that family (`holm_adjust`): what the verdict reads

    @property
    def verdict(self) -> str | None:
        """BRAKE_LATER / BRAKE_EARLIER where the laps separate the two at BRAKE_DIRECTION_ALPHA
        once corrected for every corner the recording tested, else None. A NEGATIVE ρ is "later":
        a later onset (further along the lap) with less time."""
        if self.p_holm >= BRAKE_DIRECTION_ALPHA or self.rho == 0.0:
            return None
        return BRAKE_LATER if self.rho < 0.0 else BRAKE_EARLIER


def holm_adjust(ps) -> list[float]:
    """Holm's step-down adjusted p-values, in the order given: the k-th smallest of m p-values is
    scaled by (m − k + 1), then held to the running maximum and capped at 1. An adjusted p under α
    is exactly Holm's rejection at α, which keeps the chance of ANY false rejection among the m
    under α whatever the tests' dependence."""
    m = len(ps)
    out = [1.0] * m
    running = 0.0
    for k, i in enumerate(sorted(range(m), key=lambda j: ps[j])):
        running = max(running, min(1.0, (m - k) * float(ps[i])))
        out[i] = running
    return out


def _avg_ranks(x: np.ndarray) -> np.ndarray:
    """0-based ranks, a tie given the mean of the ranks it spans (Spearman's convention)."""
    order = np.argsort(x, kind="mergesort")
    xs = x[order]
    starts = np.r_[0, np.flatnonzero(xs[1:] != xs[:-1]) + 1]
    ends = np.r_[starts[1:], len(xs)]
    ranks = np.empty(len(x))
    ranks[order] = np.repeat((starts + ends - 1) / 2.0, ends - starts)
    return ranks


def brake_direction(cid: int, onsets, times, *, draws: int = BRAKE_DIRECTION_DRAWS) -> BrakeDirection:
    """Spearman ρ of `onsets` against `times` (paired per lap) and its two-sided permutation p:
    the observed |ρ| ranked against `draws` shuffles of the time ranks, seeded by `cid`. A constant
    side reads ρ 0, p 1. Tested ALONE, a family of one: `brake_directions` corrects a recording's."""
    a = _avg_ranks(np.asarray(onsets, float))
    b = _avg_ranks(np.asarray(times, float))
    a -= a.mean()
    b -= b.mean()
    den = float(np.sqrt((a @ a) * (b @ b)))
    if den == 0.0:
        return BrakeDirection(cid=int(cid), n_laps=len(a), rho=0.0, p=1.0, family=1, p_holm=1.0)
    rho = float(a @ b) / den
    shuffled = np.random.default_rng(int(cid)).permuted(np.tile(b, (draws, 1)), axis=1)
    null = np.abs(shuffled @ a) / den
    # A hair of tolerance so a shuffle reproducing the observed ρ counts as reaching it (the
    # `stats.paired_signflip_p` idiom), and the +1s so no finite test reads p = 0.
    hits = int(np.count_nonzero(null >= abs(rho) - 1e-12))
    p = (1.0 + hits) / (draws + 1.0)
    return BrakeDirection(cid=int(cid), n_laps=len(a), rho=rho, p=p, family=1, p_holm=p)


def brake_directions(pairs_by_cid: dict) -> dict[int, BrakeDirection]:
    """Per corner, `brake_direction` over its (onset, time) pairs, Holm-corrected over the corners
    tested here — the family is the recording's own. A corner with fewer than MIN_BRAKE_LAPS pairs
    is absent — the braking habit's own floor — rather than tested on a sample too small to rank,
    and so is not counted in the family either."""
    tested: dict[int, BrakeDirection] = {}
    for cid, pairs in pairs_by_cid.items():
        if len(pairs) < MIN_BRAKE_LAPS:
            continue
        onsets, times = zip(*pairs, strict=True)
        tested[int(cid)] = brake_direction(int(cid), onsets, times)
    adjusted = holm_adjust([d.p for d in tested.values()])
    return {cid: replace(d, family=len(tested), p_holm=a)
            for (cid, d), a in zip(tested.items(), adjusted, strict=True)}


def brake_direction_line(d: BrakeDirection | None) -> str | None:
    """The row's braking line, or None where the laps do not separate a direction: "Braking later
    went with quicker passes here (36 laps)". Words and a count — never metres (see above)."""
    if d is None or d.verdict is None:
        return None
    return f"Braking {d.verdict} went with quicker passes here ({d.n_laps} laps)"


# What every `Opportunity.time_lost` is measured against, in the words the Coaching headline prints
# it with ("0.36 s in your worst corner vs your best lap"). ONE definition because the share card
# prints the same loss next to its "+0.32 s vs your ideal lap": two gaps with two baselines, and a
# loss with no baseline beside one with a baseline read as a part bigger than its whole.
LOSS_BASELINE = "vs your best lap"
# The headline's baseline when a ranked row in its sum is measured to the second-quickest pass
# (`Evidence.one_off_s`, #750 re-review B; coordinator's wording). Sized to the strip: at the worst
# case (widest digits in the total and a three-digit count, top-3 form) it is 486.6 px against
# `widest_headline`'s reserved 491.6 px, so no other page moves ("vs your best passes", 510.5 px,
# moved the docked lap column from 498 to 520 px at 1280x800). tests/test_coaching.py measures it.
SIZED_LOSS_BASELINE = "vs best passes"


@dataclass(frozen=True)
class Opportunity:
    """One corner's coaching row: how much time is realistically available and why."""

    cid: int                 # 1-based corner id (track order)
    direction: int           # +1 left / -1 right (for the UI glyph)
    time_lost: float         # median time lost vs the best lap's same corner (s, > 0)
    entry_dist: float        # the corner's enter odometer on the BEST lap (m) — the jump-to seek
    reason: Reason           # the dominant measured reason + numbers (REASON_NONE = none fired)
    # D2: the median entry/apex/exit Δt-vs-best thirds over the laps (s) — a WHERE-in-the-corner
    # profile, a DIFFERENT statistic from time_lost (three medians need not sum to it).
    phases: PhaseLoss = _NO_PHASES
    # Whether this corner is execution work or pace work, and whether it carries a claim at all.
    evidence: Evidence = _NO_EVIDENCE


# ------------------------------------------------------------------------- the session theme
#
# Twelve findings is not coaching; one theme plus at most two actions is. The clustering runs over
# what this app can MEASURE — the reach axis above and the five reason signals — and over SHARE OF
# RANKED TIME rather than a row count, because the ranking's own unit is seconds and a count lets
# six trivial corners outvote the one that matters.
#
# MEASURED (T16b, 2026-09-23), on the evidence table's two working-set recordings and on each of
# their chapters loaded alone, over the ranked (non-abstained) rows. "top cause" is the reason
# holding the most ranked time, whether or not it clears THEME_SHARE; a lap set that ranks nothing
# has no share and no cause ("none"). The D24 edition, which #344 marked stale after #335 changed
# corner matching, is kept in studio/docs/coaching-tables-on-d24.md. Every Sandown lap set is timed on
# the built-in Sandown Park line, the owner's own (Q2). K (2026-09-26) re-measured the cause column
# when the braking reason began counting time on the brakes instead of the brake events' spans
# (`_window_brake_time`): two chapters' top cause moved, 0068 chapter 2 from line 74 % to braking
# 53 % and 0064 chapter 2 from braking 51 % to line 100 %; no other cell did. COACHING-1
# (2026-09-29) re-measured it when the levers became the laps' habit instead of the median-time
# lap's (ADV-1): 0068 from line 53 % to line 78 % (its C2 and C3 read coasting off one lap) and
# 0068 chapter 2 from braking 53 % back to line 74 %; no other cell moved. COACHING-5 (2026-09-29)
# re-measured it when the spread fallback was renamed for its trigger ("line" in the history above
# is that fallback's old name): every line cell became consistency at the same share — no ranked
# row of these lap sets carries the measured line signature (LINE_APEX_DELTA_KMH) — and nothing
# else moved:
#
# AS THE ROWS STAND (2026-12-12): 0068's three were re-measured on the 8-corner partition after the
# C1 split (cool/a-sweeper-and-a-hairpin-are-two-corners); 0064's four are as measured before the
# next-pass step (`SECOND_PASS_STEP_S`, #750) and before the split, as are the figures quoted below
# for 0065 and 0067. The history under the table says which rule each row last saw, in the corner
# numbering of its time.
#
# ⚠ PRE-SPLIT — measured before the C1 split of v0.52.0 (7-corner numbering); not re-measured: the
# four 0064 rows. Their footage checks refuse to compare them (tests/_stale.PRE_SPLIT). The split
# moved 0068's whole recording from 0.318 s ranked / 0.180 s abstained (71 % execution) to 0.237 /
# 0.253 s (61 %): the old C1 (0.147 s, ranked) became a spread sweeper (0.072 s) and a ranked
# hairpin (0.066 s). Chapter 1 moved only its abstained seconds (0.122 to 0.125 s); chapter 2 went
# from 0.206 s ranked, 57 % execution and braking 43 % to 0.159 s, 44 % and braking 100 %.
# cool/each-brake-has-one-corner (2026-12-12) re-measured the three 0068 rows when a brake in the
# stretch two corners' windows share stopped counting for both (`_brakes_owned_next_door`): no cell
# moved. Underneath, C5's and C7's per-lap braking cells fell on 35 and 36 laps (medians 0.761 →
# 0.425 s and 0.591 → 0.000 s: C4's and C6's own brakes), and the full recording's C5 row, a
# consistency row, reads 0.10 s more braking than its best lap instead of 0.00.
#
#   lap set           laps  ranked  ranked s  abstained s  execution   pace  top cause
#   0068                36       3     0.237        0.253       61 %   39 %  consistency 61 %
#   0064                62       4     0.768        0.106        0 %  100 %  consistency 100 %
#   0068 chapter 1      26       3     0.304        0.125     59.9 % 40.1 %  consistency 71 %
#   0068 chapter 2       9       2     0.159        0.257       44 %   56 %  braking 100 %
#   0064 chapter 1      17       0     0.000        3.738        0 %    0 %  none 0 %
#   0064 chapter 2      31       2     0.345        0.518        0 %  100 %  consistency 100 %
#   0064 chapter 3      16       1     0.121        0.444      100 %    0 %  braking 100 %
#
# cool/coaching-level-step (2026-11-16) re-measured the three 0068 rows, when a row whose spread
# is level stopped naming consistency ("the level step" below, REASON_LEVEL, which names no cause
# and counts towards none): 0068 chapter 2 moved from consistency 74 % to coasting 26 %, and no
# other 0068 cell moved.
# The four 0064 rows were not re-measured, the recording not being on that machine. The full
# recording's should not move: its ranked rows' middle halves, in the evidence table above, are
# 0.187-0.309 s, far over the 0.07 s step. Its chapters' rows are not re-verified, nor is the
# "14 of the 15 ranked rows" below for 0065 and 0067 (0068's four consistency rows did not move).
# cool/coaching-ranks-past-the-step (2026-11-27) re-measured the 0068 rows again, when a row
# whose loss is inside the timing step stopped ranking (ABSTAIN_LEVEL): in the evidence table
# 0068's C2 (0.060 s) and C3 (0.049 s) read level, and in this one 0068 went from 5 ranked rows and 0.426 s (execution and consistency each 78 %) to 3 and 0.318 s (71 %),
# chapter 1 from 3 to 2 (consistency 61 % to 51 %), and chapter 2 from 3 to 1, its one ranked row a
# level-reason C1 that names no cause (coasting 26 % to none). THE 0064 ROWS WERE MEASURED BEFORE
# THAT RULE: they were not re-measured. The rule only holds back a RANKED row whose printed loss
# is under 0.07 s, so three of them cannot move: the full recording's ranked losses
# are 0.167 s and more (the evidence table), its chapter 1 ranks nothing, and its chapter 3's one
# ranked row is the whole 0.121 s. Its chapter 2 ranks two rows totalling 0.345 s, and whether one
# of them is under the step cannot be known without the recording; its footage check will say.
# THE FIVE CHAPTER ROWS WERE MEASURED BEFORE cool/coaching-reach-within-the-step (2026-11-28), when
# a corner only the best lap had reached began to rank if its typical pass loses the step against
# the next-quickest pass too (`loss_to_next_is_level`). The two full recordings cannot move: no row
# of the evidence table above is a one-off (3 laps or more at every target). Every chapter row held
# a one-off when measured (the sentence above the evidence gate), so each may now rank one more
# corner and move its ranked, abstained and theme cells, and the chapter verdicts in the caveat
# below with them.
# RE-MEASURED AT 0dc14c48 (2026-11-29) on the three 0068 lap sets, under that rule and with it
# switched off (`SECOND_PASS_STEP_S = None`, in-process): switched off, all three reproduce the rows
# as they stood cell for cell, so the rule is the only thing that moved them. The full recording
# does not move. Chapter 1 now ranks its C4 (reached on 1 of 26 laps), sized to the next-quickest
# pass (0.150 s to the best lap, 0.122 s to the next pass): 2 ranked rows to 3, 0.182 s to 0.304 s,
# execution 100 % to 59.9 % (a SPLIT; whole percents would print 60 % and read a theme), and
# consistency 51 % to 71 %, now a cause. Chapter 2 now ranks its C5 (1 of 9 laps; 0.089 s to the
# best lap, 0.088 s to the next pass): 1 to 2, 0.118 s to 0.206 s, execution 100 % to 57 % (a
# SPLIT), top cause none to braking 43 %. The three 0064 chapter rows were not re-measured and
# stand as measured before the rule; their footage check will say.
#
# 0068 splits 61 % execution / 39 % pace and 0064 splits 0 % / 100 % — the same track two months
# apart, and the theme comes out opposite, as it did on D24. That is the finding that justifies the
# feature. The cause axis names the same top cause on the two full recordings — consistency holds
# 61 % of 0068's ranked time and 100 % of 0064's, a theme on each — and that is the absence of a
# lever: since the levers are the laps' habit (ADV-1), consistency is the reason on 12 of the 13
# ranked rows of the four working-set recordings (14 of 15 before the timing step held back two of
# 0068's; 0065's and 0067's not re-verified, and 0064's and 0065's pre-split; 0068's re-measured
# after the C1 split still has consistency on 2 of its 3), none of them carries a measured line difference,
# and the row says so with the spread it reads. The axis
# still does not survive every smaller lap set: of the five single chapters, one names no single
# cause on the rows above: 0064's chapter 1, which ranks nothing, as measured before the next-pass
# step and the C1 split. (Three until 0068's chapter 1 ranked its one-off; two until the C1 split,
# after which 0068's chapter 2 ranks a braking hairpin and braking holds 100 % of it, not 43 %.)
# 0064's three chapter rows are not re-measured, so the count holds
# only if they still stand. Either way the cause line is conditional and can read "no single cause
# dominates".
#
# AND THE HONEST CAVEAT, also measured: the theme is a property of the LAP SET, and it moves with
# it. Loading only chapter 2 of each recording (9 and 31 laps instead of 36 and 62) moves 0068's
# verdict from execution to split and leaves 0064's at pace — and across the five single chapters
# the verdict is a split on two, execution on one, pace on one and none on one on the rows above
# (0064's chapter 1 ranks nothing; 0064's three as measured before the next-pass step), where the
# two full recordings disagree. (Execution on three until 0068's two chapters ranked their
# one-offs, re-measured 2026-11-29.)
# Chapter 3 is where it moves: 0064's last 16 laps alone read execution, 100 %, where the whole
# recording reads pace. (On the loader's line, before Q2, it was chapter 2 that
# moved 0064 to execution.) Corners cluster near the 1-in-10 reach line, so a different lap set
# moves several of them across it at once. The sentence therefore always states its own share, and
# THEME_SPLIT exists so a balanced session is not forced to pick a side. At least two of the THEME
# table's seven lap sets land on a SPLIT, 0068's chapter 1 (59.9 % execution) and chapter 2 (44 %),
# since their one-offs ranked (re-measured 2026-11-29; before, none did; 0064's chapter rows not
# re-measured since the next-pass step). Of the full recordings 0068 comes closest, at 61 %
# execution. Its Theme.kind stays execution, but
# since COACHING-4 the page PRINTS the split form for it and names the corner: its C8 sits on the
# reach line, and one lap the other way through it would make it pace (`theme_tipping_row`; the note
# above THEME_SHARE has the numbers).
THEME_EXECUTION = "execution"  # most of the ranked time is in corners already driven at this pace
THEME_PACE = "pace"            # most of it is in corners the driver has rarely reached
THEME_SPLIT = "split"          # neither side holds a clear majority — say so, don't invent one
THEME_NONE = "none"            # nothing ranked (every row abstained, or there are no rows)

# The share one side must hold before it is called the session's theme. 0.60 is a clear majority
# with room to spare; measured on the THEME table above, 0068 lands at 0.61 and 0064 at 1.00. One
# corner tips 0068, and straight past a SPLIT:
# 0068 would turn to pace if its C8 (reached on 4 of 36 laps; the line is 4) tipped the other way,
# and so would it if its C2 (reached on 4 of 36 laps; the line is 4) did. (Before the C1 split its
# C7, now C8, made a SPLIT and the old C1 pace.) No single corner tips 0064, whose every ranked
# corner is pace work; it would take two (0064 pre-split, in its 7-corner numbering). Since
# COACHING-4 the sentence says so when one corner tips it (`theme_tipping_row`).
THEME_SHARE = 0.60


@dataclass(frozen=True)
class Theme:
    """The one-line story the session's ranked rows add up to, plus the numbers behind it."""

    kind: str                        # THEME_*
    share: float                     # the winning side's share of ranked time (0..1)
    execution_s: float               # ranked seconds in REACH_REPEAT corners
    pace_s: float                    # ranked seconds in REACH_RARE / REACH_NEVER corners
    n_ranked: int                    # ranked rows counted (`headline_theme`: the shortlist's)
    n_abstained: int                 # rows shown but not ranked (the evidence gate)
    cause: str                       # the REASON_* holding the most ranked time (REASON_NONE if none)
    cause_share: float               # its share of ranked time (0..1)
    cause_cids: tuple[int, ...] = ()  # the corners that cause covers, in ranked order
    lead_cid: int | None = None      # the biggest single ranked corner — the "start here"


_NO_THEME = Theme(kind=THEME_NONE, share=0.0, execution_s=0.0, pace_s=0.0, n_ranked=0,
                  n_abstained=0, cause=REASON_NONE, cause_share=0.0)


def session_theme(rows: list[Opportunity]) -> Theme:
    """Cluster the rows into ONE theme. Pure, deterministic, and it only ever reads the reach axis
    and the five measured reasons — this app cannot see vision or reference points and must not
    name a cause it cannot measure.

    Only RANKED rows vote: an abstained row has no claim, so letting it weigh on the theme would
    reintroduce through the back door exactly the noise the gate removed."""
    ranked = [r for r in rows if r.evidence.ranked]
    abstained = len(rows) - len(ranked)
    total = sum(r.time_lost for r in ranked)
    if not ranked or total <= 0:
        return Theme(kind=THEME_NONE, share=0.0, execution_s=0.0, pace_s=0.0, n_ranked=0,
                     n_abstained=abstained, cause=REASON_NONE, cause_share=0.0)
    execution_s = sum(r.time_lost for r in ranked if r.evidence.reach == REACH_REPEAT)
    pace_s = sum(r.time_lost for r in ranked
                 if r.evidence.reach in (REACH_RARE, REACH_NEVER))
    # REACH_UNKNOWN rows (built without per-lap times) count towards neither side, so an unmeasured
    # session reports a SPLIT rather than a theme it has no evidence for.
    if execution_s >= THEME_SHARE * total:
        kind, share = THEME_EXECUTION, execution_s / total
    elif pace_s >= THEME_SHARE * total:
        kind, share = THEME_PACE, pace_s / total
    else:
        kind, share = THEME_SPLIT, max(execution_s, pace_s) / total
    # The cause axis, on the same share-of-time basis and the same threshold. Ties resolve by
    # _REASON_PRIORITY so the winner is deterministic.
    by_cause = {k: sum(r.time_lost for r in ranked if r.reason.kind == k)
                for k in _REASON_PRIORITY}
    cause = max(_REASON_PRIORITY, key=lambda k: (by_cause[k], -_REASON_PRIORITY.index(k)))
    cause_share = by_cause[cause] / total
    if cause == REASON_NONE or cause_share < THEME_SHARE:
        cause, cause_share, cids = REASON_NONE, 0.0, ()
    else:
        cids = tuple(r.cid for r in ranked if r.reason.kind == cause)
    return Theme(kind=kind, share=share, execution_s=execution_s, pace_s=pace_s,
                 n_ranked=len(ranked), n_abstained=abstained, cause=cause,
                 cause_share=cause_share, cause_cids=cids, lead_cid=ranked[0].cid)


# THE THEME COUNTS THE HEADLINE'S CORNERS (owner ruling 2026-11-18, the DECISIONS §16 open item).
# The page's headline sums the shortlist ("0.43 s across your top 3 corners"), and the theme right
# under it was clustered over EVERY ranked row: on the demo its cause line said 78 % of the 0.46 s
# its 4 ranked corners lose, and on a longer session it could name a corner the headline does not
# count (synthetic seed 9 at 20 laps: "Apex speed … in C1, C7, C3", C3 fourth). One screen, one
# base: the theme a page prints is `session_theme` over `shortlist_of(rows)`.
#
# THE CLASSIFICATION MOVES WITH IT, not only the numbers. A side or a cause chosen over every ranked
# row and printed as a share of the shortlist is two bases in one sentence, and the share can then
# fall under the THEME_SHARE that chose it: seed 9 at 20 laps holds apex at 61 % of its 4 ranked
# corners and under 60 % of its top 3, so it now says "No single cause dominates". Measured on the
# demo and synthetic seeds 1-14 × 6/10/14/20 laps (57 sessions with coaching, 10 ranking more
# corners than the shortlist): the kind never differs (every synthetic corner is execution work),
# the cause differs on that one session, the cause's corners on two, and the printed form on one
# (seed 5 at 6 laps, whose second ranked corner is under the display floor: its one shown corner
# now decides the side alone, so the sentence names it as the corner on the line, the form every
# one-corner shortlist on that line already printed). On 4,000 seeded row sets of 4-8 ranked
# corners, 60/40 execution/pace, the kind differs on 26 % and the cause on 31 %, and a side chosen
# over every row would print under THEME_SHARE as a share of the shortlist on 4 %.
#
# `session_theme` itself still clusters whatever rows it is given: the THEME tables above are its
# verdict over every ranked row of the real lap sets, and were not re-measured for this. Those that
# rank 3 corners or fewer print the same theme by construction; a recording all on one side (0064,
# pace 100 %) keeps its kind on any subset; 0068 (5 ranked) has not been re-measured on its top 3.
def shortlist_of(rows: Iterable[Opportunity]) -> list[Opportunity]:
    """The top `PANEL_TOP_N` rows of `rows` that are ranked and shown, in their order — the rows a
    headline over these rows sums (`shortlist` is this over a summary's rows). A row without
    evidence counts as ranked, as `ranked_shown` reads duck-typed rows."""
    return [r for r in rows if r.time_lost >= DISPLAY_MIN_LOST_S
            and getattr(getattr(r, "evidence", None), "ranked", True)][:PANEL_TOP_N]


def headline_theme(rows: list[Opportunity]) -> Theme:
    """The theme a page states under its headline: `session_theme` over the headline's shortlist
    of `rows` (the block above), with `n_abstained` still every unranked row's count."""
    th = session_theme(shortlist_of(rows))
    return replace(th, n_abstained=sum(1 for r in rows if not r.evidence.ranked))


# ------------------------------------------------- the one corner on the line (COACHING-4)
#
# WHY. The theme's side is decided per corner by the reach line (`reach_line`), and corners cluster
# near it: on 0068 (SD_19_09_26 in the QA lanes) C1 and C7 are each reached on exactly 4 of 36 laps
# with the line at 4, and one lap fewer through EITHER moves 0.15 s or 0.08 s from execution to pace
# and the session to pace or to a SPLIT (a SPLIT either way before the timing step). The QA round-4
# resample (ADV-5) reproduced its "78 % execution" in
# only 56 % of 1,000 resamples. Printing "Most … is execution" there states a side one lap decides;
# the owner's ruling RUL-8 (docs/DECISIONS.md) is that the sentence then names that corner.
#
# MEASURED (the ADVICE lane's saved rows of the four recordings, QA 2026-09-28): the rule fires on
# SD19 only (C1, then C7 also tips; C5 at 3 of 35 is one lap under its line of 4 but gaining it
# leaves the verdict execution). MK (C5 6/19, C2 3/16, C8 4/17 against a line of 2), SD30 (C7 5/37
# against 4) and the Sandown 3 h (rare corners at 3..5 of 61-62 against 7) have no ranked corner on
# the line, so their sentences do not change.


def _one_lap_over(ev: Evidence) -> Evidence | None:
    """`ev` with one lap moved across the reach line, or None when this ranked row is not within
    one lap of it.

    A REPEAT row exactly ON the line loses a lap: it becomes RARE (pace work). A RARE row one lap
    UNDER the line gains one and becomes REPEAT. Its spread gate does not move (neither its loss nor
    its IQR change), so nothing else about the row does.

    At a line of MIN_REACH_LAPS (every corner of a session of 20 laps or fewer) the lap that moves
    leaves the best lap alone at the target, and until cool/coaching-reach-within-the-step that
    took the row off the ranking (ABSTAIN_ONE_OFF). It no longer does: the moved lap lands just
    over the target, so the typical pass loses its whole ranked loss against it too, past the step
    (`loss_to_next_is_level`), and the row stays ranked, as pace work. With the switch off
    (SECOND_PASS_STEP_S None) it abstains as it did."""
    if not ev.ranked:
        return None
    line = reach_line(ev.n_laps)
    if ev.reach == REACH_REPEAT and ev.reach_laps == line:
        k = ev.reach_laps - 1
        if k < MIN_REACH_LAPS and SECOND_PASS_STEP_S is None:
            return replace(ev, reach_laps=k, reach=REACH_RARE, abstain=ABSTAIN_ONE_OFF)
        return replace(ev, reach_laps=k, reach=REACH_RARE)
    if ev.reach == REACH_RARE and ev.reach_laps == line - 1 >= MIN_REACH_LAPS:
        return replace(ev, reach_laps=line, reach=REACH_REPEAT)
    return None


def theme_tipping_row(theme: Theme, rows: list[Opportunity]) -> Opportunity | None:
    """The largest-loss ranked row whose being one lap the other side of the reach line ALONE would
    change the session's verdict, or None.

    Only an EXECUTION or a PACE theme has a side to lose; a SPLIT already states both halves. The
    verdict is re-run through `headline_theme` itself on the rows with that one row's evidence moved
    (`_one_lap_over`), so the moved row's time changes side and the lead follows exactly as it
    would on the page. `theme` is `headline_theme(rows)`; a row off the shortlist can
    never tip it, so the corner named is always one the headline counts.

    None, too, when the halves PRINT 100 % / 0 % (#750 review, M1): the split form would then read
    "No single theme: 100% … 0% …", a contradiction in one sentence. With every counted corner on
    one side the page says the plain theme ("All of the time on offer …"); since a one-lap target
    can rank (`SECOND_PASS_STEP_S`), a corner on the two-lap line moves side instead of dropping
    out, and every all-execution session with one there met this."""
    if theme.kind not in (THEME_EXECUTION, THEME_PACE):
        return None
    if int(f"{_printed_exec_pct(theme, rows):.0%}"[:-1]) in (0, 100):
        return None
    candidates = []
    for i, r in enumerate(rows):
        moved = _one_lap_over(r.evidence)
        if moved is None:
            continue
        flipped = [*rows[:i], replace(r, evidence=moved), *rows[i + 1:]]
        if headline_theme(flipped).kind != theme.kind:
            candidates.append(r)
    return max(candidates, key=lambda r: r.time_lost, default=None)


@dataclass(frozen=True)
class Opportunities:
    """The whole summary the panel renders. `enough` is False (and `rows` empty) when there are
    fewer than MIN_LAPS consistency laps — the friendly "need more laps" state."""

    enough: bool
    n_laps: int                              # consistency laps the summary ran over
    median_lap_id: int | None                # the median-time lap (no row reads it since COACHING-2)
    rows: list[Opportunity] = field(default_factory=list)
    # The clustered one-line story over the headline's shortlist of `rows` (`headline_theme`;
    # THEME_NONE when nothing is ranked). Computed once by summarize() so the panel, the modal and
    # any export state the SAME theme.
    theme: Theme = _NO_THEME

    def ranked_rows(self) -> list[Opportunity]:
        """The rows carrying a claim — `rows` minus everything the evidence gate abstained on.
        `rows` is ordered ranked-first, so this is a prefix."""
        return [r for r in self.rows if r.evidence.ranked]


# ----------------------------------------------------------------- median-lap selection
def median_lap_id(lap_ids: list[int], lap_times: list[float]) -> int | None:
    """The candidate lap whose TIME is the median of the set — the representative lap. Even
    counts take the lower-time of the two central laps (np.argsort is stable, so a tie in time
    then resolves to the lower lap id): fully deterministic, no averaging of two laps. None for
    an empty set."""
    if not lap_ids:
        return None
    order = np.argsort(np.asarray(lap_times, float), kind="stable")
    mid = (len(order) - 1) // 2  # lower-middle index -> the median (lower of two for even n)
    return int(lap_ids[int(order[mid])])


# ---------------------------------------------------------------------- reason signals
# Each reason's raw evidence is on its own scale, so each maps to a unitless strength in [0,1) via
# evidence/(evidence + half). The strengths are comparable; the contribution is time_lost ×
# strength, so no reason overclaims the corner's own loss.

# Evidence level at which each reason hits half strength (_saturate); only sets ties between
# co-present causes — ranking insensitive within a wide band. Tuned on the D24 recordings.
_APEX_HALF_KMH = 3.0   # km/h apex deficit; below ~1 is line/GPS noise
_BRAKE_HALF_S = 0.30   # s longer/earlier than best; sub-0.1 is threshold ripple
_COAST_HALF_S = 0.30   # ~ the shortest coast the channel reports
_SIGMA_HALF_S = 0.15   # s lap-to-lap σ; below ~0.05 the line is repeatable

# ------------------------------------------------------------------- the line signature
#
# WHY THIS EXISTS (COACHING-5, DOMAIN-5). The "line" reason used to fire on the cross-lap σ of the
# corner's time alone — nothing positional entered it — and once the levers became the laps' habit
# (ADV-1) it was the reason on 14 of the 15 ranked rows of the working set, printed as "repeat your
# best line". That fallback now fires, unchanged, as REASON_CONSISTENCY. REASON_LINE is reserved
# for a line-SHAPED difference in the habit: over the counted cells, the best lap is SLOWER at the
# apex than the laps by at least LINE_APEX_DELTA_KMH and FASTER out by at least
# LINE_EXIT_DELTA_KMH — it gives up minimum speed for the exit. A slower apex with no exit gain is
# not a line, and a faster apex is REASON_APEX (the two are exclusive by sign). Its strength is the
# exit gain, saturating at LINE_EXIT_DELTA_KMH, and it competes with the other reasons as they do.
#
# MEASURED (COACHING-5, 2026-09-29) on the four working-set recordings, over the cells a row counts
# (C5: the lap and its baseline both matched at the corner's edges). The NULL is a lap with no line
# difference to find: every counted lap other than the best, taken in turn as a pseudo-best against
# the same laps, its signature's size the SMALLER of its two halves (apex slowdown, exit gain):
#
# ⚠ PRE-SPLIT — measured before the C1 split of v0.52.0 (7-corner numbering); not re-measured: the
# 0064 and 0065 rows and the pooled one, pooled before the C1 split, with 0068's 7 corners and 242
# cells (P95 0.777 km/h then). 0068's row was re-measured on 8 corners; the pool cannot be without
# the other recordings, so its 1117 cells, its P95 and the 37 cells under it are the old pool's.
#
#   recording  corners  null cells  null P95 km/h
#   0068             8         277          0.636
#   0064             7         425          0.998
#   0065             7         250          0.671
#   0067            12         200          0.329
#   all four        33        1117          0.773
#
# δ = 1.0 km/h on both halves: above the pooled P95 and above every recording's own, and at the
# ~1 km/h of GPS apex noise `_APEX_HALF_KMH` names. 37 of the null's 1117 cells (3.3 %) clear it.
# The two halves run AGAINST each other in the null (a lap slow at the apex is slow out, r −0.70),
# so neither half's own P95 is the test (apex slowdown 6.9 km/h, exit gain 2.1 km/h: at those, 0
# null cells). Refused §6's confound — every exit speed is read at a projected boundary, and where
# it lands inside an acceleration zone moves it — is at most 0.58 km/h of implied error on any
# corner of the four (the speed gradient there × the sd of the exit point's placement; 0067 C10).
#
# ON THE BEST LAP the signature clears both halves on 2 of the 31 rows — 0067 C6 (apex −3.5, exit
# +1.7 km/h) and 0065 C4 (apex −1.6, exit +1.2 km/h) — both abstained, and reads line on 1 (0065 C4;
# at 0067 C6 the corner's spread is the stronger reason). Sandown 3h's C4 and C7 (0064), the rows
# the QA r4 advice lane called a line difference, do not: at C4 the best lap's apex gain is +0.0
# km/h — its apex IS the laps' median (the lane's 42.4 against 43.9 km/h was not this habit) — and
# at C7 its exit gain is +0.4 km/h (apex −2.6).
LINE_APEX_DELTA_KMH = 1.0
LINE_EXIT_DELTA_KMH = 1.0


def _saturate(evidence: float, half: float) -> float:
    """A unitless strength in [0, 1): evidence/(evidence + half), 0 for non-positive evidence.
    Half-strength at `evidence == half`, →1 for evidence ≫ half. Makes the five reasons'
    different-unit evidence directly comparable without a magic unit conversion."""
    e = max(float(evidence), 0.0)
    return e / (e + half) if e > 0 else 0.0


def _project_window(c_enter: float, c_exit: float, corner_dist_total: float | None,
                    total: float | None, *, traces: tuple | None = None, frame=None,
                    alignment=corners_mod.DERIVE_ALIGNMENT) -> tuple[float, float]:
    """ONE corner window [c_enter, c_exit] — in the REFERENCE (corner basis) odometer — projected
    onto one lap's own odometer through the shared alignment (`corners.project_boundaries`: ONE
    monotone spatial warp for the whole lap, or the normalized scale where there are no traces to
    match against). Identity when a total is missing or equals the corner basis' total (the best
    lap's own frame).

    THE THREE CALLERS IN THIS MODULE MUST AGREE. A coaching row's phase triple, the best-lap
    subtrahend it is measured against and its brake/coast evidence are three reads of ONE window,
    and they were not: the reason window (then `_win`, now `lap_window_inputs`) scaled by
    `lap_total/corner_dist_total` with no gate and no traces while the phases went through the
    warp, so on a lap past the gate a row could pair a warp-derived phase triple with a
    normalized-frame reason — up to 6.5 m apart on the D24 0060 pair, enough to count a brake
    application that happened past the corner exit. One helper, so a future edit cannot move one
    of the three and leave the others behind.

    `alignment` is that lap's warp ALREADY BUILT (`corners.lap_alignment`) — pass it when
    projecting many windows of the SAME lap so the spatial match runs once per lap, not per corner.
    None is the legal value meaning "this lap keeps the normalized projection"."""
    if corner_dist_total and total and corner_dist_total > 0 and total != corner_dist_total:
        proj = project_boundaries([c_enter, c_exit], corner_dist_total, total,
                                  traces=traces, frame=frame, alignment=alignment)
        return float(proj[0]), float(proj[1])
    return float(c_enter), float(c_exit)


def _window_brake_time(events, d_enter: float, d_exit: float,
                       dist: np.ndarray | None = None,
                       elapsed: np.ndarray | None = None,
                       on: np.ndarray | None = None) -> float:
    """Time on the brakes (s) spent INSIDE a corner's approach+window
    [d_enter − BRAKE_APPROACH_M, d_exit], integrating each brake event's OVERLAP with that window.
    `events` is a list with .onset_dist / .onset_time / .duration (driving.BrakeEvent); `dist` /
    `elapsed` are the SAME lap's odometer + seconds-from-lap-start arrays the events were detected
    on (see lap_window_inputs), and `on` that lap's `driving.brake_on` indicator on the same clock.

    WITH `on` IT IS THE STATS PAGE'S "ON THE BRAKES" (`driving.brake_time_on`, clipped to the
    window): the part of each event where the deceleration, smoothed over the coast band's window,
    is at or past theta_b. The event's span is not that. It runs through the light lead-in and the
    lift-off tail the release hysteresis holds it open through, and across a merged event through
    the power between two applications, so the row said "~1.70 s longer on the brakes" for a
    corner losing 0.121 s (0064 chapter 3's C1), of which 0.60 s was braking. Measured (K,
    2026-09-26) on the THEME table's seven lap sets plus 0065 and 0067, real loader: the figure
    falls on every braking row (0068's C5 1.00 → 0.30 s) and the reason moves on three RANKED rows
    — 0068 chapter 2's C1 line → braking (its best lap's span covered the whole window), 0064
    chapter 2's C7 and 0065's C7 braking → line — which moves two THEME rows' top cause. Without
    `on` (a caller with no g series) it falls back to the span, which is the event's length.

    An event carries no release odometer, so it is recovered by interpolating onset_time + duration
    through the lap's own clock (which lands back on the detector's release sample exactly, since
    duration IS elapsed[release] − elapsed[onset]); the clipped span is converted back to seconds
    the same way, so what is counted is the time the lap actually spent braking between the two
    distances. Without the arrays the event degenerates to a point at its onset — the pre-overlap
    rule, kept only for callers that have no trace.

    Matching the sibling _coast_in_window, which already tests OVERLAP. The onset-membership rule
    scored the SAME brake application as 0.00 s or its full duration depending on which side of an
    arbitrary cut its onset landed: on D24 the best lap's 2.2 s application into C3 began 14.5 m
    upstream of the cut and scored 0.00 s, so a corner losing 0.109 s printed "~0.90 s longer on
    the brakes"."""
    return _span_brake_time(events, d_enter - BRAKE_APPROACH_M, d_exit, dist, elapsed, on)


def _span_brake_time(events, lo: float, d_exit: float, dist: np.ndarray | None = None,
                     elapsed: np.ndarray | None = None, on: np.ndarray | None = None) -> float:
    """`_window_brake_time` over [lo, d_exit] as given — no approach prepended."""
    if dist is None or elapsed is None or len(dist) < 2 or len(elapsed) < 2:
        return sum(float(e.duration) for e in events if lo <= e.onset_dist <= d_exit)
    if on is not None:
        return driving.brake_time_on(elapsed, on, events, float(np.interp(lo, dist, elapsed)),
                                     float(np.interp(d_exit, dist, elapsed)))
    total = 0.0
    for e in events:
        d_release = float(np.interp(float(e.onset_time) + float(e.duration), elapsed, dist))
        a = max(float(e.onset_dist), lo)
        b = min(d_release, d_exit)
        if b <= a:  # the event and the window do not overlap
            continue
        total += max(float(np.interp(b, dist, elapsed))
                     - float(np.interp(a, dist, elapsed)), 0.0)
    return total


def _coast_in_window(spans, d_enter: float, d_exit: float) -> float:
    """Total coasting DURATION (s) of the spans (driving.CoastSpan) whose span overlaps
    [d_enter, d_exit] (counted in full)."""
    total = 0.0
    for s in spans:
        if s.end_dist >= d_enter and s.start_dist <= d_exit:
            total += float(s.duration)
    return total


def lap_window_inputs(corners, events, spans, dist: np.ndarray | None = None,
                      elapsed: np.ndarray | None = None, brake_on: np.ndarray | None = None, *,
                      corner_dist_total: float | None = None, lap_total: float | None = None,
                      frame=None, align=None) -> tuple[list[float], list[float]]:
    """ONE lap's time on the brakes and time coasting in every corner window (s), aligned to
    `corners` — the per-lap cells the braking and coasting reasons take their median over.

    THE REASONS ARE THE HABIT, NOT ONE LAP (ADV-1, QA r4 2026-09-28). They used to difference the
    median-TIME lap alone against the best lap, and that lap's anecdote was printed as the
    instruction: SD_19_09 C2 read "~1.50 s longer coasting" while its laps' median difference from
    the best lap was 0.00 s, and MK C8's "−8.9 km/h" apex deficit was one lap lifting early for
    the next corner (the laps' median: −1.0). `summarize` now takes, per corner, the median over
    the counted laps of each lap's cell minus the best lap's, so every lap goes through here.

    Each corner window [enter, exit] (reference odometer) is projected onto THIS lap's own odometer
    through the lap's spatial WARP — `align`, the corner service's memoized
    `corners.lap_alignment` for this lap (None keeps the normalized projection) — over the
    whole-partition `frame`, the same window `lap_corner_stats` and the phase thirds measure
    (`_project_window`; #289 put the reason window on that warp). Brake time is
    `_window_brake_time` with the lap's `brake_on` (the Stats page's "on the brakes"); coasting is
    `_coast_in_window`. `dist`/`elapsed` are the lap's own odometer and clock the events were
    detected on. The arithmetic is exactly what the reasons applied to the median and best laps
    before, so the best lap's cells are bit-identical to the old subtrahend — except where two
    windows overlap, whose shared stretch counts a brake for the corner that owns it only
    (`_brakes_owned_next_door`)."""
    if frame is None:
        frame = [b for c in corners for b in (float(c.enter), float(c.exit))]
    # Every lap now goes through here once per corner: `driving.brake_time_on` skips the events
    # outside each window before its sample scan (`driving.outside_window`), which took a warm
    # `coaching_opportunities()` on SD3h's 62 laps from 23.6 to 14.4 ms (6.3 ms on one lap).
    brake: list[float] = []
    coast: list[float] = []
    windows: list[tuple[float, float]] = []
    apexes: list[float] = []
    for c in corners:
        d0, d1 = _project_window(float(c.enter), float(c.exit), corner_dist_total, lap_total,
                                 frame=frame, alignment=align)
        windows.append((d0, d1))
        apex = getattr(c, "apex", None)
        apexes.append(_project_window(float(apex), float(apex), corner_dist_total, lap_total,
                                      frame=frame, alignment=align)[0]
                      if apex is not None else 0.5 * (d0 + d1))
    away = _brakes_owned_next_door(events, windows, apexes, dist, elapsed)
    for i, (d0, d1) in enumerate(windows):
        if not away[i]:  # nothing of a neighbour's in this window: exactly as before
            brake.append(_window_brake_time(events, d0, d1, dist, elapsed, brake_on))
        else:
            kept = [e for j, e in enumerate(events) if j not in away[i]]
            t = _window_brake_time(kept, d0, d1, dist, elapsed, brake_on)
            for j, (a, b) in away[i].items():
                if b > a:
                    t += _span_brake_time([events[j]], a, b, dist, elapsed, brake_on)
            brake.append(t)
        coast.append(_coast_in_window(spans, d0, d1))
    return brake, coast


def _brakes_owned_next_door(events, windows, apexes, dist=None, elapsed=None
                            ) -> list[dict[int, tuple[float, float]]]:
    """Per corner, the brake events reaching into the stretch its approach+window shares with a
    neighbour's that the NEIGHBOUR owns, each with the part of this corner's window it may still
    count in: {event index: (from m, to m)}. Empty for a corner a straight apart from both
    neighbours — their windows [enter − BRAKE_APPROACH_M, exit] do not overlap. `windows` are the
    corners' projected (enter, exit) on this lap, `apexes` their projected geometric apexes.

    WHY: where two corners abut (Sandown's sweeper and hairpin since the valley split) the later
    window's approach reaches back over the earlier corner, so ONE brake application in that
    stretch was counted in both: a 2.25 s brake across the cut read 0.75 s on the sweeper AND
    2.25 s on the hairpin. The shared stretch now goes to one corner — the one that owns the
    event's ONSET as its brake point (`driving.corner_onsets`: past the earlier corner's geometric
    apex → the later), so the coaching rows and the BRAKING table agree on whose brake it is; an
    event whose onset no window of the pair owns goes by the same apex rule. Each corner still
    counts the event outside the shared stretch. Owner-takes-the-shared-stretch rather than a split
    at the cut: both count every second once, so the corners' times sum to the event's time inside
    their windows, but a split would leave part of the hairpin's brake on the sweeper's row — "longer
    on the brakes" there for a brake the BRAKING table says is the hairpin's."""
    n = len(windows)
    away: list[dict[int, tuple[float, float]]] = [{} for _ in range(n)]
    if n < 2 or not events:
        return away
    lead = [(float(d0) - BRAKE_APPROACH_M, float(d1)) for d0, d1 in windows]
    onsets = [float(e.onset_dist) for e in events]
    owner: dict[int, int] = {}
    for k, mine in enumerate(driving.corner_onsets(lead, apexes, onsets)):
        for j in mine:
            owner[j] = k
    clock = ((dist, elapsed) if dist is not None and elapsed is not None
             and len(dist) >= 2 and len(elapsed) >= 2 else None)
    for i in range(n - 1):
        shared_from, shared_to = lead[i + 1][0], lead[i][1]
        if not shared_from < shared_to:
            continue  # a straight between: nothing shared
        for j, e in enumerate(events):
            release = (float(np.interp(float(e.onset_time) + float(e.duration), clock[1], clock[0]))
                       if clock is not None else onsets[j])
            if release < shared_from or onsets[j] > shared_to:
                continue  # never inside the shared stretch
            k = owner.get(j)
            if k not in (i, i + 1):
                k = i if onsets[j] <= apexes[i] else i + 1
            # The non-owner keeps only its own window outside the shared stretch.
            loser, part = ((i, (lead[i][0], shared_from)) if k == i + 1
                           else (i + 1, (shared_to, lead[i + 1][1])))
            if j in away[loser]:  # shut out at both ends: keep what lies between
                a0, b0 = away[loser][j]
                part = (max(a0, part[0]), min(b0, part[1]))
            away[loser][j] = part
    return away


# ---------------------------------------------------------- D2: entry/apex/exit Δt decomposition
# A corner window [enter, exit] is split into three equal-distance thirds (entry, apex/mid, exit).
# The time each lap spends in a third is READ OFF THAT LAP'S OWN CLOCK at the two odometer edges,
# and the loss is the difference of two such readings (positive ⇒ slower than best, negative ⇒
# faster), so one lap's three telescope EXACTLY to its net Δt-vs-best across the window. A row's
# `PhaseLoss` is the per-third MEDIAN of those over the laps (`Session.phase_report`), which no
# longer telescopes to anything — and never to the Opportunity's cross-lap-median time_lost.
#
# It used to compute the span time as ∫ds/v over the smoothed speed channel. That is the only
# option WITHOUT a per-sample clock, and `_span_clock` below records what it cost when measured
# against one.

def _span_clock(dist: np.ndarray, elapsed: np.ndarray, d0: float, d1: float) -> float:
    """Seconds between two odometer points on ONE lap, read off that lap's own elapsed clock by
    edge interpolation — the same quantity, measured the same way, as `corners.segment_times`.

    THIS USED TO BE `∫ds/v` on a 64-point-per-third grid of the SMOOTHED speed channel, and the
    two do not agree. Measured on the best lap of the D24 0060 pair, where there is no drift and
    no comparison — the corner's own time, both ways:

        C7   clock 4.484 s   ∫ds/v 4.870 s   +0.385 s  (+8.6%)   apex 31.1 km/h
        C11  clock 6.384 s   ∫ds/v 6.877 s   +0.493 s  (+7.7%)   apex 19.2 km/h
        whole lap: clock 68.228 s (= lap_time) vs ∫ds/v 67.748 s

    Every corner was off, r = -0.46 between apex speed and the signed error: 1/v amplifies any
    speed error exactly where the kart is slowest, which is exactly where a corner's time is
    largest. That error then landed in a user-facing number — the coaching row's phase bars sit
    beside a true-clock "time lost", and on 4 of 11 D24 rows the bars netted FASTER than the loss
    they were decomposing (C7: +0.096 s listed, bars netting -0.508 s).

    The clock is the validated timing (GPS9 true clock, transponder-validated; `segment_times`
    and every headline number already read it), so the decomposition reads it too. The thirds now
    telescope EXACTLY to the corner's own `CornerStat.time`, by construction rather than by
    approximation."""
    if not (d1 > d0):
        return 0.0
    return float(np.interp(d1, dist, elapsed) - np.interp(d0, dist, elapsed))


def corner_phase_losses(
    lap_dist: np.ndarray, lap_elapsed: np.ndarray,
    best_dist: np.ndarray, best_elapsed: np.ndarray,
    c_enter: float, c_exit: float,
    *,
    corner_dist_total: float | None = None,
    lap_total: float | None = None,
    best_total: float | None = None,
    lap_traces: tuple | None = None,
    best_traces: tuple | None = None,
    frame=None,
    lap_align=corners_mod.DERIVE_ALIGNMENT,
    best_align=corners_mod.DERIVE_ALIGNMENT,
    best_thirds: tuple[float, float, float] | None = None,
) -> PhaseLoss:
    """Decompose ONE corner's Δt-vs-best into entry / apex(mid) / exit thirds (seconds).

    The corner window [c_enter, c_exit] is in the reference (best-lap) odometer; it is projected
    onto EACH lap's own odometer by the shared alignment (project_boundaries — one monotone spatial
    warp for the whole lap, the SAME alignment lap_corner_stats uses; the normalized scale
    d·lap_total/corner_dist_total only where there are no traces), so the third boundaries
    land on the same TRACK positions on both laps. Each lap's window is split into three
    equal-distance thirds; per third Δt = (this lap's clock over the third) − (best's), read off
    each lap's own elapsed array by the same edge interpolation `segment_times` uses (see
    `_span_clock` for why this is the clock and not ∫ds/v). The thirds telescope EXACTLY to this
    lap's `CornerStat.time` − best's across the window — a where-in-the-corner profile of one lap,
    NOT the cross-lap-median time_lost. Positive ⇒ the lap is slower than best over that third.

    `lap_traces`/`best_traces` (Session-fed (ref_xs, ref_ys, ref_cum, lap_xs, lap_ys, lap_cum) for
    the typical / best lap respectively) enable the spatial alignment; omitted → normalized,
    byte-identical to the pre-gate output. `frame` is the WHOLE partition's reference boundaries
    (every corner's enter/exit): a lap's warp is built from all of them, so this one corner's
    window is the same window `lap_corner_stats` measured rather than a two-knot warp of its own.
    `lap_align`/`best_align` are that warp ALREADY BUILT (`corners.lap_alignment`): a caller looping
    over the corners of one lap should build it once and pass it, or the lap's spatial match re-runs
    per corner — 106 ms of a 168 ms `Session.phase_report` on the 38-lap D24 0060 pair (43.9 ms
    once hoisted).
    Returns a zero PhaseLoss when either trace is unusable or the window is degenerate."""
    lap_dist = np.asarray(lap_dist, float)
    lap_elapsed = np.asarray(lap_elapsed, float)
    best_dist = np.asarray(best_dist, float)
    best_elapsed = np.asarray(best_elapsed, float)
    if len(lap_dist) < 2 or len(best_dist) < 2 or not (c_exit > c_enter):
        return _NO_PHASES

    # Project the reference-odometer window [c_enter, c_exit] onto this lap's own odometer via the
    # shared alignment — the SAME helper the best-lap subtrahend and the reason windows use.
    lap0, lap1 = _project_window(c_enter, c_exit, corner_dist_total, lap_total,
                                 traces=lap_traces, frame=frame, alignment=lap_align)
    # Equal-distance thirds of each lap's own projected window (same fraction → same track third).
    lap_edges = np.linspace(lap0, lap1, 4)
    if best_thirds is None:
        best_thirds = corner_best_thirds(
            best_dist, best_elapsed, c_enter, c_exit,
            corner_dist_total=corner_dist_total, best_total=best_total,
            best_traces=best_traces, frame=frame, best_align=best_align)
    out = []
    for k in range(3):
        dt_lap = _span_clock(lap_dist, lap_elapsed, lap_edges[k], lap_edges[k + 1])
        out.append(dt_lap - best_thirds[k])
    return PhaseLoss(entry=out[0], apex=out[1], exit=out[2])


def corner_best_thirds(
    best_dist: np.ndarray, best_elapsed: np.ndarray,
    c_enter: float, c_exit: float,
    *,
    corner_dist_total: float | None = None,
    best_total: float | None = None,
    best_traces: tuple | None = None,
    frame=None,
    best_align=corners_mod.DERIVE_ALIGNMENT,
) -> tuple[float, float, float]:
    """The BEST lap's own clock over the three thirds of one corner — the subtrahend half of
    `corner_phase_losses` (which is `lap third − best third`, per third).

    It depends only on the corner and the best lap, so it is IDENTICAL for every comparison lap.
    `Session.phase_report` decomposes every consistency lap against the best, and was recomputing
    this inside each one: on the D24 0060 pair (37 comparison laps × 12 corners) that is 1,332 of
    the 1,776 span reads doing work already done — 12x duplication of exactly half the work.
    Hoist it per corner and pass it as `best_thirds=`.

    Same arithmetic in the same order, so the result is bit-identical to deriving it inline."""
    best0, best1 = _project_window(c_enter, c_exit, corner_dist_total, best_total,
                                   traces=best_traces, frame=frame, alignment=best_align)
    best_edges = np.linspace(best0, best1, 4)
    thirds = [_span_clock(best_dist, best_elapsed, best_edges[k], best_edges[k + 1])
              for k in range(3)]
    return thirds[0], thirds[1], thirds[2]


# ------------------------------------------------------- the spread reason and the level step
#
# WHY (cool/coaching-level-step). Stats ▸ CORNERS calls a corner whose middle half of passes is under
# the level step (0.07 s, `stats.MARK_MIN_MIDDLE_HALF_S`) level and never marks it. This tab printed
# "consistency: middle half of laps spans 0.04 s" as the reason at such corners — the demo's C2, C7
# and C4 — telling the driver to work on a spread the other tab calls inside the noise.
#
# THE RULE, a reason rule only: when the spread would be the reason (`_pick_reason`, σ as before)
# and the corner's middle half, over the same cells and through the same predicate as CORNERS
# (`stats.middle_half`, `stats.corner_spread_clears_level`), is under the level step, the row
#   * names the strongest lever that clears its OWN documented floor instead — an apex shortfall
#     of at least LINE_APEX_DELTA_KMH (the ~1 km/h of GPS apex noise _APEX_HALF_KMH names), at least
#     _BRAKE_RIPPLE_S longer on the brakes, at least _COAST_HALF_S longer coasting (the shortest
#     coast the channel reports), or the measured line signature;
#   * or, with none, REASON_LEVEL: no cause, and a sentence that says the passes are level.
# Nothing else moves: the row stays ranked on its time lost, in the same place, so the focus list
# and every surface that reads the ranking are unchanged. Under MIN_MIDDLE_HALF_N passes there is
# no middle half to call level, and the row reads as before.
#
# Measured on the demo: C2, C7 and C4 (middle halves 0.042, 0.052, 0.051 s; apex shortfalls 0.16,
# 0.25, 0.70 km/h, no brake or coast) now read level; C1, the planted habit, is untouched.
_BRAKE_RIPPLE_S = 0.10   # the "sub-0.1 is threshold ripple" of _BRAKE_HALF_S, named
# The step itself, for surfaces that state it (the Coaching page's tooltip): the CORNERS constant.
LEVEL_STEP_S = stats_service.MARK_MIN_MIDDLE_HALF_S


def _reason_when_level(reason: Reason, time_lost: float) -> Reason:
    """The reason for a row whose spread is level (block above): the strongest lever over its own
    floor, ties by _REASON_PRIORITY, or REASON_LEVEL. The measured numbers ride along unchanged."""
    line_shaped = (reason.apex_speed_gain <= -LINE_APEX_DELTA_KMH
                   and reason.exit_speed_gain >= LINE_EXIT_DELTA_KMH)
    strengths = {
        REASON_APEX: (_saturate(reason.apex_speed_deficit, _APEX_HALF_KMH)
                      if reason.apex_speed_deficit >= LINE_APEX_DELTA_KMH else 0.0),
        REASON_BRAKING: (_saturate(reason.brake_extra_s, _BRAKE_HALF_S)
                         if reason.brake_extra_s >= _BRAKE_RIPPLE_S else 0.0),
        REASON_COASTING: (_saturate(reason.coast_extra_s, _COAST_HALF_S)
                          if reason.coast_extra_s >= _COAST_HALF_S else 0.0),
        REASON_LINE: (_saturate(reason.exit_speed_gain, LINE_EXIT_DELTA_KMH)
                      if line_shaped else 0.0),
    }
    kind, best = REASON_LEVEL, 0.0
    for k in _REASON_PRIORITY:
        if strengths.get(k, 0.0) > best + 1e-12:
            kind, best = k, strengths[k]
    return replace(reason, kind=kind, contribution=time_lost * best)


# THE APEX LEVER HAS NO STEP OF ITS OWN (`studio/docs/refused-2026-09.md` §40). Its statistic, the
# median over the counted laps of (best apex − lap apex), carries sd 0.33–0.58 km/h on habit-free
# synthetic days, most of it the best lap's own reading, which every difference shares and which
# does not average down with laps. Yet 513 of the 583 apex reasons those days named are true
# deficits of 0.5 km/h or more: a corner must lose time and the lever must outscore the others
# before it is named. Every step measured withheld more true reasons than false ones (at
# `chart_stats.GAIN_GATE_KMH`, 1.75 km/h: 69 false, 410 true).
def _pick_reason(time_lost: float, apex_gain: float, brake_extra: float, coast_extra: float,
                 sigma: float, exit_gain: float = 0.0) -> Reason:
    """Choose the dominant reason for one corner: the strongest of the five comparable strengths
    (largest wins, ties → _REASON_PRIORITY order). All raw evidence is carried on the Reason; the
    contribution is time_lost × the winning strength (≤ time_lost — never overclaims).

    `apex_gain` and `exit_gain` (km/h, best − lap) are the corner's SIGNED habit medians: the apex
    lever reads the gain floored at 0 (its `apex_speed_deficit`), and the LINE signature reads both
    signs (see LINE_APEX_DELTA_KMH). `brake_extra` and `coast_extra` (s longer than best) are
    already floored at 0 (`summarize`).

    CONSISTENCY is the fallback (real spread but no concrete input fires); REASON_NONE when nothing
    fires (the row still shows the time lost)."""
    apex_gain = float(apex_gain)
    exit_gain = float(exit_gain)
    apex_deficit = apex_gain if apex_gain > 0 else 0.0  # never max(): it keeps a −0.0
    brake_extra = max(float(brake_extra), 0.0)
    coast_extra = max(float(coast_extra), 0.0)
    sig = max(float(sigma), 0.0)
    line_shaped = apex_gain <= -LINE_APEX_DELTA_KMH and exit_gain >= LINE_EXIT_DELTA_KMH

    # Comparable strengths in [0,1). A reason can only win when the corner is actually losing
    # time (time_lost > 0) — these explain a measured loss, they don't manufacture one.
    lossy = time_lost > 1e-9
    strengths = {
        REASON_APEX: _saturate(apex_deficit, _APEX_HALF_KMH) if lossy else 0.0,
        REASON_BRAKING: _saturate(brake_extra, _BRAKE_HALF_S) if lossy else 0.0,
        REASON_COASTING: _saturate(coast_extra, _COAST_HALF_S) if lossy else 0.0,
        REASON_LINE: _saturate(exit_gain, LINE_EXIT_DELTA_KMH) if lossy and line_shaped else 0.0,
        REASON_CONSISTENCY: _saturate(sig, _SIGMA_HALF_S) if lossy else 0.0,
    }
    # Largest strength; ties broken by the fixed reason priority (apex first). The contribution
    # reported is time_lost × strength (so it is bounded by the corner's own loss).
    best_kind = REASON_NONE
    best_strength = 0.0
    for kind in _REASON_PRIORITY:
        st = strengths.get(kind, 0.0)
        if st > best_strength + 1e-12:  # strictly greater (priority already favours earlier ties)
            best_strength = st
            best_kind = kind
    return Reason(
        kind=best_kind,
        contribution=time_lost * best_strength,
        apex_speed_deficit=apex_deficit,
        brake_extra_s=brake_extra,
        coast_extra_s=coast_extra,
        sigma=sig,
        apex_speed_gain=apex_gain,
        exit_speed_gain=exit_gain,
    )


# --------------------------------------------------------------------------- the summary
def summarize(
    corners,
    candidate_lap_ids: list[int],
    lap_times: list[float],
    corner_times_by_lap: list[list[float]],
    best_corner_times: list[float],
    sigmas_by_cid: dict[int, float],
    *,
    brake_time_by_lap: list[list[float]] | None = None,
    coast_time_by_lap: list[list[float]] | None = None,
    apex_by_lap: list[list[float]] | None = None,
    best_brake_time: list[float] | None = None,
    best_coast_time: list[float] | None = None,
    best_apex: list[float] | None = None,
    exit_by_lap: list[list[float]] | None = None,
    best_exit: list[float] | None = None,
    phases_by_cid: dict | None = None,
    resolved_by_lap: list[list[bool]] | None = None,
    best_resolved: list[bool] | None = None,
    top_n: int | None = None,
    min_laps: int = MIN_LAPS,
) -> Opportunities:
    """Assemble the ranked opportunities from pre-extracted, pacer-free inputs (Session owns the
    extraction; numpy-only, unit-testable on synthetic inputs).

    All arrays are aligned to candidate_lap_ids / corners and pre-restricted to the consistency
    laps + best lap.
    THE LEVERS (ADV-1): brake_time_by_lap / coast_time_by_lap are each candidate lap's time on the
    brakes and coasting per corner window (`lap_window_inputs`, rows aligned to candidate_lap_ids)
    and best_brake_time / best_coast_time the best lap's; apex_by_lap / best_apex are the laps'
    apex speeds (km/h) on the SAME local-best baseline as the losses. Per corner, each reason reads
    the median, over exactly the cells `time_lost` is a median of, of the SIGNED per-lap difference
    from the best lap (lap − best for brake and coast, best − lap for the apex), THEN floored at 0.
    The order matters: for an even count median(max(x, 0)) is not max(median(x), 0). A lever whose
    inputs are absent (None) reads 0. Each lap's brake and coast cells were measured on its own
    corner windows, projected through that lap's spatial warp (`lap_window_inputs`).
    THE LINE SIGNATURE (COACHING-5): exit_by_lap / best_exit are the laps' exit speeds (km/h,
    `CornerStat.exit_speed`, same baseline); the apex and exit medians of best − lap are carried
    UNFLOORED onto the Reason (`apex_speed_gain`, `exit_speed_gain`), because a line difference is
    the best lap SLOWER at the apex (see LINE_APEX_DELTA_KMH). Absent → 0, which never fires it.
    THE THIRDS (COACHING-2): phases_by_cid maps a cid to its median (entry, apex, exit) Δt-vs-best
    triple — `Session.phase_report`'s row, each lap's thirds read through its own memoized spatial
    warp (`corner_phase_losses`), the numbers the Stats CORNERS tooltip shows — and becomes the
    row's `PhaseLoss`; a cid absent or None → zero phases. It used to be ONE lap's thirds, the
    median-time lap's, disagreeing with that row on every synthetic row. Its lap set is not quite
    the loss's: it leaves the best lap out (its own zero row) where `time_lost` counts the best
    lap's zero cell, and the Session drops a lap whose `lap_corner_stats` do not cover every corner
    from the candidates here, a check the report does not make. Accepted, not aligned: moving
    `phase_report` would move a second surface.
    resolved_by_lap/best_resolved are `CornerModel.lap_corner_resolved` for the candidate laps
    (rows aligned to candidate_lap_ids) and for the best lap — WHICH CELLS COUNT, see the block
    below; omitted → every cell counts, the pure-caller default.
    top_n caps how many ranked rows get a dominant reason attached; None (the default) analyses
    EVERY ranked row, so a REASON_NONE row means "measured, nothing fired" rather than "not looked
    at" — the rows below any cap are shown too (the Opportunities dialog lists all of them).
    Every row also gets its `Evidence` (from the same corner_times_by_lap column and the same
    best_corner_times baseline — no new inputs) and the rows are ordered ranked-first,
    abstained-last; the clustered `Theme` over the ranked rows rides on the result.
    Returns Opportunities; enough=False (empty rows) when < min_laps candidate laps."""
    n_laps = len(candidate_lap_ids)
    med_id = median_lap_id(candidate_lap_ids, lap_times)
    if n_laps < min_laps or not corners:
        return Opportunities(enough=False, n_laps=n_laps, median_lap_id=med_id, rows=[])

    times = np.asarray(corner_times_by_lap, float)  # (n_laps, n_corners)
    best = np.asarray(best_corner_times, float)     # (n_corners,)
    n_corners = len(corners)
    # Per-corner median time lost vs the best lap's same corner, over the candidate laps. Guard
    # a ragged matrix (a degenerate lap projecting to fewer corners is already filtered upstream,
    # but stay defensive) by only using columns present for every lap.
    if times.ndim != 2 or times.shape[1] != n_corners or len(best) != n_corners:
        return Opportunities(enough=False, n_laps=n_laps, median_lap_id=med_id, rows=[])
    # WHICH CELLS COUNT (C5). `time_lost` is a DIFFERENCE between this lap's window and the best
    # lap's, so it needs both of them measured: a lap's cell counts only where that lap matched
    # the corner on track at both edges AND the best lap did too — the same pairing
    # `Session.phase_report` applies to the thirds of the same window, and the rule the CORNERS
    # table, the grid, the ★ and STRAIGHTS have counted by since C4. An interpolated window was a
    # median 0.22 s off an independent crossing time against 0.004 s for a matched one on D24
    # before #335, and every number on a coaching row — the loss, the evidence, the reach, the
    # IQR — comes out of this one matrix. Measured on the D24 0060 pair after #335 (422 of 456 cells resolved) the losses
    # move by at most 0.045 s and two ABSTAINED rows swap places; on 0062 (780 of 780) nothing
    # moves at all. It is a small correction, and it is the one that makes the panel's "Time lost"
    # and the CORNERS table's σ beside it two readings of one measurement.
    if resolved_by_lap is not None:
        ok = np.zeros(times.shape, bool)
        for i, row in enumerate(resolved_by_lap[:times.shape[0]]):
            ok[i, :len(row)] = np.asarray(row[:n_corners], bool)
        if best_resolved is not None:
            keep = np.zeros(n_corners, bool)
            keep[:len(best_resolved)] = np.asarray(best_resolved[:n_corners], bool)
            ok &= keep[None, :]
        times = np.where(ok, times, np.nan)
    # A corner with no counted cell has an undefined loss (NaN, which sorts out of the ranking
    # below) and therefore no row — the same place a corner that is not losing time ends up, and
    # one row fewer is what "we could not measure this corner" honestly looks like here: there is
    # no cell to show and no target to jump to.
    losses = np.asarray([_finite_median(times[:, j] - best[j]) for j in range(n_corners)], float)

    # THE LEVERS, FROM THE SAME CELLS (ADV-1). Each reason signal is the median, over exactly the
    # cells the loss above is a median of (finite after the C5 mask; the best lap's own cell, a
    # zero, among them when it is a candidate), of each lap's SIGNED difference from the best lap,
    # then floored at 0. It used to be the median-TIME lap's difference alone, and that one lap
    # was printed as the instruction: on SD_19_09 C2 "~1.50 s longer coasting" where the laps'
    # median difference was 0.00 s — 4 of the 5 concrete levers on the working set were one lap's
    # anecdote (QA r4, ADVICE).
    counted = np.isfinite(times)

    def _signed_habit(by_lap, best_row, sign: float) -> np.ndarray:
        if by_lap is None or best_row is None:
            return np.zeros(n_corners)
        m = np.asarray(by_lap, float)
        b = np.asarray(best_row, float)
        if m.shape != times.shape or b.shape != (n_corners,):
            raise ValueError(f"lever inputs must be {times.shape} per lap and ({n_corners},) for "
                             f"the best lap, got {m.shape} and {b.shape}")
        d = sign * (m - b[None, :])
        med = [_finite_median(d[counted[:, j], j]) for j in range(n_corners)]
        # NaN (no cell) → 0; `+ 0.0` turns the −0.0 a best-lap cell's `−1 × 0` leaves into 0.0.
        return np.asarray([v + 0.0 if np.isfinite(v) else 0.0 for v in med], float)

    def _habit(by_lap, best_row, sign: float) -> np.ndarray:
        return np.asarray([v if v > 0 else 0.0 for v in _signed_habit(by_lap, best_row, sign)],
                          float)

    brake_extra = _habit(brake_time_by_lap, best_brake_time, 1.0)
    coast_extra = _habit(coast_time_by_lap, best_coast_time, 1.0)
    # The apex lever floors this (`_pick_reason`); the line signature reads its sign.
    apex_gain = _signed_habit(apex_by_lap, best_apex, -1.0)
    exit_gain = _signed_habit(exit_by_lap, best_exit, -1.0)

    # Build a row per corner with a positive median loss; rank by the loss (biggest first).
    ranked_idx = [i for i in np.argsort(-losses, kind="stable") if losses[i] > 1e-9]

    rows: list[Opportunity] = []
    for rank, i in enumerate(ranked_idx):
        c = corners[i]
        # D2: the corner's median thirds over the laps (COACHING-2), exactly as handed in.
        triple = (phases_by_cid or {}).get(c.cid)
        phases = PhaseLoss(*triple) if triple is not None else _NO_PHASES
        # The per-corner evidence reads the SAME time matrix the loss came from and the SAME
        # baseline (the best lap's own time through the corner), so a row's "you have matched
        # this on 9 of 38 laps" is literally a count of the column the median above summarized.
        evidence = corner_evidence(times[:, i], float(best[i]), float(losses[i]))
        # A row ranked only through the next-pass step prints, sums and is ordered by its loss to
        # the next-quickest pass (`Evidence.one_off_s`); every other row's is the median above.
        lost = float(losses[i]) - evidence.one_off_s
        # L5-04: every ranked row is analysed unless a cap is asked for, so the "How to find it"
        # cell of a row below any cut is a MEASURED "nothing fired" rather than an un-run analysis.
        if top_n is None or rank < top_n:
            reason = _pick_reason(
                time_lost=lost,
                apex_gain=float(apex_gain[i]),
                brake_extra=float(brake_extra[i]),
                coast_extra=float(coast_extra[i]),
                sigma=float(sigmas_by_cid.get(c.cid, 0.0)),
                exit_gain=float(exit_gain[i]),
            )
            # The level step (block above _pick_reason): never print the spread as the reason
            # where the CORNERS table calls the same cells level. Rank and loss are untouched.
            half = stats_service.middle_half(times[:, i])
            if (reason.kind == REASON_CONSISTENCY and half is not None
                    and not stats_service.corner_spread_clears_level(half)):
                reason = _reason_when_level(reason, lost)
        else:
            reason = Reason(kind=REASON_NONE, contribution=0.0, apex_speed_deficit=0.0,
                            brake_extra_s=0.0, coast_extra_s=0.0,
                            sigma=float(sigmas_by_cid.get(c.cid, 0.0)))
        rows.append(Opportunity(
            cid=c.cid, direction=c.direction, time_lost=lost,
            entry_dist=float(c.enter), reason=reason, phases=phases, evidence=evidence,
        ))
    # Abstained rows sink BELOW the ranked ones (each half keeps the loss ranking, which the
    # stable sort preserves). They are never dropped — the panel shows them with the reason they
    # are not ranked — but a row with no claim must not sit above rows that have one, and
    # everything downstream that reads `rows[0]` or `rows[:3]` (the share card's headline
    # opportunity, the panel's top-N total, the Stats digest) then gets a row that survived the
    # gate instead of the biggest number. The ranked half is re-ordered by its printed loss, which a
    # one-off-sized row (`Evidence.one_off_s`) can change; the rest keep the order they had.
    rows.sort(key=lambda r: (not r.evidence.ranked, -r.time_lost if r.evidence.ranked else 0.0))
    return Opportunities(enough=True, n_laps=n_laps, median_lap_id=med_id, rows=rows,
                         theme=headline_theme(rows))


# Names for the dominant phase in the coaching sentence (PHASE_* → human words).
_PHASE_WORD = {PHASE_ENTRY: "entry", PHASE_APEX: "the apex", PHASE_EXIT: "exit"}

# M5: the phase each reason's LEVER naturally lives on. The "most of it on <phase>" clause reads as
# a FIX LOCATION, so it only makes sense appended to a reason whose lever acts on that phase — a
# braking (entry/approach) fix pointed at the EXIT third reads as nonsense. When the dominant third
# is NOT in a reason's compatible set the clause is rephrased as a CONSEQUENCE ("…and it carries to
# exit"), not a fix location. CONSISTENCY/NONE have no single lever phase → they take the plain
# clause on any dominant third (the spread/"find time" sentence is phase-agnostic, so a location cue
# is fine).
_REASON_PHASES = {
    REASON_APEX: {PHASE_APEX},              # apex speed is an apex-third lever
    REASON_BRAKING: {PHASE_ENTRY},          # brake later/shorter acts on entry/approach
    REASON_COASTING: {PHASE_APEX, PHASE_EXIT},  # coasting → back-to-throttle is apex/exit
    REASON_LINE: {PHASE_APEX, PHASE_EXIT},  # the line trades apex speed for the exit
    REASON_CONSISTENCY: set(PHASES),        # phase-agnostic → any dominant third is fine
    REASON_NONE: set(PHASES),
}
# REASON_LEVEL takes no clause at all (`dominant_phase_clause`): its sentence says the passes are
# level, under LEVEL_STEP_S, and a "most of it on the apex" after it located a loss smaller than the
# step the same sentence had just called level — the demo's C7, thirds 0.011 / 0.020 / 0.001 s
# under "(… under 0.07 s)".
#
# THE SAME STEP BOUNDS EVERY TAIL. A row that is not level could still end "— most of it on the
# apex" over a named third the clock cannot resolve: on 8 synthetic seeds × 6/10/20 laps, 25 of the
# 26 tails named a third under LEVEL_STEP_S (0.005 to 0.067 s; the one over it, 0.092 s, keeps its
# tail), and the demo prints none. Such a row now ends at its lever. LEVEL_STEP_S, not the 0.15 s an
# estimated clock widens lap ties to: the row cannot see its clock, and the level sentence beside
# it states 0.07 s whatever the clock; a third is a median of differences on ONE clock.


def dominant_phase_clause(opp: Opportunity) -> str:
    """A short clause naming the corner's worst (slowest-vs-best) third, or "" when the
    decomposition is absent/flat or no phase is clearly losing time. Surfaces the D2 attribution in
    the human sentence without overclaiming: only when the dominant third is positive AND holds a
    clear majority (≥ half) of the three medians' sum (`PhaseLoss.total`). The thirds are medians
    over the laps (COACHING-2), so "most of it on exit" is the laps' habit, not one lap's.

    M5: the clause is REASON-AWARE. When the dominant third matches the reason's natural lever phase
    (_REASON_PHASES) it reads as the fix location ("… — most of it on entry"). When it does NOT
    (e.g. a braking/entry fix but the exit third dominates) it reads as a CONSEQUENCE instead
    ("… and it carries to exit"), so an entry lever is never phrased as an exit fix.

    "" on a REASON_LEVEL row, whatever its thirds, and "" whenever the named third is under
    LEVEL_STEP_S (the notes under `_REASON_PHASES`)."""
    if opp.reason.kind == REASON_LEVEL:
        return ""
    ph = opp.phases
    total = ph.total
    if total <= 1e-6:
        return ""
    worst = ph.dominant
    worst_dt = {PHASE_ENTRY: ph.entry, PHASE_APEX: ph.apex, PHASE_EXIT: ph.exit}[worst]
    if worst_dt < LEVEL_STEP_S or worst_dt < 0.5 * total:
        return ""
    compatible = worst in _REASON_PHASES.get(opp.reason.kind, set(PHASES))
    if compatible:
        return f" — most of it on {_PHASE_WORD[worst]}"
    # The lever's phase and the dominant third disagree: phrase as where the loss SHOWS, not where
    # to fix it, so a braking (entry) reason no longer reads "brake … — most of it on exit".
    return f", and it carries to {_PHASE_WORD[worst]}"


# ------------------------------------------------------------------ UI sentence helper
def reach_clause(opp: Opportunity) -> str:
    """The second sentence: whether this corner is something the driver has already done, or
    something they have not.

    THE POINT OF THE WHOLE FEATURE. The lever sentence ("brake later / shorter") is identical for
    a driver who has hit this corner's target on 9 of 38 laps and one who has hit it twice in 65 —
    and the two need opposite instructions. This says which one they are, with the count and its
    denominator so the claim can be checked. "" when nothing was measured (REACH_UNKNOWN)."""
    ev = opp.evidence
    # Terse on purpose: the clause rides on the end of an already-long lever sentence in a wrapping
    # table cell, and the count is ALSO in the row's own "Done it?" column. What cannot be dropped
    # is the VOICE (already / rarely / never — that is the instruction changing) and the
    # denominator (the honesty rule: never a count without the sample it came out of).
    #
    # THE COUNT, NOT A VERDICT (LOOK-9, QA 2026-09-26). It said "You have already done this" at
    # REACH_REPEAT_FRAC and "You have rarely done this" one lap under it: 2 of 19 laps read "already"
    # beside 1 of 19 reading "rarely" on MK_18_09, a verdict flipping at one lap. The count says the
    # same thing without the flip, and names WHAT was matched ("done" what?, copy #1).
    if ev.reach in (REACH_REPEAT, REACH_RARE):
        return f" {ev.reach_laps} of {plural(ev.n_laps, 'lap')} matched your best lap here."
    # No REACH_NEVER wording: `reason_sentence`, the only caller, reaches here for RANKED rows, and a
    # ranked row has matched the target on at least one lap, the best lap's own — on MIN_REACH_LAPS,
    # or on one when its typical pass loses the step against the next-quickest pass too
    # (`corner_evidence`). A corner no lap has matched is an abstain and says so in
    # `abstain_sentence`. The invariant is pinned by tests/test_coaching.py.
    return ""


def abstain_sentence(opp: Opportunity) -> str:
    """Why this corner is NOT ranked, in the driver's terms — the visible, honest abstain.

    The category's recurring failure is collapsing to a default ("brake 8 m later") when there is
    nothing specific to say. A row that states its own objection is worth more than a row silently
    dropped, and more than a confident sentence with no evidence under it. "" for a ranked row."""
    ev = opp.evidence
    if ev.abstain == ABSTAIN_FEW_LAPS:
        # "COULD BE MATCHED ON TRACK", not "through this corner". MIN_CORNER_LAPS == MIN_LAPS, so a
        # summary that got this far has at least that many clean laps through EVERY corner: since
        # C5 (#339) this abstain fires only where corners went unmatched and their times were left
        # out, and "only 2 clean laps through this corner" was false every time it was shown.
        laps = f"{ev.n_laps} clean lap" + ("" if ev.n_laps == 1 else "s")
        return (f"Not ranked: only {laps} could be matched on track through this corner — too few "
                "to call.")
    if ev.abstain == ABSTAIN_ONE_OFF:
        # The rule's own words (`loss_to_next_is_level`): one lap at the target, and against the
        # next-quickest pass the typical pass is inside the step — a target reached once.
        if SECOND_PASS_STEP_S is None:     # the strict match (the switch off): its own words
            return ("Not ranked: no second lap has matched your best here, so there is no "
                    "repeatable target to aim at.")
        return ("Not ranked: only your best lap has been this quick here, and your "
                f"{stats_service.TYPICAL_PASS} is within {SECOND_PASS_STEP_S:.2f} s of your next-quickest, so there is no "
                "repeatable target to aim at.")
    if ev.abstain == ABSTAIN_SPREAD:
        return (f"Not ranked: the {opp.time_lost:.2f} s on offer is inside your own lap-to-lap "
                f"spread here — the middle half of your laps spans {ev.iqr:.2f} s.")
    if ev.abstain == ABSTAIN_LEVEL:
        # The TYPICAL pass is what is level, and the sentence says so (0.29.0 QA): Corners ▸ Lap N
        # is one lap against the best lap and can show this corner bold "+0.07" on one lap, which
        # "level with your best lap here" read as contradicting. `time_lost` is the median.
        return (f"Not ranked: your {stats_service.TYPICAL_PASS} here is level with your best lap "
                f"— {opp.time_lost:.2f} s, within timing precision (under {LOSS_STEP_S:.2f} s).")
    return ""


def no_focus_sentence(opps: Opportunities) -> str:
    """What the page says where it would state a theme when NO corner is ranked and either a corner
    past the step was held back as a one-off (`held_back_one_off`) or EVERY shown corner is level
    (`_nothing_stands_out`) — "" otherwise (something ranked, or a row held back by its spread or
    for too few laps, which says why itself). A real answer, not an empty panel: nothing here
    separates the corners from the best lap, and it points at what this session can still
    measure. "Each is within timing precision" is said only when it is true of every row."""
    held = held_back_one_off(opps)
    if held is not None:
        return (f"No corner is ranked: C{held.cid}'s typical pass is {lost_text(held)} off your "
                "best lap's, but no other lap has been as quick there, so there is no repeatable "
                "target yet. Look at your consistency and your ideal lap instead.")
    if not _nothing_stands_out(opps):
        return ""
    return (f"No corner is ranked: each is within timing precision ({LOSS_STEP_S:.2f} s) of your "
            "best lap, or its row says why. Look at your consistency and your ideal lap instead.")


# The headline's words for the same state (`headline`): the share card prints the headline itself.
NOTHING_STANDS_OUT = f"no corner stands out {LOSS_BASELINE}"
# ...and for a page whose held-back rows are ABSTAIN_FEW_LAPS ones, with no spread row and no
# one-off (level rows may sit beside them; each row's sentence says how many laps could be matched
# there). Narrower than `widest_headline`, so no page moves.
FEW_LAPS_HEADLINE = "too few laps matched on track to call a corner"


def held_back_one_off(opps: Opportunities) -> Opportunity | None:
    """The biggest shown corner past the timing step that the second-witness gate held back
    (ABSTAIN_ONE_OFF), when nothing shown is ranked — else None.

    "No corner stands out" was false of it (0.29.0 QA, the habit-free demo circuit): the headline
    said so while the top row read "C4 +0.22 s — Not ranked: no second lap has matched your best".
    C4 does stand out against the best lap; what it lacks is a second lap there, and the headline,
    the sentence under it, the report and the share card now say that instead."""
    shown = shown_rows(opps) if opps.enough else []
    if not shown or any(r.evidence.ranked for r in shown):
        return None
    held = [r for r in shown if r.evidence.abstain == ABSTAIN_ONE_OFF
            and not loss_is_level(r.time_lost)]
    return max(held, key=lambda r: r.time_lost, default=None)


def held_back_headline(opp: Opportunity) -> str:
    """The headline's words for `held_back_one_off`'s corner: "C4 +0.22 s: only your best lap was
    that quick". Within `widest_headline`'s width at any corner number and loss, so no other page
    moves: measured in the strip's font at a two-digit corner, a three-digit count and the widest
    digits, 479 px against the reserved 492 px ("…, but only your best lap…" was 496 px and would
    have widened it)."""
    return f"C{opp.cid} {lost_text(opp)}: only your best lap was that quick"


def _nothing_stands_out(opps: Opportunities) -> bool:
    """EVERY shown row is level (`ABSTAIN_LEVEL`): nothing ranks, and no row is held back by its
    spread, for too few laps or as a one-off (`held_back_one_off`: that one stands out).

    Any level row used to be enough (cool/level-is-level review): once every row under the step
    read level, a page with C1 +0.30 s held back by its spread and C2 +0.03 s level was headlined
    "no corner stands out", over a line saying each corner is within timing precision."""
    shown = shown_rows(opps) if opps.enough else []
    return bool(shown) and all(r.evidence.abstain == ABSTAIN_LEVEL for r in shown)


def reason_sentence(opp: Opportunity, unit: str | None = None, reach: bool = True,
                    one_off: bool = True) -> str:
    """The human, numbers-only coaching sentence for one opportunity's dominant reason. Kept
    here (next to the model) so the panel and any export read ONE phrasing and can't drift. When
    a clear dominant phase exists (D2) a reason-aware clause is appended (a fix-location "… — most
    of it on the apex" when the phase matches the lever, else a consequence "… and it carries to
    exit"), then the `reach_clause` says whether this is a repeat or new ground. Raw driving-channel
    numbers (brake/coast) are phrased as a CAUSE ("~X s longer on the brakes"), never as recoverable
    time. `unit` (km/h default) converts the apex-speed deficit at the DISPLAY boundary — the
    deficit stays km/h.

    An ABSTAINED row returns its `abstain_sentence` instead: the lever is not stated for a corner
    whose claim did not survive the evidence gate, on any surface, so no consumer can accidentally
    print advice this module just declined to give.

    `reach` False returns the lever alone, for a surface that states the count itself or has no
    room for it: the Coaching row whose "Done it?" cell is on screen, and the lap card, which cut
    the clause mid-word (QA JOURNEY-7/8). The count is never dropped from a Coaching row: while
    "Done it?" is hidden the sentence carries it again (`coaching_panel`). `one_off` False leaves
    off `one_off_clause` too, for the share card's one-line lever (its number is already the
    one-off-sized loss)."""
    if not opp.evidence.ranked:
        return abstain_sentence(opp)
    r = opp.reason
    if r.kind == REASON_APEX:
        deficit = units.convert_speed(r.apex_speed_deficit, unit)
        base = f"carry more apex speed (−{deficit:.1f} {units.speed_label(unit)})"
    elif r.kind == REASON_BRAKING:
        # M6: brake_extra_s is a raw driving-channel CAUSE (extra seconds on the brakes vs best) and
        # can exceed the corner's whole time_lost — it is NOT recoverable time. Phrase it explicitly
        # as a cause ("~X s longer on the brakes") so the sentence never advertises a gain larger
        # than the corner's measured loss (the bounded recoverable estimate is reason.contribution).
        base = f"brake later / shorter (~{r.brake_extra_s:.2f} s longer on the brakes)"
    elif r.kind == REASON_COASTING:
        # M6 (same pathology): coast_extra_s is a raw cause, not recoverable time — phrase as cause.
        base = f"back to throttle sooner (~{r.coast_extra_s:.2f} s longer coasting)"
    elif r.kind == REASON_LINE:
        # COACHING-5: only a MEASURED line difference says "line" — both halves of it, in the
        # habit's own numbers: the BEST lap's apex against the laps' (−, slower) and its exit (+,
        # faster), km/h at the display boundary like the apex lever. "its" says whose numbers they
        # are; the plan's "(slower apex −x, faster exit +y km/h)" was elided on the share card at
        # its smallest size with two-digit speeds and a phase clause (tests/test_share_card.py).
        slower = units.convert_speed(-r.apex_speed_gain, unit)
        faster = units.convert_speed(r.exit_speed_gain, unit)
        base = (f"take your best lap's line (its apex −{slower:.1f}, exit +{faster:.1f} "
                f"{units.speed_label(unit)})")
    elif r.kind == REASON_CONSISTENCY:
        # Named by what fires it (DOMAIN-5): the lap-to-lap spread, not a line nothing measured —
        # it read "repeat your best line" until COACHING-5. ADV-4 (QA r4): the spread stated is the
        # IQR the row's own evidence gate reads, not σ — "laps vary ±1.28 s" on a corner whose
        # middle half spans 0.31 s put 90 % of the laps inside the printed band. A row with no
        # measured evidence (n_laps 0) has no spread to state and prints none, never "0.00 s".
        # The strength behind the pick still reads σ (`_pick_reason`), so the ranking is unchanged.
        ev = opp.evidence
        base = ("consistency" if ev.n_laps == 0 else
                f"consistency: middle half of laps spans {ev.iqr:.2f} s")
    elif r.kind == REASON_LEVEL:
        # No cause and no instruction: the spread is the only signal, and it is level (the block
        # above `_pick_reason`). The width is the CORNERS table's print of the same cells.
        width = stats_service.fmt_middle_half(opp.evidence.iqr,
                                              stats_service.CORNER_MIDDLE_HALF_FLOOR_S)
        base = ("no one habit explains it: your passes here are level with each other "
                f"(middle half spans {width}, under {LEVEL_STEP_S:.2f} s)")
    else:
        base = "find time here"
    lever = base + dominant_phase_clause(opp)
    count = (reach_clause(opp) if reach else "") + (one_off_clause(opp) if one_off else "")
    # The lever has never carried a terminator — it is a fragment read under a "How to find it"
    # header. The reach clause is a second SENTENCE, so it needs one in front of it, and only when
    # there is one: an unmeasured row (REACH_UNKNOWN) still prints byte-identically to before.
    return f"{lever}.{count}" if count else lever


def one_off_clause(opp: Opportunity) -> str:
    """" It is to your second-quickest pass here: your best lap was a one-off, 0.30 s quicker
    still." on a row ranked only through the next-pass step (`Evidence.one_off_s`), whose time
    lost is measured from that second-quickest pass — or, when that gap prints under the 0.07 s
    step, "… here, level with your best lap (within 0.07 s)." — or "" on every other row. Printed beside the
    count or without it: the "Done it?" cell says 1 of N, which does not say what the number is
    measured from."""
    gap = getattr(getattr(opp, "evidence", None), "one_off_s", 0.0)
    if not gap or gap <= 0.0:
        return ""
    if loss_is_level(gap):
        # A claim must beat the step (#750 re-review, A): 53 of 62 sized rows on the reviewer's
        # grid printed "a one-off, 0.0x s quicker still", 9 of them "0.00 s". Under the printed
        # step the two passes are level, and the clause says that instead of a number.
        return (" It is to your second-quickest pass here, level with your best lap (within "
                f"{LOSS_STEP_S:.2f} s).")
    return (f" It is to your second-quickest pass here: your best lap was a one-off, {gap:.2f} s "
            "quicker still.")


def compare_lost_text(opp: Opportunity) -> str:
    """The row's Time lost as its Compare's status line names it: `lost_text`, and on a row sized
    to the second-quickest pass (`Evidence.one_off_s`) what that figure is measured from. The
    Compare puts the BEST lap's pass beside the typical one, so its two printed passes and the
    hero's "since C4 entry" count the one-off as well: on a synthetic session (seed 52, C4 planted
    with one clean lap) "+0.12 s" sat beside passes 0.21 s apart, past the step, with no word
    saying why (0.30.0 release QA). Every other row: `lost_text`, unchanged.

    Three words, not the row's clause: the status line already holds the two passes and the
    typical (1052 px of the bar's ~1263 at 1280x800 on that session); the row's whole clause made
    it 1479 px and cut it, and "… to your second-quickest pass" is 1277 px at C12 / lap 148. The
    row beside it says the rest ("your best lap was a one-off, 0.09 s quicker still")."""
    lost = lost_text(opp)
    gap = getattr(getattr(opp, "evidence", None), "one_off_s", 0.0)
    if not gap or gap <= 0.0:
        return lost
    return f"{lost} to your second-quickest"


# ------------------------------------------------------- the session theme, in words
# The cause words, as a THEME headline says them (the per-row sentences keep their own imperative
# phrasing — "brake later / shorter" is an instruction, "Braking" is a category).
_CAUSE_WORD = {
    REASON_APEX: "Apex speed",
    REASON_BRAKING: "Braking",
    REASON_COASTING: "Coasting",
    REASON_LINE: "Line",
    REASON_CONSISTENCY: "Consistency",
}


# THE BASE IS THE HEADLINE'S. Every percentage the theme prints is a share of the time the headline
# right above it sums, its shortlist (`headline_theme`): on the demo "0.43 s across your top 3
# corners" over "Apex speed is the common thread — 84% of that time is in C1" (+0.36 of +0.43 s).
# W8 (#595) named a different base when the theme counted every ranked corner ("78% of the time
# your 4 ranked corners lose"); with one base the words need not name it, so every form is the one
# that was already printed when the two counts were equal: "that time" in the cause line, "the time
# on offer" — the time the headline offers — in the theme sentence.
#
# THE PRINTED SHARE IS A RATIO OF PRINTED CELLS. `session_theme` decides on unrounded losses, and
# printed its shares from them: the demo's cause line said 79 % (0.3601 of 0.4579 s) above cells
# reading +0.36 of +0.46 s, which make 78 %. The headline already sums what is printed
# (`shown_total`); the shares now do too, from the same rounding the cells use. DISPLAY ONLY: which
# theme, which cause, which corners and every stored number are `session_theme`'s, unchanged.
#
# THE WORDING STAYS THE UNROUNDED VALUE'S. "Most" / "All of" / "No single theme" / "common thread"
# were each chosen by an unrounded share against THEME_SHARE (or 100 %), and rounding the cells can
# carry the printed ratio across that line: a pace corner at +0.004 s prints +0.00, so "Most … is
# execution" would print 100 % (the LOOK-9 contradiction), and a split at 59.6 % could print 60 %.
# Then the unrounded share prints, as before. On the demo and 8 seeds × 6/10/20 laps no state
# crosses (`tests/test_coaching.py` sweeps it); the guard is for the ones that would.
def _printed_share(part: Iterable[Opportunity], whole: Iterable[Opportunity], unrounded: float,
                   lo: float = 0.0, hi: float = math.inf) -> float:
    """`part`'s printed losses over `whole`'s (`shown_total` of each) when that ratio stays inside
    [lo, hi) — the band the wording beside it was chosen in — else `unrounded`."""
    tot = shown_total(whole)
    if tot <= 0:
        return unrounded
    share = shown_total(part) / tot
    return share if lo <= share < hi else unrounded


def _side_rows(rows: list[Opportunity]) -> tuple[list[Opportunity], list[Opportunity],
                                                 list[Opportunity]]:
    """(counted, execution, pace) rows: the headline's shortlist of `rows`, split exactly as
    `headline_theme` splits it."""
    ranked = shortlist_of(rows)
    return (ranked, [r for r in ranked if r.evidence.reach == REACH_REPEAT],
            [r for r in ranked if r.evidence.reach in (REACH_RARE, REACH_NEVER)])


def _printed_exec_pct(theme: Theme, rows: list[Opportunity] | None) -> float:
    """The SPLIT form's execution half, of the two halves' printed losses; the unrounded half when
    no rows ride along or when the printed halves sit the other side of THEME_SHARE from the
    unrounded ones (a "No single theme" beside a half that clears it, or the reverse)."""
    total = theme.execution_s + theme.pace_s
    exec_pct = theme.execution_s / total if total > 0 else 0.0
    if not rows:
        return exec_pct
    _, ex, pa = _side_rows(rows)
    printed = _printed_share(ex, ex + pa, exec_pct)

    def clears(p: float) -> bool:
        return max(p, 1 - p) >= THEME_SHARE

    return printed if clears(printed) == clears(exec_pct) else exec_pct


def _printed_side_share(theme: Theme, rows: list[Opportunity] | None) -> float:
    """A "Most of …" form's percentage: the winning side's printed losses over the shortlist's;
    `theme.share` when no rows ride along, or when the printed ratio would fall under THEME_SHARE or
    print as 100 % beside the word "Most"."""
    if not rows:
        return theme.share
    ranked, ex, pa = _side_rows(rows)
    side = ex if theme.kind == THEME_EXECUTION else pa
    share = _printed_share(side, ranked, theme.share, lo=THEME_SHARE)
    return theme.share if f"{share:.0%}" == "100%" else share


def _printed_cause_share(theme: Theme, rows: list[Opportunity] | None) -> float:
    """The cause line's percentage: its corners' printed losses over the shortlist's;
    `theme.cause_share` when no rows ride along or when the printed ratio would fall under the
    THEME_SHARE that let the line print at all, or print as 100 % while a counted corner it does not
    name lost time, as the "Most" form guards. (Every counted corner is shown, so none prints +0.00
    any more; the guard stays for rows a caller hands in unsorted.)"""
    if not rows:
        return theme.cause_share
    ranked, _, _ = _side_rows(rows)
    cause = [r for r in ranked if r.cid in theme.cause_cids]
    share = _printed_share(cause, ranked, theme.cause_share, lo=THEME_SHARE)
    if f"{share:.0%}" == "100%" and len(cause) < len(ranked):
        return theme.cause_share
    return share


# "THE TIME ON OFFER" ONLY WHEN THE PAGE LISTS NOTHING ELSE RANKED (review of #607). The shortlist is
# the top PANEL_TOP_N ranked rows, and the page goes on to list the rest of the ranking under it (the
# maximised page, the report). Then "All of the time on offer is in corners you have already driven"
# over three execution corners reads as an absolute above a ranked pace corner listed fourth (rows
# R R R P at 0.7/0.1/0.1/0.1 printed it with C4 underneath; 0.3/0.2/0.2/0.15/0.15 as R R R P P
# printed it with 30 % of the ranked time in pace corners). So when the rows rank MORE shown
# corners than the shortlist, the sentence names its base in the headline's own words, "the time in
# your top 3 corners"; with the counts equal it keeps "the time on offer", byte for byte. A
# sub-floor ranked row is listed nowhere, so it does not count here (`shortlist_of`'s floor).
def _offer_words(rows: list[Opportunity] | None) -> str:
    """The theme sentence's base: "the time on offer" — or, when `rows` rank more shown corners
    than the headline's shortlist, the headline's own words for it ("the time in your top 3
    corners", "the time in your worst corner")."""
    if not rows:
        return "the time on offer"
    top = shortlist_of(rows)
    n_ranked = sum(1 for r in rows if r.time_lost >= DISPLAY_MIN_LOST_S
                   and getattr(getattr(r, "evidence", None), "ranked", True))
    if n_ranked <= len(top):
        return "the time on offer"
    return ("the time in your worst corner" if len(top) == 1
            else f"the time in your top {len(top)} corners")


def theme_sentence(theme: Theme, rows: list[Opportunity] | None = None) -> str:
    """The session's ONE line — what the twelve findings add up to. "" when nothing is ranked.

    Percentages are shares of the time the headline sums, its shortlist: `theme` is
    `headline_theme(rows)` (what `summarize` stores), and with `rows` the percentages are ratios of
    the shortlist's printed cells (`_printed_share`); the wording is still the unrounded share's.

    With the session's `rows`, a side that one corner on the reach line decides is not stated as a
    side: the SPLIT form prints instead, both halves, and names that corner (`theme_tipping_row`).
    `theme` itself is unchanged — only the words hedge."""
    if theme.kind == THEME_NONE:
        return ""
    tipping = theme_tipping_row(theme, rows) if rows else None
    if tipping is not None:
        return _split_sentence(theme, tipping, rows)
    # "the time on offer", not "your time": the shares are over the headline's ranked shortlist
    # only, and on a short session most of the measured loss can sit in abstained corners (0064's
    # chapter 3 alone: 0.121 s ranked against 0.444 s abstained). The time on offer is what the
    # headline right above it offers (THE BASE IS THE HEADLINE'S, above) — named in its words when
    # the page lists more ranked corners than it sums (`_offer_words`).
    #
    # "ALL", NOT "MOST", AT 100 % (LOOK-9 / copy #2, QA 2026-09-26): "Most of the time on offer is
    # execution, not pace — 100% of it is …" contradicted itself in one sentence on MK_18_09.
    whole = round(theme.share, 2) >= 1.0
    share = _printed_side_share(theme, rows)   # as the cells add up (above `_printed_share`)
    base = _offer_words(rows)                  # the headline's base, named when more is listed
    if theme.kind == THEME_EXECUTION:
        if whole:
            return (f"All of {base} is in corners you have already driven at this "
                    "pace: repeat it, no new speed needed.")
        return (f"Most of {base} is execution, not pace — {share:.0%} of it is "
                "in corners you have already driven at this pace.")
    if theme.kind == THEME_PACE:
        if whole:
            return (f"All of {base} is in corners you have rarely been quick through: "
                    "it needs new speed, not repetition.")
        return (f"Most of {base} is pace, not execution — {share:.0%} of it is "
                "in corners you have rarely been quick through.")
    # SPLIT: state both halves rather than crowning the larger one — this is the honest answer
    # when no side clears THEME_SHARE, and it is a real state: D24's 0060 chapter 2 landed here, and
    # on the working set 0068's chapters 1 (59.9 % execution) and 2 (44 %), each loaded alone, land
    # here (the THEME table above coaching.THEME_SHARE, over every ranked row). Of the full
    # recordings 0068 comes closest, at 61 % execution. Its kind stays
    # execution, yet since COACHING-4 this was the form its page printed, naming C8, the corner on
    # the reach line that decides it (over its top 3 alone, not re-measured: `headline_theme`).
    return _split_sentence(theme, None, rows)


def _split_sentence(theme: Theme, tipping: Opportunity | None = None,
                    rows: list[Opportunity] | None = None) -> str:
    """The SPLIT form — both halves of the counted time — plus, when one corner on the reach line
    decides the side, that corner. The halves are the measured ones (`theme`'s own seconds), not the
    tipped ones: the hedge is about which side, not about the numbers. With `rows` the halves
    print as their cells add up (`_printed_exec_pct`)."""
    # ONE rounding, the second half 100 minus the first: a ratio of printed cells is an exact
    # fraction like 0.17 / 0.40 = 0.425, and two `:.0%` roundings printed "42% … 57%".
    first = int(f"{_printed_exec_pct(theme, rows):.0%}"[:-1])
    second = 100 - first
    out = (f"No single theme: {first}% of {_offer_words(rows)} is in corners you have "
           f"already driven at this pace, {second}% in corners you have rarely "
           "reached")
    if tipping is None:
        return out + "."
    corner_label = f"C{tipping.cid}"
    moved = _one_lap_over(tipping.evidence)
    if moved is not None and not moved.ranked:
        # Amendment (1): at the MIN_REACH_LAPS line a lap fewer takes the corner off the ranking.
        # Only with the reach switch off (SECOND_PASS_STEP_S None): with it on, a lap moved off the
        # target leaves the corner ranked (`_one_lap_over`) and it sits between the two sides.
        return out + (f" — {corner_label} sits on the line: one lap fewer at its target and it "
                      "would not count.")
    return out + f" — {corner_label} sits on the line between the two."


# ------------------------------------------------------- when the lead corner is not a lead
#
# WHY THIS EXISTS. "Start with C3" is the one sentence in the app that tells a driver which corner
# to work on FIRST, and it names one corner. Measured on both real recordings on current `main`
# (after #289 put the coaching window on the shared alignment and #300 removed the drift threshold —
# both moved these numbers), with a paired within-lap permutation test over 20,000 corner-label
# swaps, the top ranked corner is not distinguishable from the second on EITHER recording:
#
#     0060   C12 +0.330 s  vs  C4  +0.244 s    gap 0.086 s    p = 0.125
#     0062   C3  +0.148 s  vs  C12 +0.143 s    gap 0.005 s    p = 0.837
#
# — and a paired lap bootstrap hands the crown to the runner-up in 13.8 % / 46.0 % of 20,000
# resamples. Split the SAME session into its odd and its even laps and the crown changes on both.
# (The jackknife says the opposite: dropping any ONE lap never moves it, 0 of 38 and 0 of 65 — the
# crown is decided by many laps at once, so the one-lap question answers "stable" and is the wrong
# question.) The RANKING is not what is broken: 17 of the 30 ranked pairs separate at p < 0.05, and
# the top corner is separable from 8 of 11 (0060) / 7 of 11 (0062) others under a max-statistic
# family-wise correction. It is the crown alone. `studio/docs/refused-2026-09.md` §3 carries the
# whole measurement, including why a seconds INTERVAL was refused on the same data.
#
# THE TEST, and why this one: two rows are indistinguishable when the gap between their losses is
# smaller than half the smaller of their two interquartile spreads — SPREAD_MARGIN, the same
# actionability margin the per-row gate already applies to ONE row's claim, applied to the gap
# between two of them. It reads only numbers the rows already carry (no modelled interval, no new
# field, no golden leaf), and it was validated against the permutation ground truth on all 30
# ranked pairs of both D24 recordings (38 and 65 laps): 0 misses — it never stayed silent on a pair
# the permutation calls a tie — and 2 over-calls, both marginal (p = 0.039, p = 0.066). The
# alternatives measured on the same 30 pairs: 0.25x min(IQR) MISSES 6 of the ties (unsafe), and
# 1.0x min(IQR), 0.5x max(IQR) and 0.5x the pair-difference IQR each over-call 13 of 30 (blunt).
#
# SHORT SESSIONS (ADV-2, QA r4 on the working set). Half a spread has no lap-count term, and the
# uncertainty of a median does: on the 19-lap MK_18_09_26 the rule named C5 without C8 — gap
# 0.071 s, bar 0.054 s — while the same permutation test calls that lead pair a tie (p = 0.190). So
# the margin is now the WIDER of half the smaller spread and TIE_SE_K standard errors of the pair's
# difference, hypot(se_a, se_b) with se = SE_MEDIAN_K * IQR / sqrt(n); on MK's pair that is 0.082 s.
# Validated on all 22 ranked pairs of the four working-set recordings (19-62 laps, the ADVICE
# lane's pickles, 20,000 permutations each): misses 2 -> 1 (SD_19_09_26 C5 vs C2, p = 0.151, not a
# lead pair) and over-calls 4 -> 4. TIE_SE_K = 1.0 changes nothing on those pairs; 2.0 over-calls 6
# and ties SD_19_09_26's C1, which the permutation separates at p = 0.001. The SE term is capped at
# the WIDER of the two spreads, so a tie it decides still "sits closer together than your own
# lap-to-lap spread", the sentence's reason: at n = 3, 1.5 SE of a difference is 1.14x a shared
# IQR. The cap moves none of the 22 pairs. Still no interval is printed (refused-2026-09.md §3).
#
# A row built without per-lap times carries n_laps 0 and iqr 0.0 (_NO_EVIDENCE), so its margin is 0
# and it can never tie: an unmeasured summary prints exactly what it printed before.
def _median_se(ev: Evidence) -> float:
    """The standard error of a row's median time, SE_MEDIAN_K x its IQR / sqrt(its counted laps)."""
    return SE_MEDIAN_K * ev.iqr / math.sqrt(ev.n_laps) if ev.n_laps > 0 else 0.0


def _tie_margin(a: Opportunity, b: Opportunity) -> float:
    """The gap two ranked rows' losses must reach before the measurement separates them (see the
    block above): half the smaller spread, or TIE_SE_K standard errors of their difference capped at
    the wider spread, whichever is larger. 0 when either row is unmeasured."""
    ea, eb = a.evidence, b.evidence
    if ea.n_laps <= 0 or eb.n_laps <= 0:
        return 0.0
    spread = SPREAD_MARGIN * min(ea.iqr, eb.iqr)
    se = TIE_SE_K * math.hypot(_median_se(ea), _median_se(eb))
    return max(spread, min(se, max(ea.iqr, eb.iqr)))


def lead_ties(rows: list[Opportunity], lead_cid: int | None) -> list[Opportunity]:
    """The shown ranked rows whose loss the measurement cannot separate from the lead's, biggest
    first and the lead itself in front. [] when no ranked row carries `lead_cid`; a ONE-element result
    means the lead stands alone and can be named on its own."""
    ranked = sorted((r for r in rows if r.evidence.ranked), key=lambda r: -r.time_lost)
    lead = next((r for r in ranked if r.cid == lead_cid), None)
    if lead is None:
        return []
    # A tied corner under the display floor is shown nowhere (`shown_rows`), so it is not named:
    # seed 5 at 6 laps said "Start with C3 or C1: +0.01 s and +0.00 s" (review of #607). The tie
    # test itself is unchanged; only a corner that prints +0.00 s drops out of the list.
    return [lead] + [r for r in ranked if r is not lead and r.time_lost >= DISPLAY_MIN_LOST_S
                     and abs(lead.time_lost - r.time_lost) < _tie_margin(lead, r)]


# EVERY TIED CORNER IS NAMED (QA1-THEME-CLASH, REG-2 of the W1 close-out QA). The sentence named
# three and counted the rest — "Start with C1, C4, C7 or 1 more" on Sandown 3h — and the debrief
# grid shows three rows, so the fourth corner it told him to start with was on no surface of the
# page he landed on. Measured on the four working-set recordings and their nine chapters, the widest
# tie is those four corners, where "or C6" is shorter than "or 1 more"; a longer list is the honest
# length of a wider tie. The tied sentence also drops the single-lead "you have matched it on N of M
# laps" clause: that clause is per corner, and repeating it per tied corner would make the page's
# longest line longer than the theme sentence above it (the count stays on every row's "Done it?").
# The one fixed-width surface that repeats the tie, the lap card's corner row, keeps its own cap
# and counts the rest (share_card._OPP_TIE_NAMES): its names are always this sentence's first ones.


def corner_names(cids: Iterable[int]) -> str:
    """"C7", "C7 or C5", "C1, C4, C7 or C6" — every corner named, in the order given ("" for
    none). One spelling for the start-here tie, here and on the Stats note that repeats it."""
    names = [f"C{c}" for c in cids]
    return ", ".join(names[:-1]) + f" or {names[-1]}" if len(names) > 1 else "".join(names)


def _tied_lead_sentence(tied: list[Opportunity]) -> str:
    """"Start with C3 or C12: …" — the honest form of the start-here action when the corners at the
    top of the list are the same number. Called only with 2+ rows.

    Ends that PRINT the same say so once: a session whose tied corners all lose 0.01 s read
    "+0.01 s down to +0.01 s" (discovery, synthetic best-lap-first session) — the share card's
    "+0.15 s each" (`share_card.opp_loss`) is the house wording for that span."""
    names = corner_names(r.cid for r in tied)
    hi, lo = f"+{tied[0].time_lost:.2f}", f"+{tied[-1].time_lost:.2f}"
    if hi == lo:
        nums = f"at {hi} s each they"
    elif len(tied) == 2:
        nums = f"{hi} s and {lo} s"
    else:
        nums = f"{hi} s down to {lo} s"
    tail = "so either is the same call." if len(tied) == 2 else "so this cannot rank them."
    return (f"Start with {names}: {nums} sit closer together than your own lap-to-lap spread, "
            f"{tail}")


def theme_actions(theme: Theme, rows: list[Opportunity]) -> list[str]:
    """AT MOST TWO actions under the theme — the compression that makes a summary coaching.

    One is the common cause across the ranked corners (or an explicit "no single cause", because
    manufacturing one is precisely the failure this feature exists to avoid); the other names the
    corner to start with and how often the driver has already been there. Never more than two,
    whatever the session looks like.

    The start-here line names MORE THAN ONE corner when the measurement cannot tell them apart
    (`lead_ties`) — on the real recordings the top two are a tie on both, by 0.086 s and 0.005 s.

    A PACE theme under the CONSISTENCY cause states no cause line (see the block below), so that
    pairing has one action."""
    if theme.kind == THEME_NONE:
        return []
    out: list[str] = []
    # NO CAUSE LINE UNDER A PACE THEME WHEN THE CAUSE IS THE SPREAD FALLBACK (QA1-THEME-CLASH,
    # REG-2). Sandown 3h's page read "…it needs new speed, not repetition." directly above
    # "Consistency is the common thread — 100% of that time is in C1, C4, C7, C6.": the theme says
    # the time is speed he has rarely had, and the cause line tells him to repeat. CONSISTENCY is
    # the fallback that fires when no input (apex, brakes, coast, line) explains the loss, so under
    # a pace theme it names nothing to change — it only argues. The QA's alternative wording, "the
    # gap is the rare best lap, not the spread", was MEASURED and is half false: over each row's
    # counted laps, the share of its time on offer (median → best lap) that lies beyond the laps'
    # fast quartile, i.e. NOT inside their own spread, on 95694b9:
    #
    #   lap set             theme        cause              beyond the fast quartile, per row
    #   Sandown 3h (0064)   pace 100 %   consistency 100 %  C1 56 %  C4 51 %  C7 52 %  C6 51 %
    #   0064 chapter 2      pace 100 %   consistency 100 %  C7 54 %  C6 41 %
    #
    # About half of every gap is the spread. These are the only two of the 13 lap sets (four
    # recordings, nine chapters) with a pace theme; 9 are execution + consistency, which the line
    # agrees with ("repeat it"), 1 execution + braking and 2 rank nothing. So the line goes, only
    # for this pairing; the rows keep their own "consistency: middle half of laps spans …" lever,
    # and every concrete cause keeps its line under a pace theme.
    if theme.cause != REASON_NONE and theme.cause_cids:
        if not (theme.kind == THEME_PACE and theme.cause == REASON_CONSISTENCY):
            # Every corner named is on the headline's shortlist, and "that time" is its total
            # (`headline_theme`).
            corners_txt = ", ".join(f"C{c}" for c in theme.cause_cids)
            out.append(f"{_CAUSE_WORD[theme.cause]} is the common thread — "
                       f"{_printed_cause_share(theme, rows):.0%} of that time is in {corners_txt}.")
    else:
        out.append("No single cause dominates these corners — work them one at a time.")
    lead = next((r for r in rows if r.cid == theme.lead_cid and r.evidence.ranked), None)
    if lead is not None:
        tied = lead_ties(rows, theme.lead_cid)
        if len(tied) > 1:
            # The corners at the top of the list are the same number (measured: the top two are a
            # tie on BOTH real recordings). Name them rather than crown one — see `lead_ties`.
            out.append(_tied_lead_sentence(tied))
        else:
            ev = lead.evidence
            # `lead` is ranked, so it is never REACH_NEVER (see `reach_clause`).
            had = (f"you have matched it on {ev.reach_laps} of {ev.n_laps} laps"
                   if ev.reach == REACH_REPEAT else
                   # One lap can lead since #750's next-pass step: it HAS matched it.
                   f"only {ev.reach_laps} of {ev.n_laps} laps "
                   f"{'has' if ev.reach_laps == 1 else 'have'} matched it"
                   if ev.reach == REACH_RARE else "")
            out.append(f"Start with C{lead.cid}: +{lead.time_lost:.2f} s"
                       + (f", and {had}." if had else "."))
    return out[:2]


# ------------------------------------------------------- the shortlist, and the words a page prints
#
# ONE DEFINITION OF "THE SHORTLIST". Which rows a coaching surface shows, which of them carry a
# claim, and which few the headline sums used to live in the Qt module `coaching_panel`, so every
# other surface (the Stats page's reconciliation note, its STRAIGHTS start-here, the share card's
# opportunity) imported a view to learn it — and a Qt-free one (the exported HTML report) could not
# learn it at all. The rule is here now, beside the model it reads, and every surface asks it.

# L2: the time-lost cells render at 2 dp ("+{t:.2f} s"), so any loss under half a centisecond rounds
# to "+0.00 s" — an informationless "opportunity" with a live Jump button. summarize() keeps the raw
# 1e-9 ranking (used by the golden fingerprint), but the DISPLAYED opportunity lists drop rows below
# the shown resolution so no "+0.00 s" row ever appears.
DISPLAY_MIN_LOST_S = 0.005  # < this rounds to +0.00 s at 2 dp — not a shown opportunity

# The actionable SHORTLIST: the rows the Coaching page's headline sums (and the debrief's table, its
# pre-promoted focus corners and the Stats page's reconciliation quote), and the FLOOR on how many
# rows the page shows. L5-08: it is not a ceiling — the page renders as much of the ranking as its
# viewport can hold (see coaching_panel.OpportunitiesPanel._tune_rows).
PANEL_TOP_N = 3

# IA-01: the ONE scope word the coaching headline leads with. Every opportunity is a median over the
# session's clean laps — the page does not, and cannot, re-scope to the lap you have selected, so it
# says so where the number is read.
SCOPE_PREFIX = "Whole session"

# The one-word answer behind the "Done it?" cell, per REACH_* id — the glance cue that separates
# "repeat what you already did" from "find something new". A row whose reach has no word here
# (REACH_UNKNOWN: built without per-lap times) prints the em-dash instead of a count.
REACH_WORD = {
    REACH_REPEAT: "Yes",
    REACH_RARE: "Rarely",
    REACH_NEVER: "Never",
}


def shown_rows(opps: Opportunities) -> list[Opportunity]:
    """The opportunity rows worth SHOWING: those whose time_lost does not round to +0.00 s at the
    2-dp display resolution (L2, `DISPLAY_MIN_LOST_S`). Ranking/order is preserved (summarize
    already sinks the abstained rows below the ranked ones); only sub-resolution rows are dropped.
    An abstained row IS shown — with the sentence saying which evidence test it failed."""
    return [r for r in opps.rows if r.time_lost >= DISPLAY_MIN_LOST_S]


def ranked_shown(opps: Opportunities) -> list[Opportunity]:
    """The shown rows that carry a CLAIM, biggest loss first. An abstained row is displayed (with
    its reason) but must never be summed into a "time available" figure: that is the number the
    evidence gate exists to keep honest.

    Reads the row's evidence through getattr because the Stats page hands this duck-typed rows from
    a session stub; a row with no evidence at all is UNMEASURED, not gated out, so it counts (the
    same rule `_NO_EVIDENCE` encodes)."""
    return [r for r in shown_rows(opps)
            if getattr(getattr(r, "evidence", None), "ranked", True)]


def shortlist(opps: Opportunities) -> list[Opportunity]:
    """THE shortlist: the top `PANEL_TOP_N` ranked, shown rows, in rank order — what the Coaching
    headline sums, what the debrief's table shows and pre-promotes onto the focus list, and whose
    first row is the share card's "biggest opportunity". [] when nothing shown is ranked.

    The top RANKED rows, not the top rows: an abstained corner is displayed but its number is not a
    claim, so summing it into "time available" would put back exactly the noise the evidence gate
    took out. (summarize orders ranked-first, so this is normally the first `PANEL_TOP_N` rows — the
    filter matters when fewer than that are ranked.) One rule with the theme's (`shortlist_of`)."""
    return shortlist_of(opps.rows)


def shown_total(rows: Iterable[Opportunity]) -> float:
    """The sum of `rows`' losses AS PRINTED, each rounded to the cells' 2 dp first (B12): a headline
    ("0.56 s") and the rows under it (+0.26 +0.20 +0.11 = 0.57) must never disagree by a rounding
    penny — a total is an aggregate of what the reader can check by eye."""
    return sum(round(r.time_lost, 2) for r in rows)


def clean_laps_phrase(n: int) -> str:
    """"median of N clean laps" — the sample the opportunities are a median OVER, so the headline
    carries its own denominator (singular for the degenerate one-lap case)."""
    return f"median of {n} clean lap{'' if n == 1 else 's'}"


def headline(opps: Opportunities) -> str:
    """The Coaching page's one-line framing, "Whole session · 0.60 s across your top 3 corners vs
    your best lap (median of 14 clean laps)" — or "" when the page shows no rows (too few clean laps,
    or nothing above the display resolution: the empty state speaks instead).

    Phrased by COUNT (P1: "in your worst corner" for one, never "across the top 1"), with the
    BASELINE named on the face — one tab away the Stats CORNERS table prints a "Med loss" for the
    same corners against the best ANYONE did in each, a different question with a much bigger
    answer — and LED by the scope (IA-01), because the sibling Corners tab renames itself for the
    selected lap and this number does not move with it. The zero case is real: every shown corner
    can fail the evidence gate, and the honest headline then says so rather than totalling 0.00 s."""
    if not opps.enough or not shown_rows(opps):
        return ""
    rows = shortlist(opps)
    # The baseline, measured: on the D24 0060 pair the two "loss" columns sum to 1.02 s here and
    # 3.93 s on the Stats CORNERS table, and corner by corner run 1.3x to 2450x apart — not a
    # rounding question the reader can resolve by looking harder. The scope, measured: on D24 lap 6
    # a headline that named neither understated the lap's own +2.08 s as "0.21 s".
    # With nothing ranked the headline names the reason true of the rows shown (cool/level-is-level
    # review), in this order: a one-off past the step is named first, as before (§33); then every
    # row level → "no corner stands out"; else any row held back by its spread → the spread words;
    # else the rows held back for too few matched laps (some level beside them, perhaps).
    held = held_back_one_off(opps) if not rows else None
    if held is not None:
        gains = held_back_headline(held)
    elif not rows and _nothing_stands_out(opps):
        gains = NOTHING_STANDS_OUT
    elif not rows and any(r.evidence.abstain == ABSTAIN_SPREAD for r in shown_rows(opps)):
        gains = "no corner clears its own lap-to-lap spread"
    elif not rows:
        gains = FEW_LAPS_HEADLINE
    else:
        total = shown_total(rows)
        gains = (f"{total:.2f} s in your worst corner" if len(rows) == 1
                 else f"{total:.2f} s across your top {len(rows)} corners")
        sized = any(getattr(r.evidence, "one_off_s", 0.0) > 0.0 for r in rows)
        gains += f" {SIZED_LOSS_BASELINE if sized else LOSS_BASELINE}"
    return f"{SCOPE_PREFIX} · {gains} ({clean_laps_phrase(opps.n_laps)})"


def widest_headline() -> str:
    """The headline's widest form — its top-3 total — whose width the page's strip keeps whatever
    form today's headline takes. Each "0" stands for a digit the strip measures at its font's
    widest (`coaching_panel._HeadlineLabel`): the total's and the clean-lap count's, which takes
    three, so every session of up to 999 clean laps reserves one width.

    THE ONE EXCEPTION, kept on purpose: the total reserves one digit before the point. A top-3
    total of 10 s or more beside a three-digit count measures 498.9 px against the 491.6 reserved,
    so that session's strip asks for more and its column widens (to about 515 px at 1280x800)
    rather than clipping the words. The floor is a floor, never a cut.

    The docked lap column opens at the widest of its pages' minimum widths, and this strip's was
    its text's: when the demo's headline went from "0.43 s across your top 3 corners" to "0.36 s
    in your worst corner" (cool/coaching-ranks-past-the-step) the column fell from 498 to 468 px
    at 1280x800 and the Corners page's Quickest passes lost its strip. A Coaching wording must not
    move another page — nor may the session's lap count: through 0.31.0 the reserve printed the
    session's own count, so a session of 20 to 99 clean laps opened the column at up to 501 px and
    one of 100 or more at up to 508, beside 498 under 20 (tests/test_lap_column_width.py)."""
    return (f"{SCOPE_PREFIX} · 0.00 s across your top {PANEL_TOP_N} corners {LOSS_BASELINE} "
            "(median of 000 clean laps)")


def theme_lines(opps: Opportunities) -> tuple[str, list[str]]:
    """(the theme sentence, its at most two actions) — "" and [] when nothing is ranked. The second
    action is the "Start with C1: +0.36 s, and you have matched it on 6 of 14 laps" line. The rows
    ride along so a side one corner on the reach line decides is not stated as a side
    (COACHING-4, `theme_tipping_row`)."""
    theme_obj = getattr(opps, "theme", None) or _NO_THEME
    rows = list(opps.rows)
    if theme_obj.kind == THEME_NONE:
        return no_focus_sentence(opps), []
    return theme_sentence(theme_obj, rows), theme_actions(theme_obj, rows)


def lost_text(opp: Opportunity) -> str:
    """The "Time lost" cell: "+0.36 s" (2 dp — the resolution `DISPLAY_MIN_LOST_S` is set by)."""
    return f"+{opp.time_lost:.2f} s"


def done_it_text(opp: Opportunity) -> str:
    """The "Done it?" cell: "6 of 14 laps" — how many of the laps counted at this corner already
    matched or beat the best lap's time through it, as a COUNT over its denominator (LOOK-9: the
    word it replaced flipped at one lap). The em-dash for an unmeasured row; `DONE_IT_LEVEL` for a
    level row (`ABSTAIN_LEVEL`).

    WHY NOT A COUNT ON A LEVEL ROW (cool/level-is-level). Its typical pass is already level with the
    best lap's, so which passes beat that one to the millisecond is timing noise: on a 5-lap
    synthetic session C4 read "1 of 5 laps" beside Corners ▸ Quickest passes' "Level with 3 more
    laps" for the same pass. A count of laps within the step was no cure: it is measured from the
    best lap's pass, Quickest's from the quickest pass, and on the demo they read 11 and 6 at C7.
    Quickest passes lists the laps level with the quickest pass; this cell says the row is level."""
    ev = opp.evidence
    if ev.abstain == ABSTAIN_LEVEL:
        return DONE_IT_LEVEL
    return f"{ev.reach_laps} of {plural(ev.n_laps, 'lap')}" if ev.reach in REACH_WORD else DASH


# The "Done it?" cell of a level row, and its hover (`done_it_text`; `coaching_panel._reach_cell`).
DONE_IT_LEVEL = "level"
DONE_IT_LEVEL_TIP = (f"Your {stats_service.TYPICAL_PASS} here is already level with your best lap's "
                     f"(within {LOSS_STEP_S:.2f} s), so which laps beat that one pass to the "
                     "millisecond is timing noise, not a count of what you have done. Corners ▸ "
                     "Quickest passes lists the laps level with your quickest pass.")


def reason_text(opp: Opportunity, directions: dict | None = None, unit: str | None = None,
                reach: bool = True) -> str:
    """The "How to find it" cell: the row's `reason_sentence` (apex deficit in `unit`) and, under a
    RANKED row whose laps separate one, the measured braking-direction line from `directions`
    (cid -> BrakeDirection; {} or None leaves it off, as the debrief does). An abstained row is its
    abstain sentence alone: a row that has just declined a claim does not grow a lever under it.
    `reach` False leaves off the "N of M laps" clause, for a surface printing `done_it_text` beside
    it (QA JOURNEY-8)."""
    sentence = reason_sentence(opp, unit, reach=reach)
    if not opp.evidence.ranked:
        return sentence
    line = brake_direction_line((directions or {}).get(opp.cid))
    return f"{sentence}\n{line}" if line else sentence


@dataclass(frozen=True)
class RowText:
    """One Coaching row as a page prints it — every string, no widget."""

    cid: int
    corner: str      # "C1"
    lost: str        # "+0.36 s"
    done_it: str     # "6 of 14 laps", or "—" for an unmeasured row
    reason: str      # the "How to find it" text (`reason_text`), possibly two lines
    ranked: bool     # False: an abstained row — shown muted, its number is not a claim


@dataclass(frozen=True)
class PageText:
    """Everything a surface needs to print the Coaching page's answer, in the page's own words:
    the headline, the theme and its actions ("Start with …"), the shortlist the headline sums, and
    every shown row. `headline` "" (and both row tuples empty) when the page shows its empty state."""

    headline: str
    theme: str
    actions: tuple[str, ...]
    shortlist: tuple[RowText, ...]
    rows: tuple[RowText, ...]


def row_text(opp: Opportunity, directions: dict | None = None, unit: str | None = None,
             reach: bool = False) -> RowText:
    """`opp` as the Coaching table prints it (see `RowText`); `reach` as in `reason_text`."""
    return RowText(cid=int(opp.cid), corner=f"C{opp.cid}", lost=lost_text(opp),
                   done_it=done_it_text(opp),
                   reason=reason_text(opp, directions, unit, reach=reach),
                   ranked=bool(opp.evidence.ranked))


def page_text(opps: Opportunities, directions: dict | None = None, unit: str | None = None,
              *, reach: bool = False) -> PageText:
    """The Coaching page's text in one call — for a surface with no widget (the exported report).
    `directions` is `Session.coaching_brake_direction()` (None leaves the braking lines off, as the
    debrief does), `unit` the speed unit; `reach` True puts the "N of M laps" clause back into each
    reason, for a surface that does not print `done_it` beside it. The strings are the ones the
    page's own widgets are filled from, so the two cannot drift."""
    theme, actions = theme_lines(opps)
    shown = shown_rows(opps) if opps.enough else []
    return PageText(headline=headline(opps), theme=theme, actions=tuple(actions),
                    shortlist=tuple(row_text(r, directions, unit, reach)
                                    for r in (shortlist(opps) if shown else [])),
                    rows=tuple(row_text(r, directions, unit, reach) for r in shown))


# ---- the page's own words that `page_text` does not carry: its empty state, what its columns
# mean, its scope, and the braking line's caveat. They lived in `coaching_panel` as tooltips and
# empty-state copy; a surface with no hover (the exported report) prints them as notes, so they
# live here, beside the rows they explain, and the panel reads them from here (byte for byte).

def _lap_account(session) -> tuple[int | None, int]:
    """(valid laps, how many of them had a GPS dropout) off `session` — the two counts the lap
    table itself shows — or (None, 0) for a caller with no session / a double with no lap account,
    which keeps the count-only copy."""
    valid = getattr(session, "valid_lap_ids", None)
    if not callable(valid):
        return None, 0
    dropout = getattr(session, "dropout_lap_ids", None)
    return (len(cast("Sized", valid())),
            (len(cast("Sized", dropout())) if callable(dropout) else 0))


# The one empty state whose remedy is driving more laps — the share card keys its own "drive a few
# more" line on it (`share_card.no_opportunity_line`), so no other state is told to drive more.
FEW_LAPS_TITLE = "Not enough clean laps yet."


def empty_state_copy(opps: Opportunities, session=None) -> tuple[str, str]:
    """(title, body) for the two no-table cases — too few clean laps, or nothing losing time.

    U2 — THE REASON IS WHAT REMOVED THE LAPS, NOT ALWAYS THE DRIVER. `opps.n_laps` alone cannot
    tell three different sessions apart, and the copy used to tell all three to "drive a few more
    laps". Measured in the real window on hero6.mp4 and hero8.mp4: zero valid laps, and every other
    panel on the frame said data_quality's "No complete laps in this recording." with its GPS-lock /
    drag-the-line body while this page alone blamed the driving. So `session`'s lap account picks:
      * no valid lap at all — data_quality's one no-laps state, word for word;
      * enough valid laps but GPS dropouts took them under the minimum — the GPS, named with the
        lap table's own total (constructed only: no D24 recording has a dropout lap);
      * too few valid laps — the count is the reason, so "drive more" stays, and any dropout among
        them is named so this page's count reconciles with the rows the lap table lists.

    ONE AUTHOR FOR EVERY SURFACE, and this function is what makes that true rather than intended.
    The panel and the retired modal once said the same fact in two sentences, and only the modal's
    carried the NEXT ACTION (QA D2-08); the exported report's COACHING section prints this too.

    The split is the app's empty-state copy contract: title = WHAT HAPPENED, body = WHY then WHAT
    NEXT (see widgets.EmptyState)."""
    if not opps.enough:
        valid, dropouts = _lap_account(session)
        if valid == 0:
            return data_quality.NO_LAPS_HEADLINE, data_quality.no_laps_body_for(session)
        needs = (f"Coaching needs {MIN_LAPS} clean laps (valid; {data_quality.CLEAN_LAP_TERMS}); "
                 f"this session has {opps.n_laps}")
        # (dropouts > 0 only with a lap account: `valid` is then a count.)
        lost = (f"{dropouts} of its {plural(valid, 'lap')} had a GPS dropout"
                if dropouts and valid is not None
                else "")
        if lost and valid is not None and valid >= MIN_LAPS:
            return ("Not enough clean laps.",
                    f"{needs}: {lost} (flagged in the Laps tab), which leaves too few to compare "
                    "corner by corner. You drove the laps — the GPS lost its fix during them.")
        # The remedy is the NEXT session: this copy once ended "…and reload", and reloading the
        # same recording finds the same laps.
        return (FEW_LAPS_TITLE,
                f"{needs}{f' ({lost})' if lost else ''}. Drive a few more laps in your next "
                "session.")
    return ("No corner is losing time.",
            "Your typical lap matches your best lap all the way round — your best-lap pace is "
            "consistent. Nice driving.")


# VIEW-9 (QA 2026-09-25): on MK_18_09 C5 read +0.13 s lost beside "net −0.01 s" and C8 +0.06
# beside +0.19, so the header says whose number it is. Since COACHING-2 the bars are medians over
# the laps, not the typical lap's clock, and there is no net: a sum of three medians is no lap's.
PHASE_HEADER = "Median Δt"
# What each column header means — the panel's header hovers, the report's column notes. Keyed by the
# header TEXT so every table that prints a column shares its one definition.
COLUMN_TIPS = {
    "Corner": "The corner's number in track order, with an arrow for its direction — "
              "anticlockwise is a left-hander, clockwise a right.",
    # Names the TYPICAL pass, the words of the level row and the report's totals note: one lap's
    # own gap at a corner is the Corners tab's, and can sit past the step where this one does not.
    "Time lost": f"Your {stats_service.TYPICAL_PASS}: the median time lost through this corner "
                 "over your clean laps, versus your own best lap's same corner (seconds). One lap's "
                 "own gap is on the Corners tab. A lap counts at a corner only where it was "
                 "matched to your best lap's line on track at the corner's entry and exit. A "
                 "corner only your best lap reached is measured to your second-quickest pass "
                 "there instead.",
    "Done it?": "How many of your clean laps already matched or beat your best lap's time "
                "through this corner, out of the laps matched on track there. Many of them — "
                "repeat what you have already driven. Few — this is pace you have not "
                "established yet, and it needs something new. \"level\": your typical pass is "
                "already level with your best lap's there, so no count is given.",
    PHASE_HEADER: "Where in the corner your laps are faster/slower than your best lap: per third, "
                  "the MEDIAN Δt over your clean laps matched on track there (seconds). Each third "
                  "is its own median, so the three need not add up to the row's Time lost, and "
                  "can differ from it in sign.",
    # The cell's second line is `brake_direction_line` (the estimated "Brake ~N m later" line it
    # replaced was retired in L7, coaching_panel._reason_cell); this said ESTIMATED until W8.
    # `reason_text` adds it under a RANKED row only, and the debrief never shows it: see
    # `column_tip`.
    "How to find it": "The dominant MEASURED reason this corner is losing time, with its numbers — "
                      "plus, under a ranked row whose laps separate one, the MEASURED "
                      "braking-direction line: which way braking went with quicker passes here, "
                      "over how many laps.",
}
# The debrief's "How to find it": its rows carry the reason alone (no braking-direction line until
# the debrief ends, coaching_panel.OpportunitiesPanel.set_debrief), so its hover promises none.
REASON_TIP_DEBRIEF = "The dominant MEASURED reason this corner is losing time, with its numbers."


def column_tip(label: str, *, debrief: bool = False) -> str:
    """The hover of the column headed `label` ("" for none): `COLUMN_TIPS`, except the debrief's
    "How to find it", whose cells never print the braking-direction line (`REASON_TIP_DEBRIEF`)."""
    if debrief and label == "How to find it":
        return REASON_TIP_DEBRIEF
    return COLUMN_TIPS.get(label, "")


def scope_note(*, page: bool = True, n: int = PANEL_TOP_N) -> str:
    """What the rows are a statistic OVER and what the headline total counts (IA-01): the page's
    words (`page`, the headline strip's hover, which also says the rows do not follow the selected
    lap), or the report's, which has no lap to select and prints the rows above this note.

    `n` is the shortlist the headline sums (`len(shortlist(opps))`), counted in the headline's own
    words: "your top 3 corners", "your worst corner", and with none ranked the headline's "no corner
    clears its own lap-to-lap spread" — this sentence said "your top 3" over a headline reading
    "top 2", and described a total on a page that printed none. At n = PANEL_TOP_N it is the
    sentence the panel always printed, byte for byte."""
    selection = (" — these rows do NOT follow the lap you select; the Corners tab is the per-lap "
                 "view." if page else ".")
    where = "below" if page else "above"
    if n <= 0:
        # Not "every corner is listed": a corner under DISPLAY_MIN_LOST_S is never a row (0.29.0 QA).
        total = ("No corner is ranked, so there is no total; the reason each corner is not ranked "
                 f"is on its row {where}.")
    else:
        what = "your worst corner that" if n == 1 else f"your top {n} corners that"
        total = (f"The total is {what} cleared the evidence gate; corners that did not are "
                 f"listed {where} with the reason.")
    return ("The biggest realistic time gains vs your own best lap, across the WHOLE session "
            f"(the median over your clean laps: {data_quality.CLEAN_LAP_TERMS}){selection} {total}")


def totals_pointer(top_total: float, n: int, ideal_gap: str, *, corners_note: bool) -> str:
    """The report's last COACHING note: why its headline total and IDEAL LAP's gap, both "vs your
    best", are not one quantity (review of #592). The headline's `top_total` over its `n` corners is
    how far the typical pass sits from the best lap's — time ABOVE the best lap — while the ideal
    lap's gap (`ideal_gap`, the figure IDEAL LAP prints, e.g. "0.32 s") is time UNDER it. Built from
    the two printed figures only; `corners_note` adds the pointer to the CORNERS reconciliation,
    when the page prints it. Report only: the app shows the two on different tabs."""
    through = "this corner" if n == 1 else f"these {plural(n, 'corner')}"
    tail = ("; the note under CORNERS ties the two together." if corners_note else ".")
    return (f"{top_total:.2f} s is how far your {stats_service.TYPICAL_PASS} through "
            + through + " sits from your "
            f"best lap's — it is not time under your best lap. Time under your best lap is the "
            f"ideal lap's {ideal_gap} (IDEAL LAP below){tail}")


def medians_note(*, bars: bool = True) -> str:
    """The sentence that names the reasons' statistic: medians over the clean laps (COACHING-2: no
    single lap is named any more). `bars` False for a surface without the Entry·Apex·Exit bars."""
    if bars:
        return "The reasons and the Entry·Apex·Exit bars are medians over your clean laps."
    return "The reasons are medians over your clean laps."


# What a braking-direction line (`brake_direction_line`) does NOT say, after its subject: the
# panel's hover prints "It " + this, the report "The braking line under C1 " + this (L7).
BRAKE_DIRECTION_CAVEAT = ("says which way, not how far: no braking distance measured here holds "
                          "up, so none is given.")

# The Stats CORNERS reconciliation's last two sentences: the ideal lap's gap, then the rule that
# ties three per-corner answers together (CORNERS' Med loss, Coaching's Time lost, the ideal).
BASELINES_SENTENCE = "Different baselines, different questions — not three estimates of one."


def ideal_gap_s(session) -> PrintedGap | None:
    """best lap − ideal total as the difference of the two PRINTED times (`printed_gap_ms`, so
    `Session.ideal_gap` of the best lap: what the Stats tile, the report, the card and the hero at
    the best lap's flag print), or None when either half is missing (the honesty rule: no number
    rather than a 0.00 that reads as a measurement) — or when ONE lap won every segment
    (`ideal_donor_lap_id`), the gate every other ideal-lap surface already reads (the IDEAL LAP
    group, the card's Δ, the Stats tile). The ideal is then that lap, so the gap is 0.00 by
    construction: a one-lap synthetic session printed "Your ideal lap is 0.00 s under your best."
    in Stats ▸ CORNERS and the report's CORNERS note, beside an IDEAL LAP section that was hidden."""
    ideal_fn = getattr(session, "ideal_total", None)
    best_fn = getattr(session, "best_lap_id", None)
    time_fn = getattr(session, "lap_time", None)
    if ideal_fn is None or best_fn is None or time_fn is None:
        return None
    donor_fn = getattr(session, "ideal_donor_lap_id", None)
    if donor_fn is not None and donor_fn() is not None:
        return None
    ideal = ideal_fn()
    best_id = best_fn()
    if ideal is None or best_id is None:
        return None
    best = time_fn(best_id)
    return None if best is None else PrintedGap.of_ms(printed_gap_ms(float(best), float(ideal)))


def ideal_gap_sentence(gap: float) -> str:
    """"Your ideal lap is 0.32 s under your best." — the reconciliation's ideal clause. A
    `PrintedGap` (`ideal_gap_s`) prints by `ms_text`: 0.895 reads 0.90, not `%.2f`'s 0.89."""
    return f"Your ideal lap is {fmt_unsigned(gap)} s under your best."


def corners_reconciliation(opps: Opportunities | None, left_out: int, *, page: bool = True) -> str:
    """The Stats CORNERS note's Coaching sentence — what the Coaching answer totals over the SAME
    corners against your best lap, every row accounted for — or "" when nothing is ranked.
    `left_out` is how many lap × corner times the CORNERS table left out (interpolated). `page`
    False names the exported report's COACHING section instead of the tab.

    ONE WAY OF SUMMING, AND EVERY ROW ACCOUNTED FOR (LOOK-3, QA 2026-09-26). This read "totals
    0.29 s, 0.28 s of it in its top 3" on MK_18_09: 0.29 was the raw 0.286 and 0.28 the rounded
    rows, the same three corners — while the Coaching tab measured 1.07 s across all 11 it lists,
    8 of them not ranked. Every figure is a sum of the 2-dp values the Coaching rows print, the rule
    its own headline sums by (B12), and the not-ranked rows are counted rather than silently left
    out of "the SAME corners". Since #339 Coaching counts a cell only where the lap AND the best lap
    matched that corner on track — the rule CORNERS counts by — so when that table left some out,
    the sentence says Coaching did too."""
    rows = ranked_shown(opps) if opps is not None and getattr(opps, "enough", False) else []
    if not rows or opps is None:
        return ""
    top = shortlist(opps)
    same = ", leaving out the same interpolated times" if left_out else ""
    more = rows[len(top):]
    unranked = [r for r in shown_rows(opps) if not any(r is x for x in rows)]

    def shown_sum(rs) -> str:
        return f"{shown_total(rs):.2f} s"

    # A ranked row sized to its second-quickest pass (`Evidence.one_off_s`) is not measured from the
    # best lap: name the baseline the headline names then ("vs best passes", 0.30.0 release QA).
    sized = any(getattr(getattr(r, "evidence", None), "one_off_s", 0.0) > 0.0 for r in rows)
    coach = ("The Coaching tab" if page else "The COACHING section above") + (
        f" measures the SAME corners against your best {'passes' if sized else 'lap'}{same}: "
        f"its headline totals {shown_sum(top)} over {plural(len(top), 'corner')}")
    if more:
        coach += (f", {len(more)} more ranked "
                  f"{'corner adds' if len(more) == 1 else 'corners add'} "
                  f"{shown_sum(more)}")
    if unranked:
        coach += (f"; {len(unranked)} more {'is' if len(unranked) == 1 else 'are'} "
                  f"listed there but not ranked ({shown_sum(unranked)})")
    return coach + "."
