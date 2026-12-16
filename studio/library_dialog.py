"""The session-library dialog (F8): browse analyzed recordings + per-track PB progression.

A self-contained QDialog over a ``studio.library`` index dict (already loaded by the caller —
the dialog does no file I/O of its own, so it shows an EMPTY library cleanly when the index is
missing/corrupt). It is PACER-FREE: it consumes only the plain entry dicts + the pure
``library.pb_series`` helper. Re-opening a recording is delegated to an injected
``open_recording(paths)`` callback (the app passes ``StudioWindow._load``), so this module never
imports the app.

Layout::

    ┌───────────────────────────────────────────────┐
    │  N analyzed recordings  (M of N when filtered) │  ← header count, of what is ON SCREEN
    │  [search…]        [track ▾]  [conditions ▾]    │  ← live filter row (track/date/file/record
    ├───────────────────────────────────────────────┤     substring + a per-track combo with an
    │ Date│Track│Laps│Best│Ideal│Conditions│Tyres    │     Unknown-track bucket + a conditions combo
    │  …      …    …    …    …      …         …       │     with a No-record bucket)
    │  “No recordings match …” when the filter empties│  ← sortable table (one row / recording);
    ├───────────────────────────────────────────────┤     missing-file rows greyed, selectable and
    │  Footage not found: … was in ~/Desktop/D24. …   │  ← never openable, this line saying where
    │  <selected track> · 12 sessions · best … · …    │     the footage was; an UNTRUSTWORTHY row
    │                                                 │     carries a trust tag
    │  Dry · air 24° · MG Yellow #3, 42 laps · 11/82  │  ← the selected row's SESSION RECORD…
    │  Not like-for-like vs your best here: Dry vs Wet│  ← …and whether it and the row holding the
    │  Best lap by session — <track>  [best vs date]  │     track's best lap were the same kind of day
    ├───────────────────────────────────────────────┤
    │   [Session record…] [Use as reference] [Open] [Close] │  ← "Use as reference" only while a
    └───────────────────────────────────────────────┘     session is open (the row menu's 1st entry)

SIZE: the TABLE is the reason this dialog exists, so it takes the pixels — the PB chart is held to a
150–200 px band (it yields first when space is tight and stops growing once it has enough), and the
dialog opens tall enough to browse a real library, clamped to the screen and replaced by the user's
own size once they resize it (persisted through ``studio.prefs``). A remembered size is stored as
given but FLOORED on the way back in (``_MIN_BROWSABLE_H``), so one drag to the layout minimum can't
leave every future open showing 0.97 of one row; the privacy paragraph is a ``WrapLabel`` so the
layout's own minimum accounts for the height its text really wraps to.

Date/Laps/Best/Ideal sort numerically via ``_NumItem``; Track sorts as text. The Open button +
a double-click re-open the selected row's recording (disabled for a missing/junk row). Every time
this dialog prints a lap time — the Best/Ideal cells, the summary line, the chart's left axis
(``_LapTimeAxis``) — it goes through ``_signal.fmt_time``, so one frame never carries two formats.
The Ideal-lap column shows an em dash, and says why on hover, in the two states where it would
otherwise reprint the Best-lap cell, and MUTES a number another version of the ideal-lap maths
measured (the row's ``ideal_version`` stamp) — see ``_ideal_cell``.

The LAPS column is not decoration: ``Best lap`` and ``Ideal lap`` are both minima over the
session's laps, so both fall as a session gets longer and a ranking of either is partly a ranking
of session length. Showing the sample for the whole ROW is this dialog's answer — see ``_COL_LAPS``
for why that beats refusing to sort the ideal, and the three header tooltips for the measured
rates.

TRUST (library schema v2): the table SHOWS every session, but an untrustworthy one (provisional
start line / estimated timing / GPS dropout — see ``library.trust_label``) gets a muted tag and is
EXCLUDED from the PB chart + progress summary, which read only ``library.pb_series`` /
``library.track_summary`` (the trustworthy subset). The dialog stays pacer-free — it consumes the
plain flags on the entry dicts and those pure helpers.

COMPARABILITY (``studio/session_record.py``): the table has always ranked best laps across a
season, and a ranking of best laps is only a ranking of DRIVING if the sessions were alike. So a
second data source is joined in on the row's fingerprint — the session record, the driver's own
note of the conditions, the tyres and the setup — and it appears in three places: two sortable
columns (``Conditions``, ``Tyres``, the two facts that move a lap time most and take seconds to
record), a conditions filter beside the track one, and the two lines under the table that read the
selected row's whole record and say whether it and the track's best-lap session were even the same
kind of day. Records are DATA here like the index is: the store is handed in, the editor is an
injected callback, and this dialog still writes nothing.
"""

from __future__ import annotations

import datetime
import logging
import math
from collections.abc import Callable

import pyqtgraph as pg
from PySide6.QtCore import QEvent, Qt
from PySide6.QtGui import QBrush, QColor, QFontMetrics, QGuiApplication, QKeySequence, QShortcut
from PySide6.QtWidgets import (
    QAbstractItemView,
    QApplication,
    QComboBox,
    QDialog,
    QHBoxLayout,
    QHeaderView,
    QLabel,
    QLineEdit,
    QMenu,
    QMessageBox,
    QPushButton,
    QStyle,
    QStyledItemDelegate,
    QStyleOptionComboBox,
    QStyleOptionViewItem,
    QStylePainter,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
)

from . import APP_NAME, corner_model, prefs, theme
from . import library as _library
from . import session_record as _records
from ._signal import fmt_time
from ._signal import plural as _plural_shared
from .theme import C
from .widgets import NO_PLOT_MENU, NUM_ROLE, EmptyState, WrapLabel
from .widgets import NumItem as _NumItem

_log = logging.getLogger(__name__)

# Column layout — index → header. Date/Best/Ideal sort numerically (a key in NUM_ROLE);
# Track sorts as text.
#
# The fourth column was headed "Theoretical" and, on every recording anyone had, printed a value
# byte-identical to the "Best lap" cell beside it: the stored `theoretical` was the sum of the
# session-best sector splits, sector lines default to none, and a lap with no sector line is one
# sub-sector whose split is its lap time. It now carries `Session.theoretical_best` — the ideal lap,
# the quickest time through each corner and each straight stitched together — so it is named for
# what it holds and for what the rest of the app calls that number (the hero's "Δideal", the chart's
# "Ideal lap" toggle). Two states still refuse to print a number rather than print a duplicate; see
# `_ideal_cell`.
#
# THE FIFTH COLUMN IS THE SAMPLE, and it is here because the two time columns beside it are both
# MINIMA over the session's laps. A minimum over more laps is never larger, so ranking either one
# across sessions ranks session length as well as pace — and this index holds the demonstration,
# as stored before #300: Sandown chapter 1 (23 laps) stores an ideal of 47.941 and Sandown
# chapters 1–3 (59 laps) stores 47.375. 0.57 s apart, same driver, same day, same track, one
# recording a subset of the other; the entire difference is how many laps were loaded.
#
# WHY A COLUMN AND NOT A SORT REFUSAL ON `Ideal lap`. Suppressing that one column's sort was the
# obvious fix and it is the wrong one, measured: over random subsets of the clean laps the BEST
# LAP falls 0.082–0.785 s per doubling of lap count against the ideal's 0.169–0.742 s — the same
# order of magnitude on every one of the owner's recordings, and on Sandown 3h's first chapter the
# best lap falls the FASTER of the two (T16b's working set; corner_model.IdealSample, which keeps
# the D24-era table this note used to quote as its record). A dialog that refused to rank the
# ideal while happily ranking the best lap beside it would be advertising a distinction of degree
# as one of kind. The confound belongs to the ROW, so the disclosure is a
# per-row count that both columns can be read against — and it is sortable itself, which is what
# makes "these two rows are 0.57 s apart because one is 36 laps longer" something a user can check
# in one click rather than a claim in a tooltip.
#
# It costs no schema change: `lap_count` has been stored on every entry since v1 (it is what
# `_entry_junk` reads to quarantine a no-laps row) and was simply never shown.
# THE SIXTH AND SEVENTH COLUMNS ARE WHETHER THE FIVE BESIDE THEM ARE COMPARABLE AT ALL, and they
# are here because this table's whole purpose is cross-session comparison. Ranking best laps
# across a season silently assumes like-for-like, and a kart coach's answer to a driver who could
# not see 18 months of improvement is that it never is: "I can go to my local track tonight and
# again a month from now and find a difference anything up to 4 seconds purely because of
# different temperature and humidity conditions." Conditions and tyre age are the two the driver
# can record in seconds and the two that move a lap time most, so they get the columns; everything
# else a session record holds (pressures, gearing, chassis, notes) is one selection away on the
# line under the table. Both read `studio/session_record.py`, keyed by the row's own fingerprint.
#
# They sit AFTER the two time columns rather than before them: the times are what the user came
# for, and these qualify them. Tyres sorts NUMERICALLY on the laps-on-the-set count — the age, not
# the name — because "sort by tyre age" is the gesture that answers "am I comparing a fresh set
# against a worn one?" in one click. A session with no record shows an em dash in both, never a
# fabricated value.
_COL_DATE, _COL_TRACK, _COL_LAPS, _COL_BEST, _COL_THEO, _COL_COND, _COL_TYRES = range(7)
_HEADERS = ["Date", "Track", "Laps", "Best lap", "Ideal lap", "Conditions", "Tyres"]

# The two time columns' header hovers — the MECHANISM behind the Laps column beside them. On the
# headers rather than the cells because it is a property of the column, and because the cells'
# hover is already spoken for (every cell names the recording's file, which is the only thing
# telling two same-day sessions apart).
_LAPS_HEADER_TIP = (
    "Valid laps in the recording — the sample the two time columns are a minimum over.\n"
    "Both of them fall as a session gets longer, so sort by this before reading a ranking of "
    "either as a ranking of pace.")
_BEST_HEADER_TIP = (
    "Best lap — the fastest single lap of the recording.\n"
    "A minimum over the session's laps, so it falls as the session gets longer: measured over "
    "random subsets of the owner's recordings, 0.08–0.79 s per doubling of lap count. The Laps "
    "column is the sample it was taken over.")
# The rate a warning quotes is the RANGE, rounded, never the smallest rate: corner_model.IdealSample's five rows
# fall 0.169 (SD_19_09) and 0.490 (MK_18_09) s per doubling, both re-measured on the current
# detector, and 0.178 (SD_30_08), 0.273 (Sandown 3h 3 chapters) and 0.742 (Sandown 3h 1 chapter),
# the three ‡ rows measured before the C1 split of v0.52.0 and not re-measured. A warning that
# quoted 0.17 alone understated the effect by up to 4x.
_THEO_HEADER_TIP = (
    "Ideal lap — the quickest time through each corner and each straight, stitched into one lap.\n"
    "A sum of per-segment minima, so it falls as a session gets longer, usually faster than the "
    "best lap does: roughly 0.2 to 0.7 s per doubling of lap count on the recordings measured, with no "
    "plateau. Two rows are comparable on this number only if their Laps are comparable — the "
    "same driving on one Sandown Park recording reads 46.624 s over 5 laps and 46.143 s over 36.")
_COND_HEADER_TIP = (
    "Conditions — what you recorded about the day, in File ▸ Session record….\n"
    "Pacer never looks the weather up: nothing leaves this Mac. A dry-day best and a wet-day best "
    "are not the same measurement, so filter to one tag before reading the times beside it as a "
    "ranking of pace.")
_TYRES_HEADER_TIP = (
    "Tyre age — laps on the set when the session started, from its session record.\n"
    "Sorts by that count, not by the set's name. A worn set and a fresh one are worth seconds a "
    "lap, so two rows are comparable on Best lap only if they are comparable here.")

# What the Ideal-lap cell hovers with when it has no number to show, appended to the row's own file
# identity. Two causes, one em dash, and the user is told which:
#
# ...EXCEPT that the FIRST of them is not one cause but two, and the entry carries no field that
# separates them. This tip used to assert the v2->v3 migration ("It was analyzed before pacer
# built the ideal lap … Open this recording again to fill it in"), keyed on `theoretical is None`.
# But `Session.library_entry` writes None whenever `theoretical_best()` is None, which includes a
# session written by TODAY's app that has no corner partition — proven at the code path: a fresh
# v3 entry with no corner detected reads back identically to a migrated v2 one. That row was being
# told a story about its own history that may be false, and given an instruction (re-open it) that
# cannot change the value. The stored keys are `best date degraded dropout fingerprint lap_count
# paths stem theoretical track verified` — nothing distinguished "retired by the migration" from
# "never had one".
#
# THE ROW NOW SAYS WHICH IDEAL-LAP MATHS MEASURED IT (`ideal_version`, QA NEW-8 / LOOK-4), and that
# is the flag this note asked for. A None stamped by THIS build is "no corners here", which
# re-opening cannot change; a None from any other build (every row stamped before, and every
# migrated one) was written by an older Pacer, which re-opening measures again.
_IDEAL_STALE_TIP = (
    "Ideal lap: not stored for this recording.\nIt was analyzed by an older Pacer: either before "
    "Pacer built the ideal lap from your corners and straights (the old value was a copy of the "
    "best lap, so the migration retired it), or by a build that found no corners here. Re-opening "
    "the recording measures it with this one.")
_IDEAL_NEWER_NONE_TIP = (
    "Ideal lap: not stored for this recording.\nA newer version of Pacer analyzed it and stored "
    "none; re-opening the recording measures it with this one.")
_IDEAL_NO_CORNERS_TIP = (
    "Ideal lap: none for this recording.\nThis version of Pacer found no corners here to stitch an "
    "ideal lap from, so re-opening the recording will not change it.")
# A NUMBER FROM ANOTHER VERSION OF THE IDEAL-LAP MATHS: shown, muted, with this leading its hover.
# Not an em dash, for three reasons: the number is in the right place (the measured gaps to today's
# build were 0.004-0.133 s on the owner's rows, smaller than the 0.17-0.74 s the column already
# moves per doubling of laps, which _THEO_HEADER_TIP discloses rather than hides); two of his
# rows are on a
# drive that is not connected, and for them it is the only ideal there will be until it is; and
# the dash already means two other things in this column. It still sorts by its value, as the
# lap-count confound does: this column discloses per row, it does not refuse to rank.
_IDEAL_OTHER_BUILD_TIP = (
    "Ideal lap measured by {} Pacer — re-open the recording to update it.\nThe ideal-lap maths has "
    "changed between versions of Pacer, so this number may not compare with the ideals measured "
    "today; it stays muted until the recording is opened again.")
_IDEAL_ONE_DONOR_TIP = (
    "Ideal lap: same as the best lap for this recording.\nOne lap was quickest through every "
    "corner and every straight, so the ideal IS that lap — there is nothing stitched to show.")
# "Same as the best lap" means same to the LAST DIGIT THIS TABLE PRINTS: `fmt_time` renders
# `m:ss.mmm`, so half a displayed millisecond is the width of a tie. The same shape as the Δ
# surfaces' `theme.DELTA_EVEN_EPS_S` (half a displayed centisecond), for the same reason — a
# threshold that says "these would render the same string" needs no other justification, and one
# picked in float-noise units (1e-9) would still let this column print two identical cells.
_IDEAL_SAME_S = 0.0005

# LIBRARY ▸ UPDATE (cool/library-update-ideals): the line over the table while rows carry an ideal an
# older Pacer measured, and what its run said. Its words are a re-open's: it does what opening each
# recording would do to its row, and says so when that moved more than the ideal.
UPDATE_BUTTON = "Update"
UPDATE_CANCEL = "Cancel"
UPDATE_LINE_TIP = (
    "The ideal-lap maths changed in this version of Pacer, so these ideals are muted until their "
    "recordings are measured again.")
# ...and once a run has left nothing it could measure, "muted until" would be about nothing: the
# rows still muted (not on this Mac, another recording at the path, could not be read) are named
# after it, each with its reason.
UPDATE_DONE_TIP = "Nothing is left to update: every ideal lap Update could measure is measured now."
UPDATE_BUTTON_TIP = (
    "Measure these recordings again with this version, one at a time, exactly as opening each "
    "would — their rows are all that is written; the open session, Open Recent and the files "
    "beside your videos are left alone. If a best lap or a row's trust changes too, the line says "
    "so. Closing this window stops it.")


