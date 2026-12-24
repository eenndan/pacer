"""THE IDEAL LAP'S MEASURED TABLE IS A PUBLISHED NUMBER, AND THIS IS WHAT CHECKS IT.

WHY THIS FILE EXISTS. `corner_model.IdealSample` carries a measured table — the ideal lap over
random subsets of the owner's working-set recordings (T16b; the D24-era table it replaced is kept
beneath it as the record) — and a dozen other surfaces quote a figure out of it: the
README, both Stats tooltips, the hero chip, two Library header hovers, `Session.ideal_total`, the
laps.csv writer, the landing page and its screenshot. #228 moved the app's ideal on D24's three
chapters by +0.218 s and every one of those numbers became false in the same instant. Nothing went
red. The D24 golden gate SAW the value move — it fingerprints `theoretical_best` — and had no way
to know that eighteen files quoted it. After #300 warped every lap it happened again: both D24
`all` cells moved (66.781 → 66.709, 67.831 → 67.403). Check 5 below catches that, but only when
someone runs it against the footage, and the text checks had no way to see the move.

WHAT CAN BE CHECKED WITHOUT FOOTAGE, AND WHAT CANNOT:

  1. THE TABLE IS INTERNALLY CONSISTENT. Every row falls monotonically across its rungs, which is
     the claim the shipping tooltips make in prose ("it keeps falling — there is no floor it
     settles on"); and the rate column is RECOMPUTED from the row's own two endpoint cells, so a
     reader can check it with a calculator and nobody can quietly change what it means.
  2. EVERY RATE QUOTED IN THE TREE IS ONE THE TABLE PUBLISHES. The family is enumerated BY
     SEARCH, not by a list a later edit can fall off: every tracked file whose prose says "per
     doubling of lap count" is scanned. The standing lesson in this repo is that sweeps miss
     whole surface families — a guard with the family hard-coded would miss the twelfth surface
     exactly the way the sweep did.
  3. EVERY "X s OVER 5 LAPS, Y s OVER N" PAIR IS A ROW'S OWN TWO CELLS, found by search.
  4. EVERY GAP QUOTED IN THE TREE IS ONE THE DOCSTRING PUBLISHES — "−G s at 5 laps",
     "G s gap over 62", "G s on D24 one chapter and G s on three", the screenshot alt text's
     "1:SS.mmm theoretical best over N laps, −G s on the table" — found by search, and read
     against the current table or the record by the lap count it names.
     A figure off the RECORD is dated wherever a reader meets it (a public doc may still describe
     the D24 screenshots in D24's numbers), and an in-app string may not quote it at all.
     Checks 1-4 read text — no Qt, no pacer, no numpy — and run in CI. They prove that every
     surface agrees with the TABLE. They cannot prove that the table agrees with the APP, and
     they cannot see a screenshot's pixels: an alt text that matches the table beside a PNG
     that does not is invisible to them (regenerate with studio/dev/media_capture.py).
  5. THE TABLE IS STILL TRUE OF THE APP. It needs recordings CI does not have: by default every
     row's own chapter files (`ROW_RECORDINGS`) on the Desktop, or the one comma-separated chapter
     list `PACER_IDEAL_TABLE_MP4` names. Without them this check is reported SKIPPED by name — it
     is its own CTest registration, `footage.<name>`, and not part of this file's ordinary run or
     count (tests/_footage.py). The check finds each row by its recording's chapter files,
     asserts the `all` cell IS `Session.ideal_total()` to the millisecond, and then RE-RUNS THE
     TABLE'S STATED METHOD
     (20,000 random subsets per rung, partition held) over the app's own per-lap segment matrix.
     Every rung cell must come out within Monte-Carlo error. So must the prose figures the
     docstring publishes beside the row: the best lap's own rate, and on the primary recording
     the gap at both ends, the per-doubling decrements and its first chapter's gap. The recording
     is loaded AS THE APP OPENS IT on a fresh library — `Session.load`, then the start line saved
     beside it — because that is the number the app prints. When it fails, even on a table it
     cannot read, it prints the re-measured row in the table's own syntax.

AND A CONTROL ON CHECK 5'S STAND-IN, which does run in CI. Re-measuring the table means re-running
the ideal lap over random subsets, which the app never computes — so check 5 carries a STAND-IN for
`CornerModel.segment_bests`' masking rule, and a stand-in that has drifted from the rule re-measures
nothing. It had drifted: #339 gave the model a second mask (a cell may donate only where it is
admitted AND resolved), fixed the twin stand-in in `test_measured_figures._recombination`, and this
file kept masking on `admitted` alone (H9). `test_the_stand_in_masks_as_the_app_does` drives the
REAL rule on `_synthetic`'s drift fixtures and ships deliberately-wrong shapes it has to classify.
It is the only check in this file that imports numpy and pacer.

‡ ROWS. A row not re-measured against the current app carries a ‡ and the docstring must say
what it means. #319 marked the Sandown and SD_30_08 rows because their footage was believed to be
elsewhere; it was on the same machine, and T13 re-measured all three. The SD_30_08 row turned out
not to measure laps at all: 12.862 s over 25 "laps" was 25 pieces of 13 s cut from a 46 s lap by
the loader's start line, which `load._fit_start_line` no longer chooses.

Run:  python tests/test_ideal_sample_table.py
      python tests/test_ideal_sample_table.py --footage test_the_table_still_matches_the_app
          (every row, on the Desktop working set; or through CTest: `pixi run test-footage`)
      PACER_IDEAL_TABLE_MP4="$D/GX010064.MP4,$D/GX020064.MP4,$D/GX030064.MP4" \\
          python tests/test_ideal_sample_table.py --footage test_the_table_still_matches_the_app
          (D="$HOME/Desktop/Sandown 3h 2026"; one recording only — how a new row is measured)
"""

from __future__ import annotations

import math
import os
import re
import subprocess
import sys

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_SOURCE = os.path.join(_REPO, "studio", "corner_model.py")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _footage  # noqa: E402  (stdlib only: checks 1-4 still import no Qt, pacer or numpy)

# The rung columns of the published table, in order. The first is the one every rate is measured
# FROM; "all" is the whole recording and carries its own lap count.
_RUNGS = (5, 10, 20, 40)

# WHICH RECORDING EACH ROW IS: (folder under ~/Desktop, the chapter files, in order). T16b re-based
# the table on the owner's Desktop working set (2026-09-23) after D24 and Sandown_09_05_2026 left
# the machine. The footage check finds its row HERE, by the chapter files it was pointed at — not
# by lap count, which two recordings can share (Sandown chapter 1 and SD_30_08 both once counted
# 23) — so a recording that is not a row is named as such, and one that is gets its own row.
# tests/test_measured_figures.py reads this too, to decide whether the table needs a stale mark.
ROW_RECORDINGS = {
    "Sandown 3h 1 chapter": ("Sandown 3h 2026", ("GX010064.MP4",)),
    "Sandown 3h 3 chapters": ("Sandown 3h 2026", ("GX010064.MP4", "GX020064.MP4", "GX030064.MP4")),
    "SD_19_09 2 chapters": ("SD_19_09_26", ("GX010068.MP4", "GX020068.MP4")),
    "SD_30_08 2 chapters": ("SD_30_08_26", ("GX010065.MP4", "GX020065.MP4")),
    "MK_18_09 2 chapters": ("MK_18_09_26", ("GX010067.MP4", "GX020067.MP4")),
}
# The rows the docstring's prose measures the sample effect on: the primary recording whole, and
# its first chapter alone — the same driving at two lap counts.
_PRIMARY, _PRIMARY_ONE = "Sandown 3h 3 chapters", "Sandown 3h 1 chapter"

# The mark a row carries while it has NOT been re-measured against the current app.
_UNVERIFIED = "‡"


