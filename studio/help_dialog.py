"""Help-menu dialogs: the keyboard-shortcut reference + the About card.

The whole interaction model (Space/M/G/C toggles, ←/→ stepping, chart-cursor scrub) is otherwise
undiscoverable — there's no on-screen hint for any of it. These two themed QDialogs are the
discoverable surface, opened from the Help menu (and F1). (The draggable start/finish line is the
exception: an unverified-timing recording now surfaces a persistent banner + an on-canvas "drag to
set start/finish" cue, so that one IS discoverable on the recordings where it matters.)

Single source of truth: ``COMMANDS`` below is the ONE place the app's interaction model lives, and
it is an ACTION registry — each row carries the name of the StudioWindow attribute that runs it, so
the ⌘K command palette (``command_palette.py``) is generated from the same list this card renders
and the two cannot drift. ``SHORTCUT_GROUPS`` is the card's view of it. The keys listed here MUST
stay in lockstep with the actual bindings, which are defined in
``StudioWindow._build_shortcuts`` (Space / M / G / C / 1-5 / [ / ] / ?), ``VideoView`` (F),
``StudioWindow.keyPressEvent`` (the ←/→ ± stepping) and the menus (⌘O, ⌘Z, ⌃⌘F, ⇧⌘S, ⌘K, F1).
Every accelerator row stores the ``QKeySequence`` itself rather than hand-typed glyphs, so the card
renders exactly what Qt paints in the menu bar (``⇧⌘S``, not ``⌘⇧S``) on whatever platform it runs
— see ``_key_text``. The drag / double-click interactions have no key binding — they're handled in
MapView (the draggable start/finish line), ScrubController (the chart cursor), CentralView
(double-click a panel header or the maximize button to maximize that panel) and VideoView
(double-click the video / the fullscreen transport button to fill the screen) — so they're
documented here as the only place a user can learn them. Both of those buttons are documented with
THEIR OWN glyph (see MAXIMIZE_GLYPH), not with a lookalike character.
If you change a binding ANYWHERE, change it HERE too — tests/test_help_dialog.py fails the build
when a live binding has no row, and it no longer only looks at app.py: it AST-scans every
`studio/*.py` for `QShortcut` constructions as well as harvesting the window's own accelerators, so
a key bound in a view (which is how `F` went undocumented) is caught too.
"""

from __future__ import annotations

from typing import NamedTuple

from PySide6.QtCore import QPoint, QSize, Qt
from PySide6.QtGui import QGuiApplication, QKeySequence
from PySide6.QtWidgets import (
    QDialog,
    QDialogButtonBox,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QScrollArea,
    QVBoxLayout,
    QWidget,
)

from . import APP_NAME, __version__, theme
from .widgets import WrapLabel

# ---------------------------------------------------------------- the two documented BUTTONS
# THE CARD PAINTS THE BUTTON'S OWN GLYPH, NOT A LOOKALIKE (D1-06).
#
# Two adjacent Layout rows documented two controls with characters neither control uses: ⛶ (U+26F6,
# which Inter lacks, so macOS resolved it to STIX Two Math — 8x8 px of ink) for the panel-maximize
# button, which actually paints Phosphor ph.corners-out at 10x10, and ⤢ (U+2922 -> Apple Symbols,
# 6x5 px) for the video-fullscreen button, which paints ph.arrows-out at 10x10. Two rows of one key
# column, two fallback faces, neither used by any button in the app. Change the button's glyph and
# the documentation silently became wrong.
#
# These are the names the buttons paint, and tests/test_glyph_vocabulary.py asserts each one
# against its own control — `central_view._MAXIMIZE_GLYPH` for the panel button and the literal
# `ToggleButton(glyph=...)` argument in `video_view` for the transport one, read out of the source.
#
# NAMED HERE RATHER THAN IMPORTED, on purpose. Importing central_view would drag the entire view
# stack (map + charts + pyqtgraph + the media pipeline) into a Help dialog that is otherwise a leaf,
# and `_MAXIMIZE_GLYPH` is private to that module — while the video button has NO constant to
# import at all, it passes its glyph inline to ToggleButton. So one mechanism covers both, and it
# is a stronger one than an import: an import guarantees the same STRING, the test guarantees the
# button actually paints it.
MAXIMIZE_GLYPH = "ph.corners-out"        # central_view's panel-maximize button
VIDEO_FULLSCREEN_GLYPH = "ph.arrows-out"  # video_view's transport fullscreen button


class GlyphKey(NamedTuple):
    """A key-column cell that ends in a CONTROL'S GLYPH rather than a keystroke: the words, then
    the Phosphor icon that control paints. `text` is what `_key_text` returns for the row, so the
    "every live binding is documented" guard reads it exactly like any other key."""

    text: str
    glyph: str

# ---------------------------------------------------------------- shortcut catalogue
# (key, what it does). Grouped by the same mental model the app uses: File (getting footage in),
# Playback (the transport), Navigation (moving through time + space), Analysis (the
# comparison/overlay tools). Each entry's key column is rendered in the mono face so the glyphs
# line up. See the module docstring for the cross-reference to where each key is actually bound.
#
# The key is either a literal str (a plain letter, or a drag / double-click gesture that has no
# binding) or the QKeySequence the action is actually bound to — the latter is rendered through
# _key_text at build time so a modifier row can never drift from the menu bar's own glyphs. The
# StandardKey members stay unresolved here on purpose: resolving one needs the platform theme,
# i.e. a live QGuiApplication, which does not exist at import time.
Keys = str | QKeySequence | QKeySequence.StandardKey | GlyphKey