def _update_summary_text(summary: dict) -> tuple[str, str]:
    """(line, hover) for a finished or cancelled Update run (`IdealUpdater.finished`): how many
    rows were updated, how many changed more than their ideal and how, which were kept whole
    (`library.REMEASURE_KEPT`) and which could not be measured; the hover names each of those rows."""
    failed = summary.get("failed") or []
    kept = summary.get("kept") or []
    diffs = [(a, _library.remeasure_changes(b, a)) for b, a in summary.get("changed") or []]
    parts = [f"{len(summary.get('updated') or [])} updated"]
    # A trust tag that changed, by what the row reads as now: "trusted", or its new tag.
    now: dict[str, int] = {}
    for _a, d in diffs:
        if "trust" in d:
            label = d["trust"][1] or "trusted"
            now[label] = now.get(label, 0) + 1
    parts += [f"{k} now read{'s' if k == 1 else ''} as {label}" for label, k in now.items()]
    bests = sum(1 for _a, d in diffs if "best" in d)
    if bests:
        parts.append(f"{_plural(bests, 'best lap')} changed")
    counts = sum(1 for _a, d in diffs if set(d) == {"lap_count"})
    if counts:
        parts.append(f"{_plural(counts, 'lap count')} changed")
    # A personal best those changes moved (`library.pb_changes`), named as the Library names it.
    pbs = [f"your {track}{', ' + _library.ROTATION_WORDS[way] if way else ''} best is now "
           f"{fmt_time(best)}" for track, way, best in summary.get("pbs") or []]
    parts += pbs
    if kept:
        # Not a failure: it measured, and the row it would have replaced is the truer one.
        parts.append(f"{len(kept)} kept: "
                     + ("its circuit is" if len(kept) == 1 else "their circuits are")
                     + " no longer saved")
    if failed:
        parts.append(f"{len(failed)} could not be measured")
    text = " · ".join(parts)
    if summary.get("cancelled"):
        # A run stopped before it wrote anything (a Clear library stops it, and takes the rows it
        # wrote with it) has nothing to count.
        text = f"Stopped: {text}" if parts != ["0 updated"] else "Stopped."
    lines = []
    for a, d in diffs:
        what = []
        for key, (old, new) in d.items():
            if key == "best":
                what.append(f"best lap {fmt_time(old) if old is not None else '—'} → "
                            f"{fmt_time(new) if new is not None else '—'}")
            elif key == "lap_count":
                what.append(f"laps {old} → {new}")
            else:
                what.append(f"{old or 'trusted'} → {new or 'trusted'}")
        lines.append(f"{_library.entry_name(a)}: " + ", ".join(what))
    if lines:
        lines.insert(0, "Changed beyond the ideal lap, as re-opening would have changed them:")
        lines += [p[:1].upper() + p[1:] + "." for p in pbs]
    if kept:
        lines.append("Kept as they were:")
        lines.extend(f"{_library.entry_name(r)}: {_library.REMEASURE_KEPT}" for r in kept)
    if failed:
        lines.append("Not updated, left as they were:")
        lines.extend(f"{_library.entry_name(r)}: {why}" for r, why in failed)
    return text, "\n".join(lines)


def _summary_left(summary: dict, index: dict) -> dict:
    """`summary` (an Update run's) counting only the rows `index` still holds: a Forget or a Clear
    after the run ended (or that stopped it) takes its rows out of the line, never into "could not
    be measured". A personal best the run moved is kept only while the track's best still is it."""
    # A row counts as updated only while the library holds it at the version the run wrote: a
    # Restore that set it back to an older one undid that update.
    held = {e.get("fingerprint"): e.get("ideal_version") for e in index.get("entries", [])}

    def stands(row: dict) -> bool:
        fp = row.get("fingerprint")
        return fp in held and held[fp] == row.get("ideal_version")

    pbs = []
    for track, way, best in summary.get("pbs") or []:
        now = (_library.track_summary(_library.one_way(index, way), track) or {}).get("best")
        if now is not None and abs(float(now) - float(best)) < 5e-4:
            pbs.append((track, way, best))
    return {**summary,
            "updated": [r for r in summary.get("updated") or [] if stands(r)],
            "changed": [(b, a) for b, a in summary.get("changed") or [] if stands(a)],
            "failed": [(r, why) for r, why in summary.get("failed") or []
                       if r.get("fingerprint") in held],
            "kept": [r for r in summary.get("kept") or [] if r.get("fingerprint") in held],
            "pbs": pbs}


def _ideal_elsewhere_tip(theo: float | None) -> str:
    """The Ideal cell's hover for a row this window's Update found another recording at the path
    of (`IdealUpdater.another_recording`): its number stays muted, and re-opening the file there
    would open that other outing, so the hover says what the Update line's hover says of it."""
    if theo is None:
        return (f"Ideal lap: not stored for this recording.\nIt was analyzed by an older Pacer, "
                f"and {_library.REMEASURE_OTHER}, so it cannot be measured again from it.")
    return (f"Ideal lap measured by an older Pacer — {_library.REMEASURE_OTHER}, so this ideal "
            "cannot be updated from it.\nThe ideal-lap maths has changed between versions of "
            "Pacer, so this number may not compare with the ideals measured today.")

# NUM_ROLE is studio.widgets' (it owns the shared numeric-sort cell `_NumItem` reads); the two
# files each declared their own `Qt.UserRole` literal for the same job. `_NumItem` keeps its local
# name — this dialog never sets the sort DIRECTION flag, so it wants the base class's "blanks last
# ascending, first descending", which is exactly what its old None-as-+inf trick produced.
PATHS_ROLE = Qt.UserRole + 1    # the entry's file path list (on the Date cell)
TRACK_ROLE = Qt.UserRole + 2    # the entry's track name, raw (on the Date cell)
MISSING_ROLE = Qt.UserRole + 3  # True if the recording's file(s) are missing (on the Date cell)
FP_ROLE = Qt.UserRole + 4       # the entry's fingerprint key (on the Date cell), for forget/remove
FILTER_ROLE = Qt.UserRole + 5   # lower-cased "track date" haystack for the search box (on Date)
COND_ROLE = Qt.UserRole + 6     # the row's session-record conditions tag, "" if untagged (on Date)
HAS_RECORD_ROLE = Qt.UserRole + 7  # True when the row HAS a session record at all (on Date)
KEEP_ROLE = Qt.UserRole + 8     # (", <way>", trust tag): what survives eliding (on Track)
STALE_ROLE = Qt.UserRole + 9    # True on an Ideal-lap cell another ideal version measured (muted)

# The track-filter combo's two sentinels (a real track name never equals either): "all tracks" at
# index 0, and an UNKNOWN-TRACK bucket appended when some recording's circuit isn't in the track
# registry. The registry ships with about one circuit, so those rows are the common case — without
# the bucket the combo simply cannot reach them (2 of 3 on the QA index).
_ALL_TRACKS = "All tracks"
_UNKNOWN_TRACK = "Unknown track"

# The widest the track filter may grow. A QComboBox sizes itself to its LONGEST item, and a track
# is named by the user (File ▸ Save as track…, which offers the recording's file name): one 80-
# character name squeezed the search box beside it to 27 px at the dialog's default 740 px, and a
# 120-character one to 19 px while widening the dialog to 974 px. 280 px holds a 36-character name
# whole (273 px), so every shorter list keeps the width it had; a longer pick is elided in the box,
# named in full on its hover, and read whole in the drop-down list, which sizes itself to its items.
TRACK_FILTER_MAX_PX = 280


class _TrackFilterCombo(QComboBox):
    """The track filter: capped at TRACK_FILTER_MAX_PX, its shown pick elided rather than cut at
    the box's edge (a capped QComboBox clips its text mid-letter), with the full name on its hover
    only while it is elided. The items keep their full text — the filter matches on it."""

    def __init__(self):
        super().__init__()
        self.setMaximumWidth(TRACK_FILTER_MAX_PX)
        self.currentIndexChanged.connect(self._sync_tip)

    def _room(self, opt: QStyleOptionComboBox) -> int:
        return self.style().subControlRect(QStyle.CC_ComboBox, opt, QStyle.SC_ComboBoxEditField,
                                           self).width()

    def _shown(self, opt: QStyleOptionComboBox) -> str:
        return self.fontMetrics().elidedText(opt.currentText, Qt.ElideRight, self._room(opt))

    def _sync_tip(self, *_):
        opt = QStyleOptionComboBox()
        self.initStyleOption(opt)
        self.setToolTip(opt.currentText if self._shown(opt) != opt.currentText else "")

    def resizeEvent(self, event):  # noqa: N802 — Qt's virtual
        super().resizeEvent(event)
        self._sync_tip()

    def paintEvent(self, _event):  # noqa: N802 — Qt's virtual; QComboBox's own, text elided
        p = QStylePainter(self)
        opt = QStyleOptionComboBox()
        self.initStyleOption(opt)
        p.drawComplexControl(QStyle.CC_ComboBox, opt)
        opt.currentText = self._shown(opt)
        p.drawControl(QStyle.CE_ComboBoxLabel, opt)

# The conditions filter's two sentinels, beside the four real tags. Unlike the track combo this
# vocabulary is CLOSED (session_record.CONDITIONS), so it is built once and never rebuilt — but
# "No record" is not a fifth condition, it is the absence of one, and it needs to be reachable:
# on a library that has just gained this feature it is every row, and it is the exact filter for
# "which of my sessions have I not written up yet?".
_ALL_CONDITIONS = "All conditions"
_NO_RECORD = "No record"

# The mark over the FIRST-RUN library state — a Phosphor name for theme.icon(), never a literal
# Unicode character (tests/test_glyph_vocabulary.py). It is the one icon in the app's empty states:
# this is the only one of them that is about the app rather than about a recording.
EMPTY_LIBRARY_ICON = "ph.folder-open"

# What a Track cell reads when the registry doesn't know the circuit — shown in the cell, matched by
# the search box, and the label the unknown-track filter bucket stands for. The library's own word,
# so the welcome screen's recent sessions say the same (cool/welcome-screen).
_UNKNOWN_LABEL = _library.UNKNOWN_TRACK

# Privacy disclosure — the promise in ONE LINE, and the whole account one click away (the dialog's
# "Your data & privacy…" button opens Help ▸ Your data & privacy). It was the full account here:
# ~1,000 characters, 12 wrapped lines at the app's prose measure — a third of the dialog's height —
# on every open (board review UX-9d). What it said that the Help card did not now lives where it is
# acted on: what "Clear library", "Restore…" and "Back up…" cover is on those buttons, and the
# session-records file (typed by you, never looked up online) is named on the Help card.
PRIVACY_NOTE = "Everything Pacer analyzes stays on this Mac — nothing is uploaded or shared."
PRIVACY_LINK = "Your data & privacy…"

# A PlotDataItem pen/brush for the PB line + its markers (amber accent, the app's primary).
# The pens are ACCESSORS, not constants: a pyqtgraph pen width is in DEVICE pixels
# (theme.line_width), so a module-level `mkPen(..., width=2)` freezes whatever device-pixel ratio
# was current at import — which on a Retina panel draws the PB line at half the weight the charts
# and the map draw theirs. The brush has no width and stays a constant.
_PB_BRUSH = pg.mkBrush(C.accent)


def _pb_pen():
    """The PB progression line — the same 2 logical px the chart traces use."""
    return pg.mkPen(C.accent, width=theme.line_width(2))


def _pb_symbol_pen():
    """The marker outline: surface-coloured, so overlapping session dots stay countable."""
    return pg.mkPen(C.surface, width=theme.line_width(1))


def _pb_axis_pen():
    """The axis line — and the grid, since pyqtgraph's AxisItem falls back from tickPen() to pen().
    A bare colour here would let pyqtgraph build its own one-DEVICE-pixel pen (W5-01)."""
    return pg.mkPen(C.border, width=theme.line_width(1))

def _pb_ring_pen():
    """The ring round a session that set a PB: the line's own accent, at the line's weight."""
    return pg.mkPen(C.accent, width=theme.line_width(2))


# A WET SESSION IS DRAWN HOLLOW (cool/wet-day-mark). A wet day's best lap is seconds off the dry
# ones, so on this chart it read as an unexplained hump. Its marker keeps its size, place and
# colour and loses its fill — the surface shows through — and hovers to say "Wet"; the title names
# the hollow marks only when one is plotted. Only the record's "wet" tag counts: damp and mixed are
# the driver's own in-between words, and the chart does not guess how wet they were.
_PB_WET_TAG = "wet"
_PB_WET_LEGEND = "○ wet"


def _pb_wet_pen():
    """The hollow marker's outline: the accent, so the point still reads as one of the line's."""
    return pg.mkPen(C.accent, width=theme.line_width(1.5))


# WHAT THE CHART DRAWS, NAMED FOR IT (cool/library-chart-name). It was titled "PB progression" over
# a line through EVERY session's best lap, so a slower day drew the line upward under a title that
# said the personal best had progressed there. The line stays — each session's best is the data a
# driver reads off it — and the title says so; the sessions that SET a PB (`library.pb_steps`, the
# rule the summary line above counts "N PBs" by) are ringed, so the summary's count and the rings
# are one number.
PB_CHART_TITLE = "Best lap by session"

# The row menu's first entry and the button that repeats it (see `_use_as_reference`). The hover
# says what the click does, or — greyed — why this row can't: "Not available: <reason>".
USE_AS_REFERENCE_ACTION = "Use as reference for the open session"
USE_AS_REFERENCE_BUTTON = "Use as reference"
USE_AS_REFERENCE_TIP = ("Compare the open session against this recording's best lap: the Δ charts, "
                        "the lap table and the map measure against it (Coaching ▸ Clear reference "
                        "undoes it)")
USE_AS_REFERENCE_REFUSED = "Not available: {reason}"
# ...and with NO row selected. A no-laps row can't be selected at all (it stays out of reach, see
# `_fill_rows`), so this is the button's state whenever the row the driver points at is one: it
# names the same missing thing the row menu's "Not available: no valid laps" does (w19 QA: the
# greyed button hovered empty).
USE_AS_REFERENCE_NO_ROW = "select a recording with valid laps"


# The progress-summary trend word per library.track_summary["trend"]. "single"/"none" add nothing
# (there's no trend to read from one/zero sessions) so they map to no word. "level" is the latest
# session within timing precision of the earlier PB — the debrief's own words for it.
_TREND_WORD = {"improving": "improving", "level": "level with your PB", "stalled": "off your PB"}


# The size the dialog opens at when the user has never resized it. The old 720x600 left the table a
# 139 px viewport — 4.6 rows of a 201-recording library, 2.3% of it — with the PB chart on its 150 px
# floor and a 4-line privacy paragraph, a filter row and a button row taking the rest: at 600 px
# everything is on a minimum and the layout's stretch factors never get to apply at all. 880x860
# gave the table 349 px (11.6 rows, 2.5x) with the chart at the top of its band. It is 8.50 rows
# since the session-record lines and the privacy note's prose measure (U5) took their share, with
# the chart at 181 px of its 150-200 band. 860 is the tallest round number that still opens
# UNCLAMPED on the smallest Mac this app targets (a 13" Air has ~931 px of available height;
# _SCREEN_MARGIN leaves 871). Anything smaller than that — an old
# 1280x800 panel, a half-height external display — is handled by _fit_to_screen rather than by
# opening a dialog taller than the screen. Since the privacy note became one line (board review
# UX-9d) the default shows 12.82 rows, re-measured; the size itself did not need to move.
_DEFAULT_SIZE = (880, 860)
# The PB chart's ceiling (its floor is setMinimumHeight(150) at the widget). It reads a handful of
# best-vs-date points and one empty-state sentence, so it has no use for more; without a ceiling it
# grew with every pixel the dialog gained, at the list's expense.
_PB_PLOT_MAX_H = 200
# The FLOOR under the height the dialog OPENS at. A remembered size is stored verbatim, and Qt lets
# the user drag the dialog all the way to the layout's own minimum — where the table's viewport is
# 29 px, 0.97 of ONE row of a 201-recording library, and (since the size is remembered) every future
# open comes back that way. This is the measured height at which the table shows 5 rows at the
# dialog's NARROWEST width, 581 px, where the privacy note wraps tallest and so leaves the list
# least; a wider dialog gets more (6.4 rows at 719, the width the shipping dialog's button row now
# imposes). It was 680 until the session-record lines landed: the two lines under the table
# (the selected row's record + its like-for-like verdict) cost the list 1.4 rows at that width —
# 5.0 became 4.25, measured — so the floor moved with them rather than the guarantee quietly
# lapsing. That is the rule this constant is for: anything added between the table and the buttons
# re-measures this number in the same PR — and it did again when the privacy note was capped at
# the app's prose measure (U5): at 440 px the note wraps to 12 lines instead of the 9 it took at
# this width, 710 px showed 3.82 rows, and 744 is the smallest height that shows 5 (5.04). 750
# keeps about the slack 710 had (5.25 rows now, 5.32 then). It is deliberately far below the
# 860 px default — a user is allowed to want a small window — and exists only to rule out the
# sizes at which a list dialog stops showing a list. 5 rows is the bound this dialog already argued for when it rejected a
# 4.6-row default as too little: the library should never OPEN showing less list than the size that
# was called broken. The screen still overrules it (_fit_to_screen runs after), and it is applied to
# the size being OPENED, never to the size being stored — see _apply_geometry.
# RE-MEASURED when the privacy note became one line and a button (board review UX-9d): 750 at 581 px
# now shows 8.71 rows, and the layout's own minimum is 490 px. The floor stays where it is — it is a
# floor under the opening height, not a target, and nothing asked for a smaller library.
_MIN_BROWSABLE_H = 750
# The width _MIN_BROWSABLE_H was measured at — and therefore the premise the height floor RESTS on:
# height alone cannot buy rows at a width where the privacy note (a WrapLabel, so its wrapped height
# is part of the layout minimum) and the PB plot's 150 px floor eat everything the floor adds.
# 581 px is not a constraint this dialog applies; it is the layout minimum the BUTTON ROW happens to
# impose once the app wires all six file-op callbacks (see ``_wired_dialog`` in tests/test_library.py
# — an unwired two-button dialog's minimum is 234 px, and at 234x680 the table shows 1.23 rows, which
# is what QA W11-02 measured). So the number is named here and the test asserts the button row still
# grants it, rather than the comment asserting it and nothing checking. Shrink the button row below
# this and the guard fails instead of the library quietly re-opening 1 row tall.
_BROWSABLE_H_MEASURED_AT_W = 581
# Left over after clamping to the screen: room for the menu bar, the Dock and the window frame.
_SCREEN_MARGIN = 60
# Floors the clamp will not go below, so a screen that reports something tiny/bogus can never
# collapse the dialog (Qt then honours the layout's own minimum anyway).
_MIN_SIZE = (480, 420)