class Row:
    """One parsed table row: the rung cells (None where the recording is too short), the `all`
    cell with its lap count, the rate the table publishes for it, and whether it carries the ‡
    that says it was not re-measured against the current app."""

    def __init__(self, name: str, cells: list[float | None], all_s: float, all_n: int, rate: float,
                 verified: bool = True):
        self.name, self.cells, self.all_s, self.all_n, self.rate = name, cells, all_s, all_n, rate
        self.verified = verified

    @property
    def measured_rate(self) -> float:
        """The rate the row's own two ends imply — the table's stated definition, recomputed."""
        return (self.cells[0] - self.all_s) / math.log2(self.all_n / _RUNGS[0])

    def __repr__(self) -> str:
        mark = "" if self.verified else f" {_UNVERIFIED}"
        return f"<{self.name}{mark} {self.cells} all={self.all_s} ({self.all_n}) rate={self.rate}>"


def _source_text() -> str:
    return open(_SOURCE, encoding="utf-8").read()


# IdealSample's docstring holds TWO tables since T16b. Above this heading, the table the app is
# held to: measured on the working set, re-measured by the footage check below. From it on, the
# D24-era table it replaced, kept as the record — its recordings are no longer on this machine, so
# it carries #344's stale mark and every row a ‡. Every parser below reads ONE of the two halves,
# so a figure is always checked against the table it came from.
_RECORD_HEADING = "THE RECORD THIS TABLE REPLACES"


def _docstring_halves() -> tuple[str, str]:
    """(the current half, the record half) of IdealSample's docstring, raw. Reads the FILE, not
    the imported docstring, so the text checks cost no numpy/Qt import and see what a reader sees."""
    text = _source_text()
    start = text.index('"""', text.index("class IdealSample"))
    doc = text[start + 3:text.index('"""', start + 3)]
    assert doc.count(_RECORD_HEADING) == 1, (
        f"IdealSample must hold its record under exactly one {_RECORD_HEADING!r} heading")
    i = doc.index(_RECORD_HEADING)
    return doc[:i], doc[i:]


def _flat(text: str) -> str:
    """Every newline-and-indent collapsed to one space, so a published figure wrapped across two
    docstring lines is still one phrase to the regexes below."""
    return re.sub(r"\n\s*", " ", text)


def _current_flat() -> str:
    return _flat(_docstring_halves()[0])


def _record_flat() -> str:
    return _flat(_docstring_halves()[1])


def _parse_rows(text: str) -> list[Row]:
    out: list[Row] = []
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("|") or line.startswith("|--") or "recording" in line:
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if len(cells) != len(_RUNGS) + 3:          # name + rungs + all + rate
            continue
        verified = _UNVERIFIED not in cells[0]
        name = cells[0].replace(_UNVERIFIED, "").strip()
        rungs: list[float | None] = [None if c == "—" else float(c) for c in cells[1:1 + len(_RUNGS)]]
        m = re.fullmatch(r"([\d.]+) \((\d+)\)", cells[-2])
        assert m, f"the `all` cell must read `<seconds> (<laps>)`, got {cells[-2]!r}"
        rate = re.fullmatch(r"([\d.]+) s", cells[-1])
        assert rate, f"the rate cell must read `<seconds> s`, got {cells[-1]!r}"
        out.append(Row(name, rungs, float(m.group(1)), int(m.group(2)), float(rate.group(1)),
                       verified))
    return out


def _rows() -> list[Row]:
    """The CURRENT table: one row per `ROW_RECORDINGS` entry, in that order."""
    out = _parse_rows(_docstring_halves()[0])
    assert [r.name for r in out] == list(ROW_RECORDINGS), (
        f"the table's rows are {[r.name for r in out]}; ROW_RECORDINGS names "
        f"{list(ROW_RECORDINGS)} — each row is one recording, and the check finds it there")
    if not all(r.verified for r in out):
        # A mark nobody explains is a mark nobody reads.
        assert f"{_UNVERIFIED} ROWS ARE NOT RE-MEASURED" in _current_flat(), (
            f"the table marks rows {_UNVERIFIED} but IdealSample no longer says what that means")
    return out


def _record_rows() -> list[Row]:
    """The D24-era table T16b replaced: five rows, every one ‡, because none of them is what the
    app computes today and three of the five recordings are no longer on this machine."""
    out = _parse_rows(_docstring_halves()[1])
    assert len(out) == 5, f"expected the record's five rows, parsed {out!r}"
    assert not any(r.verified for r in out), f"every row of the record must carry {_UNVERIFIED}: {out!r}"
    assert f"{_UNVERIFIED} ROWS ARE NOT RE-MEASURED" in _record_flat(), (
        f"the record marks its rows {_UNVERIFIED} but no longer says what that means")
    names = {r.all_n for r in _rows()} & {r.all_n for r in out}
    assert not names, (f"a current row and a record row both count {sorted(names)} laps, so a quote "
                       f"of '… over N laps' cannot say which table it is from")
    return out


def _row(name: str) -> Row:
    return next(r for r in _rows() if r.name == name)


def _record_row(name: str) -> Row:
    return next(r for r in _record_rows() if r.name == name)


def test_the_table_only_ever_falls():
    """THE CLAIM EVERY IDEAL-LAP TOOLTIP MAKES, checked against the table it is drawn from: the
    ideal falls with every rung and keeps falling to the whole recording. If a future
    re-measurement ever shows a plateau, the copy has to change, and this fails first.

    Also the sample itself: the `all` column must hold MORE laps than the last quoted rung, or the
    final drop is being read off a rung the recording never reached. The record is held to the
    same arithmetic: it is what the table said, and a record that no longer adds up is not one."""
    for row in _rows() + _record_rows():
        quoted = [(n, v) for n, v in zip(_RUNGS, row.cells, strict=True) if v is not None]
        assert quoted[0][0] == _RUNGS[0], row
        for (n_a, a), (n_b, b) in zip(quoted, quoted[1:], strict=False):
            assert b < a, f"{row.name}: {n_b} laps ({b}) is not below {n_a} laps ({a})"
        last_n, last_v = quoted[-1]
        assert row.all_s < last_v, (
            f"{row.name}: the whole recording ({row.all_s}) is not below its last rung ({last_v})")
        assert row.all_n > last_n, (
            f"{row.name}: `all` is {row.all_n} laps, not more than the {last_n}-lap rung")
    print("test_the_table_only_ever_falls OK")


def test_the_rate_column_is_the_row_s_own_arithmetic():
    """THE RATE COLUMN IS RECOMPUTABLE, which is the difference between a published measurement
    and a published assertion. The table states its definition — (5-lap cell − `all` cell) ÷
    log2(laps ÷ 5) — and this is that sum, done again.

    It is also the check that pins the DEFINITION. The column used to be the last rung alone
    (20 → 21 laps on three of these rows), and nothing said so, so a reader could not tell the two
    apart and a later editor could swap them back without anybody noticing."""
    for row in _rows() + _record_rows():
        assert abs(row.measured_rate - row.rate) <= 0.001, (
            f"{row.name}: the table publishes {row.rate:.3f} s per doubling, its own cells give "
            f"{row.measured_rate:.3f} — ({row.cells[0]} − {row.all_s}) / log2({row.all_n}/5)")
    print("test_the_rate_column_is_the_row_s_own_arithmetic OK")