class Command(NamedTuple):
    """ONE ROW OF THE REGISTRY — and the registry is now an ACTION registry, not a text one.

    It was a list of `(key, description)` pairs, and its docstring already called itself the single
    source of truth for the app's interaction model. That was true of the WORDS and could not
    become true of anything else: the ⌘K command palette needs to *invoke* what the card documents,
    and a pair of strings has nothing to invoke. Two lists would then have described the same
    thirty commands, drifting the first time one of them gained a row.

    So a row carries what it always carried plus, where the command has one, the NAME of the
    StudioWindow attribute that runs it:

      * `group` / `key` / `title` — exactly the card's group heading, key cell and description.
      * `run` — a StudioWindow attribute: a `QAction` (triggered) or a zero-argument method
        (called). `None` for a row that is a POINTER GESTURE with no command behind it (drag the
        chart cursor, drag a splitter) or whose command is a menu item the palette already
        harvests from the menu bar itself — see `command_palette.entries`, which is where the two
        halves meet. A `run` that does not resolve on a real window fails
        `tests/test_command_palette.py`, so the string cannot rot.
      * `palette_key` — the key column the PALETTE shows, for the one row whose card cell
        documents a pointer gesture in the same breath as its key (`F · double-click video`).
        The card wants both; a palette row wants the keystroke.
    """

    group: str
    key: Keys
    title: str
    run: str | None = None
    palette_key: str | None = None


#: The View menu item's text (app.py builds the action from it), so the card's row names the item
#: exactly as the menu bar and ⌘K paint it.
COLOURBLIND_MENU_ITEM = "Colour-blind-safe cues"