def _fit_to_screen(width: int, height: int, avail_w: int, avail_h: int) -> tuple[int, int]:
    """Clamp a desired dialog size to what a screen `avail_w` x `avail_h` can actually show. Pure
    (the caller supplies the screen's available geometry) so it is testable without a display, and
    applied to BOTH the default and a restored size — a size remembered on an external monitor must
    not open off-screen on the laptop panel. A non-positive available dimension (no screen) leaves
    that axis alone."""
    if avail_w > 0:
        width = min(width, max(_MIN_SIZE[0], avail_w - _SCREEN_MARGIN))
    if avail_h > 0:
        height = min(height, max(_MIN_SIZE[1], avail_h - _SCREEN_MARGIN))
    return int(width), int(height)


def _plural(n: int, noun: str) -> str:
    """"1 session" / "3 sessions" — the summary line's one pluralization helper.

    Delegates to `_signal.plural`, the shared definition (the ideal-lap disclosure is now built by
    a Qt view AND by the Qt-free export writer, so the rule had to move somewhere both can reach).
    Kept as a module-local name because this file calls it ten times."""
    return _plural_shared(n, noun)


def _backup_when(mtime: float | None) -> str:
    """" taken 2026-09-03 00:12" for a ``library.backup_summary`` mtime, or "" when it has none —
    the clause that dates the backup in the Restore confirm. Formatting lives here, not in the
    pacer-free/display-agnostic library module, which hands back a raw POSIX timestamp."""
    if not mtime:
        return ""
    try:
        return " taken " + datetime.datetime.fromtimestamp(mtime).strftime("%Y-%m-%d %H:%M")
    except (ValueError, OSError, OverflowError):
        return ""


class _KeepTailDelegate(QStyledItemDelegate):
    """The Track column's delegate: a cell carrying a ``KEEP_ROLE`` way elides its NAME, never the
    way. On a track driven both ways round the two rows differ only in that word — at the dialog's
    default 740 px a right-elided "Synthetic demo …" hid exactly it — so the cell reads
    "Synth…, anticlockwise" instead (cool/pb-per-direction). When even that does not fit, the name
    keeps its first few letters and the trust tag after the way is what gives (it is also said by
    the cell's italic). A cell without a way, or one that fits, is drawn exactly as Qt draws it;
    the tooltip leads with the full label in every case (see ``_fill_rows``)."""

    def initStyleOption(self, option, index):
        super().initStyleOption(option, index)
        way, suffix = index.data(KEEP_ROLE) or ("", "")
        text = option.text
        if not way or not text.endswith(way + suffix):
            return
        style = option.widget.style() if option.widget else QApplication.style()
        rect = style.subElementRect(QStyle.SE_ItemViewItemText, option, option.widget)
        # The style's own text margin on each side (QCommonStyle's item-view text layout).
        avail = rect.width() - 2 * (style.pixelMetric(QStyle.PM_FocusFrameHMargin, None,
                                                      option.widget) + 1)
        fm = option.fontMetrics
        if fm.horizontalAdvance(text) <= avail:
            return
        name = text[:len(text) - len(way + suffix)]
        least = fm.horizontalAdvance(name[:5] + "…")
        room = avail - fm.horizontalAdvance(way + suffix)
        if room >= least:
            option.text = fm.elidedText(name, Qt.ElideRight, room) + way + suffix
            return
        shown = fm.elidedText(name, Qt.ElideRight, least)
        option.text = shown + fm.elidedText(way + suffix, Qt.ElideRight,
                                            max(0, avail - fm.horizontalAdvance(shown)))


class _MutedWhenSelectedDelegate(QStyledItemDelegate):
    """The Ideal-lap column's delegate: a cell carrying ``STALE_ROLE`` (measured by another version
    of the ideal-lap maths) stays muted on a SELECTED row. Qt paints a selected item's text in the
    selection's own ink and ignores its foreground, so the one row the user was looking at drew
    its stale ideal in full colour and lost the cue (DECISIONS §28). There it is drawn in
    `C.text_dim`, the dimmest enabled ink, 4.80:1 on `C.sel_bg` (`C.text_muted` is 2.58:1 there);
    every other cell is drawn exactly as Qt draws it."""

    def paint(self, painter, option, index):
        if not (index.data(STALE_ROLE) and option.state & QStyle.State_Selected):
            super().paint(painter, option, index)
            return
        opt = QStyleOptionViewItem(option)
        self.initStyleOption(opt, index)
        text, opt.text = opt.text, ""
        style = opt.widget.style() if opt.widget else QApplication.style()
        style.drawControl(QStyle.CE_ItemViewItem, opt, painter, opt.widget)  # the selection band
        rect = style.subElementRect(QStyle.SE_ItemViewItemText, opt, opt.widget)
        # The style's own text margin on each side (QCommonStyle's item-view text layout).
        margin = style.pixelMetric(QStyle.PM_FocusFrameHMargin, None, opt.widget) + 1
        painter.save()
        painter.setFont(opt.font)
        painter.setPen(QColor(C.text_dim))
        painter.drawText(rect.adjusted(margin, 0, -margin, 0), int(opt.displayAlignment),
                         opt.fontMetrics.elidedText(text, Qt.ElideRight, rect.width() - 2 * margin))
        painter.restore()


class _LapTimeAxis(pg.AxisItem):
    """The PB chart's left axis, rendering its seconds values as LAP TIMES through the app's one
    time formatter. A bare numeric axis printed "69" / "70.5" while the Best lap column and the
    progress summary in the SAME frame read "1:09.905" — two formats for one quantity."""

    def tickStrings(self, values, scale, spacing):  # noqa: N802 (pyqtgraph hook)
        return [fmt_time(v) for v in values]


class _SessionDateAxis(pg.DateAxisItem):
    """The PB chart's date axis, minus the labels that would print over each other.

    pyqtgraph draws a date axis in levels — months ("Aug", "Sep") and, finer, days ("26", "31",
    "05") — and thins each level by how much of the axis its own labels fill, never one level's
    labels against another's. Measured on the three present Sandown rows (19 Jul, 30 Aug, 19 Sep)
    at the dialog's opening size: the 31 Jul day tick sat one day from the "Aug" month label and the
    two printed as "31Aug" (board review UX-9c). So a finer level's tick is dropped when its label
    would come within one SPACE_S of a coarser level's; the coarse label, the one that says which
    month, is the one kept.

    AND NOTHING FINER THAN A DAY (cool/library-same-day): the chart places a session on its date
    only (``_pb_xs``), so sessions over at most ``_DAY_TICKS_MAX_DAYS`` whole days are ticked at
    each day's middle with its ISO date, thinned to fit — keeping the days that HAVE a session
    first, so the chart's own dates are the ones labelled (the first session's always); a longer
    span keeps pyqtgraph's levels minus any under a day — never "06:00" or "59.600"."""

    _day_mode = False
    _session_days: tuple[int, ...] = ()   # UTC day numbers that hold a session (`set_session_days`)

    def set_session_days(self, xs) -> None:
        """The plotted sessions' x values: which days the ticks prefer, and how many whole days the
        chart spans (the switch between the ISO-date ticks and pyqtgraph's levels)."""
        self._session_days = tuple(sorted({math.floor(x / _DAY_S) for x in xs}))

    def tickValues(self, minVal, maxVal, size):  # noqa: N802 (pyqtgraph hook)
        days = self._session_days
        self._day_mode = (days[-1] - days[0] + 1 <= _DAY_TICKS_MAX_DAYS if days
                          else 0 < maxVal - minVal <= _DAY_TICKS_MAX_DAYS * _DAY_S)
        if self._day_mode:
            return [(_DAY_S, self._day_ticks(minVal, maxVal, size))]
        levels = [(sp, v) for sp, v in super().tickValues(minVal, maxVal, size) if sp >= _DAY_S]
        if len(levels) < 2 or maxVal <= minVal or size <= 0:
            return levels
        px = size / (maxVal - minVal)
        metrics = QFontMetrics(self.style.get("tickFont") or self.font())
        placed: list[tuple[float, float]] = []   # (centre px, half width px), coarser levels
        out = []
        for spacing, values in levels:
            kept, mine = [], []
            for value, text in zip(values, self.tickStrings(values, self.scale, spacing),
                                   strict=True):
                x, half = (value - minVal) * px, metrics.horizontalAdvance(text) / 2
                if all(abs(x - x0) >= half + half0 + theme.SPACE_S for x0, half0 in placed):
                    kept.append(value)
                    mine.append((x, half))
            out.append((spacing, kept))
            placed += mine
        return out

    def _day_ticks(self, minVal, maxVal, size) -> list[float]:
        """Each UTC day's middle inside the range — or, when the ISO labels would come within a
        SPACE_S of each other, a subset at least that far apart, chosen days-with-a-session first
        (in date order, so the first session's day always), then the empty days between."""
        days = [d for d in range(math.floor(minVal / _DAY_S), math.floor(maxVal / _DAY_S) + 1)
                if minVal <= (d + 0.5) * _DAY_S <= maxVal]
        if not days or size <= 0:
            return [(d + 0.5) * _DAY_S for d in days]
        label = QFontMetrics(self.style.get("tickFont") or self.font()).horizontalAdvance(
            "0000-00-00") + theme.SPACE_S
        every = max(1, math.ceil(label / (size * _DAY_S / (maxVal - minVal))))
        held = set(self._session_days)
        chosen: list[int] = []
        for d in [d for d in days if d in held] + [d for d in days if d not in held]:
            if all(abs(d - c) >= every for c in chosen):
                chosen.append(d)
        return [(d + 0.5) * _DAY_S for d in sorted(chosen)]

    def tickStrings(self, values, scale, spacing):  # noqa: N802 (pyqtgraph hook)
        if not self._day_mode:
            return super().tickStrings(values, scale, spacing)
        return [datetime.datetime.fromtimestamp(v, datetime.UTC).date().isoformat()
                for v in values]


# The row words live in studio/library.py now (Qt-free), shared with the welcome screen's recent
# sessions; the dialog keeps its own names for them.
_entry_missing = _library.entry_missing
_missing_footage_text = _library.missing_footage_text
_entry_name = _library.entry_name


def _entry_junk(entry: dict) -> bool:
    """True iff `entry` has no valid laps — nothing to time, chart or open, so the dialog greys +
    quarantines it. An UNKNOWN TRACK is NOT junk: the track registry ships with about one circuit,
    so a recording it doesn't recognise is the COMMON case, and that recording still has real laps,
    a real best and a real file to re-open. It renders as "unknown track" with the row's usual trust
    tag (``library.trust_label`` → "provisional" while the start line is auto-fitted)."""
    return not entry.get("lap_count")


def _entry_tooltip(entry: dict) -> str:
    """Row hover text naming WHICH recording a row is: filename, full path, and the extra-chapter
    count for a multi-chapter recording. None of the four columns names a file (two same-day
    sessions on the same unknown track otherwise read as the same row) though the index carries
    both — this is the affordance Open Recent already gives its entries."""
    paths = entry.get("paths") or []
    lines = [_entry_name(entry)]
    if paths:
        lines.append(paths[0])
        if len(paths) > 1:
            lines.append(f"+ {_plural(len(paths) - 1, 'more chapter')}")
    return "\n".join(lines)


# What a row with NO session record says, in the two places it has to be said. Neither is a dash:
# nothing is missing from the data, there is simply a note nobody has written, and the difference
# between those two matters on a screen whose whole subject is what was and was not recorded.
_NO_RECORD_TIP = (
    "No session record for this recording.\n"
    "Select it and use “Session record…” to write down the conditions, the tyres and the setup — "
    "it is what makes this row comparable with the others.")
_NO_RECORD_LINE = (
    "No session record — nothing written down about the conditions, the tyres or the kart.")


def _record_cell_tip(record: dict | None) -> str:
    """The hover for the Conditions / Tyres cells: the WHOLE record, one clause per line, or the
    invitation when there is none. The two cells show one value each and the record holds seven
    more; a hover that repeated the cell would be the column saying its own name twice."""
    if not record:
        return _NO_RECORD_TIP
    lines = [line for line in (_records.conditions_text(record), _records.kart_no_text(record),
                               _records.tyre_text(record), _records.pressure_text(record),
                               _records.kart_text(record)) if line]
    notes = (record.get("notes") or "").strip()
    if notes:
        lines.append(notes)
    return "\n".join(lines) if lines else _NO_RECORD_TIP


def _ideal_cell(entry: dict) -> tuple[float | None, str | None, str | None]:
    """(value, why-there-is-none-or-why-it-is-muted, ``library.ideal_stale``) for the Ideal-lap
    cell.

    A number when the entry holds a real stitched ideal — with ``_IDEAL_OTHER_BUILD_TIP`` as its
    reason when another version of the ideal-lap maths measured it (the cell is then muted).
    Otherwise ``(None, reason)`` for the two states where printing one would be a lie rather than a
    lap time:

      * the entry has no stored ``theoretical`` — THIS build found no corners (its own stamp), or
        an older Pacer wrote the row: the migration retired a pre-v3 value that was a copy of
        ``best`` (see studio/library.py), or an older build found no corner partition;
      * the ideal came out equal to the best lap, which means one lap won every segment.

    The dialog is PACER-FREE and reads a plain dict, so it cannot call ``ideal_donor_lap_id()``
    the way export_data and the Stats tile do. Equality with ``best`` is that state's signature:
    the composite is a sum of per-segment minima over the clean laps, so it ties the best lap
    exactly when one lap supplied every one of them, and any genuinely stitched ideal is strictly
    faster (1.37 s on D24 one chapter and 1.49 s on three). A degenerate session ALSO writes the tie
    through ``Session.library_entry``, which is why this is checked on read."""
    theo, best = entry.get("theoretical"), entry.get("best")
    stale = _library.ideal_stale(entry, corner_model.IDEAL_VERSION)
    if theo is None:
        why = {None: _IDEAL_NO_CORNERS_TIP, "older": _IDEAL_STALE_TIP}.get(
            stale, _IDEAL_NEWER_NONE_TIP)
        return None, why, stale
    if best is not None and abs(float(theo) - float(best)) <= _IDEAL_SAME_S:
        return None, _IDEAL_ONE_DONOR_TIP, stale
    if stale:
        return float(theo), _IDEAL_OTHER_BUILD_TIP.format(
            "an older" if stale == "older" else "a newer"), stale
    return float(theo), None, None


def _date_sort_key(entry: dict) -> float | None:
    """A sortable numeric key for a row's Date cell: the ordinal (days) of its "YYYY-MM-DD" date,
    plus its start time within that day — the order `library.recency_key` gives the welcome
    screen, as one number for the _NumItem path the time columns share. A row of a race day with
    a start lands in the upper half of its day (``+0.5 + time-of-day / 2``), so ascending it sorts
    after an untimed row of the same day and descending (the default) before it, as
    `recency_key` puts it. None (no date) → None (sorts last)."""
    date = entry.get("date")
    if not date:
        return None
    try:
        y, m, d = (int(x) for x in date.split("-"))
        day = float(datetime.date(y, m, d).toordinal())
    except (ValueError, TypeError):
        return None
    start = _library.row_start_ms(entry)
    if start is None:
        return day
    t = datetime.datetime.fromtimestamp(start / 1000.0)     # LOCAL, as `when_text` prints it
    tod = t.hour * 3600 + t.minute * 60 + t.second + t.microsecond / 1e6   # ms kept: ties stay ties
    return day + 0.5 + tod / 86400.0 / 2


def _epoch_seconds(date: str) -> float | None:
    """UTC epoch SECONDS at midnight of a "YYYY-MM-DD" date — the x value for the PB chart's
    DateAxisItem (which expects POSIX timestamps). None on a malformed date."""
    try:
        y, m, d = (int(x) for x in date.split("-"))
        dt = datetime.datetime(y, m, d, tzinfo=datetime.UTC)
        return dt.timestamp()
    except (ValueError, TypeError):
        return None


# SESSIONS ON ONE DATE (cool/library-same-day). Every session sat at its date's midnight, so a race
# day — several heats, several recordings, one date — drew its points on ONE vertical line, and the
# date axis zoomed into that zero-width span and ticked it in sub-seconds ("59.600 … 01:00:00").
# The chart claims a DAY and nothing finer: a date's sessions are spread across their day in the
# order they were driven (`library.pb_points`: the first fix's clock, where the row stores it),
# n sessions at (k + 1) / (n + 1) of it, and the axis ticks whole days. Placing them at their clock
# instead was weighed: two heats 40 minutes apart then sit 3 % of a day apart, on one line again at
# any span past a day, and the axis would need hours to say where — so the order, not the clock.
_DAY_S = 86400.0
# Up to this span the axis ticks each day at its middle with its ISO date ("2026-06-01"), the label
# the table's Date column prints; past it, pyqtgraph's own month/day levels, minus any finer level.
_DAY_TICKS_MAX_DAYS = 14
# The x margin either side of the first and last day: under half a day, so one day's chart shows
# that day's label alone and not its neighbours' at the edges.
_PB_X_PAD_DAYS = 0.45


def _pb_xs(points: list[tuple[str, int | None, float]]) -> list[float]:
    """The PB chart's x for each of `points` (``library.pb_points``, in driven order): within its
    date's UTC day at (k + 1) / (n + 1) for the k-th of that date's n sessions; NaN for a
    malformed date."""
    per_day: dict[str, int] = {}
    for date, _start, _best in points:
        per_day[date] = per_day.get(date, 0) + 1
    seen: dict[str, int] = {}
    xs = []
    for date, _start, _best in points:
        k = seen.get(date, 0)
        seen[date] = k + 1
        midnight = _epoch_seconds(date)
        xs.append(math.nan if midnight is None
                  else midnight + _DAY_S * (k + 1) / (per_day[date] + 1))
    return xs


