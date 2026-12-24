# Desktop → web parity, at c736c218 (2026-12-24)

**Headline.** The analysis maths is almost all on the web already. What the owner sees as "much less functions" is
mostly (1) the coaching loop and first-open debrief, (2) the export dialog, and (3) functions buried in collapsed
panels, "More", or keys. Table B is worth as much as table A.

How checked: source only (no app was run, web or desktop). Each "missing" row was searched for in `web/src`
(names, desktop strings, desktop module names) and compared with the deferred list in `docs/WEB-REPORT.md` ~306-325.
That list is partly stale: ⌘K, chart/map zoom, datum, laying laps over each other and demo video ARE built now.
Line numbers are as of this commit. "Maths" = what already exists in `web/src/analysis`. Efforts are judgement, not measured.
Paths: desktop = `studio/`, web = `web/src/`. Effort S / M / L. Priority P1 (owner will notice) / P2 / P3.

**Status, 2026-12-24 (WEB-254).** The column "Now" is of today's code and of the demo, walked with real clicks at 1440x900 and 390x844.
All 27 of table A are there, A11 as PNG frames only. All 26 of table B are found without a key. The rest of the file is as it was written.

## A. Missing on the web

| # | Feature | Now | What it does | Desktop | Web files | Maths on web? | Eff | Pri |
|---|---|---|---|---|---|---|---|---|
| A1 | First-open debrief | Built: opens on a new recording and on the demo; button in the head, in Coaching and in Settings | A new recording opens on a full page: best lap big, its line with the corners to work on ringed, PB standing, first finding, Jump / Compare | `app.py:1890`, `coaching_panel.py:728,931,1325` | new `app/Debrief.tsx`+css, mount in `App.tsx` | Yes: `coaching.ts`, `typical.ts`, `store/pbs.ts`, `pbMark.ts`; line drawing in `reportFigures.ts` `thumbOps` | M | P1 |
| A2 | Focus list | Built: Coaching ▸ Focus corners, and in the debrief | Pick up to 3 corners to work on per track; add / remove / replace; first open pre-fills it | `focus.py:139`, `coaching_panel.py:322`, `library_controller.py:1914` | new `analysis/focus.ts`, `store/focus.ts`; `WhereBody.tsx`; `social/backup.ts` | No (corner windows and matched passes exist) | L | P1 |
| A3 | Focus verdict | Built | Next session at that track: did each focus corner move? Gives no number when conditions, layout or spread do not allow one | `focus.py:1120`, `session.py:3996-4167` | same as A2 | Partly: `diary.ts` `comparable` | in A2 | P1 |
| A4 | Export resolution + quality | Built: Export | 720p / 1080p / 1440p / source; High / Standard, for an ordinary lap export (web has both for comparisons only) | `export_controller.py:673,709` | `export/ExportScopes.tsx`, `scopes.ts`, `estimate.ts`, `export.worker.ts` | `compareFrame.ts` has the frame/bitrate rules | M | P1 |
| A5 | Broadcast style | Built: Export ▸ Broadcast | Timing tower, Δ bar, big speed, larger minimap with corner names | `export_controller.py:734`, `overlay/broadcast.py`, `overlay/layout.py` | new `export/broadcast.ts`; `overlay.ts`, `protocol.ts` | Δ bar and its scale exist (`overlayMore.ts`, `telemetry.ts`) | L | P1 |
| A6 | Corner cards in the export | Built: Export | 2 s card leaving each corner: min speed, Δ vs best lap | `overlay/corner_cards.py:132` | new `export/cornerCards.ts` | Yes: `lapCorners.ts` | M | P1 |
| A7 | Ghost in the export | Built: Export | Ring on the minimap where the best lap was at the same lap time | `overlay/ghost.py:147` | new `export/ghost.ts` | Yes: `race.ts` | S | P1 |
| A8 | Track and date line in the export | Built: Export | One line under the lap time | `overlay/track_date.py:79` | `export/overlay.ts` | n/a | S | P2 |
| A9 | Lead-in / run-off | Built: Export, 0 / 5 / 10 s | 0 / 5 / 10 s before and after the lap | `export_controller.py:716` | `export/scopes.ts` (`cut` already exists for passes) | Yes | S | P1 |
| A10 | Frame shape for the full overlay | Built: Export, 9:16 and 1:1, crop or fit | Source / 9:16 / 1:1, crop or fit. Web has a 9:16 clip with a simpler overlay (`cards/Clip.tsx`); no 1:1 video, no fit-with-bars | `export_controller.py:690,695` | `export/export.worker.ts`, `vertical.ts` | n/a | M | P2 |
| A11 | Overlay-only export | Built as PNG frames, where a browser can write to a folder (Chrome, Edge); no ProRes | Transparent overlay for an editor: ProRes 4444 or PNG sequence | `export_controller.py:704` | `export/export.worker.ts`, `scopesRun.ts` (folder writer exists) | n/a. ProRes is not a WebCodecs encoder: offer PNG sequence only | M | P3 |
| A12 | Brake/Throttle band on the chart | Built: chip over the chart | Graded pedal-style trace under the speed curve. Web draws only the on/off Braking / Coasting bands | `plots_view.py:715,981` | `app/chartInk.ts`, `chartInk.css` | Yes: `mapLineModes.ts` `pedalIntensity` | S | P1 |
| A13 | Live Δ / speed readout outside full screen | Built: button in the player row; on a phone too, without a scroll (WEB-254) | Big Δ (vs ideal / vs best chip) and speed for this moment, always on screen. Web has it only in full screen and, between the videos, in a comparison | `central_view.py:3728,1252` | `app/fullscreen.ts` (lift the readout), `VideoPanel.tsx` | Yes: `readout.ts` | S | P1 |
| A14 | g-dial over the windowed video | Built: as A13 | G lays the dial on the picture. Web's G opens a panel at the foot of the page; the dial is on the picture only in full screen | `video_view.py:1595`, `gmeter_overlay.py` | `app/fullscreen.ts`, `GMeter.tsx`, `Shortcuts.tsx` | Yes | S | P1 |
| A15 | Maximise any panel | Built: button, double-click, Esc | Button or header double-click makes map, charts, laps or video fill the window; Esc restores | `central_view.py:1893,1869` | `App.tsx`, `app.css`, new `app/maximize.ts` | n/a | M | P1 |
| A16 | Resizable panels, remembered | Built, kept in this browser | Drag the splitters; layout kept | `central_view.py:2001` | `App.tsx`, `app.css`, new `app/layout.ts` | n/a | M | P2 |
| A17 | Compare with your previous PB | Built in the debrief; WEB-254: also by the PB chip and first in Compare ▸ My recordings | One press: loads the recording that held the previous best and plays both best laps | `app.py:5578`, `library_controller.py:428` | `app/reference.tsx`, `store/pbs.ts`; button in the debrief and by the PB badge | PB rows exist; recording lookup is new | M | P1 |
| A18 | New-PB moment | Built in the debrief; WEB-254: a line with Compare where the debrief does not open | A card on the page when a session beats the PB. Web shows a small "PB" word | `overlays.py:434` | `SummaryStrip.tsx`, `store/pbMark.ts` | Yes: `pbMark.ts` `judge` (used only by the report) | S | P1 |
| A19 | Lap-strip card as a picture | Built: Share ▸ picture ▸ lap strip | Every lap a bar in driven order, best named, as a PNG. Web draws it only inside the HTML report | `export_controller.py:644`, `share_lapstrip.py:199` | `cards/Picture.tsx`, `cards/paint.ts` | Yes: `reportFigures.ts` `stripData`, `stripOps` | S | P2 |
| A20 | Entry · Apex · Exit bar per coaching row | Built | Where in the corner the time goes, as three coloured segments. Web says it only in words or a Stats hover | `coaching_panel.py:1421` | `WhereBody.tsx` | Yes: `levers.ts` `phaseReport`; triple is in the CORNERS hover data | S | P1 |
| A21 | "Inspect this number…" | Built: ⋯ in a row ▸ Inspect | Right-click a lap time, split or corner best: window, raw fixes, method, re-derived value, Copy as CSV | `provenance.py`, `provenance_panel.py:72`, `session.py:2940-2972` | new `analysis/provenance.ts`, `app/Inspect.tsx`; `LapPlus.tsx`, `Stats.tsx` | No; `Session.raw` is there | L | P3 |
| A22 | Right-click menus on tables | Built: ⋯ and right-click | Play this pass · Export this pass… · Compare with my typical pass | `central_view.py:2605` | new `app/rowMenu.ts`; also needs a visible "⋯" for touch | Yes: `pass.ts`, `atPass.ts`, `scopes.ts` | S | P2 |
| A23 | Quickest passes ▸ "Every lap" strip | Built | A dot for each lap's time through the corner, in the row | `lap_table.py:3557,3923` | `Stats.tsx`, new `app/PassStrip.tsx` | Mostly: `quickest.ts`, `typical.ts` `counted` | S | P2 |
| A24 | Dist and Entry columns in the lap table | Built: columns menu | Lap distance and speed at the line | `lap_table.py:376` | `LapTable.tsx` / `LapPlus.tsx`, `analysis/lapTable.ts` | Distance yes; entry speed is in `lapsCsv.ts` | S | P3 |
| A25 | Snap to track | Built: Edit track ▸ Snap to track | Timing-line handles jump to the driven line | `map_view.py:2147,3205` | `app/Sectors.tsx` | Trivial nearest point | S | P3 |
| A26 | Chapter chip | Built; not on a phone outside full screen, where the row has no room | Which chapter of a multi-file recording is playing | `central_view.py:1273` | `VideoPanel.tsx` | Yes: `mediaClock.ts` | S | P3 |
| A27 | Help ▸ About · Your data · Report a problem | Built: Library ▸ Your data ▸ About | What the app is, what it stores and how to remove it, a way to report. Web has a sharing-privacy page, no such page | `app.py:3477-3487`, `help_dialog.py` | new `social/About.tsx`, `social/nav.ts` | n/a. Link must send nothing by itself | S | P3 |