COMMANDS: list[Command] = [
    Command("File", QKeySequence.StandardKey.Open, "Open a recording"),
    # ⌘L — File ▸ Library…, the front door to everything analysed before today. `run` stays None
    # for the same reason the row above it does: the palette harvests the menu action itself, with
    # the accelerator Qt paints for it, so a `run` here would list the Library twice.
    Command("File", QKeySequence("Ctrl+L"), "Open the session library"),
    # The Library table's own keys (library_dialog: a QShortcut on the table, so no `run`): the
    # right-click menu's "Forget this recording…", asking its confirmation. Qt's NativeText, so
    # the cell reads ⌫ · ⌦ on a Mac and the source sweep finds each key.
    Command("File", "  ·  ".join(QKeySequence(k).toString(QKeySequence.NativeText)
                                 for k in ("Backspace", "Delete")),
            "Library: forget the selected recording (asks first)"),
    Command("Playback", "Space", "Play / pause the video", run="toggle_playback"),
    Command("Playback", "M", "Mute / unmute", run="toggle_mute"),
    # Slow motion, the most-asked-for thing this transport did not do: inputs happen faster than
    # they can be read at 1x, and the whole point of watching your own footage is reading them.
    Command("Playback", "[", "Play slower — 0.5× then 0.25× (slow motion)", run="slower_playback"),
    Command("Playback", "]", "Play faster — back to 1× then 2×", run="faster_playback"),
    # The pass's own two toggles appear on the transport while a Quickest passes row plays; L is
    # Loop's key, and the row beside it names Slow, which has no key ([ is already slow motion).
    Command("Playback", "L",
            "Loop the corner pass playing (again to stop); beside it, Slow plays the pass at 0.25×",
            run="toggle_pass_loop"),
    Command("Navigation", "← / →", "Step the video back / forward 1 second"),
    Command("Navigation", "Shift + ← / →", "Step the video back / forward 5 seconds"),
    # ONE FRAME (StudioWindow.keyPressEvent → VideoView.step_frame): the video's own frame rate,
    # both panes in a compare; held, it steps as fast as the footage decodes, stops at a clip end.
    # Two rows, not one "⌥⇧← / ⌥⇧→" cell, because ⌘K runs each direction by name. In Qt's
    # NativeText like the corner walk's row, so the glyphs are the menu bar's.
    Command("Navigation", QKeySequence("Alt+Shift+Right").toString(QKeySequence.NativeText),
            "Step one frame forward", run="step_frame_forward"),
    Command("Navigation", QKeySequence("Alt+Shift+Left").toString(QKeySequence.NativeText),
            "Step one frame back", run="step_frame_back"),
    # MARKS — the one cluster in this card that is not about reading a measurement. They sit in
    # Navigation rather than Analysis because that is what they DO: B puts a landmark on the
    # recording and , / . move between the landmarks, which is the same job as ← / → one step up.
    # THE ROWS MUST STAY CONTIGUOUS WITH THEIR GROUP: `shortcut_groups` buckets by first
    # appearance, and tests/test_command_palette.py flattens those buckets and compares them to
    # this list in order — so a Navigation row parked after the Analysis block fails the build.
    Command("Navigation", "B", "Mark this moment — write down what just happened",
            run="add_mark_at_playhead"),
    Command("Navigation", ",", "Jump to the previous mark", run="jump_to_previous_mark"),
    Command("Navigation", ".", "Jump to the next mark", run="jump_to_next_mark"),
    # A gesture's key cell is the bare verb and its description names the object: the cards share
    # ONE key column (ShortcutsDialog._share_key_column), so "Drag start/finish line" in the key
    # cell would set the description column of all thirty-odd rows (K10).
    Command("Navigation", "Drag", "Drag the chart cursor: scrub through the current lap"),
    Command("Navigation", "Drag",
            "Drag the start/finish line on the map: fix lap timing (key for unknown tracks)"),
    # The map marker (MapView.marker, movable): the README's layout always listed it, the card
    # did not. A gesture along the drive — past a finish it goes on into the next lap.
    Command("Navigation", "Drag", "Drag the marker on the map: move the video along the drive"),
    Command("Analysis", "G", "Toggle the g-meter overlay", run="toggle_gmeter"),
    Command("Analysis", "C", "Toggle compare mode (two laps side by side)", run="toggle_compare"),
    # The Laps table's own multi-select keys (Qt's, on the focused grid — so no `run`): the one way
    # to put a NON-adjacent second lap on the charts and map without the pointer, and it worked
    # for months documented nowhere. ⌘↓ / ⌘↑ walk the cursor without selecting; ⌘Space adds the
    # lap under it. In Qt's NativeText, like the corner-walk row, so the glyphs are the menu bar's.
    Command("Analysis", QKeySequence("Ctrl+Space"),
            "Laps table: add the lap under the cursor — ⌘↓ / ⌘↑ move the cursor without selecting"),
    Command("Analysis", "  ·  ".join(QKeySequence(k).toString(QKeySequence.NativeText)
                                     for k in ("Shift+Down", "Shift+Up")),
            "Laps table: extend the selection to the next / previous lap"),
    # The Laps grid's plain navigation keys (Qt's own, so no binding either sweep sees): each
    # moves the pick, and a pick takes the video to that lap's start. Home / End do not — on this
    # grid they move along the row (tests/test_help_dialog.py presses every one).
    Command("Analysis", "  ·  ".join(QKeySequence(k).toString(QKeySequence.NativeText)
                                     for k in ("Down", "Up")),
            "Laps table: the next / previous lap — the video goes to its start"),
    Command("Analysis", "  ·  ".join(QKeySequence(k).toString(QKeySequence.NativeText)
                                     for k in ("PgDown", "PgUp")),
            "Laps table: a page of laps down / up — the video goes to that lap's start"),
    # The charts' two instrument gestures. Both are named commands rather than lambdas for the same
    # reason every row here is: the palette has to be able to invoke what the key binds.
    Command("Analysis", "D",
            "Drop / clear the chart datum cursor (measures the interval between the cursors)",
            run="toggle_datum"),
    Command("Analysis", "N",
            "Jump to the next-biggest Δ loss (again to walk on, then back to the whole lap)",
            run="jump_to_next_loss"),
    # The lap-panel tabs were ONE row — "1 · 2 · 3 · 4 → Lap-panel tabs: Laps · Corners ·
    # Stats · Coaching" — which is good card copy and a bad registry entry: one row cannot carry
    # four targets, and a palette that cannot offer "Coaching" by name is not a palette. A row per
    # page costs the card the lines it can afford (it scrolls and is screen-capped since W14-03)
    # and buys each page its own searchable name — which is also why #269's Marks page joined as a
    # fifth row rather than as a word appended to a shared one.
    Command("Analysis", "1", "Lap panel: Laps", run="show_laps_tab"),
    Command("Analysis", "2", "Lap panel: Corners", run="show_corners_tab"),
    Command("Analysis", "3", "Lap panel: Stats", run="show_stats_tab"),
    Command("Analysis", "4", "Lap panel: Coaching", run="show_coaching_tab"),
    Command("Analysis", "5", "Lap panel: Marks", run="show_marks_tab"),
    # Corners ▸ Quickest passes: the table's own keys (↑/↓ move, Return plays), so `run` is None.
    # ⌘K lists one "Quickest C3 — lap 13" row per corner (command_palette._session_entries), and
    # "Export the C3 pass — lap 13…" for the pass the view names (no key: the palette is its door).
    Command("Analysis", "Return",
            "Corners, Quickest passes: play the selected corner's quickest pass, charts and map "
            "zoomed on it (again: the next level lap; Esc: the whole lap)"),
    # View ▸ Previous / Next corner pass, harvested by the palette from the menu. One cell, both
    # keys in Qt's own NativeText (⌥← · ⌥→ on a Mac), so the live-binding guard finds each.
    Command("Analysis", "  ·  ".join(QKeySequence(k).toString(QKeySequence.NativeText)
                                     for k in ("Alt+Left", "Alt+Right")),
            "Corner walk: play the previous / next corner's pass, one per press"),
    # View ▸ Lap race. `run` stays None for the ⌘⇧S row's reason: the palette harvests the menu
    # action itself (with its gate reason when the session cannot field two laps).
    Command("Analysis", "R",
            "Lap race: every clean lap leaves the start line together on the map (Esc ends it)"),
    # View ▸ Follow the race, harvested by the palette like the race itself; off outside a race.
    Command("Analysis", QKeySequence("Shift+R"),
            "Lap race: follow the field — the map zooms in and moves with it (again to leave)"),
    # The DESCRIPTION named the maximize button by a character the button does not paint, in a
    # sentence — where an icon cannot go. It names the button in words instead; the Layout
    # group below is where the glyph itself is documented.
    Command("Analysis", QKeySequence("Ctrl+Shift+S"),
            "Session statistics, full-window (again / the panel-maximize button to restore)"),
    # "timing-line", matching the menu item it documents: ⌘Z takes back SECTOR-line edits too,
    # and this card used to be one of the two surfaces (with the status bar) that said otherwise.
    Command("Editing", QKeySequence.StandardKey.Undo, "Undo the last timing-line edit"),
    # The key cell is the BUTTON (its own glyph) and the header gesture moved into the description,
    # for the one-key-column reason the Drag rows give (K10).
    Command("Layout", GlyphKey("Click", MAXIMIZE_GLYPH),
            "Maximize a panel to fill the window, or double-click its header "
            "(Esc / again to restore)"),
    Command("Layout", QKeySequence.StandardKey.FullScreen, "Enter / exit full screen"),
    # THE KEY CELL LEADS WITH `F`, which is the whole of the L1-08 hole this wave closed: `F` is
    # bound in video_view.py, not app.py, so the "every live binding has a row" guard — which
    # harvested a bare StudioWindow — never saw it, and the card documented only the double-click.
    Command("Layout", GlyphKey("F  ·", VIDEO_FULLSCREEN_GLYPH),
            "Make the video fill the screen, or double-click the video (Esc / again to restore)",
            run="toggle_video_focus", palette_key="F"),
    # The readout over the fullscreen video: lap, lap clock, Δ, speed (video_view, live readout).
    Command("Layout", "I", "Live readout over the fullscreen video: lap, lap clock, Δ, speed",
            run="toggle_live_readout"),
    Command("Layout", "Drag", "Drag any splitter: resize the panels (the layout is remembered)"),
    # View ▸ Colour-blind-safe cues: no key, and until this row no door but the View menu. Named by
    # its menu path, the item's own words (`COLOURBLIND_MENU_ITEM`, which app.py's action reads);
    # `run` stays None because the palette harvests the live menu action (one would list it twice).
    Command("Layout", "",
            f"View ▸ {COLOURBLIND_MENU_ITEM}: blue/orange instead of red/green"),
    # CONTROLS: the toolbar buttons that had no way in but the pointer (StudioWindow's "toolbar
    # controls, as named commands"). The first row is the rule a Tab-focused button now follows
    # (widgets.KeyboardPress); the rest have no key — ⌘K is their door, by the name each button's
    # tooltip uses, greyed with the button's own reason when it is off (StudioWindow.command_gate).
    Command("Controls", "Return",
            "Press the button you reached with Tab or ⇧Tab (Space too)"),
    Command("Controls", "", "Ideal lap: overlay the ideal lap's Δ on the charts",
            run="toggle_ideal_overlay"),
    Command("Controls", "", "Brake/Throttle band on the charts (estimated)",
            run="toggle_brake_throttle"),
    Command("Controls", "", "Hero readout reference: vs ideal lap, or vs best lap",
            run="toggle_ideal_readout"),
    Command("Controls", "", "Snap to track: timing-line handles jump to the trace",
            run="toggle_snap_to_track"),
    Command("Controls", "", "Add sector: drop another sector line on the map", run="add_sector"),
    Command("Controls", "", "Reset sectors: remove every sector line you placed",
            run="reset_sectors"),
    Command("Controls", "", "Maximize panel: Video (again to restore)",
            run="maximize_video_panel"),
    Command("Controls", "", "Maximize panel: Map (again to restore)", run="maximize_map_panel"),
    Command("Controls", "", "Maximize panel: Charts (again to restore)",
            run="maximize_charts_panel"),
    Command("Controls", "", "Maximize panel: Laps (again to restore)", run="maximize_lap_panel"),
    Command("Controls", "", "Next slow lap: walk to the next lap that names its slow corner",
            run="next_slow_lap"),
    Command("Help", QKeySequence("Ctrl+K"), "Find and run any command"),
    # `run` stays None even though `?` is a live binding: Help ▸ Keyboard shortcuts is a menu item,
    # so the palette already carries this command with the accelerator Qt paints for it. A `run`
    # here would list the same dialog twice, once per surface that knows how to open it.
    Command("Help", "F1  ·  ?", "Show this shortcut reference"),
]