def _pb_x_range(xs: list[float]) -> tuple[float, float]:
    """The chart's x range: the whole days its sessions fall on, padded — by under half a day
    while the axis ticks dates (an empty day pulled in at either end would take a label from the
    chart's own first or last session), by 5 % of a longer span."""
    lo = math.floor(min(xs) / _DAY_S) * _DAY_S
    hi = (math.floor(max(xs) / _DAY_S) + 1) * _DAY_S
    pad = _PB_X_PAD_DAYS * _DAY_S
    if (hi - lo) / _DAY_S > _DAY_TICKS_MAX_DAYS:
        pad = max(pad, 0.05 * (hi - lo))
    return lo - pad, hi + pad


def _pb_y_range(ys: list[float]) -> tuple[float, float]:
    """The chart's y range, centred on the bests: at least ±1 s, so a series flatter than that (one
    session, or a race day's heats 0.09 s apart) is not drawn as a cliff, else ±0.55 of the spread
    (a tenth of padding, so no marker sits on the frame). One rule, continuous: a 1.9 s spread and
    a 2.1 s spread are drawn about the same size."""
    lo, hi = min(ys), max(ys)
    mid, half = (lo + hi) / 2, max(1.0, 0.55 * (hi - lo))
    return mid - half, mid + half


class LibraryDialog(QDialog):
    """The File ▸ Library… dialog. `index` is a loaded ``studio.library`` index dict;
    `open_recording` is called with an entry's `paths` list to re-open it (the app passes its
    guarded `_load`). The dialog closes itself before re-opening so the reload happens against
    the main window, not behind a modal.

    Every control that touches the FILESYSTEM is dependency-injected and optional — forget / clear /
    reveal / back up / restore, plus the `backup_info` query behind Restore… — so the dialog itself
    stays pacer-free and file-op-free (and therefore hermetic in tests), and any control whose
    callback is absent simply isn't built."""

    def __init__(self, index: dict, open_recording: Callable[[list[str]], None],
                 parent=None,
                 forget_recording: Callable[[dict], dict] | None = None,
                 clear_library: Callable[[], dict] | None = None,
                 reveal_library: Callable[[], None] | None = None,
                 backup_library: Callable[[], None] | None = None,
                 restore_library: Callable[[], dict] | None = None,
                 backup_info: Callable[[], dict | None] | None = None,
                 act_notice: Callable[[], str | None] | None = None,
                 records: dict | None = None,
                 edit_record: Callable[[dict], dict] | None = None,
                 reload_records: Callable[[], dict] | None = None,
                 manage_tracks: Callable[..., None] | None = None,
                 show_privacy: Callable[[], None] | None = None,
                 use_as_reference: Callable[[dict], None] | None = None,
                 reference_refusal: Callable[[dict], str | None] | None = None,
                 ideal_updater=None, empty_lead: str | None = None):
        super().__init__(parent)
        # A sentence the EMPTY library's state leads its body with: the demo's (it saves nothing,
        # `library_controller.DEMO_DEBRIEF_LINE`), so "No recordings analysed yet." over the demo
        # that was just analysed says why. The app owns the wording; the dialog only places it.
        self._empty_lead = empty_lead
        self.setWindowTitle(f"{APP_NAME} — session library")
        self._index = index
        self._open_recording = open_recording
        # SESSION RECORDS — the same data + action split as `index` + `open_recording`, one level
        # out: `records` is a loaded ``studio.session_record`` store (DATA, read here and never
        # written), `edit_record` opens the editor for one library entry and returns the fresh
        # store (the ACTION, owned by the app so this dialog stays file-op-free and hermetic), and
        # `reload_records` re-reads the store after a mutation this dialog did not make — a clear,
        # a restore or a forget, all three of which touch the records as well as the index. Absent
        # callbacks degrade cleanly: the columns still render from whatever `records` holds, and
        # the controls that would write simply aren't built.
        self._records = records if isinstance(records, dict) else _records.empty_store()
        self._edit_record = edit_record
        self._reload_records = reload_records
        # Privacy controls (optional — the dialog degrades to browse-only when not injected, e.g. in
        # a bare test). Each callback OWNS the destructive act (index write + sidecar delete / index
        # wipe, all guarded in the app) and RETURNS the fresh index so the dialog re-renders from it.
        self._forget_recording = forget_recording
        self._clear_library = clear_library
        # Data-portability controls (optional). Reveal opens the app-support folder in Finder; back
        # up copies library.json to a chosen path. The app OWNS both file ops (dialog stays
        # pacer-free / file-op-free); neither mutates the index, so no re-render is needed.
        self._reveal_library = reveal_library
        self._backup_library = backup_library
        # RESTORE — the other half of "Back up…": `restore_library` puts the automatic
        # ``library.json.bak`` back (the app owns the file op and returns the fresh index, like
        # clear does), and `backup_info` reports what that backup holds (a ``library.backup_summary``
        # dict, or None when there is nothing restorable) so the confirm can name BOTH sides of the
        # swap. Data + action, the same split as `index` + `open_recording`; the dialog stays
        # file-op-free, which is also what keeps it hermetic in tests.
        self._restore_library = restore_library
        self._backup_info = backup_info
        # What the last Clear, Restore… or Forget ended on when it did not do all it said (None
        # when it did): the app's status bar carries it too, but behind this modal; shown here in
        # the line under the list (`_show_act_notice`).
        self._act_notice = act_notice
        # SAVED TRACKS — a different store from this index (tracks.json, the circuits pacer
        # auto-detects), reached from here because this dialog is already where the app answers
        # "what has pacer remembered about my driving?". The note below names that file, and the
        # Track column and filter are read off these names. Injected like every other act, so this
        # dialog neither opens the manager's store nor knows its rules.
        self._manage_tracks = manage_tracks
        # Help ▸ Your data & privacy, opened from beside the one-line note (injected: the card
        # belongs to the window's Help menu, not to this dialog).
        self._show_privacy = show_privacy
        # USE A ROW AS THE OPEN SESSION'S REFERENCE — "my best of the season beside today's" in
        # one gesture, where it took Coaching ▸ Load reference recording… and an OS picker that
        # names files by GoPro number. Data + action like `open_recording`: `reference_refusal`
        # says why a row can't be offered (``library.reference_refusal``'s words, None when it
        # can), `use_as_reference` starts the app's one reference loader. Both or neither.
        self._use_as_reference = use_as_reference if reference_refusal is not None else None
        self._reference_refusal = reference_refusal
        self._backup = self._read_backup_info()
        self._entries = list(index.get("entries", []))

        root = QVBoxLayout(self)
        root.setContentsMargins(12, 12, 12, 12)
        root.setSpacing(8)

        self._title = QLabel(_plural(len(self._entries), "analyzed recording"))
        self._title.setProperty("role", "PanelHeader")
        root.addWidget(self._title)

        # ----- filter row: live search (track/date substring) + a per-track combo. Makes the
        # library usable at 50–200 sessions (the 4-column sortable table alone doesn't).
        filter_row = QHBoxLayout()
        filter_row.setSpacing(8)
        self.search = QLineEdit()
        self.search.setPlaceholderText("Search track or date…")
        self.search.setClearButtonEnabled(True)
        self.search.textChanged.connect(self._apply_filter)
        filter_row.addWidget(self.search, 1)
        self.track_filter = _TrackFilterCombo()
        self.track_filter.addItem(_ALL_TRACKS)
        for name in self._distinct_tracks():
            self.track_filter.addItem(name)
        self.track_filter.currentIndexChanged.connect(self._apply_filter)
        filter_row.addWidget(self.track_filter)
        # …and the CONDITIONS filter beside it, which is the one this whole feature exists for:
        # "was I comparing like for like?" is answered by narrowing the table to one kind of day
        # and reading the times that survive. A closed vocabulary, so unlike the track combo it is
        # built once (see _ALL_CONDITIONS / _NO_RECORD).
        self.condition_filter = QComboBox()
        self.condition_filter.addItem(_ALL_CONDITIONS, "")
        for tag in _records.CONDITIONS:
            self.condition_filter.addItem(_records.CONDITION_LABELS[tag], tag)
        self.condition_filter.addItem(_NO_RECORD, _NO_RECORD)
        self.condition_filter.setToolTip(
            "Show only sessions you recorded as this kind of day — or the ones with no session "
            "record yet. Conditions are typed in File ▸ Session record…; Pacer never fetches them.")
        self.condition_filter.currentIndexChanged.connect(self._apply_filter)
        filter_row.addWidget(self.condition_filter)
        root.addLayout(filter_row)

        # ----- UPDATE THE IDEALS AN OLDER PACER MEASURED (cool/library-update-ideals): one quiet
        # line, shown only while there is something to say. The run is the app's
        # (`LibraryController.IdealUpdater`, injected like every other act: start / cancel /
        # running, progress and finished signals), so this dialog still writes nothing and stays
        # pacer-free. Closing the dialog cancels a run (`done`).
        self._updater = ideal_updater
        self._update_summary: dict | None = None
        update_row = QHBoxLayout()
        update_row.setSpacing(8)
        root.addLayout(update_row)
        self.update_line = QLabel("")
        self.update_line.setFont(theme.mono_font(11))
        self.update_line.setProperty("role", "Hint")
        update_row.addWidget(self.update_line)
        self.update_btn = QPushButton(UPDATE_BUTTON)
        self.update_btn.setAutoDefault(False)
        self.update_btn.clicked.connect(self._on_update_clicked)
        update_row.addWidget(self.update_btn)
        update_row.addStretch(1)
        if self._updater is not None:
            self._updater.progress.connect(self._on_update_progress)
            self._updater.row_written.connect(self._on_row_written)
            self._updater.finished.connect(self._on_update_finished)
        self._sync_update_line()

        # ----- the sortable recordings table
        self.table = QTableWidget(len(self._entries), len(_HEADERS))
        self.table.setHorizontalHeaderLabels(_HEADERS)
        self.table.verticalHeader().setVisible(False)
        self.table.setSelectionBehavior(QTableWidget.SelectRows)
        self.table.setSelectionMode(QTableWidget.SingleSelection)
        self.table.setEditTriggers(QTableWidget.NoEditTriggers)
        # Tab LEAVES the table (its arrows already move the row): with Qt's default it walked the
        # cells forever, and Open, Use as reference and Close were out of the keyboard's reach.
        self.table.setTabKeyNavigation(False)
        self.table.setAlternatingRowColors(True)
        # theme.GRID_ROW_H, not Qt's default 30. This grid's ROW is the click target (SelectRows +
        # SingleSelection, and a double-click OPENS the recording), so its height is the app's
        # control height by the same argument the Laps and Corners grids take it. The 30 it stood
        # at was not a decision anyone made — it is QHeaderView's stock default, and it was the
        # last of the app's three grid heights still written by nobody (#193 named this exact
        # one-line change in its own guard's prose and deliberately did not assert it, so `main`
        # did not depend on this lane landing; the assertion goes in with the fix).
        self.table.verticalHeader().setDefaultSectionSize(theme.GRID_ROW_H)
        hdr = self.table.horizontalHeader()
        hdr.setSectionResizeMode(_COL_TRACK, QHeaderView.Stretch)
        self._track_delegate = _KeepTailDelegate(self.table)
        self.table.setItemDelegateForColumn(_COL_TRACK, self._track_delegate)
        self._theo_delegate = _MutedWhenSelectedDelegate(self.table)
        self.table.setItemDelegateForColumn(_COL_THEO, self._theo_delegate)
        for col in (_COL_DATE, _COL_LAPS, _COL_BEST, _COL_THEO, _COL_COND, _COL_TYRES):
            hdr.setSectionResizeMode(col, QHeaderView.ResizeToContents)
        # The sample's mechanism, on the columns it is about (see the header-tip constants).
        for col, tip in ((_COL_LAPS, _LAPS_HEADER_TIP), (_COL_BEST, _BEST_HEADER_TIP),
                         (_COL_THEO, _THEO_HEADER_TIP), (_COL_COND, _COND_HEADER_TIP),
                         (_COL_TYRES, _TYRES_HEADER_TIP)):
            self.table.horizontalHeaderItem(col).setToolTip(tip)
        self._fill_rows()
        self.table.setSortingEnabled(True)
        # Newest-first so the auto-selected (first usable) row is the most recent recording.
        self.table.sortItems(_COL_DATE, Qt.DescendingOrder)
        self.table.itemSelectionChanged.connect(self._on_selection)
        self.table.itemDoubleClicked.connect(lambda _it: self._open_selected())
        # Right-click a row → "Use as reference…" and "Forget this recording" (removes it from the
        # index + deletes its sidecar). Wired when either callback is injected.
        if self._forget_recording is not None or self._use_as_reference is not None:
            self.table.setContextMenuPolicy(Qt.CustomContextMenu)
            self.table.customContextMenuRequested.connect(self._on_context_menu)
        # ⌫ / Delete on the selected row: the menu's Forget, from the keyboard (a Mac keyboard has
        # no menu key, so the right-click menu was the only way in). Bound on the TABLE alone, so
        # ⌫ in the search box still edits its text, and through `_forget_row`, so the key asks the
        # menu's own confirmation (default No) and stops a running Update exactly as the item does.
        if self._forget_recording is not None:
            for sc in (QShortcut(QKeySequence(Qt.Key_Backspace), self.table),
                       QShortcut(QKeySequence(Qt.Key_Delete), self.table)):
                sc.setContext(Qt.WidgetShortcut)
                sc.activated.connect(self._forget_selected)
        root.addWidget(self.table, 3)

        # THE ONE "there is nothing in this table" SURFACE, for both of the ways that happens.
        #
        # A filter that matches nothing hides every row, and a table of hidden rows is just blank
        # space — say so, and name the way back out. An EMPTY INDEX had no state at all: on a
        # genuinely fresh library the dialog opened 900x520 with "0 analyzed recordings", a search
        # box, and a four-column table whose body was an entirely blank 336 px void, over a chart
        # pane reading "Select a recording to see its track's PB progression" — instructing an
        # action that cannot be performed, while the neighbouring "Back up library…" answered
        # honestly (QA D4-07 / D2-03). Both states now REPLACE the table (same stretch), because
        # leaving an empty grid on screen beside the sentence explaining it is the void again.
        # Both senses go through the app's ONE empty-state object, so this dialog's states are the
        # same object as the four panels' — headline in its own slot at EMPHASIS, body at the app's
        # one measure. Only the EMPTY-INDEX sense carries the icon: it is the app's first-run
        # answer, the one state that is about the LIBRARY rather than about a filter.
        self._empty_note = EmptyState("", icon=EMPTY_LIBRARY_ICON)
        self._empty_note.setVisible(False)
        root.addWidget(self._empty_note, 3)
        self._show_empty_note(len(self._entries), "", _ALL_TRACKS)

        # ----- WHERE A MISSING ROW'S FOOTAGE WAS, and the way back (QA VIEW-6): shown only while
        # such a row is selected, directly under it, because it is the one thing to say about that
        # row before anything else. Hidden, it takes no room; shown, it costs the list 0.8 of a row
        # at the default size and 0.5 at _MIN_BROWSABLE_H, measured with the owner's D24 row at 2x.
        self.missing_line = QLabel("")
        self.missing_line.setWordWrap(True)
        self.missing_line.setFont(theme.mono_font(11))
        self.missing_line.setProperty("role", "Hint")
        self.missing_line.setVisible(False)
        root.addWidget(self.missing_line)

        # ----- light cross-session progress summary for the selected track (the 2nd/3rd-visit
        # hook: "N sessions · best … · M PBs · improving"). Reads library.track_summary (trustworthy
        # subset); honest — it never counts a provisional/estimated/dropout best as the best.
        self._summary = QLabel("")
        self._summary.setWordWrap(True)
        self._summary.setFont(theme.mono_font(11))
        self._summary.setProperty("role", "Note")
        root.addWidget(self._summary)

        # ----- the selected row's SESSION RECORD, in two lines, because they answer two different
        # questions and only the second one is the reason this feature exists.
        #
        #   * `_record_line` — WHAT was recorded (conditions, tyres, pressures, kart), or the one
        #     sentence saying nothing was. A row that has no record must read as an invitation, not
        #     as a grid of dashes: dashes look like missing DATA, and there is no data missing —
        #     there is a note nobody has written yet.
        #   * `_compare_line` — WHETHER this row and the row holding the track's best lap were the
        #     same kind of day on the same kind of kart (``session_record.comparable``). The table
        #     above ranks best laps across a season; this is the only thing on screen that says
        #     whether that ranking is a ranking of driving. It is silent when there is nothing to
        #     compare (one of the two has no record) rather than claiming either answer, and silent
        #     when the selected row IS the track's best — a session cannot be unlike itself.
        self._record_line = QLabel("")
        self._record_line.setWordWrap(True)
        self._record_line.setFont(theme.mono_font(11))
        self._record_line.setProperty("role", "Note")
        root.addWidget(self._record_line)
        self._compare_line = QLabel("")
        self._compare_line.setWordWrap(True)
        self._compare_line.setFont(theme.mono_font(11))
        self._compare_line.setProperty("role", "Hint")
        root.addWidget(self._compare_line)

        # ----- per-track PB-progression mini-chart (best lap vs recording date)
        self._pb_title = QLabel(PB_CHART_TITLE)
        self._pb_title.setProperty("role", "PanelHeader")
        # It names the user's track in full: on one line a 120-character name set the dialog's
        # minimum width (936 px against its default 740). It wraps instead, like the summary above.
        self._pb_title.setWordWrap(True)
        root.addWidget(self._pb_title)
        self.pb_plot = pg.PlotWidget(axisItems={
            "bottom": _SessionDateAxis(orientation="bottom"),
            # Lap times, not decimal seconds — the same formatter the Best lap column uses, so the
            # axis and the table two rows above it read the same way. Hence no "(s)" in the label.
            "left": _LapTimeAxis(orientation="left")}, **NO_PLOT_MENU)
        self.pb_plot.setBackground(C.surface)
        self.pb_plot.setMinimumHeight(150)
        # …and a CEILING, so the chart lives in a fixed 150–200 px band. The floor alone decided the
        # whole layout: at 600 px tall everything was on its minimum (the stretch factors never got
        # to apply, and the table's share was 139 px = 4.6 rows), while every pixel the dialog gained
        # grew the chart too (234 px at 860, 370 px at 1200) to draw the same handful of dots. With
        # the ceiling in place the chart still yields FIRST when space is tight (stretch 2 vs the
        # table's 3) and stops growing once it has enough, so the list — the reason this dialog
        # exists — takes everything else: 11.6 rows at the new default, ~23 at 1200 px.
        self.pb_plot.setMaximumHeight(_PB_PLOT_MAX_H)
        self.pb_plot.setLabel("left", "best lap")
        self.pb_plot.getAxis("left").enableAutoSIPrefix(False)
        self.pb_plot.showGrid(x=True, y=True, alpha=0.12)
        # No pyqtgraph chrome on a read-only mini-chart: the hover "A" auto-range button and the
        # right-click plot menu are developer affordances, not part of this dialog.
        self.pb_plot.getPlotItem().hideButtons()
        self.pb_plot.setMenuEnabled(False)
        for side in ("left", "bottom"):
            ax = self.pb_plot.getAxis(side)
            ax.setPen(_pb_axis_pen())
            ax.setTextPen(C.text_dim)
            ax.setTickFont(theme.mono_font(11))
        # ONE reusable curve item (line + markers); its data is swapped per selected track.
        self._pb_curve = pg.PlotDataItem(
            pen=_pb_pen(), symbol="o", symbolSize=7,
            symbolBrush=_PB_BRUSH, symbolPen=_pb_symbol_pen())
        self.pb_plot.addItem(self._pb_curve)
        # …a hollow marker over each wet session's (see _PB_WET_TAG), the one item that hovers…
        self._pb_wet = pg.ScatterPlotItem(
            symbol="o", size=7, pen=_pb_wet_pen(), brush=pg.mkBrush(C.surface),
            hoverable=True, tip=lambda x, y, data: data)
        self.pb_plot.addItem(self._pb_wet)
        # …and a ring round each session that set a PB (PB_CHART_TITLE), drawn over its marker.
        self._pb_rings = pg.ScatterPlotItem(symbol="o", size=15, pen=_pb_ring_pen(), brush=None)
        self.pb_plot.addItem(self._pb_rings)
        # Centred in-chart empty-state label, shown when <2 points to plot (see _show_pb). It is a
        # CHILD of the ViewBox, so it is positioned in the box's PIXEL space (_centre_pb_empty) and
        # re-centred on every resize — a data-space position would put it ~1.8e9 px off-screen on a
        # date axis, and a one-shot pixel position drifts ~150 px the first time the dialog resizes.
        vb = self.pb_plot.getPlotItem().getViewBox()
        self._pb_empty = pg.TextItem(color=C.text_dim, anchor=(0.5, 0.5))
        self._pb_empty.setParentItem(vb)
        self._pb_empty.setVisible(False)
        vb.sigResized.connect(lambda *_: self._centre_pb_empty())
        root.addWidget(self.pb_plot, 2)
        self._sync_chart_area()

        # ----- privacy disclosure (calm, factual: it's all local/offline)
        # A WrapLabel, not a wrapped QLabel: this paragraph is the tallest thing in the dialog that
        # a layout cannot measure on its own (see studio/widgets.py). As a plain QLabel it was
        # given ONE line's worth of room in the layout's minimum, so at the dialog's own minimum
        # the note painted 45 px past its box — through the button row, taking the two sentences
        # about tracks.json with it. The wrapper makes the dialog's minimum height include the
        # note's REAL wrapped height at whatever width it is being shown at.
        #
        # AT THE APP'S PROSE MEASURE (theme.EMPTY_MEASURE_PX), because it had none: the paragraph
        # ran the full width of the dialog, so at the 880 px default it set a median 166
        # characters to the line (max 170) in 6 lines — more than twice the ~45-75 a reader's eye
        # can track back across. Capped, it sets 83 (max 91) in 12 lines. The cost is real and was
        # measured rather than waved through: the note is part of the layout's minimum, so the
        # six extra lines come off the list above it — 10.82 -> 8.50 visible rows at the default
        # size — and _MIN_BROWSABLE_H moved with it (see there) so the 5-row floor still holds.
        # That paragraph is ONE LINE now (UX-9d, see PRIVACY_NOTE), with the whole account behind
        # the "Your data & privacy…" button at the row's end: 12.82 rows at the default size. The
        # wrapper and the measure stay — they are what keep a longer line honest.
        #
        # THE CAP IS THE LABEL'S MAXIMUM IN A ROW WITH A TRAILING STRETCH, the stats page's
        # zero-lap-prose idiom: an UN-ALIGNED item would be centred under a left-aligned table
        # (QWidgetItem centres a widget narrower than its cell), and an AlignLeft flag would hand
        # the label its sizeHint — QLabel's roughly-square wrap heuristic — instead of the measure.
        # MOUNT, THEN FILL (§3.9): the row joins `root` before the label joins the row.
        privacy = WrapLabel(PRIVACY_NOTE)
        privacy.setFont(theme.mono_font(11))
        privacy.setProperty("role", "Note")
        privacy.setMaximumWidth(theme.EMPTY_MEASURE_PX)
        self._privacy_row = QHBoxLayout()
        self._privacy_row.setContentsMargins(0, 0, 0, 0)
        root.addLayout(self._privacy_row)
        self._privacy_row.addWidget(privacy, 1)
        self._privacy_row.addStretch(0)
        if self._show_privacy is not None:
            # `&&`: a button's `&` marks its mnemonic, so "data & privacy" drew as "data _privacy".
            self.privacy_btn = QPushButton(PRIVACY_LINK.replace("&", "&&"))
            self.privacy_btn.setAutoDefault(False)
            self.privacy_btn.setToolTip(
                "What Pacer keeps on this Mac, where, and how to remove it (Help ▸ Your data & "
                "privacy)")
            self.privacy_btn.clicked.connect(self._show_privacy)
            self._privacy_row.addWidget(self.privacy_btn)

        # ----- buttons
        buttons = QHBoxLayout()
        # Clear the whole index (media + sidecars untouched) — left-aligned, away from Open/Close so
        # a destructive wipe isn't next to the everyday Open. Only shown when the callback is wired.
        if self._clear_library is not None:
            self.clear_btn = QPushButton("Clear library")
            self.clear_btn.setToolTip(
                "Forget every recording in this list — the index, your session records and your "
                "marks. A copy of each is kept first (library.json.bak, session_records.json.bak, "
                "marks.json.bak), so \"Restore…\" puts them back. Your videos, their .pacer.json "
                "sidecars and your saved tracks are separate: \"Clear library\" leaves tracks.json "
                "untouched")
            self.clear_btn.clicked.connect(self._on_clear_library)
            self.clear_btn.setEnabled(bool(self._entries))
            buttons.addWidget(self.clear_btn)
        # The other half of "Back up…": put the automatic library.json.bak back. Sits beside the wipe
        # it undoes. Disabled (not hidden) when there's no backup yet, so the way back is visible
        # BEFORE it is needed rather than appearing only once history is gone.
        if self._restore_library is not None:
            self.restore_btn = QPushButton("Restore…")
            self.restore_btn.clicked.connect(self._on_restore_library)
            buttons.addWidget(self.restore_btn)
            self._sync_restore_btn()
        # Data portability: reveal the index folder / back up library.json. Non-destructive, so no
        # confirm and always enabled when wired (there's always a folder to reveal, and back-up
        # informs the user when there's nothing to copy yet). Injected callbacks only.
        if self._reveal_library is not None:
            self.reveal_btn = QPushButton("Reveal in Finder")
            self.reveal_btn.setToolTip(
                "Open the folder that holds your library index (library.json)")
            self.reveal_btn.clicked.connect(lambda: self._reveal_library())
            buttons.addWidget(self.reveal_btn)
        if self._backup_library is not None:
            self.backup_btn = QPushButton("Back up…")
            # Say what the copy holds AND what it does not: it is library.json alone, so a reader
            # who took "Back up…" for the whole library would believe his records and marks safe.
            self.backup_btn.setToolTip(
                "Save a copy of your library index (library.json), the list of recordings and "
                "their lap times, to a location you choose. \"Back up…\" does not copy your "
                "session records (session_records.json), your marks (marks.json), your focus list "
                "(focus.json) or your saved tracks (tracks.json)")
            self.backup_btn.clicked.connect(lambda: self._backup_library())
            buttons.addWidget(self.backup_btn)
        # The saved CIRCUITS behind the Track column: rename one that was mistyped, delete one that
        # should not be there. Non-destructive in itself (it opens a manager that asks before every
        # change), so it sits with the other data controls rather than beside the wipe.
        if self._manage_tracks is not None:
            self.tracks_btn = QPushButton("Saved tracks…")
            self.tracks_btn.setToolTip(
                "Rename or delete the circuits Pacer auto-detects (tracks.json). Your analysed "
                "recordings and their personal-best history are kept either way")
            self.tracks_btn.clicked.connect(lambda: self._manage_tracks(self))
            buttons.addWidget(self.tracks_btn)
        buttons.addStretch(1)
        # Write up the selected session: conditions + tyres + setup. An everyday action ON THE
        # SELECTED ROW, so it sits with Open rather than with the destructive controls on the left.
        # Also on the row's right-click menu, since that is where "do something to THIS recording"
        # already lives.
        if self._edit_record is not None:
            self.record_btn = QPushButton("Session record…")
            self.record_btn.setToolTip(
                "Write up this session: conditions, tyres and kart setup. It is what makes two "
                "sessions comparable — and it is typed by you, never fetched.")
            self.record_btn.setEnabled(False)
            self.record_btn.clicked.connect(self._edit_selected_record)
            buttons.addWidget(self.record_btn)
        # The row menu's first entry, for whoever never right-clicks: another everyday act on the
        # SELECTED row, so it sits with Session record… and Open. Shown only while a session is
        # open (from the welcome screen there is nothing to compare against); greyed, with the
        # reason on its hover, for a row that can't be one (`_sync_reference_btn`).
        if self._use_as_reference is not None:
            self.reference_btn = QPushButton(USE_AS_REFERENCE_BUTTON)
            self.reference_btn.setEnabled(False)
            self.reference_btn.setVisible(False)
            self.reference_btn.clicked.connect(self._use_selected_as_reference)
            buttons.addWidget(self.reference_btn)
        self.open_btn = QPushButton("Open")
        self.open_btn.setEnabled(False)
        self.open_btn.clicked.connect(self._open_selected)
        close_btn = QPushButton("Close")
        close_btn.clicked.connect(self.reject)
        buttons.addWidget(self.open_btn)
        buttons.addWidget(close_btn)
        root.addLayout(buttons)
        # RETURN OPENS THE SELECTED RECORDING, and nothing else here ever answers it. A dialog that
        # names no default gets Qt's — the first auto-default button in the focus chain, which was
        # "Clear library" — so Return in the search box or on a row offered to wipe the library.
        # Every other button is pressed by click or Space only (Open is greyed with no openable
        # row, and then Return does nothing at all).
        for btn in self.findChildren(QPushButton):
            btn.setAutoDefault(False)
        self.open_btn.setDefault(True)

        # Auto-select the most recent usable recording (none if all quarantined), then apply the
        # (initially empty) filter so the summary line + row visibility are in sync from the start.
        self._select_first_usable_row()
        self._apply_filter()
        # Size last, with the widget tree complete so the layout's own minimum is settled.
        self._apply_geometry()

    # ------------------------------------------------------------------ size
    def _apply_geometry(self):
        """Open at the user's remembered size when they have one, else at the default — floored so
        the list is still a list, then clamped to the screen this dialog is opening on. Records the
        size it opened at so ``done`` only persists a size the user actually CHANGED: a dialog that
        stores its own default on first close would freeze that default forever, and every future
        user of a never-resized library would be pinned to whatever this build shipped. Guarded
        end-to-end — a prefs failure must never stop the library opening.

        The floor is applied to the size being OPENED, not to the size being STORED. prefs keeps
        what the user asked for and each open applies the constraints of the moment — exactly the
        contract ``_fit_to_screen`` already has in the other direction (a size remembered on a big
        monitor is cut down on the laptop panel and comes back in full when the monitor does).
        Refusing to STORE a too-small size would instead discard the user's request, and discard it
        silently: they would resize, close, re-open, and find the app had quietly forgotten. Only
        the height is floored — the width's minimum is already set by the button row below, at the
        _BROWSABLE_H_MEASURED_AT_W the height floor was measured at, and at that width all four
        columns are on screen. That is a DEPENDENCY, not an observation: see the constant, and
        tests/test_library.py::test_the_browsable_height_floor_still_gets_the_width_it_assumes."""
        try:
            remembered = prefs.library_size()
        except Exception as exc:  # noqa: BLE001 — an unreadable pref just means "use the default"
            _log.warning("library size not restored (%r)", exc)
            remembered = None
        width, height = remembered or _DEFAULT_SIZE
        height = max(height, _MIN_BROWSABLE_H)
        # …and the width floored at what the button row needs: with a session open it carries
        # "Use as reference" too (983 px against the default's 880). Left to the first show to
        # widen, `_opened_size` would record 880, and `done` would store 983 as a size the user
        # chose.
        width = max(width, self.minimumSizeHint().width())
        screen = self.screen() or QGuiApplication.primaryScreen()
        if screen is not None:
            avail = screen.availableGeometry()
            width, height = _fit_to_screen(width, height, avail.width(), avail.height())
        self.resize(width, height)
        self._opened_size = (self.width(), self.height())

    # ------------------------------------------------------------------ HiDPI
    def showEvent(self, event):
        """Re-pen the PB chart once the dialog HAS a window — that is when its device-pixel ratio
        is real, and a cosmetic pyqtgraph pen's width is in device pixels (theme.line_width).

        Deliberately not in ``__init__``: ``theme.set_pen_scale`` is a process-wide setting the main
        window owns, and an unshown dialog reports the PRIMARY screen's ratio, not its parent's — so
        constructing the library on a second monitor would re-point the charts' pen scale at the
        wrong screen. Built at the app's current scale (which is already correct), then corrected
        here, and again on ``DevicePixelRatioChange`` if the user drags the dialog to another
        display."""
        super().showEvent(event)
        self._apply_pen_scale()

    def event(self, ev):
        """Follow the window to a screen with a different device-pixel ratio (see ``showEvent``)."""
        if ev.type() == QEvent.Type.DevicePixelRatioChange:
            self._apply_pen_scale()
        return super().event(ev)

    def _apply_pen_scale(self):
        """Point theme at this dialog's device-pixel ratio and re-issue the PB chart's pens."""
        if not theme.set_pen_scale(self.devicePixelRatioF()):
            return                                  # already at this ratio — nothing to redraw
        for side in ("left", "bottom"):
            self.pb_plot.getAxis(side).setPen(_pb_axis_pen())
        self._pb_curve.setPen(_pb_pen())
        self._pb_curve.setSymbolPen(_pb_symbol_pen())
        self._pb_rings.setPen(_pb_ring_pen())

    def done(self, result: int):
        """Remember a size the user changed on the way out — both Open (accept) and Close/Escape
        (reject) route through here — so a library enlarged to browse 200 recordings does not shrink
        back to the default on the next open. Stored VERBATIM, including a size below the browsable
        floor: what the user asked for is theirs to keep, and ``_apply_geometry`` is where the floor
        (and the screen clamp) are applied to what actually opens. ``prefs.set_library_size`` is
        itself fully guarded."""
        if (self.width(), self.height()) != getattr(self, "_opened_size", None):
            prefs.set_library_size(self.width(), self.height())
        if self._updater is not None:
            # The run is this window's: it stops with it, and nothing it says lands on a dead one.
            self._updater.progress.disconnect(self._on_update_progress)
            self._updater.row_written.disconnect(self._on_row_written)
            self._updater.finished.disconnect(self._on_update_finished)
            self._updater.cancel()
        super().done(result)

    # ------------------------------------------------------------------ update the older ideals
    def _sync_update_line(self) -> None:
        """The Update line at rest: how many rows an older Pacer measured whose files are here,
        with the ones that are not in its hover — or the last run's summary, while it stands."""
        if self._updater is not None and self._updater.running():
            return
        present, absent = _library.ideal_update_rows(self._index, corner_model.IDEAL_VERSION)
        summary = self._update_summary
        # A row this window's run could not measure is not offered again: it would only fail again.
        failed = {r.get("fingerprint") for r, _why in (summary or {}).get("failed") or []}
        present = [e for e in present if e.get("fingerprint") not in failed]
        # Nor is one whose path an earlier run found holding another recording: like a recording
        # not on this Mac, its own file is gone, so it is named in the hover and left alone.
        other = getattr(self._updater, "another_recording", None)
        elsewhere = [e for e in present if other is not None and other(e)]
        present = [e for e in present if e not in elsewhere]
        # Nor one a run kept whole: re-reading the same files would only keep it again.
        whole = getattr(self._updater, "kept_whole", None)
        kept = [e for e in present if whole is not None and whole(e)]
        present = [e for e in present if e not in kept]
        self._update_rows = present
        left = _summary_left(summary, self._index) if summary is not None else None
        # A run whose every written row a Clear or a Restore took back has nothing true left to
        # say, and neither has any run over an empty library: the line is the plain count again.
        if left is not None and (not self._index.get("entries") or (
                summary.get("updated") and not left["updated"] and not left["failed"]
                and not left["kept"])):
            summary = left = self._update_summary = None
        if left is not None:
            text, tip = _update_summary_text(left)
            if present:
                text = (f"Stopped: {len(present)} left" if text == "Stopped."
                        else f"{text} · {len(present)} left")
            done = UPDATE_DONE_TIP if left["updated"] else ""
            tip = tip or (UPDATE_LINE_TIP if present else done)
        elif present:
            n = len(present)
            text = f"{_plural(n, 'ideal lap')} {'was' if n == 1 else 'were'} measured by an older Pacer."
            tip = UPDATE_LINE_TIP
        else:
            text, tip = "", ""
        if absent and (present or summary is not None):
            m = len(absent)
            tip += ("\n\n" + f"{_plural(m, 'recording')} {'is' if m == 1 else 'are'} not on this "
                    "Mac, so " + ("its" if m == 1 else "their") + " ideal stays as it is until "
                    + ("it is" if m == 1 else "they are") + " opened again.")
        if elsewhere and (present or summary is not None):
            tip += "\n\n" + "\n".join(f"{_entry_name(e)}: {_library.REMEASURE_OTHER}, so its "
                                      "ideal stays as it is." for e in elsewhere)
        # The last run's hover already names the ones it kept; an earlier run's are said here.
        said = {r.get("fingerprint") for r in (left or {}).get("kept") or []}
        kept = [e for e in kept if e.get("fingerprint") not in said]
        if kept and (present or summary is not None):
            tip += "\n\n" + "\n".join(f"{_entry_name(e)}: {_library.REMEASURE_KEPT}." for e in kept)
        self.update_line.setText(text)
        self.update_line.setToolTip(tip)
        self.update_line.setVisible(bool(text) and self._updater is not None)
        self.update_btn.setText(UPDATE_BUTTON)
        self.update_btn.setToolTip(UPDATE_BUTTON_TIP)
        self.update_btn.setVisible(bool(present) and self._updater is not None)

    def _on_update_clicked(self) -> None:
        if self._updater is None:
            return
        if self._updater.running():
            self._updater.cancel()
            return
        self._update_summary = None
        # Once a run has started the table must not jump when it ends and the button goes.
        keep = self.update_btn.sizePolicy()
        keep.setRetainSizeWhenHidden(True)
        self.update_btn.setSizePolicy(keep)
        self.update_btn.setText(UPDATE_CANCEL)
        self.update_btn.setToolTip("Stop after nothing more is written: rows already updated stay "
                                   "updated, the rest stay as they were.")
        self._updater.start(list(self._update_rows))

    def _on_update_progress(self, done: int, total: int) -> None:
        self.update_line.setText(f"Updating {min(done + 1, total)} of {total}…")
        self.update_line.setToolTip(UPDATE_LINE_TIP)
        self.update_line.setVisible(True)

    def _on_row_written(self, row: dict) -> None:
        """Redraw the one row Update has just written, in place: its Ideal cell un-mutes as it is
        measured, not all at once at the end. Selection, scroll and filter stay as they are."""
        fp = row.get("fingerprint")
        self._entries = [row if e.get("fingerprint") == fp else e for e in self._entries]
        self._index = {**self._index, "entries": [row if e.get("fingerprint") == fp else e
                                                 for e in self._index.get("entries", [])]}
        for r in range(self.table.rowCount()):
            item = self.table.item(r, _COL_DATE)
            if item is not None and item.data(FP_ROLE) == fp:
                sorting = self.table.isSortingEnabled()
                self.table.setSortingEnabled(False)    # so the row stays put while it is refilled
                self._fill_rows([(r, row)])
                self.table.setSortingEnabled(sorting)
                return

    def _on_update_finished(self, summary: dict) -> None:
        self._update_summary = summary
        self._index = summary.get("index") or self._index
        # Re-runs `_sync_update_line`, which shows the summary — with his sort, selection and
        # scroll kept, as each row written during the run kept them.
        self._rerender(keep_place=True)

    def _stop_update(self) -> None:
        """Forget and Clear library stop a running Update first (the 0.28.0 ruling), and so does
        Restore, which replaces the rows as a Clear does: the run's token already keeps a stale
        write out, and its line then counts only the rows still there (`_summary_left`)."""
        if self._updater is not None and self._updater.running():
            self._updater.cancel()

    def _select_first_usable_row(self):
        """Select the first row (in the current sort order) whose DATE cell is NOT flagged disabled
        (MISSING_ROLE) — i.e. a present, non-junk recording. No-op (leaves nothing selected) when
        every row is quarantined, so the PB chart + Open button stay in their empty/disabled state.
        Called once at construction; the PB chart's <2-point empty-state covers the no-selection."""
        for r in range(self.table.rowCount()):
            date_item = self.table.item(r, _COL_DATE)
            if date_item is not None and not bool(date_item.data(MISSING_ROLE)):
                self.table.selectRow(r)
                return
        # Nothing usable: refresh the chart explicitly to its empty-state (no selection signal
        # fires when no row gets selected).
        self._on_selection()

    # ------------------------------------------------------------------ filter
    def _distinct_tracks(self) -> list[str]:
        """The filter combo's track list: the sorted distinct track names, plus an UNKNOWN-TRACK
        bucket when any entry's circuit isn't in the registry. Those rows have no name to sort in,
        but they are real, openable recordings (see ``_entry_junk``) and were the only rows the
        combo could not reach at all."""
        names = sorted({e["track"] for e in self._entries if e.get("track")})
        if any(not e.get("track") for e in self._entries):
            names.append(_UNKNOWN_TRACK)
        return names

    def _apply_filter(self):
        """Hide rows that don't match the search text (track/date substring) AND the selected track
        filter. Live — wired to both the search box and the combo. Uses ``setRowHidden`` so the sort
        order / selection model stay intact; re-selects the first visible usable row afterward so the
        PB chart + summary track the visible set."""
        query = self.search.text().strip().lower() if hasattr(self, "search") else ""
        chosen = self.track_filter.currentText() if hasattr(self, "track_filter") else _ALL_TRACKS
        cond = (self.condition_filter.currentData()
                if hasattr(self, "condition_filter") else "") or ""
        visible = 0
        for r in range(self.table.rowCount()):
            date_item = self.table.item(r, _COL_DATE)
            if date_item is None:
                continue
            hay = date_item.data(FILTER_ROLE) or ""
            track = date_item.data(TRACK_ROLE)
            if chosen == _ALL_TRACKS:
                track_ok = True
            elif chosen == _UNKNOWN_TRACK:
                track_ok = not track          # the bucket stands for every unnamed circuit
            else:
                track_ok = track == chosen
            # The conditions bucket: a real tag matches rows carrying it; "No record" matches rows
            # with no session record at all (which is NOT the same as a record left untagged — a
            # driver who wrote down his pressures but not the weather has a record, and hiding it
            # under "No record" would tell him he never wrote one).
            if not cond:
                cond_ok = True
            elif cond == _NO_RECORD:
                cond_ok = not bool(date_item.data(HAS_RECORD_ROLE))
            else:
                cond_ok = (date_item.data(COND_ROLE) or "") == cond
            hidden = (bool(query) and query not in hay) or not track_ok or not cond_ok
            self.table.setRowHidden(r, hidden)
            visible += not hidden
        # The header and the empty-state describe what's ON SCREEN: a header still claiming "3
        # analyzed recordings" over a table filtered down to nothing is the dialog contradicting
        # itself, and blank space is not a "no matches" message.
        self._update_title(visible)
        # The empty-state names the term the user typed, or — when the search box is empty — the
        # combo that emptied the table. Conditions is checked first only because it is the newer
        # and narrower of the two; either way the sentence names something on screen.
        if cond:
            self._show_empty_note(visible, query, self.condition_filter.currentText(),
                                  _ALL_CONDITIONS)
        else:
            self._show_empty_note(visible, query, chosen)
        # Keep a sensible selection: if the selected row got hidden (or none is selected), land on
        # the first VISIBLE usable row so the chart/summary reflect what's on screen.
        self._reselect_visible()

    def _update_title(self, visible: int | None = None):
        """The header count. Names the FILTERED subset ("0 of 3 analyzed recordings") whenever the
        filter is hiding rows, so the header can never assert a count the table doesn't show."""
        total = len(self._entries)
        whole = _plural(total, "analyzed recording")
        self._title.setText(whole if visible is None or visible == total
                            else f"{visible} of {whole}")

    def _show_empty_note(self, visible: int, query: str, chosen: str,
                         reset: str = _ALL_TRACKS):
        """The "this table has nothing in it" state, in its two DIFFERENT senses — and each gets its
        own sentence, because the way out of them is different:

          * NO LIBRARY AT ALL — nothing has been analysed yet. Says what this list is FOR and the
            one gesture that fills it, which is the whole first-run answer this dialog was missing;
          * FILTERED TO NOTHING — rows exist and the search/track combo is hiding them. Names the
            term and the way back to all of them.

        The table is hidden while either is up, so the sentence stands where the rows would be
        instead of under an empty grid."""
        if not self._entries:
            self._empty_note.set_state(
                "No recordings analysed yet.",
                (f"{self._empty_lead} " if self._empty_lead else "")
                + "Drop a GoPro .MP4 on the main window and it is remembered here — track, date "
                "and best lap.")
            show = True
        else:
            # `chosen`/`reset` are whichever FILTER COMBO is narrowing the table (track, or
            # conditions), so the way back the sentence names is the one that will actually work.
            filtering = bool(query) or chosen != reset
            show = filtering and not visible
            if show:
                term = self.search.text().strip() or chosen
                self._empty_note.set_state(
                    f"No recordings match “{term}”.",
                    f"Clear the search or pick “{reset}” to see all "
                    f"{_plural(len(self._entries), 'recording')}.")
        # The mark belongs to the EMPTY-INDEX sense only: it is the app's first-run answer, about
        # the library itself. A filter that matched nothing is about the filter, and a folder glyph
        # over it would say the library is empty when it is not. `Forget all…` can flip between the
        # two while the dialog is open, so this is decided here rather than at construction — the
        # icon's gap is its own margin, so it leaves nothing behind (see widgets.EmptyState).
        self._empty_note.set_icon_visible(not self._entries)
        self._empty_note.setVisible(show)
        self.table.setVisible(not show)
        self._sync_chart_area()

    def _sync_chart_area(self) -> None:
        """An EMPTY library is one state, not two (cool/grid-polish). Under the card the three
        per-row lines (summary, record, comparability) stood empty, 74 px of gap with their
        spacing, over the chart's own empty state ("Analyse two sessions…") with its axis: two
        empty states stacked. With no rows they and the chart are hidden and the card takes the
        room; with any row nothing here changes (each is only touched when it must flip)."""
        rows = bool(self._entries)
        for w in (getattr(self, n, None) for n in ("_summary", "_record_line", "_compare_line",
                                                    "_pb_title", "pb_plot")):
            if w is not None and w.isHidden() == rows:
                w.setVisible(rows)

    def _reselect_visible(self):
        """Select the first VISIBLE, non-disabled row; clear the selection (→ empty chart/summary)
        when the filter leaves nothing usable on screen.

        The row the USER picked is remembered while a filter hides it (`_hidden_pick`, its
        fingerprint) and selected again the moment it shows: clearing a search puts you back on
        the row you were on, not on whichever row the filter's stand-in pick landed on. A click
        on another row forgets it (`_on_selection`)."""
        cur = self._selected_date_item()
        wanted = getattr(self, "_hidden_pick", None)
        if wanted is not None:
            back = next((r for r in range(self.table.rowCount())
                         if not self.table.isRowHidden(r)
                         and self.table.item(r, _COL_DATE) is not None
                         and self.table.item(r, _COL_DATE).data(FP_ROLE) == wanted), None)
            if back is not None:
                self._hidden_pick = None
                self.table.selectRow(back)
                return
        if cur is not None and not self.table.isRowHidden(cur.row()):
            return                                   # current selection still visible — keep it
        if cur is not None and wanted is None:
            self._hidden_pick = cur.data(FP_ROLE)
        self._reselecting = True                     # a stand-in pick, not the user's
        try:
            for r in range(self.table.rowCount()):
                if self.table.isRowHidden(r):
                    continue
                date_item = self.table.item(r, _COL_DATE)
                if date_item is not None and not bool(date_item.data(MISSING_ROLE)):
                    self.table.selectRow(r)
                    return
            self.table.clearSelection()
            self._on_selection()                     # nothing visible/usable → empty state
        finally:
            self._reselecting = False

    # ------------------------------------------------------------------ table build
    def _fill_rows(self, rows=None):
        """Populate one row per entry, or only `rows`: (table row, entry) pairs, as Update writes
        them (`_on_row_written`). The DATE cell carries the row's metadata (paths / track /
        missing flag) in its data roles; a missing-file row is greyed across all columns and
        selectable but never openable, and a no-laps row is greyed and disabled. Sorting is OFF
        here (re-enabled by the caller) so insertion order is preserved while filling."""
        dim = QBrush(QColor(C.text_muted))
        both = _library.tracks_both_ways(self._index)
        other = getattr(self._updater, "another_recording", None)
        for r, e in enumerate(self._entries) if rows is None else rows:
            missing = _entry_missing(e)
            junk = _entry_junk(e)
            disabled = missing or junk
            track = e.get("track")
            best = e.get("best")
            theo, theo_reason, theo_stale = _ideal_cell(e)
            # "Re-open the recording to update it" would open the other outing now at its path.
            if (theo_stale == "older" and theo_reason != _IDEAL_ONE_DONOR_TIP
                    and other is not None and other(e)):
                theo_reason = _ideal_elsewhere_tip(theo)

            # The date and the start time (a race day is several rows on one date), sorted on
            # both: `library.when_text` / `library.recency_key`, which the welcome screen reads.
            when = _library.when_text(e)
            date_item = _NumItem(when or "—")
            date_item.setData(NUM_ROLE, _date_sort_key(e))
            date_item.setData(PATHS_ROLE, list(e.get("paths") or []))
            date_item.setData(TRACK_ROLE, track)
            date_item.setData(FP_ROLE, e.get("fingerprint"))
            # MISSING_ROLE doubles as the "not openable / not auto-selectable" flag — set for a
            # file-missing OR a quarantined junk row, so _on_selection / _open_selected guard both.
            date_item.setData(MISSING_ROLE, disabled)
            # The search haystack: lower-cased "track date FILENAME" so the box matches any of the
            # three. An unknown-track row is keyed on the label it SHOWS, so typing what's on
            # screen reaches it (its `track` is null — there is nothing else to match).
            #
            # THE FILENAME IS IN IT BECAUSE THE DIALOG LEADS WITH THE FILENAME (§6.3b). Every row's
            # tooltip and the forget-confirmation name the recording by its first chapter's
            # basename — "GX010060.MP4" — while the search box matched track and date only. So
            # typing the one identifier the dialog had just shown the user HID the row it names.
            # Searching what is on screen has to find what is on screen.
            # ...and the session record's own words are in the haystack too, so typing "wet" or
            # "MG Yellow" reaches the rows that say so. Same rule as the filename: what the row
            # SHOWS has to be findable by typing it, and the two new columns show these.
            record = self._record_for(e)
            date_item.setData(
                FILTER_ROLE,
                " ".join(p for p in (track or _UNKNOWN_LABEL, when or "", _entry_name(e),
                                     _records.conditions_text(record),
                                     _records.tyre_text(record)) if p).strip().lower())
            # The conditions TAG the filter combo matches on — "" for a row with no record, which
            # is what the "No record" bucket selects.
            date_item.setData(COND_ROLE, (record or {}).get("conditions") or "")
            date_item.setData(HAS_RECORD_ROLE, record is not None)

            # A junk row says so; a present-but-missing-file row keeps its established label. An
            # UNTRUSTWORTHY-but-openable row gets a muted trust tag (provisional/estimated/dropout)
            # so the user can see WHICH sessions the PB chart excludes — reusing the theme's trust
            # tier (italic + PROVISIONAL_COLOR, palette-safe). A track driven both ways round names
            # each row's way, the one thing that tells its two PB lines apart
            # (cool/pb-per-direction). The words are `library.track_text`, which the welcome
            # screen's recent sessions read too.
            trust = None if disabled else _library.trust_label(e)
            track_text, way, suffix = _library.track_text(e, both, missing=missing, junk=junk)

            track_item = QTableWidgetItem(track_text)
            if way:
                # The way (and the tag after it) survives eliding; the name gives way instead.
                track_item.setData(KEEP_ROLE, (way, suffix))

            # The SAMPLE both time cells beside it are a minimum over (see _COL_LAPS). Numeric
            # like them, so "sort by Laps" answers "is this ranking pace or session length?" in
            # one click. A junk row's 0 is printed rather than dashed: it is the true count and it
            # is why that row is quarantined.
            laps = e.get("lap_count")
            laps_item = _NumItem(str(laps) if isinstance(laps, int) else "—")
            laps_item.setData(NUM_ROLE, None if not isinstance(laps, int) else float(laps))
            best_item = _NumItem(fmt_time(best) if best is not None else "—")
            best_item.setData(NUM_ROLE, best)
            theo_item = _NumItem(fmt_time(theo) if theo is not None else "—")
            theo_item.setData(NUM_ROLE, theo)

            # The two comparability columns. Conditions prints the TAG only (the temperatures are
            # in the cell's hover and on the line under the table) so the column stays one word
            # wide; Tyres prints the AGE and sorts on it, with the set's name in the hover — the
            # name is what tells two sets apart, the age is what moves a lap time.
            cond = (record or {}).get("conditions") or ""
            cond_item = QTableWidgetItem(_records.CONDITION_LABELS.get(cond, "—"))
            tyre_laps = (record or {}).get("tyre_laps")
            tyres_item = _NumItem(str(tyre_laps) if tyre_laps is not None else "—")
            tyres_item.setData(NUM_ROLE, None if tyre_laps is None else float(tyre_laps))

            items = (date_item, track_item, laps_item, best_item, theo_item, cond_item, tyres_item)
            tooltip = _entry_tooltip(e)
            record_tip = _record_cell_tip(record)
            for col, it in enumerate(items):
                # Every cell hovers to the recording's file identity — the columns show track, date
                # and start time, and a row without a start (a legacy row) is told apart from its
                # day's others only by hovering anywhere on it.
                # Track is the one STRETCH column, so it is the one that elides (31 px of overflow
                # at the dialog's own 489 px minimum width): its tooltip LEADS with its own full
                # label, so the clipped tail is readable rather than merely truncated.
                # ...and the Ideal-lap cell LEADS with why it is empty when it is, for the same
                # reason: an em dash beside a real lap time reads as missing data, and one of the
                # two causes is "re-open this recording", which the user can act on.
                if col == _COL_TRACK:
                    it.setToolTip(f"{track_text}\n\n{tooltip}")
                elif col == _COL_THEO and theo_reason:
                    it.setToolTip(f"{theo_reason}\n\n{tooltip}")
                elif col in (_COL_COND, _COL_TYRES):
                    # The two comparability cells hover with the WHOLE record, not just their own
                    # value: a one-word "Dry" is the summary of four numbers the driver typed, and
                    # the hover is where the rest of them live (see _record_cell_tip).
                    it.setToolTip(f"{record_tip}\n\n{tooltip}")
                else:
                    it.setToolTip(tooltip)
                if disabled:
                    it.setForeground(dim)
                    # A MISSING row stays selectable (QA VIEW-6): a click on it used to leave the
                    # selection — and an enabled Open — on another recording, and selecting it is
                    # how the line under the table gets to say where the footage was. It stays
                    # unopenable through MISSING_ROLE. A no-laps row has nothing to say, and stays
                    # out of reach.
                    if junk:
                        it.setFlags(it.flags() & ~Qt.ItemIsEnabled & ~Qt.ItemIsSelectable)
                elif col == _COL_THEO and theo_stale and theo is not None:
                    # Another version of the ideal-lap maths measured this number: kept, muted, and
                    # the hover leads with why (see _IDEAL_OTHER_BUILD_TIP). Selected, it is
                    # drawn by _MutedWhenSelectedDelegate: Qt ignores the foreground there.
                    it.setForeground(dim)
                    it.setData(STALE_ROLE, True)
                elif col == _COL_TRACK and trust:
                    # Muted + italic across the row's Track cell so the tag reads as demoted, not an
                    # error. The row stays fully selectable/openable — it's just marked, not blocked.
                    it.setForeground(QBrush(QColor(theme.PROVISIONAL_COLOR)))
                    theme.apply_provisional_style(it, True)
                self.table.setItem(r, col, it)

    # ------------------------------------------------------------------ selection
    def _selected_date_item(self) -> QTableWidgetItem | None:
        """The DATE cell of the current selection (the metadata-bearing cell), or None."""
        rows = self.table.selectionModel().selectedRows() if self.table.selectionModel() else []
        if not rows:
            return None
        return self.table.item(rows[0].row(), _COL_DATE)

    def _on_selection(self):
        """A row was selected: refresh the PB chart + progress summary for its track; enable Open
        only for a usable (present, non-junk) recording."""
        if not getattr(self, "_reselecting", False):
            self._hidden_pick = None                 # the user picked: that row is the one now
        item = self._selected_date_item()
        if item is None:
            self.open_btn.setEnabled(False)
            self._show_missing(None)
            self._sync_record_btn(None)
            self._sync_reference_btn(None)
            self._show_pb(None)
            self._show_summary(None)
            self._show_record(None)
            return
        missing = bool(item.data(MISSING_ROLE))
        self.open_btn.setEnabled(not missing)
        entry = self._selected_entry()
        self._show_missing(entry if missing else None)
        self._sync_record_btn(entry)
        self._sync_reference_btn(entry)
        track = item.data(TRACK_ROLE)
        rotation = _library.rotation_of(entry or {})
        self._show_pb(track, rotation)
        self._show_summary(track, rotation)
        self._show_record(entry)

    def _one_way(self, track: str | None, rotation: int) -> tuple[dict, str]:
        """(the index the selected row's track is read from, the name it goes by): only the rows
        that ran the way the selected row did, or do not know, and "<track>, clockwise" — when the
        track has rows stored each way round (``library.both_ways``). Otherwise the whole index and
        the plain name, exactly as before (cool/pb-per-direction). The name says the way only when
        EVERY row read under it is known to have run it: a row written before the field is still
        read (it may be either way), and its best beside "anticlockwise" would name a direction it
        does not have — so then the rows are the same, and the name is the plain one."""
        if not track or not rotation or not _library.both_ways(self._index, track):
            return self._index, track or ""
        index = _library.one_way(self._index, rotation)
        if all(_library.rotation_of(e) == rotation for e in index["entries"]
               if e.get("track") == track):
            return index, f"{track}, {_library.ROTATION_WORDS[rotation]}"
        return index, track

    def _show_missing(self, entry: dict | None) -> None:
        """Say where a selected missing row's footage was, and why Open is off; clear both for any
        other selection."""
        text = _missing_footage_text(entry) if entry is not None and _entry_missing(entry) else ""
        self.missing_line.setText(text)
        self.missing_line.setVisible(bool(text))
        self.open_btn.setToolTip("This recording's footage is not where Pacer last saw it — the "
                                 "line under the list says where that was" if text else "")

    # ------------------------------------------------------------------ session record
    def _record_for(self, entry: dict | None) -> dict | None:
        """The session record for a library `entry`, or None when it has none. The two are joined
        on the library FINGERPRINT — the chapter-invariant recording identity — so one chapter and
        the full chaptered open of the same outing share one record, exactly as they share one
        library row."""
        fp = (entry or {}).get("fingerprint")
        return _records.get(self._records, fp) if fp else None

    def _selected_entry(self) -> dict | None:
        """The full library entry behind the current selection, matched by fingerprint. The table
        carries only what it displays; everything else about a row comes from here."""
        item = self._selected_date_item()
        fp = item.data(FP_ROLE) if item is not None else None
        if not fp:
            return None
        return next((e for e in self._entries if e.get("fingerprint") == fp), None)

    def _sync_record_btn(self, entry: dict | None) -> None:
        """Enable "Session record…" only for a row that HAS an entry to write up, and say which of
        the two things the click will do — starting one, or editing the one that exists."""
        btn = getattr(self, "record_btn", None)
        if btn is None:
            return
        btn.setEnabled(entry is not None)
        if entry is not None and self._record_for(entry) is not None:
            btn.setText("Session record…")
            btn.setToolTip("Edit what you recorded about this session — conditions, tyres, setup")
        else:
            btn.setText("Session record…")
            btn.setToolTip(
                "Write up this session: conditions, tyres and kart setup. It is what makes two "
                "sessions comparable — and it is typed by you, never fetched.")

    # ------------------------------------------------------------------ use as reference
    def _reference_reason(self, entry: dict | None) -> str | None:
        """Why `entry` can't be the open session's reference (the injected rule's words), or None
        when it can. Guarded: a rule that raises refuses the row rather than breaking the menu."""
        if entry is None or self._reference_refusal is None:
            return _library.REFERENCE_NO_SESSION
        try:
            return self._reference_refusal(entry)
        except Exception:  # noqa: BLE001 — an unreadable session refuses, it never raises here
            _log.warning("use as reference: row not checked", exc_info=True)
            return _library.REFERENCE_NO_SESSION

    def _sync_reference_btn(self, entry: dict | None) -> None:
        """The button repeats the row menu's entry exactly: enabled when the menu's would be,
        greyed with the same reason on its hover otherwise, and not shown at all while no session
        is open (nothing to compare against)."""
        btn = getattr(self, "reference_btn", None)
        if btn is None:
            return
        if entry is None:
            btn.setEnabled(False)
            btn.setToolTip(USE_AS_REFERENCE_REFUSED.format(reason=USE_AS_REFERENCE_NO_ROW))
            return
        reason = self._reference_reason(entry)
        btn.setVisible(reason != _library.REFERENCE_NO_SESSION)
        btn.setEnabled(reason is None)
        btn.setToolTip(USE_AS_REFERENCE_TIP if reason is None
                       else USE_AS_REFERENCE_REFUSED.format(reason=reason))

    def _use_as_reference_row(self, entry: dict | None) -> None:
        """Close the Library, then hand the row to the app's reference loader — the order Open
        uses, so the load (and any refusal notice it raises) lands on the main window, not behind
        this modal. A row the rule refuses is never handed over."""
        if entry is None or self._use_as_reference is None or self._reference_reason(entry):
            return
        self.accept()
        self._use_as_reference(entry)

    def _use_selected_as_reference(self) -> None:
        self._use_as_reference_row(self._selected_entry())

    def _show_record(self, entry: dict | None) -> None:
        """Set the selected row's two record lines (see where they are built for what each is for).
        Both blank when nothing is selected; the first becomes the invitation when the selected row
        has no record."""
        if entry is None:
            self._record_line.setText("")
            self._compare_line.setText("")
            return
        record = self._record_for(entry)
        self._record_line.setText(_records.summary_line(record) or _NO_RECORD_LINE)
        self._compare_line.setText(self._comparability_text(entry, record))

    def _comparability_text(self, entry: dict, record: dict | None) -> str:
        """"Not like-for-like vs your best here (2026-06-14): Dry vs Wet · track 38° vs 22°" — or
        the reassuring converse, or "" when the question cannot be answered.

        THIS IS THE SENTENCE THE WHOLE FEATURE EXISTS FOR. The table above ranks best laps across a
        season and, without this, every such ranking silently assumes the sessions were comparable.
        It stays SILENT rather than guessing in the three cases where it has no answer: the
        selected row has no record, the track's best-lap session has no record, or the selected row
        IS that session (nothing is unlike itself). Reporting "comparable" from two blank records
        would be the worst of the four outcomes — a reassurance backed by nothing."""
        track = entry.get("track")
        if not track or record is None:
            return ""
        # The best here THIS way round: a lap the other way round is not the one to be like.
        way = _library.rotation_of(entry)
        index = self._one_way(track, way)[0]
        best = _library.best_entry(index, track)
        # Nothing is unlike itself, nor unlike its own heat on another camera (`heat_rows`,
        # review L3): when this row's heat holds the best, there is no other heat's best to be like.
        heat = {entry.get("fingerprint")} | {
            e.get("fingerprint") for e in _library.heat_rows(
                index, track, entry.get("fingerprint"), _library.row_start_ms(entry), way or None)}
        if not best or best.get("fingerprint") in heat:
            return ""
        other = self._record_for(best)
        if other is None:
            return ""
        when = f" ({best['date']})" if best.get("date") else ""
        diffs = _records.comparable(record, other)
        # A different fleet kart is SAID, never counted as "not like-for-like" (session_record
        # .kart_pair): it is every session for an arrive-and-drive driver. Left out, though, the
        # sentence below would call two different karts "comparable on everything you recorded".
        karts = _records.kart_pair(record, other)
        kart = f"kart {karts[0]} vs {karts[1]}" if karts else ""
        if diffs:
            return (f"Not like-for-like vs your best here{when}:  "
                    + "  ·  ".join(diffs + ([kart] if kart else [])))
        if kart:
            return (f"Comparable with your best here{when} on everything you recorded but the "
                    f"kart: {kart}.")
        return f"Comparable with your best here{when} on everything you recorded."

    def _edit_selected_record(self) -> None:
        """Open the session-record editor for the selected row through the injected callback, then
        re-read the store and re-render. The dialog never writes: the app owns the editor and the
        file op, which is what keeps this one hermetic (see the constructor)."""
        entry = self._selected_entry()
        if entry is None or self._edit_record is None:
            return
        try:
            store = self._edit_record(entry)
        except Exception:  # noqa: BLE001 — a record write must never break the library
            _log.exception("session record not saved")
            store = None
        if isinstance(store, dict):
            self._records = store
        elif self._reload_records is not None:
            self._reload_records_guarded()
        self._rerender()

    def _show_summary(self, track: str | None, rotation: int = 0):
        """Set the light cross-session progress line for `track` from ``library.track_summary``
        (trustworthy subset). Blank when there's no track selected; otherwise a compact honest read:
        ``"<track> · 12 sessions · best 68.42 (2026-06-14) · 3 PBs · improving"``. A track with no
        trustworthy dated best just reports its session count (nothing to boast yet). On a track
        driven both ways round, it reads the selected row's way only (``_one_way``)."""
        index, name = self._one_way(track, rotation)
        summary = _library.track_summary(index, track) if track else None
        if not summary:
            self._summary.setText("")
            return
        parts = [name, _plural(summary["sessions"], "session")]
        if summary["best"] is not None:
            best = fmt_time(summary["best"])
            date = f" ({summary['best_date']})" if summary["best_date"] else ""
            parts.append(f"best {best}{date}")
            # Only claim PBs once a later session has actually beaten one: the first session on a
            # track sets the bar rather than clearing it, and "0 PBs" would read as a failure.
            if summary["pb_count"]:
                parts.append(_plural(summary["pb_count"], "PB"))
            trend = _TREND_WORD.get(summary["trend"])
            if trend:
                parts.append(trend)
        self._summary.setText("  ·  ".join(parts))

    def _show_pb(self, track: str | None, rotation: int = 0):
        """Plot best-lap-vs-date for `track`: line for >=2 dated bests, a framed single marker for
        1, empty-state for 0. No track means one of THREE different states — an empty library,
        nothing selected, or a selected recording whose circuit the track database doesn't know
        (the common case for a new user, and now a selectable row) — so each gets its own sentence
        instead of asking the user to select what they already selected, or to select from a list
        with nothing in it (QA D2-15: "Select a recording…" was shown over an empty library, an
        instruction that cannot be carried out)."""
        if not track:
            self._pb_curve.setData([], [])
            self._pb_wet.setData([], [])
            self._pb_rings.setData([], [])
            self._pb_title.setText(PB_CHART_TITLE)
            self._set_pb_axes(False)
            if not self._entries:
                message = "Analyse two sessions at the same track to see your progression"
            elif self._selected_date_item() is not None:
                message = ("This recording's track isn't in your database yet, so there's nothing "
                           "to chart")
            else:
                message = "Select a recording to see its track's best laps"
            self._set_pb_empty(message)
            return
        # A track driven both ways round charts the selected row's way only: two layouts' laps on
        # one line would draw the other way's best as a PB of this one (cool/pb-per-direction).
        index, name = self._one_way(track, rotation)
        points = _library.pb_points(index, track)
        xs, ys, wet, heats = [], [], [], []
        for x, (date, start, best), fp, heat in zip(_pb_xs(points), points,
                                                    _library.pb_fingerprints(index, track),
                                                    _library.pb_heats(index, track), strict=True):
            if math.isfinite(x):
                xs.append(x)
                ys.append(best)
                heats.append(heat)
                record = _records.get(self._records, fp) if fp else None
                if (record or {}).get("conditions") == _PB_WET_TAG:
                    # Named as its Library row names it (date + start time): two wet heats on one
                    # day hovered the same "date · best · Wet" without it.
                    when = _library.when_text({"date": date, "start_ms": start}) or date
                    wet.append((x, best, f"{when} · best {fmt_time(best)} · "
                                         f"{_records.CONDITION_LABELS[_PB_WET_TAG]}"))
        self._pb_curve.setData(xs, ys)
        self._pb_wet.setData([w[0] for w in wet], [w[1] for w in wet], data=[w[2] for w in wet])
        steps = _library.pb_steps(ys, heats)     # two cameras on one heat ring once
        self._pb_rings.setData([xs[i] for i in steps], [ys[i] for i in steps])
        # The hollow marks' legend rides in the title, as the rings' does: only when there is one.
        # Its own glyph and one word, so it widens a title that already sets the dialog's minimum
        # width by as little as it can: 41 px on a long name, where "· 2 wet sessions hollow" took 125.
        wet_note = f" · {_PB_WET_LEGEND}" if wet else ""
        self._set_pb_axes(bool(ys))
        # U2: the summary line above counts EVERY row of the track ("3 sessions") while this title
        # counted only the charted ones ("best over 2 sessions") — two totals for one track on one
        # screen. When rows are left off, the title states both numbers.
        why = _library.pb_left_out(index, track)
        total = why["sessions"]
        over = (f"{len(ys)} of {_plural(total, 'session')}" if total > len(ys)
                else _plural(len(ys), "session"))
        if len(ys) >= 2:
            # The rings' legend rides in the title, only when there is a ring to explain.
            rings = f" · {_plural(len(steps), 'PB')} ringed" if steps else ""
            self._pb_title.setText(
                f"{PB_CHART_TITLE} — {name}  ({fmt_time(min(ys))} best over {over}){rings}"
                f"{wet_note}")
            self._set_pb_empty(None)
            self._frame_pb(xs, ys)
        elif len(ys) == 1:
            # ONE SESSION IS DATA, so the empty state has no business here (§6.3a, found
            # independently by three review lanes): this branch drew the amber point AND put
            # "Not enough sessions on this track yet…" across the middle of the plot, so the
            # sentence was painted THROUGH the datum it was denying. The title already carries the
            # count and the time — "Best lap by session — <track>  (1 session: 1:08.201)" — which is
            # the same fact stated where it does not overlap the mark. Empty state and data layer
            # are mutually exclusive now, in both directions.
            self._pb_title.setText(
                f"{PB_CHART_TITLE} — {name}  ({over}: {fmt_time(ys[0])}){wet_note}")
            self._frame_pb(xs, ys)
            self._set_pb_empty(None)
        else:
            left_out = [f"{why[r]} {r}" for r in _library.PB_LEFT_OUT_REASONS if why[r]]
            if left_out:
                # The rows exist; say what kept each one off, in the tags the table rows print.
                self._pb_title.setText(f"{PB_CHART_TITLE} — {name}  (0 of "
                                       f"{_plural(total, 'session')} charted)")
                self._set_pb_empty(f"{_plural(total, 'session')} on this track, but no dated best "
                                   f"lap that counts as a PB: {', '.join(left_out)}")
            else:
                self._pb_title.setText(f"{PB_CHART_TITLE} — {name}  (no dated best laps)")
                self._set_pb_empty("Not enough sessions on this track yet to chart progression")

    def _set_pb_axes(self, plotted: bool):
        """Label the axes only while something is plotted, and drop the range when nothing is.
        ``_frame_pb`` disables autorange, so a de-selected row otherwise leaves ITS
        numbers (67.771–69.771 s) ticking an empty grid — an axis describing a recording the dialog
        is no longer showing. The empty-state sentence is then the only thing in the plot."""
        for side in ("left", "bottom"):
            self.pb_plot.getAxis(side).setStyle(showValues=plotted)
        if not plotted:
            # A hard unit range, not autoRange(): with no data pyqtgraph's autorange KEEPS the old
            # bounds (67.771–69.771 → merely re-padded to 67.386–70.156). The plotting branches
            # each set their own range back, so nothing has to be restored here.
            self.pb_plot.getAxis("bottom").set_session_days(())
            self.pb_plot.getPlotItem().getViewBox().setRange(
                xRange=(0.0, 1.0), yRange=(0.0, 1.0), padding=0)

    def _set_pb_empty(self, message: str | None):
        """Show (or hide on None) the centred empty-state label."""
        if not message:
            self._pb_empty.setVisible(False)
            return
        self._pb_empty.setText(message)
        self._pb_empty.setVisible(True)
        self._centre_pb_empty()

    def _centre_pb_empty(self):
        """Put the empty-state label in the middle of the plot. Its pos() is read in the PARENT
        ITEM's (the ViewBox's) coordinates — PIXELS — so it must come from ``boundingRect()``, never
        from the data-space ``viewRect()``. Also wired to the ViewBox's ``sigResized`` so the label
        follows the box when the dialog is resized."""
        vb = self.pb_plot.getPlotItem().getViewBox()
        self._pb_empty.setPos(vb.boundingRect().center())

    def _frame_pb(self, xs: list[float], ys: list[float]):
        """Frame the plotted points: the whole days they fall on (``_pb_x_range``) and their bests
        (``_pb_y_range``). Autorange framed the points themselves, so one session — or a race
        day's several on one date — got a degenerate span the date axis ticked in hours or
        sub-seconds."""
        self.pb_plot.disableAutoRange()
        self.pb_plot.getAxis("bottom").set_session_days(xs)
        self.pb_plot.setXRange(*_pb_x_range(xs), padding=0)
        self.pb_plot.setYRange(*_pb_y_range(ys), padding=0)

    # ------------------------------------------------------------------ privacy: forget / clear
    def _on_context_menu(self, pos):
        """Right-click on a row → a small menu: "Use as reference for the open session" first (greyed,
        its hover saying why, when the row can't be), then "Session record…" and "Forget this
        recording". No menu on empty space or when none of their callbacks is wired."""
        if self._forget_recording is None and self._use_as_reference is None:
            return
        item = self.table.itemAt(pos)
        if item is None:
            return
        date_item = self.table.item(item.row(), _COL_DATE)
        if date_item is None:
            return
        fp = date_item.data(FP_ROLE)
        entry = next((e for e in self._entries if fp and e.get("fingerprint") == fp), None)
        menu = QMenu(self)
        # A greyed entry's reason lives on its hover, and a QMenu shows none unless asked.
        menu.setToolTipsVisible(True)
        ref_act = None
        if self._use_as_reference is not None:
            ref_act = menu.addAction(USE_AS_REFERENCE_ACTION)
            reason = self._reference_reason(entry)
            ref_act.setEnabled(reason is None)
            ref_act.setToolTip(USE_AS_REFERENCE_TIP if reason is None
                               else USE_AS_REFERENCE_REFUSED.format(reason=reason))
            if self._forget_recording is not None or self._edit_record is not None:
                menu.addSeparator()
        record_act = None
        if self._edit_record is not None:
            # "Do something to THIS recording" already lives on this menu, and writing up its
            # session is now one of the two things there are to do to a row.
            record_act = menu.addAction("Session record…")
            record_act.setToolTip(
                "Write up (or edit) this session's conditions, tyres and kart setup")
            if self._forget_recording is not None:
                menu.addSeparator()
        act = None
        if self._forget_recording is not None:
            act = menu.addAction("Forget this recording…")
            # Painted beside the item (a Mac context menu hides shortcuts unless asked): the key
            # that does the same from the table (`_forget_selected`).
            act.setShortcut(QKeySequence(Qt.Key_Backspace))
            act.setShortcutVisibleInContextMenu(True)
            act.setToolTip(
                "Remove this recording from the library index and delete its .pacer.json "
                "timing-line sidecar and its session record. Your video file is not touched.")
        chosen = menu.exec(self.table.viewport().mapToGlobal(pos))
        menu.deleteLater()    # parented to the dialog: left alone, one QMenu per right-click stays
        if chosen is None:
            return
        if chosen is ref_act:
            self._use_as_reference_row(entry)
        elif chosen is act:
            self._forget_row(date_item)
        elif record_act is not None and chosen is record_act:
            self.table.selectRow(date_item.row())
            self._edit_selected_record()

    def _forget_selected(self):
        """⌫ / Delete in the table: forget the selected row as the menu item does. Nothing selected,
        or a selection a filter has hidden, does nothing — the key never acts on a row off screen."""
        rows = self.table.selectionModel().selectedRows()
        if not rows or self.table.isRowHidden(rows[0].row()):
            return
        date_item = self.table.item(rows[0].row(), _COL_DATE)
        if date_item is not None:
            self._forget_row(date_item)

    def _forget_row(self, date_item: QTableWidgetItem):
        """Confirm, then forget the row (`_confirm_and_forget`) — ONE AT A TIME. A second ⌫ that
        reaches the table before the confirmation has the focus (offscreen, a box that never takes
        it) used to open a second "Forget …?" on top of the first, and Yes on both forgot the row
        and then acted again on the item the first forget had already re-rendered away. While a
        confirmation is open, the menu item and the keys do nothing."""
        if getattr(self, "_forget_open", False):
            return
        self._forget_open = True
        try:
            self._confirm_and_forget(date_item)
        finally:
            self._forget_open = False

    def _confirm_and_forget(self, date_item: QTableWidgetItem):
        """Confirm, then forget the row: the injected callback removes the index entry + deletes its
        sidecar (guarded in the app) and returns the fresh index, from which the table re-renders."""
        fp = date_item.data(FP_ROLE)
        if not fp:
            return
        entry = next((e for e in self._entries if e.get("fingerprint") == fp), None)
        if entry is None:
            return
        track = entry.get("track") or "unknown track"
        date = entry.get("date") or "no date"
        # Lead with the FILENAME: track + date alone can't tell two same-day unknown-track sessions
        # apart, and this confirm deletes that recording's sidecar.
        ok = QMessageBox.question(
            self, "Forget this recording",
            f"Forget “{_entry_name(entry)}” — {track} ({date})?\n\n"
            "This removes it from the library and deletes its .pacer.json timing-line "
            "sidecar" + (
                # NAME THE RECORD when there is one to lose. Its sidecar and its library row come
                # back the moment the recording is re-opened; a hand-typed record does not — the
                # footage does not know what tyres were on the kart — so a confirm that did not
                # mention it would be hiding the only irreversible half of this gesture.
                " and the session record you wrote for it (a copy of your records is kept as "
                "session_records.json.delete.bak)"
                if self._record_for(entry) is not None else "") +
            # …and the MARKS, named UNCONDITIONALLY where the record is named only when there is
            # one. "any marks" is true whether there are none or ten, and this dialog has no seam
            # to count them through — where it has one for records (`_record_for`). Naming a
            # possibility costs a clause; leaving the irreversible half of the gesture unmentioned
            # because the count was inconvenient to obtain costs the user their notes.
            ", along with any marks you wrote against it (kept as marks.json.delete.bak)"
            # …and the focus-list corners SET ON it, named the same way and for the same reason:
            # each is that recording's baseline, and the Coaching page would go on asking about it.
            " and any focus-list corners set on it (kept as focus.json.delete.bak)"
            ". Your video file is not touched.",
            QMessageBox.Yes | QMessageBox.No, QMessageBox.No)
        if ok != QMessageBox.Yes:
            return
        self._stop_update()
        self._index = self._forget_recording(entry)
        self._reload_records_guarded()
        self._rerender()
        self._show_act_notice()

    def _show_act_notice(self) -> None:
        """After a Clear, Restore… or Forget: the sentence it ended on when it stopped short, in
        the line under the list — the one this dialog already uses to say something about what it
        shows — until the selection moves. Nothing when the act did all it said."""
        if self._act_notice is None:
            return
        try:
            text = self._act_notice()
        except Exception:  # noqa: BLE001 — a notice query must never break the library
            _log.warning("library act notice not readable", exc_info=True)
            return
        if text:
            self.missing_line.setText(text)
            self.missing_line.setVisible(True)

    def _reload_records_guarded(self) -> None:
        """Re-read the session-record store after a mutation this dialog did not make (a clear, a
        restore, a forget — all three touch the records as well as the index). Guarded: a failing
        read leaves the store as it was rather than emptying the two columns, because an empty
        column here reads as "you never wrote these up"."""
        if self._reload_records is None:
            return
        try:
            store = self._reload_records()
        except Exception:  # noqa: BLE001 — a record read must never break the library
            _log.warning("session records not re-read", exc_info=True)
            return
        if isinstance(store, dict):
            self._records = store

    def _read_backup_info(self) -> dict | None:
        """What the automatic backup holds (a ``library.backup_summary`` dict) via the injected
        query, or None when it isn't wired / there's nothing restorable. Guarded: a failing query
        just means "no restore offered", never a broken dialog."""
        if self._backup_info is None:
            return None
        try:
            info = self._backup_info()
        except Exception:  # noqa: BLE001 — a backup query must never break the library
            _log.warning("library backup not readable", exc_info=True)
            return None
        return info if isinstance(info, dict) and info.get("entries") else None

    def _sync_restore_btn(self):
        """Enable Restore… only when there IS something to restore, and say which state it's in —
        the tooltip carries the backup's size + date so the button explains itself before it is
        clicked (and explains its own greyed-out state when there is no backup yet)."""
        btn = getattr(self, "restore_btn", None)
        if btn is None:
            return
        info = self._backup
        btn.setEnabled(info is not None)
        if info is None:
            btn.setToolTip(
                "No library backup yet — one is kept automatically as library.json.bak whenever "
                "the library is cleared")
        else:
            btn.setToolTip(
                f"Put back the automatic backup{_backup_when(info.get('mtime'))} "
                f"({_plural(int(info['entries']), 'recording')}). The library you have now is kept "
                "as the backup, so you can swap back")

    def _on_clear_library(self):
        """Confirm, then wipe the whole index via the injected callback (media + sidecars left
        untouched) and re-render to the empty state. The confirm names what SURVIVES (video files,
        sidecars) and — since this is the one destructive control in the app — where the copy of the
        index itself goes, plus the way back: Restore… when it's wired, otherwise the .bak file the
        Reveal in Finder button two along opens the folder for."""
        if self._clear_library is None or not self._entries:
            return
        recovery = ("You can put it back with “Restore…”."
                    if self._restore_library is not None else
                    "“Reveal in Finder” opens the folder that holds it.")
        ok = QMessageBox.question(
            self, "Clear library",
            f"Forget all {_plural(len(self._entries), 'recording')} from the library?\n\n"
            "This wipes the library index, every session record you have written and every mark "
            "you have made — your video files and their .pacer.json sidecars are left "
            "untouched.\n\n"
            f"A copy of each is kept first (library.json.bak, session_records.json.bak, "
            f"marks.json.bak). "
            f"{recovery}",
            QMessageBox.Yes | QMessageBox.No, QMessageBox.No)
        if ok != QMessageBox.Yes:
            return
        self._stop_update()
        self._index = self._clear_library()
        self._backup = self._read_backup_info()   # the wipe just created one
        self._reload_records_guarded()            # …and it wiped the session records too
        self._rerender()
        self._show_act_notice()

    def _on_restore_library(self):
        """Confirm, then put the automatic backup back via the injected callback and re-render. The
        confirm names BOTH sides — what is about to be replaced and what replaces it — because a
        restore is destructive in the other direction; it also says the current library becomes the
        backup, which is what makes this reversible."""
        if self._restore_library is None or not self._backup:
            return
        info = self._backup
        # Name each other store only when THIS restore puts it back: its plan skips a missing or
        # empty backup (`LibraryController._restore_summary` asks the plan), so a confirm that
        # always named the records and the marks promised back what was never kept.
        back = [noun for key, noun in (("records", "session records"), ("marks", "marks"))
                if info.get(key)]
        with_it = ("Your " + " and your ".join(back) + " are put back with it. ") if back else ""
        ok = QMessageBox.question(
            self, "Restore library",
            f"Replace this library ({_plural(len(self._entries), 'recording')}) with the backup"
            f"{_backup_when(info.get('mtime'))} "
            f"({_plural(int(info['entries']), 'recording')})?\n\n"
            f"{with_it}The library you have now is kept as the "
            "backup, so you can swap back; your video files and their .pacer.json sidecars are "
            "not touched either way.",
            QMessageBox.Yes | QMessageBox.No, QMessageBox.No)
        if ok != QMessageBox.Yes:
            return
        self._stop_update()
        self._index = self._restore_library()
        self._backup = self._read_backup_info()   # the swap replaced it with what we just left
        self._reload_records_guarded()            # …and the records were swapped back with it
        self._rerender()
        self._show_act_notice()

    def _rerender(self, keep_place: bool = False):
        """Rebuild the table + chart from ``self._index`` after a forget/clear. Rebuilds rather than
        surgically deleting one QTableWidget row so the sort keys / role data stay consistent.
        `keep_place` (the end of an Update run, which changed no row's presence): the sort column
        and order, the selected row — by its fingerprint, not its index — and the scroll stay."""
        hdr = self.table.horizontalHeader()
        sort = (hdr.sortIndicatorSection(), hdr.sortIndicatorOrder()) if keep_place else (
            _COL_DATE, Qt.DescendingOrder)
        current = self._selected_date_item() if keep_place else None
        keep_fp = current.data(FP_ROLE) if current is not None else None
        scroll = self.table.verticalScrollBar().value()
        self._entries = list(self._index.get("entries", []))
        self._update_title()                         # re-run with the visible count by _apply_filter
        self.table.setSortingEnabled(False)
        self.table.clearContents()
        self.table.setRowCount(len(self._entries))
        self._fill_rows()
        self.table.setSortingEnabled(True)
        self.table.sortItems(*sort)
        # Rebuild the track-filter combo (a forget/clear can change the distinct-track set); keep the
        # current pick if it still exists, else fall back to "All tracks". Block the change signal so
        # the rebuild doesn't re-trigger _apply_filter mid-render.
        prev = self.track_filter.currentText()
        self.track_filter.blockSignals(True)
        self.track_filter.clear()
        self.track_filter.addItem(_ALL_TRACKS)
        for name in self._distinct_tracks():
            self.track_filter.addItem(name)
        idx = self.track_filter.findText(prev)
        self.track_filter.setCurrentIndex(idx if idx >= 0 else 0)
        self.track_filter.blockSignals(False)
        self.track_filter._sync_tip()             # the blocked change did not re-read its hover
        if getattr(self, "clear_btn", None) is not None:
            self.clear_btn.setEnabled(bool(self._entries))
        self._sync_restore_btn()
        self._sync_update_line()                  # a forget or a clear changes what is left to do
        kept = next((r for r in range(self.table.rowCount()) if keep_fp is not None
                     and self.table.item(r, _COL_DATE).data(FP_ROLE) == keep_fp), None)
        if kept is not None:
            self.table.selectRow(kept)
        else:
            self._select_first_usable_row()
        self._apply_filter()
        if keep_place:
            self.table.verticalScrollBar().setValue(scroll)
            # ...unless his selected row's own new value moved it off screen: then it is brought
            # back into view (a row still partly in view leaves the scroll exactly as it was).
            current = self._selected_date_item() if kept is not None else None
            if current is not None and not self.table.visualItemRect(current).intersects(
                    self.table.viewport().rect()):
                self.table.scrollToItem(current, QAbstractItemView.EnsureVisible)

    # ------------------------------------------------------------------ open
    def _open_selected(self):
        """Re-open the selected recording via the injected callback (the app's `_load`). Closes
        the dialog first so the reload runs against the main window. No-op for a missing-file row
        (Open is disabled there, and double-click is guarded here too)."""
        item = self._selected_date_item()
        if item is None or bool(item.data(MISSING_ROLE)):
            return
        paths = item.data(PATHS_ROLE)
        if not paths:
            return
        self.accept()
        self._open_recording(list(paths))