Not verified by running it: whether A5-A8 keep export speed. Each adds per-frame drawing in the worker.

## B. On the web, but hidden

| # | Function | Now | Where it hides now | Better place |
|---|---|---|---|---|
| B1 | Compare two laps (the main objective) | Found: Compare in the head | A small "vs" in each lap row, or key C. No button named Compare on the player | A labelled Compare button in the player bar, with lap A / lap B pickers |
| B2 | Reference from another recording | Found: Compare ▸ My recordings, Shared laps | "Reference recording", a collapsed panel under the laps, Stats and Where the time is | A tab in the same Compare picker: This session · My recordings · A shared lap |
| B3 | Where the time is (coaching) | Found: Coaching tab | Collapsed below the fold on a computer | Open by default, as a tab beside Laps |
| B4 | Stats: up to 16 tabs in one row (Session, Data trust, Pace, Stints, Moments, Ideal lap, Corners, Lap corners, Braking, …) | Found: tabs, Stats in four groups | One collapsed panel at the page's foot | Top-level tabs Laps · Corners · Coaching · Stats · Marks as on the desktop; Stats keeps the rest in 3-4 groups |
| B5 | Lap corners | Found: Corners tab | Stats ▸ 8th tab, or key 2 | The Corners tab above |
| B6 | Marks | Found: player row and Marks tab | Stats ▸ last tab; B adds one | "Mark" button in the player bar; Marks tab above |
| B7 | g-meter | Found: player row | Collapsed panel at the foot; key G | Toggle in the player bar (with A14) |
| B8 | Lap race | Found: Race laps on the map | Text link under Stats; key R | Button on the map; it is one of the most shareable views |
| B9 | Commands (⌘K), shortcut card | Found: search icon; the shortcut card from it | Text links under Stats | Search icon in the page header |
| B10 | Export choices: scope, Δ bar, g-meter, pass, all laps, whole recording | Found: Export dialog | Export ▸ More, a small link; the main button exports at once with no choices | One Export dialog with a preview; the button opens it |
| B11 | Comparison video | Found: Export dialog | Export ▸ More, only while a pair is picked | "Export this comparison" beside the two videos |
| B12 | Picture and vertical clip of a lap | Found: Share | Export ▸ More | A Share button: Picture · Clip · Post · File |
| B13 | Session report, lap times CSV, channels CSV, Copy stats summary | Found: Export dialog | Buttons inside the collapsed Stats panel | The same Export dialog, "Data and report" |
| B14 | Corner walk (⌥← / ⌥→) | Found: ‹ C3 › in the player row | Keys and ⌘K only | ‹ C3 › stepper on the player while a corner is selected |
| B15 | Next-biggest loss (N) | Found: Next loss | Key and ⌘K only | "Next loss" button in the chart's tool strip |
| B16 | Quickest passes, Loop, Slow, vs typical | Found: Play in each corner row; WEB-254: a corner's name on the map or the chart plays it | Stats ▸ Corners, lower table; controls appear only once a pass plays | A Play button in each corner row and on the map's corner labels |
| B17 | Lay up to six laps over each other | Found: Chart column, Add a lap | Small ticks in the lap table; ⌘-click | Named column "Chart", and "Add a lap" on the chart |
| B18 | Ideal lap line on the chart | Found: chip row; WEB-254: a chip that cannot be used says why when pressed | Button there only while the strip is Δ to the fastest | Always-there chip row on the chart: Ideal · Brake/Throttle · Brake points |
| B19 | Slow-lap reasons | Found: in the selected row | "▼ C5" cue and its hover; footer link | Show the sentence in the selected lap's row |
| B20 | Every explanation of a figure | Found: (i) on the headings | Hover, focus or tap on the cell; nothing says so | A small "i" on each heading |
| B21 | Map line colours (7 modes) | Found: chip row with swatches | A plain select on the map | Chip row or segmented control with a colour swatch |
| B22 | Timing-line handles, Add sector, Save as track… | Found: Edit track | Handles show on map hover; Save as track only when it applies | "Edit track" mode on the map holding all of them (with A25) |
| B23 | Session record | Found: Conditions in the head (not on the demo, nor in a phone's head) | One line at the foot of the lap table; a button per library row | "Conditions" chip in the header beside the track name |
| B24 | Saved tracks; chart of best laps | Found: Library, chart first; Tracks tab | Library ▸ "Your tracks…"; the chart appears only once a named track is chosen | PB chart on the library's first screen for the last track; Tracks as its own tab |
| B25 | km/h or mph, colour-blind cues | Found: Settings | Me ▸ Settings (the colour tick also under Stats) | A gear in the analysis header |
| B26 | Full-screen readout | Found: with A13 | Only after F; I hides it; nothing announces it | Comes with A13 |

## B2. Never listed, found on the desktop since (WEB-254)

| Function | Desktop | Now |
|---|---|---|
| The marker moves between the GPS fixes, with a tail of the last 2.4 s | `timeline.trace_tail`, `map_view._PlayheadTail` | Built: `analysis/trail.ts`, `app/corners.ts`. No tail with reduced motion. Wider than the desktop's, to be seen on the speed colours |
| A corner under the pointer is ringed on the map and lit on the chart | `central_view._on_corner_hovered` | Built, and a press plays it |
| ESTIMATED / GPS LOW by the lap times, opens Data trust | `central_view.show_data_trust` | Built: at the foot of the lap table |
| Library ▸ Use as reference for the open session | `library_dialog.py` | Built: a recording's sheet ▸ Compare with the open recording |
| Clear library | `library_dialog.py` | Not built: one at a time in the library, all by clearing the site's data (About says so) |
| The Δ rolls to its value after a seek | `motion.py` | Not built: it jumps |

## C. Present, treated as equal (names only; from source and parity records, not re-run)

- Open files, folder or drop; chapters chained; recent list; demo; missing-chapter and refused-file notices
- Lap table: sort, Δbest bar, ★, sector columns, slow-lap finder, laps left out with reasons
- Speed · Δ chart: zoom, pan, datum, window statistics, distance/time axis, brake points, gain shading, Δ to ideal
- Map: seven line modes, legend, zoom, marker drag, corner labels, sector and start lines, undo, revert, compare ghost
- Video: seek bar, lap ruler, quality strip, marks band, speeds 0.25-2×, frame step, mute, full screen
- Compare: two panes, live Δ, typical pass, cross-recording reference
- Lap race with packs, interval, speed, follow
- Stats: all sections, three charts, hovers, data trust; session moments; stints; ideal lap; rolling lap
- Corners per lap, quickest passes, corner walk, loop, slow
- Coaching lines, theme, every corner with its reason (not the focus list, debrief or phase bar: A1-A3, A20)
- Marks: add, edit, range, filter, search, delete, undo
- Session record, sticky fields, like-for-like line; saved tracks (save, rename, delete); library search, filters, PB chart
- HTML report, lap CSV, channels CSV, stats summary; comparison video with layout, resolution, quality
- Lap picture with Copy; mph; colour-blind cues; command palette; shortcut card; back up / restore

**OS-only, skipped:** Reveal in Finder, menu bar and window full screen, `.app` packaging, command-line opening,
sidecar file beside the MP4 (web keeps lines in IndexedDB), the app log and crash reporter, VideoToolbox encoders,
finding sibling chapters by itself (a browser sees only the files or folder given), Reduce motion as a menu item (web follows the system).

**Refused, skipped:** everything in `studio/docs/refused-2026-09.md`. Closest to this list, so do not build:
predicted lap time, Δ-trace band or sector chips on the clip (§24-26), per-corner cells on the share card (§27),
heat-to-heat comparison (§8), "which corners moved" over every corner (§38), RPM (§11), ideal-lap film (§31).
The focus verdict (A3) is allowed because it is limited to chosen corners and gated.

## Packages (six, disjoint files)

**Do first, one small PR by one agent (the seam).** These files would otherwise be touched by everyone:
- `app/App.tsx`: mount points for tabs (P3), Debrief (P2), header actions (P6), Export and Share buttons (P1, P6)
- `contracts.ts`, `app/store.ts`, `store/db.ts`: add the optional fields and the focus record up front
- Then P3 alone owns `App.tsx` and `app.css`; every other package adds its own css file

**P1 Export studio** — A4-A11, B10, B11, B13. Owns `export/**`. New `ExportDialog.tsx` with a live preview
(`overlay.ts` already paints on any canvas). Order: dialog + A4 + A9, then A7, A8, A6, A5, A10, A11.
Calls `analysis/{report,lapsCsv,channelsCsv,reportPaint}`; does not edit them.

**P2 Coach** — A1, A2, A3, A20, B3 (content). Owns `app/WhereTime.tsx`, `app/WhereBody.tsx`, new `app/Debrief.tsx`,
`analysis/{focus,coaching,levers}.ts`, `store/focus.ts`, `social/backup*.ts`. Order: A20, A1, A2, A3.

**P3 Player and layout** — A13-A16, A26, B1, B3 (placement), B4 (tab shell), B6-B9, B14, B16 (player side), B26.
Owns `App.tsx`, `app.css`, `VideoPanel.tsx`, `ComparePane.tsx`, `fullscreen.ts`, `pass.ts`, `atPass.ts`, `GMeter.tsx`,
`Shortcuts.tsx`, `Palette.tsx`, `shortcutRows.ts`, `video/**`. Largest package; split Compare picker (B1) from layout if two agents.

**P4 Chart and map** — A12, A25, B15, B17 (chart side), B18, B21, B22. Owns `chartInk.*`, `chartHands.*`,
`speedChartView.ts`, `SpeedChart.tsx`, `Views.tsx`, `MapLine.tsx`, `mapHands.ts`, `trackMapView.ts`, `Sectors.*`, `Race.tsx`.

**P5 Tables and stats** — A21-A24, B4 (inside Stats), B5, B17 (table side), B19, B20. Owns `LapTable.tsx`, `LapPlus.*`,
`LapNotes.tsx`, `Stats*.ts*`, `LapCorners.tsx`, `Marks.tsx`, `analysis/{lapTable,quickest,stats*,provenance}.ts`.

**P6 Session head, PB, sharing, library** — A17, A18, A19, A27, B2, B12, B23-B25. Owns `SummaryStrip.tsx`,
`reference.tsx`, `DiaryLine.tsx`, `diaryDialog.ts`, `store/{pbs,pbMark}.ts`, `cards/**`, `social/{Library,Logbook,About}.tsx`, `social/nav.ts`.

**Calls across packages:** P3 → P6 for the reference picker (B2) and P3 → P4 to start a race (B8): agree the function names in the seam PR.
A17's button in the debrief: P2 calls a function P6 exports.

**Shared files that will still conflict, and what to do**
- `web/budgets.json`: `boot.js` is capped at 22,300 and `boot.css` at 4,900 bytes. New UI must be lazy chunks. Have one agent (the merger) edit budgets.
- `app/shortcutRows.ts` is checked against the desktop's card by the parity check: only P3 edits it.
- `app/Palette.tsx` finds buttons by CSS class (`.map-ctl button`, `.lap-foot button`, `.export button`, `.stats-tabs button`).
  Moving or renaming those silently drops them from ⌘K: tell P3 when one moves.
- `web/scripts/edge-cases.mjs` also selects by class (2,697 matching lines, a loose count): moving panels (B3-B7) will break many cases. Expect that cost in P3 and P5.

**Fastest visible wins (all S, maths ready):** A12, A13, A14, A18, A20, A7, A9, then B1, B8 and B3.