def shortcut_groups() -> list[tuple[str, list[tuple[Keys, str]]]]:
    """`COMMANDS` in the shape the card renders: `[(group, [(key, description), …]), …]`, groups in
    first-appearance order. The card is a VIEW of the registry now — it cannot list a command the
    palette does not have, or miss one the palette does."""
    groups: dict[str, list[tuple[Keys, str]]] = {}
    for cmd in COMMANDS:
        groups.setdefault(cmd.group, []).append((cmd.key, cmd.title))
    return list(groups.items())


#: The card's own data, unchanged in shape and in public name — every existing reader (the dialog
#: below, tests/test_help_dialog.py, tests/test_glyph_vocabulary.py) keeps reading exactly this.
SHORTCUT_GROUPS: list[tuple[str, list[tuple[Keys, str]]]] = shortcut_groups()

# Your-data & privacy disclosure (Help ▸ Your data & privacy). Honest + calm: everything is local
# and offline. The card opens by framing the list as exhaustive, so it has to BE exhaustive: one
# bullet per store the app writes — the per-video sidecar plus all three app-support files
# (library.json, prefs.json, tracks.json) — and a removal route that reaches every one of them.
# Kept here (with the shortcuts / about copy) as the single source of the app's Help-menu text.
PRIVACY_TITLE = "Your data & privacy"
PRIVACY_PARAGRAPHS = [
    # "NO NETWORK" STOPPED BEING TRUE BY CONSTRUCTION when the welcome screen began offering the
    # demo on a fresh launch (LEFT-24): "… · N MB download" is one click from the first screen, and
    # it is the app's one fetch. So the claim names its exception — reworded inside the same three
    # lines, measured (the body stays 667 px of its 680 px cap); ", offline" paid for it.
    "Pacer Studio runs entirely on your Mac. It does not upload, sync or share anything — no "
    "account, no telemetry, no network unless you ask for the demo. Everything below stays on "
    "this computer.",
    "What it stores, and where:",
    "•  Timing-line sidecar — when you place or drag a start/finish or sector line, Pacer saves "
    "those lines next to your video as a small \"<name>.pacer.json\" file, so your lap timing "
    "survives a restart. It holds those lines' coordinates and the track name — no video.",
    # THE TWO STORES THIS CARD NEVER NAMED ride in this bullet (board review UX-9d moved the
    # Library's own paragraph here as a link): session_records.json and focus.json. It costs no
    # line — measured, the card's body stays 667 px of its 680 px cap on the 800 px harness display
    # — because the sentence about what the index powers made room for them.
    "•  Session library — \"~/Library/Application Support/pacer/library.json\": each recording's "
    "file path(s), track name, GPS date and lap times. Beside it: session_records.json (the "
    "conditions you type — never looked up online) and focus.json (your focus list).",
    "•  Preferences — \"~/Library/Application Support/pacer/prefs.json\" remembers your speed "
    "unit, palette, window size and panel layout, plus the last folder you opened a recording "
    "from (a path into your filesystem).",
    # ONE BULLET, AND A SHORT ONE. This card's opening line frames the list as exhaustive, so a new
    # store has to appear here — but the card is capped at 85% of the screen and had exactly 73 px
    # of slack (607 px of copy in a 680 px viewport on the 800 px display the test harness runs on,
    # measured). A six-line bullet took it to 715 and opened the card with a scrollbar over copy
    # that used to fit; a four-line one still overshot by 3. Three lines, stating what the file
    # holds — which is the question this card answers, and every word of it is a thing the user
    # typed.
    "•  Marks — \"~/Library/Application Support/pacer/marks.json\" holds your marks: a moment in "
    "a recording, a type and a colour, and your own note.",
    "•  Saved tracks — \"~/Library/Application Support/pacer/tracks.json\" holds each track you "
    "save: its name, its start/finish and sector lines, and the centre point and bounding box "
    "used to recognise the track next time. Those are GPS coordinates of where you drive.",
    "How to remove it:  open File ▸ Library…, right-click a recording and choose "
    "\"Forget this recording\" to drop it from the index and delete its sidecar, or click "
    # "the sidecars and the library only" was already false — forgetting has taken the session
    # record with it since that store landed, and now the marks too. Said as what it DOES cover it
    # costs no line and stops understating the gesture.
    # THE LOG FILE IS NAMED HERE, NOT IN A BULLET OF ITS OWN (E2). It is a file the app writes, so
    # this card has to say so, but the card had 13 px of slack (a 667 px body in its 680 px cap on
    # the 800 px harness display, measured): a two-line bullet took the body to 711 px and opened
    # the card on a scrollbar. The words added below land on this paragraph's last line, so the card
    # is exactly as tall as it was; longer wordings ("the app's warnings log …") measured one line
    # over. What the log holds is said where it is needed: the crash dialog names it.
    # THE DEMO'S CACHE (demo/, the clip the welcome downloads: the pinned `demo._DEMO_BYTES`) is
    # named the same way and for the same reason, and it had even less room: this paragraph's last
    # line was full, so "the whole index", "your preferences" and "log file" gave back the
    # characters "the demo (demo/)" costs. Measured: 7 lines before and after, the body still 667 px.
    "\"Clear library\" to wipe the index. That covers a recording's own data only — to remove "
    "everything, including preferences, saved tracks, the demo (demo/) and the log "
    "(logs/pacer.log), quit Pacer and delete the folder \"~/Library/Application Support/pacer\". "
    "Your video files are never touched.",
]