def _tracked_files() -> list[str]:
    """Every tracked text file, from git — the scan's enumeration. `git ls-files` rather than a
    hand-kept list, for the same reason the scan exists at all."""
    out = subprocess.run(["git", "-C", _REPO, "ls-files"], capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    keep = (".py", ".md", ".html", ".txt", ".json", ".toml", ".cmake", "CMakeLists.txt")
    return [f for f in out.stdout.split() if f.endswith(keep)]


def _scanned_texts():
    """(path, flattened text) for every tracked file a quotation could live in. Skips this file
    (it prints the numbers it is checking) and CHANGELOG.md, whose released sections record what
    was measured AT that release — history, not a live claim. A changelog that is edited when a
    later measurement moves is not a changelog. Skips the web page's analysis fixtures too: they are
    numbers and sentences made from invented sessions, and "C5 — … (3.33 s over 5 laps)" there is a
    corner's time, not a gap of this table."""
    for rel in _tracked_files():
        if (rel.endswith(os.path.basename(__file__)) or rel == "CHANGELOG.md"
                or rel.startswith("web/src/analysis/fixtures/")):
            continue
        yield rel, _flatten(open(os.path.join(_REPO, rel), encoding="utf-8", errors="ignore").read())


# The phrase every quotation of this table uses, in either of the two casings the tree has. A rate
# "per doubling" of something ELSE is not a quotation of it — `MAX_DONOR_SPAN_DEV`'s arbiter reads
# 0.623 s per doubling on a recording this table does not carry, and must not be swept in here.
_QUOTES = re.compile(r"per doubling of lap count", re.IGNORECASE)

# T16 / T16b. A figure off the RECORD — the D24-era table, every row ‡ — is not current, so wherever
# a reader meets one WITHOUT the table beside it (an in-app string, README.md, docs/), the sentence
# has to date itself before #335; and an in-app string may not quote the record at all, because
# since T16b there is a current table to quote. A figure the current table also publishes is not
# stale, whichever table a sentence thought it was quoting.
import _stale


def _half_flat(record: bool) -> str:
    return _record_flat() if record else _current_flat()


def _table(record: bool) -> list[Row]:
    return _record_rows() if record else _rows()


def _pair_names(record: bool) -> tuple[str, str]:
    """The two rows a table measures the sample effect on: one recording whole, and its first
    chapter alone — the same driving at two lap counts."""
    return ("D24 3 chapters", "D24 1 chapter") if record else (_PRIMARY, _PRIMARY_ONE)


def _figures(record: bool) -> set[str]:
    """Every figure one table publishes that the scans below read: its rates and their range, the
    best-lap control's rates and range, the per-rung decrements, the gap at both ends, and (the
    record only) the top-rung rates it once quoted."""
    rows, control = _table(record), _control_rates(record)
    rates = [r.rate for r in rows]
    out = set()
    for v in rates + control:
        out |= {f"{v:.3f}", f"{v:.2f}"}
    for lo, hi in ((min(rates), max(rates)), (min(control), max(control))):
        out |= {f"{lo:.2f}", f"{hi:.2f}", f"{lo:.3f}", f"{hi:.3f}"}
    out |= {r for _a, _b, r in _decrements(record)} | _gap_pair(record)
    if record:
        out |= set(_top_rung()) | set(_sd_last_doubling()[2:])
    return out


def _stale_ideal_figures() -> set[str]:
    """The figures a reader must not meet as current: the record's, less any the current table
    also publishes, plus the rate of any current row that carries a ‡."""
    out = _figures(True) - _figures(False)
    for r in _rows():
        if not r.verified:
            out |= {f"{r.rate:.3f}", f"{r.rate:.2f}"}
    return out


def _record_quote(rel: str, fragment: str, sentence: str, what: str) -> str | None:
    """A failure line for a quote of the RECORD that a reader meets without the table: in the app
    at all, or in a presented doc without its date. None for a developer note (the record's own
    mark is what dates it) and for a dated doc sentence — a screenshot captured on D24 is the one
    thing a public page may still describe in D24's numbers."""
    unit = _stale.presented_unit(rel, fragment, sentence)
    if unit is not None and rel.split(os.sep)[0] == "studio":
        return (f"{rel}: an in-app string quotes {what} ({fragment!r}), the D24-era record T16b "
                f"replaced. Quote the working-set table IdealSample publishes now. Unit: {unit[:160]!r}…")
    return _stale.unmarked(rel, fragment, sentence, what)


def _flatten(text: str) -> str:
    """One file as one line: a newline (with its comment marks and indent) becomes a space, and so
    does a Python string concatenation across one — a tooltip wrapped as `"… per doubling "` then
    `"of lap count …"` is ONE sentence to the reader and must be one here. Missing that is how this
    scan first ran, and it missed exactly what the sweep it guards against misses: the two surfaces
    whose phrase straddled a line break (the Stats tooltip, `Session.ideal_total`) were not scanned
    at all, and the scan said nothing."""
    # The spaces on BOTH sides of the join go too: a wrapped literal ends `… per doubling "` and
    # rejoining it naively leaves a double space, which is a phrase the search no longer matches —
    # a scan that silently covers nothing looks exactly like a scan that passes.
    return re.sub(r"""[ \t]*["']?[ \t]*\n[ \t#*]*["']?[ \t]*""", " ", text)


def _sentences(text: str) -> list[str]:
    """Flattened, then split where a sentence ends."""
    return re.split(r"(?<=[.!?])\s+", _flatten(text))


class Gaps:
    """The ideal-to-best gaps one table's prose publishes, parsed rather than pinned: the gap on
    its whole recording at 5 laps and over every lap (`n3` laps), and the gap on that recording's
    first chapter at the fitted line (`n1` laps). Every surface that quotes a gap has to quote
    one of these, from the current table or from the record."""

    def __init__(self, record: bool = False) -> None:
        text = _half_flat(record)
        three, one = _pair_names(record)
        m = re.search(re.escape(three) + r" reads −(\d\.\d\d) s at 5 laps and −(\d\.\d\d) s at "
                      r"(\d+)", text)
        assert m, f"IdealSample no longer states the {three} gap at both ends of its range"
        self.at5_3ch, self.all_3ch, self.n3 = m.group(1), m.group(2), int(m.group(3))
        m = re.search(r"on " + re.escape(one) + r" the gap at the fitted line is (\d\.\d\d) s over "
                      r"its (\d+) laps", text)
        assert m, f"IdealSample no longer states the {one} gap at the fitted line"
        self.all_1ch, self.n1 = m.group(1), int(m.group(2))
        rows = {r.name: r for r in _table(record)}
        assert self.n3 == rows[three].all_n and self.n1 == rows[one].all_n, (
            f"the gap sentences name lap counts the {three} / {one} rows do not carry")
        self.record = record


def _gap_pair(record: bool = False) -> set[str]:
    """The gap the app headlines at both ends of the table's own range ("−G s at 5 laps and −G s
    at N"), parsed from the same docstring. It is the same measurement stated as the subtraction
    a reader actually sees on the tile."""
    g = Gaps(record)
    return {g.at5_3ch, g.all_3ch}


def _control_pair(record: bool = False) -> tuple[list[float], list[float]]:
    """The best-lap control rates and the ideal rates they are set against, row for row, from the
    same docstring paragraph. Parsed rather than pinned so the two halves of one measurement cannot
    drift apart."""
    m = re.search(r"row for row, it falls\s+((?:[\d.]+\s*/\s*)+[\d.]+) s per doubling on those "
                  r"five, against the ideal's\s+((?:[\d.]+\s*/\s*)+[\d.]+)", _half_flat(record))
    assert m, f"IdealSample ({'record' if record else 'table'}) no longer states the best-lap control rates row for row"
    return ([float(v) for v in m.group(1).split("/")], [float(v) for v in m.group(2).split("/")])


def _control_rates(record: bool = False) -> list[float]:
    return _control_pair(record)[0]


_COUNT_WORDS = ("no", "one", "two", "three", "four", "all five")


def test_the_best_lap_control_is_set_against_the_table_s_own_rates():
    """The best-lap control's VERDICT, derived. The paragraph pairs each recording's best-lap rate
    with the ideal's; the ideal's half must BE the table's rate column in the table's order, the
    sentence must say on how many of the five the best lap falls LESS, and it must name every row
    where it does not. The lists used to be two independently sorted rows of numbers, so no reader
    could tell which recording a best-lap rate belonged to.

    It used to assert "LESS than the ideal on all five" outright. On the working set that is false:
    on Sandown 3h's first chapter the best lap falls faster than the ideal (T16b). A verdict typed
    into the check is a verdict nobody re-derives, so the count is now read off the rows."""
    for record in (False, True):
        best, ideal = _control_pair(record)
        rows = _table(record)
        assert ideal == [r.rate for r in rows], (
            f"the paragraph sets the best lap against {ideal}; the table's rate column is "
            f"{[r.rate for r in rows]} — the table is the source")
        assert len(best) == len(rows), (best, rows)
        over = [r.name for r, b in zip(rows, best, strict=True) if b >= r.rate]
        text = _half_flat(record)
        m = re.search(r"LESS than the ideal on (no|one|two|three|four|all five)(?: of the five)?"
                      r"([^.]*)", text)
        assert m, "IdealSample no longer states on how many recordings the best lap falls less"
        assert m.group(1) == _COUNT_WORDS[len(rows) - len(over)], (
            f"the verdict reads 'LESS than the ideal on {m.group(1)}'; the rows give "
            f"{len(rows) - len(over)} of {len(rows)} (not on {over})")
        unnamed = [n for n in over if n not in m.group(2)]
        assert not unnamed, f"the verdict does not name {unnamed}, where the best lap falls faster"
    print(f"test_the_best_lap_control_is_set_against_the_table_s_own_rates OK "
          f"({_control_pair()[0]} vs {_control_pair()[1]}; record {_control_pair(True)[0]})")


def _decrements(record: bool = False) -> list[tuple[int, int, str]]:
    """The shape sentence's per-rung decrements on a table's whole recording — `(from N, to N,
    rate)` — parsed from the docstring. They are measurements of the same experiment at
    intermediate N, so no text check can derive them from the five cells; the real-media half
    re-measures the current table's."""
    text = _half_flat(record)
    start = text.index(f"on {_pair_names(record)[0]}, ")
    span = text[start:text.index(". ", start)]
    found = [(int(a), int(b), r)
             for r, a, b in re.findall(r"(\d\.\d{3})(?: s per doubling)? over (\d+) → (\d+)", span)]
    assert len(found) >= 3, f"IdealSample's shape sentence parsed to {found!r}"
    return found


def _top_rung() -> tuple[str, str]:
    """The record's D24 1 chapter 20 → 21-lap rate, ideal and best, as the docstring states them."""
    m = re.search(r"at the top rung \(20 → 21 laps\) D24 1 chapter reads (\d\.\d{3}) ideal against "
                  r"(\d\.\d{3}) best", _record_flat())
    assert m, "IdealSample's record no longer states D24 1 chapter's top-rung rates"
    return m.group(1), m.group(2)


def _sd_last_doubling() -> tuple[str, str, str, str]:
    """The record's SD_30_08 last doubling, as it states it twice: on the 25 pieces it was once
    measured on (best, ideal — history, T13) and on its 23 real laps' top rung (ideal, best)."""
    text = _record_flat()
    m = re.search(r"the best lap moved more than the ideal \((\d\.\d{3}) s against (\d\.\d{3}) over "
                  r"20 → 25 laps\)", text)
    assert m, "IdealSample's record no longer records what SD_30_08's pieces measured"
    now = re.search(r"on its (\d+) real laps the top rung \(20 → \1 laps\) reads (\d\.\d{3}) ideal "
                    r"against (\d\.\d{3}) best", text)
    assert now, "IdealSample's record no longer states SD_30_08's top-rung rates"
    assert int(now.group(1)) == _record_row("SD_30_08").all_n, "the top-rung sentence names another lap count"
    return m.group(1), m.group(2), now.group(2), now.group(3)


def test_every_surface_quotes_this_table():
    """THE SURFACE FAMILY, ENUMERATED BY SEARCH. Every sentence in the repo that says "per
    doubling of lap count" is a quotation of this table, and every rate it prints must be one the
    table publishes — for the ideal (the rate column) or for the best-lap control the docstring
    carries beside it.

    WHY A SEARCH AND NOT A LIST OF PATHS: re-measuring these numbers touched eighteen files, and a
    grep for the headline value — the number that actually moved — finds five of them. The other
    thirteen quote a rate, a range or a gap DERIVED from it, so the thing to search for is the
    phrase every one of them shares, not the number one of them prints.

    TWO TABLES SINCE T16b. A rate may come off the current table or off the D24-era record, and a
    range must be one of THE SAME table's, end to end. A record figure the current table does not
    also publish is stale: a developer note may quote it (the record carries the mark), a public
    doc only with its date, and an in-app string not at all."""
    ok = _figures(False) | _figures(True)
    ranges = set()
    for record in (False, True):
        for vals in ([r.rate for r in _table(record)], _control_rates(record)):
            lo, hi = min(vals), max(vals)
            ranges.update({(f"{lo:.2f}", f"{hi:.2f}"), (f"{lo:.3f}", f"{hi:.3f}")})

    stale_figures = _stale_ideal_figures()
    unmarked = []
    seen = 0
    for rel, text in _scanned_texts():
        if not _QUOTES.search(text):
            continue
        for sentence in _sentences(text):
            if not _QUOTES.search(sentence):
                continue
            seen += 1
            stale = [n for n in re.findall(r"(?<![\d.])\d\.\d{2,3}(?![\d])", sentence) if n in stale_figures]
            if stale:
                # The number WITH the phrase is what locates the quote: the bare phrase also sits in
                # the best-lap tooltip beside it, which quotes the other column.
                n = re.escape(stale[0])
                m = (re.search(n + r".{0,80}?per doubling of lap count", sentence, re.I)
                     or re.search(r"per doubling of lap count.{0,80}?" + n, sentence, re.I))
                p = _record_quote(rel, m.group(0) if m else stale[0], sentence,
                                  "a rate off IdealSample's D24-era record")
                if p:
                    unmarked.append(p)
            # A bare `0.xx` / `0.xxx`, not the tail of a lap time: 67.957 is a cell, not a rate.
            for num in re.findall(r"(?<![\d.])\d\.\d{2,3}(?![\d])", sentence):
                assert num in ok, (
                    f"{rel} quotes {num} s per doubling of lap count; corner_model.IdealSample "
                    f"publishes {sorted(ok)}. One of the two is stale — the table is the source.")
            # A RANGE has to be a range the table publishes, end to end. Each end checked alone is
            # not enough: when the D24 rows moved, the shipping tooltips' "0.07–0.33 s" went stale
            # (the table's top is 0.377 now) and still passed the per-number test above, because
            # 0.326 — a different row's rate — also rounds to 0.33.
            for lo, hi in re.findall(r"(?<![\d.])(\d\.\d{2,3})\s*(?:–|-|…|to)\s*(\d\.\d{2,3})"
                                     r"(?![\d])", sentence):
                assert (lo, hi) in ranges, (
                    f"{rel} quotes the range {lo}–{hi} s per doubling of lap count; the table's "
                    f"ranges are {sorted(ranges)} — the table is the source.")
    assert seen >= 8, f"the scan found only {seen} sentences; it has gone vacuous"
    assert not unmarked, "\n  ".join(["IdealSample record rates presented as current:"] + unmarked)
    print(f"test_every_surface_quotes_this_table OK ({seen} sentences)")


# "68.016 s over 5 laps, 66.781 s over 65" and "68.016 -> 66.781 s between 5 and 65 laps": a row's
# first and last cells stated as one sentence, because that pair IS the disclosure's argument.
_PAIR_FORMS = (
    re.compile(r"(?<![\d.])(\d{2}\.\d{3}) s over 5 laps(?:,| and) (\d{2}\.\d{3}) s over (\d+)"),
    re.compile(r"(?<![\d.])(\d{2}\.\d{3}) -> (\d{2}\.\d{3}) s between 5 and (\d+) laps"),
)


def test_every_five_lap_pair_is_the_table_s():
    """THE TWO CELLS THE PUBLIC PAGES QUOTE, wherever they are quoted. The README and the laps.csv
    writer print a row's first and last cells as one sentence, and so do a test docstring and a
    CMake comment. #300 left all four stale, and the check that stood here looked at only the
    first two. So the family is FOUND BY SEARCH now, and each hit is read against the row with its
    lap count — in the current table or in the D24-era record, which never share a lap count
    (`_record_rows`). A record pair is dated wherever a reader meets it, and never in the app."""
    by_n = {r.all_n: r for r in _rows() + _record_rows()}
    hits: dict[str, int] = {}
    unmarked = []
    for rel, text in _scanned_texts():
        flat = re.sub(r"\s+", " ", text)
        for form in _PAIR_FORMS:
            for m in form.finditer(flat):
                five, whole, n = m.groups()
                row = by_n.get(int(n))
                assert row, f"{rel} quotes the ideal over {n} laps; no table row has {n}"
                want = (f"{row.cells[0]:.3f}", f"{row.all_s:.3f}")
                assert (five, whole) == want, (
                    f"{rel} says {five} s over 5 laps and {whole} s over {n}; the table's "
                    f"{row.name} row says {want} — the table is the source")
                hits[rel] = hits.get(rel, 0) + 1
                if not row.verified:
                    p = _record_quote(rel, m.group(0), _stale.sentence_at(flat, m.start(), m.end()),
                                      f"IdealSample's {row.name} {_UNVERIFIED} row")
                    if p:
                        unmarked.append(p)
        # "… chapter 1 (17 laps) and … chapters 1–3 (62 laps) are 0.77 s apart": two rows' `all`
        # cells, subtracted — the Library's Ideal-lap header hover makes its whole case with it.
        for m in re.finditer(r"\((\d+) laps\) and [^()]{1,40}\((\d+) laps\) (?:are|were) "
                             r"(\d\.\d\d) s apart", flat):
            n_a, n_b, apart = m.groups()
            a, b = by_n.get(int(n_a)), by_n.get(int(n_b))
            assert a and b, f"{rel} compares {n_a} laps with {n_b}; the table lacks one of them"
            # Anywhere, not only where a reader sees it: this comparison is a claim about the app.
            sentence = _stale.sentence_at(flat, m.start(), m.end())
            unit = _stale.presented_unit(rel, m.group(0), sentence) or sentence
            assert (a.verified and b.verified) or _stale.QUOTE_MARK.search(unit), (
                f"{rel} quotes {a.name} against {b.name} as current, and one of them is "
                f"{_UNVERIFIED} — not re-measured. Say it was measured before #335.")
            if not (a.verified and b.verified):
                p = _record_quote(rel, m.group(0), sentence, f"{a.name} against {b.name}")
                if p:
                    unmarked.append(p)
            assert apart == f"{abs(a.all_s - b.all_s):.2f}", (
                f"{rel} says {n_a} and {n_b} laps are {apart} s apart; the table's `all` cells are "
                f"{abs(a.all_s - b.all_s):.2f} s apart")
            hits[rel] = hits.get(rel, 0) + 1
    for rel in ("README.md", os.path.join("studio", "export_data.py")):
        assert rel in hits, (
            f"{rel} no longer states the ideal over 5 laps against the whole recording")
    assert len(hits) >= 4, f"the pair scan found only {sorted(hits)}; it has gone vacuous"
    assert not unmarked, "\n  ".join(["IdealSample record cells presented as current:"] + unmarked)
    print(f"test_every_five_lap_pair_is_the_table_s OK ({sum(hits.values())} pairs in "
          f"{len(hits)} files)")


def test_every_quoted_gap_is_the_docstring_s():
    """THE GAP A READER SEES ON THE TILE, wherever the tree quotes it. After #300 the D24 gaps
    had moved from 1.42 to 1.49 s (three chapters) and from 0.94 to 1.37 s (one chapter). The
    sentences quoting them mostly do not say "per doubling of lap count", so the rate scan passed
    over them. Each form here is anchored on its own phrase, and every number is read
    against the docstring's published gaps, not against a copy typed into this file.

    Since T16b a gap is the current table's (Sandown 3h, whole and first chapter) or the D24-era
    record's (D24, whole and first chapter). Developer notes that describe a D24 investigation keep
    quoting D24's gaps; the record is what they are checked against, and a reader who meets one
    outside the code has to be told it predates #335."""
    cur, rec = Gaps(False), Gaps(True)
    by_n3 = {cur.n3: cur, rec.n3: rec}
    three_rows = {False: _row(_PRIMARY), True: _record_row(_pair_names(True)[0])}
    one_names = {_pair_names(g.record)[1].rsplit(" 1 chapter", 1)[0]: g for g in (cur, rec)}
    at_n = re.compile(r"(?<![\d.])(\d\.\d\d) s`?\s*(?:gap\s+)?(?:at|over|from)\s+"
                      rf"(5\s+(?:clean\s+)?laps|{cur.n3}(?![\d.])|{rec.n3}(?![\d.]))")
    one_three = re.compile(r"(?<![\d.])(\d\.\d\d) s on (" + "|".join(map(re.escape, one_names))
                           + r") one chapter(?:,| and) [+−-]?(\d\.\d\d) s on three")
    alt = re.compile(r"(?:(?:(\d):)?(\d\d\.\d{3}) theoretical best over (\d+) laps|theoretical best "
                     r"(?:(\d):)?(\d\d\.\d{3}) over (\d+) laps), [−-](\d\.\d\d) s on the table")
    unmarked = []

    def presented(rel: str, flat: str, m: re.Match, g: Gaps) -> None:
        if g.record:
            p = _record_quote(rel, m.group(0), _stale.sentence_at(flat, m.start(), m.end()),
                              f"a D24 gap off IdealSample's {_UNVERIFIED} record")
            if p:
                unmarked.append(p)

    seen = 0
    for rel, text in _scanned_texts():
        flat = re.sub(r"\s+", " ", text)
        for m in at_n.finditer(flat):
            value, where = m.groups()
            if where.startswith("5"):
                g = next((g for g in (cur, rec) if g.at5_3ch == value), None)
                assert g, (f"{rel} quotes a {value} s gap at {where}; IdealSample publishes "
                           f"{cur.at5_3ch} (the table) and {rec.at5_3ch} (the record)")
            else:
                g = by_n3[int(where)]
                assert value == g.all_3ch, (
                    f"{rel} quotes a {value} s gap at {where}; IdealSample publishes {g.all_3ch} "
                    f"over {g.n3} laps — the docstring is the source")
            presented(rel, flat, m, g)
            seen += 1
        for m in one_three.finditer(flat):
            one, which, three = m.groups()
            g = one_names[which]
            assert (one, three) == (g.all_1ch, g.all_3ch), (
                f"{rel} quotes {one} s on {which} one chapter and {three} s on three; IdealSample "
                f"publishes {g.all_1ch} and {g.all_3ch}")
            presented(rel, flat, m, g)
            seen += 1
        for m in alt.finditer(flat):
            a_min, a_s, a_n, b_min, b_s, b_n, gap = m.groups()
            mins, secs, n = (a_min, a_s, a_n) if a_s else (b_min, b_s, b_n)
            g = by_n3.get(int(n))
            assert g, f"{rel}: a screenshot of {n} laps is not a row either table measures a gap on"
            row = three_rows[g.record]
            shown = 60 * int(mins or 0) + float(secs)
            assert (f"{shown:.3f}", gap) == (f"{row.all_s:.3f}", g.all_3ch), (
                f"{rel} describes a screenshot reading {shown:.3f} s and −{gap} s; the table reads "
                f"{row.all_s:.3f} s and IdealSample −{g.all_3ch} s. Regenerate the image "
                "(studio/dev/media_capture.py) and its alt text together.")
            presented(rel, flat, m, g)
            seen += 1
    assert seen >= 12, f"the gap scan found only {seen} quotations; it has gone vacuous"
    assert not unmarked, "\n  ".join(["IdealSample record gaps presented as current:"] + unmarked)
    print(f"test_every_quoted_gap_is_the_docstring_s OK ({seen} quotations)")


# ─── the real-media half ─────────────────────────────────────────────────────────────────────────
_DRAWS = 20_000
_SEED = 20260917


def _ideal(times, may_donate, admitted, axis: int = 0):
    """THE APP'S OWN MASKING RULE, over one lap set (`axis=0`) or a batch of them (`axis=1`).

    C5 (#339): a cell may donate to the composite minimum only where it is BOTH admitted — its
    projected span is comparable to its expected one, MAX_DONOR_SPAN_DEV — and RESOLVED, its two
    boundaries matched on track rather than interpolated. `CornerModel.segment_bests` carries both
    masks and takes the minimum over their conjunction, and it falls back in TWO stages: a segment
    no lap may donate drops to that segment's ADMITTED cells, and only a segment no lap is
    admitted on drops to every lap. This stand-in re-runs the composite over subsets the app never
    computes, so it has to mask exactly as the model does, fallbacks included; the same shape as
    `test_measured_figures._recombination`, which #339 fixed for the #272 record.

    Masking on `admitted` alone — what this file did until H9 — is not a weaker version of the
    rule, it is the pre-#339 rule. Over the full set the caller's own guard would catch it (on the
    D24 0060 pair it reads 65.637 s where the app reads 65.864). Over a SUBSET nothing catches it:
    on SD_30_08 the two rules pick different donors in 12 of 20,000 five-lap draws, by up to
    0.223 s on one draw, which moves that rung's published cell by 0.00002 s — inside the 0.005 s
    tolerance below, so the row is reported current while being re-measured by a rule the app
    dropped. `test_the_stand_in_masks_as_the_app_does` is the control that fails when it does."""
    import numpy as np

    empty = ~may_donate.any(axis=axis)
    may = np.where(np.expand_dims(empty, axis), admitted, may_donate)
    m = np.where(may, times, np.inf).min(axis=axis)
    return np.where(np.isinf(m), times.min(axis=axis), m).sum(axis=-1)


def _subset_means(times, may_donate, admitted, lap_times, n: int) -> tuple[float, float]:
    """The table's stated method at one rung: the mean IDEAL and the mean BEST LAP over `_DRAWS`
    random `n`-lap subsets of the clean laps, the partition and every cell's admission held (the
    admission is per cell — a lap's own projected span against its own expected span — so holding
    the partition holds it). The two subset-dependent rules, a segment no subset lap may donate on
    falling back to its admitted cells and then to the whole column, are `CornerModel.segment_bests`'
    own and live in `_ideal`; the caller proves this reproduces the app over the full set before it
    varies anything. Seeded per rung, so a cell does not depend on which other rungs were drawn
    first."""
    import numpy as np

    rng = np.random.default_rng((_SEED, n))
    laps = times.shape[0]
    ideal_sum = best_sum = 0.0
    left = _DRAWS
    while left:
        k = min(2_000, left)
        idx = np.argsort(rng.random((k, laps)), axis=1)[:, :n]
        ideal_sum += float(_ideal(times[idx], may_donate[idx], admitted[idx], axis=1).sum())
        best_sum += float(lap_times[idx].min(axis=1).sum())
        left -= k
    return ideal_sum / _DRAWS, best_sum / _DRAWS


def _full_set_ideal(times, may_donate, admitted) -> float:
    """The composite over every lap — what `Session.ideal_total()` prints, by the app's rule."""
    return float(_ideal(times, may_donate, admitted))


def _pre_339_ideal(times, admitted):
    """THE DEFECT, KEPT AS A SHAPE. `admitted` alone, the rule `_full_set_ideal` and
    `_subset_means` used until H9. Never called by the check — only by the control below, which
    has to be able to tell it apart from the app's rule or it is not controlling anything."""
    import numpy as np

    m = np.where(admitted, times, np.inf).min(axis=0)
    return float(np.where(np.isinf(m), times.min(axis=0), m).sum())


# Each shape is (times, admitted, resolved, the composite worked out by hand). Between them they
# reach all four branches of `CornerModel.segment_bests`' rule, including both fallback stages.
_MASK_SHAPES = {
    "an unresolved cell is the quickest": (
        [[1.0, 5.0], [2.0, 4.0]], [[1, 1], [1, 1]], [[0, 1], [1, 1]], 2.0 + 4.0),
    "an unresolved cell wins one segment and an unadmitted cell another": (
        [[1.0, 5.0, 9.0], [2.0, 4.0, 8.0], [3.0, 6.0, 7.0]],
        [[1, 1, 1], [1, 1, 1], [1, 1, 0]], [[0, 1, 1], [1, 1, 1], [1, 1, 1]], 2.0 + 4.0 + 8.0),
    "an unadmitted cell is the quickest": (
        [[1.0, 5.0], [2.0, 4.0]], [[0, 1], [1, 1]], [[1, 1], [1, 1]], 2.0 + 4.0),
    "a segment nothing may donate falls back to its ADMITTED cells, not to every lap": (
        [[1.0, 5.0], [2.0, 4.0]], [[0, 1], [1, 1]], [[0, 1], [0, 1]], 2.0 + 4.0),
    "a segment nothing is admitted on falls back to every lap": (
        [[1.0, 5.0], [2.0, 4.0]], [[0, 1], [0, 1]], [[0, 1], [1, 1]], 1.0 + 4.0),
    "every cell resolved is the plain minimum": (
        [[1.0, 5.0], [2.0, 4.0]], [[1, 1], [1, 1]], [[1, 1], [1, 1]], 1.0 + 4.0),
}

# …and these are the shapes above that the pre-#339 rule gets WRONG. Pinned in both directions: a
# control that stops distinguishing the two rules passes for every shape at once, which is the
# failure mode a stand-in is most prone to (tests/test_temp_isolation.py's lesson).
_CAUGHT_BY_THE_CONTROL = {
    "an unresolved cell is the quickest",
    "an unresolved cell wins one segment and an unadmitted cell another",
}


def test_the_stand_in_masks_as_the_app_does():
    """THE CONTROL ON THE CHECK ABOVE, and it runs in CI without a recording.

    `test_the_table_still_matches_the_app` re-measures a published table by re-running the ideal
    lap over random subsets, which the app never computes — so it carries a STAND-IN for
    `CornerModel.segment_bests`' masking rule, and a stand-in that has drifted from the rule
    re-measures nothing. It had drifted: #339 gave the model a second mask (a cell may donate only
    where it is admitted AND resolved) and fixed the twin stand-in in
    `test_measured_figures._recombination`; this file's kept masking on `admitted` alone. Its own
    full-set guard would have caught that on a recording where an unresolved cell wins outright —
    the D24 0060 pair, 65.637 s against the app's 65.864 — but the per-rung cells, which is what
    the table publishes, had nothing behind them at all. On SD_30_08, the one recording of the five
    still on this machine, the two rules pick different donors in 12 of 20,000 five-lap draws (up
    to 0.223 s on a single draw) and the rung cell moves 0.00002 s — well inside the 0.005 s
    tolerance, so the check reported the row current while measuring it by a rule the app dropped.

    Two halves. The first drives the REAL rule: on `_synthetic`'s drift fixtures the stand-in must
    equal `CornerModel.segment_bests`' own `bests`, and the fixture must be one where that means
    something — drift_noise's quickest C1→C2 sits on an unmatched boundary and is refused, worth
    0.155 s, so a stand-in masking on `admitted` alone is 0.155 s light. The second ships
    deliberately-wrong shapes the stand-in has to classify, reaching the two fallback stages the
    fixtures do not, and pins exactly which of them the pre-#339 rule gets wrong."""
    import numpy as np

    sys.path.insert(0, _REPO)
    from studio.dev._bindings import tree_bindings
    if (built := tree_bindings(_REPO)) is not None:   # None: an unbuilt tree, deployed pacer
        sys.path.insert(0, built)
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    import _synthetic

    lines = []
    exercised = 0
    for label in ("drift_noise", "drift_median", "drift_band"):
        s = getattr(_synthetic, f"{label}_session")()
        sb = s.corners.segment_bests()
        assert sb is not None, f"{label} has no corner partition to composite on"
        times = np.asarray(sb.times, float)
        admitted = np.asarray(sb.admitted, bool)
        may_donate = admitted & np.asarray(sb.resolved, bool)
        app = float(np.sum(sb.bests))
        got = _full_set_ideal(times, may_donate, admitted)
        assert abs(got - app) < 1e-9, (
            f"{label}: the stand-in composites {got:.6f} s where CornerModel.segment_bests — the "
            f"rule it stands in for — composites {app:.6f} s. The stand-in has to BE the app "
            f"before the check varies anything, or every published cell it re-measures is a "
            f"measurement of a copy of the rule.")
        # The SUBSET path too, drawn at the full lap count so its answer is the same one: a fix
        # applied to `_full_set_ideal` alone would leave every published rung cell still wrong.
        lap_times = np.array([s.lap_time(i) for i in sb.lap_ids], float)
        mean_ideal, _best = _subset_means(times, may_donate, admitted, lap_times, times.shape[0])
        assert abs(mean_ideal - app) < 1e-9, (
            f"{label}: the subset path composites {mean_ideal:.6f} s over the whole lap set where "
            f"the model composites {app:.6f} — the rung cells do not use the app's rule")
        drift = app - _pre_339_ideal(times, admitted)
        exercised += drift > 1e-3
        lines.append(f"  {label}: {app:.6f} s, {drift:+.6f} s against the pre-#339 rule")
    assert exercised >= 2, (
        "no drift fixture still carries a cell that is admitted, unresolved and quickest, so this "
        "half of the control cannot tell the two rules apart:\n" + "\n".join(lines))

    caught = set()
    for label, (t, a, r, want) in _MASK_SHAPES.items():
        times = np.asarray(t, float)
        admitted = np.asarray(a, bool)
        may_donate = admitted & np.asarray(r, bool)
        got = _full_set_ideal(times, may_donate, admitted)
        assert abs(got - want) < 1e-9, (
            f"the stand-in composites {got} where {label!r} composites {want} by the model's rule")
        # …and through the batched path the rung cells run on, which has its own fallback code.
        batch = _ideal(np.stack([times, times]), np.stack([may_donate, may_donate]),
                       np.stack([admitted, admitted]), axis=1)
        assert [float(v) for v in batch] == [want, want], (
            f"{label!r}: the batched path gives {list(batch)}, the single one {want}")
        if abs(_pre_339_ideal(times, admitted) - want) > 1e-9:
            caught.add(label)
    assert caught == _CAUGHT_BY_THE_CONTROL, (
        f"the shapes the pre-#339 rule gets wrong are {sorted(caught)}, not "
        f"{sorted(_CAUGHT_BY_THE_CONTROL)} — a control that no longer separates the two rules "
        f"passes for every shape at once")
    print(f"test_the_stand_in_masks_as_the_app_does OK ({len(_MASK_SHAPES)} shapes, "
          f"{len(caught)} of them lost on the pre-#339 rule; real rule on 3 fixtures)\n"
          + "\n".join(lines))


def test_the_table_still_matches_the_app():
    """THE CHECK THAT WOULD HAVE CAUGHT IT, on real footage: load each recording the table names,
    find its row, assert the row's `all` cell IS `Session.ideal_total()`, and re-measure everything
    else the docstring publishes about that recording by its own stated method.

    BY DEFAULT IT RE-MEASURES EVERY ROW, on exactly the chapter files `ROW_RECORDINGS` names, found
    on the Desktop where the table says they are (G2): the whole table, in one run, ~10 s on the
    working set. `PACER_IDEAL_TABLE_MP4` (comma-separated chapters of ONE recording, e.g. the three
    that make `Sandown 3h 3 chapters`) re-measures that one recording instead — which is how a new
    row is written. It cannot run in CI — the recordings are 11 GB a chapter and are not committed
    — so there CTest reports it SKIPPED, by name: it is a FOOTAGE_CHECK (tests/_footage.py), and a
    default row that is not on the machine skips the check rather than passing it on the rest. It
    used to print a skip line and return, and this file then counted it among its passes.

    THE ROW IS FOUND BY ITS CHAPTER FILES (`ROW_RECORDINGS`), not by its lap count. A recording
    that is not a row is still measured, and the check fails printing the row it WOULD be — which
    is how T16b's rows were written: every cell below came off this check's own output, never off
    a hand-rolled probe. Every row is measured before the check fails, and each failing row prints
    its own re-measured line.

    WHY THE RUNGS AND NOT ONLY `all`: when the D24 `all` cells went stale, their 5-lap cells had
    moved too, by −0.10 and −0.16 s. The version of this check that compared only `all` would have
    been satisfied by a hand-edit of that one cell, leaving the rest of the row, and the rate
    computed from it, false."""
    sets = _footage.recording_sets(
        "PACER_IDEAL_TABLE_MP4", "the chapter files of every row of the table",
        [[os.path.join(folder, f) for f in files] for folder, files in ROW_RECORDINGS.values()])
    failed, passed = [], []
    for paths in sets:
        try:
            passed.append(_re_measure_row(paths))
        except AssertionError as exc:
            failed.append(str(exc))
    print("\n".join(passed))
    assert not failed, (f"{len(failed)} of {len(sets)} recording(s) re-measured off the table:\n"
                        + "\n".join(failed))
    print(f"test_the_table_still_matches_the_app OK ({len(sets)} of {len(ROW_RECORDINGS)} rows, "
          "every rung within Monte-Carlo error)")


def _re_measure_row(paths: list[str]) -> str:
    """One recording's row, re-measured: the line to print when it matches the table, or an
    AssertionError naming every figure that does not, with the re-measured row in the table's own
    syntax."""
    chapters = tuple(os.path.basename(p) for p in paths)
    name = next((n for n, (_folder, files) in ROW_RECORDINGS.items() if files == chapters), None)
    # A row cut before the corner split is not compared: its recording being here fails the row.
    _stale.refuse_pre_split({os.path.basename(os.path.dirname(os.path.abspath(paths[0])))},
                            f"IdealSample's row {name or chapters}")
    sys.path.insert(0, _REPO)
    # …and the bindings AHEAD of it: the repo root holds the C++ source folder `pacer/`, which
    # shadows the binding package as a namespace portion when nothing else on the path is a real
    # `pacer`. CTest injects this; a bare `python tests/…` run would otherwise die inside the
    # loader with "module 'pacer' has no attribute 'Laps'".
    from studio.dev._bindings import tree_bindings
    if (built := tree_bindings(_REPO)) is not None:   # None: an unbuilt tree, deployed pacer
        sys.path.insert(0, built)
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    import tempfile

    import numpy as np

    from studio import demo, focus, library, marks, prefs, session_record, track_db
    tmp = tempfile.mkdtemp(prefix="pacer-ideal-table-")
    for mod in (demo, focus, library, marks, prefs, session_record, track_db):
        mod._app_support_dir = lambda: tmp          # hermetic, like the golden dump
    from studio.session import Session

    s = Session.load_whole(paths)
    # AS THE APP OPENS IT: `StudioWindow._on_session_loaded` applies the start line the owner saved
    # beside the recording before anything is drawn, through this same seam. Without it, SD_30_08
    # was measured on a line the owner never sees (T13). A recording with no saved line is
    # unchanged by the call. The library is EMPTY here (hermetic), so only the BUILT-IN tracks are
    # detected — Daytona Milton Keynes, and since Q2 Sandown Park, on the owner's own saved line —
    # which is every circuit a row names: the check and the owner's app time them on one line.
    s.restore_saved_timing_lines()
    sb = s.ideal_segment_bests()
    assert sb is not None, "no corner partition, so there is no ideal to check the table against"
    laps = s.ideal_sample().laps
    got = s.ideal_total()
    times = np.asarray(sb.times, float)
    # BOTH of the model's masks, and both are needed: `admitted` is the span test alone, and it is
    # what a segment nothing may donate on falls back to (`_ideal`). C5 takes the minimum over the
    # conjunction. Masking on `admitted` alone here measured the pre-#339 rule (H9).
    admitted = np.asarray(sb.admitted, bool)
    may_donate = admitted & np.asarray(sb.resolved, bool)
    lap_times = np.array([s.lap_time(i) for i in sb.lap_ids], float)
    # The stand-in has to BE the app before anything is varied, or every cell below measures a
    # copy of the rule rather than the rule.
    assert abs(_full_set_ideal(times, may_donate, admitted) - got) < 1e-9, (
        "the subset minimum no longer reproduces Session.ideal_total() over every lap — "
        "CornerModel.segment_bests changed its rule and this check has to follow it")

    means = {n: _subset_means(times, may_donate, admitted, lap_times, n) for n in _RUNGS if n < laps}
    for n in (8, 15, 30, 50):              # the shape sentence's intermediate rungs
        if n < laps and n not in means:
            means[n] = _subset_means(times, may_donate, admitted, lap_times, n)
    means[laps] = (got, float(lap_times.min()))
    cells = [means[n][0] if n < laps else None for n in _RUNGS]
    rate = (means[5][0] - got) / math.log2(laps / 5)

    def dec(a: int, b: int, col: int = 0) -> float:
        return (means[a][col] - means[b][col]) / math.log2(b / a)

    measured = (f"| {name or ' + '.join(chapters)} | "
                + " | ".join("—" if c is None else f"{c:.3f}" for c in cells)
                + f" | {got:.3f} ({laps}) | {rate:.3f} s |")
    # The figures the docstring's prose quotes beside the row, from the same draws — printed on a
    # pass as well as a failure, so re-publishing them never needs a second, hand-rolled probe.
    prose = (f"best-lap rate 5 → {laps}: {dec(5, laps, 1):.3f} · gap at 5 laps "
             f"−{means[5][1] - means[5][0]:.3f} s, at {laps} −{means[laps][1] - got:.3f} s")
    if laps > 20:
        prose += f" · top rung 20 → {laps}: ideal {dec(20, laps):.3f}, best {dec(20, laps, 1):.3f}"
    prose += "".join(f" · {a} → {b}: {dec(a, b):.3f}" for a, b in ((5, 8), (8, 15), (20, 30), (50, laps))
                     if a < b and a in means and b in means)
    problems = []
    row = None
    # A table this check cannot even read (a renamed row, a prose sentence it no longer finds) is
    # a failure like any other — and it must still print the re-measured row, because that row is
    # what the fix is written from.
    try:
        rows = {r.name: r for r in _rows()}
        row = rows.get(name) if name else None
        if name is None:
            problems.append(f"{' + '.join(chapters)} is not a row: ROW_RECORDINGS holds "
                            f"{ {n: f for n, (_d, f) in ROW_RECORDINGS.items()} }")
        elif row is None:
            problems.append(f"ROW_RECORDINGS names {name!r}, and the table has no such row")
        else:
            if laps != row.all_n:
                problems.append(f"`all`: the table counts {row.all_n} laps, the app {laps}")
            if abs(got - row.all_s) >= 0.001:
                problems.append(f"`all`: the table publishes {row.all_s:.3f} s, the app computes {got:.3f}")
            # 20,000 draws put the Monte-Carlo standard error at ≤ 0.0015 s on every D24 cell; 0.005 is
            # three of those plus the table's own rounding. When #300 left this table stale, the
            # smallest move on any D24 cell was 0.072 s.
            for n, pub, now in zip(_RUNGS, row.cells, cells, strict=True):
                if (pub is None) != (now is None):
                    problems.append(f"{n} laps: the table has {pub}, the recording gives {now}")
                elif pub is not None and abs(pub - now) > 0.005:
                    problems.append(f"{n} laps: the table publishes {pub:.3f} s, re-measured {now:.3f}")
            if abs(row.rate - rate) > 0.001:
                problems.append(f"rate: the table publishes {row.rate:.3f} s, re-measured {rate:.3f}")
            g = Gaps(False)
            if name == _PRIMARY:
                for label, pub, now in (("gap at 5 laps", g.at5_3ch, means[5][1] - means[5][0]),
                                        (f"gap at {laps}", g.all_3ch, means[laps][1] - got)):
                    if abs(float(pub) - now) > 0.01:
                        problems.append(f"{label}: IdealSample publishes −{pub} s, re-measured −{now:.3f}")
                for a, b, pub in _decrements():
                    if abs(float(pub) - dec(a, b)) > 0.01:
                        problems.append(f"decrement {a} → {b}: published {pub}, re-measured "
                                        f"{dec(a, b):.3f}")
            if name == _PRIMARY_ONE and abs(float(g.all_1ch) - (means[laps][1] - got)) > 0.005:
                problems.append(f"gap at the fitted line: IdealSample publishes {g.all_1ch} s, "
                                f"re-measured {means[laps][1] - got:.3f}")
            # The best lap's own rate over the whole range, which the paragraph sets against this row's.
            best_pub = _control_rates()[list(rows).index(name)]
            if abs(best_pub - dec(5, laps, 1)) > 0.005:
                problems.append(f"best-lap rate 5 → {laps}: published {best_pub:.3f}, re-measured "
                                f"{dec(5, laps, 1):.3f}")
    except Exception as exc:  # noqa: BLE001 — see above: reported, never swallowed
        problems.append(f"the table could not be read against this recording: {exc!r}")
    label = name or " + ".join(chapters)
    assert not problems, (
        f"{label}{'' if row is None or row.verified else ' ' + _UNVERIFIED}: the published figures "
        f"are not what the app computes. The app is right; the table and every surface quoting it "
        f"move.\n  " + "\n  ".join(problems) + f"\n  re-measured row:  {measured}"
        f"\n  and its prose:    {prose}")
    note = "" if row.verified else f" — this row can drop its {_UNVERIFIED}"
    return (f"  {label} OK ({got:.3f} s over {laps} laps, every rung within Monte-Carlo error)"
            f"{note}\n    re-measured row:  {measured}\n    and its prose:    {prose}")


# Its own CTest registration, `footage.<name>` (tests/_footage.py): reported SKIPPED by name
# without the table's recordings, and not in `_run_all`'s count.
FOOTAGE_CHECKS = (test_the_table_still_matches_the_app,)


def _run_all():
    fns = [v for k, v in sorted(globals().items())
           if k.startswith("test_") and callable(v) and v not in FOOTAGE_CHECKS]
    for fn in fns:
        fn()
    print(f"\n{len(fns)} ideal-sample-table checks passed")


if __name__ == "__main__":
    if _footage.requested():
        sys.exit(_footage.run(FOOTAGE_CHECKS))
    sys.exit(_run_all())