APP_TAGLINE = "Race-telemetry analysis for GoPro footage."
APP_BLURB = (
    "Open a GoPro recording and Pacer Studio reconstructs the laps from its embedded GPS — then "
    "lets you scrub the footage against the map, speed / Δ charts and a g-meter overlay, compare "
    "your laps (and other recordings) side by side, and find where the time goes."
)


def _key_text(key: Keys) -> str:
    """The TEXT of one row's key column. A str is literal (a plain letter, or a drag gesture
    with no binding); a GlyphKey contributes its words (its glyph is painted beside them, see
    _key_widget); a QKeySequence / StandardKey is rendered with Qt's OWN native text, which is
    what the menu bar paints — so the card cannot disagree with the menus it documents, and a
    non-macOS run reads "Ctrl+Shift+S" instead of Mac glyphs."""
    if isinstance(key, GlyphKey):
        return key.text
    if isinstance(key, str):
        return key
    return QKeySequence(key).toString(QKeySequence.NativeText)


#: Keys whose character is a speck in the KeyCap face — "," and "." painted 1.5 x 2 px of ink at
#: the card's size (craft review, discovery 6) — are written as the named keys the card already
#: uses for Space and Return. The card only: the palette and the binding guards read `_key_text`,
#: Qt's own spelling, and each cap keeps that as its "key" property. "[" and "]" stay glyphs: they
#: are full-height strokes (3 x 11 px of ink, a capital's height), read like the keycap print, and
#: "Right bracket" would tie "Shift + ← / →" (86 px) for the card's widest key cell.
_NAMED_CAPS = {",": "Comma", ".": "Period"}


def _cap_text(key: Keys) -> str:
    """What one key cap on the shortcuts card SHOWS: `_key_text`, a speck character named."""
    text = _key_text(key)
    return _NAMED_CAPS.get(text, text)


def _key_cap(text: str) -> QLabel:
    """One KEY CAP label: BarLabel's dimmed small-header type in the MONO face, so the glyphs line
    up into a gutter. It shipped as BarLabel + a one-line `font-family` patch that spelled the whole
    mono stack out by hand — a literal copy of theme.MONO_STACK, in a file that cannot see it
    drift. It is theme's [role="KeyCap"] now; see that rule for why this is a missing role rather
    than a legitimate one-off."""
    label = QLabel(text)
    label.setProperty("role", "KeyCap")
    label.setAlignment(Qt.AlignRight | Qt.AlignTop)
    return label


def _key_widget(key: Keys) -> QWidget:
    """The whole key column for one row: a KeyCap label, plus — for a GlyphKey — the Phosphor icon
    the documented control actually paints, rendered through the same `theme.icon()` the button
    itself goes through (see MAXIMIZE_GLYPH).

    The pair is right-aligned inside the gutter like every other cap, so the icon lands where a
    trailing character used to and the column still reads as a column."""
    if not isinstance(key, GlyphKey):
        cap = _key_cap(_cap_text(key))
        cap.setProperty("key", _key_text(key))
        return cap
    box = QWidget()
    row = QHBoxLayout(box)
    row.setContentsMargins(0, 0, 0, 0)
    # SPACE_XS between the words and the glyph — the gap WITHIN one cell. The string it replaces
    # carried two mono spaces (13.2 px); ICON_PX's box already contributes ~3 px of padding around
    # its ~10 px of ink, so the sub-step lands the ink where the character's did.
    row.setSpacing(theme.SPACE_XS)
    row.addStretch(1)                       # the caps are a right-aligned gutter
    row.addWidget(_key_cap(key.text))
    icon = QLabel()
    icon.setFixedSize(QSize(theme.ICON_PX, theme.ICON_PX))
    icon.setAlignment(Qt.AlignCenter)
    # C.text_dim: the KeyCap role's own colour, so the glyph reads at the same weight as the words
    # it completes rather than louder than them.
    icon.setPixmap(theme.icon(key.glyph, color=theme.C.text_dim)
                   .pixmap(QSize(theme.ICON_PX, theme.ICON_PX)))
    # A pixmap has no text for a screen reader; the meaning has to stay in the accessibility tree.
    icon.setAccessibleName(key.glyph)
    row.addWidget(icon)
    row.setAlignment(Qt.AlignTop)
    return box


def _copy_column(spacing: int, inset: int = theme.SPACE_XL) -> tuple[QScrollArea, QVBoxLayout]:
    """The scrolling column of a read-only Help card: a frameless, vertically-scrolling QScrollArea
    around a plain widget column. Returns (scroll area, the layout to add paragraphs to).

    Both cards used to put their paragraphs straight into the dialog, which set only a minimum
    WIDTH — so every height Qt permitted below the copy's height guillotined the last paragraphs
    with no scrollbar and no cue. The scroll area guarantees the text stays reachable; _fit_to_copy
    below is what keeps it off screen in the first place.

    THE INSET IS SPACE_XL, AND PROSE DOES NOT GET A SCALE OF ITS OWN. This was `20, 18, 20, 16` —
    four numbers for one box — under a guard exemption arguing that a reading column has "its own
    typographic measure … off the scale and off it consistently". It was not consistent: the same
    claim covered the Shortcuts card's 12/10/12/12 and the export dialog's 16/14/16/14, three
    different insets for the same job, which is the definition of a nudge rather than a measure. And
    the scale already declares the step this wants — SPACE_XL is documented as "a page's own
    breathing room (empty states, dialog bodies)" — so a PROSE_* token at 20 would have bought a
    ninth spacing value to preserve numbers nobody chose.

    What a prose column legitimately owns is `spacing`, and it stays a PARAMETER because its two
    callers mean different things by it: the About card's four lines are one identity block
    (SPACE_S, the gap inside a bar), the Privacy card's are paragraphs (SPACE_M, the panel gutter).
    That is the one place these cards diverge, and now it is stated instead of being 8 and 10.

    `inset` IS THE SAME KIND OF PARAMETER, and it exists because the third Help card was the one
    card of the three with neither this scroll area nor the screen cap below it — it opened 733 px
    tall with a hard 717 px floor, off the bottom of the two smallest 13-inch scaled modes (695 and
    615 px of available height), with the Close button as the part that went missing (QA W14-03).
    The MECHANISM it was missing is generic; the reading inset is not. Shortcuts is a reference
    TABLE whose group strips run flush to the card's edges and whose rows carry their own control
    insets (see ShortcutsDialog._group_body, and the prose in tests/test_design_system.py that
    settled which surface takes which spacing), so it takes this column at inset 0 rather than
    growing a fourth margin. Sharing the scroll and the cap while keeping the typography apart is
    the whole point of the parameter — the alternative was a second copy of the mechanism."""
    body = QWidget()
    column = QVBoxLayout(body)
    column.setContentsMargins(inset, inset, inset, inset)
    column.setSpacing(spacing)
    scroll = QScrollArea()
    scroll.setWidgetResizable(True)
    scroll.setFrameShape(QFrame.NoFrame)
    # The copy wraps, so it never needs horizontal room — an h-scrollbar would only ever be noise.
    scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
    scroll.setWidget(body)
    return scroll, column


def _fit_to_copy(dialog: QDialog, scroll: QScrollArea, column: QVBoxLayout) -> None:
    """Open the card at the height its copy actually needs, and make that the floor — Qt then
    refuses the shrink instead of hiding the tail of the text.

    Run from showEvent, not __init__: the wrapped height of a paragraph is only real once the
    global QSS font is polished onto the labels and they have been laid out at the card's actual
    width, so a construction-time heightForWidth under-reads it (measured 588 px against a real
    940 px on the privacy card). ``totalMinimumSize`` then reads the heights WrapLabel has
    already asserted. Idempotent, so re-showing the card is a no-op. Capped at the screen: a card
    whose copy outgrows a small display scrolls rather than opening taller than the desk."""
    body = scroll.widget()
    # Lay the copy out at the width it will really get (minus the scrollbar, so the estimate errs
    # tall) — that is what makes WrapLabel assert each paragraph's wrapped height, which
    # totalMinimumSize then sums.
    #
    # AND HOLD IT THERE FOR THE MEASUREMENT, which is the half this was missing. `widgetResizable`
    # means the scroll area owns the body's width, so it takes it straight back: the labels were
    # measured at the 412 px the viewport had rather than the 400 px asked for here, came out one
    # wrapped line short, and the privacy card opened 16 px under its copy with a scrollbar it did
    # not need. It went unnoticed because widgets.WrapLabel used to RATCHET — a paragraph that had
    # once measured taller kept the height — so the missing line was supplied by a bug. With the
    # ratchet gone (a label now reports what it needs at the width it has) the read has to be
    # taken at the right width, and turning the scroll area's management off for the duration is
    # what makes the width the one this line set. A second activate() cannot help: the value is
    # correct for a width nobody will use.
    resizable = scroll.widgetResizable()
    scroll.setWidgetResizable(False)
    body.resize(max(1, dialog.minimumWidth() - scroll.verticalScrollBar().sizeHint().width()),
                body.height())
    body.layout().activate()
    need = column.totalMinimumSize().height()
    scroll.setWidgetResizable(resizable)
    screen = dialog.screen() or QGuiApplication.primaryScreen()
    room = int(screen.availableGeometry().height() * 0.85) if screen is not None else need
    height = min(need, max(240, room))
    if scroll.minimumHeight() != height:
        scroll.setMinimumHeight(height)
        dialog.resize(dialog.width(), max(dialog.height(), dialog.sizeHint().height()))


class ShortcutsDialog(QDialog):
    """Help ▸ Keyboard shortcuts. A read-only, themed reference grouped File / Playback /
    Navigation / Analysis / Editing / Layout / Help. Inherits the global QSS (PanelHeader section
    headers, BarLabel-styled key column); content is data-driven from SHORTCUT_GROUPS so the list
    can't drift from the layout, and each accelerator's glyphs come from its own QKeySequence so it
    can't drift from the menu bar either. Self-contained — takes no app state, so it's trivially
    constructible in headless tests.

    IT SCROLLS AND IT FITS THE SCREEN, like its two siblings. This is the longest card in the app —
    seven groups, thirty-odd rows — and it was the only one of the three built straight into its
    own root layout: no scroll area, so nothing could be reached once a height was refused, and no
    screen cap, so Qt refused every height below 717 px. On the two smallest 13-inch scaled modes
    (1152x720 and 1024x640, i.e. 695 and 615 px of available height) that put the Close button and
    the HELP group off the bottom of the display, with no scrollbar and no way to shrink the card
    (QA W14-03; #187 grew the band by 18 px, it did not open it). The groups now live in the same
    `_copy_column` the copy cards use — at inset 0, because this card's strips are flush and its
    rows own their spacing — under the same `_fit_to_copy` cap, so the card opens at the height its
    rows need or at 85% of the display, whichever is smaller, and scrolls for the rest."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setWindowTitle(f"{APP_NAME} — keyboard shortcuts")
        # 640, not 560, since the groups share ONE key column (K10): it is "Shift + ← / →" wide
        # (86 px) for every group, where Analysis's own column was ~36 px, so at 560 eight
        # descriptions wrapped against main's four. Measured offscreen in Inter: 624 px wraps 3,
        # 632 and 640 wrap 1 — the card gets wider, not taller.
        self.setMinimumWidth(640)

        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)
        # inset 0 / spacing 0: the group strips are flush to the card's edges and each group body
        # carries its own control margins, so the column adds nothing of its own — the scroll and
        # the screen cap are all this card wants from _copy_column.
        scroll, column = _copy_column(spacing=0, inset=0)
        root.addWidget(scroll)

        self._grids: list[QGridLayout] = []
        for title, rows in SHORTCUT_GROUPS:
            # Flush PanelHeader strip per group — same surface bg + hairline as every panel header.
            header = QLabel(title.upper())
            header.setProperty("role", "PanelHeader")
            column.addWidget(header)
            column.addWidget(self._group_body(rows))
        self.ensurePolished()           # the KeyCap role's mono face is a QSS font: measure with it
        self._share_key_column()

        # Standard close button row (Esc / Enter both dismiss via the button box's default). It
        # stays OUTSIDE the scroll area, like the copy cards' — the way out of a card must not be
        # the thing you have to scroll to find.
        buttons = QDialogButtonBox(QDialogButtonBox.Close)
        buttons.rejected.connect(self.reject)
        buttons.accepted.connect(self.accept)
        box = QWidget()
        box_layout = QVBoxLayout(box)
        box_layout.setContentsMargins(theme.SPACE_M, theme.SPACE_S, theme.SPACE_M, theme.SPACE_M)
        box_layout.addWidget(buttons)
        root.addWidget(box)
        self._scroll, self._column = scroll, column

    def showEvent(self, event):
        super().showEvent(event)
        self._share_key_column()
        _fit_to_copy(self, self._scroll, self._column)
        self._end_on_a_row()

    def _end_on_a_row(self) -> None:
        """When the card is capped below its rows, open it with the scroll column ending in the
        gap after a whole row (or a whole group), never through one.

        At 1280x800 the 85% cap ended the column 263 px into ANALYSIS's 363, through whatever row
        stood there, so the card opened on a sliced line and read as cut off rather than as a list
        that scrolls on. The column is shortened to the last row boundary that fits — at most one
        row's height — so its foot is a gap and the scrollbar says the rest is below. The cap
        itself, and every rule `_fit_to_copy` holds, are unchanged. Idempotent."""
        scroll, body = self._scroll, self._scroll.widget()
        self.layout().activate()
        body.layout().activate()
        cap = scroll.minimumHeight()
        ends = []
        for g in self._grids:
            group = g.parentWidget()
            last = g.rowCount() - 1
            for r in range(g.rowCount()):
                cells = [g.itemAtPosition(r, c) for c in (0, 1)]
                bottom = max(it.widget().mapTo(body, QPoint(0, it.widget().height())).y()
                             for it in cells if it is not None)
                ends.append(group.mapTo(body, QPoint(0, group.height())).y() if r == last
                            else bottom + g.verticalSpacing())
        if not ends or max(ends) <= cap:
            return                                          # every row fits: nothing to cut
        fit = max((e for e in ends if e <= cap), default=0)
        if 0 < fit < cap:
            scroll.setMinimumHeight(fit)
            self.layout().activate()        # lower the card's own floor before asking for less
            # _fit_to_copy just opened the column at `cap` (the viewport is not laid out yet).
            self.resize(self.width(), self.height() - (cap - fit))

    def _share_key_column(self) -> None:
        """Give every group's key column the width of the WIDEST key cell on the card, so every
        description starts at one x (K10, cool/card-and-keys).

        Each group is its own grid, and a grid sizes its key column to its own widest cap: the card
        read as seven tables, its descriptions starting at six different x (42 to 227 px offscreen)
        — File's "⌘O" beside Layout's "F · double-click video ·" glyph. The width is MEASURED off
        the cells themselves (their size hints, in the polished KeyCap face), so a new widest key
        moves the shared column with it — which is why a GESTURE's key cell is a bare verb ("Drag",
        "Click" + the button's glyph) and its object is in the description: a long cell would set
        the description column of every row. Today "Shift + ← / →" is the widest, at 86 px.
        Idempotent; re-run at show, where the face is final.

        AND EACH CAP SITS ON ITS DESCRIPTION'S BASELINE. Both cells are top-aligned, and the cap's
        mono face at the header size has a shorter ascent than the description's, so every cap
        stood ~3 px above the line it labels (craft review, discovery 6). The cap is lowered by the
        difference of the two ascents, measured off the polished faces."""
        for g in self._grids:
            for r in range(g.rowCount()):
                key_item, desc_item = g.itemAtPosition(r, 0), g.itemAtPosition(r, 1)
                if key_item is None or desc_item is None:
                    continue
                ascent = desc_item.widget().fontMetrics().ascent()
                kw = key_item.widget()
                for cap in [kw, *kw.findChildren(QLabel)]:
                    if isinstance(cap, QLabel) and cap.property("role") == "KeyCap":
                        drop = max(0, ascent - cap.fontMetrics().ascent())
                        cap.setContentsMargins(0, drop, 0, 0)
        cells = [g.itemAtPosition(r, 0).widget() for g in self._grids
                 for r in range(g.rowCount()) if g.itemAtPosition(r, 0) is not None]
        width = max((c.sizeHint().width() for c in cells), default=0)
        for g in self._grids:
            g.setColumnMinimumWidth(0, width)

    def _group_body(self, rows: list[tuple[Keys, str]]) -> QWidget:
        """A two-column grid (key | description) for one group. The key column is mono + dimmed
        (BarLabel role) and right-aligned so the glyphs line up into a tidy gutter; the
        description is the primary text colour and wraps (a WrapLabel, so a wrapped row is TALLER
        rather than sliced in half).

        THIS CARD IS A REFERENCE TABLE, NOT PROSE, so it takes control spacing rather than the copy
        cards' SPACE_XL reading inset: a key cap beside its description is a ROW, and the group
        headers above them are the app's own PanelHeader strips. The row gap was 6 and is SPACE_S —
        a description here can wrap to two lines, so the gap BETWEEN rows has to beat the gap
        WITHIN one or two rows read as one."""
        body = QWidget()
        grid = QGridLayout(body)
        grid.setContentsMargins(theme.SPACE_M, theme.SPACE_S, theme.SPACE_M, theme.SPACE_M)
        grid.setHorizontalSpacing(theme.SPACE_L)
        grid.setVerticalSpacing(theme.SPACE_S)
        grid.setColumnStretch(1, 1)
        for r, (key, desc) in enumerate(rows):
            grid.addWidget(_key_widget(key), r, 0)
            grid.addWidget(WrapLabel(desc), r, 1)
        self._grids.append(grid)        # its key column joins the card's one (_share_key_column)
        return body


class AboutDialog(QDialog):
    """Help ▸ About Pacer Studio. A small themed card: app name (hero), one-line tagline, and a
    short blurb on what it does (analyses GoPro race telemetry). Self-contained / app-state-free."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setWindowTitle(f"About {APP_NAME}")
        self.setMinimumWidth(380)

        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)
        # SPACE_S: the four lines below (wordmark, version, tagline, blurb) are ONE identity block,
        # not four paragraphs — the gap inside a bar, not the gap between paragraphs.
        scroll, column = _copy_column(spacing=theme.SPACE_S)
        root.addWidget(scroll)

        name = QLabel(APP_NAME)
        name.setProperty("role", "Title")
        column.addWidget(name)

        version = QLabel(f"v{__version__}")
        version.setProperty("role", "Note")
        column.addWidget(version)

        tagline = QLabel(APP_TAGLINE)
        tagline.setProperty("role", "Tagline")
        column.addWidget(tagline)

        blurb = WrapLabel(APP_BLURB)
        blurb.setProperty("role", "Note")
        column.addWidget(blurb)

        buttons = QDialogButtonBox(QDialogButtonBox.Close)
        buttons.rejected.connect(self.reject)
        buttons.accepted.connect(self.accept)
        box = QWidget()
        box_layout = QVBoxLayout(box)
        # The card's own inset, so Close lines up with the left edge of the copy above it; no top
        # margin because the copy column's SPACE_XL bottom already provides the gap.
        box_layout.setContentsMargins(theme.SPACE_XL, 0, theme.SPACE_XL, theme.SPACE_XL)
        box_layout.addWidget(buttons)
        root.addWidget(box)
        self._scroll, self._column = scroll, column

    def showEvent(self, event):
        super().showEvent(event)
        _fit_to_copy(self, self._scroll, self._column)


class PrivacyDialog(QDialog):
    """Help ▸ Your data & privacy. A read-only, themed card disclosing what Pacer stores locally
    (the per-video .pacer.json sidecar and every app-support store — tests/test_help_dialog.py
    names them) and how to remove it. All copy is single-sourced from PRIVACY_PARAGRAPHS.
    Self-contained / app-state-free (headless-safe)."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setWindowTitle(f"{APP_NAME} — {PRIVACY_TITLE}")
        self.setMinimumWidth(460)

        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)
        # SPACE_M: these ARE paragraphs — a framing line, a list of four bullets and a removal
        # route — so they take the panel gutter rather than the About card's tighter block gap.
        scroll, column = _copy_column(spacing=theme.SPACE_M)
        root.addWidget(scroll)

        heading = QLabel(PRIVACY_TITLE)
        # The same [role="Title"] the About card's name and the welcome wordmark wear. It was
        # 18px/700 inline, i.e. a FIFTH type step that no scale declared, one pixel of hierarchy
        # away from a heading nobody else in the app has; HERO is the step this rank has.
        heading.setProperty("role", "Title")
        column.addWidget(heading)

        for para in PRIVACY_PARAGRAPHS:
            label = WrapLabel(para)
            label.setProperty("role", "Note")
            label.setTextInteractionFlags(Qt.TextSelectableByMouse)
            column.addWidget(label)

        buttons = QDialogButtonBox(QDialogButtonBox.Close)
        buttons.rejected.connect(self.reject)
        buttons.accepted.connect(self.accept)
        box = QWidget()
        box_layout = QVBoxLayout(box)
        # The card's own inset, so Close lines up with the left edge of the copy above it; no top
        # margin because the copy column's SPACE_XL bottom already provides the gap.
        box_layout.setContentsMargins(theme.SPACE_XL, 0, theme.SPACE_XL, theme.SPACE_XL)
        box_layout.addWidget(buttons)
        root.addWidget(box)
        self._scroll, self._column = scroll, column

    def showEvent(self, event):
        super().showEvent(event)
        _fit_to_copy(self, self._scroll, self._column)
