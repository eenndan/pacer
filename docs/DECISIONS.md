# Decisions — the owner's rulings, the defaults applied, and the freeze

Pacer is built by agents for one owner. Until this file, his rulings and the decisions taken for
him lived in untracked working logs, where "adopted in docs" could be written down and never
committed. This file is the tracked record. Three rules:

- **An agent never makes a ruling.** It records one only as the owner gave it, relayed and quoted
  with its date.
- **A default is recorded as "default applied <date>", never as his answer.** He can overrule any
  row at any time. The overrule is quoted here with its date, and what was built on the default is
  revisited.
- **A pull request that relies on a row cites its id** (for example RUL-11).

On 2026-09-28 the owner said "implement the plan … don't ask me questions, run until done". So no
ruling below was put to him: every default applied that day, not after the week the plan allowed.

**The ids this page cites.** RUL-n, WEB-1 to WEB-9, SRV-n (the local server; in
[BACKEND-PLAN.md](BACKEND-PLAN.md) the same letters number its work packages) and S1-S6 are defined
on this page (WEB-10 upward are the work packages of [WEB-PLAN.md](WEB-PLAN.md); a default a package applied is
WEB-n.k, the k-th of package WEB-n, so it never takes a package's number), and Cn is a corner as the
app numbers it, in track order. The others are kept so a row can be traced to where it came from,
and they name items in the maintainers' private notes, which are not in this repository:

- R1-R14 (R11 here, R13 in [AGENT-GUARDRAILS.md](AGENT-GUARDRAILS.md)) and item 15-V1: the
  recommendations of the board review of 2026-09-23, and a part of item 15 on its list of owner
  acts.
- The FOLLOW ledger (called the board ledger in section 4) and PRODUCT-n: the ledger that tracked
  what came of the board review, and the product findings, both from the review of 2026-09-28.
- O5 and O6: two of the questions the 2026-09-28 review put to the owner; RUL-6 and RUL-7 here.
- ADV-n: the coaching-advice findings of the hands-on QA round of 2026-09-28.
- FIRST-OPEN-LOOP-n, TRUTH-n, COACHING-n, GATES-n, PROCESS-n, LONGEVITY-n, FRONT-DOOR-n: the work
  packages of the 2026-09-28 fix plan. A package that has merged is the pull request whose title
  starts with its id.
- D8: that plan's decision to check each input only the owner can give once, when the batch that
  needs it is dispatched (section 5).

## 1. Rulings

| Id | Ruling | Default | Status | What follows |
|---|---|---|---|---|
| RUL-1 | North-star: adopt "a craft showcase whose proof is that its author races with it", or keep July's | keep July's "portfolio / craft showcase" | default applied 2026-09-28 on the owner's instruction not to be asked | The README and landing page keep today's wording. |
| RUL-2 | A circuit results sheet as an optional input (one DATA TRUST line, plus his kart number) | no | default applied 2026-09-28 on the owner's instruction not to be asked | No circuit-timing row is built. |
| RUL-3 | Premises, not choices: a sprint is arrive-and-drive (a different fleet kart each time), and the Sandown 3h recording's camera stayed in one kart across its driver changes | none — premises | unconfirmed 2026-09-28; nothing further is built on them | The kart-number record and the pre-promoted focus rest on the arrive-and-drive premise, still unconfirmed (section 4). |
| RUL-4 | A per-stint driver label on an endurance recording | no | default applied 2026-09-28 on the owner's instruction not to be asked | No stint labels. |
| RUL-5 | The race-day agreement: a 10-minute talk, plus two counts he pastes from the app's log | the store listing only: no talk, no counts | default applied 2026-09-28 on the owner's instruction not to be asked | The race-day read reports S2 and S4 as not observable, and holds no talk (S6); section 3. |
| RUL-6 | The focus loop: keep it, demote it, or turn it off | frozen as is until the freeze end; then keep it | default applied 2026-11-12 on the owner's instruction not to be asked: keep (frozen as is from 2026-09-28 to the freeze end, 2026-11-09) | FIRST-OPEN-LOOP-15 changes nothing; FIRST-OPEN-LOOP-8 builds, and -10 waits for a race day (section 6). |
| RUL-7 | Lead the debrief with the lap ("Export best lap" and "Compare with your PB" on any day) | frozen as is until the freeze end; then no | default applied 2026-11-12 on the owner's instruction not to be asked: no (frozen as is from 2026-09-28 to the freeze end, 2026-11-09) | The lap-first debrief buttons are not built: FIRST-OPEN-LOOP-12 and -14 are recorded as not built. |
| RUL-8 | The theme sentence names the one corner that decides it | frozen as is until the freeze end; then build it | default applied 2026-11-12 on the owner's instruction not to be asked: build (frozen as is from 2026-09-28 to the freeze end, 2026-11-09) | COACHING-4 builds: the sentence changes after the freeze. |
| RUL-9 | Footage consent: publish a telemetry slice, a 6-8 minute sample, or neither | neither; the demo stays synthetic | default applied 2026-09-28 on the owner's instruction not to be asked | No recording or telemetry is published beyond the approved stills and the 20 s clip (§4 item 6); the next demo is synthetic too. |
| RUL-10 | Track the agents' `.claude/settings.json` in git, or keep it untracked | untracked | default applied 2026-09-28 on the owner's instruction not to be asked | The settings stay out of git; [AGENT-GUARDRAILS.md](AGENT-GUARDRAILS.md) is their deny rules' reference copy. |
| RUL-11 | Packaging: keep the macOS `.app` (then CI would launch it on every tag) or drop it (source only) | drop the step and every claim of a working `.app` | default applied 2026-09-28 on the owner's instruction not to be asked: drop | Done 2026-09-30 (LONGEVITY-2, #497): the tag job no longer builds an `.app`, and no page claims one works. `packaging/` stays as an ungated local recipe that no CI job builds or launches ([PACKAGING.md](PACKAGING.md)). |
| RUL-12 | The showcase release: 0.6 or 1.0 | 0.6 | default applied 2026-09-28 on the owner's instruction not to be asked | The next release is 0.6.0. |
| WEB-1 | Rebuild Pacer as a web page. His notes of 2026-12-19, translated: "Rebuild the app as a web page, completely. All computation must be very fast. Video must play at the quality that suits the device, so playback is quick. First target: a browser on a computer. Phones come later, and the design must allow for them. For the user it must be as simple as possible: you open the site and point it at your file on the Desktop (drop it, or whatever is quickest and least painful). The data is scanned, and you immediately see the split into laps. Then you immediately see the fastest lap, and you export it with its telemetry together with the video. The page must load as little as possible, and the user must take in all the important information very quickly." | none — a ruling | owner ruling 2026-12-19 | Overrules RUL-7: the page leads with the fastest lap and its export. The plan is [WEB-PLAN.md](WEB-PLAN.md). The site is static files, and no recording, telemetry or user data ever leaves the machine; no analytics, no third-party scripts. The product-freeze rules for `studio/` do not apply to `web/`; every safety rule does. |
| WEB-2 | The web page's address | the `*.pages.dev` address | default applied 2026-12-19 | No domain is bought or configured. |
| WEB-3 | Whether the desktop app is retired when the page reaches MVP parity | kept, frozen | default applied 2026-12-19 | `studio/` is untouched except for fixes. |
| WEB-4 | The look of the web export's overlay | the desktop's Classic overlay, simplified: lap timer with "★ BEST", speed, mini-map, the honesty stamp | default applied 2026-12-19 | No delta bar and no g-meter in the first version. |
| WEB-5 | Where the web export's save dialog opens | the Movies folder, never the footage folder | default applied 2026-12-19 | "Exports stay beside the footage" (section 4) holds for the desktop app only. |
| WEB-6 | How closely the WASM core must match the desktop core | exactly equal to a portable native build of the same sources, and within 1e-9 s of the desktop core's lap times | default applied 2026-12-19 | Measured difference 3.5e-10 s (libm and fused multiply-add); the desktop build is not changed. |
| WEB-7 | A drop that holds several recordings | open the newest, list the others | default applied 2026-12-19 | No question is asked at the drop. |
| WEB-8 | The web export's frame rate | the source's | default applied 2026-12-19 | The desktop's 30 fps cap is not carried over. |
| WEB-9 | Tests and the separate verifier during the first web waves. His instruction of 2026-12-19: "save your progress in PRs as you go. Don't worry about tests yet - develop quickly and save progress." | none — an instruction | owner instruction 2026-12-19 | The skeleton packages merge without their gates; WEB-24 and WEB-25 bring them. |
| WEB-54.1 | Whether the web places sector lines on its own, and shows the Sectors and Splits tabs without lines | no: no line until the user clicks Add sector, and no Sectors or Splits tab without lines (the demo included) | default applied 2026-12-20 | The desktop's way (R11): it has sectors only when the driver adds lines. |
| WEB-54.2 | Which laps the sector collapse check runs over (a line within 0.2 % of an earlier one on any such lap is dropped) | the valid laps minus those timed across a missing chapter; the desktop runs it over all valid laps | default applied 2026-12-20 | The same laps the web's corners and best lap use (WEB-41); identical to the desktop on a recording with no missing chapter. |
| WEB-54.3 | Where the Sectors and Splits tabs sit in Stats | after "Corners by lap" | default applied 2026-12-20 | The desktop shows SECTORS and SPLITS as sections, not tabs. |
| WEB-54.4 | The note under SPLITS | the desktop's `SPLITS_NOTE`, word for word | default applied 2026-12-20 | |
| WEB-54.5 | The SECTORS and SPLITS cell hovers (typical and best gaps, the as-measured clause) | not ported | default applied 2026-12-20 | WEB-76: the SPLITS table's own explanation (SPLITS_TOOLTIP) is now offered as its hover; the cell hovers are still not ported. WEB-79: still not ported (not among its builders; PR #1036 lists them). WEB-80: offered — SECTORS' Best and σ, every SPLITS cell (★, both anchors, the as-measured clause), string-equal to the desktop's items on every cell of the four synthetic sessions' five line sets and a seeded as-measured case (PR #1037). |
| WEB-54.6 | The form a recording's sector lines are kept in, in IndexedDB | LOCAL metres, with the frame's fingerprint (the first fix's local x, y and the fix count); the desktop's sidecar keeps lat/lon | default applied 2026-12-20 | The web's local frame is a pure function of the recording's bytes (the cleaned fixes' centre), and IndexedDB keeps float64 exactly, so a reopen or a fresh scan gets the lines back bit-equal; lat/lon would round-trip through the core with ~1e-9 m of noise. A fingerprint that no longer matches drops the lines. |
| WEB-54.7 | What Add sector does with lines already placed | replace the whole set with n + 1 evenly spaced lines, as the desktop does while no line was dragged | default applied 2026-12-20 | The web had no line drag then, so its lines were always the suggested ones. WEB-55 brought the drag and with it the desktop's other branch: once the lines are not exactly `suggest_sectors(n)` (within a micron), Add sector appends one line, `suggest_sector(n)`, and leaves the others where they are. |
| WEB-54.8 | Undo (⌘Z) of a sector change | WEB-55: ⌘Z / Ctrl+Z undoes the last sector edit — Add sector, Reset sectors, a drag of a line's end, a run of arrow-key moves of one end (one step) — from one stack for the session on screen (up to 100 steps), no redo, not kept across a reopen or another recording; not while typing in a field | default applied 2026-12-20 | The desktop undoes it through its timing-line undo stack, which also holds the start line's moves; the web's start line is not editable. Before WEB-55: none, Reset sectors was the way back. |
| WEB-55.1 | What the lap table's S columns show on a lap the desktop's table does not list (an invalid lap, or one timed across a missing chapter) | a blank cell in every S column | default applied 2026-12-20 | The desktop's lap table lists only the valid laps; the web lists every lap (WEB-30), and a blank is what the desktop prints for a lap with no split in a column. |
| WEB-55.2 | The S cells' hovers (the split's sentence, the best-split legend, the as-measured clause) and the right-click "Inspect this number" | not ported: the S header carries "Sector k split (s)" only | default applied 2026-12-20 | As WEB-54.5 for the Stats tables. WEB-76: still not ported (the per-cell hovers are WEB-76's unshipped area 4). WEB-79: still not ported (the S cells are not among its builders; PR #1036 lists them). WEB-80: still not ported, deliberately (WEB-80.3): the lap table is in boot.js. |
| WEB-55.3 | Whether a sector line can be moved from the keyboard, and by how much | yes: each end is a focusable handle; the arrow keys move it 1 m east/west/north/south in local metres, 5 m with Shift, each press re-timed at once | default applied 2026-12-20 | The desktop's handles are pointer-only; 1 m is about one pixel on a map that fits a kart track, so a press visibly moves the line without overshooting a boundary. |
| WEB-55.4 | The desktop's "Snap to track" toggle for a released handle | not ported: a released end stays exactly where it was let go | default applied 2026-12-20 | The desktop's default is off (free placement, `map_view._snap_to_trace`); the line is timed through its infinite extension, so where along it an end sits does not move a split. |
| WEB-55.5 | When the line handles show | while the pointer is over the map, on keyboard focus and mid-drag (a 10 px ring in a 32 px target), always on a screen with no hover (a 44 px target) | default applied 2026-12-20 | The desktop shows them on hover and after Add sector; a touch screen has no hover, so there they stay. |
| WEB-55.6 | When the tables follow a drag | on the release (one worker round-trip, ~30 ms); during the drag only the line moves | default applied 2026-12-20 | The desktop re-times once on the release too (`_TimingLine._released`); keeping the worker out of the drag path keeps every move one blit and one line. |
| WEB-59.1 | Where the map line's mode is remembered | per recording: `Session.lineMode` in the cached Session and `lineMode` in its Recent record (IndexedDB), so a reopen and a fresh scan of the same files open on the last pick; nothing kept for the demo | default applied 2026-12-20 | The desktop does not remember it (every MapView opens on Speed, `map_view.py:2163`); the web has no view preferences to follow (localStorage holds only the Recent count), so the task's fallback applies. |
| WEB-59.2 | Which of the desktop's seven line modes the browser offers | all seven since WEB-60, in the desktop's order and labels: Off, Speed, Δ to best, Δ rate, Grip (est), Pedal (est), Elevation | default applied 2026-12-20 | WEB-59 left Grip and Elevation out until their channels were ported; WEB-60 ported both (Grip: `driving_channels.lap_grip_utilization` over `_grip_envelope`; Elevation: `Session.lap_elevation_channel`, the smoothed altitude the worker now posts as `Session.alt`), each proven equal to the desktop through `dump_mapline.py`. |
| WEB-59.3 | Where the control and legend sit | over the map's top left: the `<select>` (44 px tall) and under it the legend (low label · the 16 bucket colours · high label, or the hint alone) | default applied 2026-12-20 | The desktop puts the combo in the map's header and the legend in a row under the plot; the web's map slot has no header, and its bottom right holds the sector buttons. |
| WEB-59.4 | What Pedal shows before the worker's late message | the entry is disabled ("— after the g-meter") until `Session.g` and the brake threshold are in; a recording reopened on Pedal draws the plain line until then | default applied 2026-12-20 | The threshold the line reads can move when the late message's g-meter refuses the accelerometer (WEB-36), and the desktop paints Pedal only with a g signal. |
| WEB-59.5 | The colour-blind palette (`theme._PALETTES["colorblind"]`) | not ported: the line uses the standard palette's ramp (#E8746B → #EFE45A → #5DD6A0) only | default applied 2026-12-20 | The web has no palette switch anywhere yet. |
| WEB-59.6 | The width and casing of the coloured line | the web's own: 3.5 px, no casing; the colours are the desktop's | default applied 2026-12-20 | The desktop's hero width and canvas-coloured casing are tied to its pyqtgraph scaling; the web's line was 3.5 px before. |
| WEB-59.7 | The mode tooltip | the desktop's combo tooltip verbatim, all seven modes (WEB-60 restored Grip's and Elevation's sentences, `theme.GRIP_COMPARE_NOTE` inlined) | default applied 2026-12-20 | WEB-59 had cut it to the five modes offered. |
| WEB-60.1 | When Grip (est) is offered | disabled ("— after the g-meter") until `Session.g` is in (the worker's late message), as Pedal is (WEB-59.4); a recording reopened on Grip draws the plain line until then | default applied 2026-12-20 | The envelope and the per-point utilisation read the g-meter, which the late message carries and which can switch from the accelerometer to the GPS meter (WEB-36). |
| WEB-60.2 | Elevation on a Session cached before WEB-60 | disabled ("— needs a fresh scan"): such a Session carries no `Session.alt` | default applied 2026-12-20 | Reading the raw fixes' altitude instead would skip the cleaning and smoothing the desktop's channel has; a silently plain line would read as "flat". |
| WEB-60.3 | Elevation's legend on a narrow map | the desktop's rule (`map_view._RainbowLegend._fit`): the full labels while the colour strip keeps 45 % of the map's width, else the short pair ("GPS: lowest" / "+N m ±?"), with the full wording and the noise note in the tooltip; the elision step after the short pair is not ported | default applied 2026-12-20 | At 360 px the full pair does not fit beside the strip; the web's legend row is the map's width less its 12 px margin, measured with the legend's own font. |
| WEB-61.1 | Where Quickest passes goes, the desktop having it on its own Corners tab behind a "Lap corners · Quickest passes" switch | a section of the web Stats panel's Corners tab, under the CORNERS table and its note; its legend and "N laps not counted" ride in its caption | default applied 2026-12-20 | The web has no desktop-style Corners tab; its Stats tab named Corners is the one the SPLITS note's "Quickest passes, on the Corners tab" can be made true on without changing the desktop's sentence. |
| WEB-61.2 | What a Quickest passes row click does | selects that pass's lap and moves the marker (and the video) to the corner's entry, or for a sector to its first boundary on the best lap through the lap's warp (S1: the lap's start); the same row again moves to the next level lap, wrapping; selecting another lap anywhere forgets the cycle | default applied 2026-12-20 | The desktop plays a clip from just before the corner to just after it (`QuickestPassTable.activate`); the web's other Stats rows already move the marker to the corner's entry, and it has no clip play. Replaced by WEB-113.1: the row plays the pass. |
| WEB-61.3 | The "Level with" cell of the row being cycled | `quickest_cycle_text(qp, k, False, False)`: "lap N (t) · k of M", never "playing" or "· looping"; a sector row always keeps its time | default applied 2026-12-20 | The web plays no clip and has no Loop; the desktop drops a sector row's time only when its cell is too narrow in pixels (`_paint_playing`), which has no browser equivalent. Since WEB-113 the web plays clips and has Loop; the cell still says neither. |
| WEB-61.4 | What of Quickest passes is not ported | the "Every lap" strip, every hover (the level laps, why no ★, the not-counted reasons, the legend's step note), the status line, ⌘K's rows, the right-click menu | default applied 2026-12-20 | The cells, legend, not-counted label, empty state and cycle texts are ported and checked string-equal; the strip is a drawing with its own geometry and hit tests. WEB-76: still not ported (per-row hovers, WEB-76 area 4). WEB-79: still not ported (not among its builders; PR #1036 lists them). WEB-80: the cells' hovers are offered (the direction, the ★ and why no ★, a sector row's as-measured clause, the level laps), string-equal on every row of the sessions' six line states and nine seeded matrices; still not ported: the not-counted reasons and the legend's step note (not cells), with the strip and the rest above (PR #1037). The status line: since WEB-113.1. |
| WEB-61.5 | The hue words in the note under CORNERS BY LAP | the standard palette's ("red slower than usual, green quicker"), which the web's heat shades are | default applied 2026-12-20 | The web has no colour-blind palette switch (WEB-59.5). |
| WEB-61.6 | Quickest passes on a session with corners but no CORNERS table row | not shown: the web has no Corners tab there, so the desktop's "Needs more laps" state appears only when the Corners tab exists | default applied 2026-12-20 | The Corners tab follows the CORNERS rows (WEB-36); with corners and fewer than five clean laps the empty state is shown and checked (the damaged case). |
| WEB-64.1 | Where the desktop Stats page's SESSION, SPEED · G and DRIVING tiles go on the web | one "Session" tab, FIRST in the tab row (before Data trust), holding the three groups top to bottom, each a heading over a Figure · Value table like PACE | default applied 2026-12-20 | SESSION heads the desktop page; SPEED · G and DRIVING are column 2's tile groups, and the web has no columns, so the three tile groups sit together. The panel still opens on Corners. |
| WEB-64.2 | Which clock the tiles cut a lap's g by | Session.lap_window's telemetry clock (start_timestamp + lap time), for the g peaks, the runs and the grip envelope | default applied 2026-12-20 | It is the desktop's. The PER LAP grid's media window printed the same peaks on the synthetic sessions, but the envelope's p98 moved (1.4549 against the desktop's 1.4555, "1.45" against "1.46" on the unknown-track session). PER LAP itself is unchanged. |
| WEB-64.3 | "on track" on the demo | left out, as the desktop leaves it out (Session._stats_wall_clock_ms), by the view's demo flag: the demo stores relative fix stamps | default applied 2026-12-20 | A time of day nobody drove would read as real. |
| WEB-64.4 | What of the tile groups is not ported | nothing since WEB-77: the tooltips (the laps legend, the distance and odometer notes, the slowest-point minimum and its lap, the provenance-dependent g and DRIVING hovers, the shortfall sentences) are offered by WEB-77 and the PACE sparkline, the friction circle and the distributions by WEB-67 | default applied 2026-12-20 | Every caption, value, heading and the no-g note are ported and checked string-equal; WEB-77 holds every tile's hover string-equal to the real widget's toolTip() (WEB-77.1-.3). |
| WEB-64.5 | The no-laps banner and prose | WEB-68: offered — with no valid lap the Stats panel shows stats_panel.NO_LAPS_BANNER over data_quality.no_laps_body_for's prose (the worker's Session.noLaps: the GPS-low and crossing-count branches, now that the web carries TimingQuality; the user-placed-line branch is "not placed", the web has no such line) and drops the Pace tab, as the desktop hides PACE; the other tabs stay | default applied 2026-12-20 | 32 seeded bodies string-equal to no_laps_body_for, and an edge case (a kart parked part-way round its one lap) to the desktop's own load of the same file. |
| WEB-65.1 | Where STINTS, MOMENTS and IDEAL LAP go in the web Stats panel | three tabs of their own, "Stints", "Moments", "Ideal lap", right after Pace, in the desktop page's order (PACE → STINTS → MOMENTS → IDEAL LAP); each tab is absent where the desktop hides its section | default applied 2026-12-20 | None belongs with an existing tab: the desktop gives each its own heading under PACE. The panel still opens on Corners. |
| WEB-65.2 | What a row click does in the three sections | STINTS: nothing (the desktop table has no row action). MOMENTS: selects the moment's lap and, for the biggest single-corner loss, moves the marker and video to that corner on that lap (the desktop's Jump selects the lap and rings the corner). IDEAL LAP: moves the marker to the row's corner (a straight: the corner feeding it) on the selected lap, as the CORNERS rows do (the desktop rings it on the map) | default applied 2026-12-20 | The web has no map ring; moving to the corner is what its other corner tables do. |
| WEB-65.3 | What of the three sections is not ported | STINTS: its hovers (the Run cell's laps and time on track, the σ cell's needs line, the table tooltip; the Run cell's title says the laps). MOMENTS: nothing since WEB-68 (the estimated-clock caveat carries TimingQuality.detail()'s GPS-low clause). IDEAL LAP: the tiles' tooltips (WEB-68: their mute follows GPS-low timing too, and the "damaged" session is compared, not named) | default applied 2026-12-20 | Every cell, note, caveat line, row hover of IDEAL LAP and target is string-equal to the desktop's on the four synthetic sessions and 22 seeded cases. WEB-76: the STINTS table tooltip and the IDEAL LAP table tooltip are now offered as hovers; the Run and σ cells' and the ideal tiles' are not. Since WEB-79 the Run and σ cells' hovers are offered too (the Run cell's title is gone: the hover says its laps and time on track), and the IDEAL LAP rows' hover is the shared tooltip rather than a native title. |
| WEB-65.4 | How the three sections show their desktop layout on the web | STINTS and the IDEAL LAP decomposition as tables; the MOMENTS rows as a two-column table (label, value) with the heading's hover (`story.moments_note`) as the caption; the two IDEAL LAP tiles as a Figure/Value table, a muted value in italics; the sample line as the caption | default applied 2026-12-20 | The panel's other tile sections (PACE, DATA TRUST) are shown the same way. |
| WEB-65.5 | When the three sections are built | in the worker with the late message, beside PACE (`perLap` in analysis/index.ts), though none reads g | default applied 2026-12-20 | Nothing new runs before the first lap is posted. |
| WEB-67.1 | Where the Stats page's three charts go in the web Stats panel | the PACE trend sparkline under the PACE table on the Pace tab; DISTRIBUTIONS (heading, the speed and lateral-g band charts, the note) and the friction circle (with its key) on the Session tab, after the SPEED · G tiles and before DRIVING — the desktop page's order (PACE tiles → sparkline; SPEED · G → DISTRIBUTIONS → friction circle → DRIVING) | default applied 2026-12-20 | No tab of their own: the desktop has no heading over the circle and puts both in the SPEED · G column |
| WEB-67.2 | What a lap click does to the three charts | nothing: the desktop draws all three over the session (clean laps; the circle's cloud over the valid laps), never the selected lap, so none redraws on a lap click and none has a click action | default applied 2026-12-20 | The brief's "redraws on lap selection" was checked as "does not redraw" |
| WEB-67.3 | What of the three charts is not ported | the mph band width (the web prints km/h only); the partial-GPS coverage clause of the lateral note was left out here and is offered since WEB-71 (gmeter.ts GpsCoverage, off the per-second quality strip's no-fix share) | default applied 2026-12-20 | Each canvas has an aria-label in words and numbers. The hovers are offered since WEB-77 (BAND_TOOLTIP on the heading and both band charts, the band note's method, GG_TOOLTIP or its GPS-derived form on the friction circle; the sparkline's tooltip is its canvas title, as before). |
| WEB-67.4 | Where the chart data is built | on the main thread when the Pace or Session tab first shows, once per Session object, from what Session carries (lap columns via delta.lapColumnsOf, Session.g, the laps' clean flags); the worker adds only the unprinted grip envelope beside its tile | default applied 2026-12-20 | Keeps the scan worker under its ceiling and nothing new before the first lap |
| WEB-68.1 | Where the GPS timing quality is computed and when it is posted | in the scan worker, from the raw fixes analyzeDetailed already holds (one pass over them before the gate, no second read of the file), on Session.timing with the EARLY message: it costs well under a millisecond on the synthetic sessions, so it is free | default applied 2026-12-20 | The census counts are equal to load_recording's FixCensus on the four synthetic sessions, the shares within 1e-12. |
| WEB-68.2 | Which DATA TRUST rows the timing quality unlocks | Timing (term, sentence, caveat string-equal, its verdict split as TimingQuality.cost_parts splits it); since WEB-71 also GPS quality over time (the per-second quality strip, ./quality.ts) and Video sync (the fit's unshrunk slope and 1σ beside the measured lag); since WEB-74 Break in series and Chapter not read, and since WEB-73 the Rotation cross-check (WEB-73.2): every row of the card is stated (WEB-71.4) | default applied 2026-12-20 | The row is held to the real card on 16 seeded verdicts and the four synthetic sessions. |
| WEB-68.3 | The row hovers that go with the timing quality (the Timing row's tip, detail() as the lap-table and footer hovers, the map banner's summary()) | since WEB-76 the Timing row's tip is offered: the DATA TRUST card's hover carries the rejected-share sentence and, on a degraded clock, detail(); detail() as the lap-table and footer hovers and the banner's summary() are still not ported (the lap table carries no data-quality chip) | default applied 2026-12-20 | detail() is ported and proven (the MOMENTS caveat prints it), so a hover is a view change only. |
| WEB-68.4 | What the no-laps state hides on the web | the Pace tab (the Session tab's SPEED · G and DRIVING already hide without laps, WEB-64.5); Session and DATA TRUST stay | default applied 2026-12-20 | The web's tiles already print dashes or hide without laps; DATA TRUST is the diagnostic for why no lap was found. |
| WEB-71.1 | Where the per-second GPS quality strip is graded and when its row is posted | in the scan worker, from the raw fixes and the chapters' video durations analyzeDetailed already holds (one pass, ≤ 7 200 cells, before the gate drops anything); the g-meter reads its no-fix share, and the GPS quality over time and Video sync rows ride the late message with the rest of DATA TRUST | default applied 2026-12-20 | Nothing new is posted before the first lap; the strip is cell-for-cell equal to the loader's on the demux fixture. |
| WEB-71.2 | Whether the web draws the quality strip (the bar under the scrubber) | yes since WEB-82: under the WEB-83 seek bar, the desktop's runs() (one column per pixel of travel, worst class per column, runs merged), its shapes (good full band, moderate lower half, poor hatched, no fix a gap) and its per-pixel hover and resting tooltip; the DATA TRUST row still ends "— the bar under the scrubber shows where" as the desktop's does | default applied 2026-12-20 | The bar is a view (video_view._QualityStrip) with its own hover. Until WEB-82 only the row was offered: the web player had no scrubber (WEB-83.1). |
| WEB-71.3 | How the gate compares Video sync on the synthetic fixtures that carry no gyro | those three sessions are analysed with the desktop's measured GPS lag passed in (analyze's gpsLagS), as the app would measure it from the gyro; the lag measurement itself stays proven on "known", which carries the gyro | default applied 2026-12-20 | Without it the web states "lag could not be measured" on a fixture whose gyro was simply not dumped. |
| WEB-71.4 | What DATA TRUST still does not state | nothing since WEB-73 and WEB-74: the Rotation cross-check is stated since WEB-73 (WEB-73.2), and Break in series and Chapter not read since WEB-74 (the scan skips an unchainable chapter and keeps why; each chapter's GPMF length rides beside its video length); TRUST_NOT_PORTED and the tab's "Not stated here yet" caption are gone (WEB-73.4) | default applied 2026-12-20 | Each is a port of its own; the PR body of WEB-71 says what each takes. |
| WEB-71.5 | What the g-meter toggle says on a partial-GPS recording whose meter shows the GPS's g | the desktop's own sentence: central_view hands source_sentence `refusal or coverage.refusal()`, so it reads "This recording's accelerometer was not used: … had no usable GPS fix, and without GPS its forward and sideways axes cannot be found. Both axes are derived from the GPS trajectory instead." | default applied 2026-12-20 | Ported verbatim, not reworded; held to the desktop on 7 seeded cases. |
| WEB-73.1 | How the gate compares the Rotation cross-check on the synthetic fixtures that carry no gyro (unknown, damaged, cut) | their DATA TRUST comparison leaves the desktop's Rotation row out, by name, and says so; the check is held to the desktop on "known" (its gyro is dumped), on the demux fixture through the web's own demux, on 10 seeded `rotation._cross_check` inputs and 10 stand-in checks | default applied 2026-12-20 | Dumping the other three gyros would add ~2.4 MB to oracle.json for the same code path. |
| WEB-73.2 | Where and when the Rotation cross-check is computed, and what it reuses | in the scan worker with PACE and DATA TRUST (the late message when deferred), from the yaw rate and the valid laps' path reference the GPS-lag sweep already built (kept, not rebuilt) and that sweep's offset; with a lag passed in (the demo, the gate) and a gyro present, the inputs and the offset are taken there instead; a failure leaves no row | default applied 2026-12-20 | Nothing new runs before the first lap. The desktop re-takes the check when a line drag changes the laps (#905); the web has no start/finish drag, so its laps are always the loader's and the load's check is the one shown. |
| WEB-73.3 | What of the Rotation cross-check is not ported | since WEB-76 the row's four hovers are offered, in the DATA TRUST card's hover (the measured figures, the 2π note, the clock-offset paragraph, the camera and sample count); RotationCheck.summary is ported and held to the desktop but logged nowhere (the web has no load log) | default applied 2026-12-20 | WEB-76: string-equal to the real card's tooltip (check.mjs). |
| WEB-73.4 | What the Data trust tab says once every DATA TRUST row is stated (WEB-73 merged with WEB-74) | nothing about unstated rows: the caption's "Not stated here yet" sentence, statsPace's TRUST_NOT_PORTED and the gate's "not ported" accounting are removed; a desktop row the web does not state now fails the gate as a stranger | default applied 2026-12-20 | An empty list would be dead code, and a caption naming nothing reads as a glitch. |
| WEB-74.1 | Which chapters the scan skips, and when the whole drop still fails | as Session.load + ingest.chapter_refusal: a chapter whose moov is unreadable or cut, or that has no GoPro metadata track, is skipped while at least one chapter has one; its reason is the desktop's SKIP_* code (probe_mp4's 8 bytes, then mp4_shape's box walk, asked only of the refused chapter). With no chapter chainable the drop takes the path it took before (the first refusal's one-line error, or video-only when no chapter has telemetry) | default applied 2026-12-20 | The desktop raises on the first refused chapter there; the web's one-line errors and its video-only view (WEB-41) already stand for that. A healthy recording reads nothing more. |
| WEB-74.2 | How the scan line names a skipped or desynced chapter | the desktop's status-line clauses verbatim (chapters.skipped_notice with no wait, chapters.desync_notice), each closed with a full stop, in the desktop's order (skipped, desync, then the missing-chapter line) and joined by a space | default applied 2026-12-20 | The web's notice is one sentence per fact; the desktop joins its clauses with " · " in a status bar. The PB "wait" clause has no web counterpart (no library verdict). |
| WEB-74.3 | Which chapters the video plays when one is skipped | only the chained ones: chapterNames and the per-chapter video list carry the chapters the laps were timed on, so the player's clock skips the unread chapter exactly as the laps' clock does | default applied 2026-12-20 | The desktop's ChapterMap holds the loaded chapters only, and its player follows it. |
| WEB-74.4 | Whether a skipped chapter counts as "missing" in the missing-chapter line | no: the absent chapters are computed over every dropped name, so a skipped chapter is named by the skip clause alone; its gap is a join of the chained names, so a lap timed across it is flagged and the Missing chapter row stands as on the desktop | default applied 2026-12-20 | The desktop lists its folder, which holds the skipped file, so missing_chapters never names it either. |
| WEB-76.1 | How the Stats page shows a hover | one floating tooltip (role="tooltip", position: fixed, pointer-events: none, multi-line kept) on any `data-hover` element: after 500 ms of a resting mouse, at once on keyboard focus (Escape hides it), on a tap (a second tap or a tap elsewhere hides it); the element is aria-describedby it while it shows. Not the native `title`: it keeps the lines but never shows for focus or touch | default applied 2026-12-20 | It cannot move the layout or take a click: a row under it still selects its lap (edge case stats-hovers). |
| WEB-76.2 | What is built on a Stats tab open for the hovers | nothing: Stats.js listens for the first hover, focus or tap on a `data-hover` element and only then fetches StatsHovers.js (the controller and every hover's prose), which replays that event; the worker carries a hover's computed sentences and figures only, each fixed paragraph as a code | default applied 2026-12-20 | Tab open at 4x CPU, synthetic two-chapter drop, 30 clicks: median 14.2 ms before, 14.8 ms after both areas (noise). |
| WEB-76.3 | Where the DATA TRUST hover hangs | on the card's scroll box (focusable, as before): the desktop sets one tooltip on the whole card, its paragraphs joined by a blank line, so the web does too, not one per row | default applied 2026-12-20 | |
| WEB-76.4 | The camera the rotation hover names (Session.rotation_device) | the recording's DVNM as the demux reads it (RawTelemetry.camera), "camera" when empty | default applied 2026-12-20 | Equal to the desktop's on the synthetic gyro sessions and on the edge case's real-file path. |
| WEB-76.5 | Where the tables' explanations hang | on each table's scroll box (focusable, as before) — PACE, STINTS, IDEAL LAP, CORNERS, BRAKING, COASTING, STRAIGHTS, PER LAP, CORNERS BY LAP, SPLITS — and on the STRAIGHTS note (made focusable); the desktop hangs PACE's on its heading and COASTING's on both heading and table, the web once, on the table box | default applied 2026-12-20 | One element per explanation, so a keyboard reaches each once. |
| WEB-76.6 | The STRAIGHTS explanation's unit | km/h, the web's only unit (straights_tooltip()) | default applied 2026-12-20 | As WEB-67.3's band width. |
| WEB-76.7 | Which hovers WEB-76 does not port | the MOMENTS heading (story.moments_note), the CORNERS phase tile, and every per-cell hover (sectors, splits, S cells, stints, corners, straights, braking σ, ideal rows, moments, CORNERS BY LAP, lap-table ⚠ / estimated cells) | default applied 2026-12-20 | Out of the package's budget; listed with their string counts in PR #1032. The tiles (SESSION, SPEED · G, DRIVING, PACE, the ideal-lap tiles, with their shortfall / provisional / estimated prefixes) and the charts' (BAND, GG, the band note) are offered since WEB-77; the rest is still not ported (listed in the WEB-77 PR). Since WEB-79 the MOMENTS heading and rows, and the cells of PER LAP (⚠ lap, demoted Time), CORNERS BY LAP (corner cells, lap time), STINTS (Run, σ) and the IDEAL LAP rows are offered, string-equal to the desktop's items on every cell of the four synthetic sessions and seeded cases; still not ported: the SECTORS and SPLITS cells, the lap table's S cells, CORNERS (incl. the phase tile), BRAKING σ, STRAIGHTS and Quickest passes (PR #1036). Since WEB-80 the SECTORS, SPLITS, CORNERS, BRAKING, STRAIGHTS and Quickest passes cells are offered (PR #1037); still not ported: the lap table's S cells (WEB-80.3), the CORNERS phase tile (WEB-80.4) and Quickest passes' not-counted and legend hovers. |
| WEB-77.1 | Where the tiles' and charts' hovers hang | on each tile's row of the SESSION / SPEED · G / DRIVING, PACE and IDEAL LAP figure tables (focusable), keyed by the caption as printed; DRIVING's also on its heading; BAND_TOOLTIP on the DISTRIBUTIONS heading and both band charts, the method on the band note, GG on the friction circle (each focusable) | default applied 2026-12-20 | A row whose desktop tile has no tooltip (moving, on track, best / median lap with laps enough) shows none. |
| WEB-77.2 | How the tiles' prose loads | a second lazy chunk, statsHoverTiles.js, fetched by StatsHovers.js the first time a tile or chart is hovered or focused; the tooltip shows when it arrives | default applied 2026-12-20 | The first table hover's chunk stays as WEB-76 left it plus its loader; on a mouse the 500 ms rest covers the fetch. |
| WEB-77.3 | What the hovers read | the page's tiles (captions and values), its clean laps (stats.pace_figures' gates recomputed: clean laps, longest run in a row), Session.g (the provenance forms), the provisional line; and stats.tiles.tip from the worker, minimal: the distance's kept share, the slowest point's [clean laps, slowest km/h, its lap] and, when the timing is degraded but not provisional, TimingQuality.detail() | default applied 2026-12-20 | Rides the late message with the tiles; nothing is built until a hover. |
| WEB-77.4 | The IDEAL LAP tiles' mute hover | the desktop's set_target_tile tooltip (PROVISIONAL_TOOLTIP or the clock's detail, then the tile's own text), replacing the web-only title "Provisional or estimated timing: …" | default applied 2026-12-20 | |
| WEB-77.5 | The slowest-point hover's unit | km/h, the web's only unit | default applied 2026-12-20 | As WEB-76.6. |
| WEB-79.1 | How a table cell's hover is found | one delegated controller (WEB-76's): a cell carries nothing; the table's box (its data-hover key) is the target and the cell under the pointer is addressed by its body row and cell index when its hover is asked for, the text built then for that cell alone | default applied 2026-12-20 | Nothing per cell is built or attached at render; the worker carries only Session.stats.cellTip (an off-line lap's metres, a gap lap's chapters, CORNERS BY LAP's per-corner typical / laps matched / ▼ step) and each run's span. |
| WEB-79.2 | How the per-cell builders load | a third lazy chunk, statsHoverCells.js, fetched by StatsHovers.js on the first cell hover, focus or tap (the 500 ms mouse rest covers the fetch) | default applied 2026-12-20 | Not in Stats.js, boot.js or the worker. |
| WEB-79.3 | A cell whose desktop item has no tooltip | its table's explanation, as Qt shows the view's tooltip over an item with none; kept up while the pointer crosses such cells rather than re-shown per cell | default applied 2026-12-20 | |
| WEB-79.4 | MOMENTS' row header | the desktop's Jump button's hover ("Jump: select Lap N and ring Cx on the map"), the row's words (its label hover) on the value cell and on a row with no jump | default applied 2026-12-20 | The web's row header is the desktop's Jump button; its label and value are one QLabel there. |
| WEB-79.k | Which cell hovers the keyboard reaches | the row-header buttons already in the tab order (PER LAP, CORNERS BY LAP, the IDEAL LAP rows, MOMENTS' Jump) show their cell's own hover on focus, and nothing when it has none; no cell gets a tab stop; the MOMENTS heading is focusable like DRIVING's (WEB-77.1) | default applied 2026-12-20 | The desktop's item tooltips are mouse-only (a QTableWidget item is no focus stop); the buttons are the web's row actions, so the ⚠ reason and the ideal row's arithmetic stay reachable without a key per cell. |
| WEB-80.1 | How the remaining cell builders load | a fourth lazy chunk, statsHoverMore.js (SECTORS, SPLITS, CORNERS, BRAKING, STRAIGHTS, Quickest passes), fetched by StatsHovers.js on the first hover, focus or tap of one of those tables' cells; WEB-79's mechanism otherwise unchanged (the table's box is the delegated target, a cell is addressed by body row and cell index) | default applied 2026-12-21 | statsHoverCells.js was 1.8 KB against 2.05; the six tables' builders measure 2.6 KB gz, past the ~15 % rule, and a reader of PER LAP never needs them. SECTORS and Quickest passes gain a data-hover key on their scroll box; neither has a table tooltip on the desktop, so a cell with no item tooltip shows nothing there. |
| WEB-80.2 | What the worker adds for them | SECTORS' per-column count (`cnt`), SPLITS' `tip` (per column the median, best and best lap; the laps timed as measured), each Quickest row's `alone` / passes counted / luck term, and on the late message `cellTip.crn` (CORNERS: counted, laps with a row, middle half, ◆ score, the one-pass figures, Session.phase_report's triple) and `cellTip.str` (STRAIGHTS: the counts at both ends, the trap and the exit) | default applied 2026-12-21 | The minimum the page cannot recompute from what it prints (a median of printed cells is not the printed median); every sentence is built on the page, on the hover. The phase triple is computed again on the late message (after the first lap), not on the scan's first post. |
| WEB-80.3 | The lap table's S cells (WEB-55.2) | not ported | default applied 2026-12-21 | The lap table renders in boot.js; even a lazy loader needs a listener and its import there, and boot.js code must not grow. The S cell's hover also leads with the row's trust note (dropout / off-line words, provisional, estimated) whose own web hovers are native titles in other words, so a port would be partial. |
| WEB-80.4 | The CORNERS phase tile's hover | not ported: the tile itself is not on the web page | default applied 2026-12-21 | Porting the tile ("of corner loss · entry · apex · exit") is a new surface, not a hover; the per-corner triple it summarises is offered on each Med loss cell. |
| WEB-80.k | The oracles the new cells are read from | SECTORS / SPLITS / CORNERS / BRAKING / STRAIGHTS: dump_hovers.py (`cells.sectors`, `cells.sectorCases`, the session tables and seeded CORNERS / STRAIGHTS reports through the real sections); Quickest passes: dump_quickest.py's `tips` beside the cells it already reads (one seeded case added, laps timed as measured) | default applied 2026-12-21 | Each table's hovers sit beside the oracle that already drives that table's real widget and line states; check.mjs compares them in the hovers block and the quickest block. |
| WEB-83.1 | Whether the web gets a seek bar before the GPS quality bar (WEB-71.2) can be drawn | yes: a whole-session seek bar in the player's control row first (WEB-83), then the quality bar under it (WEB-82) | default applied 2026-12-21 | The orchestrator's call, not an owner ruling: WEB-82 found the web player had no scrubber for the desktop's bar (video_view._QualityStrip) to sit under, and the bar is only locatable against a playhead. |
| WEB-83.2 | The seek bar's range | chained media seconds, 0 to the end of the last chapter's video (the largest chapter start + video duration); in a compare, lap A's window [startMediaT, endMediaT − 1 µs], every door clamped into it | default applied 2026-12-21 | The desktop's `_whole_session_max_ms` (max of the GPMF total and the observed video total) and `_set_slider_window` / `_slider_ends` (LAP_END_INSIDE_S). The web's chapter durations are the video tracks', so the observed total is the one it has; the axis is the picture's clock, the one VideoSync seeks on. A click in a skipped chapter's gap lands where VideoSync puts that time (the chapter before, clamped at its end). |
| WEB-83.3 | The seek bar's steps and doors | a press anywhere seeks there and takes the handle (press pauses, release resumes iff it played); ←/→ 1 s, Shift 5 s; PageUp/PageDown 5 s; Home/End the ends; Space stays play/pause, ↑/↓ the lap selection | default applied 2026-12-21 | The desktop's slider steps (setSingleStep 1000, setPageStep 5000), the window's ←/→ (app.keyPressEvent: 1 s, Shift 5 s) and the press/release contract (_on_slider_pressed / _released). Home/End are a web addition: the desktop slider takes no focus, the web one is a focusable role=slider. A drag's seeks coalesce in VideoSync (one in flight, latest wins: PlayerPane.seek_dragged). |
| WEB-83.4 | What of the desktop's scrub bar the web leaves out | since WEB-85 the bar carries the lap ruler (ticks, decimation, the current-lap bracket, the ★ — not the ▼ slow-lap cue), the ⌥⇧←/→ frame step, the resting tooltip and the span note; still left out then: the ▼ cue (since WEB-90 drawn), the marks band above the groove (since WEB-113 drawn, the derived marks), the wheel | default applied 2026-12-21 | Each is a surface of its own; the bar ported the seek first. The ▼ needs the slow-lap notes and the marks band the Marks page's store, neither of which the web has (WEB-85.4); the wheel is left for WEB-85.5's reason. In a compare pane B follows pane A's frames as it does for a chart scrub (ComparePane's settle), not through the desktop's distance-locked drag fan-out. |
| WEB-82.1 | Where the quality bar's cells come from and when | the worker's holed strip (with_holes over the valid laps' ⚠ spans, the strip DATA TRUST reads) with its per-cell fixes, rejections, worst kept DOP and verdict sentence, on the late message as Session.stats.qbar; drawn by the lazy video chunk under the seek bar once it arrives and on every resize, never per frame | default applied 2026-12-21 | Nothing new is posted before the first lap. The desktop paints Session.quality_timeline (central_view.py:3532), the same holed strip. |
| WEB-82.2 | The quality bar's clock, and the clock its hover prints | the seek bar's axis, chained media seconds — the clock the cells were graded on — and the hover prints the cells' own seconds | default applied 2026-12-21 | The desktop indexes media-clock cells with the slider's telemetry seconds, deliberately unconverted (_QualityStrip's docstring: 0-2 columns), and prints them through Session.media_time; the web's bar has no second clock to cross, so the model is compared on the same [t0, t1] and the hover with the identity footage map. |
| WEB-82.3 | How the quality bar's hover is offered | a small panel above the seek bar while the pointer is over its lower half (the strip's side of the track), the desktop's describe_at text per pixel, else its resting tooltip; the texts in their own lazy chunk (qualityTip.js), fetched on the first hover; the canvas carries the verdict as its aria-label (setAccessibleDescription) | default applied 2026-12-21 | No native title (the brief's title-free rule) and no Stats hover controller (it lives in the Stats chunk). The desktop strip is its own 4 px widget below the slider; here it sits inside the seek bar's tap-tall hit area, so hovering its half is the equivalent. Touch shows no hover. |
| WEB-82.k | The oracle the quality bar is read from | dump_gmeter.py --stats: qbar (the four sessions: _QualityStrip.runs / describe_at / _refresh_tooltip on Session.quality_timeline over 0 … the chapters' end) and qbarCases (ten seeded strips), three travel widths (300, 101, 1385 px) | default applied 2026-12-21 | check.mjs compares them in a block at its end: the web's own holed cells, the range, the segments, the hovers at every run edge and every 23rd pixel of the 300 px bar, the resting tooltip. |
| WEB-84.1 | How wide the player's lap clock is | the widest time this session can show (formatLapTime of the session's end, digits as 0s, tabular), held by a hidden twin in the clock's grid cell, so the seek bar beside it never changes width | default applied 2026-12-21 | Found on the real recording (59 min): at 9:59.999 the clock gained a digit and the bar narrowed by it (408 → 397 px), so a press's handle came to rest about 3 % off the pointer, a drag ended away from its release and the quality strip redrew. Edge case `seek-clock` (13 laps, past 10 minutes). |
| WEB-85.1 | What the web's lap ruler draws, and from what | the desktop's _LapRulerSlider: every valid lap's start and end at the handle's own x (QStyle.sliderPositionFromValue over the travel), decimated to every 1st/2nd/5th/10th… boundary until 9 px apart, every 5th drawn tick a major, the lap the PLAYHEAD is in bracketed in the accent when a typical lap clears the handle + 18 px, the ★ on the best lap and every lap printing its time (none on provisional timing); the hover "Lap N · m:ss.mmm · ★ session best" over the resting tooltip, on the bar's upper half; a compare clears it and the tooltip says the bar spans the compared lap; a click seeks, as there | default applied 2026-12-21 | A port, not a design: CentralView._push_lap_ruler, VideoView._apply_lap_ticks, tick_plan / mark_plan / _refresh_tooltip / segment_at. The bracket is the playhead's lap by PIXEL, the first boundary pair holding it: on a lap's first frame (its start pixel) it brackets the lap before, as the desktop's does. The handle it must clear is the web's 14 px head, not the desktop's 24 px. |
| WEB-85.2 | The ruler's clock, and when it is drawn | the seek bar's own, chained media seconds: each lap's startMediaT / endMediaT in ms, against the bar's [0, the chapters' end] (in a compare, lap A's window, where the ruler is cleared); its own lazy chunk (lapRuler.js), drawn when it lands, on a resize, a new range or new laps, and when the playhead's pixel moves the bracket or uncovers the ★ — one integer compare per frame otherwise | default applied 2026-12-21 | The desktop puts telemetry windows on a telemetry playhead; the web's playhead is media time, so its ticks are too: the tick sits where the handle stands at the lap's start. Measured: 3 draws over the edge case's whole run, median 0.07 ms. |
| WEB-85.3 | The frame step | ⌥⇧←/→ while the seek bar or another control of the player has focus (not while the handle is held): one frame of the chapter's own grid at its container rate (timescale / first stts delta, the demuxer's ChapterVideo.fps), counted from the last step's target while paused, else the position (the presented frame standing in when it is that position's frame ±1), aimed at the middle of the wanted frame — so it crosses a chapter boundary both ways — never past the bar's range, ignored while a seek is still on its way to the screen; no rate, no step | default applied 2026-12-21 | PlayerPane.frame_step_target / step_frames and StudioWindow.keyPressEvent. Like the desktop's, it also steps during play (from where the picture is; play carries on). Not VideoSync.frameDt, which is a 24 fps guess until two equal frame intervals are seen (WEB-84). |
| WEB-85.4 | What of the ruler and the scrub row is not offered | since WEB-90 the ▼ slow-lap cue, its reduced tick and its hover sentence ARE offered (WEB-90.3); since WEB-113 the marks band with the DERIVED dropout / excluded / degraded marks and its , / . keys ARE too (WEB-113.20); still left out: the driver's own marks (B, the Marks page and its store) | default applied 2026-12-21 | The driver's own marks need a store and a page the web lacks. The ▼ needed the slow-lap notes, which WEB-90 ports (analysis/slowLaps.ts). |
| WEB-85.5 | The wheel | not ported | default applied 2026-12-21 | The desktop's is Qt's stock QSlider wheel (3 × the 1 s single step per notch, routed as an exact seek); on a page a wheel over the bar would have to swallow the page's own scroll (a non-passive listener) to do it, which a hover across the bar would then trap. |
| WEB-85.k | The oracle the ruler is read from | dump_gmeter.py --stats: ruler (the four sessions: the real _push_lap_ruler / _apply_lap_ticks / tick_plan / mark_plan / _refresh_tooltip / segment_at on their valid laps' media windows) and rulerCases (eight seeded: one lap, 300 laps narrower than a pixel, invalid and out laps with ties and a ⚠ tie, a skipped chapter, provisional timing, a compare, 40 laps over 30 minutes, a bar shorter than its travel), three travel widths (300, 101, 1385 px); dump_oracle.py --real adds real_extra.ruler | default applied 2026-12-21 | check.mjs compares the web's own laps (rulerLaps) to the segments, then the step, minor and major ticks, the bracketable gate, the bracket at every lap's middle and start and the bar's ends, the ★ xs, the resting tooltip and the hover at every 23rd pixel. Edge case seek-ruler: the canvas within 1 px of the model at three widths, the bracket on the selected lap, the frame step one frame on across the seam and past 10 minutes. |
| WEB-88.1 | Which of the desktop's two reports the web ports | "Copy stats summary" (File ▸ Export; export_data.stats_summary_text): the header (title line, recording label · track · date, `Timing:`, `Not read:`) and the SESSION, PACE, IDEAL LAP, SPEED · G and DRIVING groups, whole and string-equal. NOT the "Session report (HTML)…" (write_report_html): it embeds four PNGs drawn by the desktop's own widgets (lap card, map, chart, lap strip) and adds COACHING's page text with its four notes, MOMENTS, CORNERS with its reconciliation notes, SLOW LAPS (story.slow_lap_notes: since WEB-90 computed on the web, stats.slow carrying each note's text and the rule, but no report prints them) and the full Laps table with its quality / flag / interpolated keys (laps_table, not ported) | default applied 2026-12-21 | The text block is a complete document on its own (the desktop copies exactly it), every builder it needs exists on the web, and it is the smaller faithful port. The HTML report without its figures, slow-lap notes and Laps table would be the partial report WEB-88 rules out; porting it needs (the slow-lap notes are there since WEB-90; the SLOW LAPS section still needs its trust caveat, story.note_trust_states over timing_quality.degraded) laps_table (display) with quality_key / flag_key / excluded rows, coaching.page_text's empty state, scope / medians / totals notes, the CORNERS notes, report_css, and the four figures re-drawn — a package of its own. Since WEB-91 every TEXT section of the HTML report is built on the web and proven string-equal to the desktop's page (analysis/reportHtml.ts: the head and report_css, the meta header, COACHING, the Stats groups with MOMENTS, CORNERS, SLOW LAPS with its trust caveat, the Laps table with its keys), but the page is still not offered: its four figures are not drawn (WEB-91.1). WEB-93: the "Session report (HTML)…" is offered too, as Save session report… (WEB-93.1). |
| WEB-88.2 | What the web offers it as | a "Copy stats summary" button at the top of the Stats page (over the tabs), the desktop's tooltip as its title, the desktop's status words beside it ("stats summary copied — paste it into a chat" / "could not copy the stats summary"); no Save: the desktop has none for this text | default applied 2026-12-21 | The desktop's action lives in File ▸ Export, which the web has no menu for; the summary IS the Stats page's groups, so the control sits where they are. The clipboard write needs no prompt in Chromium on a click. |
| WEB-88.3 | No valid lap | no control | default applied 2026-12-21 | The desktop greys the action out (_sync_export_menu) and copies nothing on a click (_no_laps_to_export). |
| WEB-88.4 | The title line | "Pacer Studio — session summary", the desktop's words | default applied 2026-12-21 | String-equal is the rule; the block names the app that measured it as the desktop does. |
| WEB-88.5 | Machine-dependent lines | the recording label off the loaded chapters' file names (chapters.loaded_label), the date and "on track" in the machine's local zone (Session.session_date, library.clock_hhmm), the demo with neither, as the desktop; no app version, no generation date, no path (the desktop prints none) | default applied 2026-12-21 | dump_report.py and check.mjs run in UTC (as dump_tiles.py); the synthetic sessions' titles come from their files' own names in the fixture; the edge case sets the page's zone to UTC (CDP) and the desktop's TZ=UTC. |
| WEB-88.k | The oracle the summary is read from | dump_report.py: the real export_data.stats_summary_text on the four synthetic sessions (dump_tiles.py's loads, GPS-derived meter) and six seeded cases over dump_tiles.py's primitives (provisional + video clock + a chapter not read between two + excluded and ⚠ by kind; no g + no wall clock + GPS low by share + a non-GoPro file; no clean lap + GPS low by the lap vote; one lap; an hour + a chapter not read at the start; no valid lap → nothing copied), compared line by line in the last block of check.mjs; dump_oracle.py --real carries it as real_extra.report | default applied 2026-12-21 | Sectors are not a branch: the summary has no sectors group (a placed line changes no line of it). |
| WEB-90.1 | Which laps get a slow-lap note, and what it says | the desktop's story.slow_lap_notes, ported whole (analysis/slowLaps.ts): a clean lap that is a row of CORNERS BY LAP's grid and more than max(the clean laps' IQR, 0.50 s) over their median lap (np.percentile), its excess at 2 decimals; the ▼ corners worst first (CornerMatrix.is_behind and pass_vs_typical_s at print resolution), worded over the lap / one / two (over CULPRIT_SHARE 0.5, strictly) / partial / spread (with the corners not matched on track), "also" up to two then "+N more"; tagged "(first lap)" on the first timed lap and "(after Lap N, left out)" / "(after a too-brief crossing)" after a crossing that is no lap of the Laps table; the rule as its sentence, the atypical-IQR clause over 1.00 s | default applied 2026-12-21 | A port, not a design: Session._story's inputs (consistency_lap_ids = the web's clean laps, the same matrix MOMENTS reads, left_out from the valid set and the excluded reasons, the first lap not too brief). Built in the worker with the late message beside MOMENTS; the Session carries the rule and per note [n, culprit_cue, row_text, text] (stats.slow), absent with none. |
| WEB-90.2 | Where the notes show | the lap ruler (WEB-90.3) and the Laps table's Lap cell: the culprit cue ("▼ C5") in the cell's muted mark, its hover the desktop's slow_note_tip (row_text, a blank line, the rule). Since WEB-96 also what WEB-90 left out: the trust lines under that hover, the note on the Time cell (cueless laps included), the cue click that rings the corner and plays its pass, and the "N slow laps marked ▼ · next ›" finder footer (WEB-96.1 to WEB-96.4). The SLOW LAPS section prints in the saved report (WEB-93); no Stats page surface shows them on the desktop | default applied 2026-12-21 | The Laps table renders in boot.js: the cue and its hover cost +72 bytes gz there, inside the ~150 B allowed. WEB-96 puts the rest in a lazy chunk of its own, asked for only when a recording has a note. |
| WEB-90.3 | The ruler's ▼ | LapTable.ruler_marks: each slow lap's culprit cue (★ wins on a lap that wears both), the hover's " · ▼ slow lap" (before " · provisional timing") with row_text on a line of its own; mark_plan: ▼ where its lap is at least the glyph's advance + 2 px wide, else the reduced tick (3 × 8 px on a square plate) down to a lap of 7 px, nothing narrower, a tick whose plate would meet a ★'s (widened 1 px a side) left out; ▼ and the tick in the text ink, ★ in the accent; re-pushed once when the late message lands | default applied 2026-12-21 | A port: CentralView._push_lap_ruler and _LapRulerSlider.mark_plan / _mark_rect / paintEvent. The glyph test reads the mark font's metrics: the oracle records the desktop's QFontMetrics (▼ 9, ★ 11, line 13 px offscreen) and check.mjs runs the web's markPlan on them; the page measures its own canvas font (600 11px, the line height 13 as before). Still no redraw during play (edge case seek-ruler: 0 ruler redraws over 20 s). |
| WEB-90.k | The oracle the notes are read from | dump_slowlaps.py: the real Session.slow_lap_notes on the four synthetic sessions (held at the Laps table's surface) and the real story.slow_lap_notes over stats.corner_matrix on eight seeded cases (one corner with "+1 more", over the lap, two corners twice and the first lap, spread with corners not matched after a too-brief crossing, after a left-out lap and the first lap after a sliver, atypical laps with a blank row, near the 0.50 s floor, no grid), compared in the last block of check.mjs (laps, cue, row text, text, rule); dump_oracle.py --real carries real_extra.slowLaps. The ruler oracle (dump_gmeter.ruler_of) now feeds the sessions' notes and three seeded slow-lap rulers (▼, the tick, the tick beside a ★, nothing, a ★ lap's note, provisional, a ⚠ lap's note held out) | default applied 2026-12-21 | Seeded ruler notes are story.SlowLapNote built directly (category + culprit corners); their cue and row text are the real culprit_cue / row_text. Edge case seek-ruler: the ▼ on synth_gopro's lap 6 ("▼ C5"), its plate in the ink check, its hover string, and the Lap cell's cue and hover. |
| WEB-91.1 | Whether the web offers "Save session report…" | NO, not yet: no control. Every text block of write_report_html's page is built (analysis/reportHtml.ts, imported by nothing in the app) and proven string-equal on the synthetic sessions, but the four figures — the lap card beside COACHING, the track map, the Speed · Δ chart, the lap strip — are not drawn, and the web has no renderer at all for the lap card (share_card) or the lap strip (share_lapstrip) | default applied 2026-12-21 | The rule of the package: the control appears only when the document has every section the desktop's has, in its order. A page with four figure sections missing is the partial report WEB-88.1 rules out. What remains: the four figures (C), then the document and the control (D: the save path, the gate, the edge case). WEB-92: the lap card (its map included) and the lap strip are ported and proven (WEB-92.1); still no control — the track map and the Speed · Δ chart, then the document and the control, remain. WEB-93: superseded — the page is complete and the control is offered (WEB-93.1). |
| WEB-91.2 | The figures, when drawn | the web's OWN rendering, never pixel-equal to the desktop's widget grabs: drawn by the web's Canvas renderers at the desktop's layout widths (CARD_LAYOUT_PX 360, LAPSTRIP_LAYOUT_PX 540, the map and chart at their grab widths) as PNG data URIs, their data model (laps, traces, markers, ranges, label strings) proven equal and each image checked non-blank at its size | default applied 2026-12-21 | Recorded ahead of the work so the claim is plain: the desktop grabs QWidget pixels the browser cannot reproduce. Not started in WEB-91. WEB-92: the card and the strip are not grabs but QPainter renders of their own, so they are ported as layouts and proven call for call instead (WEB-92.1); the map and the chart are still to do. WEB-93: the map and the chart are drawn so (WEB-93.2). |
| WEB-91.3 | The page's display unit and colours | km/h (prefs' default speed unit, the only unit the web prints) and the desktop's dark tokens (export_controller.report_tokens off theme, copied as REPORT_TOKENS; PAPER_TOKENS for print) | default applied 2026-12-21 | The web has no unit preference and no light theme; the oracle passes the desktop the same unit and its own tokens, so the head block, CSS included, is string-equal. |
| WEB-91.4 | The generator <meta> | the desktop writes REPORT_GENERATOR ("Pacer Studio <version>"); the web's builder takes the generator string as an argument, and check.mjs compares the page with that one attribute value set aside | default applied 2026-12-21 | It is invisible on the page and names the program that wrote the file; the web is not the desktop's version. Which string the web writes is decided with the control (WEB-91.1). No path and no generation date: the desktop writes none. WEB-93: the web writes "Pacer Studio (web)". |
| WEB-91.5 | What the worker adds | Coaching.page (coaching.page_text's every shown row: [cid, Time lost, Done it?, How to find it with its braking line, ranked], the shortlist's cids and shown total; abstain_sentence and one_off_clause ported) and stats.lapsTbl on the late message (per valid lap the corners not matched on track; per ⊘ lap its time, distance and _signal.exclusion_detail): scan.worker.js 73793 → 74487 bytes gz, under its 76900 ceiling | default applied 2026-12-21 | The page needs them and the Session had no cell for them. boot.js, the entry chunk and Stats.js are unchanged but for the lazy chunks' hashed names; report.js +98 (its helpers exported). |
| WEB-91.k | The oracle the page is read from | dump_report_html.py: the real export_data.write_report_html with no figures (images=(), card=None, lapstrip=None), unit km/h, report_tokens(), written into a tempfile.mkdtemp() directory of its own and read back, on the four synthetic sessions and three stand-ins (dump_tiles._Proxy: provisional + video clock + no track + a chapter not read between two; GPS low by share + no day + a non-GoPro file; verified on the video clock + a chapter not read at the start). check.mjs cuts both pages into blocks and compares each string-equal, in order: 59 blocks (sessions: head, meta, COACHING, SESSION, PACE, MOMENTS, IDEAL LAP, SPEED · G, DRIVING, CORNERS, SLOW LAPS, Laps; stand-ins: meta, SLOW LAPS, Laps). dump_oracle.py --real carries real_extra.reportHtml | default applied 2026-12-21 | Not reached by any case, so not proven: ⊘ rows in the Laps table, sector splits, a braking-direction line under a COACHING row, the few-laps and spread abstain sentences, the one-off clause's level form, CORNERS' interpolated-times wording. UTC as dump_report.py. |
| WEB-92.1 | How the lap card and the lap strip are ported | analysis/reportFigures.ts (imported by nothing in the app yet): share_card.card_data / lapstrip_data off the web Session, and each painter split into a pure layout (`cardOps`, `thumbOps` for the card's map = lap_map_png + _paint_corners, `stripOps` with legend_plan) returning the desktop painter's draw calls, plus `paintOps`, a Canvas 2D replay at 1080 × 1350. The data are compared field for field (116 fields, 3 sessions; the fourth is blocked on both sides) and the layouts call for call — strings, fonts, colours equal, every coordinate within 0.5 px — 1781 calls on 14 renders (the 3 sessions' cards, maps and strips, 3 seeded cards, 2 seeded strips) | default applied 2026-12-21 | The desktop paints both figures itself (not a widget grab), so the exact geometry is portable; a pixel comparison is not (fonts differ). Seeded data reach stamp, PB, tie, ⚠ best, no opportunity, excluded / dropout / off-line / chapter-gap / quicker / clipped bars, a median, a too-brief line and 30 laps. Not proven by a session: the excluded-lap and too-brief DATA branches (no synthetic session has a ⊘ lap); they are proven at the layout. WEB-93: reportFigures.ts is imported by the report's lazy chunk, reportPaint.ts. |
| WEB-92.2 | The card's PB mark | none: the web passes no PB standing (it keeps no Library), so `pb` is always "" — the desktop's report card carries "NEW PB · …" when its Library says so (StudioWindow._build_share_card → LibraryController.card_pb) | default applied 2026-12-21 | The web has no session history to beat; the seeded card proves the layout draws a PB where one is given. Replaced by WEB-113.17. |
| WEB-92.3 | Text metrics | the layout takes its advances, elisions, ascent and height from an injected Metrics: check.mjs injects the desktop's own recorded QFontMetrics answers (fixtures/report_figures.json `measure` / `elide`), the page would inject the browser's measureText (`canvasMetrics`) — so a drawn figure's line breaks, elisions and right edges follow the browser's font, as WEB-91.2 recorded | default applied 2026-12-21 | Comparing the two layouts on one set of metrics is what makes the 0.5 px proof possible (WEB-90.3's ruler did the same). The precedence of a Canvas font stack over Inter is the browser's. |
| WEB-92.4 | Two desktop decisions that rest on rounding noise | (a) label_rect's "clear" test is `cost <= 0` on a difference of two equal areas, which lands on ±1e-13: read as `<= 1e-6`; (b) start_crossing's direction is taken at the crossing nearest the crossings' median, and a lap's two crossings are equidistant from it, so numpy's argmin picks on noise: the web takes the first, and check.mjs accepts the other pick only where the first differs and the other matches call for call (1 of 3 sessions) | default applied 2026-12-21 | The web's coordinates agree with the desktop's to ~1e-9 m, not bit for bit, so the noise cannot be reproduced; both readings are the intended rule. |
| WEB-92.5 | What the worker adds | Coaching.card (share_card._top_opportunity: the lead or the tie's label, losses, cids, reason, sized): scan.worker.js 74487 → 74617 bytes gz, under its 76900 ceiling | default applied 2026-12-21 | boot.js (21636 → 21635: hashed names), Stats.js and report.js unchanged; reportFigures.ts is in no chunk until a control imports it. |
| WEB-92.k | The oracle the figures are read from | dump_report_figures.py: share_card._paint, lap_map_png and share_lapstrip._paint run for real, with QPainter and QFontMetrics in their modules replaced by recording subclasses (every call still painted) and _draw_text by a recorder around the real one; card_data / lapstrip_data dumped as plain values; on the four synthetic sessions (dump_tiles.load_sessions, km/h, dark palette) and five seeded CardData / LapStripData; jailed (divert_app_support), temp files in a TemporaryDirectory. dump_oracle.py --real carries real_extra.reportFigures | default applied 2026-12-21 | The shim records what the painter computes rather than re-deriving it, so a desktop change shows up as a failed call, not a stale copy. UTC as dump_report.py. |
| WEB-93.k | The oracle for the report WITH its figures | dump_report_doc.py: the real StudioWindow._grab_report_map / _grab_report_chart run on a stand-in window (session, km/h, a live MapView and PlotsView, CentralView's brake-glyph colour, ExportController.grab_png), each throwaway copy's drawn state recorded as app._discard_report_copy discards it (map: lap, line mode, colour-bar ends; chart: lap ids, Δ baseline, view ranges, legend rows), the card (no PB, WEB-92.2) and the strip rendered, and export_data.write_report_html written into a tempfile.mkdtemp() directory of its own and read back with each image's base64 replaced by its decoded size → fixtures/report_doc.json. On the synthetic sessions every chart's subject is the best lap alone against the synthetic ideal ("Speed · Δ to ideal"), which the web could not draw when this was recorded (it has no ideal-lap elapsed curve: SegmentBests carries no s_edges / donor_span). Recorded only: check.mjs does not read it yet, and nothing in the app uses it | default applied 2026-12-21 | Wrapped up at the owner's request before the figures were drawn. What remains: the Δ-to-ideal curve (worker), the map and chart drawn offscreen in the report chunk with their captions proven against this fixture, the assembled document compared to `want`, the Save control and its edge case, the seeded text cases. Since extended with the ideal curve, seeded composites and three seeded chart subjects; the web now draws them (WEB-93.1–.4). |
| WEB-93.1 | "Save session report…" | OFFERED, beside Copy stats summary, wherever the desktop enables it (a valid lap); a Session cached before this build has no composite and offers it after a fresh scan. The saved page equals write_report_html's character for character on the four synthetic sessions but for the generator and the pictures' own bytes (check.mjs), and the edge case report-save opens the file with the network blocked | default applied 2026-12-21 | WEB-91.1's rule is met: every section the desktop's page has, in its order. File name <first chapter's stem>_report.html (the demo: pacer-synthetic-demo_report.html); the picker starts in Documents, never the footage's folder; no picker (Safari, Firefox): a download. Said: "exported <name>" / "export failed: …". |
| WEB-93.2 | What of the map and the chart is compared | their models: subject laps, Δ baseline, gain-shading signs, corner and brake positions, legend rows, axis titles, captions, framing and view ranges; the pixels are the web's own (WEB-91.2). NOT reproduced: the desktop's speed range widened for a legend drawn inside the plot (the web's legend has rows above it; 3 seeded cases), its two panes' x axes up to ~11 m out of line (one shared axis here), its chequered finish mark on this map (a plain bar), its label placement; coasting bands are compared by count, not place (no synthetic lap coasts); the web's chart legend names the brake glyph | default applied 2026-12-21 | Those are widget-layout effects, not session data. Ranges agree within 0.05 m, 0.05 km/h and 1.1 ms. The chequered mark: since WEB-113.15. |
| WEB-93.3 | Where the Δ-to-ideal curve is built | on the page, in the report's chunk (analysis/idealCurve.ts, ~3 ms), from the composite the worker already had: per segment best, donor and the donor's enter / exit (stats.idealSegs, late message; scan.worker.js 74617 → 74716 bytes gz). 11724 samples within 1e-6 of the desktop's, worst 3.1e-8 | default applied 2026-12-21 | Nothing is added before the first lap or for a session nobody reports on. |
| WEB-93.4 | A figure that cannot be drawn | the desktop's rule: the map or the chart keeps its section with FIGURE_FAILED_NOTE; a card or strip that throws is left out, with a console warning | default applied 2026-12-21 | export_controller._report_figure and report_lapstrip_png. |
| WEB-94.1 | Which side a corner's name takes on the card's map, when several cost the same | the first side whose cost is within 1e-6 of the least (replaces WEB-92.4 (a), which covered only the web's own reading). check.mjs accepts the desktop's pick of another side only where it is one of those equal sides, is the first difference left, and the whole list then matches call for call; every other placement must match as it is | default applied 2026-12-21 | trace_paint.label_rect takes the first side costing exactly `<= 0`, else the strictly cheapest. Its box term is a difference of two equal areas, off by up to ~1e-12, so a clear side can cost +5e-13 and be passed over for the next clear one: a name then moves by tens of px on noise the web's coordinates (equal to ~1e-9 m) cannot reproduce. Met on a real recording; dump_report_figures.py `focus` now rings each corner of the three drawn synthetic sessions in turn (21 placements of the map's names, 1 on the desktop's other side), and check.mjs fails if the fixture stops reaching it. |
| WEB-95.1 | How the report's rare branches are reached | through the desktop's own analysis wherever a recording can be made to do it, a stand-in only where none did: the braking recording (fixtures/brake.bin: two braking lines, the one-off clause's level form); the synthetic "cut" recording with fixes edited before the load (five ⊘ laps of all three kinds beside a ⚠ one; corners driven 5 m wide, so interpolated and "too few to call"; a corner whose loss is inside its spread); sector lines placed through Session.set_timing_lines, one set collapsed, one beside ⊘ rows; and five rankings the real coaching.summarize makes from seeded times | default applied 2026-12-21 | An edited recording proves the exclusion, its reason and its figures, not only the sentence. The fixture keeps the edited runs of the raw columns (~14 KB), laid over the "cut" raw it already has. No web difference was found and the worker is unchanged. |
| WEB-95.k | What the report oracle holds now | report_html.json: 19 cases, 151 blocks string-equal (WEB-91: 7 and 59). check.mjs also fails when no desktop page in the fixture prints one of the 18 rare texts, so a re-cut cannot lose a branch silently. dump_oracle.py --real adds the page with three even sector lines, placed in memory and taken off | default applied 2026-12-21 | Closes WEB-91.k's "not reached" list. Still on no page, so not proven in the report: a lap timed across a missing chapter (the chapter-gap flag and its key), and a corner no lap matched ("No lap matched C… on track"; proven in the Stats page's CORNERS note, whose text the report reuses). |
| WEB-97.1 | What the comparison export asks | nothing: the desktop dialog's own preselected answers — stacked, 1080p a pane, High quality | default applied 2026-12-21 | The web's exports ask nothing (WEB-8); export_controller.py `_ask_compare_options` preselects these three (:825, :843). Replaced by WEB-113.10. |
| WEB-97.2 | The comparison's frame rate and H.264 level | the source's rate, divided by a whole number when over 60 so it stays at or under 60; the level is the lowest that covers the stacked frame and that rate (1920 × 2160 at 29.97: 5.1) | default applied 2026-12-21 | WEB-8 dropped the desktop's 30 fps cap for the web. Two 1080p panes are over level 4.2's frame size at any rate: Chrome refused the encoder until the level counted the size. |
| WEB-97.3 | Which laps can be compared in a file | any pair the web compare accepts, whole laps of one recording; no "This pass" scope and no provisional-timing question | default applied 2026-12-21 | The web compare has no corner or sector anchor and no second recording; no web export asks about provisional timing. The caption still carries the desktop's "⚠ not counted". |
| WEB-97.4 | Where the control is and how the overlay looks | in the export box's "More", only while a pair is picked: "Export comparison video (lap a vs lap b)", then "Comparison saved ✓". Every string, place and colour rule is the desktop's; the letterforms are the web export's (system face, tabular digits, dark halo) | default applied 2026-12-21 | The page hides a control that cannot act; WEB-4 set the web overlay's look. |
| WEB-97.5 | The file's name, and a video that ends early | the desktop's `{first chapter}_lap{a}_vs_lap{b}_compare.mp4`, not the web's `pacer-lap…`; lap a's picture ending over 0.25 s short is an error line, lap b's holds its last frame | default applied 2026-12-21 | The desktop's name says both laps and the recording; its _PaneStream holds pane B at the end of its file and fails on pane A's. |
| WEB-97.k | The oracle the comparison is read from | dump_compare_export.py: the real build_compare_spec, with_finish_frame, frame_times, lock_to_track, build_frames, _PaneStream.index_for, compare_geometry, vt_target_bitrate and _compare_door's name, on the synthetic sessions: 28 pairs, 1574 sampled frames, 7870 strings equal, lap a's time within 3.5e-11 s, lap b's frame index equal; 15 frame sizes and bitrates; 2 names. The edge case `compare-export` numbers every source frame and reads both halves of 39 output frames against the same oracle, or its kept answer where the desktop cannot be imported | default applied 2026-12-21 | The plan is proven number for number; the numbered picture proves the file shows it. |
| WEB-96.1 | Trust lines and the Time cell | lap_table.note_trust_lines under slow_note_tip on the Lap and Time cells of every noted lap, cueless ones too: the provisional sentence while the start line is unconfirmed, then the estimated-timing sentence (TimingQuality.detail) while the GPS timing is degraded; built in the worker (stats.slow.trust, absent with neither) and set as the cells' titles by the lazy chunk LapNotes.js | default applied 2026-12-21 | A port. A session stored before WEB-96 has neither the lines nor the pass times: its hover shows the note and the rule, and its cue click is the row's own. |
| WEB-96.2 | The finder footer | lap_table's: the count is of cue laps only (cueless ones are named in its hover, "Not counted: …"), hidden with none; "next ›" goes to the next cue row below the row it last landed on while that is in view, else below the top of the view, wraps to the first, centres it and outlines it for 1200 ms (with reduced motion until a scroll, a press on the table or a lap pick). It SELECTS nothing and leaves the video and a comparison alone. The footer comes after the last row and is sticky at the box's bottom | default applied 2026-12-21 | A port of _next_slow_lap, which only scrolls. Left out: the desktop's ↓ key walking on from the landed row (the web's ↑/↓ move from the selected lap) and its ⌘K command (the web has no palette). |
| WEB-96.3 | The cue click | a plain click anywhere on the Lap cell of a cue row leaves a comparison, selects the lap, rings the note's worst corner and plays CornerModel.pass_clip: from 2 s before the corner's entry (or the previous corner's exit, if later) to 1 s after its exit, where it pauses. A seek, play or pause of the driver's drops that end; the ring goes with the next lap picked. Shift+click stays compare, and ⌘/⌃+click the row's own | default applied 2026-12-21 | A port of CentralView.play_corner_pass. Left out: the map's zoom to the pass, the status line ("Playing lap 6 through C5"), the Loop and Slow toggles and the chart's emphasised corner label: each belongs to a surface the web lacks. What was left out here: since WEB-113.2 and WEB-113.4. |
| WEB-96.4 | The ring | a DOM element over the map's canvas (18 px ring in the label ink on a dark rim, at the corner's apex, following the map's size), above the moving marker where the desktop draws it below | default applied 2026-12-21 | It adds nothing to the canvas's drawing code or to its per-frame work. |
| WEB-96.k | The oracle the table is read from | dump_slowlaps.py: the real lap_table.LapTable widget on the four synthetic sessions and on 39 planted note sets (every count and plural, every timing verdict of dump_timing with the line confirmed and not): cell tooltips, footer text, visibility and hover, string-equal; "next ›" pressed on a short grid (28 landings, scrolls between); CornerModel.pass_clip for every valid lap × corner on the media clock, within 1e-6 s. dump_oracle.py --real carries the table and the clips | default applied 2026-12-21 | Edge case slow-lap-table: three cued laps and a cueless one, hovers and footer against the desktop widget, no row moved by the footer's arrival, the walk, the ring's place, the pass's start and stop. |
| WEB-98.1 | How far sharing goes in the first build of the social pages | local only: posts, likes, comments, follows and the profile are written to this browser's IndexedDB (store `social`, database version 2), no request leaves the page's origin, and the share sheet and the Me page say so | default applied 2026-12-21 | His words of 2026-12-20 and 21 ask for the design and front end first and to keep it local. The edge cases count foreign requests: 0. |
| WEB-98.2 | What opens first | the drop zone, unchanged and as fast; Home is a route (`#/`) whose code loads when asked for, behind a slim Home · Analyse · Me that arrives on idle and moves nothing | default applied 2026-12-21 | His description has a home page with other people's laps. Whether the feed should become the first screen, with the drop target on it, is open: it trades against the first priority, speed, and is his to choose. Since: WEB-102.1. |
| WEB-98.3 | What the pages show before anyone else can share | synthetic sample content from a seed (12 invented people, 4 invented tracks, 60 laps driven by a point mass), said to be sample content at the top of Home; its digest is held in check.mjs | default applied 2026-12-21 | RUL-9: nothing footage-derived is published. No real name, circuit, make or series. 36 older laps since: WEB-112.9. |
| WEB-98.4 | Public / Followers / Only me | stored with the post and shown as a tag, not enforced: one person uses this browser | default applied 2026-12-21 | Enforcement belongs to the backend, in every list, record and count (web/docs/social/README.md). Replaced by WEB-111.1: enforced. |
| WEB-98.5 | Sharing for real | not built, and not an agent's to decide: it needs the owner to lift "nothing leaves the machine" (WEB-1, AGENT-PLAYBOOK §1) for the laps a user chooses to share, and the page's Content-Security-Policy to name the server | default applied 2026-12-21 | Recorded so that no later package reads this one as that ruling. |
| WEB-98.6 | The boundary a backend replaces | web/src/social/contracts.ts: plain JSON types and one async interface, `SocialApi`; the views import it through api.ts only, so an HTTP client is a change to one line | default applied 2026-12-21 | The local answer (localApi.ts) and the reference leaderboard (maths.ts) state the behaviour to match. |
| WEB-98.7 | Who "I" am before there are accounts | a local profile, "You" @you, there from the start and editable; no password. Signed out, a like or a comment leads to the form | default applied 2026-12-21 | No question is asked before the first like or share (the zero-friction priority). |
| WEB-98.8 | What of a lap is shared | 201 samples of time, speed and local x / y re-centred on the lap, the lap time and its thirds; no latitude, longitude, file name, recording time or video | default applied 2026-12-21 | The edge case reads the stored records for a file name or a position. The video since: WEB-100.1. |
| WEB-100.1 | Whether a shared lap carries its video | yes, unless unticked: "Include video" is on wherever the recording has a video; without one (the demo, a browser with no WebCodecs) it is not offered | default applied 2026-12-21 | His words ask for learning from "telemetry/videos of other people". Local like the rest (WEB-98.1). Replaces WEB-98.8's "no video". |
| WEB-100.2 | What the clip is | the lap from its line to its line, H.264 with the camera's sound: at most 1280x720, every 2nd frame of a 60 fps source (~30 fps), 4 Mb/s, a key frame a second: 32 MB a minute on the synthetic 1080p recording; no overlay | default applied 2026-12-21 | The page draws the telemetry beside the picture, live, so burning it in would show it twice. The MP4 has a video and a sound track only: no GPS track, no file name (the edge case reads its bytes). |
| WEB-100.3 | When it is made | after the share, behind it: the post is there at once as "Preparing video", one clip at a time | default applied 2026-12-21 | A share never waits for an encoder. Closing or reloading the page stops the clip. |
| WEB-100.4 | A clip that was cut short, or does not fit | one line on the post and Try again, which needs the recording open again; the lap stays shared without its video | default applied 2026-12-21 | A page cannot reopen the user's file by itself after a reload, so it cannot resume unasked. Which lap a post was is kept beside it under a hash of the recording, never its name. |
| WEB-100.5 | Sound and autoplay | the player starts muted and paused; it plays by itself, muted, only when the play button on a card was what opened the page; Home has no <video> at all | default applied 2026-12-21 | The brief: never autoplay with sound, no video bytes for cards. Home's cards since: WEB-114.4. |
| WEB-100.6 | The mouse over the trace or the map while the video plays | does nothing until a button is held; paused, hovering scrubs as it did | default applied 2026-12-21 | Otherwise the picture and the pointer pull one cursor two ways. |
| WEB-100.7 | An open recording against a shared lap whose track it was never matched to | offered, with a plain note that the track has not been checked; no note once that recording was shared to the track, or the app knows it by the same name | default applied 2026-12-21 | Refusing would ask the user to share first; comparing silently would mislead. |
| WEB-100.8 | Following | the followed drivers' laps only, not one's own; an address of its own (#/following), so a reload and Back keep it | default applied 2026-12-21 | Signed out it is empty. Home still opens on Everyone. |
| WEB-100.9 | "See others on this track" in the session | shown once a lap of that recording has been shared to a track, at 1081 px and wider; on a narrower window it is in the share sheet's last step | default applied 2026-12-21 | Before that the app does not know which track it is, and the header line has no room for it. |
| WEB-102.1 | What opens first (WEB-98.2 left it open) | Home, with the drop screen as a band at its top, painted from index.html as before; the laps and the lap records are fetched below it after first paint. `#/analyse` is the bare drop screen | default applied 2026-12-21 | His words ask for "home page with existing recording and lap records of other people". The critical path went from 7603 to 7571 bytes gz, layout shift 0. Replaces WEB-98.2. |
| WEB-102.2 | A recording dropped while the laps are loading | the recording wins: the address moves to `#/analyse`, which takes Home's pages down, and the sample world stops being built until the first lap is up | default applied 2026-12-21 | The edge case drops at four moments; Back from the session is Home, with a line that leads back to it. |
| WEB-102.3 | How many Recent sessions the band shows | three, then it scrolls (six on the bare screen) | default applied 2026-12-21 | Six rows would push the laps off a laptop's first screen. |
| WEB-102.4 | What a shared lap keeps for analysis | 801 samples at equal steps of its distance: time, speed, x / y, and the g-meter's two channels where the recording has them; kept beside the post, never in a list; no position, clock time or camera | default applied 2026-12-21 | Four samples per step of the trace, so the Δ on both pages is the same number. ~27 KB of JSON, ~8 KB gzipped. |
| WEB-102.5 | What of the analysis is shown for someone else's lap | the map, speed, Δ, the g-meter and the video, read only, named as theirs; no corners, coaching, statistics or lap table | default applied 2026-12-21 | Those need the whole recording. Hidden with one line that says so. |
| WEB-102.6 | What a record is | per track and class, the quickest shared lap; an equal time takes nothing, the earlier stands; the margin is to the next driver's best | default applied 2026-12-21 | The leaderboard's own rule (maths.ts rankLaps). |
| WEB-102.7 | What a share is congratulated on | "New record": quicker than every earlier lap of the class there, or the first of it. "Personal best": quicker than all one's own earlier ones there, never for a first. Conditions are not told apart | default applied 2026-12-21 | Derived from the laps that exist, so a deleted lap gives its record back. |
| WEB-105.1 | What two videos are locked by | the place on the track (the same fraction of each lap's distance, the pairing the Δ has): the page's lap in real time, the other played faster or slower to match | default applied 2026-12-22 | As the comparison video does. By the clock they would drift apart by the Δ, which the readout says already. |
| WEB-105.2 | When two videos are shown | at once when the lap is compared with one of the user's own that has a video; against the record, behind a "Side by side" button | default applied 2026-12-22 | A second decoder is started only when asked for, or when comparing is why the page was opened. |
| WEB-105.3 | A video for the sample laps | drawn by the browser from the lap's own line, for the two quickest drivers at each track (8 laps), when such a lap is first opened; kept in this browser; it says it is a sample in every frame | default applied 2026-12-22 | No footage can ship (RUL-9). About 3 s each on the dev Mac. |
| WEB-105.4 | What "nearest the record" is | the lap time over the record of its class at its track, whatever the track; equal ones newest first | default applied 2026-12-22 | Lap times of two tracks cannot be compared. |
| WEB-105.5 | Where the filters live | behind a "Filters" button on Home, and in the address, so a reload, Back and a copied link keep them; one step of the history, not one per choice | default applied 2026-12-22 | They are not remembered for the next visit: Home opens on everything. A `<select>` always on the page made Chrome lay it out once more at a drop (+0.6 ms to the acknowledgement's paint), so they are there once asked for. |
| WEB-105.6 | Who does something on the Activity page while there are no accounts | the sample drivers: two follow from the start; a shared lap gets likes, a comment and a follower over the next two minutes to days; tagged Sample | default applied 2026-12-22 | The same lap gets the same reactions. With a backend all of it goes (reactions.ts `trickle`). |
| WEB-105.7 | When a sample driver beats the user's record | only on the four invented tracks, 12 minutes after a lap that is its class's record there; never on a track the user added | default applied 2026-12-22 | A real track's records stay the user's own. |
| WEB-105.8 | Units | km/h and metres, or mph and feet, one choice on Me, kept in this browser; mph as the desktop's (km/h × 0.621371, the same decimals) | default applied 2026-12-22 | Feet are the web's own: the desktop keeps metres. The Stats tables, coaching and the report are printed in the scan worker and stay in km/h; the setting says so. The last sentence ended with WEB-106.1. |
| WEB-106.1 | How the tables, hovers, coaching and report get to mph | the scan prints every text that names a speed in both units, from the same unrounded number; the page shows the chosen one | default applied 2026-12-22 | So the choice changes an open session and a cached one at once, with no second scan and no rounding twice. This ends WEB-105.8's exception. |
| WEB-106.2 | Distances with mph chosen | metres in the tables, coaching and report, as on the desktop (`studio/units.py`: out of scope); feet stay where WEB-105.8 put them | default applied 2026-12-22 | The desktop prints no feet anywhere. |
| WEB-106.3 | What the desktop decides in km/h whatever the unit | the same here: the steady band of STINTS and the report's gain marks are judged in km/h; the speed distribution is binned anew, 2.5 mph a bar | default applied 2026-12-22 | Every text and figure is checked against the desktop's own mph mode (`units_mph.json`). |
| WEB-106.4 | A session an older build cached | opens from the cache in km/h, as before; with mph chosen it is read from its files once more on a reopen; one already open when mph is chosen keeps its tables in km/h, labelled so | default applied 2026-12-22 | It holds rounded km/h texts only. A reopen has its files in hand in any case. The session already open: replaced by WEB-121.2. |
| WEB-107.1 | What a corner of a shared lap is, and its number | the app's own corner detection on that lap alone, C1…Cn from the line, named as in the analysis; the other lap's corner is the same part of its distance, the pairing the Δ has | default applied 2026-12-22 | A lap's C4 stays C4 whatever it is compared with. Two laps of one track can count differently; a map of corners kept per track would settle that, and needs someone to own it. Replaced by WEB-109.7. |
| WEB-107.2 | The order, and whose loss | biggest loss first for the lap that is to learn: one's own when someone's lap is compared with it, else the page's; track order is the other button. The Δ keeps the page's sign (this lap minus the other) | default applied 2026-12-22 | A second sign on one page would contradict the Δ strip above it. |
| WEB-107.3 | How many corners are shown | the five first, the rest as one row with its sum that opens; then the straights and the lap | default applied 2026-12-22 | The table's height is known before it is there, so nothing moves; and the rows still sum to the lap. |
| WEB-107.4 | The sentence over the table | the fewest corners (three at most) that make 60 % of what the corners lose, their seconds, and what they have in common: later on the brakes from 3 m, quicker at the apex from 1 km/h; when most of it is on the straights, that | default applied 2026-12-22 | A fixed template over the figures printed below it: no model, no network. What does not hold for every corner named is not said. |
| WEB-107.5 | Where a lap brakes | the distance from the start of its braking to the corner's apex, both laps to the same apex and by the same threshold; a dash where there is no braking to be found | default applied 2026-12-22 | From the speeds of the shared 801 samples (about 1 m apart): a difference under 3 m is not said. In a double corner it is the last braking before the apex, not a later one past it. |
| WEB-107.6 | What a click on a corner does | the cursor to its entry on map, trace and video; a video then plays the corner once at 0.5× and stops at its exit; moving the cursor, pausing or another speed ends that | default applied 2026-12-22 | The corner as the table times it, entry to exit. |
| WEB-107.7 | Where a comment can be pinned | to a distance of the lap: a corner's apex from its row, or the cursor by "Comment here"; ringed on the lap's map and trace, and listed with the others, newest last as before | default applied 2026-12-22 | On the lap's page only: the analysis view stays without comments. The analysis view since: WEB-109.9. |
| WEB-107.8 | Where laps are saved, and shown | "Save to study" on a lap's own page; the list is a tab on Me (`#/me?saved`), the last saved first; kept in this browser, seen by nobody else | default applied 2026-12-22 | No button on Home's cards: Home's first paint and the drop's acknowledgement stay as they were. Home's cards since: WEB-109.8. |
| WEB-109.1 | What a shared session is | the post of its best lap with the times and thirds of every valid lap beside it: one thread of comments, one place in the records and leaderboards; its own card and page; the clip is the best lap's | default applied 2026-12-22 | The best lap opens as any lap does, with all that a lap can do. Deleting the session deletes the lap. A lap already shared alone is not joined to a session shared later. |
| WEB-109.2 | Which laps count, and what is said of how even they were | every lap with a time is listed; one that left the line or lost the GPS is marked and does not count; best, median, median − best, σ, from three laps on | default applied 2026-12-22 | The analysis app's own Consistency, the same figures. No time of day is shared. |
| WEB-109.3 | Where a session is shared from | "Share session…" beside "Share lap…" on a window over 1080 px; everywhere, a switch at the top of the share sheet | default applied 2026-12-22 | The header has no room for a second button on a narrower window. |
| WEB-109.4 | Share pressed before the tracks are in | it waits for them; the words "Waiting for the list of tracks…" come after 250 ms | default applied 2026-12-22 | A fast answer shows nothing, so nothing flashes. |
| WEB-109.5 | The name of a track the app does not know | "My track", then "My track 2"…; it can be typed in the sheet, or changed later on the track's page by who added it | default applied 2026-12-22 | A default never joins two circuits into one; a typed name that is there already still does, as before. |
| WEB-109.6 | What a profile has | name, handle, the avatar's colour out of twelve, home track, class, kart and engine in one line, a line about oneself; the class is where the first share starts from | default applied 2026-12-22 | Nothing is asked before a share; the note after one leads to it. No photo: initials and a colour are enough, and a picture would be personal data to keep. |
| WEB-109.7 | Whose corners a track's numbers are | those of the track's own outline, found by the app's own detection; a lap's own only where the outline shows none | default applied 2026-12-22 | Supersedes WEB-107.1. The outline does not change with the record or a deleted lap, so C4 stays C4. It holds from a track's first lap on. The numbers can still differ from those of the open recording in the analysis, which numbers its own fastest lap. |
| WEB-109.8 | Save on Home's cards | the mark alone, after the comments | default applied 2026-12-22 | Supersedes WEB-107.8's "no button on Home's cards": measured, the first paint and the drop's acknowledgement stay. |
| WEB-109.9 | Pinned comments in "Open in analysis" | ringed on the map and at the foot of the chart, listed below with a way there; written on the lap's page only | default applied 2026-12-22 | Supersedes WEB-107.7's "the analysis view stays without comments". |
| WEB-113.20 | Which marks the band over the seek bar has | the derived ones: a GPS dropout per hole behind a lap's ⚠, an excluded lap with its reason, a degraded stretch of 5 s or longer (shorter ones counted only), built in the worker from what the ⚠, the ⊘ rows and the quality strip already read; not the driver's own (B, the Marks page, its store) | default applied 2026-12-22 | Closes the derived half of WEB-85.4. The driver's own marks need a store of the user's notes, an editor and a page to list them: a part of its own. |
| WEB-113.21 | The marks' clock | the seek bar's: a hole's and a lap's telemetry times go through the media clock; a degraded stretch keeps its cells' own media seconds, as the quality strip under it prints them (WEB-82.2) | default applied 2026-12-22 | The desktop puts the cells on its telemetry slider as if they were telemetry seconds, off by the GPS lag; here the mark stands over the same cells of the strip. |
| WEB-113.22 | The band's texts | over a mark, the desktop's line; beside one, the band's 8 px keep the lap ruler's hover; the desktop's resting text, less "B adds one at the playhead", and the Marks page's line on the stretches too short to mark are the band's name for a screen reader | default applied 2026-12-22 | The ruler's hover was in those pixels first, and the page has no B. The count of short stretches has no page of its own to stand on. |
| WEB-113.23 | What , and . do | seek to the previous / next mark more than 0.05 s away and say which over the foot of the picture for 6 s, or "no more marks ahead" / "no marks before here"; in a compare a mark inside lap A keeps it, any other ends it on the lap the mark is in (between laps, on lap A); outside a compare the selected lap stays | default applied 2026-12-22 | The desktop's keys, eps and words. Its charts follow the playhead across laps and so follow a jump; the web's do not follow playback, so a jump does not move them either. |
| WEB-122.1 | A slow lap's cue on a pass the CORNERS BY LAP grid does not count | nothing plays and the line says why, in the desktop's words; a lap that is no grid row is named without the desktop's reason in brackets | default applied 2026-12-23 | The desktop refuses it (`lap_pass_refusal`); WEB-113 played it and stated a time the grid mutes. |
| WEB-113.24 | When the band loads, and where not | marksBand.js, once the late message has brought the marks, with none too (the keys then say so); absolutely placed in the top 8 px of the bar's box, so nothing moves; redrawn on a resize or a new range only; not in the demo, which has no seek bar | default applied 2026-12-22 | The critical path stays as it was. A recording kept by an older version has no marks until it is scanned again. |
| WEB-110.1 | How an implementation of the social contract is held to it | `npm run contract`: every method asked through `SocialApi` alone, in Chrome, against the local answer and the same one behind JSON text and delays; in the web CI's `build` job. A method no case calls fails it | default applied 2026-12-22 | So that a backend can be swapped in on the suite's word. It works out records and ranks by itself, not with the app's own arithmetic. |
| WEB-110.2 | A lap saved again while it is on the shelf | keeps its place; taken off and saved again it is the last saved | default applied 2026-12-22 | `save` sets a state, so a repeated request may change nothing. Before, it moved to the top. |
| WEB-110.3 | What a list's cursor names | a place in the order, never a row: the next page goes on from there when the row has gone | default applied 2026-12-22 | The saved laps and Activity started over from the top. The feed had it right (WEB-105). |
| WEB-110.4 | The driver's page of this browser's own laps while signed out | opens, under the default name, as somebody's and not "me" | default applied 2026-12-22 | Their cards link to it; it said nobody was called that. |
| WEB-110.5 | Giving a clip to another driver's lap | `forbidden`, as deleting it is | default applied 2026-12-22 | It said the lap was not there. |
| WEB-110.6 | Visibility in the suite | only that it is kept and shown to the author; not enforced, and said so in the case's own line | default applied 2026-12-22 | One person uses this browser (WEB-98.4). BACKEND.md names it as owed. Replaced by WEB-111.1. |
| WEB-111.1 | Who reads the local pages | the profile of this browser; signed out, a stranger; `?social-as=HANDLE` a sample driver, for looking and for the suite | default applied 2026-12-22 | Supersedes WEB-98.4 and WEB-110.6: visibility is enforced, so there has to be somebody to enforce it for. |
| WEB-111.2 | What a lap one may not see looks like | it is not there: in no list, count or search, and "not found" at its address, also for a write | default applied 2026-12-22 | A refusal that says "private" would tell that the lap exists. |
| WEB-111.3 | What is ranked | public laps only, also for their author: records, honours, leaderboards, and the lap others are compared with | default applied 2026-12-22 | Else a record would name a lap that nobody can open. A lap opened later ranks from the day it was shared. |
| WEB-111.4 | A track only I have a lap on that others may not see | is not listed for them, nor named as my home track | default applied 2026-12-22 | Its name says where I drive. |
| WEB-111.5 | What mute does | takes a driver's laps off my Home, Everyone and Following; nothing else, and they are not told | default applied 2026-12-22 | The mildest of the three, undone in one press. Since: also out of Explore (WEB-111.16), a club's laps (WEB-126.5) and Watch (WEB-118.9). |
| WEB-111.6 | What block does | both ways and everywhere: laps, comments, likes, search, activity; ends the follows, which an unblock does not bring back; asked twice | default applied 2026-12-22 | What one said on the other's laps is gone for everybody, or the author would be the only one not to see it. |
| WEB-111.7 | Reports | a driver, a lap or a comment; not a real lap, spam, rude or hateful, shows someone who did not agree to it, something else; kept in this browser, listed on Me with an undo; hides nothing | default applied 2026-12-22 | Nobody reads them in this build, and the page says so before and after. Who will is the owner's (BACKEND.md). |
| WEB-111.8 | Where a new lap's visibility starts | at the setting on Me, public until it is changed; a choice made in the sheet is for that share only | default applied 2026-12-22 | Before, the last choice was offered again until a reload. The choice made in the sheet: replaced by WEB-131.4. |
| WEB-111.9 | Who may comment | everyone, my followers or nobody, from now on and on all my laps; public, everyone, at first | default applied 2026-12-22 | Comments already there stay: a setting should not delete what others wrote. |
| WEB-111.10 | What "Delete everything I shared" takes | laps, sessions, clips, comments, and tracks I added that nobody else has a lap on; not the profile, likes, follows, shelf or recordings; asked twice in place, as one lap is | default applied 2026-12-22 | It is about what others could see. |
| WEB-111.11 | A request made again | `share` and `comment` take a key from the client; the same key is the same lap or comment, and one deleted since does not come back | default applied 2026-12-22 | Optional, so an older page still works. |
| WEB-111.12 | What `share` refuses | a lap time that is not its samples' last, a clock that goes back, a line not about its own middle, a field the contract does not name | default applied 2026-12-22 | A server must; the local answer now shows how. What a kart could drive is not judged. |
| WEB-111.13 | Changing the profile while signed out | `signed-out`; only signing in signs in | default applied 2026-12-22 | It signed in by the side door. |
| WEB-111.14 | Who sees a lap opened from a file, and what it counts for | the reader who opened it alone, whatever its author chose; it ranks nowhere: no leaderboard, record, honour, best of everyone, regulars or head to head | default applied 2026-12-22 | It is a copy, and its time is only what the file says. Replaces "It counts for records" in WEB-115.8. |
| WEB-111.15 | A driver who came with a file | muted, blocked and reported as any other; blocked, their files are refused; "Delete everything I shared" leaves their laps | default applied 2026-12-22 | They are a person here (WEB-115.6), and their laps are not the reader's. |
| WEB-111.16 | Explore, regulars, the best of everyone, head to head | of public laps alone, one's own too; nobody muted is offered in Explore, though a record of theirs is named; nobody blocked is in any | default applied 2026-12-22 | As on the leaderboards (WEB-111.3): two pages must not disagree. |
| WEB-111.17 | What a card says of a lap that does not rank | how far behind the public record it is; nothing when it is quicker, or its class has no record there | default applied 2026-12-22 | Beside WEB-114.3: the record is not its, so 0 or less would say it was. |
| WEB-112.1 | What a class's leaderboard, record and best of everyone cover | the class of the kart alone; conditions only filter the leaderboard; a record stays one per class in any conditions | default applied 2026-12-22 | As WEB-102's records. |
| WEB-112.2 | This year, this month | the calendar's, in the reader's own time zone; the row is the driver's best lap *shared* since then | default applied 2026-12-22 | A lap has no recording time (WEB-98.8), so the day it was shared is all there is. |
| WEB-112.3 | Which class a track's page shows when none is chosen | the reader's own (their quickest lap there), or else the record's | default applied 2026-12-22 | Two classes are never put together into one lap or one history. |
| WEB-112.4 | The best of everyone | every shared lap of the class at the track, any conditions, all time; cut at the corners of the track's outline, whole milliseconds, so the parts are the lap | default applied 2026-12-22 | A lap that is quicker through a part is quicker, whatever the weather. Period and conditions do not narrow it, and the note under the table says so. |
| WEB-112.5 | How many times a lap was saved | told on Explore, as a number, from three drivers up; never who, and nowhere on the lap | default applied 2026-12-22 | WEB-107 keeps a shelf to its owner. Three so that a number does not name anybody. His to overturn: without it "most studied" goes. |
| WEB-112.6 | Head to head | each one's best lap in a class both have driven at the track; if there is none, their best laps in different classes, said so on the card | default applied 2026-12-22 | Two classes are not a fair fight, but an empty page says less. |
| WEB-112.7 | Explore on a phone | takes Records' place in the bar, which has room for six; Records is linked at the top of Explore and beside Home's laps | default applied 2026-12-22 | A seventh would be under 44 px wide at 360. |
| WEB-112.8 | A week without a record | Explore shows the latest ones and says that none has fallen in seven days | default applied 2026-12-22 | The last sample record is of 19 December 2026, so this is what a visitor sees from the 26th on. |
| WEB-112.9 | The sample laps | 36 older ones, from October 2025 on, beside the 60, which are unchanged | default applied 2026-12-22 | A leaderboard of the year and of the month had nothing to tell apart. |
| WEB-113.1 | What a Quickest passes row, and a slow lap's cue, does | plays the pass: leaves a comparison, selects the lap, plays from 2 s before the entry to 1 s after the exit and pauses there; the same row again plays the next level lap. A sector row plays from line to line, with the same lead and tail. A session kept by an older version has no clips: the row then only shows the place, as before. Replaces WEB-61.2, and WEB-61.4 for the status line | default applied 2026-12-22 | The desktop's `play_corner_pass`. The clips come from the worker, within 5e-11 s of `stretch_clip`. |
| WEB-113.2 | What a played pass shows | the chart from one corner width before the entry to one after the exit (a sector: a tenth of its width); the map on the pass, 60 m at least, with a scale bar; the corner's label in the text ink over a dotted guide, and the ring; the line over the foot of the picture in the desktop's words, less "⌘K: export this pass". Completes WEB-96.3 | default applied 2026-12-22 | The desktop's framing, square and strings. The web has no command palette, and a pass is not an export scope (WEB-113.11). |
| WEB-113.3 | What puts the whole lap back | the playhead out of the clip by 0.25 s (once it has been in it), another lap, a comparison, a change of the sector lines, Esc, or the "Whole lap" button, which the desktop does not have; a drag on the chart is let finish first | default applied 2026-12-22 | A phone has no Esc. Unframing the chart under a drag would move the lap from under the pointer. |
| WEB-113.4 | Loop and Slow | shown while a pass is the subject. Loop (L) seeks to the pass's start on the first picture past its end; Slow plays at 0.25× and gives the speed back. Both stay on for the next pass and end with a seek, a lap pick, a comparison or Esc; a speed picked while Slow is on is kept | default applied 2026-12-22 | The desktop's rules. A comparison at a corner, which the desktop can loop in both videos, is not on the web. |
| WEB-113.5 | The playback speed | 0.25×, 0.5×, 1× and 2×, a control over the lower right of the picture, and [ and ]; both panes of a comparison follow; M is the sound | default applied 2026-12-22 | The desktop's ladder and keys. In the player's row it would narrow the seek bar, 64 px on a phone. |
| WEB-113.6 | N | walks the drawn Δ curve's five biggest losses, worst first, then the whole lap: frames each, moves the playhead to its start and names it; on the fastest lap alone it says there is nothing to walk | default applied 2026-12-22 | The desktop's `steepest_losses`. It also drops its datum cursor (D), which the web has not, and on the fastest lap walks the gap to the ideal, whose curve the web's chart does not draw. |
| WEB-113.7 | Where it lives | pass.js, fetched when the page is idle after the first frame (with compare's chunk); absolutely placed, so nothing moves; in the demo too | default applied 2026-12-22 | The first click finds it loaded; the critical path is unchanged. |
| WEB-113.10 | The comparison export's choices | the desktop dialog's own three rows, their words, order and preselected answers: Layout (Stacked / Side by side), Resolution (each pane) (720p / 1080p / 1440p / Source), Quality (High / Standard), under "Export comparison video" in "More"; kept in this browser. Replaces WEB-97.1. The single-lap export still asks nothing | default applied 2026-12-22 | The desktop asks these (`_ask_compare_options`). An untouched control writes the file it wrote before. |
| WEB-113.11 | What the choices do not show | no size-and-time line (`_compare_size_hint`) and no "This pass" scope | default applied 2026-12-22 | The page does not know the picture's size until the worker has opened the file, and has no measured time per browser; a pass is WEB-97.3's. |
| WEB-113.12 | Where the comparison's job is built | in the choices' own chunk, CompareChoices.js, fetched when a pair is first picked; the button comes with it | default applied 2026-12-22 | ExportPanel.js was 114 bytes under its ceiling. The box floats over the page, so its arrival moves nothing. |
| WEB-113.15 | The start/finish mark on the report's map | the desktop's chequered bar and arrow (`map_view._FinishMark`): at the median of the whole drive's crossings, over the brake glyphs, the corner names kept 20 px off it. Takes the mark off WEB-93.2's "not reproduced" list | default applied 2026-12-22 | It was a plain bar at the best lap's first sample. |
| WEB-113.16 | A fix of the drive exactly on the start line | one crossing, not two | default applied 2026-12-22 | An auto-fitted line runs through one of the drive's own fixes; rounding put it at the end of one step and the start of the next, and the mark sat 17 mm off the desktop's. The lap card's map reads the same rule. |
| WEB-113.17 | The lap card's "NEW PB" mark | the desktop's (`_decide_card`, `pb_mark`): a beat of the best recorded before this session, the same way round, by 0.07 s or more as printed, with its day; none once a later session is known or another camera of the heat was quicker. Read from one row per recording, added to the track's record in the `pbs` store. Replaces WEB-92.2 | default applied 2026-12-22 | The record held the standing best alone, so the one it beat was lost. The day is the GPS clock's, never the file's. |
| WEB-113.18 | Where the web gives no mark and the desktop might | a recording at the track with no GPS clock, or none on this one (the desktop counts it as earlier); a chapter that could not be read (the desktop says which); part of a recording known in full, by its lap count | default applied 2026-12-22 | Nothing here says which came first, or that the best is the whole recording's. |
| WEB-113.19 | Sessions kept before this build | each kept Session at the track gives its row once, the first time one is opened there again; a standing best whose Session is gone keeps its time and no clock, so it withholds the mark until that recording is opened again | default applied 2026-12-22 | Guessing its day from the file's date could name a wrong one. |
| WEB-114.1 | What of Home's laps is in the page | the cards within 600 px of the window, and the one with the focus; the others are only room | default applied 2026-12-22 | The page is the same size after 500 laps as after 5. The browser's find in page sees only the cards that are there; the search and the filters find the rest. |
| WEB-114.2 | How tall a card is | one height at a given width, whatever is in it: two rows of tags (one on a phone), two lines of caption; the whole caption is on the lap's page | default applied 2026-12-22 | So the skeleton is the card, layout shift 0. On a phone the picture is the card's full width. With the text alone enlarged: WEB-143.3. |
| WEB-114.3 | What a card says of the record | seconds behind the record of the class at that track as it stands now (`LapPost.toRecordS`, additive); nothing on the record itself, which has its tag | default applied 2026-12-22 | The same rule as the Records page (WEB-102.6). |
| WEB-114.4 | When a card plays its video | muted, looping, one at a time, the one nearest the middle with 60 % of its card in sight, 250 ms after the scroll rests; never with reduced motion or data saving; a button on it stops them all, kept in this browser | default applied 2026-12-22 | Supersedes WEB-100.5's "Home has no `<video>` at all", as the package asked. Moving pictures need a way to stop them. |
| WEB-114.5 | The sample laps' videos on Home | play once they have been made, that is once their lap was opened; Home makes none | default applied 2026-12-22 | Making one takes an encoder ~3 s, beside a recording that may be dropped at any moment. On a first visit no card moves. |
| WEB-114.6 | Laps shared while Home is open | asked for once a minute and on return to the tab; they wait behind "2 new laps"; not asked for when the order is nearest the record | default applied 2026-12-22 | The list never moves by itself. |
| WEB-114.7 | Refreshing Home | R, a button beside Filters, or a pull of 90 px from the top; the list starts over from its top, the old one standing until the answer is there | default applied 2026-12-22 | The browser's own pull to reload is off on the social pages: it would close an open recording. |
| WEB-114.8 | What an empty Home offers | nobody has shared: open a recording, the demo, find a driver; nobody followed: Follow on the record holders in place; no lap passes the filters: clear them | default applied 2026-12-22 | One step each to something to look at. |
| WEB-114.9 | The feed's budgets | first card 1 s cold, 500 ms warm; through 500 laps at ~10 000 px/s no task and no gap between frames of 50 ms; a tap to the lap's page 300 ms; Back 100 ms with the same cards at the same places; all at 1x and 4x CPU; the scroll is only reported on CI | default applied 2026-12-22 | CI's runner draws in software and shares its cores. |
| WEB-115.1 | How two people share a lap with no server | one `.pacerlap` file the user saves and sends; the friend drops it on Pacer or opens it from Home | default applied 2026-12-22 | Nothing leaves the machine by itself (WEB-1, WEB-98.5); the report is saved the same way. |
| WEB-115.2 | What a lap file is | a container of our own: a fixed head, JSON, the poster and the clip as they are, a hash over 1 MiB blocks; not a ZIP | default applied 2026-12-22 | Written and read as a stream with no library; no names that are paths, nothing to unpack. LAPFILE.md has it. |
| WEB-115.3 | What the seal of a file is for | damage only; the author in a file is a claim and is never shown as proven: the page says "From a file" | default applied 2026-12-22 | There are no accounts, so no key anybody could check a signature with. |
| WEB-115.4 | Who can save what | one's own laps and sessions; not a sample driver's, nor a lap that came from a file | default applied 2026-12-22 | A friend's lap is theirs to pass on. |
| WEB-115.5 | The video in the file | in it unless unticked; the sheet says its size and that it is what the camera saw and heard | default applied 2026-12-22 | As in the share sheet (WEB-100). Without it the same lap is some 50 KB. |
| WEB-115.6 | A friend whose handle is taken here | a new entry with a number (`anna_2`); the same handle and name are the same friend; a nameless profile is "A friend" | default applied 2026-12-22 | A file must not speak for, or change, anybody who is here. |
| WEB-115.7 | Which track an opened lap is on | the one of the same shape and length from the same line, whatever its name; else a new one, numbered if its name is taken | default applied 2026-12-22 | Names are typed by hand. Measured on the sample tracks: laps within 0.24 of the limit, the nearest other circuit at 3.7 times it. |
| WEB-115.8 | The date and the audience of an opened lap | its share date, at most now; who may see it as its author set it | default applied 2026-12-22 | It is the author's lap. Whether it ranks, and who sees the copy: WEB-111.14. |
| WEB-115.9 | HTML in a text of a lap | refused, on opening and on saving | default applied 2026-12-22 | Text is only ever shown as text; a tag in it is nobody's caption. |
| WEB-115.10 | An opened lap and signing in | opening and deleting one work signed out | default applied 2026-12-22 | It is a file on one's own machine, not something posted. |
| WEB-115.11 | Limits of a file | 512 MB, 1 MiB of text, 500 laps; the clip must be a picture and a sound and nothing else | default applied 2026-12-22 | About a quarter of an hour of video. A camera's own file carries its GPS track. |
| WEB-115.12 | A lap file dropped together with a recording | the recording opens, the lap file is left | default applied 2026-12-22 | A recording's drop must behave and be answered as before. |
| WEB-116.1 | A lap file dropped before the page's navigation has loaded | kept, "Opening the lap…" meanwhile, and opened when it has; a recording dropped after it is what opens | default applied 2026-12-23 | It said "No .MP4 file". As WEB-115.12: a recording goes first. If the navigation never loads, the line stays: another would not fit boot.js's budget. |
| WEB-116.2 | How the feed's budget scrolls | the wheel's gesture, at the same speed over the same 500 laps; the limits are unchanged | default applied 2026-12-23 | Chrome on Linux delivers DevTools' touches to the page but makes no scroll of them, so CI never scrolled. A finger's scroll is measured nowhere now. |
| WEB-117.1 | What can be edited after a share | caption, class and conditions; never the time, the thirds, the telemetry, the track, the session or the date | default applied 2026-12-23 | WEB-117's brief. Who sees it is changed beside it, as before (WEB-111). |
| WEB-117.2 | What another class does to the records | the lap counts in its new class from the day it was shared, and no more in the old one; both histories are worked out anew, and so are one's progress, goals and rivals (WEB-119) | default applied 2026-12-23 | Every rank is derived from the laps that exist (WEB-102). The rules of a record stay the owner's (BACKEND.md). |
| WEB-117.3 | What an edit tells | "edited" beside the date, for everyone, with the day on hover; not what it said before; an edit that changes nothing says nothing | default applied 2026-12-23 | Readers may have answered other words. Keeping the old ones would keep what somebody took back. |
| WEB-117.4 | Who may delete a comment | its writer, and the author of the lap; nobody else | default applied 2026-12-23 | As in every app of the kind. Reports go to nobody here (WEB-111). |
| WEB-117.5 | What a deleted comment takes along | its replies, for everyone; undone, they are back | default applied 2026-12-23 | A reply to nothing reads as a comment on the lap. |
| WEB-117.6 | Undo | a comment goes at once, "Undo" stands for 8 s (longer under the pointer or the keyboard), and it can be brought back for 60 s; then its words are erased | default applied 2026-12-23 | Nothing is asked first, and nothing waits in the page: a closed tab cannot lose the delete. |
| WEB-117.7 | Deleting a lap | still asked twice, with no undo | default applied 2026-12-23 | Its telemetry, its clip and what others said go at once (WEB-100, WEB-111). An undo would have to keep them. |
| WEB-117.8 | Editing where one may not comment any more | refused; deleting works | default applied 2026-12-23 | Otherwise an old comment is a way past "nobody can comment". |
| WEB-117.9 | Replies | one level; a reply to a reply stands in the same row and starts with `@handle` | default applied 2026-12-23 | The usual form, and it fits 360 px. |
| WEB-117.10 | Likes of a comment | a count and one's own; not told in Activity | default applied 2026-12-23 | Cheap to have; one more kind of news would bury the comments. |
| WEB-117.11 | Who a mention tells | the one named, if they may see the lap and have not muted or blocked the writer; one item for one comment; the writer is not told whether it arrived | default applied 2026-12-23 | Nobody learns of a lap they may not see, nor who blocked them. |
| WEB-117.12 | How many names count in one text | ten; the rest is text | default applied 2026-12-23 | A comment has 500 characters, room for a hundred. |
| WEB-119.1 | What progress is allowed to say | the best and first lap, their difference part by part, laps and days; no trend, forecast, score or praise | default applied 2026-12-23 | refused-2026-09.md §8, §10, §38: learning is not told from the day, nor a corner's change from the scatter. Two laps' difference is a fact. |
| WEB-119.2 | A part of the best lap nearer to the first's than 0.07 s | not named; summed into "The rest" | default applied 2026-12-23 | The app's step under which two times are level; the rows still add up to the lap. |
| WEB-119.3 | The date of a lap in the progress | the day it was shared, and the page says so | default applied 2026-12-23 | A post holds no time of driving (WEB-98.8). |
| WEB-119.4 | What reaches a goal | one's first lap since it was set, strictly quicker, same track and class, private laps too; worked out, not kept | default applied 2026-12-23 | Level is not beaten. Goals are private, so a private lap counts; a deleted lap reaches nothing. |
| WEB-119.5 | The lap to beat is changed, hidden or deleted | the goal keeps its time, and loses the lap | default applied 2026-12-23 | A goal of one's own should not vanish with another's lap, nor show a lap that may not be seen. |
| WEB-119.6 | The lap a goal's missing time is looked for against | the lap to beat; for a typed time, the slowest public lap that is quicker than it | default applied 2026-12-23 | The nearest real lap that does it; a time has no corners. |
| WEB-119.7 | How many rivals | five; pinned in private, never told | default applied 2026-12-23 | "Up to a few"; a list to read at a glance. |
| WEB-119.8 | When a rival is news | when a public lap of theirs, shared after the pin, first gets ahead of one's best public one; not twice when it also took a record | default applied 2026-12-23 | Once per overtaking, by laps both sides may see. Muted, no news; blocked, the pin goes. |
| WEB-119.9 | Goals and rivals under "Delete everything I shared" | stay | default applied 2026-12-23 | They were never shared; each has its own remove. |
| WEB-126.1 | Who runs a club | nobody: anyone joins or leaves, anyone in it makes a challenge for it; there is no owner, role or invitation | default applied 2026-12-23 | The smallest that works alone. Who may run or moderate one for real is the owner's (BACKEND.md, item 11). |
| WEB-126.2 | The last one leaves a club made here | it is gone, with its challenges, after a second press that says so; a sample club stays | default applied 2026-12-23 | An empty club could never be opened again by anybody. |
| WEB-126.3 | What puts a lap into a challenge | when it was shared, from the start on and before the end; there is no signing up | default applied 2026-12-23 | A post holds no time of driving (WEB-98.8). The page says that it cannot tell. |
| WEB-126.4 | After a challenge has ended | a lap may still leave it (deleted, hidden, edited, blocked), none may come in; a club's goes by who was in it at the end | default applied 2026-12-23 | "Kept for good" cannot keep a lap its driver took back; a result that grew afterwards would be no result. |
| WEB-126.5 | A muted or blocked driver in a standing | muted: stays, but is no news and not in the club's laps; blocked: gone both ways, with the challenges for everyone they made | default applied 2026-12-23 | As in the leaderboards (WEB-111). |
| WEB-126.6 | Which challenge a driver may make | from now or later, an hour to a year long; taken back only before its end and while nobody else is in it | default applied 2026-12-23 | A start in the past would be picked to fit laps that are there. |
| WEB-126.7 | What of a challenge is news | its last 24 hours, its end, and who first gets ahead of one's best in it; only with a lap of one's own that counts | default applied 2026-12-23 | Once per overtaking, as with a rival (WEB-119.8). It may stand beside "beat your record": two different things. |
| WEB-126.8 | The sample's challenges | a club's week and everyone's month, without an end, in UTC; one that ended empty is not listed | default applied 2026-12-23 | One of each state at any date, with addresses that stay. The sample's laps end in December 2026, so later rounds start empty. |
| WEB-126.9 | Clubs and challenges under "Delete everything I shared" | stay, but for a challenge at a track that goes with it; the laps leave every standing | default applied 2026-12-23 | They hold no lap. Leaving a club and taking a challenge back are their own buttons. |
| WEB-126.10 | Clubs and challenges on Home | nothing; they are on Explore | default applied 2026-12-23 | Home's first card is the budget; an entry there would be a request or a line for everyone. |
| WEB-118.1 | Where Watch is entered | a Watch button beside Everyone and Following on Home, and Watch on each card's picture; not in the main bar, where a phone has no room for a seventh | default applied 2026-12-23 | Neither is on the first paint. It opens on Home's own list, with its filters, at the lap pressed. |
| WEB-118.2 | Which laps an address of Watch gives | the lap it names, then everyone's, newest first; Home's list is handed over in memory only | default applied 2026-12-23 | A reload or a sent address still opens on the same lap. |
| WEB-118.3 | How the picture lies on an upright screen | whole, 16:9, at the top; figures, map and facts under it. Not cut to fill the screen | default applied 2026-12-23 | What one learns from is at the picture's edges: the kerb, the apex. |
| WEB-118.4 | What a lap without a video plays | itself, in real time, as a dot on its map, with its speed trace; a sample lap's video takes over when it is made, at the same place | default applied 2026-12-23 | Most sample laps have none (WEB-105). |
| WEB-118.5 | When Watch makes a sample lap's video | for the lap in sight once the scroll rests, and for the one after it | default applied 2026-12-23 | Home makes none (WEB-114.5); here the reader asked to watch. Skimming past a lap makes nothing. |
| WEB-118.6 | What plays by itself | each lap as it comes, muted, over and over; nothing with reduced motion; paused while the tab is hidden; the sound, once on, stays on from lap to lap | default applied 2026-12-23 | As the package asked. Space, a tap or the button stops it. |
| WEB-118.7 | What the gap is to | the record of the lap's class at its track, at the same part of the lap's distance | default applied 2026-12-23 | The pairing the Δ has everywhere; at the finish it is the card's figure (WEB-114.3). |
| WEB-118.8 | How many videos are held | two: the lap in sight and the next in the direction of travel; a third only while a lap slides out | default applied 2026-12-23 | The rest give back their decoder and file at once. |
| WEB-118.9 | Muting or blocking from Watch | takes all of that driver's laps out of the list at once | default applied 2026-12-23 | Going on to their next lap would look as if it had failed. |
| WEB-120.1 | What a lap is learned against when no lap is named | my quickest shared lap at the track, or the open recording's best if its track is known; on my own lap, nothing | default applied 2026-12-23 | Learning is about one's own loss. The record's page compares with the record already. |
| WEB-120.2 | What a step says about braking | where each lap brakes, and how far apart, as a fact; under 3 m, "about the same place" | default applied 2026-12-23 | "Brake later" as advice was measured and refused (refused-2026-09.md §16). |
| WEB-120.3 | A driver's notes | comments of theirs pinned at the corner's apex (WEB-107), public to whoever sees the lap | default applied 2026-12-23 | No second kind of text to store, moderate or export; a note is on the lap's page too. |
| WEB-120.4 | Whose notes a step shows | the lap's driver's alone | default applied 2026-12-23 | What others say stays among the comments: advice at a corner should be the driver's. |
| WEB-120.5 | Which laps are being studied | those with a corner marked as tried, listed above Saved; apart from Save to study | default applied 2026-12-23 | One thing to press. Saving a lap says nothing about having begun. |
| WEB-120.6 | Who sees which corners I tried | nobody but me, the lap's author included | default applied 2026-12-23 | A note to oneself. The shelf is as private. |
| WEB-120.7 | A corner where the GPS dropped out | one line, no figures, last in the order | default applied 2026-12-23 | A figure across a gap is a guess, and its loss is not known. |
| WEB-120.8 | My lap goes round the other way | not compared; the lap is shown alone, with one line | default applied 2026-12-23 | Equal parts of the two laps are different places. |
| WEB-120.9 | The video of a step | round and round the stretch, at rest until Play | default applied 2026-12-23 | Nothing plays by itself on any page of the app. |
| WEB-121.1 | Which record a lap's page and its analysis compare with | the record of its class at its track; the tag "Track record" stays with the quickest of any class | default applied 2026-12-23 | Supersedes WEB-98's any-class record there. The card, the Records page and `offRecord` already meant the class's (WEB-102.6, WEB-114.3): one lap read +1.5 s on its card and +14.8 s on its page. The sample videos are of shifters, so "Side by side" against the record is offered for shifter laps only. |
| WEB-121.2 | mph chosen while a session an older build cached is open | its files are read once more, at once or when a running export ends; if they cannot be read it stays in km/h, labelled so | default applied 2026-12-23 | Supersedes the last part of WEB-106.4. The fastest lap is selected again, as on opening. |
| WEB-121.3 | How a tab learns that another one finished a video | it asks every 3 s while it shows "Preparing video" | default applied 2026-12-23 | A backend's page would have to ask as well. |
| WEB-124.1 | The order of actions on a lap's page | what it teaches first (Learn this lap, the one in the accent colour, Open in analysis, Compare), then Like, Save and Beat this lap, "⋯" last; one's own tools (Edit, the picture, the clip, the file, who sees it, Delete) in a second row of their own, on a session's page too | default applied 2026-12-23 | Up to twelve actions had one weight. Nothing was removed. |
| WEB-124.2 | Two laps of one time to a thousandth | neither quicker nor slower: the difference has the text's own colour | default applied 2026-12-23 | A green +0.000 says something that is not so. |
| WEB-124.3 | Where the map's speed key goes | on a line of its own under the map, at every width | default applied 2026-12-23 | Over the map it lay on a corner's name, on a phone and on a desk. |
| WEB-124.4 | What Home says it is | the drop screen's one line, on Home too; the note over the laps says what a lap is opened for | default applied 2026-12-23 | A first visitor saw a drop box and names of strangers. |
| WEB-124.5 | Windows' high contrast | the system's colours for text and borders, its highlight for what is chosen; maps and charts keep their own colours on their own ground | default applied 2026-12-23 | Drawn grey on a white system ground they could not be read. |
| WEB-123.1 | How a menu (`<select>`) is drawn | by the page, with its own arrow, in every browser | default applied 2026-12-23 | WebKit's own is 22 px high whatever its height is said to be. |
| WEB-123.2 | What of a phone's targets is 44 px | what is pressed on its own, by its row or by an invisible reach; a name or a link inside a sentence, and a comment's author, stay a line high | default applied 2026-12-23 | A reach there would take the taps meant for the words above and below. |
| WEB-123.3 | Whether sharing asks the browser to keep its storage | yes, at the press of Share; where it does not promise to, one line says that it may delete the lap | default applied 2026-12-23 | Safari deletes a site's storage after a week without a visit. Firefox asks the reader for it. |
| WEB-123.4 | A lap's video where the browser keeps no files | not offered, with one line why; the lap is shared without it | default applied 2026-12-23 | A private window in Safari, and Safari before 26. Holding it in memory would lose it at the first reload. |
| WEB-123.5 | A recent session whose files the browser cannot reach | the press opens the file chooser, and a line names the file | default applied 2026-12-23 | "Drop it again" cannot be done on a phone. |
| WEB-136.1 | Home's note on a phone | each of its sentences starts a line of its own; at a desk they run on as before | default applied 2026-12-23 | As one block it was the largest text of Home and came after the drop screen's: the mobile LCP went from 0.8 s to 3.8 s and the Lighthouse score from 100 to 89. |
| WEB-127.1 | What the library holds, and for how long | a record of every recording opened here, until the user removes it; the computed Sessions of the newest 60 | default applied 2026-12-23 | It was the newest 20, records and Sessions alike. A record is small, a Session some MB; without one a recording opens from its files. A full store gives up the oldest Session, never a record. |
| WEB-127.2 | Where the library is | its own page (`#/library`), from the Recent list's heading and the navigation once a recording was kept; the drop screen's first paint is as it was | default applied 2026-12-23 | The link sits in the heading's own line, so the room kept for the list does not change. A phone's bar has no room for a seventh: there it is reached from the Recent list. |
| WEB-127.3 | Which columns of the desktop's Library it has | date, track, laps, best; not Ideal, Conditions, Tyres or the PB chart | default applied 2026-12-23 | The web has no session record (conditions, tyres). Files and what was shared are the web's own. |
| WEB-127.4 | The day of a recording | the GPS's clock; its first file's date where there is none | default applied 2026-12-23 | A copied file has the day of the copy. |
| WEB-127.5 | Whether the video files can be had | looked up without asking for a permission: here, linked (the browser will ask), not found, changed, not linked | default applied 2026-12-23 | A question from the browser belongs to a click on the recording. |
| WEB-127.6 | What removing one takes | its laps, telemetry, name, sector lines and the link to its files; the files, what was shared and the best time at its track stay; Undo until the library is left | default applied 2026-12-23 | What was shared is its own thing, and a best time was driven. Undo holds it in memory only: gone is gone from the store at once. |
| WEB-127.7 | A recording's name | the user's, in the library and the Recent list, 60 characters; the open session and its exports keep the file's | default applied 2026-12-23 | An exported file should be found by the recording it came from. |
| WEB-127.8 | When two laps of mine are compared | only on one layout, from the same line and the same way round, by WEB-115.7's measure of shape and length; else one sentence, both outlines, no Δ | default applied 2026-12-23 | Equal parts of two such laps are different places (as WEB-120.8). A name is no proof: one name can hold two layouts. |
| WEB-127.9 | What a lap of mine is compared with unless I say | my quickest lap on this layout in another recording | default applied 2026-12-23 | It is the question of a second day at a track. |
| WEB-127.10 | Sharing into Pacer from the system (`share_target`) | left out | default applied 2026-12-23 | Files arrive as a POST, which the service worker answers only where it is running: where it was evicted, the video would be sent to the server (WEB-1). |
| WEB-127.11 | Offering to install | never by itself: one entry on Me | default applied 2026-12-23 | The browser's own banner is held back; its menu still has it. |
| WEB-127.12 | A file or shortcut opened while Pacer is open | in that window, as a drop is: over an open session, held while an export runs | default applied 2026-12-23 | Two windows would be two sessions over one store. |
| WEB-128.1 | Whose laps can be a picture or a clip | one's own; two laps on one picture when one is one's own and the other is one's own too, or public here | default applied 2026-12-23 | As WEB-115.4: another driver's lap, and what their camera saw, is theirs to post. A lap for followers only would get out by it. |
| WEB-128.2 | What is on a picture at first | the track, the class and conditions, the driver, the gap to the class record, the speed scale; the thirds are a tick away; the time and the mark always | default applied 2026-12-23 | One look tells the lap. The caption is never on it: it was written for the readers here. |
| WEB-128.3 | What a picture or clip never says | a GPS position, the recording's or camera's name, a date; the file's name has the time and shape only | default applied 2026-12-23 | The brief, and WEB-98.5. The PNG has no text chunk, the MP4 two tracks at most and no tags. |
| WEB-128.4 | The shape it opens on | 4:5 | default applied 2026-12-23 | The tallest one a feed shows whole. |
| WEB-128.5 | The smallest writing | 36 px of 1080, about 12 px on a phone 360 px wide; a longer name is cut | default applied 2026-12-23 | Legible at the size it is seen at. |
| WEB-128.6 | The line of two laps | the quicker one's, by its speed, and it says whose | default applied 2026-12-23 | Two lines a metre apart cannot be told from each other at that size. |
| WEB-128.7 | Free of words, top and bottom, at 9:16 | about 200 px at the top, 320 px at the bottom | default applied 2026-12-23 | The apps it goes to write there. |
| WEB-128.8 | How a clip is cut | one crop for the whole of it, moved by dragging, by sliders or by keys, up to 3x near | default applied 2026-12-23 | A crop that follows needs to know what matters in the picture. Not built. |
| WEB-128.9 | A corner's clip | from 1.5 s before the corner to 1.5 s after it | default applied 2026-12-23 | The braking and the way out are what one shows. |
| WEB-128.10 | Rate and size of a clip | every frame up to 60 a second (120 and 240 thinned); 0.13 bit a pixel, at most 12 Mb/s | default applied 2026-12-23 | The apps code it again. A minute is about 60 MB at 30 a second. |
| WEB-128.11 | The sound of a clip | in it unless unticked; the sheet says it is what the camera heard | default applied 2026-12-23 | As in the share sheet (WEB-100) and the lap file (WEB-115.5). |
| WEB-128.12 | A lap with no video | a clip of its map, 30 frames a second, in real time; offered for a filmed lap too | default applied 2026-12-23 | WEB-118.4 plays such a lap the same way. |
| WEB-128.13 | The system's share sheet | a button beside Save, only where the browser says it takes the file; for a clip once it is made | default applied 2026-12-23 | Nothing is handed over without a press; where it goes from there is the user's choice. |
| WEB-131.1 | Which lap the share sheet offers | the fastest, unless another was selected in the analysis: then that one, the fastest marked ★ | default applied 2026-12-23 | The analysis selects the fastest itself, so another one is a choice already made. |
| WEB-131.2 | How the sheet knows the track | this recording's own from before, else its name, else the line of its best lap (WEB-115's test); known by the line alone, the sheet says so | default applied 2026-12-23 | A line driven the other way round is another circuit. |
| WEB-131.3 | Class and conditions in the sheet | those of my last lap at the track, whichever track is chosen; with none there, my profile's class and the last conditions of this visit | default applied 2026-12-23 | Supersedes the part of WEB-109 that started every share from the profile's class. What was picked by hand stays when the track changes. |
| WEB-131.4 | Where a new lap's visibility starts | as my last lap's is, but never wider than the setting on Me | default applied 2026-12-23 | Supersedes the last part of WEB-111.8. One press must not show a lap to more people than the setting says. |
| WEB-131.5 | What the suggested caption may say | the lap's time, and the difference to my best of the last other recording shared there; only in the same class and conditions, and only from laps that whoever may see this one may see too; else the top speed | default applied 2026-12-23 | A wet day says nothing of a dry one, and a private lap's time is not told. Under 0.07 s it is "level with". |
| WEB-131.6 | How the caption gets in | at "Use it" alone, after what is written already; when what it says stops being so, it is taken out and the new one offered | default applied 2026-12-23 | Never inserted without being seen. |
| WEB-131.7 | What a lap's place is | 1 and the other drivers with a quicker public lap in the class there; a lap that is not public has none | default applied 2026-12-23 | As the leaderboard ranks drivers, but of this lap, not of my best. |
| WEB-131.8 | Whose lap to learn from | each other driver's nearest public lap quicker than my best in the class there; the nearest of all always, then those within 2 % with a video or their driver's corner notes first; three at most, the nearest first | default applied 2026-12-23 | The record holder far ahead drives another lap. 2 % is 0.9 s in 45. |
| WEB-131.9 | Which corner is named | the one the shared lap loses the most in beside that lap, from 0.07 s up; none where a lap has no GPS or goes round the other way | default applied 2026-12-23 | The first step of "Learn this lap" against the same lap, so the link leads to what was said. No advice: refused-2026-09.md §16. |
| WEB-131.10 | Which track and class Me suggests for | those of the lap I shared last | default applied 2026-12-23 | One list, not one a track; each lap's page has its own. |
| WEB-131.11 | "Share a lap…" on Home | in the line over the laps, not on the drop screen; the sheet opens by itself for the file chosen there and for no other | default applied 2026-12-23 | Home's first paint is unchanged, and a recording opened to be looked at is not offered. |
| WEB-135.1 | A lap's map while the laps are scrolled fast on a machine that can't keep up | its box stays empty until frames are on time again or the scroll has stopped for 120 ms; its driver, time and figures are there at once | default applied 2026-12-23 | Drawing maps nobody can look at is what made the frames late. |
| WEB-135.2 | How many finished drawings are kept in memory | the last 8 million pixels of them, 32 MB | default applied 2026-12-23 | Enough for the cards about a window, also at two device pixels to one; a phone has room for it. |
| WEB-132.1 | Undoing a delete where the comment could not be seen again (its lap closed or deleted, its writer blocked, what it answers deleted) | refused, and the comment stays deleted | default applied 2026-12-23 | Otherwise the undo reports a failure and the comment is back for everyone else. Undone again within the minute, once the lap is open, it works. |
| WEB-132.2 | A goal one's best beats already, by a lap shared before the goal and moved into its class since | not reached; it says the best is quicker already, with no gap and no lap to compare with | default applied 2026-12-23 | WEB-119.4 counts laps since the goal was set. Before, it read "−0.300 s left". |
| WEB-132.3 | A lap in Watch that was edited or deleted in another tab | asked for again when the scroll rests on it: its words, class and tags are the new ones; one that is gone goes alone | default applied 2026-12-23 | It was asked for already, and only its video was taken from the answer. |
| WEB-133.1 | A part of a page that did not come | asked for once more after half a second, its styles and workers too; then one line, "A part of this page didn't load — reload it." | default applied 2026-12-23 | WebKit rejects what is still loading as a page is left: the page being left never reaches the second try, and says nothing. |
| WEB-133.2 | The levels of an exported video | limited range, BT.709, tagged as such, from every browser; one whose encoder writes full range from a canvas is given frames converted here | default applied 2026-12-23 | WebKit, and Chrome where it encodes in software, write full range. It is tagged so, but a player or an app that ignores the tag shows it with too much contrast. |
| WEB-133.3 | The levels where the page has no WebGL2 | full range, tagged so, as the encoder makes it | default applied 2026-12-23 | A conversion on the CPU would cost more than the encoding. |
| WEB-133.4 | A recording's colours in WebKit, up to 10/255 off Chrome's | left as WebKit shows them | default applied 2026-12-23 | It converts a BT.709 video to the screen's sRGB, Chrome does not. The clip then looks as the recording does in the same browser. |
| WEB-133.5 | A mouse that rests while a page moves under it | points at nothing until it moves | default applied 2026-12-23 | A browser reports a move for it, which put a cursor on a lap nobody had pointed at. |
| WEB-130.1 | How many edge cases run at once | one, in the file's order, unless `--jobs N` says more; CI runs two on each of three runners | default applied 2026-12-23 | Several people share the dev Mac, and a browser per job is the asker's to choose. Three jobs there: 339 s for 671 s of cases. |
| WEB-130.2 | Which cases run alone at the end | the eight that hold a time to a tight limit (`SERIAL` in `web/scripts/edge-runner.mjs`); one with room to spare (an export that must beat real time, and does 30 times over) runs beside others | default applied 2026-12-23 | A neighbour's work is not the page's: a long task or a late frame there would be blamed on it. |
| WEB-130.3 | When the web workflow runs | on a pull request that is not a draft, and on a push to main and web/main only; a newer head of the same branch cancels the run before it, web/main's push and its pull request's run counting as one | default applied 2026-12-23 | Each head ran twice and superseded heads ran to the end, an hour each in the queue. A draft, or a branch with no pull request, has no web CI. |
| WEB-134.1 | Two tabs changing the same thing at once | each change is kept only while what it was decided from still stands; else it is decided anew, up to 30 times, and may then be refused | default applied 2026-12-23 | The last writer used to win, past the limit of five rivals or over an undo. No lock is held, so a frozen tab stops nobody. |
| WEB-134.2 | Whose the best time at a track is when its recording is read again as slower | the quickest of the other recordings timed there; if there is none, the same recording's new time | default applied 2026-12-23 | A better reading may correct a time either way; it must not hide a quicker lap. |
| WEB-134.3 | When files left by a closed page are deleted | 10 s after the social pages are first shown, those over an hour old that no lap points to and no tab is writing | default applied 2026-12-23 | Pages of an older build take in a lap without the lock; the hour is for them. |
| WEB-134.4 | What a full storage costs a recording | computed Sessions, the oldest first, then its own, one from before included; never the record | default applied 2026-12-23 | As WEB-127.1. A Session of an earlier reading beside a newer record would show two answers. |
| WEB-134.5 | A class record that could not be had in Watch | asked for again each time the scroll rests on a lap; nothing is said | default applied 2026-12-23 | The gap is left out until then. This browser's own store does not fail so; a server may. |
| WEB-137.1 | A comment or a note not sent yet | kept for its lap (a note: its corner) while the page is open, in memory only; the form of a club or a challenge from its first press of "Make" until it is made | default applied 2026-12-23 | The way to sign in, another corner and another lap to compare with threw it away. It is not stored, so a reload forgets it. |
| WEB-137.2 | A field that has the keyboard as an answer comes | keeps it: "Undo" is offered without taking the focus | default applied 2026-12-23 | The offer is read out all the same, and stays its 8 s. |
| WEB-137.3 | A still asked for while the page is being left | asked for once the page is shown again; the security policy stays as it was | default applied 2026-12-23 | A browser sends it as a ping, under `connect-src`, which refuses a `blob:`. `blob:` there would allow nothing anybody needs. |
| WEB-138.1 | A lap that another tab took from the reader, while a list with it is open | it goes from the list at once, without a word; the other cards stay where they are | default applied 2026-12-23 | A line that says a lap went would say what its author chose not to. |
| WEB-138.2 | Another page that is open meanwhile | made anew if nothing can be half written on it; a lap's own page only if it is that lap; clubs, challenges and the forms on Me stay until they are opened again | default applied 2026-12-23 | What somebody is typing is worth more than a list that is a moment old. Replaced by WEB-142.1. |
| WEB-142.1 | An open page with a lap in it that another tab took from the reader | the lap leaves it at once, a comparison falls back to the record, and the rest is asked for again behind what is shown; only a page about that very lap says it is not here any more. In place of WEB-138.2 | default applied 2026-12-23 | Nothing is made anew, so nothing half written is lost, and clubs, challenges, goals and progress need no exception. |
| WEB-142.2 | "Save a picture" of a lap that goes while the dialog is open | the dialog closes | default applied 2026-12-23 | The picture is made to be posted somewhere else. |
| WEB-142.3 | A tab of an older build, once a newer one has raised the store's number | says so in one line, once; reads and saves nothing more; does not reload by itself | default applied 2026-12-23 | A reload would throw away what is typed there. |
| WEB-142.4 | When that number is raised | by hand, when a record's meaning changes, not with every build | default applied 2026-12-23 | The browser opens no store with a higher number than its own: with one per build, going back to an earlier one would lock up everything kept. |
| WEB-148.1 | How a store of 8,000 laps is read | once for each open tab, then only what changed, by a log of the last 40 changes; what was read stays in memory without the traces | default applied 2026-12-23 | Every page used to read all of it. An index for each question would be faster to start, and one more thing for each change to keep right. |
| WEB-148.2 | Where a shared lap's trace is kept | in a record of its own; the store's number is 3, so a tab of an older build stops (WEB-142.3) | default applied 2026-12-23 | It is 5 of a lap's 6 KB, and a list needs a few of them. An older tab would find laps without one. |
| WEB-148.3 | When an older store is changed over | behind the page, 50 laps at a time while it is idle, by one tab; cut short, it goes on at the next start | default applied 2026-12-23 | Before the page it would be seconds without one; a lap not changed over yet is read as it is. |
| WEB-148.4 | A long list of recordings, or of laps in Progress | 40 rows, and more as its end comes near; what was drawn stays | default applied 2026-12-23 | The browser's own search does not find a row that is not drawn yet; the page's search does. |
| WEB-156.1 | A dialog of a lap (picture, clip, file, edit) whose lap goes between the press and its opening | it opens on what the page shows by then, a picture without the lap compared with; with the page itself gone, nothing opens | default applied 2026-12-23 | The page beneath says already that the lap is not here any more. |
| WEB-139.1 | A lap driven on its map in Watch when its video becomes ready | the map stands still where it is until the video shows that very place, then the video goes on from there | default applied 2026-12-23 | Its first frame had come up under the map's clock, 8.6 s on; for a tenth of a second nothing moves, and nothing shown is wrong. |
| WEB-141.1 | What the clock of a picture says while the picture is on its way to a place picked by hand | the time of the frame that is still on the screen, then the place picked, with its picture; the cursor on the chart, the map and the bar is at the place picked at once | default applied 2026-12-23 | A clock is read as part of its picture, a cursor as part of the hand. Hiding the clock meanwhile would make it flicker through a drag. In Watch the speed and the gap go with the clock, the dot on the map with the bar. |
| WEB-141.2 | Each clock under two videos side by side | its own picture's; the Δ between them is the cursor's | default applied 2026-12-23 | Both had the first one's place, up to a frame off the second's picture as it plays. |
| WEB-141.3 | Frames the second video loses where its lap runs past twice the first's rate | left; the two stay together | default applied 2026-12-23 | A screen of 60 Hz can't show them all. A rate held steadier there lost 110 to 123 in place of 148 on a made-up lap, and let the two drift 2 to 6 times as far apart. |
| WEB-143.1 | A sample lap's video that this browser has not made yet | the card says "Video: open to make it"; none is prepared while idle | default applied 2026-12-23 | Making it takes the encoder and the main thread while someone scrolls; the words cost under 40 B and no time. |
| WEB-143.2 | This week's sample challenge, which has no lap in it | it stays empty, and names the last one like it that was won, its winner and time, with links | default applied 2026-12-23 | The samples end on 20 December and the weeks go on: laps invented for each new week would be laps nobody shared, on the same boards as the reader's own. |
| WEB-143.3 | Home's cards with the browser's text-only zoom | the rows' heights are in em; where the enlarged text has too little width it goes under the picture, and on a phone each row is as high as its words | default applied 2026-12-23 | At 100 % every card is as high as before, so the skeleton and the list's sums hold; enlarged, cards may differ in height, and the list measures them. |
| WEB-143.4 | Where a corner's name stands on the map of two laps | 15 px to the inside of the turn, as on the lap's own page; the analysis of one's own recording keeps it on the line | default applied 2026-12-23 | The app's own map is the desktop's, and is held to it. |
| WEB-143.5 | The promise under the drop zone | "never leaves this device", not "this computer" | default applied 2026-12-23 | It is read on phones too, and says the same. |
| WEB-145.1 | A lap with no video | its map is the picture; "No video" stands under the map on its page, and beside its track in Watch | default applied 2026-12-23 | Two words where the eye already is; a badge over the map hid a piece of the line. |
| WEB-145.2 | Me's header on a phone | face, name, counts and three buttons; units, installing, the account note and Sign out are behind Settings, on every width | default applied 2026-12-23 | The tabs and the first of the laps are on a 360 × 740 screen; that the profile is only in this browser is still said by the name. |
| WEB-145.3 | What one's own lap offers | notes by corner, the analysis, the session, another lap of one's own if there is one, likes; the rest behind More; no Beat this lap | default applied 2026-12-23 | A goal against oneself is set on Me by its time; a goal already set on the lap can still be dropped there. |
| WEB-145.4 | How often a record fell | "Never broken", "Broken once", "Broken 3 times" | default applied 2026-12-23 | One verb for both; the count is of the times it fell, one less than its holders. |
| WEB-145.5 | Records and Library on a phone | Explore, then All lap records; Me, then Library | default applied 2026-12-23 | Two presses each, and the bar keeps its six. |
| WEB-145.6 | Challenges nobody has a lap in | after those with laps, on Explore and in each part of Challenges; a club's own list stays by date | default applied 2026-12-23 | There is something to see in the first; in a club the running one is what its members came for. |
| WEB-145.7 | The line's choice and key on a phone's analysis map | in 80 px of their own over the map, whose size stays | default applied 2026-12-23 | They lay over the corners' names; the page is 80 px longer. |
| WEB-149.1 | Where the focus goes when what had it is gone (a button that goes at its press, a sheet whose opener is gone) | to the first stop after the last one before it, in the nearest box still there; only for a focus the keyboard put there | default applied 2026-12-23 | One rule (`keepPlace.ts`) and not one per button: what comes in a thing's place is most often what was asked for. Under a mouse nothing is watched or moved. |
| WEB-149.2 | How the lap table is told to a screen reader | one grid with one stop; ↑/↓ move the chosen lap, which is read out, and Space plays it | default applied 2026-12-23 | The keys are the desktop's and stay; a stop for each of 40 laps would stand between the table and what follows. |
| WEB-149.3 | The edge of a field or a menu | #747c8a, 3.3:1 or more on every ground of the app; the buttons keep theirs | default applied 2026-12-23 | WCAG 1.4.11 asks 3:1 of what alone shows that a field is there. A button is known by its words. |
| WEB-149.4 | A lap list's “Load more” while it has the focus | it waits for the press, and the focus goes on to the first lap that came | default applied 2026-12-23 | Laps that came by themselves came before the button, and the Tab key went past them. |
| WEB-150.1 | What takes the page to the next lap | playback only: when the playhead runs over a lap's line into another valid lap, that lap becomes the selected one; the video is not touched. Held while a pass is the subject, in a comparison and between laps | default applied 2026-12-23 | The desktop's rule for playback. A pass at the first or the last corner runs over the line, and the lap being studied must stay. |
| WEB-150.2 | Where the desktop's Corners ▸ "Lap N" view goes | a tab of its own in Stats, "Lap corners", after Corners; a button in each row plays the pass | default applied 2026-12-23 | The desktop has a page for it; the web's Stats tabs are its pages, and a button gives the keyboard the same. |
| WEB-150.3 | What plays a pass now | a row of Lap corners, a time in CORNERS BY LAP (the row's other cells select the lap, as before; with Shift, Command or Control the times do too), and ⌥← / ⌥→ to the previous and next corner. The grid's times are for the mouse | default applied 2026-12-23 | The desktop's. The same passes are reached from the keyboard through Lap corners. |
| WEB-150.4 | ← and → away from the seek bar | one second, five with Shift, anywhere on the page but in a control that uses the arrows (tabs, sliders, fields, a table that scrolls sideways); in a comparison they stop at lap A's ends | default applied 2026-12-23 | The desktop's keys. A web page's own controls need theirs. |
| WEB-150.5 | The lap times file | always in km/h, whatever unit is chosen, byte for byte the desktop's; a recording kept by an older version has its sector times as printed, to 0.01 s | default applied 2026-12-23 | The desktop's file is km/h, so that two files can be compared. The unrounded splits are kept from this version on. |
| WEB-150.6 | The lap channels file (the desktop's second CSV) | not built | default applied 2026-12-23 | Its floats are written to the last digit, and the WebAssembly core differs from the desktop's build by about 1e-11, so it could not be held byte for byte; it needs a comparison of its own. |
| WEB-150.7 | Corners "Where the time is" does not rank | listed under the ranked ones, dimmed, each with the reason; the one-off sentence and the footnote as on the desktop | default applied 2026-12-23 | The desktop lists every corner. A corner missing without a word looked like one with nothing to gain. |
| WEB-146.1 | Whose rules the developers' reference server runs | the app's own (`localApi.ts`), over a store and accounts of its own; not written a second time | default applied 2026-12-23 | A second copy would have to follow every change of the rules. It tries what lies between a page and a server, and is no second opinion on the rules |
| WEB-146.2 | Who somebody is who opens the reference server for the first time | an account at once, `you`, `you_2`, …, known by a cookie; no password | default applied 2026-12-23 | The contract begins with somebody signed in. Of the reference alone: who may have an account is the owner's (BACKEND.md, question 2) |
| WEB-146.3 | When the reference server takes a clip for given up | 15 minutes without a word of it, or a restart | default applied 2026-12-23 | A guess, not measured: the contract has no sign of life to go by |
| WEB-147.1 | A browser with no video encoder (Firefox on a phone) | the share sheet says "Without its video: this browser cannot make one."; the export and the clip name the browsers that can, Firefox on a computer among them; a sample lap runs on its map and says nothing | default applied 2026-12-23 | The sheet had left the choice out without a word. A sample promises no video there, so nothing is missing. |
| WEB-147.2 | A frame Firefox names long before it is on the screen (4 of 929 measured while playing, 9 or 10 frames early) | passed over by the analysis player when it is four frames or more ahead of the video's own clock | default applied 2026-12-23 | The next frame comes 33 ms later with the right time; following the wrong one moved the marker 0.3 s and could end a pass early. |
| WEB-147.3 | The number Firefox writes into a PNG (`deBG`, made from the picture and that run of the browser) | taken out of a saved or copied picture | default applied 2026-12-23 | Nothing goes into the file but the picture. |
| WEB-151.1 | What is said when a recording cannot be opened, and of a drop of several | the desktop's sentences (`_load_failure_message`, `opened_notice`, `none_opened_message`), with the file's name first where the desktop shows it under the sentence | default applied 2026-12-23 | One wording for one fact in both apps. Which one opens stays the newest (WEB-7), not the first dropped: a browser's drop has no order to go by. |
| WEB-151.2 | A video with no GoPro telemetry, dropped alone | it plays, as since WEB-41, under the desktop's sentence for it and "The video still plays." | default applied 2026-12-23 | The desktop refuses the file; the picture is worth more than an empty page, and the sentence says what to open instead. |
| WEB-151.3 | The line of a drop of several | with the first lap, not after it, and not kept with the recording; at most 12 of the others are looked into, the rest count as other recordings | default applied 2026-12-23 | A line that came later would push the page down. A card can hold sixty recordings: three are named, and the laps do not wait for the others' indexes. |
| WEB-151.4 | A chapter whose bytes stop coming while it is read | left out like a chapter that cannot be opened, the others read again without it; if none is left, the next recording is tried | default applied 2026-12-23 | What is still there opens. The second read happens only then. |
| WEB-152.1 | What a text from somebody else loses | what cannot be seen, what turns the text around it, half characters, marks after the fourth on a letter; a line break is a space; joiners stay where they shape an emoji or a script | default applied 2026-12-23 | Two names that look the same must be the same. Marks and joiners that languages need are kept. |
| WEB-152.2 | A driver from a file who is called "You" | "A friend", whatever their handle | default applied 2026-12-23 | "You" is the reader on every page. |
| WEB-152.3 | The largest poster in a lap file | 2048 points each way; a larger one refuses the file | default applied 2026-12-23 | The app's own are far smaller, and a few hundred KB can hold a picture that takes 256 MB to show. |
| WEB-152.4 | A line that is longer than its lap | refused beyond three times the lap's length and 1 km | default applied 2026-12-23 | GPS noise adds some percent. Every step of the line is worked through, so its length is what it costs. |
| WEB-152.5 | A recording whose tables cannot be true | telemetry larger than the file, or over a day in one chapter: the line for telemetry that could not be read | default applied 2026-12-23 | A camera starts a new chapter long before that. |
| WEB-152.6 | `?social-latency=` | at most 10 s | default applied 2026-12-23 | It is for looking at slow answers, and a link can hold it. |
| WEB-152.7 | The page in another site's frame; the address it was reached from | never shown in one; not passed on | default applied 2026-12-23 | Nothing of ours is embedded anywhere, and a press in a hidden frame could delete a lap. |
| WEB-154.1 | What a shared lap or session shows after the line is moved | the times it was shared with; a lap shared afterwards has the new ones | default applied 2026-12-23 | The desktop shares nothing, so it has no rule. A time that others have seen, liked and raced must not change under them. |
| WEB-154.2 | What the drag asks and says | nothing is asked; a caption at the line and a sentence over the map while timing is provisional, a line of text after an undo or a revert, all in the desktop's words. On a map under 520 px the sentence is read out, not shown | default applied 2026-12-23 | The desktop asks nothing either: an undo is one press away. On a phone the sentence would cover the track. |
| WEB-154.3 | Where undo and revert are | two buttons at the foot of the map, Undo and Revert, there only when they can do something; ⌘Z too. One history of 32 steps for the start line and the sector lines | default applied 2026-12-23 | The desktop has them in its Edit and Track menus, with one history of 32; the page has no menus. |
| WEB-154.4 | How the line is kept | with the recording, in local metres and with the map's origin; never while it leaves no lap, and not for the demo. A new scan shows the laps by the line it finds and re-times them once the scan has finished | default applied 2026-12-23 | The desktop keeps it beside the recording and does not save a line with no lap. Waiting for the store would put off the first lap. |
| WEB-154.5 | A recording kept by an older version whose line is moved | it is re-timed; the IMU's own rows of DATA TRUST (Rotation cross-check, Video sync) are gone until the files are opened again | default applied 2026-12-23 | What those rows need was not kept then, and a row by the old line would be wrong. |
| WEB-154.6 | What of the desktop's line editing is left out | Snap to track (WEB-55.4) and saving the line as a track | default applied 2026-12-23 | Snap is off by default on the desktop. A track of one's own needs a place to name, list and delete it. |
| WEB-154.7 | The handles of a line that is short on the map | they are drawn apart, far enough for a finger, past the line's ends; the line is timed by where it is, not by them | default applied 2026-12-23 | At 360 px both ends of a start line lie under one finger. |
| WEB-154.8 | The keys on an end of the line | as for sector lines (WEB-55.3): 1 m, 5 m with Shift; a run of presses is one step of undo | default applied 2026-12-23 | The desktop's handles are pointer-only. |
| WEB-154.9 | Which lap is shown after the line is moved | the one the video is in, the video not touched; a comparison ends | default applied 2026-12-23 | The desktop keeps the pick at the playhead and leaves a compare on a new timing (`_rebuild_keeping_pick`). |
| WEB-154.10 | Which lap the page follows on a long seek | none until the seek has landed; the first picture of a file opened on the way selects no lap | default applied 2026-12-23 | As on the desktop, where nothing is reported until a chapter switch's seek lands. On a slow machine End left a lap from the middle selected and its clock running. |
| WEB-155.1 | Where a corner's Compare is | on every row of "Where the time is"; a row the desktop greys out can be pressed and says why | default applied 2026-12-23 | A phone has no hover to read a greyed button's reason in. |
| WEB-155.2 | Where "Compare with my typical pass" is | "vs typical", beside Loop and Slow, on the pass being played, from whichever table, cue or key it came; the desktop has it in those tables' right-click menus and in ⌘K | default applied 2026-12-23 | A phone has no right click, and the web has no ⌘K. |
| WEB-155.3 | Where the gap at a pass is read | on the two videos' badges, each lap's own; the desktop has one more between the videos and in the big readout (Δtyp) | default applied 2026-12-23 | The web's comparison has no figure between its videos, and the page no big readout. |
| WEB-155.4 | The long line that names the two passes | two rows over the pictures, all of it when pointed at or tapped; the two passes stand in full under the second video | default applied 2026-12-23 | In full it covers half of a phone's picture. |
| WEB-155.5 | When two videos set off at a pass | once both pictures are at their own start, together; after 4 s with the one that is there | default applied 2026-12-23 | The gap between the pictures is the time gap only if they start as one. |
| WEB-155.10 | Where a reference from another recording is chosen | a "Reference recording" panel at the analysis page's foot: Load reference recording…, the recordings kept in this browser with the desktop's words on why one cannot be used, Compare vs reference recording, Clear reference. The desktop has them in the Coaching menu and the Library | default applied 2026-12-23 | The web has no menu bar, and the Library page has no open recording to lay a reference over. |
| WEB-155.11 | What makes two recordings the same one | any chapter of the same name, size and date, or the same start time, length and fixes | default applied 2026-12-23 | The desktop compares paths, which a browser does not give. |
| WEB-155.12 | Where the two tracks are, for "same place" | the centre of each recording's own local coordinates, read back from 101 of its GPS fixes (their median) | default applied 2026-12-23 | A Session kept in the browser has no loader's track centre. |
| WEB-155.13 | A kept recording whose video is not at hand | still a reference: chart and map come from what is kept, and its files are asked for when Compare is pressed; another file is refused | default applied 2026-12-23 | The Δ and the line need no video. |
| WEB-155.14 | Where the two panes start | pane A stays where it is and pane B goes to the same place on the track; pane A is the selected lap, and another lap picked changes pane A only. The desktop puts both at the start line | default applied 2026-12-23 | The web's comparison of two own laps does the same. |
| WEB-155.15 | A lap picked with "vs" while a reference is loaded | the pair goes first, on the chart, map and in the panes; the reference is back when the pair goes | default applied 2026-12-23 | It is the later and the more particular choice. |
| WEB-155.16 | How long a reference lasts | until Clear, another recording or the page's end; it is neither saved nor added to Recent. A moved start or sector line ends the comparison and keeps the reference, as on the desktop | default applied 2026-12-23 | A friend's file is not the visitor's own recording. |
| WEB-155.17 | What a reference changes | the chart's Δ and dashed lap, the map's thin line and the second pane; the lap table, corners, Stats and export stay against the recording's own best lap, and the panel says so | default applied 2026-12-23 | The lap table's and the corners' Δ against another recording are not built on the web yet. |
| WEB-155.20 | The full screen's key | F, as on the desktop, with the ⤢ button and a double-click; the fastest lap, which had F, is Shift+F; I and G take the readout and the dial off and on | default applied 2026-12-23 | F meant two things in the two apps, and the desktop has no key for the fastest lap. |
| WEB-155.21 | The full screen in a comparison | allowed, with both panes side by side (one over the other on an upright window) and their own Δ badges; the readout and the dial step aside. The desktop refuses it | default applied 2026-12-23 | The web's comparison is in the video's own place, so nothing is lost by enlarging it; a readout of one lap over two videos would not say whose it is. |
| WEB-155.22 | The g dial in full screen | on from the start; G takes it off for the visit. The desktop starts without it | default applied 2026-12-23 | The page's own g-meter is a panel under the video, out of sight in full screen, and G is not a key a visitor would guess. |
| WEB-155.23 | A picture too narrow for the readout and the dial side by side | the dial goes under the readout, and the type shrinks to the window's width; the desktop hides the readout | default applied 2026-12-23 | An upright phone would have had no readout at all. |
| WEB-155.24 | A browser with no full screen for a part of a page, or one that refuses | the video fills the page's window instead, the rest out of reach; where a phone allows it the real full screen turns to landscape | default applied 2026-12-23 | iPhones have the full screen only for the bare video, without the readout, the pass controls or the second pane. |
| WEB-155.25 | Where the ⤢ button is when the bar is short | at the end of the player bar; on the picture in a 701–1000 px window and in a comparison | default applied 2026-12-23 | There the bar's clock already reaches its end. |
| WEB-160.1 | A frame Firefox names too early while a lap's video plays (WEB-147.2) | the clock takes the video's own time, to the nearest frame, until the next one is told of; the analysis player still passes it over | default applied 2026-12-23 | Measured against numbered frames: the video's own time is within a frame of the picture then, where the time of the frame before is two behind. |
| WEB-160.2 | How far ahead of the video's own time a frame is too early | 6.5 frames, on the analysis page too (it was 4) | default applied 2026-12-23 | The early ones were 7 to 10 ahead. A frame that was on the screen was up to 4.6 ahead as play started after a seek, and 6 once on a busy computer. |
| WEB-160.3 | Laps that arrive while "Load more" has the keyboard's focus | they come in above it and the page scrolls by as much, so the button stays where it is; while it has the focus none are asked for but by its press, on Home as in the grids | default applied 2026-12-23 | The next press of Tab or Enter is meant for what is in sight. |
| WEB-160.4 | Where the focus goes when "Load more" is pressed from the keyboard on Home, or goes with the last page | the first lap that came | default applied 2026-12-23 | As the grids do (WEB-149); it had stayed on the button, a page of laps further down. |
| WEB-157.1 | What a backup leaves out | the camera recordings, the telemetry computed from them, the links to their files, the sample content; the laps' videos if the user says so, never their pictures | default applied 2026-12-23 | The computed telemetry is a few MB for each recording and comes back when one is opened. The file says so before it is written. |
| WEB-157.2 | What is not the same here as in the backup | what is here stays; one choice for all of it takes the backup's instead | default applied 2026-12-23 | For most things kept here nothing says when they changed, so which is newer can't be told. A best time is no such case: the quicker one is kept, with the recordings of both. |
| WEB-157.3 | What was deleted after the backup was made | comes back with a restore, and the sheet says so | default applied 2026-12-23 | The store keeps no list of what was deleted, and a restore is mostly wanted for just that. |
| WEB-157.4 | A thing in a backup that can't be read | left out and counted; the rest is restored. A file that is damaged or cut short is refused whole | default applied 2026-12-23 | It may be the only copy. A lap file, which can be asked for again, is refused for one wrong field. |
| WEB-157.5 | When the library suggests to back up | from ten recordings or three shared laps on, in the line beside the two buttons, on that page only; after a backup it gives its date | default applied 2026-12-23 | No dialog and nothing to dismiss. |
| WEB-157.6 | When the browser is asked to keep the storage for good | when a lap is shared (since WEB-123), and when a backup is restored | default applied 2026-12-23 | Firefox asks the user, so it comes with a press that puts something there. |
| WEB-157.7 | Whether a backup is encrypted | no; the sheet says that whoever has the file can read it | default applied 2026-12-23 | A lost password would be a lost backup. |
| WEB-164.1 | What a restore does with what it does not know: a kind of record, a field or a setting of a newer version | it is left out, counted, and said before anything is restored, with the advice to reload first; a record is restored without the field | default applied 2026-12-23 | To refuse the file would keep the user from their laps. What is restored without a field is here already for the next restore, so the advice comes first. |
| WEB-158.1 | How long the files of an earlier version are kept | until a page is opened with no other page of the app open; then this version and the one before it stay | default applied 2026-12-23 | A tab left open over two updates lost its export and its other lazy parts. A version is under 2 MB. |
| WEB-158.2 | A GoPro file whose GPS puts the kart nowhere on the globe | the line for telemetry that could not be read | default applied 2026-12-23 | The file is what is wrong. Asked only after the core refused it, so no good recording is judged by it. |
| WEB-161.1 | Sorting the lap table | by any column's head, up first, again down, blanks last both ways, equal laps left as they were; kept when the laps are cut anew, lost with its S column, and back to lap order on another recording | default applied 2026-12-23 | The desktop's rule (`_KeyboardSortHeader`). It stores no sort either, so none is kept over a reload or in a backup. |
| WEB-161.2 | The heads' keyboard | one Tab stop after the table; ← → Home End walk the heads, Space or Enter sorts | default applied 2026-12-23 | The desktop's header keys. The table stays one stop (WEB-149). |
| WEB-161.3 | ↑ and ↓ in a sorted table | the next lap as the table shows them | default applied 2026-12-23 | As on the desktop. |
| WEB-161.4 | Where the Δbest bar is drawn | under the digits, up to their right edge | default applied 2026-12-23 | The desktop has it beside them; the web's table is about 300 px wide, which would leave the bar 8 px. Its length, break mark and tones are the desktop's. |
| WEB-161.5 | The Δbest cell's text | — on the best lap, not "best"; the digits in the row's ink, the bar in the behind colour | default applied 2026-12-23 | The desktop's cell. The ★ and the row's weight say which lap is the best. Laps level with the best at the printed time have a ★ too, as there. |
| WEB-161.6 | Laps left out | off the table; in a line under it, closed, that opens to each lap's number, time, distance and reason. With no counted lap, the rows stay, struck through | default applied 2026-12-23 | The desktop's strip. A page with no lap at all would show an empty table. |
| WEB-161.7 | A recording kept before the reasons were | its laps left out are listed without a reason until it is opened from its files again | default applied 2026-12-23 | The reason is found by the scan. |
| WEB-161.8 | What is left out of the table | the Dist and Entry columns, the "Show excluded laps" switch, several laps selected at once | default applied 2026-12-23 | PR #1115 ranks the columns low; the open list shows what the switch does. |
| WEB-161.9 | The keys added | ? the shortcut card, G the g-meter, 1 to 5 the panels, PgDn and PgUp on the lap table | default applied 2026-12-23 | A browser leaves them free. The desktop's other key for the card opens the browser's help on Windows. D, I, R, ⌘K and the rest have nothing to act on here, or are WEB-155's. |
| WEB-161.10 | The shortcut card | the desktop's groups, order and words, only the keys the web has; a row is worded anew where the web differs. ? opens it, or the button under Stats; the palette's tick is at its foot | default applied 2026-12-23 | A phone has no button: it has no keys. |
| WEB-161.21 | Where the driver's own marks are | B on the page, a Marks tab at the end of Stats, and the band over the seek bar with the derived ones, his drawn on top; WEB-85.4, WEB-113.20 and WEB-113.22 no longer leave them out | default applied 2026-12-23 | The desktop's Marks page is a tab of the panel beside the laps; Stats is where the web keeps those tables. |
| WEB-161.22 | The seconds a mark is kept in | the chapter's file name and the picture's own seconds into it | default applied 2026-12-23 | The desktop keeps the same pair. The web's bar and video run on the picture's clock (WEB-113.21), so the mark stays on the frame he saw. |
| WEB-161.23 | The order of the Marks table | opens on Time, latest first, as the desktop's does; a header sorts and turns round; Lap sorts by number, marks in no lap last | default applied 2026-12-23 | The desktop sorts its laps as text, 10 before 4. |
| WEB-161.24 | Where they are stored | in the recording's own record in this browser, in the desktop's fields, each change one transaction by the mark's id; carried over a new scan; forgetting the recording takes them with it | default applied 2026-12-23 | Two tabs lose nothing of one another's, and with the same fields the two could exchange them later. |
| WEB-161.25 | The same files opened with other chapters | the marks of every record that shares a chapter file are listed; one whose chapter is not open says so and is not on the bar; a change goes to the record that holds the mark | default applied 2026-12-23 | The desktop files its marks by recording, so a chapter opened alone shows them all. |
| WEB-161.26 | Who sees them | nobody: not on the Session, so not in a shared lap or session, a lap file or a report; the page says so | default applied 2026-12-23 | They are notes to himself. The edge case looks for their text in everything that is shared. |
| WEB-161.27 | Deleting a mark | no question; Undo delete brings back the last one while the recording is open | default applied 2026-12-23 | The desktop backs its file up first; the web has no file. |
| WEB-161.28 | A mark this browser could not store | it stays on the page, and the message says that it is gone when the page is closed; on the demo marks are in memory only | default applied 2026-12-23 | He has written it, so it is not thrown away; the desktop's demo saves nothing either. |
| WEB-161.29 | What is left out | the picker of the two colours of the derived marks (as on the desktop); exporting or importing marks | default applied 2026-12-23 | The web's Stats tabs have no number keys. The desktop has no export of its marks either. |
| WEB-161.11 | The colour-blind palette (supersedes WEB-59.5 and WEB-61.5's reason: there is a switch now) | the desktop's (`theme._PALETTES["colorblind"]`): blue ahead, orange behind, off-white between, a cyan session-best sector. The hue words under CORNERS BY LAP follow it | default applied 2026-12-23 | `fixtures/palette.json`, read from the desktop's own accessors, holds both palettes in `npm run check`. |
| WEB-161.12 | What the palette colours | the map's line and key, the chart's Δ, the tables, the GPS strip and the marks band, the Stats charts, the lap pages' map and chart, the lap card and lap strip, the HTML report, and the Δ burned into a clip | default applied 2026-12-23 | These are the surfaces the desktop's palette reaches. Hues that name a thing (a lap, a corner, the cursor) do not change. |
| WEB-161.13 | Where it is chosen | a tick, "Colour-blind-safe cues", beside the units on Me and at the foot of Stats | default applied 2026-12-23 | The desktop has it in its View menu; the page has no menus. Both places are loaded after the first picture. |
| WEB-161.14 | How it is kept | in this browser, for every recording; read before anything is drawn. Off until ticked | default applied 2026-12-23 | As the units are kept (WEB-105). |
| WEB-161.15 | The green and red when it is off | the web's own vivid pair stays (#26e07a, #ff4d4d); in the colour-blind palette the page has the desktop's hues exactly | default applied 2026-12-23 | Nobody who leaves it off sees a change. |
| WEB-161.16 | Clips burned in the colour-blind palette | the desktop's vivid export pair (#2E90FF, #FF9A1F) | default applied 2026-12-23 | `export_video.export_semantic_pair`: the figures lie over footage. |
| WEB-161.17 | The report on paper | its print colours stay as they are in both palettes | default applied 2026-12-23 | The desktop's print tokens are fixed too (`export_data`). |
| WEB-161.18 | A verdict in DATA TRUST | a caution has the palette's middle hue and ⚠, a bad one the behind hue and ×, in both palettes | default applied 2026-12-23 | As on the desktop (`theme.VERDICT_MARK`). Both were red without a mark, so the hue alone told nothing. |
| WEB-162.1 | A recording opened without one of its chapters | it is timed on its own line; the start/finish line and sector lines of the whole recording wait in its record, until lines are placed on the shorter one | default applied 2026-12-23 | The lines are in metres from the first fix, so they do not fit another set of chapters; until now they were written over with the wrong frame, and lost. |
| WEB-162.2 | "Try again" on the video of a shared lap whose start/finish line was moved since | no video is made; a line says to put the line back, then try again | default applied 2026-12-23 | The same lap number is another piece of the film by then. The lap that was shared keeps its time and trace. |
| WEB-162.3 | The share sheet, and a video being made, while the laps are cut anew | both keep the laps as they were when they were started | default applied 2026-12-23 | One cut's lap time with another's trace was refused as no telemetry. |
| WEB-162.4 | Signs nobody sees in a name that is typed | taken out of names, captions, bios, clubs and challenges as they are from a lap file (WEB-152); a name of nothing else is no name | default applied 2026-12-23 | An invisible track or driver name is a link nobody can see. Names kept before are left as they are. |
| WEB-163.1 | How the edge suite's parts are filled on GitHub's runner | by that runner's own seconds for the slowest cases (`edge-times-linux.json`), a Mac's for the rest; still three parts | default applied 2026-12-23 | With no video chip `card-clip` takes 250 s there and 40 on a Mac: dealt by the Mac's seconds, its part was the longest every time. A fourth part would build and install once more for a minute saved. |
| WEB-163.2 | A case held to a time on a busy machine | three tries at most, and the best one is held to it | default applied 2026-12-23 | A page that is slow by itself is slow each time, a machine that is busy is not. The limits are what they were. |
| WEB-165.1 | An older tab that holds the store during its upgrade | the new page waits, says after 2.5 s to close the other tab, and goes on by itself; it keeps nothing anywhere else meanwhile | default applied 2026-12-23 | An empty library would look as if everything were lost. |
| WEB-165.2 | A shared lap whose trace is gone | left out of every list, with one line in the console; its record stays in the store | default applied 2026-12-23 | A lap without a line has nothing to draw or compare, and one damaged record must not hide the others. |
| WEB-165.3 | The kept best after the laps are cut anew | what the laps say now, also when that is slower or no clean lap; with none, the best of the other recordings stands | default applied 2026-12-23 | The desktop's rule (`library.upsert`). |
| WEB-165.4 | Some chapters of a recording opened alone | they do not displace the best that all of its chapters measured | default applied 2026-12-23 | The desktop's rule (`library._keeps`). Kept bests from before this change do not know their files, so there the last opened counts, as before. |
| WEB-165.5 | A best lap of provisional timing | muted, with "provisional" beside it in Recent and the library; no star and a line in the share sheet; a tag on a picture; never "best here". Sharing stays allowed | default applied 2026-12-23 | The desktop marks it the same way but refuses its share card. A lap already shared does not say it: the post has no such field. |
| WEB-171.1 | What a reference from another recording changes (after WEB-155.17) | also Stats ▸ Lap corners (Δref and its Δapex) and the full screen's Δref. The Laps table's Δbest and bars, the rest of Stats and Where the time is stay against the recording's own best lap; the Laps table and the panel say so | default applied 2026-12-23 | Read off the desktop and held there by `dump_cross.py`: its Laps table, Stats and coaching are the same with and without a reference. |
| WEB-171.2 | The words over pane B on a lap other than the reference's best | "the Δ chart and the corners' Δ still compare against lap N"; the desktop says "the Δ charts and lap table" | default applied 2026-12-23 | Its lap table does not compare against the reference; its Corners view does. |
| WEB-171.3 | Where the gap between two compared laps is read (after WEB-155.3) | in a row between the two videos: under both side by side, between them stacked. At a pass it is the desktop's big readout too: "Δtyp" or "Δbest", then "since C4 entry". The two badges stay | default applied 2026-12-23 | The page has no big readout outside full screen, and one figure in the middle serves for both. |
| WEB-171.4 | The gap when pane B shows another lap than the reference's best | the row is empty and keeps its place | default applied 2026-12-23 | The desktop hides it; a row that comes and goes would move the pictures. |
| WEB-171.5 | "vs ideal" in full screen | a button in the readout, on at first, for the visit; where there is no ideal lap it is greyed and its hover says why. No key | default applied 2026-12-23 | The desktop's chip has no key either. The other of the two gaps, which its hover names there, is one press away. |
| WEB-171.6 | The second video's g | a second circle under the first in the g-meter panel, for a lap of the same recording too, while the panel is open | default applied 2026-12-23 | The desktop has a dial on each video whenever its g-meter is on. |
| WEB-171.7 | When what gets the keyboard's focus is scrolled to (WEB-149) | when a key that moves the focus put it there, or the page's own search for a lost place; not when a page puts it somewhere and asks for no scroll | default applied 2026-12-23 | A list come back to was moved from where it had been left. |
| WEB-171.8 | The chart against a lap of another recording (after WEB-168.2) | shaded where the lap is quicker or slower than it, as against a lap of one's own; none of its brake points are marked | default applied 2026-12-23 | The desktop shades that pair and marks only its own laps' brake points on the chart. |
| WEB-172.1 | The day, tyres and note of a recording | the desktop's session record: its fields, ranges and words, kept in the recording's own record; a blank form is no record | default applied 2026-12-23 | `studio/session_record.py`. The next form starts with the kart and tyres of the record written last, never the weather, the kart number, pressures or notes. |
| WEB-172.2 | The session record and sharing | the sheet starts with its conditions, in sight; Mixed is none of Dry, Damp and Wet, so the sheet then starts as before; tyres and note are shown there as not shared, and go into the caption only by a press | default applied 2026-12-23 | It is private, and what is shared is what was seen. |
| WEB-172.3 | The store's version | 4: no record is rewritten, but a tab of an older build writes no more | default applied 2026-12-23 | Such a tab would drop a hand-typed record when it opens the recording again. |
| WEB-172.4 | The ideal lap in the library | the one the recording's own page shows; a dash where there is none or it is the best lap itself; none for a recording whose computed laps are no longer kept | default applied 2026-12-23 | Nothing is counted anew, so the two pages cannot differ. The desktop's version stamp on ideals is not taken over. |
| WEB-172.5 | What counts in the chart and as "best here" | the desktop's rules: not provisional, estimated, or best with a dropout; the chart also wants a date by the GPS clock; a track driven both ways round has a chart for each | default applied 2026-12-23 | `library.is_trustworthy`, `pb_heats`, `pb_steps`. The web draws both ways at once, for no row is selected there. A record of an older build whose laps are no longer kept counts as before. |
| WEB-172.6 | A saved track with the name of a circuit elsewhere | refused, with another name asked for; at the same place it replaces the older one | default applied 2026-12-23 | The desktop asks and then overwrites without a way back; a second name loses nothing. |
| WEB-172.7 | A deleted saved track | at once, with Undo; its recordings keep times, name and best, also when their files are read again | default applied 2026-12-23 | The desktop asks first and keeps a copy; the web has Undo everywhere else. |
| WEB-172.8 | Some chapters opened alone | they leave the fuller row, its laps and lines as they are; a line moved then is WEB-179.1's, a note or mark goes to the fuller row. All of them opened later take the partial row's place, with its name, note and marks. Two parts of which neither holds the other stay two rows | default applied 2026-12-23 | The desktop's `library._keeps`, but for the last: it keeps one of the two, by chapters and laps, and the other's note would go. |
| WEB-168.1 | Whose brake points show | the selected lap's, and the other lap's only in a comparison (★, hollow on the map); never the fastest lap's by itself | default applied 2026-12-23 | The desktop's rule (`CentralView._refresh_driving_channels`): the curve it always draws behind is not a selected lap. |
| WEB-168.2 | Where gain and loss are shaded | between the two speed curves, as on the desktop, not on the Δ strip, which has its own sign colours; no shading against a lap of another recording | default applied 2026-12-23 | The desktop's gate (1.75 km/h, and the Δ's own direction agreeing). A loaded reference has no odometer grid shared with this recording's laps here yet. |
| WEB-168.3 | "Ideal lap" | off until it is pressed, forgotten on a reload; hidden in a comparison and beside a loaded reference; dead with its reason where the line would say nothing | default applied 2026-12-23 | The desktop's button and reasons. In a comparison the strip is the pair's Δ, which the ideal has no place on. |
| WEB-168.4 | The fastest lap alone | its strip is the Δ to the ideal lap and N walks that gap; where the ideal is that very lap, N still says to pick another (replaces the last clause of WEB-113.6) | default applied 2026-12-23 | The desktop's rule. |
| WEB-168.5 | Where the key of the marks goes | the row over the chart in full words, else in short ones, else on a plate in the corner of the plot that covers least of the curves | default applied 2026-12-23 | A phone's row has no room beside "Braking / Coasting". |
| WEB-169.1 | The wheel over the speed chart | plain, it is the page's; with Ctrl or ⌘ (what a trackpad's pinch sends) it zooms about the pointer; sideways, or with Shift, it moves a zoomed chart | default applied 2026-12-23 | The desktop zooms on a plain wheel; on a page that would trap a scroll passing over the chart, as WEB-85.5 says of the seek bar. |
| WEB-169.2 | A finger on the speed chart | one scrubs, as before; two zoom and move it. The first finger's scrub waits until it moves 6 px or lifts | default applied 2026-12-23 | Otherwise each pinch would first throw the video to where the first finger fell. |
| WEB-169.3 | How far in, and the ways back | no closer than 20 m, never past the lap's ends; back by Whole lap, 0, Esc, or selecting another lap | default applied 2026-12-23 | The desktop refits its charts on a new selection. Its zoom has no floor; under 20 m the chart is a few fixes. |
| WEB-169.4 | The chart zoomed by hand while a pass plays | the hand wins: the pass's zoom ends on the map too, the pass, its Loop and Slow go on; the next pass played frames the chart again | default applied 2026-12-23 | The desktop's rule (`PlotsView._take_held_frame`). |
| WEB-169.5 | How laps are laid over each other | a tick in each row, ⌘ or Ctrl+click, Shift+↑ ↓. Ticks stay when another lap is selected and end with the recording or when its laps are cut anew | default applied 2026-12-23 | The desktop's plain click replaces the selection. Here a click also plays the lap, so the ticks would be lost at each one. |
| WEB-169.6 | The laps past the sixth | the selected lap always stays, with the fastest of the others; the line under the chart says which are shown | default applied 2026-12-23 | The desktop keeps the six fastest. Here the video and the clock are the selected lap's, so it cannot leave the chart. |
| WEB-169.7 | The colours of the laps laid over | the desktop's five and its dashes, in lap order; the selected lap in the page's own accent (#FFB21E, the desktop's is #F5A623) | default applied 2026-12-23 | The selected lap has that colour everywhere else on the page. |
| WEB-169.8 | Several laps while two are compared | only the pair is drawn, the ticks are kept and disabled | default applied 2026-12-23 | The desktop pins the pair too. |
| WEB-169.9 | The map with several laps | draws the selected lap, and the reference when two are compared, as before | default applied 2026-12-23 | The coloured line is one lap's; six on top of each other hide it on a phone. Left out, not refused. |
| WEB-169.10 | The datum on another lap | stays at its share of the lap, until D is pressed again | default applied 2026-12-23 | The desktop holds it as a place on the shared distance axis, which is the same share. |
| WEB-169.11 | Whose brake points and shading, with several laps | every lap's brake points, each on its own curve in its colour and shape (▼ ★ ■ ◆ ▲ ⬟); the shading only when exactly one lap is laid over: between it and the selected one. With more laps there is none. The map keeps the selected lap's | default applied 2026-12-23 | The desktop's rules (`_refresh_driving_channels`, `PlotsView.gain_pair`). The key shows each shape in its lap's colour, and a hover names the lap. |
| WEB-169.12 | The marks, the shading and the ideal line on a zoomed chart | they keep their metres on the track and end at the plot's edges; nothing of them is computed again for a zoom or a move. Beside other laps the fastest lap is the level line, not read against the ideal, and "Ideal lap" can then be laid over it | default applied 2026-12-23 | The desktop's rule: with a second lap selected its strip is the Δ to the best. |
| WEB-175.1 | A shared lap here without its trace, restored from a backup that has it | its trace and telemetry come back; caption, audience and the rest stay as they are here, unless the backup's are asked for | default applied 2026-12-23 | A backup must not show a lap to more people than its driver shows it to now. |
| WEB-175.2 | The full screen when the page's address changes | it is left, and the page gone to keeps its own place and focus | default applied 2026-12-23 | The page gone to was behind it and could not be reached. |
| WEB-170.1 | The Δ bar and the g-meter in an export (WEB-4 had left them out) | two options, off until ticked, kept in this browser; the overlay without them looks as it did | default applied 2026-12-23 | WEB-4 is a default applied, not a ruling. Drawn as the desktop's Broadcast bar and export dial. |
| WEB-170.2 | Where the Δ bar sits | top centre as on the desktop; under the lap strip, as wide as the picture leaves, where the strip is in the way (tall and 4:3 pictures) | default applied 2026-12-23 | The web keeps the Classic strip top left, which the desktop's bar never meets. |
| WEB-170.3 | The scope an export opens on | the pass while one is studied, else the last one picked; the pass is never remembered | default applied 2026-12-23 | The desktop's rule. |
| WEB-170.4 | All laps, where the browser can write to a folder | one folder asked for, a file per counted lap; a name already there gets "(2)", nothing is overwritten | default applied 2026-12-23 | The desktop asks before it replaces; a page cannot ask for each file in the middle of a batch. |
| WEB-170.5 | Cancel during all laps | the unfinished file goes, the laps already whole stay, and the page says how many | default applied 2026-12-23 | The desktop's rule. A single export that is cancelled leaves nothing. |
| WEB-170.6 | An export where the browser has no save dialog | written to the browser's private storage, handed over as a download, cleared at a later export or look at the choices once 15 minutes old; memory only where there is no such storage | default applied 2026-12-23 | A whole recording is many GB; the browser copies a download out of it at its own pace. |
| WEB-170.7 | What to expect of an export, before it starts | length, size at 15 Mbit/s plus sound, and time at this visit's last measured speed, else at 3x real time | default applied 2026-12-23 | 3x is below every speed measured (3.4 to 6.8 on laptops): a first guess should not be short. |
| WEB-170.8 | The comparison video beside a comparison at one pass | "This pass" offered first, never remembered; both whole laps the other choice | default applied 2026-12-23 | The desktop's rule. |
| WEB-170.9 | The lap channels file against the desktop's (WEB-150.6 had left it out) | the same header, rows and text; each number within a stated tolerance: 1e-9 s, degrees and m/s, 1e-6 m, g and video seconds | default applied 2026-12-23 | The two cores differ in the last bits, so the bytes cannot be equal. Measured: 1e-7 m at most. |
| WEB-170.10 | Two numbers in the overlay that is already there | the clock runs on the clock the lap was timed on, and the Δ across a hole in the GPS is worked out inside it | default applied 2026-12-23 | About 1 ms a lap, and up to 0.96 s inside a 24 s hole: the desktop's answers. The look is unchanged. |
| WEB-180.1 | The file a long export makes | an ordinary MP4 with its index in front, as before; its index is written by the page's own code from the fragments mediabunny writes, so nothing is kept per frame but a few bytes. Clips held in memory, and copies whose sound is not AAC, stay mediabunny's own | default applied 2026-12-23 | A fragmented MP4 would need no code and no memory, but many editors refuse one. Held to mediabunny's ordinary file, packet for packet. |
| WEB-180.2 | The room runs out part way through an export | one line, the same for a disk that is full, taken out or too small for the file (Chrome does not always say which), and the unfinished file is removed; of a folder of laps the whole ones stay (WEB-170.5) | default applied 2026-12-23 | A part of a video does not open. |
| WEB-180.3 | Too little room, before it starts | said beside the size, never refused: the browser's own storage by its figure; for a place picked by hand, from 2 GB on, that the browser cannot see its room | default applied 2026-12-23 | No browser tells a page how full a disk is, the size is an estimate, and Chrome's figure for its own storage can be above what the disk has. |
| WEB-173.1 | Who may change and close a club or a challenge | whoever made it, and nobody else; also after leaving the club. No taking over, no putting out | default applied 2026-12-23 | The least that lets a typing error be mended. Roles and invitations stay undecided (WEB-126.1, BACKEND.md). |
| WEB-173.2 | What of a challenge may change once others are in it | its name; nothing once it has ended. Until then all of it but its club | default applied 2026-12-23 | What others drove for is theirs too. Ending it early keeps its result; only one nobody else is in is deleted. |
| WEB-173.3 | Closing a club others are in | it goes for everyone at a second press, with its challenges; the laps stay | default applied 2026-12-23 | There is nobody else it could be left to. Its page says so before the second press. |
| WEB-173.4 | What hiding a club or a challenge does | off one's own lists and Activity, a club with its challenges; its page still opens, and nobody is told | default applied 2026-12-23 | As a muted driver (WEB-111): out of the way, not out of reach. |
| WEB-173.5 | How one's own lap is told among the others' | "You ·" before the handle; "You" for the name in tiles and in rows of records | default applied 2026-12-23 | A tag more on every card, or a colour alone, would cost the row its height or say nothing to a screen reader. |
| WEB-173.6 | The class a track's leaderboard opens on | the class of my lap there; "All" is a choice, `class=all` in the address | default applied 2026-12-23 | A rental kart's place among gearbox karts says nothing. Without a lap there it is everyone, as before. |
| WEB-173.7 | Explore's busiest tracks | taken out; the drivers to follow stand right after the records | default applied 2026-12-23 | The Tracks page lists the same tracks. On a phone the drivers were the last thing on a page of 4,760 px. |
| WEB-178.1 | Home on a phone (WEB-102.1, .3 and WEB-136 there) | under 481 px the band is its title, two buttons and the line on privacy; one Recent session, then it scrolls; the lap records are on Explore; the search is a glass that opens over its row | default applied 2026-12-23 | The first lap started at 793 px of a 844 px screen; now at 396, with its time in sight. The files are still one press away, a drop still lands anywhere. The slogan and "or choose a folder" are on `#/analyse`. |
| WEB-178.2 | Learn, with no lap of the reader's at the track | beside the record of its class; on the record itself, beside the next driver's best; named as theirs, in the track's order | default applied 2026-12-23 | One lap alone gives figures and nothing to hold them to. "Biggest loss first" would be somebody else's losses. |
| WEB-178.3 | Compare with my lap, with no lap to compare | not there, on the lap's page and in Watch | default applied 2026-12-23 | Replaces the dimmed button that said why at a press (WEB-123): most readers of a first visit had it on every lap. |
| WEB-178.4 | Following from a lap's page | Follow beside its driver's name; it stays there as Following | default applied 2026-12-23 | One read more with the page (`user(handle)`), at the same time as the others. |
| WEB-178.5 | A lap's actions by weight | Learn (Notes by corner on one's own) is the button, a comparison beside it; the analysis, the session, like, save, goal and "⋯" are quieter, and on a phone save and goal are their icons | default applied 2026-12-23 | Seven links of one weight in two rows said nothing of what the page is for. |
| WEB-178.6 | What "More" on one's own lap holds | three rows: Edit and who sees it; picture, clip, file; Delete. Save to study only where it was saved already | default applied 2026-12-23 | A lap of one's own is on Me; saving it kept a second list of it. |
| WEB-178.7 | "Beat this lap" on one's own row | not in a leaderboard, a club or a challenge either; a goal set there before can be dropped | default applied 2026-12-23 | WEB-145.3 for the lists. |
| WEB-178.8 | Me's settings | one tab, Settings, in Privacy's place and at its address `#/me?privacy`: units, colours, installing, signing out, then who sees what | default applied 2026-12-23 | Replaces WEB-145.2's fold in the header. Links and a kept address still lead there. |
| WEB-178.9 | "Whose lap to learn from" with nobody to name; a club's finished rounds | no panel; folded under "3 finished" | default applied 2026-12-23 | Both took the place of what there is to do. |
| WEB-179.1 | A start/finish or sector line set while some chapters of a recording are open | it is the recording's: kept as a place on the Earth, and put on at the next opening of any of its chapters, the last one set winning; the library's row changes at the next opening of the whole | default applied 2026-12-23 | The desktop's one `.pacer.json` a recording (`studio/sidecar.py`). One that leaves no lap is refused and said, as there. A start line nobody moved is not carried, where the desktop does: a chapter's guess must not replace a confirmed line. |
| WEB-179.2 | The ideal lap of a recording an older build let go of | the row says "ideal: open it once" | default applied 2026-12-23 | From now on it is kept with the row. It cannot be had again without the files. |
| WEB-179.3 | The chart's second line | the day of the best and how the last day compares; the desktop's whole line on hover | default applied 2026-12-23 | On a phone the two lines said track, count and best twice. |
| WEB-184.1 | A session record changed in another tab while the form is open | the first press of Save or Delete writes nothing and says what the other tab wrote; the next one goes ahead | default applied 2026-12-23 | What was typed stays in the form. The desktop has one window. |
| WEB-184.2 | Chapters with a record each, then all of them opened together | the first one's fields, and every note, one after the other | default applied 2026-12-23 | Adds to WEB-172.8, where the first record was kept whole and the others' notes went. Two weathers or tyres cannot both stand in one record. |
| WEB-184.3 | A new track under the name of a deleted one | refused where a recording of that name lies elsewhere, as far as its row knows its place | default applied 2026-12-23 | Else its best would be judged against another circuit's. The desktop looks only at the saved tracks. A row without a place of its own is not noticed. |
| WEB-184.4 | A saved track here whose lines are not the backup's | it is one more thing that differs: what is here stays unless the backup's is asked for | default applied 2026-12-23 | As the lines of a recording. It was passed over unsaid. |
| WEB-187.1 | Files a driver may pass on that hold a place on the Earth | said in sight, before they are made: on the lap channels CSV's own button, and in the backup sheet, with the file names and the session records | default applied 2026-12-23 | A hover is not seen on a phone. The other files (a shared lap, a picture, a clip, the report, the lap times) hold none. |
| WEB-187.2 | A deleted track's name where the library does not say where it was | refused, but for a recording that goes by it itself | default applied 2026-12-23 | Adds to WEB-184.3. The place is a row's own or, without one, its kept telemetry's; where neither is there, two circuits could share one best. |
| WEB-187.3 | A track renamed in another tab | the recording open here takes the new name when its best is next worked out | default applied 2026-12-23 | Until then its page shows the old one; nothing is written under that. |
| WEB-187.4 | Laps of the demo shared before a lap said so (WEB-181) | told by the record of what they were shared from, and shown and counted as the demo's; nothing is rewritten | default applied 2026-12-23 | They stood as records and bests. A lap out of a file made then has no such record, but such laps rank nowhere anyway. |
| WEB-176.1 | The demo's video | a 2.3 MB file made by a script, not made in the browser | default applied 2026-12-23 | Not every browser can encode H.264, and drawing the laps would take the visitor's machine longer than the download. |
| WEB-176.2 | What is in it | one lap's pictures under every lap's times; 1280x720, no sound, marked "Synthetic demo: drawn, not filmed" | default applied 2026-12-23 | The simulated kart keeps to one line, so a place on the track has one picture, and the file's index names it once per lap. Each lap drawn on its own was 9 to 17 MB. |
| WEB-176.3 | Until the video is there, or where there is none to be had | the drawn view as before, saying that the video is loading or that there is none | default applied 2026-12-23 | The first lap waits for nothing. |
| WEB-176.4 | When the video takes over | at a quiet moment: not while a pass plays, in full screen, or with a field in use. Lap, place, speed, play and focus carry over | default applied 2026-12-23 | The change would take those away. |
| WEB-176.5 | The demo's video without a connection | not kept by the service worker; the demo then has its drawn view | default applied 2026-12-23 | 2.3 MB for everybody who only opens the page. |
| WEB-176.6 | A lap of another recording beside the demo's | not offered in the demo, as before | default applied 2026-12-23 | Its track is made up: no recording is from there. |
| WEB-176.7 | The key for the commands | ⌘K on a Mac, Ctrl+K elsewhere, over the analysis page alone; a sheet or a social page leaves it to the browser, and in full screen it does nothing | default applied 2026-12-23 | The desktop's key. Ctrl+K on a Mac deletes to the end of a field. |
| WEB-176.8 | What the commands list | the shortcut card's rows, the buttons the page shows now and the quickest passes; one that is off is greyed with its reason. The desktop's ranking | default applied 2026-12-23 | No second list to keep in step. |
| WEB-176.9 | Finding the commands without the key | a "Commands" button beside "Keyboard shortcuts" | default applied 2026-12-23 | A phone has no ⌘K. |
| WEB-176.10 | The lap race (R) | not built in this package | default applied 2026-12-23 | Left out for time. |
| WEB-182.1 | Esc in the mark editor while the video is on the browser's full screen, in WebKit and Firefox | that Esc ends the full screen, the editor stays open with what was typed, and the next Esc closes it | default applied 2026-12-23 | The browser keeps the key for itself and the page is not told. In Chrome's headless build the page gets it first (WEB-175). |
| WEB-182.2 | A question asked twice in place ("Block … for sure?", "Close it for everyone, for good?"), in Safari | dropped by a press anywhere else, as in the other browsers | default applied 2026-12-23 | Safari gives a pressed button no focus, so the question stayed armed until the page was left. |
| WEB-182.3 | Which phones keep the video at the top (WEB-183.1, WEB-188.1) | those whose screen is 600 px high or more, whatever the browser's bars leave of it; a window under 500 px does not | default applied 2026-12-23 | It went by the window's height, 600 px: a small phone's window (iPhone SE) passes that as the bars go, and the video would come or go in the middle of a scroll. |
| WEB-174.1 | When a new version of the web app takes over | after a second in which the open page asked for nothing, looked for at most 10 times | default applied 2026-12-23 | Changed under a page that was loading, Chrome held its requests for about 39 s, and the page's later ones went past the service worker. |
| WEB-174.2 | The first pictures of a lighter copy that comes in the middle of a pass | not told as the video's position until they reach the place it was at | default applied 2026-12-23 | They are of the file's start: a pass took them for a seek, ended, and the videos played on. |
| WEB-174.3 | One picture more after a pass has stopped at its end | the pass is at its end still, and ▶ plays it again | default applied 2026-12-23 | Nobody moved the video: a slow machine shows the last picture late. A seek, a step or a scrub leaves the end as before. |
| WEB-174.4 | When the versions no open page needs are deleted | as the only page open is opened or reloaded: at once, or at a second look 2 s later | default applied 2026-12-23 | The page a reload replaces still counts as open at the first look, so whoever only reloaded kept every version. |
| WEB-181.1 | A shared lap of the demo | it carries `demo`, says "Demo" wherever it is shown, and takes no record, honour, place, best, goal, progress or lap to learn from; it stays among one's own laps and on Home | default applied 2026-12-23 | Nobody drove it: before, sharing one was told as a "New record". |
| WEB-181.2 | The demo's tag in a picture and a vertical clip | "Synthetic demo" cannot be left out of them, and the film's own mark is not relied on | default applied 2026-12-23 | The film's mark is as wide as a vertical clip's crop, lies under its shade and is about 6 px high on a phone's card. |
| WEB-181.3 | Sound of the demo's clip | not offered | default applied 2026-12-23 | Its film has none (WEB-176.2). |
| WEB-181.4 | Where the race's card goes | docked under the map, inside its place, which keeps its size; the desktop floats it over the map | default applied 2026-12-23 | At the page's sizes a card over the map covers the laps it tells of. |
| WEB-181.5 | A click on a lap during a race | picks that lap out in the race, against the best one; it does not play it | default applied 2026-12-23 | The race stays on the map. The video played by its own button ends the race, as do a comparison, another recording and leaving the page. |
| WEB-181.6 | Follow (⇧R), the map zooming with the field | not built | default applied 2026-12-23 | Left out for time. |
| WEB-181.7 | The race without a keyboard | one "Lap race" button beside "Keyboard shortcuts", the only one of them a phone shows | default applied 2026-12-23 | A phone has no R. |
| WEB-181.8 | The demo in a tab left open over a deploy | its laps come from the version kept, like every file of that build; its film is not kept (WEB-176.5) and the drawn view says so | default applied 2026-12-23 | As without a connection. |
| WEB-183.1 | The video on a phone | keeps to the top of the screen over the map, the chart and the laps; under the laps only once a row there has moved it, until a panel or tab is opened. Two pictures scroll with the page, and Compare at a corner goes to them; none stays in a window under 600 px high | default applied 2026-12-23 | All of those move it, and a lap pressed in the table played 1,000 px above it. It takes 258 px of 844. |
| WEB-183.2 | The top of the analysis on a phone | one line each for the place, the lap, "Gap to 2nd" with "Laps", and the export with "More"; the demo's tag is "Demo", and a recording's file name goes where "(provisional timing)" needs the room | default applied 2026-12-23 | The video started at 384 px, now at 264. The film says itself that it is synthetic; the name is in the session record and the library. |
| WEB-183.3 | An export's second line on a phone | inside the bar while it runs | default applied 2026-12-23 | The strip keeps one height in every state but an error's. |
| WEB-183.4 | Stats' tabs and buttons on a phone | one row each, moved sideways, the open tab in the middle | default applied 2026-12-23 | Nine rows of them stood above the first figure. |
| WEB-183.5 | What cannot be pressed, on a phone | Reset sectors and "Compare" at a corner are not shown while they are off | default applied 2026-12-23 | One lay on the track, the other narrowed the sentence that says why. As WEB-178.3. |
| WEB-183.6 | The figures under the chart on a phone | without the lap, "window whole lap" and the figure's name, which the table and the choice under them say | default applied 2026-12-23 | The line became two as the cursor came, and the table moved 18 px under the finger. |
| WEB-183.7 | The commands on a phone (after WEB-176.9) | the button is there, after the last panel, without the key | default applied 2026-12-23 | It had been hidden with the shortcut card's. |
| WEB-185.1 | A lap clicked, or Space, before the video player has loaded | it plays once the player is there, if that lap is the one selected still | default applied 2026-12-23 | The press was lost: the lap was selected and stood still. A lap picked by a key since is only shown, as ever. |
| WEB-185.2 | A sheet whose part of the app arrives after its page was left | it does not open | default applied 2026-12-23 | It opened over the next page, about something no longer in sight. The button is where it was, and its part is there by then. |
| WEB-185.3 | Keys between ⌘K and the command box | typed into the box when it comes; Return waits for the list, Esc calls it off | default applied 2026-12-23 | They went to the page, where G and 1–5 open panels. In another field or on another page the keys are left alone. |
| WEB-185.4 | An export pressed so long before its part came that the browser no longer allows a save dialog | "It is ready now — press it again." | default applied 2026-12-23 | The browser takes a press for about 5 s; its own refusal was shown word for word. |
| WEB-186.1 | The laps laid over the selected one, on the map (WEB-169.9 had left them out) | drawn under the selected lap's line, thin, in the chart's colours and dashes; none while two laps are compared | default applied 2026-12-23 | The desktop's map does not draw them: it has the current lap and the best one. On the whole track they lie on each other; zoomed in, they come apart. |
| WEB-186.2 | The hands on the map | Ctrl or ⌘ with the wheel and two fingers zoom; a drag, a sideways wheel and two fingers move it while it is zoomed; one finger and a plain wheel are the page's | default applied 2026-12-23 | The chart's rules (WEB-169.1, .2). The desktop zooms on a plain wheel, which would trap a page's scroll. |
| WEB-186.3 | How far in, and the ways back | no closer than 20 m, never past the whole track; back by a double-click, 0 or Esc on the map, or "Whole track", which is there only while it is zoomed | default applied 2026-12-23 | The chart's floor (WEB-169.3); the desktop's Fit is shown only then too. |
| WEB-186.4 | The map's view and a pass, Follow or another lap | another lap leaves it; a pass and Follow put it aside and give it back; a hand on the map during a pass ends the pass's zoom, on the chart too | default applied 2026-12-23 | The desktop's rules (`_on_manual_range`, `passZoomTaken`, `set_race_follow`). |
| WEB-186.5 | Follow (⇧R), which WEB-181.6 had left out | a button on the race's card and ⇧R, remembered in this browser and in a backup; the track and its corners are drawn by the race, without brake points and sector lines | default applied 2026-12-23 | The desktop's camera, number for number. Redrawing the whole map at every frame would show little more. |
| WEB-186.6 | An export's size before it starts | 15.7 Mbit/s, sound included; the demo 8.1; "at most" where the recording's own file is under 5 Mbit/s; after an export of a recording, what that one came to | default applied 2026-12-23 | Measured: every camera-like 1080p film filled the rate it was given, only flat pictures stayed below. Without an export nobody knows how much below. |
| WEB-188.1 | How much of a short phone the video that stays may take (after WEB-183.1) | with the dock, two fifths of the window: 211 px of 659, 258 of 844. The picture gives way as the page is scrolled, the controls keep their size | default applied 2026-12-23 | A smaller whole picture says more than a cropped one, and a finger still finds the buttons. |
| WEB-188.2 | Two compared videos on a phone | side by side and small, over one row of controls, the gap beside the reference's row: 208 px, and they stay in sight as one video does. At one pass its words and controls have a row under them, and they scroll. Full screen stacks them, as before | default applied 2026-12-23 | One above the other they took 564 px. The two badges are not shown there: the gap's row says the same. |
| WEB-188.3 | "vs" and the tick on a phone | "vs" is a pill, and a line over the table says "vs: both videos, ☐: drawn on the chart" | default applied 2026-12-23 | There is no hover to ask. |
| WEB-188.4 | The map's buttons on a phone (replaces WEB-183.5 for Reset sectors) | in a row under the map, Reset sectors dimmed while it is off | default applied 2026-12-23 | They lay on the track. |
| WEB-188.5 | The export's "More" on a phone | opens inside the strip and moves the page down | default applied 2026-12-23 | It lay over the video and the map. |
| WEB-190.1 | Home's row of filters and its line about the samples on a phone | the line is 12 px, and the buttons share the row's width with less room inside, so each is one line in a wider font too | default applied 2026-12-23 | In Linux's font, as an Android phone's may be, both wrapped and the first lap's time went under the dock. At 320 px in a wide font the row still wraps. |
| WEB-190.2 | What waits for an idle moment on the analysis page (passes, full screen, compare, the chart's and the map's hands) | comes after 2 s at the latest, and a pass's controls with the pass | default applied 2026-12-23 | A machine that decodes the video in software may have no idle moment. |
| WEB-191.1 | Where a press far below the video plays (Stats, sectors, a corner's Compare; over 700 px wide) | on the video itself, small, in the window's lower right corner, from the press until its place is half in sight again; the upper corner when the lower would lie over the row pressed or what Tab reaches | default applied 2026-12-23 | It played about 900 px above the window. Scrolling there would lose the table; a second video would be a second decoder. The page does not move. |
| WEB-191.2 | What brings it | only a press that moves the video within two seconds: not a loop, nor a video left playing as the page is scrolled | default applied 2026-12-23 | It covers something, so it comes when it is asked for. |
| WEB-191.3 | Closing the small video | × or Esc (after the Esc that shows the whole lap); the video stops, and the next press brings it again | default applied 2026-12-23 | Its sound would go on with no picture. |
| WEB-191.4 | What the small video leaves out | "Whole lap" (Esc, or the button at its place), and with two videos their own gap badges: the row between them says it | default applied 2026-12-23 | 330 px have room for "vs typical", Loop, Slow, the speed and the full screen; the chart and the map it is about are out of sight. |
| WEB-191.5 | Where the time is, on a phone | right after the video, in the page's order too; it stays open as the phone is turned | default applied 2026-12-23 | A racer wants the best lap, then the lost time. On a wide page it stays under the laps. |
| WEB-191.6 | The reference's words on a phone (after WEB-188.2) | its lap and time on one line, "reference" beside its clock under it | default applied 2026-12-23 | They were cut at "0:45.6…". |
| WEB-192.1 | Which laps a comparison video can join (replaces the last part of WEB-97.3) | also a lap of the recording in the second pane, while the two are compared: the lap picked there, called "REF LAP n"; whole laps only, no "This pass" | default applied 2026-12-23 | `export_compare.py` with `session_b`; the desktop refuses a pass across two recordings (`compare_pass`). |
| WEB-192.2 | Two recordings whose cameras differ | the frame rate, picture size, length and sound are the first pane's; the other is fitted whole into its pane on black, and holds its last frame if it ends first | default applied 2026-12-23 | The desktop's rule. |
| WEB-192.3 | The comparison's size and time before it starts (replaces the first part of WEB-113.11) | the frame, the panes, then WEB-186's line: its rate, scaled to the bits this frame asks for; "at most" where either recording's files are under 5 Mbit/s; the time from the frame's pixels at 300 million a second, then from the visit's last comparison | default applied 2026-12-23 | The page now knows the picture's size when a recording opens. Two pictures are read and drawn for one coded, so a lap's own speed says nothing of it; measured 440 million a second for two 1080p recordings, 4K not measured. |
| WEB-192.4 | A lap export while a reference from another recording is loaded (replaces WEB-171.1 for exports) | the burned Δ and the Δ bar are against the reference and read "Δref"; the best lap still says "★ BEST"; the reference lap itself is not drawn | default applied 2026-12-23 | The desktop does exactly this; its ghost ring refuses a reference from another recording (`studio/overlay/ghost.py`). |
| WEB-192.5 | The reference's files cannot be read when the export starts | the export ends with "the reference recording's files can't be read — load it again", and leaves no file | default applied 2026-12-23 | The browser's own words were "network error". |
| WEB-193.1 | The chart's axis | "x: distance / x: time" beside the statistic, kept between recordings and not between visits; a change shows the whole lap and leaves the datum at its place | default applied 2026-12-23 | The desktop's words and rules (plots_view._on_mode_changed); it does not store the choice either. |
| WEB-193.2 | Where a corner stands on the time axis | on the selected lap's clock, as every mark of that lap; the desktop puts it on the fastest lap's | default applied 2026-12-23 | The web places corners on the selected lap on the distance axis too, so a line stands at that lap's own slow point. |
| WEB-193.3 | Gain shading on the time axis | none; the key says "gain shading: x = distance only" when there would have been some | default applied 2026-12-23 | The desktop's: at one x the two laps are at different places. |
| WEB-193.4 | The axis choice on a phone | its place in the row is given to − and "Whole lap" while the chart is zoomed | default applied 2026-12-23 | One row at 360 px with 44 px targets; a change of axis ends the zoom anyway. |
| WEB-193.5 | The grip shape on the g-meter | the full-screen dial's own (its last 240 points, about eight seconds, new with each lap); the dot stays the raw value | default applied 2026-12-23 | One rule for both; the panel's readout is the value at the marker, which a smoothed dot would contradict. |
| WEB-193.6 | The marker dragged on the map (adds to WEB-186.2) | with a mouse or pen within 11 px of it; a press beside it moves the map, a finger is the page's; off during a race | default applied 2026-12-23 | The desktop's rule for where it lands (Timeline.drag_time: within 10 s, 5 m), checked against it; it cannot take a pan that did not start on the marker. |
| WEB-193.7 | ↓ and ↑ after "next ›" (replaces that part of WEB-96.2) | go to the lap below or above the one it found, until another lap is picked or the order changes; scrolling does not end it | default applied 2026-12-23 | The desktop's grid keeps its current row there. |
| WEB-193.8 | "Next slow lap" in ⌘K with none to walk to | listed, greyed, with the desktop's reason | default applied 2026-12-23 | A command that is sometimes missing reads as a fault. |
| WEB-193.9 | A lap picked while an earlier pick is still landing | the newest pick stands: for 0.1 s after it no picture moves the selection | default applied 2026-12-23 | Found by the new test: the earlier lap's first picture took the selection back. |
| WEB-194.1 | Two compared videos in the small picture | side by side over one row of controls, as on a phone (WEB-188.2): 380 px wide at 768, was 540 | default applied 2026-12-23 | One above the other would be about 550 px tall, more than a short window has room for beside the row pressed. |
| WEB-194.2 | The line that says what plays, in the small picture (after WEB-191.4) | one line under the bar, not on the picture; what does not fit is cut, and is whole when pointed at and at the video's place | default applied 2026-12-23 | Two or three rows lay on a picture 190 px high. Its place is kept while it is empty, so that nothing moves. |
| WEB-194.3 | Turning the small video off for good (after WEB-191.3) | a tick under Stats, on Me and in ⌘K, on at first, kept in this browser and in a backup; turned off it closes the one that is up | default applied 2026-12-23 | It belongs to the browser, as Follow does (WEB-186.5). Off, the video plays at its place as before WEB-191. |
| WEB-194.4 | "Whole lap" in the small picture (replaces that part of WEB-191.4) | is there, with the pass's other buttons, in smaller words | default applied 2026-12-23 | A tablet has no Esc. |
| WEB-195.1 | Where a lap's clock is kept for the best of everyone | in a record of its own, `~clock:<lap>`, 1.6 KB, made behind the page the first time that lap's telemetry is read for it; the store stays at version 4 | default applied 2026-12-24 | Nothing is rewritten and an older build never looks at it. The first visit to a class after the update costs what it did. |
| WEB-195.2 | A clock that is missing, not of its lap's time, or not in whole milliseconds | the telemetry is read, as before | default applied 2026-12-24 | A copy may save time, never change a figure. |
| WEB-195.3 | The clock in a backup | left out | default applied 2026-12-24 | It is made again from the telemetry, which is in it; the file's format stays as it is, so older backups restore as before. |
| WEB-196.1 | The marker dragged out of a pass that is framed (adds to WEB-193.6) | the map and the chart keep the pass's zoom until it is let go, then show the whole lap | default applied 2026-12-24 | The map went back to the whole track under the pointer, and the video jumped to what then lay there. The chart's drag already waits so. |
| WEB-196.2 | The small video closed while it only waits to play on (adds to WEB-191.3) | it stays stopped, two videos in a loop as well | default applied 2026-12-24 | Closed as the next chapter opened, or between two rounds of a loop, it played on unseen. |
| WEB-196.3 | The figures under the chart up to 1100 px wide (extends WEB-183's phone line) | the window, the speed and the Δ, without the lap's number and the statistic's name, which the table and the choice under it show | default applied 2026-12-24 | On two lines in a wide font they took 18 px off the map as a pass began. |
| WEB-197.1 | The player's controls where no picture of the video has come | the full-screen button, a pass's controls and the marks come 3 s after the player at the latest | default applied 2026-12-24 | They waited for the first picture, and a browser that shows none left the page without them. |
| WEB-199.1 | The corner walk (⌥← ⌥→) from a lap just picked, resting on the picture that begins up to 0.1 s before its line | it is the picked lap's walk; the desktop's goes by the playhead's lap alone | default applied 2026-12-24 | Chrome and Safari took the lap before: ⌥→ said there was no later corner, ⌥← changed the lap. |
| WEB-200.1 | Stats opened before the last of the analysis is here | one line says so and the panel keeps a window's height; all of it comes at once, after 10 s with what there is | default applied 2026-12-24 | The tabs that were there first moved down (112 px at 1280, 60 to 105 at 360) and sideways as the rest came, 0.03 s after the laps on the demo and 0.13 s on a synthetic recording. |
| WEB-200.2 | A phone's line of the slow-lap finder | its place under the laps is kept from the start, and stays empty where there is no slow lap | default applied 2026-12-24 | It pushed Stats down 45 px when it came; taking the place back would move it as well. |
| WEB-202.1 | How the web page looks and is laid out | dark, near-black, amber to flame; Home, Watch, Compare, Explore, Me; pictures first | default applied 2026-12-24 | The owner asked for the feeling of a modern social platform; the details are ours (web/docs/next/design.md). |
| WEB-202.2 | Which laps are paired by corner | every comparison between two laps, and a gap under 0.07 s is called level | default applied 2026-12-24 | By share of distance, 4 m extra in one corner showed up to 0.25 s elsewhere; 0.07 s is what docs/ACCURACY.md supports. |
| WEB-202.3 | Who answers a message, a duel or a review | sample drivers, in this browser, marked Sample; nothing is sent | default applied 2026-12-24 | There is no server, and the owner has not lifted 'nothing leaves the machine'. |
| WEB-202.4 | The old 242 browser cases | replaced by a short set of walks; those on data, security and video sync stay | default applied 2026-12-24 | The owner: cut tests if they are a bottleneck. The old cases described pages that are gone. |
| WEB-235.1 | A lap file whose line does not fit its track | refused above 30 m + 1 % off the line, or 10 % of its length | default applied 2026-12-24 | Its gaps would be shown as true; all 210 sample laps are far inside. |
| WEB-241.1 | Under what difference one part of a lap is called level | corner 0.10 s, slow corner (under 58 km/h at its slowest) 0.15, between two 0.07, all straights 0.14, a third 0.13; where a lap's clock is unsteady (GPS5, noise) 0.15, 0.20, 0.12, 0.30, 0.18, the worse lap deciding; a lap keeps 0.07 s | default applied 2026-12-24 | Synthetic truth, two recordings (web/docs/next/compare.md §9). No real GPS5 lap was tried. |
| WEB-238.1 | Whose video goes in a lap file with two laps | the sender's own laps only | default applied 2026-12-24 | A friend's video sent back is dropped by the receiving side's checks (WEB-235); those stay as they are. |
| WEB-269.1 | What two laps are matched to, and under what difference a part is called level | matched to the track's own line, each lap moved onto it by plain least squares, corner edges at gates square to it. Level, by the noise of the worse lap's clock (under 12 ms / 12 to 20 / 20 to 30 / 30 and more): corner 0.10 / 0.15 / 0.20 / 0.30 s, slow corner 0.15 / 0.20 / 0.30 / 0.50, between two 0.07 / 0.12 / 0.21 / 0.40, all straights 0.14 / 0.30 / 0.44 / 1.00, a third 0.13 / 0.18 / 0.35 / 0.70; a lap keeps 0.07 s. Replaces WEB-241.1's limits | default applied 2026-12-24 | Synthetic truth, lines up to 6 m apart: a corner's 2σ 105 → 79 ms. One real recording: the same corner on another lap's line, p90 0.44 → 0.11 s (web/docs/next/compare.md §9.1). That recording has no official times, so its true error is not known. |
| WEB-275.1 | Under what difference two people's lap times are called level, and what a level duel is | 0.07 / 0.17 / 0.25 / 0.50 s by the noise of the worse lap's clock (under 12 ms / 12 to 20 / 20 to 30 / 30 and more), for claims only: times, order, ranks and record holders stay as measured; a duel under the limit is a draw ("Most improved": root of the sum of both pairs' squares; "Corners won": by counts); the live gap in the player, Watch and clips uses the same limit. Replaces "a lap keeps 0.07 s" of WEB-241.1 and WEB-269.1, extends WEB-202.2 | default applied 2026-12-24 | Synthetic truth, two recordings: 2σ of the difference 73 / 163 / 247 / 553 ms; no real lap with a very poor clock and no GPS5 lap was officially timed; web/docs/next/compare.md §9.2 |
| WEB-283.1 | Who sees the weight typed for a lap | only its driver, until they choose followers or everyone; never filled in, last time's is offered as a button | default applied 2026-12-24 | It is personal. Kart type and tyre age go to whoever sees the lap. |
| WEB-283.2 | Whether the weight goes into a lap file or a backup | no, unless its own switch is turned on each time; its laps beside it follow the same switch; a friend's weight is never handed on | default applied 2026-12-24 | A file leaves the browser, and whoever has it can read it. |
| WEB-283.3 | What is sent of the private session record | its tyre laps, filled in on the share sheet, only once they stood on the sheet and were left there | default applied 2026-12-24 | The record is private; Post can be pressed before that step, and then nothing of it goes. |
| WEB-283.4 | Which laps the picker puts first as most like mine | same class and conditions, no other kart type, within 10 kg, and within 3 sessions or 30 laps on the tyres; at most three, each with its reasons, all of them in their own lists too | default applied 2026-12-24 | For the order of a list only; not measured, and no claim about time is made from it. |
| WEB-283.5 | Whether an edit of the weight marks the lap as edited | no; an edit of the kart type or the tyres does | default applied 2026-12-24 | The mark would tell those who may not see the weight that there is one. |
| WEB-290.1 | When neighbouring parts, none of which holds the time alone, are told together ("C4 to C5 together: 0.27 s") | one sign all through, from a corner to a corner (or one corner with its way), at most 7 parts, the shortest that holds 80 % of its stretch and at least 0.20 / 0.30 / 0.50 s by the noise of the worse lap's clock; never by the poorest; not where parts told by themselves hold 60 % of it. What is left is said as spread over the lap | default applied 2026-12-24 | Synthetic truth, 53 509 pairs (web/docs/next/compare.md §9.3): under 1 % of pairs of equal laps get such a run anywhere in the lap. No real lap was tried. |
| WEB-285.1 | Under what difference laps from another logger (VBO, CSV) are called level | the widest limits there are, whatever the lap's own clock looks like: 0.50 s for a lap time between two people, 300 / 500 ms for a corner / a slow corner (WEB-275.1, WEB-269.1, clock 3), and 0.15 s between laps of one session; the page says that the source is another logger and that its error was never measured | default applied 2026-12-24 | The limits were measured on GoPro GPS. On synthetic laps with a GoPro receiver's kind of noise, written to a VBO and read back, at 1 to 100 Hz, 2σ stays under them at the middle noise (4) at every rate, and at twice that (8) from 2 Hz up; at 1 Hz it is then 372 / 524 ms for a corner / a slow corner, and at the worst noise (14) past the limits at most rates (at 1 Hz 628 ms for a lap, 586 / 847 ms for a corner / a slow one). No real file of another logger was measured |
| WEB-306.1 | When a pass of a corner is called unlike its driver's other laps ("usually 0.60 s slower, on 6 of 7 other laps") | at least 3 further laps of the driver at the track, same class and conditions (of one's own, the clean laps of its recording too): all of them, or of more than 59 an even sample by lap time, which the line then says; at least three quarters of them off the same way by more than GPS can tell; the middle one off by at least twice that limit (0.20 s in a corner, 0.30 s in a slow one, by a steady clock); and both again with each other lap taken at this lap's pace (its other corners say it), so that a lap slower as a whole gets no line in each corner. "One-off" only where all of them are. Said for both drivers under the headline (the largest), in the list of losses and at the corner | default applied 2026-12-24 | Synthetic truth: said of 1 of 4,013 checks of laps driven exactly as the others by a steady clock (0.02 %), 0 of 2,683, 1 of 2,034 and 7 of 1,797 by worse ones. It counts laps driven; no cause, no interval, no chance (refused §3, §8). Amended by WEB-319 (default applied 2026-12-25): it asked the 19 quickest laps alone, for their cost, and so called a usual lap unlike its driver's best. On 75 synthetic recordings of 40 laps, steady clock: 118 "usually quicker" and 0 "usually slower", 88 of them mostly the lap's pace, before; 5 and 3 now, none of them so. The limits are the same. web/docs/next/compare.md §9.5 |
| WEB-306.2 | What day a lap out of a friend's file is labelled by, beside another lap of theirs | the day it was driven where its letter says so; else "sent 31 Dec"; two of one day by their lap times | default applied 2026-12-24 | The day it was sent read as the day it was driven. The further laps of a file have no day of their own in it. |
| WEB-313.1 | A video without GoPro telemetry, dropped alone, now that `.mov` opens too (amends WEB-151.2) | it plays, and the notice leads to lining it up with a lap; a codec this browser cannot play is named. The desktop's sentence is no longer used for it | default applied 2026-12-25 | The desktop has nothing to offer such a film; here there is a next step (WEB-286). |
| WEB-313.2 | When several such files are one film | only where their names go on and the camera's clock, equal lengths (three files or more) or GoPro's chapter names bear it out; otherwise the reader gives the order, or takes one file | default applied 2026-12-25 | Two files in the wrong order put every picture at a wrong time, and nothing on the page would show it. |
| WEB-322.1 | From what difference a corner is told as changed between two sessions (the session card, the focus corners, the debrief) | 0.08, 0.09, 0.11 or 0.20 s by the worse session's clock, in a slow corner 0.12, 0.13, 0.16 or 0.28 s, and half the corner's spread as before; within one session the desktop's 0.07 s stays | default applied 2026-12-25 | Synthetic truth, 605 corners as measured since #1361: unchanged ones told as changed 77 → 21; missed of 1,210 changes each of 0.1, 0.2 and 0.3 s: 279 → 557, 7 → 53, 0 → 0. Compare's limits for two single laps would miss 962, 238 and 24. With WEB-326.1 ten more corners have a figure: 21 of 615. web/docs/next/compare.md §9.6 |
| WEB-326.1 | When a corner has no figure between two sessions because the road may be another one (the session card, the focus corners, the debrief) | not by the lengths of the whole laps any more (2 %, still the desktop's rule), but where the two sessions' middle laps, anywhere from 120 m before the corner to 30 m after it, lie more than 5 m apart to the side, head more than 12° apart over some 10 m, or one goes over 1.28 times what the other goes within 15 m of there | default applied 2026-12-25 | Synthetic truth, two sets of drivers, before → now. Changes that another layout made, told as gained or lost: chicanes and esses 1,913 → 0 of 5,720; a corner 8 to 25 m sooner or later 283 → 8 of 1,350; 4 or 6 m 194 → 98 of 338, which is within what two drivers' lines differ by. One track, the middle laps up to 7 % apart in length: without a figure 498 → 157 of 541 corners. With the poorest, drifting GPS on both days it refuses more: 69 → 102 of 550. No real recording was read. web/docs/next/compare.md §9.6 |
| WEB-333.1 | When a loss is called usual ("C1 +0.34 s, on 6 of 8 laps"), beside what one lap lost | the middle of the driver's clean laps here less the reference's pass, from 4 laps on: three of four of them off that way by more than GPS can tell of one lap, and the middle by 0.17 / 0.19 / 0.30 s in a corner, 0.19 / 0.31 / 0.55 s in a slow one, 0.20 / 0.27 / 0.49 s between two, by the worse clock; by the poorest never, and there is no switch | default applied 2026-12-25 | Synthetic truth: of equal drivers 0.4 % are told a loss (1.1 % by the best clock). A habit of 0.2, 0.25 and 0.3 s, with a slip of 0.6 s elsewhere, is first in 68, 88 and 95 % by the best clock, 33, 57 and 74 % by the next, 6, 15 and 29 % by the third: the 95 % asked for is reached at 0.3 s alone, as the reference's one pass is off by as much however many laps there are. On one real recording, one driver, there was no such list for any of 41 laps, always for the clock; since WEB-354.1 for 40 of them, a loss is named for 11, and all 15 rows go the same way by gates on the map (WEB-351). web/docs/next/compare.md §9.8 |
| WEB-333.2 | Which list Compare opens with | Usual where it names a loss, else This lap; a list the reader chose or was sent stays | default applied 2026-12-25 | It names a planted habit at least as often as either list alone at every clock: with a slip elsewhere 68 to 95 % against under 1 % for This lap, without one 85 to 98 % against 81 to 98 % (best clock) |
| WEB-333.3 | When a corner and the way out of it are one row ("C2 and out of it") | each told by itself, both the same way, together at least 0.11 / 0.15 / 0.21 / 0.40 s by clock and no less than the corner's own limit; the row opens to both, and no cause is said | default applied 2026-12-25 | Synthetic truth: 51 of 43,273 pairs of equal laps have such a row; 5 of 10,111 go the wrong way. 0.2 s in the corner and 0.1 s after it are found in 80, 18, 2 and 0.3 %; else the corner stands by itself. web/docs/next/compare.md §9.8 |
| WEB-334.1 | From what difference the card's "Your lap since", a single lap, is told as a change | Compare's limits for two laps, so that the card never calls a change what Compare calls level; the usual pass keeps WEB-322.1's | default applied 2026-12-25 | On 31,602 synthetic corners 3.7 % of unchanged ones are told as changed (13.7 % before); the cost: 80, 43 and 23 % of true changes of 0.1, 0.2 and 0.3 s are not told (57, 22, 10 before). |
| WEB-335.1 | Where Compare tells which third of a corner (entry, apex, exit) the time goes in | only in a corner both laps take at 58 km/h or more, by the two steadier clocks; a third is grey under 0.11 or 0.15 s; the three add up to the corner's own figure; elsewhere no bar at all | default applied 2026-12-25 | Synthetic truth, 0.2 s driven into one third: another third is told in 0.7 to 1.5 % of the cases told, and past the limit in 1.2 to 1.6 % of equal laps. In slow corners and by a poorer clock it was over 5 %: dropped there. web/docs/next/compare.md §9.7 On that recording no third is told: 6,200 of 6,560 pairs have too poor a clock, 354 are slow corners (WEB-344). |
| WEB-335.2 | When one of two laps that begin to brake at about one place is said to brake longer ("brakes ~12 m longer") | the ends of braking, under 0.3 g over 0.4 s, 10 m apart or more; each lap brakes once; not by the poorest clock; a slowing that sets in over 10 m after braking began has no end (WEB-344) | default applied 2026-12-25 | Synthetic truth, brakes let go, faded out, let go early to coast, or dabbed twice: off by 4.5 m or less in 90 of 100, 0 of 1,997 pairs of equal drivers told. Neither the gap from lift to brake (refused §9) nor a graded band (refused §12). web/docs/next/compare.md §9.7 On one real recording 4 of 6,560 pairs are told, all borne out by its raw speed and accelerometer (10 told and 8 borne out before WEB-344). |
| WEB-354.1 | How unsteady a lap's clock is called where the receiver files the speed later than the place | the delay (0.2 s early to 0.9 s late) that leaves the least noise is taken out before the clock is graded; over 0.1 s the grade is 1 at the least. All limits stay. A lap that is stored with its limit keeps it; new laps get the new grade. Extends WEB-241.1, WEB-269.1, WEB-275.1 | default applied 2026-12-25 | One real recording: 0.25 to 0.55 s late, and its 41 laps go from 0, 10, 9, 22 of clock 0 to 3 to 0, 31, 9, 1. Its gyro bounds 2σ of two lap times to 0.19 to 0.28 s, so 0.07 s is not claimed. Synthetic truth, 0 to 0.6 s late, constant and wandering: of what did not differ no more is told than without a delay (a corner 3.0 for 3.6 %, a usual loss 0.2 to 0.3 for 0.3 %, a corner between sessions 2.9 for 3.7 %, a third 0.5 for 0.8 %, longer braking 0). web/docs/next/compare.md §9.9 |
| WEB-354.2 | Where on the track Compare shows a speed that was filed late | where the kart had it: speed, the g along the track and brake points are read that delay earlier, where it is over 0.1 s; no time moves. The analysis page stays as the desktop app has it, so the two can show another exit speed for one corner | default applied 2026-12-25 | Synthetic truth, 0.45 s late: exit 3.4 → 0.3 km/h off at the median, brake point 9.5 → 1.2 m, slowest 0.6 → 0.4. By a poor receiver two laps' brake points are no better against each other. One real recording: exits move by 3.2 km/h, brake points by 6.4 m. web/docs/next/compare.md §9.9 |
| SRV-1 | Whether shared laps may go to a server at all (WEB-1) | On this machine only: a server runs at 127.0.0.1 and nothing leaves the Mac. The page people have today still keeps everything in the browser. What a lap sends when it is shared: its telemetry, its words and, if chosen, its clip; never a recording, a place on earth or a file name | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25, for the local server alone; the owner confirms or changes it before anything is deployed |
| SRV-2 | Who may have an account, and how they prove who they are | Anybody with an e-mail address: a code of six digits by mail, then passkeys; no passwords. Reading public pages needs no account, doing anything does | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25, for the local server alone; the owner confirms or changes it before anything is deployed |
| SRV-3 | What a new lap is | Public, unless chosen otherwise, as in the page (WEB-111). Followers are not approved; a block takes one away | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25, for the local server alone; the owner confirms or changes it before anything is deployed |
| SRV-4 | How long things are kept | What is deleted goes at once, its files within the hour, an Undo aside (60 s). Closing an account deletes all of it, at once; the result of a duel or a challenge that has ended keeps no name. What was told: 180 days. A sign-in: 90 days unused | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25, for the local server alone; the owner confirms or changes it before anything is deployed |
| SRV-5 | Rules of a record | As in the page (WEB-102.6, .7); times and figures are recomputed by the server from the telemetry | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25, for the local server alone; the owner confirms or changes it before anything is deployed |
| SRV-6 | Sound in clips; size | With sound, as in the page (WEB-100.2). 100 MB a file, 5 GB a person | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25, for the local server alone; the owner confirms or changes it before anything is deployed |
| SRV-7 | Who looks at reports | Accounts marked as staff, set by hand in the database: they may hide a lap, a comment, a club, and shut an account; the author is told | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25, for the local server alone; the owner confirms or changes it before anything is deployed |
| SRV-8 | The sample drivers once there are people | In a local server only, marked as sample rows, so that it is not empty; a real server starts with none of them | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25, for the local server alone; the owner confirms or changes it before anything is deployed |
| SRV-9 | Whether anybody needs an invitation; a least age | No invitation. No age is asked: that, the terms and the privacy text are the owner's, and nothing may be deployed without them | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25, for the local server alone; the owner confirms or changes it before anything is deployed |
| SRV-10 | Whether somebody staff has shut out may close the account, and begin anew | They may take everything out and close it, within ten minutes of showing who they are, and nothing else. Of the address a keyed hash stays for 180 days (its secret, `CODE_KEY`, is not in the database: changed, it forgets who was shut out), with no address in clear and no name: until then it opens no account and is given to none, and whoever has a code for it is told so. This is the one thing that outlives closing (SRV-4). Another address, or the same mailbox written another way, is another person | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25, for the local server alone; the owner confirms or changes it before anything is deployed |
| SRV-11 | What the security review and the first walks left open (#1421, #1432, #1434, #1439) | A code is tried only by the browser that asked for it; a passkey is removed only by who has just signed in; a group is left for good; a leaderboard is the first 500 and one's own place; a driver known only from a lap file is never an account; who refuses new texts may only take everything out or close the account; closing deletes what that browser keeps, after a warning; recordings opened signed out go to the first who signs in there | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25, for the local server alone; the owner confirms or changes it before anything is deployed |
| SRV-34.1 | When two lap times are level where the GPS wandered | under the largest of 0.07 s, what either lap's clock leaves open, and how far its own recording says the time is known (`openMs`, whole ms, 1 to 2000, kept with the posted lap; from `web/src/analysis/open.ts` alone). A lap without it is as before. No lap time changes | default applied 2026-12-25 | Lap times of a real recording were off by σ 0.21 s while the app called laps apart at 0.07 to 0.17 s |
| SRV-34.2 | Whose figure counts where laps have places (boards, records, challenges, duels, Activity) | only the quicker lap's: it may take from that lap's lead, and never lifts a slower lap to a quicker one, so saying it brings the poster nothing. Side by side in Compare, either lap's counts | default applied 2026-12-25 | The figure is said by the page that measured it, and the server can only hold it to its range |
| SRV-34.3 | Who holds a record, or first place, when two laps are level | the quickest time as measured, and of equal milliseconds the earlier; the app says it is level and calls nobody beaten. Boards sort by time and mark who is level with the first, or with the place above | default applied 2026-12-25 | "Level" does not carry over (A with B and B with C, not A with C), so the earlier of level laps would let a holder be slower than several others, and board and record would disagree |
| SRV-34.4 | What is said of a personal best that is not certain | it is one, and celebrated, from 0.07 s as before; by how much is left out. A slower lap within what is open is level. Two laps of one recording are level only by how far the start line is known | default applied 2026-12-25 | |
| SRV-34.5 | What Compare says of corners where the GPS wandered | each part's limit is that of a clock as poor as the lap's time is open, and past the poorest in proportion; between sessions an ordinary corner counts three quarters of it | default applied 2026-12-25 | Measured on made-up laps with a known truth: with 4 m of wander 8 to 13 % of all corners were told the wrong way round, now 0.3 to 1.2 % |
| SRV-35.1 | Whether lap times with the receiver's drift taken out (docs/research/lap-crossing.md) replace the validated ones | No: the validated times stay everywhere, by default, and the desktop app is not touched. Where a recording's GPS is told to wander, and nowhere else, the web's Laps page offers "Steadier times": off until asked for, kept with the recording, marked ~ and to tenths (hundredths where they are known to under 0.1 s) | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25: they are proven on one real recording only (37 laps with a timer in the picture: rms 0.34 → 0.07 s), and slightly worse on clean GPS |
| SRV-35.2 | What goes by the steadier times while they are on, and what never does | The laps, the best, to second, usual lap, the video's clock and ruler, the map and the speed line go by them. Sectors, corners, gaps along the lap, the ideal lap, the PB, coaching and stats are left out of the page, and comparing, sharing and export with them, as all these are of the measured laps. What is posted, a record, a PB and an export always have the measured time. A lap the measured crossings had missed is shown as found ("28·1"), plays from line to line, and is never a best | the user asked for the backend and left the decisions to the CTO (2026-12-25) | default applied 2026-12-25: never two times for one lap beside each other; the laps found are off by up to 0.4 s |
| SRV-40.1 | What Compare lays two laps beside each other by where the GPS wandered | the place with the receiver's drift taken out (`web/src/analysis/steady.ts`), by the same test of poor GPS as SRV-34 and nowhere else, and only where the laps then lie nearer the track's line, or each other. Compare says "GPS drift taken out. Lap times as measured." | default applied 2026-12-25 | [docs/research/same-place.md](research/same-place.md): in the film of a real recording 2.7 m off before and 1.3 m after where the two differ; made-up laps halve; a steady GPS is compared as before, to the bit. |
| SRV-40.2 | How the gap line ends at the measured difference of the lap times | it starts at 0 at the line and ends at that difference; between the first and the last corner it goes by the drift-free place. What the two crossings of the line are off by lies in the first stretch and the last, and those keep the wide limit of the lap's own time (SRV-34.5). Between them, for laps of one recording, a corner is told from 0.2 s, a slow one from 0.3 s | default applied 2026-12-25 | No lap time changes. Spreading the rest over the lap would put time into corners where it was not lost. |
| SRV-40.3 | What a posted lap carries so that others can compare it so | `drift`: east and north in whole decimetres at 33 places along the lap, absent where the GPS did not wander. The positions stay as measured, and a lap without it is compared as before | default applied 2026-12-25 | A lap alone cannot show its drift: that takes the whole recording. |
| SRV-46.1 | Who is in a day, and who learns of it | Nobody without their own yes. The server finds days only for the reader, from laps they may see anyway, of people who follow each other; it keeps and tells nothing of that. Asked can be who follows the asker back, once; a link is good for 30 days and only while its maker is in the day | default applied 2026-12-25 | Where and when somebody drove is told to nobody who could not see it before |
| SRV-46.2 | What being in a day opens | No lap: private and followers' laps stay so. Only that one was there, which the page says before the yes. Who is asked or has the link sees of the others only those whose laps there they may see anyway | default applied 2026-12-25 | A yes to a day is no yes to showing a lap |
| SRV-46.3 | Which day a lap belongs to | That of driving where its driver says so as they share it, by a switch that is off until then and shows the date, offered for a recording of one of the last 30 days; else that of sharing, by the calendar of whoever made the day, as every lap before. The server keeps the date, never a time, and gives it to the lap's driver alone; it can be taken back. A lap shared up to 30 days later may be put in by its driver, or taken out | default applied 2026-12-25 (SRV-64) | A date is the driver's to tell (WEB-98.8): whoever drove there too, or is in the day, learns it by finding the lap in that day, and the sheet says so. Asked every time, or on for everybody, would tell more than was agreed to |
| SRV-46.4 | When a day is over, and what is kept | 48 hours after its midnight; nothing of a result is kept, so a lap deleted later is out of the recap too. The picture has public laps and one's own only. Leaving takes one's words, links and laps along | default applied 2026-12-25 | A picture somebody saved can not be called back, so it holds only what everybody may see |
| SRV-46.5 | Whether a day has a winner | No: the bests in order, level where the clocks cannot tell, and corners by whoever has them. No points, no forecast | default applied 2026-12-25 | refused §16, §30, §31 |
| SRV-41.1 | Which lap times count where a logger's file has its own timer's laps too (AiM's beacon markers, RaceChrono's lap numbers, the quickest lap a VBO names) | Pacer's, everywhere: the best, gaps, corners, Compare, posts, records. The logger's stand beside them in the lap table's own column (a VBO's one figure under it), named as the logger's, to a thousandth from AiM and to a tenth from RaceChrono, whose file knows a lap only to a row; they are never posted | default applied 2026-12-25 | The two are cut at different lines, and a lap may only be held against one that was cut at the same line. A time is put beside a lap only where the two overlap by more than 80 %. |
| SRV-41.2 | What is made of a GPX file without speeds | they are worked out of its places, and the page says so | default applied 2026-12-25 | GPX 1.1 has no field for a speed. Synthetic session, eight laps, against the same recording read as a GoPro's: under 5 ms at 10 points a second, under 150 ms at one. |
| SRV-41.3 | How a film from any camera is laid on another logger's laps | by the clocks where the log has Greenwich's time (VBO, RaceChrono, GPX) and the film a stamp that puts most of it within the log, read as Greenwich's or the browser's own zone, as its beginning or its end; the page then says so and offers to check it. Else, and to correct it, by hand: the picture where the kart moves off, or crosses the line to start a lap. The laps are never changed by it | default applied 2026-12-25 | A stamp is to the second and cameras' clocks run apart; one picture is 17 to 33 ms. AiM's file has the minute only: no film is placed by it. A film and a log that drift apart over a session are not corrected. |
| SRV-41.4 | A lap the film does not have whole | it is drawn, as all laps are without a film; it has no clip, no side of the video comparison and no export of film | default applied 2026-12-25 | A picture of another lap, or none, would stand for it. |
| SRV-51.1 | What "Same place" goes by where both laps have a film | the two films (`web/src/compare/filmPlace.ts`), with GPS to say where to look and in its place wherever the pictures do not tell; only for laps whose GPS wandered, by the test of SRV-34. Compare says "Placed by the two films. Lap times as measured." | default applied 2026-12-25 | [docs/research/place-film.md](research/place-film.md): against seams in the tarmac 1.26 / 3.09 m off by GPS without its drift, 0.34 / 1.50 by the films (median / 90 %) |
| SRV-51.2 | Whether a lap time or a record changes by it | No. The gap still starts at 0 and ends at the measured difference (SRV-40.2); what the films say of the line lies before the first corner and after the last, and those two stretches are level under what the lap time itself is open by | default applied 2026-12-25 | A place on the track is not a time at the line: that is SRV-39's question |
| SRV-51.3 | From how much a corner is told as won or lost | as before | default applied 2026-12-25 | The gap between two seams is off by 45 ms at the median, 116 before, but one recording of one track is too little to lower a limit by |
| SRV-51.4 | When it is worked out | in the background once a comparison is open, slowly while films play, put in at a pause or as they go round; kept in this browser alone. Not where data is saved or paid for | default applied 2026-12-25 | It reads each lap once more. Nothing of it is sent anywhere |
| SRV-48.1 | What lap times read from the film may be used for | an experiment the driver starts, on their own page only, each lap marked by where its time comes from. Measured times stay what is posted, on boards, in personal bests and in duels | default applied 2026-12-25 | proven on one recording against the kart's own timer (`docs/research/lap-film.md`); a second one with a timer in view, or official times, would reopen it |
| SRV-48.2 | When a film's times are not believed at all | if fewer than two thirds of the passes over the line are sure, none is | default applied 2026-12-25 | made-up films of night and of repeating fences were sure and wrong under the earlier rule; under this one none was |
| SRV-66.1 | When a pasted results sheet is laid on a recording's laps ("Check against official times") | only if each pair is right by 999 in 1000 among all ways to lay it, at least 7 are, and the laps go up and down alike on both sides more than another session's would. Else nothing is compared, and why is said; the driver cannot set the pairs by hand. Not either where the official times fit much better at another place of the lap than the driver's start line | default applied 2026-12-25 | A second recording is to settle SRV-48.1, and a wrong pair would settle it wrongly. On 40,000 made-up sessions no sheet of another driver or day was laid (of 13,333), and 2 single laps were paired wrongly, both on sheets with lines missing and no lap numbers ([lap-film.md](research/lap-film.md#checking-it-against-official-times)) |
| SRV-66.2 | Whether official times, once checked, may be shown as the laps' times on the driver's own page | No: they are shown in the check alone, beside ours, and are gone when it is closed | default applied 2026-12-25 | A typed time cannot be a proof. It would be a fourth time for one lap, against SRV-35.2; corners, sectors, gaps and the video do not go by it; and a best on the page that cannot be posted, compared or be a personal best (SRV-48.1) invites the mistake |
| SRV-78.1 | What is said beside two level laps of a recording whose GPS wandered | a lap that was quicker in a corner is named only where three or more were, and it is the middle one of them, not the best. By GPS alone they have to be quicker by 1.5 times what it can tell | default applied 2026-12-26 | [docs/research/many-laps.md](research/many-laps.md): beside laps driven alike the quickest one was named in 7.7 % of the pairs under a GPS as poor as the real recording's, the middle of three in 1 of some 20,000. Without films, under the poorest GPS tried, the seconds it says are often over twice the true ones |
| SRV-78.2 | Where the laps have films | the film of that lap is laid on the driver's own first, for two corners at the most, and only what it bears out is said, by its figure: the one the page then shows | default applied 2026-12-26 | GPS picked the lap, so it cannot confirm it. Some 25 s a lap, in the background, once |
| SRV-78.3 | Whether the driver is told in which corner they vary most, or where their quick laps gain, by such a GPS | No, nowhere new; Debrief, Coaching, ideal and usual lap stay as they are | default applied 2026-12-26 | Told of laps driven alike in up to 49 % of the cases once GPS errs twice as much as thought, and in 16 % under the poorest GPS: the spread of a corner is the driver's and the receiver's in one, and more laps do not part them |
| SRV-78.4 | A corner that begins or ends within 30 m of the start line, by such a GPS | it is level under what the lap time itself is open by, as the stretch beside the line is (SRV-40.2) | default applied 2026-12-26 | The laps begin where they were timed, so it has the line's error in it: 0.6 s (2 sigma) where 0.3 s was allowed |
| SRV-70.1 | What a driver with many followers costs when they share a lap | the lap is not carried to anybody: Following looks up whom one follows when it is opened. At most 200 people are told at once that something is new; the others' pages ask when they are looked at again | default applied 2026-12-26 | [many-drivers.md](research/many-drivers.md): somebody with 14,000 followers shares for the price of anybody else. [#1529](https://github.com/eenndan/pacer/pull/1529), [#1540](https://github.com/eenndan/pacer/pull/1540) |
| SRV-70.2 | How followers, likes, saves, comments, story views and club members are counted | by one more or one less, only where the mark is about to come or go; not all anew | default applied 2026-12-26 | a like of a lap with 9,000 read 9,241 rows and reads 23. `try/counted.mjs` holds each count against counting anew. [#1529](https://github.com/eenndan/pacer/pull/1529) |
| SRV-70.3 | Where records come from | the store keeps the record book. A board that a lap may have changed is marked as not known in the same statement and worked out again; nobody is answered from it until then. Who does not see one of its people has it worked out for themselves | default applied 2026-12-26 | 916,623 rows, now 72,877; `try/held.mjs` holds it against the laps. [#1537](https://github.com/eenndan/pacer/pull/1537) |
| SRV-70.4 | When names are folded for a search inside words | a little at a time after the migration: 500 at a search, 10,000 at a clean-up. Until then a search works as before | default applied 2026-12-26 | a migration that folds them all at once would hold up a store in use. [#1537](https://github.com/eenndan/pacer/pull/1537) |
| SRV-75.1 | From where on comments and places come a page at a time | up to 200 comments and 100 places are sent whole. Above that comments come by whole threads, 40 a page or fewer where they were answered a lot | default applied 2026-12-26 | with some 130 drivers nothing looks different. [#1552](https://github.com/eenndan/pacer/pull/1552) |
| SRV-75.2 | Where a search in Tracks and in Compare's choice of a track looks | on the server, through all of them | default applied 2026-12-26 | the page has only the part it shows. [#1545](https://github.com/eenndan/pacer/pull/1545) |
| SRV-75.3 | What Back finds of a long list | the pages that were looked at and the place among them, for ten minutes; after that it begins anew | default applied 2026-12-26 | [#1545](https://github.com/eenndan/pacer/pull/1545), `web/src/social/pages.tsx` |
| SRV-85.1 | What a page is sent of who its reader is | who they are, their rules and whom they muted or blocked, always. Whom they know, their own laps and what is new to them only to a page that looks into it, and only if it changed | default applied 2026-12-26 | [many-drivers.md](research/many-drivers.md): it was 239 KB with every page. [#1568](https://github.com/eenndan/pacer/pull/1568) |
| SRV-85.2 | How many laps a profile brings | 30 at a time, by track or film where one is chosen. The best lap, the cover and the tracks come by a small question of their own | default applied 2026-12-26 | [many-drivers.md](research/many-drivers.md): 100 laps were 0.5 MB, and all of them were asked for to know the tracks |
| SRV-85.3 | Who gets a lap's line in the short form | only a page that says in its request that it reads it (`x-lines`). Anybody else gets the numbers as before | default applied 2026-12-26 | pages opened before the change go on working; nothing is rounded: a line that would not come out the same is sent as it is |
| SRV-83.1 | Laps of two recordings, when is a corner or a lap time level | under what their two lines show of the two receivers, and never under the table of before. Times, ranks and what is posted do not change | default applied 2026-12-26 | Made-up pairs of drivers (docs/research/two-drivers.md): corners off by more than the limit 7.2 % before, 2.3 % after; lap times 22 % and 6 %. No real pair was at hand |
| SRV-83.2 | Such a corner beside the start line | level under what the lap time is, as within one recording (SRV-78.4) | default applied 2026-12-26 | The laps begin where they were timed, so the corner has both lines' errors in it |
| SRV-83.3 | Films of two recordings | place laps only where they show one road; half of the mean shift; said to be less sure than one camera's | default applied 2026-12-26 | A film of another place was kept in 2 of 3 before, in none of 8 after; a camera worn lower still moves a lap by 1 to 2 m. No real pair of cameras was tried |
| SRV-83.4 | Send and Post in Compare on a phone | right under the gap, which is known at once; all that comes in later is under them | default applied 2026-12-26 | They went down as the page came in, and a press on Send met something else. Nothing over them grows either: the gap has room for "Level", the map's buttons for themselves |
| SRV-83.5 | When are two laps level on a leaderboard, in a record, a challenge and a duel | under the larger of the table of before and what their two lines show, as in Compare. Times, places and holders do not change; a duel by less is a draw, one decided before stays | default applied 2026-12-26 | Of made-up close pairs a board said another than Compare in 4 to 28 %, now in 0 to 1.1 %. The lines count of both laps, for anyone can see them; what a lap says of itself still counts for the quicker one alone (SRV-34.2) |
| SRV-66.3 | What the text a driver saves of a check has in it | each way's median, spread, worst and mean, on its own laps and on those that all have; how many laps were left out and why; how far each lap was off, in order. No lap time, number of a lap, place, name, date or position | default applied 2026-12-25 | Enough to put several recordings side by side; a lap time could be looked up on a results page |
| SRV-55.1 | When Compare refuses a lap as of another road | Within one recording only where the kart went somewhere else altogether, tens of metres off; what may be GPS is compared, with a word. Between recordings and people by the road, the drift of GPS aside; a chicane that a strong unknown drift hides is let pass | default applied 2026-12-25 | [same-place.md](research/same-place.md): 385 of 1326 pairs of one real recording's laps were refused, 22 now, none of clean laps |
| SRV-55.2 | What becomes of laps kept out of the bests as off the line where only GPS left it | They say "GPS drift" and stay out: the drift moved their start and finish too, so the times are in doubt. Bests and what counts are as before | default applied 2026-12-25 | all 9 of that recording's are such |
| SRV-62.1 | Whose corner times a reader of a posted comparison sees | its author's: a comparison, a message, a take by voice and a duel carry where the author's browser had the two laps by their films (some 500 letters). It is used only within 9.5 m of GPS, goes when either lap's film is replaced, and is added later if the author's browser gets there later. The post says what its corner times go by | default applied 2026-12-25 | the author's words are about those times; working it out again took each reader 40 to 170 s |
| SRV-62.2 | Of a duel, where both drivers may have read the films | the latest of the two, and the page says in whose browser. Who wins a duel is counted by the server from GPS, as before | default applied 2026-12-25 | each has an interest in it, so it is said whose it is |
| SRV-62.3 | One shared placement of two public laps for everybody who compares them | not built | default applied 2026-12-25 | GPS can check a stranger's only to metres, and a metre is some 50 ms in a corner: [place-film.md](research/place-film.md), "For everybody" |
| SRV-62.4 | What tells one film from another | the seconds of the lap in it, and the file's own mark: the server's name for it, or its size. What browsers had kept before is read once more | default applied 2026-12-25 | another film with the lap at the same seconds was not noticed |
| SRV-90.1 | What the camera's accelerometer and gyroscope felt of the road, in Compare | for laps of the open recording whose GPS wandered, beside their films, in corners felt all through and where the films say the same; such a corner is level under 4.5 σ, no less than 150 ms. Lap times do not change | default applied 2026-12-26 | Made-up tracks it was not set on, 1398 corners (docs/research/motion.md): a true loss of 0.2 s told in 28.5 % for 15.2, of 0.3 s in 47.8 % for 40.5; not so by half 7 for 8 |
| SRV-90.2 | The same without films, or for two recordings | not used | default applied 2026-12-26 | Without films 24 corners told wrongly for 21; of two recordings 5.8 % for 0.6 |
| SRV-90.3 | Does it go with a post | no: it stays in this browser | default applied 2026-12-26 | What is posted, and lap times, stay as they are |
| SRV-90.4 | Built before a real recording was tried | yes; `web/scripts/motion-real.mts` tries one, and the note says what would take it out again | default applied 2026-12-26 | It holds on held-out made-up ones. The main session tried one real recording since: 158 of 194 corners felt, none by a sensor read beside the lap, so it stays; whether what it tells is so is not known |
| SRV-100.1 | From how much on a corner is where to start, on the web's first page of a recording and at the head of Coaching | from 0.10 s a lap. Under it the page says that no corner stands out, and names the largest with its figure | default applied 2026-12-26 | For a driver with nothing to mend the largest gap to the best lap is 0.08 s in the middle: the best lap was lucky somewhere. Of 54 such, 39 were sent to a corner, now 7; what it costs is more silence at faults of 0.1 s (12 to 37 of 126), and 9 of 126 are still sent to another corner than the one that costs (34 before), 5 of them at 0.1 s. No figure is changed (§39 of refused-2026-09.md stands), nor the desktop's or the report's |
| SRV-100.2 | A slow way out of a corner that costs more on the straight after it than any corner does | leads the page, where the exit is at least 3 km/h slower | default applied 2026-12-26 | Coaching times a corner from its entry to its exit, so that most of what a late throttle costs was in none; Stats had it all along |
| SRV-100.3 | Is the coaching's reason given where the thirds of the corner, or the laps braked later, say otherwise | no: then it is said what was measured, without what to do | default applied 2026-12-26 | Drivers who braked early were told to get on the throttle sooner, those who turned in late to brake later still: 20 of 126, now 2. Late apexes are still not named (§36, §37) |
| SRV-100.4 | A recording whose files this browser cannot reach | opens with all its laps from what is kept of it; the film is one choice of its file away, taken by its size. Nothing is written anew then but when it was opened | default applied 2026-12-28 | a phone keeps no link to a file, and asked for the film before it showed one lap: two of two stopped at it. A file of the same length and other bytes would be taken for the film |
| SRV-100.5 | A recording with no run of its day before it | is held against the last one of another day whose laps lie on it, and says that track, tyres and weather have a part in it; noted as unlike, nothing is made of it. Goes beyond SRV-103.4, which was of one day | default applied 2026-12-28 | four of four were told nothing of what they had set out to do. 36 made-up pairs with the fault still there, 4 to 8 % less or more grip: "you gained" in none; 18 mended: in 13 of the 15 whose advice was for that corner. Rain and other karts were not tried |
| SRV-100.6 | A corner driven right once, on the best lap, that a straight is lost by as well | is one figure, both together, and what is said to do is what the best lap measurably did otherwise there; it is no model of the kart and promises no gain | default applied 2026-12-28 | 0.13, 0.38 and 0.50 s stood for one corner. Rule set on 15 made-up drivers, tried once on 22 others: right for 20, silent for 1, wrong for 1 |
| SRV-100.7 | Which lap a film or a post is of, where none is named | the best one; a corner only while it is being looped | default applied 2026-12-28 | it was the one last looked at: three of three nearly saved the worst corner of their worst lap |
| SRV-100.8 | A start line that Pacer guessed, on the first page | is said, not asked: "Laps begin on the straight after corner N. Not there?". Another straight is one press, with the best lap from there beside its flag | default applied 2026-12-28 | on 92 made-up drives a line on the right straight moves the best lap by 0.042 s at most, on another by up to 0.34 s; web/docs/walks/2026-12-28-start-line.md |
| SRV-100.9 | What was kept for next time, when the driver moves the start line | goes with its corner at a track without a name; a named track's card is of all its recordings and stays as it is | default applied 2026-12-28 | the corners get other numbers and other places on the lap |
| SRV-100.10 | A film whose link a browser does not keep (iPhone, Firefox) | may be kept whole in Pacer, by the driver's press and with its size said; never by itself. Settings takes it out; a backup leaves it out | default applied 2026-12-28 | two of two chose it again on each day; it doubles the film on the phone, and no page is told how much is free there; web/docs/walks/2026-12-28-film.md |
| SRV-100.11 | How long a film will still take | never goes up: rounded up, it stands where the machine gets slower, and gives way to "takes longer than it looked" where that is much | default applied 2026-12-28 | a time that rose was believed no more |
| SRV-100.12 | What an unnamed recording is called once a lap of it is posted | by the track of that lap | default applied 2026-12-28 | it was "My track" the next day to four of four |
| SRV-100.13 | "Record" on a lap of a class in which nobody else has a public lap at that track | is not said; quicker than one's own earlier lap there it is a PB. What a profile counts as records stays as it was | default applied 2026-12-28 | who named a new track had a record and was 1st of 1 (SRV-101's second week, two of two) |
| SRV-100.14 | Whether a recording is of the saved track that lies at its place | only where one of its three quickest whole laps has that track's shape; of several the nearest in shape. A track saved before has no shape and is known by its place, as before; so is a drive without a whole lap | default applied 2026-12-28 | another layout at the place took the name in 108 of 108 made-up pairs, now in none; the same track keeps it in 94 of 94 ([first-asks.md](../web/docs/walks/2026-12-28-first-asks.md)) |
| SRV-100.15 | How much two laps of one circuit may differ over the whole lap | 6 m left between them once the drift of GPS is taken off, 7 m where the lap is said to be of that track; within one recording no limit | default applied 2026-12-28 | of 64 620 pairs of made-up circuits 270 passed for one, now 52; of 1784 pairs of one road 3 are lost |
| SRV-100.16 | A film that is chosen again because the browser keeps no link to it | is kept in Pacer by itself then, with its size said and one press to take it out; not over 4 GB nor over a tenth of the room. Goes beyond SRV-100.10 ("never by itself"), which holds for the first day | default applied 2026-12-28 | "Keep the film here" was passed by on the first evening by three of four; on the second day it is known to be wanted |
| SRV-100.17 | What of the videos made here may be taken out in Settings | the copies: saved films and lighter versions, but none of the last minute nor of the open recording. A post's own video stays | default applied 2026-12-28 | it was the largest part of the room, without a button |
| SRV-100.18 | Whose metres the recording's speed chart is along | the selected lap's own, as before, so that zoom, scrubbing and Measure mean what they say; every other lap, the gap, the corners and all marks stand where that lap has the same place | default applied 2026-12-29 | each lap along its own metres stood 4.1 m off its place in the middle of 28 561 made-up fixes (23 at most) and was drawn quicker where it was slower at 30 of 100 places where a difference shows; now 1.6 m and 12 (`npm run check -- chartplace`). By the film's or the steadier times laps are laid by their share of the lap, about 2.5 m |
| SRV-100.19 | What a mouse that rests on a table of figures brings | the figure's own few words, and nothing for the table as a whole: that text is the desktop's, says how it was measured and on whose recording, and lay over a third of the window. What a table is stands behind its "i" | default applied 2026-12-29 | two of two met it at "Every lap, every corner" ([a week at a desk](../web/docs/walks/2026-12-29-desk.md)) |
| SRV-100.20 | When a saved track is given up although it lies there | where GPS caught no more than one lap in three by its line of those that another line counts, and that one at least two. The laps then begin elsewhere, the page says so, and none is of that track's times | default applied 2026-12-29 | with no GPS at the line there was no lap at all; a bridge behind the line, or a line missed now and then, keeps the track ([as-filmed.md](../web/docs/walks/2026-12-29-as-filmed.md)) |
| SRV-100.21 | Which lap is the best where none is without a hole | one that begins and ends in the open; never one whose start or end the receiver made up, which its leap back gives away. Then there is none | default applied 2026-12-29 | no time is better than a wrong one ([as-filmed.md](../web/docs/walks/2026-12-29-as-filmed.md)) |
| SRV-100.22 | A lap that passes half its places again, going the same way | is several rounds in one, and out, whatever the median says. The desktop goes by the median alone | default applied 2026-12-29 | where all laps were such, one of seven rounds was the best ([as-filmed.md](../web/docs/walks/2026-12-29-as-filmed.md)) |
| SRV-100.23 | A lap in the rain, twice as long as the dry ones before it | stays out of the count where it is more than 1.6 times the middle lap, or under half of it where the track dried, as on the desktop; the page says which and why, and that the best may be among the quick ones | default applied 2026-12-29 | whether it is rain, a stop on the way or a slow kart in front no GPS can say ([as-filmed.md](../web/docs/walks/2026-12-29-as-filmed.md)) |
| SRV-100.24 | A recording kept before the app knew better | is read again only by a press, after it is said what would change; the line stays until it is answered, and then does not come again. A best lap that would move by less than 0.05 s, with as many laps, is not asked about. It is read by the start line and the track it had, whatever was saved there since; where GPS never caught that line, that the laps would leave the track is said before the press | default applied 2026-12-29 | said once and gone, a wrong best lap would be overlooked for good; a hundredth is less than GPS knows (`web/src/analysis/newer.ts`) |
| SRV-100.25 | A lap that was posted with the old time | stays; the recording says that it stands there, leads to it, and offers to post the right lap. No replacing in one press | default applied 2026-12-29 | a posted time is never changed (`PostEdit`), and what others wrote under it goes with the post: that is said where one deletes it |
| SRV-100.26 | A day's files put in at once | the newest opens, and the others are kept in the library by one press, after it is asked whether they are one's own; not by themselves | default applied 2026-12-29 | a card or a folder may hold another driver's laps, and what is kept counts for one's best times: which is whose no file says (`web/src/app/keepOthers.ts`) |
| SRV-100.27 | A recording that somebody else drove | gets that driver's name on the day's page, for all of the day's that are left out at once. It stays in the library and in Compare, and counts for none of one's own bests, days, "last recording" and next steps. Private, in the backup | default applied 2026-12-29 | one camera goes to and fro between friends, and two of two new people had the friend's lap for "your best lap of the day" ([one-day](../web/docs/walks/2026-12-29-one-day.md)) |
| SRV-100.28 | Several recordings put in at once | all are read at once and stand on the first page by their time of day, with laps, best and "Not me"; kept they are by one press still (SRV-100.26) | default applied 2026-12-29 | one run opened and looked like all of it: four of four stopped there ([one-day](../web/docs/walks/2026-12-29-one-day.md)) |
| SRV-100.29 | Posting a lap that somebody else drove | is asked about before it goes out: "This was driven by Tom. Post it as yours?" Nothing more | default applied 2026-12-29 | whether a lap may be posted as another's, or in another's name, is the owner's to say |
| SRV-100.30 | Which kept laps go when there is no room | those of the recordings opened longest ago, as before, but one's own best at each track, each way round, goes last | default applied 2026-12-29 | two of two could not open their best lap of August: 60 newer ones had taken its place, and the film was long gone ([season](../web/docs/walks/2026-12-29-season.md)) |
| SRV-100.31 | Removing several recordings | picks stay while one searches on; the sheet names the days, and leaves out one's best at a track unless "all" is pressed | default applied 2026-12-29 | fifteen took three presses each, and a best that goes with its day is not seen again (`web/src/social/Library.tsx`) |
| SRV-100.32 | Whether a driver may leave a lap out | yes, any but the last that counts, by their own word and with no reason asked. It counts for no best, usual lap or corner, says "left out by you", and counts again by one press. A lap posted from it stays posted. Not on the desktop | default applied 2026-12-29 | two of two gave up on a lap behind a kart that had spun; what is refused in refused-2026-09 §14 is that the app does it by itself ([a name](../web/docs/walks/2026-12-29-a-name.md)) |
| SRV-100.33 | A track that others call otherwise | has the driver's own name for them alone, kept in their browser and sent to nobody; beside it stands what the others here call it | default applied 2026-12-29 | a name that went to the others would take theirs away, and one that must be theirs was looked for in five places by two of two |
| SRV-100.34 | Which time stands at the head of a recording | that of the lap that is open, with how far off the best it is | default applied 2026-12-29 | four of four took the best one's for it |
| SRV-103.1 | Files that a name joins, but where neither the place nor the GPS clock goes on from one to the next | are recordings of their own; which is open is said, and the other is a press away. Without a sky at the seam nothing is claimed and they stay one | default applied 2026-12-27 | every camera counts from 1: chapter 1 of one kart went on with chapter 2 of another, two drivers' laps in one table. Within 5 s and 30 m or so of each other two karts cannot be told apart |
| SRV-103.2 | A phone that locks while a recording is opened | the screen is kept on for as long as it reads; what was cut off is read once more when somebody looks again, not in the dark | default applied 2026-12-27 | the page called the file broken, or waited for good |
| SRV-103.3 | Slower at the slowest point AND at least 0.30 s longer on the brakes than on the best lap | the brakes are said first, the speed after. "Be done with the brakes sooner" only where nothing is lost on the way in, "brake later" where most is; else the advice stays "carry more speed there" | default applied 2026-12-27 | of 293 made-up drivers those too slow at the apex and nothing else braked 0.25 s longer at the most, those who braked into the corner 0.40 to 0.93 s; of 360 more the former up to 0.35 s. No figure, corner or order changes |
| SRV-103.4 | A run beside the run before it | only of one day, the last that had ended two minutes before this one began and whose laps lie on these; every corner is read (new evidence at refused-2026-09.md §38), and the track needs no name. Under five clean laps in either: the best lap alone. One corner that is another road: another layout, and nothing is said. Noted as unlike (weather, tyres, kart): the two lap times stand, and nothing is made of them | default applied 2026-12-27 | at a track without a name nothing was said of the run before, at one with a name "can't say" for want of a note on the weather. Between two days it stays as it was. A friend's recording between two runs cannot be told from one's own, so it says "the run before", never "your last" |
| SRV-103.5 | What the last advice brought | "you did" only where the drive is measured to have changed (braking 3 m later, 2 km/h more), "gained" only where the corner did by more than GPS can tell, and "from this" only where by more than the rest of the lap did. "Last time Pacer said" only where that page was opened before this run began (a new field of the record, `first`); else "In that run corner 5 cost you most" | default applied 2026-12-27 | 180 made-up pairs: brought time in 69 of 84 that were mended and whose advice was for that corner, in none of 56 that were not. On a track that got quicker 3 of 24 that were not mended are told "you did", none that it brought time |
| SRV-103.6 | The one thing to take into the next day | what the last run's first page names, if it names a corner; else what an advice brought that day, one lost again by the evening first; else that there is none | default applied 2026-12-27 | 60 made-up days: with one corner open to the end 17 of 24 are sent there, 2 to what they had learned and 5 nowhere, none to another corner; with nothing the matter 3 of 12 are sent somewhere, by a page that named 0.10 to 0.12 s (the floor of 0.10 s is the owner's to change) |
| SRV-103.7 | What got better, what did not | a corner with the straight after it, the last run beside the first for a gain, beside the quickest run for a loss, as the table shows it; runs noted as unlike are not held against each other, and it says that track and tyres are in it | default applied 2026-12-27 | said against the first run alone, "nothing got slower" stood over a table that showed two corners slower: both readers named it. 17 corners of some 480 are named that nobody drove otherwise |
| SRV-103.8 | Whose runs they are | every recording of that day in this browser that lies on the same track; one can be left out, which the address keeps and nothing else | default applied 2026-12-27 | a friend's recording cannot be told apart from one's own. Two karts filmed at once are never both in it |
| SRV-103.9 | How sure the one thing for the next day is | under 0.15 s, and named by one run alone of three or more, it begins with "Maybe" and says that it may be chance; not where the day itself shows the corner slower at the end | default applied 2026-12-27 | 60 made-up days: of 4 sent to a corner for nothing 3 had it named by one run, of 17 sent to the right one 2. The floor of 0.10 s stays the owner's |
| SRV-103.10 | No corner to name | said on the first page alone, against one's own best lap, with what to do and its button ("Compare this lap"); at the head of Coaching no more, where the corners show it | default applied 2026-12-27 | it stood in two places of a recording and gave somebody with one heat to go nothing to do. "Look at your quickest run" was tried for the day and left out: in 8 of 9 made-up days another run was level with it |
| SRV-103.11 | Who of several drivers got better most in a day | is not told | default applied 2026-12-27 | the shared day has each driver's one quickest lap, not where they began: most share one lap, and a session's first laps are slow for cold tyres, not for want of skill. It would name whoever warmed up slowest. New evidence would be two shared sessions of each on that day |
| SRV-103.12 | What a driver's own page begins with | each track with one's best time there and its day; the rest in parts with words: Laps, Progress, Goals, Saved. Old addresses lead where they led | default applied 2026-12-28 | of the pages outside the club it had the most halts of the 639 that nobody had mended (web/docs/walks/2026-12-28-own-page.md). Laps in pictures came first and told neither track nor day |
| SRV-103.13 | "Quicker than on" beside a best time | only against the first lap there in the same conditions on another day, and not where Compare calls the two level (clocks and lines); otherwise "the best of n laps" | default applied 2026-12-28 | dry against wet is not progress. A day is that of driving only where the driver told it; else the row says "Shared" |
| SRV-103.14 | Who follows one, by name | shown to that driver alone, from the figure on their own page; others see the number | default applied 2026-12-28 | they are named in Activity already, so nothing new is told; a list open to all would be |
| SRV-103.15 | What was taken off one's own page | "Driven" (the runs are in Library), "Whose lap to learn from" (at the end of Progress now), all but three of one's comparisons (the rest under Mine in Comparisons), signs without words for the parts, one's own name under one's own comparisons | default applied 2026-12-28 | said twice, or not understood by new people |
| SRV-103.16 | What a corner on a lap's page is held against, without a press | the quickest lap of another driver there in the same class and conditions; under it in grey, only where GPS can tell, the reader's own best, or to the driver and to whoever has none the driver's lap of a day before | default applied 2026-12-28 | over 419 made-up laps one's own other lap is too near to tell in every corner, and against the best of everybody in each corner 2 % are quicker; the quickest lap says something of 39 %, both ways, and can be looked at (web/docs/walks/2026-12-28-lap-page.md) |
| SRV-103.17 | What the page says of all corners together | the whole gap first, by SRV-97.6, then the corners lost and won, the last corner by name; what is left over is not explained | default applied 2026-12-28 | without the gap a lap 0.37 s behind read "as quick in every corner"; where the rest lies only Compare works out |
| SRV-103.18 | "As quick as" is no praise | it says that GPS cannot tell the two apart there, with the limit under the list; no corner is called good | default applied 2026-12-28 | "What you nailed" stays refused (refused-2026-09.md §30): that was a rule over many passes of one driver, this is one lap beside another |
| SRV-103.19 | Where the comments of a lap are | beside it from 1000 px on, and from 768 while they are open, the lap making room; a sheet on an upright phone alone | default applied 2026-12-28 | at 820 and 1024 they lay over the film they are about, and took 378 of 390 px on a phone held across (SRV-105) |
| SRV-103.20 | Which lap Share in a recording offers | the best; the menu that names a lap posts that one | default applied 2026-12-28 | it offered the lap looked at last, and a slow one went out (SRV-101's week) |
| SRV-103.21 | What a track's page says before its lists | five short rows: length, corners, way round and other layouts; what a usual lap is; one's own place; the one corner to work on; who drives there and when. The picture is a third smaller on a phone | default applied 2026-12-28 | two of two looked for each and none of it was there: 11 dear halts in 9 tasks, 2 and 3 after |
| SRV-103.22 | What a usual lap is | between which times the best laps of the middle half of the class's drivers are, in any conditions, as the leaderboard has them; from four drivers on | default applied 2026-12-28 | an average is pulled by whoever tried once; and an ordinary lap is nowhere to be had: people share their best |
| SRV-103.23 | What makes two tracks layouts of one place | the same name but for words such as Short, International or Reverse, and no two different countries; two halls of one chain are two places | default applied 2026-12-28 | nothing else ties them: a track has no address; a wrong "other layout" is worse than none |
| SRV-103.24 | What a track's page tells of a club's days | those told to the club, to its members alone (the owner's choice 5); those planned in it, to whoever reads them on the club's page; else that members see its days | default applied 2026-12-28 | every dear halt that is left is this one, and it is his to change |
| SRV-103.25 | "The best of everyone" under a track's corners | gone, with its table; who is quickest in each corner stands above it as before | default applied 2026-12-28 | nobody drove that lap, and a best of many is luck in part (docs/walks/2026-12-28-lap-page.md); none of the six who walked named it. It is one commit to bring back |
| SRV-103.26 | How Compare stands in a computer's window | from 1200 x 700 and with a mouse: films with the curves under them, at the right the map, what to try and the corner's figures, all without a scroll; what else is told of the laps is under it. One lap alone, letters from 120 %, lower windows and fingers keep the old page | default applied 2026-12-29 | 12 of 14 never had the picture with the curve and the figures; of two drawings the one with fewer small halts (web/docs/walks/2026-12-29-desk-compare.md) |
| SRV-103.27 | Which corner the figures are of while none is chosen | the one that plays, else the one that costs the most: one answer for what to try, the figures and the next corner by key or arrow (compare/lit.ts) | default applied 2026-12-29 | the first press on "next" led to the corner that was lit already: five of five read it twice |
| SRV-103.28 | "Post comparison" at a computer | in the row of the laps, as quiet as Send beside it | default applied 2026-12-29 | five of fourteen: the loudest button over an answer one only wants to read; "Keep for next session" is what is loud now |
| SRV-103.29 | How a lap's page stands in a computer's window | as a recording does: film, track, at the right the corners or the comments, the curve under the film, all in one window from 1200 x 600 and with a mouse; the menu at the left is narrow there. Larger letters, tablets and the lap's own analysis keep the old page | default applied 2026-12-29 | curve and track were two screens under the film, and two of two went there each time (web/docs/walks/2026-12-29-desk-lap.md) |
| SRV-103.30 | What a lap's page shows first at a desk, the corners or the comments | the corners; the comments are one press away and say how many they are, and whatever leads to one opens them | default applied 2026-12-29 | both who walked the old page asked that the comments give way |
| SRV-103.31 | Whose lap is on the curve of a lap's page at a desk | the one the corners are told against, with a switch to take it off; no gap is said there, and the other laps are behind "Compare" | default applied 2026-12-29 | the curve had one's own line alone beside words about what the other does; the three chips over it led away |
| SRV-94.1 | A merge into `web/main` whose files are, to the byte, those its pull request was green with | is not checked a second time; anything else is, and so is the pull request of a batch into `main` | default applied 2026-12-27 | 41 of 45 merges were such, and their second runs took 38 % of all machine time while pull requests waited. They also met failures by chance, in 4 of 27: those are better met in the pull request |
| SRV-94.2 | A slider that moves by itself, read by a screen reader | once it has stood for 1.5 s, in every place as in the player | default applied 2026-12-27 | After 0.3 s it was read out in the middle of the lap on 17 of 48 pages |
| SRV-94.3 | A comment sent while the one before is still being posted | goes right after it, if nothing was written since; else it waits in its field for the next Enter | default applied 2026-12-27 | It was passed over without a word |
| SRV-94.4 | What a driver sent, and nobody answers | asked again under its own key for 45 s, or as soon as the line is back, and the foot of the page says "Not sent yet"; then the page has it back with every word | default applied 2026-12-27 | One lost answer made 7 of 9 kinds say "not sent" of what was there; the server takes each of them twice as once, so it needs no table for it |
| SRV-94.5 | A page closed while something is on its way | it is kept in that browser, for its own driver, a day at most, and sent at the next opening; signing out throws it away | default applied 2026-12-27 | 9 of 10 kinds were lost without a word |
| SRV-94.6 | A page that was half loaded when the line went | its files are asked for again until they come, and once the line is back the page is made anew, unless something is written in it, a sheet is open or a film runs | default applied 2026-12-27 | "This page didn't load" stood there until one left it |
| SRV-94.7 | Which jobs a change to `web/`, `server/` or `changes/` starts | those that read one of the changed files, found through the imports as they stand (`web/scripts/what.mjs`); a line for the changelog alone starts none but `text` | default applied 2026-12-27 | Over 80 pull requests 873 jobs in place of 1046, and none left out that had work; jobs waited up to 15 min for a machine |
| SRV-94.8 | Whether main tests a tree a second time that its pull request has just tested | no: the shards are not run again after a merge whose very tree the pull request's newest run tested green; the required check proves them from that run's records and links to it. The soak and slow tiers run as ever; tags, the weekly run and runs by hand run everything; and where a record or one of main's caches is missing, a record is red or of another tree, or anything is unclear, the shards run | default applied 2026-12-29 | GitHub dropped 68 of 169 Macs asked for in three days; all of the last 20 merges had their pull request's tree, and 13 of the runs after them were red, mostly for want of a Mac. Taken back by removing the job `proved` from `ci.yml` and the shards' `if` |
| SRV-94.9 | A CI run that is red only for want of a Mac | it is asked for again by itself, at most six times, and says so (`ci-again.yml`): only where a job was dropped before its first step, on no machine, and every other job is green or skipped; never a fork's run, nor one a newer has replaced. What ran and is red stays red, and nothing beside it is asked for again either. It runs from `main` alone; its token may start and stop runs of this repository, for GitHub has no smaller right, and no more | default applied 2026-12-29 | Of 101 red starts among the last 100 runs 93 were red for this alone, and each waited for somebody to press "Re-run failed jobs". That GitHub tells of the end of a run it started for this token, and so of the second to the sixth asking, is to be seen at the first such run. Taken back by removing the file |
| SRV-95.1 | What stands first under the films of Compare on a phone | what to try in the corner and its button, then the gap of the whole lap, then posting and sending. The box keeps its room while it comes in, so that Send and Post stay where they are (SRV-83.4). One button is the loud one: "Post comparison" is plain where there is something to try | default applied 2026-12-27 | the button was up to 199 px under the bar at the foot; 844 px high, or 664 in a browser with its bars, it is in sight now |
| SRV-95.2 | A short screen, 700 px and less as the page is come to | the line of figures under the films is left out where there is something to try; the table under Corners has them | default applied 2026-12-27 | with it the button is out of sight |
| SRV-95.3 | SRV-90.3 again: does what the camera felt go with a post | what it says of the two laps' places on one another does, with a mark that both are of one recording and where it was felt well enough. The jolts do not, nor any place on earth or time. Only the driver of both laps can say so; lap times do not change | default applied 2026-12-27 | the driver was told of a corner, the readers "level": [motion.md](research/motion.md), "With a post" |
| SRV-95.4 | Laps of one recording on the line of a track | all without the drift of GPS or none, whichever lies nearer together, as where there is no line | default applied 2026-12-27 | on the track a lap had brought the sensor counted in 0.1 % of corners, now 18 %; by GPS alone 71 were told that were not so, now 20 of 687 |
| SRV-95.5 | Two laps of a recording too short to know that its GPS drifted | asked as two recordings are (SRV-59) | default applied 2026-12-27 | 3 m of drift: 39 of 43 corners told were not so, now 5 of 8; a steady receiver is told the same: [same-place.md](research/same-place.md) |
| SRV-98.1 | Codes to an address somebody keeps asking for | 8 mails a day from one network, 60 from all strangers, the first 20 with six digits and then twelve; a browser that was in the account has a share of its own; 300 to strangers on one line, 900 by IPv6 | default applied 2026-12-26 | One stranger locked an owner out until the next day; now a device that is new still gets a code after three networks. Guesses open to strangers stay 100 in a million a day |
| SRV-98.2 | "Take everything out" asks who one is; a mail when a new device signs in | yes, as closing does; yes, without a link and without an address on the net | default applied 2026-12-26 | Whoever sat at an open computer had all of it in one file |
| SRV-98.3 | What an account may do in its first week | 1 GB for films, 100 laps, 300 messages, 80 comments, 100 follows, 10 reports, 3 clubs on the first day, growing evenly to all of it after seven | default applied 2026-12-26 | Accounts cost nothing to make. Five laps with films, the largest there can be, are 0.6 GB |
| SRV-98.4 | What one person and one line may cost in a day | 60 million rows read, then 150; a line 600 million for guests and new accounts and 2,000 for all; bytes written, films and accounts too (docs/SAFETY.md) | default applied 2026-12-26 | The dearest question reads 938,550 rows with 20,000 drivers: one visitor cost some $90 a day, now about $2, by IPv6 $6, and a little more for each account. Every page once is 2.6 million |
| SRV-98.5 | Turnstile and Cloudflare's rate limit | built and off, in a small window at a host of its own, `check.` before the page's, so that the page stays cut off from every other | default applied 2026-12-26 | At the page's own address a foreign script could have taken the page over: tried. Tried against a stand-in alone |
| SRV-98.6 | Is a server without them shut | no: its log and staff's page say that it is not for strangers | default applied 2026-12-26 | It can be tried so by people one knows; but nothing keeps others out yet (docs/OWNER-CHOICES.md, 2) |
| SRV-98.7 | What becomes of a report | whoever reported hears of it ten minutes after it was settled at the soonest; the name and address they typed go 180 days after; the log of staff stays | default applied 2026-12-26 | Staff may take a decision back at once |
| SRV-98.8 | "Who can message me: People I follow" | only its words changed: "People I follow, others ask", "Nobody new" | default applied 2026-12-27 | It let strangers ask and did not say so; whether they may is the owner's to change |
| SRV-98.9 | What a voice may be | WebM or Ogg with Opus, MP4 with Opus or AAC, one track, cleaned on the server; anything else is refused | default applied 2026-12-27 | It is what browsers record; what is not known cannot be cleaned |
| SRV-98.10 | In which order staff see open reports | those that wait the longest first, a report made again since its first time; settled ones the latest first | default applied 2026-12-27 | With the latest first whoever sends many buries the others. The other way round it holds too: behind 5,000 junk reports a new, urgent one stood on page 167 (SRV-102). A second order, latest first, for staff to choose would answer both; not built |
| SRV-98.11 | A track nobody drove for all to see, in a club | its name, a day planned or a contest there are for the club's people alone; a contest for everybody is not made there | default applied 2026-12-28 | Such a track is told by nobody's page either; a club told it to everybody |
| SRV-98.12 | A club looked at as others do | as anybody, signed in or not; its drivers' pages and laps open too, as a stranger has them | default applied 2026-12-28 | Who follows a driver sees a little more; one look is easier to understand than two |
| SRV-98.13 | Who reads a race day of a club | who is in the club; nobody else learns that there is one. To anybody else it goes as text, by the hand of who runs the club | default applied 2026-12-28 | Most of the forty who stand there have no account and were never asked; some may be children |
| SRV-98.14 | Who writes and corrects a race day | whoever made the club; a driver can say "That is me", and write to them that something is wrong | default applied 2026-12-28 | As with what a club is told (SRV-99.10); a second pair of hands is one column and this rule |
| SRV-98.15 | A time that was wrong | it is struck out with a reason, never changed; what is struck out or put in after the results are final is listed for everybody | default applied 2026-12-28 | Whoever lost a place asks why, and a week later nobody remembers |
| SRV-98.16 | How the day is reckoned | the places of the heats added up, the fewest first; level: the better single place, then the better last heat; no time in a heat: one place after its last | default applied 2026-12-28 | Times of two heats are not held against each other: it may have rained in one |
| SRV-98.17 | What a typed time counts for elsewhere | nothing: no lap, no board, no record | default applied 2026-12-28 | As SRV-66.2: it is a timekeeper's word, not a measured lap |
| SRV-98.18 | Who helps on a race day | whoever runs the club lets members type, for that day alone; each time says who typed it. They let nobody else in and delete nothing; who leaves the club, or is blocked, types no more. Goes further than SRV-98.14 | default applied 2026-12-28 | Two timekeepers are usual; a slip is settled sooner when one knows whom to ask |
| SRV-98.19 | A kart that is changed | counts from a heat on; the heats before keep theirs. A time typed for a number that is somebody else's by then is asked about, not moved | default applied 2026-12-28 | A phone without a line has not heard of the change, and only a person knows who drove |
| SRV-98.20 | Whether a race day and a day at a track are one thing | one list and one button, two kinds in the store | default applied 2026-12-28 | One page for both would have the names of a race, most of them of people without an account, on an address that is open to strangers |
| SRV-98.21 | A quicker lap that is not in a challenge | its driver alone is told of it and why, with the choice of who can see it: three at most, the quickest of each reason. One posted a week before or after is spoken of only to who has none in it | default applied 2026-12-29 | It may be a lap that only they see. Whoever runs the club reads the general rule, and has to ask the driver |
| SRV-98.22 | Whether two tracks are two layouts of one place | by their names: one begins with the other ("Cinder Loop", "Cinder Loop long") | default applied 2026-12-29 | The server keeps no position of a track, and none is to be kept for this. Another name is missed, and nothing false is said |
| SRV-98.23 | More days for a challenge that others have a lap in | not to be had, as before (WEB-173.2); it is said before it is made | default applied 2026-12-29 | One person of two wanted it. It would be fair only if all of them hear of it |
| SRV-98.24 | Who may change a challenge once somebody else is in it | its maker its name alone, also where they blocked whoever is in it; they can still end it early, and that they did is said to everybody | default applied 2026-12-29 | Who was behind could block the leader and then move the end or delete it. To end it while one leads oneself is still possible, and is now to be seen |
| SRV-98.25 | Who looked at a collection | whoever says so, by a button under it: told to its owner alone, and taken back with the same button. That somebody opened it is noted nowhere, and that is said to the owner | default applied 2026-12-29 | A coach wants to know; whether it is noted by itself, for those who once allowed it, would be the owner's to choose. To press it is the consent, for this once |
| SRV-98.26 | A collection sent to two people | is seen by whoever may see it: all followers, or everybody. It says so before it is sent | default applied 2026-12-29 | "Those two alone" would be a fourth audience, in every place that asks who may see what. Not begun without the owner |
| SRV-98.27 | What a club's page shows its people first | what is next, with who comes; then what was last: of today whatever it is, else a race of the last two weeks before laps some posted since; then news, then challenges as lines | default applied 2026-12-29 | Four of four sought the next day or their race, and found yesterday's laps over both |
| SRV-98.28 | Where one asks somebody into a club | in its menu and beside its drivers; large on the page only while one is alone in it. In place of the first button of every part (SRV-101) | default applied 2026-12-29 | It was the brightest thing on five parts, and is sought a few times a year |
| SRV-98.29 | When a club drives next, for a friend who is invited | it stands in the words that go with the link: day, hour, track and how many come, no names. Whoever sends it reads them first and can change them or take them out. A track that only its driver knows of is not named. The page and the link tell no more than before | default applied 2026-12-29 | It is what they come for. Words a member sends open nothing to anybody else, and there is nothing to take back. Whether the page may say it is the owner's (OWNER-CHOICES 24) |
| SRV-98.30 | What a browser keeps of others once somebody signs out, or leaves a club | nothing: race days with everybody's names go, and half a message; what was typed on a race day and never sent stays till they are back. Their own recordings, goals and settings stay under their name, as since SRV-18 | default applied 2026-12-29 | The names of forty people lay in a browser at the track. Whether one's own things stay is the owner's (docs/OWNER-CHOICES.md, 25) |
| SRV-98.31 | Two who use one browser, and films kept there | each has their own: neither counted, swept nor taken out by the other; with the account they go | default applied 2026-12-29 | The second to sign in deleted the first one's film within minutes |
| SRV-98.32 | The name of somebody one has blocked, on a race day | stays with its times, without their account | default applied 2026-12-29 | It was typed by who runs the club, and results with a hole in them are wrong for everybody |
| SRV-98.33 | Who of a club got quicker this year | said under its ranking to who is in the club, at the track and in the class that is open: whose best day there is of this year, in the words of their Progress (SRV-97.11), of public laps alone. Who is no quicker is counted and not named | default applied 2026-12-29 | Two of two looked for it in all five parts. It is no lap that was not to be seen before; but a list of who got no better is nobody's to read. Not of one day (SRV-103.11) |
| SRV-98.34 | A timekeeper's table with a time for each heat | is read one heat at a time: who pastes it says which column that is, by the times of its first line. A line with another number of times is left out and shown | default applied 2026-12-29 | Two of two typed 19 lines by hand. To guess the column by the number of the heat gives a wrong winner without a word, where a table has the total or the gap in it |
| SRV-102.1 | A settled report, pressed again | not open again for 30 days by the same person, unless it or its author's profile changed, or when it was settled it was closed, gone or said something else. Told in words with a link to a lap, a driver, a club, a challenge or a comparison it is open again; of anything else that is a new report. What a driver or a club does since is no change: that is reported itself | default applied 2026-12-27 | Else one person kept a thing before staff for good |
| SRV-102.2 | What a reporter keeps of what they reported | that they did, and its words only while they may see it anyway, looked up for the latest hundred. Staff keep the copy | default applied 2026-12-27 | To report was a way to keep what was hidden or taken back |
| SRV-102.3 | Problems told in a day | a hundred a line (three hundred a /48 of IPv6), and ten a person with an account, who after a week does not count for the line. In an hour sixty from one address without an account, and five a person with one. Sign-in codes: 200 an hour from one address (a /64 of IPv6), where it was 60; a browser that was in the account is not counted | default applied 2026-12-27 | It was ten for each of 65,536 networks, enough to fill the database within days; and ten for a whole paddock behind one address |
| SRV-102.4 | Staff and what is about themselves | another of staff decides, where there is one; who reported it they do not see. Not of a problem told in words without a link we can follow: nobody knows whom it is about | default applied 2026-12-27 | One alone has to be able to |
| SRV-102.5 | That a browser shares codes with who was signed in there | left: at a shared computer it can be found out, for three mails to it, whether an address was in there | default applied 2026-12-27 | Else nobody could be told that three codes are on their way |
| SRV-102.6 | News that was taken back and is done again | for a day it stands where it stood, and is not counted anew: a like, a follow, a reaction, a name in a caption, one and the same comparison, and whoever goes past the same lap | default applied 2026-12-28 | One person could ring another's bell for as long as they liked; since those who follow a driver hear of it too, all of these at once. No longer than a day: a lap taken back for a fault must not keep the true one after it quiet. What is new each time (a comment, a duel, another comparison) has a limit of its own, as before |
| SRV-102.7 | A lap opened, or put into another class, again and again | twelve times an hour each, and four hundred openings an hour of all of one's laps; to close one is never refused | default applied 2026-12-28 | Each time up to a thousand are told anew, eight rows and more each |
| SRV-102.8 | One's own page and laps as others see them | as anybody or as a follower, answered by the server for such a reader; whom one blocked, and who blocked one, is left out, though others do see them there | default applied 2026-12-28 | It must show nobody more than they may see themselves: with them in it, one would read those who blocked one. Whom one only muted is there |
| SRV-102.9 | What one's best is where the quickest lap is for few | for oneself it counts (badge, gaps, head to head, who went past); for everybody else, and on every leaderboard, it is as if there were none | default applied 2026-12-28 | One's own page called a slower lap the best, and put one behind a rival one is ahead of. That one's own table and the rival's then differ is meant: theirs would else tell of the lap |
| SRV-102.10 | Who may write | a fourth choice, only people I follow: nobody else can even ask. What a new account starts with stays: others ask | default applied 2026-12-28 | Three of three who wanted just that chose "Nobody new", which shuts out those they follow too |
| SRV-102.11 | How long two films wait for the line before a corner | until the rest of the corner comes in time, by how fast it comes; of more than a corner four seconds at the most | default applied 2026-12-28 | To begin at once and stand again a second later was worse for who walked it than to wait and be told how far it is |
| SRV-102.12 | A corner's name pressed on the line under the films | that corner, from before it until out of it, as by the arrows; the line itself still leads to the place pressed. In a corner the names are no buttons | default applied 2026-12-28 | Nearly all who walked it pressed the name for the corner, and were in the next one before they had looked |
| SRV-102.13 | Whether closing an account can be undone | for 14 days, by its own person alone: they sign in, are nobody everywhere, and may bring it back, take everything along or delete it at once. To everybody else it is gone from the moment it is closed, as an account that staff has shut is. Whoever wants no days has none. Then it is deleted; copies for a breakdown keep it up to 30 days more, and the page says so. Changes SRV-4, which had no days | default applied 2026-12-28 | Both who walked it on the old way wanted it back the next day; a stranger at an open computer could end years of laps. Fourteen: a holiday fits in, and it is well under the month that the law gives |
| SRV-102.14 | What comes back with it | all that was there: laps, films, words, likes, reactions, who they follow and who follows them, clubs, duels. Not what stood of them in others' Activity, and nothing of what others deleted meanwhile. Staff can shut it while it is closed; then there is no way back by oneself | default applied 2026-12-28 | News of a week ago told anew is no news |
| SRV-102.15 | What is taken along | one zip: a page to read, the films as they are, all rows as data. Comments of others under one's own laps are in it with their names, as one reads them there; what others wrote in messages is not | default applied 2026-12-28 | A file of data alone was opened by nobody on a phone. A comment under one's lap was said in the open; a message was said to a few |
| SRV-102.16 | What another account takes in from it | one's own laps: line, telemetry, time, words, setup, film; each once, for oneself alone unless chosen otherwise, dated today unless a day was given. Not comments, likes or followers | default applied 2026-12-28 | Those are other people's. A record is nobody's by a date out of a file |
| SRV-102.17 | A lost phone or computer | one press signs every other device out and removes all passkeys, where there is an address; a code to that gets in | default applied 2026-12-28 | Which passkey is on which device a server cannot know, and two of one name were guessed at |
| SRV-102.18 | Who is told when the server is in trouble | all staff, by mail: as it begins and once a week as long as it lasts; that the clean-up has stopped is noticed by whoever asks something next | default applied 2026-12-28 | `#/staff?health` said it only to who looked. Errors that pass are not mailed: a mail a day is read by nobody |
| SRV-102.19 | A database that fills | from 80 % staff is told, from 90 % new accounts save nothing, from 95 % nobody shares a lap; reading, words, leaving and taking along go on, also when it is full to the brim | default applied 2026-12-28 | Full, every tenth question failed, the record books each time, and "Take everything out" too, when it is needed most |
| SRV-102.20 | Who closed the account after the backup that is put back | closed again by the first clean-up, by a note beside the films: an id and a day, for 31 days | default applied 2026-12-28 | Else a restore showed them to everybody again. A lap or comment deleted since does come back: the page says so, and that everybody is written to |
| SRV-102.21 | How the settings of a release are made | out of a sheet of ten lines, by `release.mjs`, which starts them here before anything is sent; it deploys nothing | default applied 2026-12-28 | By hand it was some thirty lines of configuration that nothing looked at before the first visitor |
| SRV-102.22 | A backup each night by itself | not built: ten minutes by hand, and a mail after 26 hours without one | default applied 2026-12-28 | It needs a machine that is always on and a token that can read everybody's messages: the owner's to decide |
| SRV-102.23 | One's best in the social contract | on a server by all the laps whoever asks may see, of the store on one machine by public ones, as before | default applied 2026-12-28 | SRV-102.9 changed the server and not the cases that hold it, and no job ran them. With one person at a machine there is nobody from whom a lap is kept, and that page is at its size |
| SRV-102.24 | What others' open pages hear of a lap that few see | nothing, unless they could see it: neither that it went, nor that anything about a duel moved | default applied 2026-12-28 | "Delete all my laps" told every follower the ids of the private ones too, so how many there were; a mute or a block told those of laps for followers and of hidden ones; a comment naming somebody under a private lap made their page look |
| SRV-102.25 | What who helps on a race day may not | take out anybody who has a name (a kart without one only once all its times stand with a named driver); change names once it is final; name the day, move it, or say that final is not final; type after the third day, nor after the race is put on another day (more than three days later, or once it was over), unless they are let again. Makes SRV-98.18 exact | default applied 2026-12-29 | One member with a grudge could take out forty drivers with all their times, without a trace, and years later still |
| SRV-102.26 | "That is me" said again and again | till who runs the club has said twice that it is not them; then they are to be asked. A helper's "no" does not count | default applied 2026-12-29 | Who runs the club said "It is not them", and it was said again at once, for ever |
| SRV-102.27 | Another's lap out of a file somebody changed, handed in as one's own | is not found out: it is a lap by whoever handed it in, of that day, and takes no record from the one it was copied from | default applied 2026-12-29 | A changed digit would get by any comparing, and whoever moves to a new account brings the same laps honestly |
| SRV-102.28 | A server of the owner's own is brought up to date | by `npm run update` after `git pull`: a copy in `~/pacer-copies`, the update on a second copy, which is looked at, and only then the folder; `npm run update -- back` puts back store and version | default applied 2026-12-29 | Seven steps by hand had a wrong turn in each; `--even-so` goes on where the look found something that is known |
| SRV-102.29 | Something said between the update and the way back | is saved beside the copy, not brought into the older version | default applied 2026-12-29 | An older version cannot read what a newer one wrote, and there is no migration backwards |
| SRV-102.30 | Half a comment as the page is loaded anew | is kept in its tab, as half a message is; it goes with signing out, and "Back up" leaves it out, as it does half a message | default applied 2026-12-29 | Every new version asks for the page to be loaded anew, and it was gone each time |
| SRV-102.31 | What `wrangler` asks by itself when a server starts on this machine (Cloudflare, where in the world it is; npm, whether there is a newer one) | is not asked | default applied 2026-12-29 | A server of one's own tells nobody that it runs; nothing here uses the answer |
| SRV-102.32 | An address people can write to, in the sheet of a release | is asked for, though the server opens without it | default applied 2026-12-29 | It costs nothing, and strangers come by themselves: the address of the page is in public lists from the first day |
| SRV-102.33 | Where the drafts of the privacy text and the rules stand | in `docs/`, marked as drafts, on no page of the app; what is the owner's is left open in double brackets | default applied 2026-12-29 | The repository is public, and a text that looks finished would be taken for one |
| SRV-102.34 | A table or a time that changes in the code | fails a check until the draft says it too (`web/scripts/texts_check.mjs`) | default applied 2026-12-29 | A privacy text that is no longer true is worse than none |
| SRV-102.35 | A new wording of the terms, for who is signed in | is asked about as Pacer is opened, or come back to after five minutes, at a quiet moment of the first half minute and only on pages one looks at; else the next time. "Not now" holds until the next opening, or twelve hours in an app that stays open; signing in anew does not go on without | default applied 2026-12-29 | To shut a page for it would lose what is half written on it. That "Not now" is enough for up to 90 days is for somebody qualified to say |
| SRV-102.36 | Why staff hid something or shut an account | cannot be left out: whoever decides writes it, and who it is about reads it, also where they sign in to an account that was shut. Of a message the form says to name the rule and not what was reported | default applied 2026-12-29 | Nobody can object to what was not said |
| SRV-102.37 | A mail where an account is deleted at once | goes to the address it had, after it is done; it is the last one, and promises no more than that a person looks into it | default applied 2026-12-29 | Somebody else at an open account did the most harm by it, and its owner heard nothing |
| SRV-102.38 | The cookie ends 90 days after signing in, however often one comes | left as it is, and the privacy text says so | default applied 2026-12-29 | A code every three months; it is also what brings everybody to a new wording |
| SRV-102.39 | Who had left, in what others wrote | their username stays in others' words, and the place beside them stays taken by nobody | default applied 2026-12-29 | Nobody's words are changed for them; and a username is free again, so an old text that is changed must not come to name whoever has it next |
| SRV-102.40 | Where the server may be started from | any folder of a Mac or Linux, with spaces and umlauts in its name. The guide advises against one that is carried to a cloud | default applied 2026-12-29 | It holds everybody's messages, and what such a program does to an open database nobody has tried |
| SRV-102.41 | The first run on a real Mac | GitHub's, by a job of its own (`mac.yml`), only where the scripts change that are typed there, or the trial itself | default applied 2026-12-29 | The owner has one first run. The machines cost nothing while the repository is public, but are few |
| SRV-101.1 | A picture of another's lap | of a public one, always with its driver's name; not of one for followers, nor out of a file | default applied 2026-12-26 | It could be on a picture beside one's own already; a club's head could save none of its quickest |
| SRV-101.2 | A face pressed in Send | chooses that driver; Send is a press of its own | default applied 2026-12-26 | One press sent it without a word, and nothing took it back |
| SRV-101.3 | Add to story from Send | shown first, with a line of words; under a lap just posted it stays one press | default applied 2026-12-26 | Another's lap was up as one's own before it was seen |
| SRV-101.4 | A review asked for without a second lap | stands beside the answerer's own best lap there, for the answerer alone | default applied 2026-12-26 | The advice was a guess; the one who asked has not chosen that lap |
| SRV-101.5 | Addresses in messages | those of a page here can be pressed, others stay words | default applied 2026-12-26 | Where another leads is not known |
| SRV-101.6 | Who drove, where it is not whose account it is | not built | open, the owner's | It needs a field on the server, and a word on whose record and whose figures they are |
| SRV-101.7 | Which way up a track is drawn | as on its own page, whole, in every tile, card, story and in Watch; Compare's driving view follows the karts | default applied 2026-12-27 | Turned and cropped by a lap's id, one track was three to who saw it in three places |
| SRV-101.8 | The first button after a film | Post this lap; a quicker rival's is the second | default applied 2026-12-27 | All six of a round looked for it there and were held up |
| SRV-101.9 | What a comment is about | the whole lap, until one goes to a place on it | default applied 2026-12-27 | The film runs by itself, and a comment was pinned to where it happened to be |
| SRV-101.10 | A group chat's name and more drivers | whoever is in it may give the name and add somebody, who reads from then on; who said no is not asked again; no name can be reported by itself | default applied 2026-12-27 | What was said before was said to others |
| SRV-101.11 | Edit, Leave and Close of a club | behind its three dots, the last two asked twice; the page begins with inviting | default applied 2026-12-27 | It began with leaving |
| SRV-101.12 | Groups where something is sent | among the drivers in Send and New message, the latest first, found by their name and by who is in them; a club is found by its drivers only, for it has news and no conversation | default applied 2026-12-27 | "Nobody by that name." was said to a group one is in; a conversation of a whole club would be a new thing, with people who never wrote to each other |
| SRV-101.13 | How long a name may be | 60 letters, for a driver; of a group and a club 40 as before | default applied 2026-12-27 | A name of 51 letters that somebody has was refused; a lap file with one is not read by a page from before today |
| SRV-101.14 | A lap sent with a corner | shows its track with the corner lit in place of its film | default applied 2026-12-27 | It is the corner that is spoken of; the film is one press away |
| SRV-101.15 | That a field is nearly full | said in the field, at its end, for the last tenth (5 to 20 letters); no line over the page | default applied 2026-12-27 | It lay on the next field, and came for a name that fits |
| SRV-101.16 | Who sees a lap, where it is chosen | in whole sentences, with how many follow one now; "Followers" says that anybody can become one | default applied 2026-12-27 | A mother could not say who sees her daughter. Whether followers are let in is the owner's (OWNER-CHOICES 4) |
| SRV-101.17 | One's own lap for followers, sent to who does not follow | it may be sent, and it is said before that they cannot open it | default applied 2026-12-27 | "Sent" was said, and they found nothing. To open it for that one person would be a third kind of audience |
| SRV-101.18 | A code to be scanned | made in the page by some 90 lines of our own, for a club and one's own page; no package, no service | default applied 2026-12-27 | At the track the other phone is a metre away. Each size was read back by OpenCV |
| SRV-101.19 | A club's laps in a chat, and at the top of its page | the best public lap of each driver at the club's home track, or at the first where they have one; the quickest of all classes, with its class | default applied 2026-12-27 | Three organisers looked for one lap, to read it out or to send it. Other tracks are on the club's page |
| SRV-101.20 | Who stands over the conversations, online | whom one follows and has not written to; nobody else | default applied 2026-12-27 | Strangers' faces there frightened a mother, and stood where an organiser looked for their club |
| SRV-101.21 | Who is told that somebody went past them | whoever follows them, as whoever pinned them as a rival is: once as they go past one's best, for public laps, from the day one followed them | default applied 2026-12-27 | Two people back after weeks away looked for it under Racing and found nothing. Whoever wants none of it switches Racing off |
| SRV-101.22 | What of Activity can be switched off | five parts: racing, talk, likes, followers, club news; off is out of the list, the count and what is said on the page, and it is kept; what staff decided is always shown | default applied 2026-12-27 | The one task that failed in the fifth round. Per person or per lap would be a page of switches; muting a driver or a club is there already |
| SRV-101.23 | When a day a club is asked about is over | four hours after its time, or with the day where no time is said | default applied 2026-12-27 | A race driven at nine asked who comes until midnight |
| SRV-101.24 | What Send on a season sends | the first and the best lap of the track where most was gained, as a comparison, with words that can be changed; where nothing was gained, or on the other cards, the lap | default applied 2026-12-27 | One lap was sent, and whoever got it saw a time and no progress |
| SRV-101.25 | How a club's page is laid out | five parts: Now (the last day's result, then what comes next, then what was said), Results, Ranking, Drivers, More; a result older than two days stands under the dates | default applied 2026-12-28 | 44 of the last 206 halts were on this one page, 6,400 px long on a phone |
| SRV-101.26 | How it is said that times are too near for GPS, in lists | once, under the list, and what it means; no "level" beside a name, and no "=" for a place. Claims about two people still say "level" (SRV-97) | default applied 2026-12-28 | "Level with …" beside nearly every name was read twice or taken for "as quick as" in every round. The order was always that of the measured times |
| SRV-101.27 | What a walk is measured by | halts that cost something (a part given up or done wrong, two presses more, ten seconds, read three times): under 0.5 a task and no task failed; all halts beside it | default applied 2026-12-28 | The number of all halts goes with the number of screens looked at (r = 0.77, 29 walks), whatever is on them |
| SRV-101.28 | Who is told who runs a club | its members, while that person is in it and may be known to the reader; nobody else | default applied 2026-12-28 | Somebody new looked for whom to ask in five places. For strangers it would be more than is shown of a club today |
| SRV-101.29 | What is said after something was sent | one sentence everywhere: "Sent to" and the names (of more than three their number), who of them cannot open it, and "See it", which leads to where it stands. Where it stands it says so for good: Sending or Sent under one's last word, "To everybody in the club", "Sent to Mia Torres" | default applied 2026-12-28 | It was said in nine ways, for four seconds, and people went looking. Not that it was read: that is choice 16 |
| SRV-101.30 | How sure it is said that somebody hears of it | where they find such things ("sees new comments in Activity"), not that they have it | default applied 2026-12-28 | They may have muted it, which nobody is told. Four of six stopped at "has it in Activity too, unless muted": muted by whom? |
| SRV-101.31 | A question under one's own lap, answered by its driver | is ticked off by that; the button is left for what somebody else answered | default applied 2026-12-28 | "Mark answered" under the answer just given was read as a thing still to be done, in four rounds |
| SRV-101.32 | Which button of the bar is lit on a duel | Me, under which duels are | default applied 2026-12-28 | It was Compare, where there are none: three of four coaches looked there for the one they had just sent |
| SRV-101.33 | Where one finds again what one sent somebody | in the conversation with them: reviews asked for by name, answers and duels stand there among the words; no list of what was sent | default applied 2026-12-28 | Nobody looked for a list but where my task sent them; everybody looked in the conversation, and it was empty |
| SRV-101.34 | Whether that begins a conversation, or rings | neither: it is read from where it is, the other sees no conversation of which no word was written, and Activity tells of it as before | default applied 2026-12-28 | Said in both places it would be counted twice |
| SRV-101.35 | A conversation deleted | comes back into the list by what is newer than that, words or not; not by what was before | default applied 2026-12-28 | An old duel brought it back at once |
| SRV-101.36 | Where one writes a note to oneself | on the card for the next session, by a button under the notes of a corner and from Goals; a corner may stand there without another lap beside it; no new kind of note, and Goals still takes a time | default applied 2026-12-28 | Four of four who had to note something for next time went to Goals and to the corner notes, which are for others; the card with one's own words was there, and none found it |
| SRV-101.37 | What a first lap takes, as said where one adds a video | a GoPro with GPS (Hero 5 to 11, or 13), or a CSV, VBO or GPX file out of a lap timer such as AiM or RaceChrono; a phone's film has no lap times in it | default applied 2026-12-28 | The button opens the files without a word, and the Create sheet named the phone beside them: two of two strangers gave up on whether a phone will do |
| SRV-101.38 | What "Following" on a driver's page does | opens what it gives and "Unfollow"; beside a name in a list a press still ends it, with the button there to follow again | default applied 2026-12-28 | Three of four strangers pressed it for a bell, as they know it from elsewhere, and followed no more without noticing |
| SRV-101.39 | What a lap's page says of the corners on a phone's first screen | where the most is lost, two corners at most, and how the last corner was, under the driver's own words; the gap only where the picture does not have it. The whole sentence of SRV-103.17 stands over "Corner by corner", where "Each corner" leads | default applied 2026-12-28 | 116 words stood there after 54 a day before; five of ten did not understand the five bold lines, and what the driver had written was below the screen. A walk holds it at 70 |
| SRV-101.40 | What was taken off, or put behind, for nobody used it | on a phone: "Letter keys"; the smiley beside the heart (now in the lap's menu). On Me and a driver's page: months and badges (under Progress), "Find a club" (Clubs is in the menu, with one's own). The green star on a lap in a grid. The day's puzzle is one line on Explore, under that name. "A video without telemetry" under the laps to pick from; "Sample" beside Compare's title stands on the card it is of; the place over a comment comes once the lap runs or was moved | default applied 2026-12-28 | in two weeks of six lives seen by most, pressed by nobody or one, and named as in the way or not understood (walks/2026-12-28-week-again.md). The puzzle under the laps was not found by who looked for one, so it stays on top (walks/2026-12-28-less.md) |
| SRV-101.41 | A corner that goes round on a lap's page | what others said of it does not lie on the picture meanwhile; a remark written then is about that corner; the speed and the clock come with the first metre; the name of a corner on the picture plays it | default applied 2026-12-28 | three seconds of corner under six seconds of words: two of two could not see the corner they had asked for, and one nearly sent a remark about it without it |
| SRV-101.42 | What a chat finds when one looks for a lap | every lap the reader may see, by driver, track and class: of a track its leaderboard, quickest first, of a driver their laps by track; not the laps of whom one has muted | default applied 2026-12-28 | the sixty newest alone were looked through, and "No lap like that" was said of the record |
| SRV-101.43 | How many laps go in one message | up to four of one track, as one comparison, and the card has them all; of two tracks one by one | default applied 2026-12-28 | two of two coaches had three to show; a collection made in passing asked who may see it twice, and stayed behind when one thought better of it |
| SRV-101.44 | How the track is drawn in a comparison | behind one button, "Map view", with a line for each: who is quicker, time lost and won, speed, lines, the whole track, a race; a race says "End race" over it | default applied 2026-12-28 | the switches were seen by eight, pressed by one, and not known by seven |
| SRV-101.45 | Keys on a lap's page | Space plays, an arrow goes a second (Compare's a frame), and as in Compare Shift with an arrow the next corner, 1 to 9 a corner, 0 the whole lap; only while the picture is in sight, nobody draws on it and no field has the focus. Settings' switch for letter keys turns the digits off too | default applied 2026-12-29 | two of two at a desk pressed Space and had the lap scrolled away |
| SRV-101.46 | Where a best time on Me leads | to that lap; how it came is under Progress, a tab of the same page | default applied 2026-12-29 | four of four who looked for their best lap pressed it, and had a list and then a comparison |
| SRV-101.47 | How good a lap is that is not its driver's best | at its top, their best public lap there and its place: a lap that is not a best has none of its own on the leaderboard | default applied 2026-12-29 | "is it any good?" was answered two screens down, about another lap |
| SRV-101.48 | What "Add video" does where nothing was ever added | says first what it takes, in a sheet with the way to the files; who has a file presses once more. Takes the place of "asks for the video at once" on the phone's Home (SRV-79) | default applied 2026-12-29 | five of five who came by a link had no file, and shut their own again |
| SRV-101.49 | Whether Pacer says that it is free | **waits for the owner.** Nothing in it can be paid today, but it is a word about money in the owner's name, so the app says only that a file can be opened without signing in. Ready for the first line of `web/src/social/Film.tsx`, should they want it: "Pacer is free." | asked 2026-12-29 | four of four who came by a link looked for a price, three gave up |
| SRV-101.50 | The puzzle's answer to somebody without an account | is told at once and kept nowhere: it counts for nothing and is asked again at the next look. Who is signed in still guesses once. So one could look signed out and guess after it; there is nothing to win | default applied 2026-12-29 | both at a computer, and both of two more, were asked for an address where the button said "Show the answer"; none would have given one |
| SRV-101.51 | What Watch and Explore show while there is no film | the lap driven, with a camera that goes along, beside the one it is held against. "For you", first in Explore too now, sets laps near their track's record between the newest while no lap has a film; "Latest" stays the newest alone, second | default applied 2026-12-29 | one track's outline was all that was seen, and four of four left at the fourth or fifth |
| SRV-101.52 | What somebody sees first who was away for weeks | on Home, before what others drove: what of theirs is unread, in its own words and with its days, from the oldest on, three at a time; on their own page one line that leads there. Only in a browser they were not in for 14 days or never, and where Activity was not looked at for 14 days or a message waits as long. What is opened from it goes, and counts as read | default applied 2026-12-29 | two of two had the numbers and not what they are of; on a phone the bell is not on one's own page |
| SRV-101.53 | An address that is new here, of somebody who may have used another | it is said where the name is asked for and on the page that is left, with a way back. That takes the account away at once if it is of the last 24 hours, has no name and nothing in it, and only signs out of any other | default applied 2026-12-29 | one of two came back with the other of her addresses and was left with an empty second account, unsaid; whether an address is known is still told to nobody before its code is right |
| SRV-101.54 | A page that lies open in a browser signed out from another one | begins anew, of nobody, as soon as it hears of it. Where a session only ran out the page stays as it is, as before | default applied 2026-12-29 | on a stolen phone the page stayed there to be read after "Lock out" |
| SRV-101.55 | What was done in one's name | a list of the last seven days in Settings, and offered after "Lock out": the newest twenty, whichever device they came from, each leading to where it is taken back. From which device is not kept and not said | default applied 2026-12-29 | two of two looked through four pages for it |
| SRV-101.56 | An address changed by whoever holds the phone and its mail | **waits for the owner**: may the old address take the account back for 14 days? Advised, and not built, for it is a new door into an account. Until then the mail to the old address says what to do and in what order | open 2026-12-29 | tried: the old address opens an empty new account, and there is no way back ([the walk](../web/docs/walks/2026-12-29-lost-phone.md)) |

SRV-99, quick with 20,000 drivers ([many-drivers.md](research/many-drivers.md) has every figure):

| # | Question | Answer | Whose | Why |
|---|---|---|---|---|
| SRV-99.1 | Where laps' traces go before the database is full: the bucket, or the same row written short | the same row, written short, and the two clocks beside it too | default applied 2026-12-27 | 13.3 KB a lap became 5.8. The bucket would take 2.1 more off it, but a list of 30 laps is then 30 questions, and there are two places to delete from, restore and guard |
| SRV-99.2 | When old laps are made short | a week after this clean-up began to come without a gap; from then on `wrangler rollback` goes no further back than SRV-99 | default applied 2026-12-27 | a Worker from before reads no short lap |
| SRV-99.3 | Fewer rows for a search of one letter | not done: 12,000 remain | default applied 2026-12-27 | the first thousand names are found and put in order; with fewer the answer would be another |
| SRV-99.4 | A block that comes and goes within one question (40 ms) may leave the reader's own list as it was until midnight | left so, and written where it is made | default applied 2026-12-27 | nobody sees a lap they may not; closing it would cost each visit rows |
| SRV-99.5 | How a name is looked up | without marks, and ß ø ł đ ð þ æ œ ı ħ as they are typed on a keyboard without them; ä ö ü ø å also as ae oe ue oe aa, both kept; a leading @ is left out. A mention finds people by the same words | default applied 2026-12-27 | were ue read as u everywhere, "el" would not find Manuel. Mixed ("jorg mueller") finds nothing. What makes two names one goes by the older, stricter rule, unchanged |
| SRV-99.6 | The clean-up on one's own computer | a minute after `npm run dev` and every quarter of an hour, on the usual state; not with `--state` | default applied 2026-12-27 | the same as online; films are deleted only where that is set |
| SRV-99.7 | Whether the page is built at every start | only where a file of it, a package or the built page itself changed | default applied 2026-12-27 | 2 s, not 24 |
| SRV-99.8 | What is tidied as the years go | nothing more than was: news after 180 days, stories, files, sessions. Laps, messages, comments and what people did stay for good | default applied 2026-12-27 | the database is full at some 1.8 million laps either way; what would put it off is a second database for old laps, or fewer indexes |
| SRV-99.9 | How often the clean-up looks at everything | stories long over and the files counted: once a day, not 96 and 4 times | default applied 2026-12-27 | a story taken out of a highlight is gone from the store within a day, from every page at once |
| SRV-99.10 | Who may tell everybody in a club | whoever made it, while they are in it | default applied 2026-12-27 | there is no second organiser yet; if one is wanted, it is one column and this rule |
| SRV-99.11 | Who reads what a club was told, and who comes | those who are in it now, and nobody else; who may see a club is untouched (OWNER-CHOICES 5) | default applied 2026-12-27 | anybody can join, so the form says so before it is sent |
| SRV-99.12 | How often a club is told | 5 an hour, 4 on a first day, 12 a day after a week; reminders the same, and once a day each | default applied 2026-12-27 | muted, or the club put out of one's lists: nothing in Activity |
| SRV-99.13 | Whether the organiser learns who muted | no, only that the muted are not reminded | default applied 2026-12-27 | whoever mutes does not expect to be named |
| SRV-99.14 | What staff hid of an answer | stays hidden whatever its writer makes of it | default applied 2026-12-27 | a full stop more brought it back |
| SRV-99.15 | Who sees at once that somebody answered | who asked, and who answered; the others when they open the club's page or come back to it | default applied 2026-12-27 | 200 answers in a minute made 60 open pages read all club news 1,500 times |
| SRV-99.16 | Whether a clip gets no more bits than its recording has | no | default applied 2026-12-27 | made at its own rate a film of 1.4 Mb/s measures softer (SSIM 0.89 for 0.96), and a GoPro's has ten times as many (docs/research/film-cost.md) |
| SRV-99.17 | How many are told that one lap went past them | 1,000: whoever pinned its driver, then whom the driver follows as well, then those it came past by the least; whoever switched racing off after all of them. Who is left out is not told by a later lap of that driver either, unless they were quicker meanwhile | default applied 2026-12-27 | where 20,000 follow somebody and all drive there one lap wrote 156,000 rows, $0.16, and held the database for two seconds. To somebody far behind a well-known driver it is no news |
| SRV-99.18 | How far back the unread count looks | among the newest 3,000 that are unread | default applied 2026-12-27 | who switched likes off and has 15,000 of them had all read on every page. What is older than 3,000 newer ones, be it a word or a notice of staff, is in the list, and not in the count |
| SRV-99.19 | What can go with what a club is told | one lap, two compared, or a posted comparison; with words or a day beside it | default applied 2026-12-28 | as in a message, by ids: each reader is shown what they may see of it. A duel or a story is between others |
| SRV-99.20 | What becomes of the answers when a club's day is changed | an answer is to a date: moved to another, "I'm coming" and "I can't" count no more and whoever gave one is asked again, once; the words stay; who had said yes to the other date is still named, to those who could read it before. Put back to that date, the answers count again. Another time, place, words or laps leave every answer standing, with what it was beside it until it is given again | default applied 2026-12-28 | Saturday's yes says nothing of Sunday, and to count it would send somebody to a track alone; an hour later most still come, and to ask seven people anew for it cost the answers of all (web/docs/walks/2026-12-28-day-changed.md) |
| SRV-99.21 | Who hears that a club's day was changed | who said they come, of anything; who said they can't, of another date alone; who has not answered, nobody: the question they have shows the day as it is. One line a person and a club's day: new again for each date, time or track they do not know yet, for words and laps once a day at most, and for nothing of a day that is over. Put back to what they know, it is not new; if they never saw it, it is gone | default applied 2026-12-28 | what was told once is told once (#1692), and a spelling put right is no news |
| SRV-99.22 | What a change cannot do | make a day of news without one, or take the day out of one that asks; move a day that is over. Its words can be put right at any time, by who said them alone | default applied 2026-12-28 | called off is a thing of its own, and says so to who comes |
| SRV-99.23 | How the questions of a minute are counted | every twentieth is written down, for all twenty (every tenth until SRV-99.32), and counted in memory in between; the limit (1,200, or 600 signed out) is held against the count at each question as before. Each instance that answers may let nineteen more through a minute; nobody is held off before their time | default applied 2026-12-28 | a row written costs as much as a thousand read: counted one by one it was dearer than all that the questions read, and the one database wrote for each. Limits of what is posted, sent or signed in with stay exact |
| SRV-99.24 | Who is told that a driver shared laps | who follows them and switched "Tell me of new laps" on, and nobody else. One line in Activity, and one call of the bell, for the laps of 20 hours, not of a date: a day at a track may have midnight in it by the store's clock. None where a lap of that day went past them before, which says it already (it does not to whoever switched Racing off: they get the line). Hidden and shown again, or taken away and shared anew, a lap calls nobody twice; where all of a day's laps were taken back before another came, that one calls once more, once. A lap that goes past them later that day is told besides, as to everybody. The bell goes with following and with a block, a muted driver rings none, and the driver is not told of it. At most 1,000 a lap: where more switched it on, others each time | default applied 2026-12-28 | an ordinary week has the 11 lines it had. Following says of itself that laps come to Home, no more |
| SRV-99.25 | What "away" keeps quiet | the number and the mark on the bell, and lines of news over a page, until a day that is chosen (a week, two, a month). Messages from people show as ever, and so does what staff decided about something of theirs; nobody else is told that they are away. It follows them to every device, ends by itself, and the five switches stay as they were | default applied 2026-12-28 | five switches off and on again took 27 and 30 presses, now 11 |
| SRV-99.26 | What waits for an answer, and how long | a review asked of them by name and a day of driving, for 30 days; a duel, until its time to answer is over; a day of a club, until it is over: first in the list, and as a dot without a number on the bell, until it is answered or closed. The last 12, among the last 100 things of these kinds. It is told once, when it is new: the dot is no second telling | default applied 2026-12-28 | four of four looks at Home found nothing of who waits once Activity had been opened |
| SRV-99.27 | Where a line of news may lie | not on words, on any screen; on a phone, as before, not on figures and buttons either. Where a page has no such place within half a minute it is not said: Activity has it | default applied 2026-12-28 | on a phone 40 of 70 lay on words, now none of 39; at a desk 18 of 112, now none of 105 (measured again with SRV-99.29: two of the pages first counted were none) |
| SRV-99.28 | What a lap's page waits for | the lap, its track, one's own laps there and who one is; not the lap that holds the record, which is held against once it comes. First the navigation, then the lap's own code: the first thing one sees is not later for it | default applied 2026-12-28 | behind the film on a slow line that lap held back Like, Compare and comment for 1.4 to 3.4 s after the lap could be read |
| SRV-99.29 | What is put by for later on a slow line | nothing, where the browser says that data is saved, or "3g" or less, or one file of it (84 KB) comes at under 2 Mbit/s: it waits for a better line, this visit or another; found slow it is not tried again for four hours. Settings says whether it is there and gets it when asked. An app on the home screen has it at once. Till then that browser does not open Pacer without a line | default applied 2026-12-28 | 4.6 MB: of a minute of Home at 1.6 Mbit/s 7.7 MB are now 3.8, and 1,006 requests 136 |
| SRV-99.30 | How old an answer or the bell may be | what the parts of a lap's page ask alike is good for three seconds, till something is written or the server says that something changed; the bell asks every twenty seconds and not after each page, while the line on which the server tells is open | default applied 2026-12-28 | ten laps asked 257 questions, now 192 |
| SRV-99.31 | What an old phone is given in pieces | only where the machine was seen to stand still for 0.1 s twice, so a quick one looks as before. Safari and Firefox do not say it and are taken for quick | default applied 2026-12-28 | Compare stood still for 323 ms, now 237; Home as it is scrolled 289, now 183 |
| SRV-99.32 | How exactly the server counts what somebody asks | of the questions of a minute every twentieth is written down, for all twenty (it was every tenth): each instance that answers may let nineteen more through, of 600 or 1,200, so whoever is answered by very many at once has more. What a question cost is written by chance, the dearer the likelier, in steps of a quarter of a million: the mean is right, and a day of sixty million ends a few in a hundred sooner or later. What somebody has left where their line used up its own (five million on a first day) can end at two for one in four thousand, and at three for one in fifty. The dearest questions, and all that is posted, sent or signed in with, are counted each time as before | default applied 2026-12-29 | the counting was a third of all that an evening cost, more than any question that was counted |
| SRV-99.33 | What `npm run most` holds | what people do as well as what they look at, rows read and written | default applied 2026-12-29 | for a day a lap shared at a busy track read 140 million rows, and every check was green |
| SRV-99.34 | How a lap that is shown is asked for | whether its driver's best there is one of the reader's own or of somebody they follow, or of a stranger: two questions in place of three, and what was asked of blocks and of those shut out in there is not, for such a one's lap is left out as a whole; the comments that somebody does not find are asked for by themselves, and only for who has a block; whom somebody has a block with is read once and not for each who held a record. The answers are the same to the letter (`server/scripts/same.mjs`) | default applied 2026-12-29 | that one statement was 42 % of the database's time, and most of that went on reading its 7,400 letters, for one lap |
| SRV-97.1 | Where else are two laps level where Compare says so | everywhere two laps stand beside each other: the badge under a lap, Home, Activity, days, two drivers, challenges, feeds. One function asks the two lines (`web/src/compare/apart.ts` `linesOf`); laps of one recording keep their own rule. Times, gaps, places and holders do not change | default applied 2026-12-26 | Of 189 made-up pairs each of these places called 41 quicker where Compare says level, now none. `level_check.ts` and `server/scripts/try/level.mjs` find a new place by themselves |
| SRV-97.2 | When are the pairs of a long leaderboard worked out | ahead, by the clean-up, for boards of more than 30 drivers, 600 pairs a quarter of an hour; shorter ones at their first look | default applied 2026-12-26 | The first look had time for 60: 51 of 1,321 pairs were told by the table alone, now none, in 27 ms for 137 |
| SRV-97.3 | A line that somebody made to wander | leaves 2 s open at the most, as any two lines; under that it counts | default applied 2026-12-26 | A line wandering by 4 to 8 m is what an honest one is under a poor sky. Only the quicker lap's line counting would make honest drivers lose duels nobody can say were lost ([docs/research/two-drivers.md](research/two-drivers.md)) |
| SRV-97.4 | What a level duel says while it runs | how far ahead is ahead: "GPS can't tell under 0.29 s". Drawn duels are counted as drawn, no 0 : 0 | default applied 2026-12-26 | Walked by two over a week: "Level, 0.120 s apart" left open what it takes to win |
| SRV-97.5 | How is it said that two are level | "Level", once for each two, and "a draw" of a duel that is over. Beside it "0.016 s apart", with no sign and no colour; the one reason given is "too close for GPS to tell". Nothing beside it calls to beat somebody: the button is "Compare". A leaderboard keeps its column of gaps, "+0.066, level", for that is the order as it was measured. A goal is a time on the clock and is met by the clock: beside "level" it is "Make it a goal", not "Beat this lap" | default applied 2026-12-27 | Three of seven fresh readers read twice: "level with you, 0.016 s apart" beside "Beat it", "Level Level" on one card, and three words for it on one page (SRV-101, fifth round) |
| SRV-97.6 | How is it said who was quicker, outside Compare | first one sentence with a name and one figure, "Ivo was 0.146 s quicker than you"; of two too near for GPS the order of the clock with the doubt in the same sentence: "By the clock you were 0.016 s quicker than Hana, too close for GPS to be sure."; where no doubt is said, the gap is larger than GPS errs. No sign, arrow or colour beside a name. A sign stands in one place alone, a list in order of time: + is behind the first. "Level" is no longer said of two people there (97.5, 101.26), and a duel so near is still a draw; tables of corners, one's own recordings and Compare keep theirs | default applied 2026-12-28 | Four of four new readers asked of "Compare −0.146" whose the minus is; "0.016 s apart", tried first, left four of four doing the sum themselves; of 639 halts 29 % were of this kind (SRV-101) |
| SRV-97.7 | Of what a gap is, where a lap's and a corner's stand together | each says so. While two laps run: a name and "so far" ("0.42 s, Ivo ahead so far"), without sign or arrow, in Compare too. Of a corner: "in C2 alone", in words, also before it is played. At the end of the lap the one figure the page has at its top. A list of corners keeps + and −, with a line over it that says whose and what they mean. A review has one button that sends; to pass the request on is in its menu | default applied 2026-12-28 | "C2 Level" under "+0.317, You ahead" at C2 stopped four of four coaches, for how a lead goes with a loss in one corner was said nowhere; "You +0.48" on a duel's map was a lead, and + in every other place is a loss (SRV-101) |
| SRV-97.8 | What the driver who asked sees first on a review | the answer: of several one is open, the newest, over it who says which corner first; then the words with that corner, on a phone its film right under them, the rest after that, map and curves behind a press. The corner can be kept for the next session with the words of who wrote it, and the recording after that says whether it worked. "Did it work?" is of the driver's quickest lap since, in the same class and weather, driven after the advice where the day is known. Whoever wrote it reads whether it was marked as tried and as helpful, or that it was not said yet; nobody is told that it was read (OWNER-CHOICES 16) | default applied 2026-12-28 | Three of three landed on the oldest answer, which said the opposite of the one they had pressed; its film played out of sight; "Tried" was pressed for "I will", and led nowhere; and the next lap, six seconds slower in the wet, stood there as what the advice had done |
| SRV-97.9 | A coach's own drivers | a list they make once, on a page of its own (`#/drivers`): who is how quick where most of them drive, what the last seven days brought, who waits for an answer; two of them side by side, a word to all. **Private:** nobody else sees it, whoever is on it is not told, and it shows only laps and conversations its owner may see anyway. Kept as a tie of its own kind (`mine`, no migration), at most 30; a block takes it away, closing either account too, and it is in what its owner takes along. A word to all goes to each alone unless one chooses one conversation, for that shows each who else is there. Such a word answers nobody's question; which question waited is kept in that browser alone. In Messages a question that was read and not answered says so, to its reader only | default applied 2026-12-28 | To say who of four is quickest three of three coaches went through a list of 46 and subtracted, and a question they had read looked settled (SRV-101). Asked before anything was built, all three wanted this order: a list with a page, unanswered ones marked, a filter, a club last; and none wanted it seen, least of all by the slowest ([walk](../web/docs/walks/2026-12-28-own-drivers.md)) |
| SRV-97.10 | Which corner a review says to work on first | one its writer said: pressed, named in their one line where a tip of theirs stands, or the only corner with tips, if they chose it, moved the note there or name it. Else Send asks "Where should Mia begin?" and sends nothing. The corner a page opens on is nobody's choice. A tip that names another corner than it stands at offers to go there | default applied 2026-12-28 | "C1: work on this first" went out over "Turn 2 first", in the coach's name (SRV-101) |
| SRV-97.11 | "Am I better now?": how far somebody came at a track | said from one place (`web/src/social/came.ts`) on one's own page, in Progress, in the season, on the coach's list and beside a review: day by day the quickest lap, in the weather of the best one; the first day against the best since, and the last against the best before it. Rain is held against no dry day, nobody is quicker by what GPS leaves open or by lines that were not read, a day is that of sharing unless its driver told the other, and the page says that lap times cannot tell whether it was the driver, the track or the tyres. Of corners only those a review named first, with the quickest lap since and what is still missing to its writer. No "stuck", no trend, no score. In place of WEB-119.1's first lap, which could be the slower one of the same evening | default applied 2026-12-28 | Of one driver and one month the app said 0.871 s, 0.544 s and 0.205 s, and 3.257 s where the first day was wet. Fourteen dear halts of four people before, none of seven after ([walk](../web/docs/walks/2026-12-28-better-now.md)); refused-2026-09.md §8, §10, §38 stand |
| SRV-97.12 | Where a row of a ranking leads | to its driver's lap; the two arrows at its end, and under each of the first three, compare it with one's own, or with the leader | default applied 2026-12-28 | two of two who were to open Leo's lap from the ranking landed in a comparison with themselves, as three of three had before (SRV-97.9) |
| SRV-97.13 | Who sees the way to "My drivers" | whoever has somebody on it, in plain sight on their own page, on Compare and over a track's ranking, with the names; and whoever does what a coach does: wrote a review, was asked for one by two people, or held three pairs of other people's laps against each other. "Not for me" on the empty page takes it away, in that browser. To anybody else it is nowhere but behind the dots of a driver's page, where a list begins; the row in the menu is gone. Worked out in the page, of the reader's own; the server is told nothing | default applied 2026-12-28 | neither of two coaches found it in the menu (6 dear halts), and seven who look after nobody named it as in the way (SRV-101) |
| SRV-97.14 | What a coach's list says of what they told each driver | the last two reviews at this track and class: the corner each says to begin with, when, and whether that corner is quicker since by what GPS can tell. Never whether it was tried: no lap tells that. Only a lap driven after the review counts, and rain against dry is said to be that. "No review from you yet" is said of nobody the coach did review, also where that lap is out of their sight now. No order of whom to look at first: that is the coach's judgement | default applied 2026-12-28 | two of two coaches opened all ten drivers one by one to say whom it had helped |
| SRV-97.15 | A word to all, with a line for each | "Add a line for each" gives everybody a field of their own, over it what they were told last; it goes out in one message behind the common words, to each alone. Nothing is filled in by itself. A question of theirs still waits after it, as after every word to all | default applied 2026-12-28 | the same coaches wrote to all and then three times more |
| SRV-97.16 | What waits for an answer, in Activity | besides requests and duels: a question in a conversation that was read and not answered, and one inside a review of one's own lap, of each reviewer the newest review of the last 30 days. An answer to the one leaves the other open. "Nothing in your messages, reviews and duels waits for your answer" is said only where all of it was read and nothing was left out | default applied 2026-12-28 | two of two pupils had nowhere to answer their coach's question in a review, found the one in the chat by luck, and looked through five pages for whether anything was left |
| SRV-97.17 | "Next session" with nothing kept | shows what was advised last and is no quicker yet, with its words, and leads to the review, where it can be kept. Nothing is kept by itself. The way on from "Did it work?" is "Ask <coach> what next", a request about the quickest lap since, in place of a comparison sent into the chat | default applied 2026-12-28 | it was empty for two of two whose coach had said "work on this first"; and neither was sure that "Show it" had asked for anything |
| SRV-97.18 | Against whom a lap is held in a review | against the lap it was asked with, or the writer's own; and beside it, corner by corner, against the quickest of another driver there in the same class and weather, which is what the driver's own page has. Each says whose it is, to whoever writes and to whoever reads. A corner that is named in the question stands first | default applied 2026-12-29 | three of three coaches, and two of two again, wrote "it is not turn 2" to somebody who loses 0.44 s there to the quickest: they lose there themselves |
| SRV-97.19 | The way to what is asked of one, and to a second corner | "Reviews" is in the menu under More. "Next session" with fewer than three corners has "Another corner". A note of one's own stands at its corner. A question from a comparison has its driver and its corner chosen, up to three of a stretch | default applied 2026-12-29 | SRV-101 at a desk, 8, 9 and 11 |
| SRV-97.20 | A review that was sent | can be put right by who wrote it, for as long as it stands: words, notes, the corner to begin with; not what was spoken. Its driver reads "changed" and when, and has it in Activity once more. What it said before is not kept. A note that stays as it was keeps "tried it"; one that says something else has no mark | default applied 2026-12-29 | it could only be deleted: three of three deleted what had been read, two of two wrote a message beside it and left the wrong word standing |
| SRV-97.21 | A review nobody asked for | of a lap one may see, by whoever may write under it (the driver's setting for comments); its driver alone reads it, and "Robin reviewed your lap" says what it is. 30 a day. Deleted, nothing of it is left to see. Without a server there is none: everybody else is invented there | default applied 2026-12-29 | every coach looked for it, and pressed the bubble that asks |
| SRV-97.23 | What became of a coach's advice | is said by the corner, not by the tip: against the lap of the first time that coach named it, over the best laps of the last two days since in the same weather; said in the rain, against the last dry day before. Two coaches have a line each | default applied 2026-12-29 | "0.16 s quicker there" was taken back a week later, and of five tips the one that had helped most was the first to leave the list |
| SRV-97.24 | The weather of a recording | is asked where best and usual lap are 3 % slower than the last time; what nobody wrote down counts as dry where the other day has its weather; it is carried over to a post of the same day alone | default applied 2026-12-29 | "slower by 2.50 s" in red after a day of rain, and a dry lap about to be posted as wet |
| SRV-97.25 | What the next recording is asked about | the driver's own note first, then the corner a coach named, then the app's advice of last time. A note is measured where its words say what to do, and never where they say the opposite | default applied 2026-12-29 | four of four missed "you wanted this, you did it, it brought that" |
| SRV-97.26 | When it is said that a coach's advice helped, or did not | sure only by `level`'s own measure, over all days since in that weather, five at most, or the last two where they are sure by themselves; else the figure, from how much on GPS can tell, and that one more day says more; from the third day on "no gain". Never that it was tried. Each day stays to be read with its date, and a verdict that turns says why | default applied 2026-12-29 | "what did not help" was said nowhere, and "did C4 work?" had another answer each week |
| SRV-97.27 | What is kept from a review for the next session | the coach's words, and no advice of the app over them; from every review, asked for or not. The next recording is asked about them | default applied 2026-12-29 | "brake ~8 m later" was kept from a review that said to leave the brake point as it is, and two recordings were judged by it |
| SRV-97.28 | What a review's page waits for | nothing for its words: they stand there as the answer comes, with their place in metres until the corners are known, and also where the laps cannot be read. As the laps come they are the same words in the same place: room is kept for what comes above them | default applied 2026-12-29 | up to 60 % of the time to "Change it" was a grey field, and a lap that was gone took the review with it |
| SRV-97.29 | A comment, as advice | is none by itself. Under one about a corner, on a lap of a driver of theirs, the coach is offered "Keep as advice for C4", then and later: a review of one note that its driver alone reads. A driver is theirs who had a review of them or asked for one, is on their list, or calls them by name on that lap. It answers what the driver asked before, of that corner or of none, and no other request | default applied 2026-12-29 | a coach said everything for five weeks in comments, and the list of what came of it stood empty; the next one used the press on five evenings of five |
| SRV-97.30 | Whom a request for a review is for, as it opens | whoever was asked last, by name on the button; with nobody asked before, anyone | default applied 2026-12-29 | "Anyone" stood there every evening, and the one coach was looked for by letters |
| SRV-97.31 | One figure of a corner on the page after a recording, against which lap | the lap the coach's advice of that corner began with, by the rule of the list under Progress; with no coach, the lap it was picked from, else last time here. What is against another lap is a press away | default applied 2026-12-29 | of one evening it had 0.1, 0.22 and 0.30 s for one corner, each against another lap |
| SRV-97.32 | What Home says of advice | the last thing alone: what came of it once it was driven, or what was said since; 45 days at most, kept in this browser. The server is asked at most every five minutes, and only where a recording was opened | default applied 2026-12-29 | a driver of five track days came upon none of it: "nothing I saw led me to it" |
| SRV-97.33 | In what order a coach's drivers stand | who has a new lap since the coach's last review first, for 14 days, the last driven on top; the quickest first is a press away. In place of SRV-97.14's "no order": it is by what is new, and not by who does badly. One word for what came of the last advice, "No gain" as plain as "Helped" | default applied 2026-12-29 | by the quickest lap, "who drove yesterday?" took two of two three pages |
| SRV-97.34 | What Home says to who looks after drivers | who of them has a new lap, in one line, kept in this browser; asked at most every five minutes, and once a day of who has no list | default applied 2026-12-29 | it opened on a stranger's lap for two of two |
| SRV-105.1 | What a page must hold to be read in the sun | every word 4.5 to 1, large ones 3, over a photo that is white too; of a name that is cut at least half is there; at 320 wide, and with letters at 200 % | default applied 2026-12-27 | WCAG 2.2 AA; a white photo is a yard in the sun or snow. `walks/sight.mjs` and `online/sight.mjs` hold every page to it that a link leads to |
| SRV-105.2 | Where whom one is level with stands on a board | on a line of its own under the name | default applied 2026-12-27 | Beside the time it left "L.." of the name at 320 wide |
| SRV-105.3 | News that scrolling brings over a button | goes at once, and is said once more if it was there for less than 2 s | default applied 2026-12-27 | To jump elsewhere under a finger is worse; Activity and its page have it anyway |
| SRV-105.4 | Where the focus goes after a word is sent | back to its field, after a key alone | default applied 2026-12-27 | After a finger it would bring up a phone's keyboard |
| SRV-105.5 | Where Pacer opens from a phone's home screen | on the page and at the place one left, for twelve hours, with Home under it; after that at Home; never a recording, which is not there any more | default applied 2026-12-27 | A phone closes an app it needs the room of. A day at a track is one visit; the next morning is another. |
| SRV-105.6 | How long a page waits without a line for what this browser has not kept | 0.9 s where the app is opened without a line and something of it was kept here; 6 s, as before, once the server has answered this opening | default applied 2026-12-27 | A lap stood empty for 7 s for the sake of its reactions. What is missing is asked for again once the line is back. |
| SRV-105.7 | A link opened from a chat while something is being written in Pacer | it waits behind one line, "Go to it" | default applied 2026-12-27 | A form that is left has lost what was in it. |
| SRV-105.8 | Sharing a recording into Pacer from the phone's share menu | stays left out (WEB-127.10); "Add video" takes it from the gallery | default applied 2026-12-27 | Looked at again: the share menu sends files as a POST to the address, and where the service worker is gone the browser sends the whole recording to the server. That recordings stay on the device would then be untrue. |
| SRV-105.9 | How dates are written on a machine in another language than English | in English as in Britain, "3 January", with that machine's own clock of 12 or 24 hours; an English machine as it is, Jan 3 in the States | default applied 2026-12-28 | The app speaks English: "the one shared ٣ ديسمبر" is no sentence in either |
| SRV-105.10 | The day a month begins its weeks with, where a club's day is chosen | Sunday where the machine's own calendar has it so, else Monday | default applied 2026-12-28 | Weekdays stand over it either way |
| SRV-105.11 | The username offered for a name without Latin letters | Cyrillic and Greek written in Latin letters, else "kart" and four digits; it can be typed over | default applied 2026-12-28 | The field stood empty, and had to be filled in letters one may not have |
| SRV-104.1 | What a note on a comparison is of | the one place where the films stood; what was measured beside it stays the corner's. A stretch only from the list of places | default applied 2026-12-27 | the story holds there and not at the corner's exit; a place where a corner is being braked for counts as that corner |
| SRV-104.2 | What the mouse does over chart and map | a thin line and the figures there; the films go where one presses, stopped or playing | default applied 2026-12-27 | the first plan (compare.md) had stopped films follow it: a mouse on its way to a button took them along |
| SRV-104.3 | What goes along with a comparison that is sent or posted | besides laps and place: the seat of the lap looked at (its number and colour), tab, speed, views and a stretch; the chart's rows only where they are not the usual ones | default applied 2026-12-27 | a reader who may not see one of the laps gets the seat without it, and hears of none |
| SRV-104.4 | Lost in a corner and won back on the way out, so that GPS cannot tell what is left | a trade: no loss, no gain, no place in the ranking, nothing to try; a heading of its own | default applied 2026-12-27 | told by the limit that a corner with its way out had already (compare.md §9.8) |
| SRV-104.5 | Parts told together, and those among them told by themselves | the latter inside the row of the former: no time in two rows | default applied 2026-12-27 | they stood beside each other since WEB-290 |
| SRV-104.6 | What to try begins with | what was done, where it is measured beyond GPS: a brake point, then how long on the brake (10 m), and only then the speed | default applied 2026-12-27 | both laps' own figures, no model of the kart (refused-2026-09 §16); without a quicker slowest point or exit nothing is said of the brake |
| SRV-104.7 | A film that is taken away while somebody has it open in Compare | what is loaded plays on; a notice says whose film is gone, and so does its picture once it cannot go on; no second try | default applied 2026-12-27 | nothing more is fetched of it; the two laps and what is told of them stay until the page is opened anew |
| SRV-104.8 | What the slowest speed of a corner is called | "at the slowest point" in Compare, its posts and messages, "Learn this lap" and a recording's advice; "apex" is the place on the track there | default applied 2026-12-27 | the two are up to ten metres and 8 km/h apart in the sample, and stood under one name; the slowest point has its own stop, where the slower of the two is slowest |
| SRV-104.9 | A corner suggested for a note on a comparison | the note is of its apex, one place, as any other note | default applied 2026-12-27 | it began at the entry, was pinned in the middle and held at the exit; a row of several corners stays a stretch |
| SRV-104.10 | How a recording's advice gives a speed | in whole km/h or mph, and in Compare's words: "Carry 9 km/h more at the slowest point", no longer "Carry more apex speed (−9.4 km/h)" | default applied 2026-12-27 | a tenth is under what GPS can tell, and the same corner stood in Compare as 9; which corner is named and what it asks for are as before (`npm run check -- lead`); the Stats tab, the tables and the desktop's report keep their tenths and their words |
| SRV-104.11 | What a phone shows first to whoever was sent a comparison | the one thing to do, where, the author's words and one press to see it; the maker's page a press away. Only to the driver of the slower lap (level laps are neither), of a post that has no recorded talk, and where there is something to try | default applied 2026-12-27 | six new readers, the same questions: 37, 38 and 42 presses before, 26, 28 and 32 after; what to do stood on the page they were sent for 0 of 3 before and 3 of 3 after; halts 15, 17, 19 and 12, 16, 15 |
| SRV-104.12 | Which time a corner has on the page a phone shows first | the corner alone, as the whole page's table gives it; what is won or lost on the way out is said in words, never as a second time on the same button | default applied 2026-12-27 | three readers of three met C8 as +0.04 there and +0.15 in the table; Compare's own list still counts the way out with the corner and says so |
| SRV-104.13 | Where a question about a corner goes | to the author alone, in the chat, with that corner attached; comments stay under "All of it" | default applied 2026-12-27 | three of three wrote it for the coach, found it public, and did not find it in their chat |
| SRV-104.14 | What the app says when the author speaks of the throttle | "Pacer sees brakes and speed, not the throttle.", only when the notes name it | default applied 2026-12-27 | three of three took the coach's throttle and the app's brakes for a contradiction |
| SRV-104.15 | A corner whose loss comes back on the way out, among what a phone shows first | after every corner that is lost, headed "Little to win here"; Compare's list has it last too | default applied 2026-12-27 | three of three asked which corner is second, C8 there and C6 in Compare, and what to do in C8 |
| SRV-104.16 | What goes onto the card with a corner kept from there | what its author said of it, as "Mika: …", into the driver's own field, where it can be changed; never over words of the driver's own | default applied 2026-12-27 | the readers found only the app's sentence at the track |
| SRV-104.17 | What a comparison says first | who was quicker over the whole lap, with a name and one figure, above the films, and once under it how sure: "Chicane Moth was 0.240 s quicker", "Sure: GPS can tell from 0.07 s". The same in a post, a message, a story and for whoever was sent one; the words are those of SRV-104.20. Every other figure says of what it is: "so far", "Most lost: C5 and out of it"; over a card's films none runs | default applied 2026-12-28 | Three of three new people hunted for how sure +0.240 is and gave up; the lap's own figure was the third of three on the page, and on the page of whoever was sent one it was not there |
| SRV-104.18 | A part that cost more than the whole lap | is said to have been won back, in part or all; the place that gave most back has its own figure, the list's. Losses are numbered 1, 2, 3 by what was measured, with no "=" (as SRV-101.26 has it for places) | default applied 2026-12-28 | "Win 0.54 s back elsewhere" beside 0.560 in one corner stopped six of six, four of them for long; "1=" stood before 0.392, 0.386 and 0.213 |
| SRV-104.19 | What one's own lap is called on what one sends | by one's name, on the sheet and in one's own message; "You" for whoever it is of when they read it | default applied 2026-12-28 | five of six could not tell whether the other would read "You" as themselves |
| SRV-104.20 | One way to say who was quicker, in the whole app | the sentence of SRV-97.6 in Compare too, from one file (`web/src/social/quicker.ts`): "Ivo was 0.146 s quicker than you"; of two too near "By the clock Ivo was 0.018 s quicker than you, too close for GPS to be sure". Where two laps are compared the doubt has the line under it, with the limit, and a clear gap says there that it is sure; "than you" is left out only where both stand right over it and it is to be one line. "Level: 0.018 s apart" is gone. Tables of corners keep "level" and "too close to tell" | default applied 2026-12-28 | "0.016 s apart" left four of four doing the sum themselves (SRV-97), "Level: 0.018 s apart / Mika Marrow by the clock" was read twice by two of two (SRV-104); with "By the clock you were ..." four of four did all ten tasks. How sure a clear gap is was looked for in vain by three of three |
| SRV-104.21 | Sides and colours of a duel | as in Compare, a post and a message: whoever reads is on the right, second and blue, the other on the left, first and orange; the way from a duel to Compare keeps both. Of a duel the reader is not in, its own order. Two karts at one place are drawn side by side | default applied 2026-12-28 | five of five who went from a duel to its comparison stopped at it and looked for their own film anew; after it seven of seven knew it by the colour |
| SRV-104.22 | A duel in which no single corner tells | a sentence, and no count: "Each corner by itself is too close for GPS to tell. Together they do: most of it, 0.20 s from C1 to C2." "Most of it" is at least half of the lead, else that part is left out. Where Compare holds several parts together, the duel's map gives them the colour too. A corner that is level says "close", not "="; on the way the map says "level so far" from the same limit as Compare | default applied 2026-12-28 | "You 0, Max Kessler 0" and eight "=" stood under "You lead by 0.209 s"; with the sentence alone three of three stopped at a map that was grey where it said the time was won |
| SRV-104.23 | The line over the films on arrival | says who, where and what became of it: "You lose most in C8 and out of it, 0.21 s, but win more elsewhere"; where the lap is lost, "and win most of it back elsewhere" or "some of it". Ranked by what is usual it says "usually" | default applied 2026-12-28 | "Most lost: C8, 0.20 s, won back" was understood by none of five: whose, and won back where |
| SRV-104.24 | The figure on films that are on their way | is that of the place that was asked for, from the press on; and a gap beside a name has no colour on the films either | default applied 2026-12-28 | for a second or three it was the last place's, under the new one's name; red stood over "You ahead" in an answer, and over a green "Won here" (all of the first three) |
| SRV-104.25 | A comparison that was answered | says so at its top, and leads there; a row of a list says who was quicker in words, with no signed figure | default applied 2026-12-28 | answers stood at the very end alone; a green "−0.184" stood where the other one was the quicker |
| SRV-104.26 | "Where do I lose it?", where no corner stands out | is answered right under the films with what GPS can tell: "You lose most from C1 to C3. 0.27 of the 0.44 s against your other lap.", or "You lose most in the last third", or "You may lose it in C6. 0.08 s shows there, where GPS is sure only from 0.15 s." where one part has more than half of it and is too small to be sure of, or else "You lose a little everywhere". The line on the film uses the same words. The map has the colour of several parts that tell only together, the list opens such a row to its parts and says whose + and − are, and a card that is sent names the corner that Compare puts first | default applied 2026-12-28 | "Nothing for you to try. No corner stands out" stood there for 76 of 592 pairs of the sample with one clearly behind; it was the dearest thing left in a walk of a week (SRV-101, 8 of 12). "Spread over the lap" stood over a list in which C6 had 0.077 of 0.084 |
| SRV-104.27 | A phone's Back over the player's options | closes them, and not the comparison | default applied 2026-12-28 | three of three landed on the page before |
| SRV-104.28 | Whose lap is which in a comparison somebody else posted | the reader's own is second and blue, wherever they look: in an answer, on its card, in a message and in Compare from there; what is measured is theirs ("You, against Turbo Turnip"), and a note or a comment stays at the corner it was at. What its author wrote is not changed. One's own post, a table of more than two laps, a talk and a friend's file stay as they were made. The marked places are A, B, C, for the drivers have the numbers; a comment may be put at any corner | default applied 2026-12-28 | ten of ten stopped where they were blue and 2 in their own post and orange and 1 in the answer to it; + was then the other's loss, dear for seven. The white 1 on the map was taken for driver 1 by three of three |
| SRV-104.29 | "Where am I slower" in Compare | one figure for one place: a corner told with its way out in the list has the figure of both on the maps too ("C6 and out +0.48"), unless one is won and the other lost; under the map stands by name where the reader is slower and quicker; under Corners the whole lap is one list in the order it is driven, to the thousandth, with its sum. Of two laps of one driver the list opens on this lap, not on what is usual, and what is usual is said of the driver. Two laps of one driver go by the days they were driven, or shared. "Spread over the lap" is said only where no third and no single part has most of it | default applied 2026-12-28 | three of three stopped at "C6 +0.29" beside "0.48 s", at "Lap 7 usually loses most in C1" over a lap that lost nothing there, and at "Lap 1 was quicker than Lap 2" of two days |
| SRV-104.30 | "What do I work on first" in Compare | the corner that costs most, counted as the list counts it, with its way out; how much there is to win stands with it, and where that is not the stretch the film names, why: "You lose more from C3 to C5, but not in one place. Of single corners this one costs most: 0.42 s with the way out." The list opens on this lap for everybody, what is usual is one press away (takes back the default of WEB-333 and SRV-69, by which it opened on what is usual; that names a habit more often, and is not what somebody asks who holds two laps against each other). "Nowhere" is said. The sentence under the films has the list's own figures and no net sums. The strip over the player says "Ahead or behind so far" | default applied 2026-12-28 | three of three stopped dearly at "You lose most in C3 to C5" over "Try in C8", and at the strip, green over a corner that is lost; three of three had to press "This lap" first |
| SRV-104.31 | On which lap an answer is laid that is turned for its reader | the post's own first lap, though that is the second here: every corner's time, brake point and note is the author's to the millisecond, with the two sides changed; the way to Compare says which lap it is (`on=`). Extends SRV-104.28. What is posted from there begins on its own first lap, and its places are carried over. With another lap on the table, or as a talk is recorded, it is laid on the first again | default applied 2026-12-28 | laid anew on the other lap a corner took 4.29 s to one reader and 4.37 to the other |
| SRV-104.32 | A reviewer's words and Compare's own tip for one corner | both, the reviewer's under the tip, with their name, whose lap theirs was held against, and the way to the review; the tip is said to come from these two laps alone. The latest note "to try" of a review one asked for, at this track, that is not ticked off; which of the two is right is not said, as nothing here knows. In a card of a message the two laps are laid as in the post | default applied 2026-12-28 | a coach said "turn in later", the tip was "carry 5 km/h more", and nothing joined them (SRV-97) |
| SRV-104.33 | What a comparison does when it is come to, and at the line | it plays the whole lap from the line; the line over the films names where the most is lost, and all of it is the way there. At the line both stand two seconds with who was first and by how much, then go round. "Lap" goes back to the line and plays. A corner that is level with time lost right after it says what the quicker one did otherwise in it. An address that names a corner opens there, as before | default applied 2026-12-28 | WEB-329 had it play the costliest corner over and over: six of six who came for two laps never saw them start, nor the finish (SRV-101's third week); before it 11 dear halts of two people, after it 3 |
| SRV-104.34 | What Compare says in words of "where?" and "what do they do differently?" | what the other does alike through several corners of which none is lost by itself, in km/h and by the brakes; under a level corner too, that is part of such a stretch; of a lap that is ahead, that the other is quicker nowhere, with where they may be and that GPS cannot tell; for who is ahead of another driver, what these could try. Lost alike in all three thirds is "all along the lap", and a third names its corners and stands first in the list | default applied 2026-12-29 | "Level here" beside "you lose 0.32 s", "Nothing for you to try" to who is ahead or coaches, "the middle third" without its corners and last: 7 and 13 dear halts in SRV-101's third week and at the desk; begun by SRV-101 in 28f77e5d |
| SRV-104.35 | What "Ask for a review" and "Send" out of a comparison take along, and where they stand | the corners that play and the driver one compares with, chosen already, each a press to take away; none on the whole lap, where the server takes the two that cost most, as before. A request may name five corners (SRV-97.19 had three of a stretch). It opens over the comparison. On a phone Send stands at the top beside who was quicker. Of a gap twice what GPS can tell: "GPS is sure of that", without the limit | default applied 2026-12-29 | the stretch one watched was forgotten and "Anyone" was asked (3 of 3 at a desk); Send went behind the films with one swipe; "GPS can tell from 0.07 s", which is of the lap, was held against every corner's 0.15 s |
| SRV-104.36 | Where the caret stands as a page or a sheet opens | at a computer in the field one came for: a chat that is opened, whom to send to, the message once somebody is chosen, a question to a reviewer; not where a hand has gone on to something else, and never on a phone, where it would open the keyboard. A corner whose loss GPS cannot tell has "Won here?" under the film | default applied 2026-12-29 | three people at a desk typed at once and it went nowhere; "Won, unsure 0.07 s" under "0.114 s ahead on the lap so far" was read as of the lap by five of six. The second best lap SRV-101 missed is offered since SRV-100 |
| SRV-104.37 | One part of the lap has one name and one figure wherever Compare tells of it | A corner told with its way out is "C6 with the way out" everywhere ("C6 and out of it" stood beside it), what adds up is said in thousandths as in the list, the button to it and the card that is sent say the list's figure, a card with a corner says the corner's own and "alone". What cannot be told is said as level there too. The gap over the films and both clocks are of one place, also in the picture that is saved | default applied 2026-12-29 | Of one corner there stood 0.54 s, 0.31 s, 0.719 s, "0.31 + 0.23" over "0.306 + 0.236", and C5 was named when C6 had been sent; a saved picture had clocks 0.247 s apart over "0.229 s" |
| SRV-104.38 | Of two laps that brake at one place, one of them once more after it | that place is told of both. The first braking of the one was held against the second of the other | default applied 2026-12-29 | "Brake ~31 m later" was to be tried where both had braked together: 41 of 583 differences between brake points of the sample, 18 of 254 tips |
| SRV-104.39 | The page's files name what they share once, and the shared ones have one letter for a name | "import{u as r}" stood at every border between 600 files, and each of 4,300 lines said a file's whole name. A build step (web/scripts/names-plugin.mjs) gives a thing the same one or two signs where it is lent and where it is borrowed; the build fails where one is asked for that is not there. The file names carry no hash less: an import map would take some 36 KB more and spare who comes back most of an update, but it is a change of how the page starts, for a day of its own | default applied 2026-12-29 | 20.7 KB of 1,704.5 gzipped, 2.1 of the first load, and nothing taken from anybody. Styles nobody uses came to 0.2 KB, sources no build holds to none; larger files in place of small ones cost the first load 9 KB for 7 |
| SRV-104.40 | What Compare says of two laps in one order | is what it says in the other, to the last figure, and every figure is held against the list by a check over all pairs of the sample (`npm run check -- tale`). Speeds at a brake point and over an apex are read on the lap itself, and not on it as it is laid on the other; what a way beside the line asks for goes by the pace of both. A brake point that is told has its bar in the chart. A lap of a recording that a friend drove has the friend's name | default applied 2026-12-29 | Of 18,150 corners 57 had another tip with the laps the other way round, of 2,126 pairs 2 another list; 19 brake points stood in the table where the chart hatched coasting; beside one's own lap a friend's was "Lap 3" |
| SRV-104.41 | A corner braked for twice, on a recording's own pages (the braking table's σ and span, "Braking later went with quicker passes") | stays as it is: the last braking a corner owns, as the desktop has it | default applied 2026-12-29 | On 86 recordings of made-up drivers and the demo it happens in 1 of 11,169 passes: σ moves at 1 of 703 corners (10.5 m to 1.5), no line about braking changes. Those drivers are made to brake once, so this says nothing of people. Planted, it matters: two such laps of ten make σ 29.6 m where 1.9 is true. A read-only probe for the desktop is written (`p21_braked_twice`), for the owner to run on real recordings; the two ports follow what it finds |
| SRV-104.42 | When Compare writes what it shows into its address | not until the page has read the address it was last sent to and those laps are on the table, however long that takes | default applied 2026-12-29 | It waited 0.3 s once and then wrote; on a busy machine the laps before were written over the link, and it was lost. Until then the address says what was asked for, so a copied one is right |

RUL-6 to RUL-8 were not re-asked (his instruction of 2026-09-28). The freeze ended on 2026-11-09,
and their freeze-end defaults were applied 2026-11-12; any reply of his overrules them (section 6).
RUL-7 was overruled on 2026-12-19 by WEB-1, for the web page.

Smaller web decisions taken while building, defaults applied 2026-12-19 and none put to the owner:
PBs are kept only on named tracks; the demo has a drawn view in place of a video and cannot
export; a lap whose chapters' codecs differ cannot be exported; the page keeps the 20 most recent
sessions in the browser's own storage. (That number since: WEB-127.1.) Each is one line in its package's pull request.

RUL-8, COACHING-4 amendment (1) (a corner one lap short at the two-lap line drops out of the
ranking): amended 2026-11-28 by coordinator ruling (wave 27, PR #750), see the 0.30.0 release
section. Reversible by one constant, `coaching.SECOND_PASS_STEP_S = None`.

## 2. Owner acts

Only he can do these. None has a default, and the work goes ahead without them. This public page
names the acts; which of them are done, and any act that concerns only his own files, are tracked
in the maintainers' private notes, not here.

| Act | Note |
|---|---|
| Save the Sandown Club Speed heat pages of 19 Jul, 30 Aug and 19 Sep, whole days | Three accuracy rows at a second circuit wait on them. |
| Upload `docs/media/og.png` as the social preview, and pin the repository | The upload waits for the showcase release's final `og.png` and is asked after that release; the pin waits on nothing. The upload is a copy: re-upload whenever `og.png` changes. |
| A profile name and bio, or a stated choice to stay anonymous | |
| Turn off the unused desktop-app connectors for this project; remove gitnexus | |
| The clip's upload URL, when an agent asks | |
| The About line's headline number, when an agent asks | |
| The board review's real-screen pass (item 15-V1) | Nothing waits on it. |

Two permissions had no default either. Publishing the synthetic `demo-data-v2` beside v1 (a new
release asset, never replacing it) is taken as granted by his "implement the plan … run until
done" (2026-09-28), as `demo-data-v1` and the releases since v0.3.0 were published under his
2026-09-24 mandate. Deleting the stale remote branch `b4/media-reshoot` is **not** done: it holds
two unmerged commits, and nothing needs it gone.

## 3. Standing decisions

### The first-open freeze

**(a) Window.** From 2026-09-28 until the next new recording or Monday 2026-11-09, whichever comes first.
Until then the first-open, focus and PB surface below changes only through the allowed list (c).
It ended on its date, 2026-11-09 (section 6).

**(b) Frozen surface, function by function.** A changed line inside any of these, on either side of a diff:
- `studio/library_controller.py`, `LibraryController`: `update_library`, `_pb_decision`,
  `_land_deferred_verdict`, `_land_named_verdict`, `refresh_library_entry`, `pre_promote_focus`, `focus_add`,
  `focus_replace`, `focus_remove`, `degraded_notice`, `debrief_pb_line`, `offers_pb_compare`,
  `show_pb_moment`, `mark_sessions_dry`, `_records_changed`; the module function `previous_pb_missing_text`.
  (These hold the verdict, pre-promotion and PB paths: `opened_new`, `previous_pb`, `pb_standing`.)
- `studio/focus.py`: the whole module.
- `studio/app.py`, `StudioWindow`: `_land_on_debrief`, `_session_notice` (the first-open clauses),
  `_sync_coaching_menu` (the PB item), `_compare_with_previous_pb`.
- `studio/central_view.py`, `CentralView`: `show_debrief`, `is_debrief`, `_maximize_debrief`, `_end_debrief`.
- `studio/coaching_panel.py`: the class `DebriefBlock`, and `OpportunitiesPanel.set_debrief`.
- `studio/library.py`: `pb_moment`, `previous_pb`, `pb_standing_for`, `pb_moment_for`, `pb_moment_text`,
  `pb_standing_text`.
- `studio/share_card.py`: `pb_mark`. `studio/session_record.py`: `is_empty`, `comparable`,
  `put_if_blank_and_save`.

**(c) Allowed inside the freeze.** Each package may touch only the frozen functions named beside it.
- FIRST-OPEN-LOOP-1 (a sector edit no longer confirms the timing): none; its change sits in
  `CentralView._on_lines`, a new module helper and `studio/session.py` docstrings.
- FIRST-OPEN-LOOP-2 (degraded GPS at an unnamed circuit promises nothing): `update_library` (the
  `waiting_for_name` line) and `degraded_notice`.
- FIRST-OPEN-LOOP-3 (four INFO log lines): `_land_on_debrief`, `_compare_with_previous_pb`, `focus_add`,
  `focus_replace`, `focus_remove`, `mark_sessions_dry`; log calls only, no copy or behaviour change.
- FIRST-OPEN-LOOP-5 (a PB inside timing precision reads "level with your best"): `pb_moment_text`,
  `pb_standing_text`, `pb_mark`; text only.
- COACHING-3 (ADV-2), COACHING-1 (ADV-1, with ADV-4 as its necessary companion: the line row states the
  spread its gate reads), COACHING-2 (ADV-1, the phase clause): none; `DebriefBlock` and `set_debrief` stay
  as they are.
- GATES-4, GATES-5, GATES-6 (the type ratchet): any function above, annotations only (the code with its
  annotations removed is unchanged, and golden does not move).

**(d) The check.** Before a PR merges, its changed lines (`git diff -U0`, merge base to head, both sides) are
mapped to their enclosing function with Python's `ast` and compared with (b) and (c). A changed line inside
a frozen function, from a package not allowed there, holds the PR until the freeze ends. A file name alone
is not the check.

**(e) The race-day read, registered in advance.** Under RUL-5's default it is a read-only listing of the
app's store: file names and dates, with nothing opened. Each signal is reported on its own line. No single
signal counts as success, and none is inferred from another.
- S1: `session_records.json` exists.
- S2: the focus list edited by hand (the "by hand" log lines of FIRST-OPEN-LOOP-3) against the app's default
  left as it was. The log sits in the app's store, which no agent reads, so a listing cannot count it: under
  RUL-5's default (applied 2026-09-28: store listing only, no talk, no counts) it is reported
  "not observable". If FIRST-OPEN-LOOP-3 has not merged before the freeze ends, it is "not observable", never
  "no edits".
- S3: `marks.json` exists.
- S4: where the export was started from (today's "export started" log line; its entry field once
  FIRST-OPEN-LOOP-14 exists). A log count like S2; under RUL-5's default, "not observable".
- S5: a focus verdict. Reachable only with a second session at the same track and session records on both
  sides; otherwise it is reported "not reachable", never "not used".
- S6: a 10-minute talk, only if RUL-5 is answered yes. Under its default the read is the store listing alone.

**(f) What ends it, and what follows.** The first of the next new recording or 2026-11-09 ends the freeze.
The read (e) is then recorded and sent to him as information. RUL-6..RUL-8 are not re-asked (his
instruction of 2026-09-28); their re-ask defaults apply at the freeze end, and any reply of his overrules
them:
- RUL-6 (O5, the focus loop): keep it. FIRST-OPEN-LOOP-15 changes nothing; FIRST-OPEN-LOOP-8 and -10 build.
- RUL-7 (O6, lead the debrief with the lap): no. FIRST-OPEN-LOOP-12 and -14 are recorded as not built; this
  ruling holds them, not the freeze surface.
- RUL-8 (the theme sentence names the deciding corner): build. COACHING-4 builds after the freeze.
- Needing only the freeze end: FIRST-OPEN-LOOP-6, -7, -9, -11, -13, -16, -17, TRUTH-8, TRUTH-12,
  COACHING-5, and PROCESS-5 (two frozen-surface docstrings).
- Not bound by the freeze: TRUTH-9, TRUTH-10 and TRUTH-11 (outside (b)). TRUTH-9 and -10 change what the
  debrief shows, so they merge before the next new recording or wait until the read (e) is recorded.

### The board review's restraint pass (R11)

Closed 2026-09-28 on the FOLLOW ledger's count of the tile target, not re-verified independently
(PRODUCT-8 is unverified). No further restraint pass; the 13-section ceiling on the demo still binds.

## 4. Decided for the owner, 2026-09-24 to 09-28

Under his "act fully autonomously … act as CEO, CTO, COO, CPO" (2026-09-24), and "don't ask me
questions, run until done" (2026-09-28). Each is open to his overrule.

**Proxy decisions** (the board ledger's ten, in its order, plus one):

1. The original recordings write-locked (2026-09-24).
2. The owner's checkout moved to `main` (2026-09-24).
3. A branch ruleset on `main`: a pull request and green CI (2026-09-24).
4. Merged branches deleted on merge, and the old ones pruned (2026-09-24).
5. The repository's website field set to the landing page (2026-09-24).
6. The Sandown stills and a 20 s clip of the best lap approved for the public pages (#385; the
   stills re-shot in #441).
7. Footage consent: no recording or telemetry published; the demo and the CI fixture are synthetic
   (#371). Now RUL-9.
8. v0.3.0 approved and published (#390).
9. The engineering notes' candour kept at summary level (#388).
10. Exports stay beside the footage (2026-09-24).
11. Extra: the accuracy claim re-proven at MK from its public timing; Sandown left for him (#382).

**Two CPO calls**, both in #399: the "brake N m later" hint retired from Coaching, after the
measurement that refused it (#395); and the braking-direction line shown only where it survives a
per-recording Holm correction.

**Built on his mandate, on an unconfirmed premise**: the kart-number session record (#386) and the
focus list pre-promoted at a first open (#391) assume arrive-and-drive sprints, the premise RUL-3
records as unconfirmed.

**Two corrections**: the north-star was logged as "adopted in docs as a hierarchy" on 2026-09-24
but never committed (RUL-1 now records it); and no GitHub social preview was ever uploaded, though
#441's description assumed one (checked 2026-09-28).

## 5. Recorded before the 0.6.0 release, 2026-09-30

The showcase release (RUL-12) is cut with these outcomes, each recorded 2026-09-30. D8's checks
look for an input once; what is missing then rides the next release, so no act holds this one.
These are what each check found when its batch was dispatched, not a status of section 2's acts.

- **The Sandown timing sheets (D8, first check):** not in hand at their check, so FRONT-DOOR-12's
  three accuracy rows at a second circuit ride the next release, and 0.6.0 says "at one circuit".
- **The demo (D8, second check):** `demo-data-v2` was published 2026-09-30 as a pre-release beside
  `demo-data-v1`, which stays, under the permission section 2 records as taken: a decision taken
  for him, not his answer. The plan's demo measure, a corner worth at least 0.3 s, is met: the
  demo's debrief ranks its planted corner first, at 0.36 s.
- **The clip's upload URL (D8, third check):** not given, so FRONT-DOOR-9 (a player on the README's
  first screen) closed at its gate; the README keeps its text link to the clip.
- **The author box (D8, fourth check):** its wording was not approved, so FRONT-DOOR-13 (five lines
  on who built Pacer, and how) closed at its gate; the pages keep today's wording.
- **PROCESS-8** (R13's restore test): not run before this release; it is recorded here when it runs.
- **PROCESS-10** (the mutation teeth, re-run 2026-09-30): the core suites kill all 34 planted core
  defects, up from 31 at the 2026-09-28 review.
- **Owner acts and late replies:** none reached this record between 2026-09-28 and this release
  beyond the four checks above, and no reply overrules a default of section 1: every row stands.

## 6. Recorded after the freeze, 2026-11-12

Each item below is recorded 2026-11-12.

- **The freeze ended on its date, 2026-11-09**, with no new recording opened before it.
- **The race-day read (S1-S6, section 3 (e)) could not be taken:** no new recording was opened in
  the app, so there is no race day to read. No signal is reported, and none is inferred.
- **RUL-6 to RUL-8 were not re-asked** (his instruction of 2026-09-28), so their freeze-end
  defaults apply, each a default applied 2026-11-12 on the owner's instruction not to be asked:
  - RUL-6, the focus loop: keep it. FIRST-OPEN-LOOP-15 is then a no-op.
  - RUL-7, lead the debrief with the lap: no. FIRST-OPEN-LOOP-12 and -14 are not built.
  - RUL-8, the theme sentence names the deciding corner: build. COACHING-4 builds.
- **What came in since the 0.6.0 release:**
  - v0.6.1 was released 2026-11-12 (#509 to #525).
  - CI moved to macos-15 after GitHub stopped accepting macos-14 (#522).
  - FIRST-OPEN-LOOP-10 waits for a race day.
  - TRUTH-8 and TRUTH-12 wait for a race day, and for the recordings they measure on to be
    reachable again: they are not reachable at their configured paths.

## 7. Recorded at the 0.7.0 release, 2026-11-13

- **v0.7.0 was cut 2026-11-13** from #526 to #539: one first-open verdict with a state for a refused
  Library write, the PB line ordered by when sessions were recorded, a second camera's recording
  kept apart, no compare offered against footage known missing, one focus-list gate and a theme
  sentence that names its deciding corner. The real-footage checks and the manual half of the
  golden gate could not run for it: the recordings are not reachable at their configured paths.

## 8. Recorded at the start of the 2026-11-14 campaign

On 2026-11-14 the owner gave a new instruction for a long autonomous campaign: "The goal: make
the app much, much cooler." and "I will not be answering questions during the session. Decide,
write each decision down, and keep going." Each item below is recorded 2026-11-14.

- **What it changes.** The playbook's Product rule (section 5 of
  [AGENT-PLAYBOOK.md](AGENT-PLAYBOOK.md): a product pull request needs a defect the owner hit or
  a ruling he made, and holds `studio/*.py` net lines at 0 or fewer, until the race-day
  experiment reports) is lifted for this campaign by that instruction: product pull requests may
  add capability. Every other rule stands: measure first, honesty, refusals, one focused change
  per pull request, the gates. The first-open freeze had already ended (section 6).
- **Defaults applied 2026-11-14 on the owner's instruction not to be asked**, each open to his
  overrule:
  - The first-open debrief may gain a picture (the best lap and the track with the focus
    corners), but its copy does not change and no lap-first button is added: RUL-7's default
    stands.
  - A look that would change the app's or an export's identity ships as an option, with today's
    look kept as the default.
  - Nothing is published outside the repository beyond tags and GitHub releases of the app, at
    most one per wave that a user can see.
  - The tags rule of the playbook's section 5 ("only on the owner's use / a capability an
    evaluator can see") is read as met by each such wave's visible capability.
- **Not built, waiting on the owner:**
  - A track-surface (bump) map from the vertical accelerometer: a measured, repeatable signal on
    one recording; whether it earns a surface is his call.
  - A coaching "line" lever from the apex lateral offset: supported on one recording only, so it
    needs a second recording at the same circuit to replicate before it may ship.

## 9. Recorded at the 0.8.0 release, 2026-11-14

- **v0.8.0 was cut 2026-11-14**, the first-look release, from #541 to #550 (#549 waits for the
  next wave). #543 to #548 are Wave 1 of the campaign section 8 records: a picture on the
  first-open debrief (the best lap's time beside its speed-coloured line, the focus corners
  ringed), a Δbest column in the lap table, the map's lap line as a hero stroke with brake points
  and a start/finish mark of their own, CORNERS BY LAP as a heat-map, and corner labels on the
  speed chart with every Δ naming its baseline. #550 fixed a regression of #545 before it was
  released (the lap grid fits beside its sector columns again). #541 shortened the README's
  acknowledgement and #542 moved a CI export test onto software decode.
- **What could not run for it.** One recording the real-footage checks take is on this machine,
  and five checks ran on it: the three render checks and the two pedal-band checks. Eleven
  reported Skipped because their recordings are not here: the compare-reference check, the
  ideal-lap table check, the seven measured-figure table checks, the MK accuracy check and the
  two-Sandown-sessions verdict check. The manual half of the golden gate did not run; no change in
  this release touched the core, and the synthetic golden gate passed.
- **The media.** `debrief.png` was re-captured on the synthetic demo, now with the picture, and
  `accuracy.png` from its numbers. `hero.png`, `map.png` and `og.png` show the look before 0.8.0
  and are waived as stale: their recording is not on this machine, and re-shooting them from the
  one that is would publish stills of a recording RUL-9 did not approve. That waits for the
  owner's word; the pages say those pictures are v0.7's. The other five files are renewed:
  0.8.0 changed nothing they show.
- **Closed without a change.** A package of four reported window defects found none to fix:
  three were artefacts of the offscreen test screen and did not reproduce in the window itself,
  and the fourth was already fixed on main.

## 10. Recorded at the 0.9.0 release, 2026-11-15

- **v0.9.0 was cut 2026-11-15**, the it-moves release: 9 pull requests from #549 to #562, Wave 2
  of the campaign section 8 records. The Lap race (#549 its core, #553 the map and its card), a
  live compare Δ on the seam and gain shading between two speed traces (#552), a corner hover
  link between the speed chart and the map (#554), a tail behind the map's playhead (#555), a Δ
  readout that rolls on a seek and a Reduce motion switch (#557), and the keys that now say why
  they did nothing (#561). #559 and #562 are refusals only.
- **Defaults applied on the owner's instruction not to be asked**, each open to his overrule:
  - **The Lap race shows packs, not a rank ladder** (#549, #553). On a real 36-lap session most
    adjacent laps sit inside the tie threshold for most of the race, so a pack is the laps within
    it of the pack's first lap, and only that lap has a position. On an unconfirmed start line the dots still run, but unranked, with
    no intervals and no gap to the best. On a recording timed on the video clock the threshold
    widens to 0.15 s. There is no label on each dot (and no follow-cam: superseded by the addendum
    below, #576).
  - **Motion is the Δ roll only** (#557): after a seek within one lap the Δ readout counts to its
    new value, never while playing and never across a lap or baseline change. View ▸ Reduce
    motion turns it off, and until the user chooses, it follows macOS's own Reduce Motion. The
    fade of the lap you left on the map and the slide of the race card's rows were measured and
    not built: [refused-2026-09.md](../studio/docs/refused-2026-09.md) §28 (#562). The fade can
    come back as a fade built on the map's own colour buckets whose added frame cost fits the
    ~2 ms transition budget #557 set; that section names it.
  - **Chart antialiasing stays off**: [refused-2026-09.md](../studio/docs/refused-2026-09.md)
    §23, measured in #552.
  - **Gain shading is drawn only on the distance axis** (#552): at the same time the two karts are
    at different places, so the time axis shades nothing and its legend says why. Where the speed
    gap is within twice the noise of two traces (±1.75 km/h), or the Δ-rate disagrees with it,
    the band stays unshaded.
  - **The clip and share-card ideas of the design pass were refused with their numbers** (#559):
    a predicted lap time, a scrolling Δ-trace band, sector chips and per-corner cells on the share
    card, sections 24 to 27 of the refusals record.
- **What could not run for it.** As at 0.8.0, one recording the real-footage checks take is on
  this machine, and five checks ran on it: the three render checks and the two pedal-band checks.
  The same eleven as at 0.8.0 reported Skipped because their recordings are not here. The manual half of the golden gate did
  not run; no change in this release touched the core, and the synthetic golden gate passed.
- **The media.** `accuracy.png` and `debrief.png` were re-captured, both byte-identical to
  0.8.0's: nothing they show changed. `hero.png`, `map.png` and `og.png` are waived again as
  stale, for 0.8.0's reasons, and they do not show 0.9.0's map either: the playhead tail, the
  hovered-corner ring and the Lap race. The other five are renewed: 0.9.0 changed no Stats-page
  module and not the core, and its one export change moved the map inset's comet tail from
  `export_video.py` to `timeline.py`, its body the same but for a typing cast. A Lap race still on the demo was tried
  and not published: its 14 laps run within about 0.9 s of each other, one clump of dots too
  small to read at the width the pages show it.
- **Open for the owner.** Re-shoot the landing stills from another recording, or keep the
  waivers? The one recording on this machine is not one RUL-9 approved for publishing.
- **Addendum, 2026-11-16: the Lap race may follow the field** (`cool/race-follow`), superseding
  "there is no follow-cam" above. That default rested on a range change per tick being a full
  repaint, and it is not one. Measured interleaved (the plain race, Follow and fixed 30, 60, 90
  and 150 m views each a window of their own, all advanced on the same tick in a random order;
  the demo at the 917×230 map of a 1440×900 window; 4,605 ticks each; offscreen raster at a load
  of 14 to 16), the main thread's CPU time per tick was 5.9 / 9.2 / 11.1 ms plain and
  9.1 / 12.9 / 15.0 ms with Follow (median / p95 / p99), and on the same tick Follow cost
  +3.1 / +5.9 / +7.6 ms over the plain race: the +8 ms budget holds at the median and p95 and is
  near its edge at p99, and a fixed width costs the same to within 0.5 ms. The wall-clock p95
  was 20.0 ms plain and 28.6 ms with Follow on that loaded machine; 141 of Follow's 156 ticks over
  33 ms used under 16 ms of CPU (descheduled, not working). Compositing on screen was not
  measured. It ships as an option, off by default and remembered once chosen (the race card's
  crosshair button, View ▸ Follow the race, ⇧R): off by default as the conservative default
  applied on the owner's instruction not to be asked, not for its cost. The view centres on the
  middle 80 % of the dots and the selected lap's dot at the narrowest of 30 to 150 m that holds
  them, eased in race time inside a dead-zone box (a pause or the finish completes the zoom), with
  a scale bar; with it off a race never touches the view, and leaving puts the view back exactly.
  Open for the owner: should it be on by default?

## 11. Recorded at the 0.10.0 release, 2026-11-16

- **v0.10.0 is the it-leaves-the-app release**: 6 pull requests from #556 to #571, Wave 3 of the
  campaign section 8 records. A ghost of the best lap on the export's minimap (#556) and corner
  cards on the clip (#558), both Extras of the overlay dialog; the lap card's track with the
  start/finish mark and the way the laps run, corner labels, the biggest-opportunity corner ringed
  and a footer that says how the time was taken, and the same start/finish mark on the debrief's
  picture (#560); a lap-strip card (#564); a Broadcast overlay Style with a timing tower, a Δ bar,
  a big speed and a bigger minimap with corner labels (#565); and the QA fixes before the release
  (#571): the ghost drawn as a ring round the kart dot when it is beside it, a "LAST" line with
  the finished lap's time on whole-recording Broadcast exports, and layouts that never fail an
  export (the honesty stamp falls back to the Classic stamp's place; a layout failure says so).
- **Defaults applied on the owner's instruction not to be asked**, each open to his overrule:
  - **Classic stays the default Style, unchanged** (#565). With Style on Classic and no Extras
    ticked, the painter never reaches the new `studio/overlay/` package, and the export decodes frame-identical to
    0.9.0's: a 540p libx264 render of a demo lap from v0.9.0's `studio/` and from 0.10.0 had equal
    `ffmpeg -f framemd5` on all 1365 frames (and the files were byte-identical), and
    `tests/test_export_ghost.py` holds it at the painter level.
  - **The Extras are off in Classic and on in Broadcast, remembered per style** (#556, #558,
    #565): each style keeps its own two ticks, so nothing ticked in Broadcast carries into a
    Classic export.
  - **The Δ bar's scale is each lap's own** (#565): the first round step above that lap's
    largest |Δ|, printed at both ends, so one slow lap does not flatten the others on a
    whole-recording export and the bar never clips.
  - **Corner cards use the 0.07 s rule** (#558): inside the timing precision, decided on the
    printed Δ, a card reads "≈ best" in neutral white. Not the Stats ▼ step, under which the
    design lane measured that 95 % of cards would read "≈".
  - **The lap-strip card's heights are proportional to the gaps** (#564): the best lap is a tick
    and a ★ on the zero line, and a bar is as tall as its time off the best. A lap past the Laps
    table's bar scale is cut at a dashed line and named in the legend with its real gap.
  - **The LAST line names its baseline** (#571): its Δ is always to the best lap, so it reads
    "Δbest" even under a tower reading "Δref". Under provisional timing it shows the time only,
    as the Laps table blanks its Δbest column there.
- **The media.** `accuracy.png` was re-captured, byte-identical to 0.9.0's. `debrief.png` was
  re-captured on the synthetic demo: its picture gained the start/finish mark and its arrow
  (#560). `lapstrip.png` is new, the demo's lap-strip card through the app's own writer; two
  captures were byte-identical. `hero.png`, `map.png` and `og.png` are waived again as stale, for
  0.8.0's reasons. `data-trust.png` and `ideal-lap.png` are renewed: 0.10.0 changed no Stats-page
  module and nothing under `pacer/`. The export stills `overlay.jpg`, `best-lap.jpg` and
  `best-lap.mp4` are renewed with a different reason from 0.9.0's: 0.10.0 did change export code,
  but a Classic export with no Extras is frame-identical to 0.9.0's (above), so the pages still
  show the default look. No Broadcast still was published: the demo's picture is a busy title
  card, and a frame of real footage is the owner's call.
- **What could not run for it.** As at 0.9.0, one recording the real-footage checks take is on
  this machine, and five checks ran on it: the three render checks and the two pedal-band checks.
  The same eleven reported Skipped because their recordings are not here. The manual half of the
  golden gate did not run; no change in this release touched the core, and the synthetic golden
  gate passed.
- **Open for the owner.**
  - Should Broadcast be the default Style?
  - Should the Extras open ticked in Classic too?
  - The Classic lap strip colours a Δ of +0.06 s as lost, while the Laps table and Broadcast show
    it neutral inside the 0.07 s precision. Making Classic agree would change Classic's pixels, so
    it was left as it is.
  - Under provisional timing the overlay still shows "★ BEST" and the Δ, while the Laps table
    withholds both.
  - A Broadcast still from real footage, and re-shot landing stills: the one recording on this
    machine is not one RUL-9 approved for publishing.

## 12. Recorded at the 0.11.0 release, 2026-11-16

- **v0.11.0 is the it-tells-the-story release**: 6 pull requests from #566 to #573, Wave 4 of the
  campaign section 8 records. The story core, slow-lap notes and three session moments in a
  Qt-free module (#567); the middle half of your laps beside σ, a Corners σ hover and a row in the
  exported report (#568); the Laps table's ▼ cue naming the corner, and its tooltip, on a slow
  lap, whose click rings the corner on the map (#569); Stats ▸ MOMENTS, each moment a Jump (#570); four refusals, sections
  29 to 32 of [refused-2026-09.md](../studio/docs/refused-2026-09.md), with an addendum to §28
  (#566); and the QA fixes before the release (#573).
- **Defaults applied on the owner's instruction not to be asked**, each open to his overrule:
  - **A slow-lap note has one baseline, your typical lap**, the median clean lap (#567). A lap is
    slow when it is more than the larger of the clean laps' middle half and 0.50 s over it: a
    default chosen on few sessions, and every tooltip states the rule and says so. Each corner's
    share is its time over its own typical pass, and only a corner beyond the CORNERS BY LAP ▼ step
    is named. The ▼ cue in the row appears only when one or two corners hold the loss (#569).
    Straights are never named: the grid has no noise gate for them yet.
  - **A lap after a left-out lap is labelled** "(after Lap N, left out)", or "(after a too-brief
    crossing)"; its numbers are the same with or without the label (#573).
  - **Three moments kept**: the best lap, the biggest single-corner loss and the best 5-lap run
    (#567, #570). A best 3-lap-run moment was not built: the PACE tile carries that figure, and 5
    of the demo's 12 runs sit within 0.07 s of the best. The best pass per corner and the longest
    run with no ▼ were refused (§32): the first is a tie of 6 to 11 passes at six of the demo's
    seven corners, and the second counts the grid's outlier cells, not its calm: 16 % of
    pure-noise grids run at least as long as the demo's 8 laps.
  - **The middle half is a width** (#568): "middle half spans 0.59 s", the upper quartile minus
    the lower over the clean laps, never a ± about the median, and shown only from 5 laps, below
    which one slow lap reaches a quartile. A lap width under 0.07 s prints "< 0.07 s"; a corner's, under 0.01 s, "< 0.01 s".
  - **An estimated clock widens a moment's ties to 0.15 s**, the Lap race's own bound, and says so
    (#567).
  - **MOMENTS sits under PACE**, above IDEAL LAP, and is absent when it would only repeat the best
    lap the PACE tile already prints (#570, #573).
  - **The PACE tile reads "race pace · best 3-lap mean"**, in the exported report too, so it is
    not read as the 5-lap run's median below it (#570).
- **The media.** `accuracy.png` and `lapstrip.png` were re-captured, byte-identical to 0.10.0's.
  `debrief.png` was re-captured on the synthetic demo and changed in two rows: the Coaching
  reason now reads "middle half of laps spans" where it read "within" (#573). `moments.png` is
  new: the demo's Stats page from PACE to the foot of MOMENTS; three captures were byte-identical.
  `hero.png`, `map.png` and `og.png` are waived again as stale, for 0.8.0's reasons.
  `data-trust.png` and `ideal-lap.png` are renewed with a new reason: 0.11.0 did change Stats-page
  modules (the σ caption, the race-pace caption, MOMENTS, the Corners σ hover), but none inside
  these crops; the modules that draw them are unchanged since v0.10.0, and a demo render of both
  shots from v0.10.0's `studio/` and from 0.11.0 is byte-identical. The export stills
  `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed: 0.11.0 changed no export-video
  code.
- **What could not run for it.** As at 0.10.0, one recording the real-footage checks take is on
  this machine; the rest report Skipped because their recordings are not here. The manual half of
  the golden gate did not run; the core is unchanged, and the synthetic golden gate passed.
- **Open for the owner.**
  - The CORNERS ▲ "erratic" mark against the middle half: on the demo the sixth corner carries ▲ with the
    smallest middle half, 0.03 s, its σ coming from one lap. A fix is in review for the next
    release (#574).
  - The Classic lap strip colours a Δ of +0.06 s as lost, inside the 0.07 s precision.
  - Under provisional timing the overlay still shows "★ BEST" and the Δ, while the Laps table
    withholds both.
  - Should Broadcast be the default Style?
  - The landing stills: re-shoot `hero.png`, `map.png`, `og.png` and the two Stats crops from
    another recording, or swap the Stats crops for demo captures, and a Broadcast still from real
    footage; the one recording on this machine is not one RUL-9 approved for publishing.

## 13. Recorded at the 0.12.0 release, 2026-11-16

- **v0.12.0 is the one-story release**: 13 pull requests from #574 to #587, Wave 5 of the campaign
  section 8 records. The CORNERS ◆ mark (#574); a lap pick that ends a comparison (#575); Follow
  in the Lap race (#576); the debrief's best-lap picture drawn once, and the export tests isolated
  (#578); two refusals, sections 33 and 34 of
  [refused-2026-09.md](../studio/docs/refused-2026-09.md) (#579), and section 29's figures
  corrected (#580); the session report that tells the Stats page's story (#581); the Laps table's
  slow-lap finder (#582); the export gates' order, tests only (#583); one ProRes probe per process
  (#584); plates under Broadcast's texts (#585); and the QA fixes before the release: one printed
  number per corner pass (#586) and Coaching's level step (#587).
- **Defaults applied on the owner's instruction not to be asked**, each open to his overrule:
  - **◆ marks consistency, not ▲** (#574): ▲ means "ahead" in every Δ readout. Up to 3 corners
    and at most half the field, ranked by middle half × median loss, not σ × loss, so one unusual
    pass no longer earns it; none under 5 counted passes or with a middle half under 0.07 s, the
    level step. The σ hover names the one pass when leaving it out drops σ below a fraction of
    itself. On the demo the first and fifth corners carry ◆; the sixth (σ 0.22 s, middle half
    0.03 s, its σ carried by Lap 6) is unmarked. This closes section 12's open ▲ question.
  - **A lap pick ends a comparison** (#575): a pick, a MOMENTS Jump or a Coaching Jump leaves
    compare first and says so; the Laps table shows the pair.
  - **Follow is off by default** (#576), the conservative default, not for its cost: section 10's
    "no follow-cam" is superseded by its 2026-11-16 addendum, which carries the measurement (+3.1 /
    +5.9 / +7.6 ms of CPU per tick at the median / p95 / p99 over the plain race, offscreen raster
    only; compositing on screen not measured). View ▸ Follow the race, ⇧R or the race card's
    crosshair; remembered once chosen. The view fits the middle 80 % of the field plus the
    selected lap.
  - **The report** (#581): the app's dark tokens on screen, white on paper; the Stats page's order
    and words; no Grip column (the app reads grip lap to lap within a corner, not as a report
    figure); the lap strip embedded as the app's own PNG, so the report stays one self-contained
    file.
  - **The finder scrolls, it does not select** (#582): the charts, the video and a comparison
    stay; the outline clears on a key move or another pick (#586).
  - **Refused**: section 33, "N of M slow laps lost their time at one corner" (on the demo 1 of 1,
    p 1.00; a p ≤ 0.05 gate was refused too), and section 34, splitting a long corner window in
    two (it renumbers every corner, and the demo has no valley to split); section 29's figures
    were corrected to laps by number (#580).
  - **The ProRes probe** (#584): one in flight per process, shared by every dialog and export; a
    miss is never kept; a success, an unlisted encoder, a bent alpha or a timeout is; one export
    action pins the encoder once, so the estimate and the render agree.
  - **Broadcast plates** (#585): under the Δ bar's scale, the honesty stamp and the g readout, at
    alpha 230; the minimap's corner labels outlined heavier; the corner cards left at 3.2:1
    because they are shared with Classic, whose pixels stay identical.
  - **The printed-loss convention** (#586): a pass's gap is the printed pass minus the printed
    typical, and Med loss the printed Median minus the printed Best, so every surface prints one
    number per pass and the reader can check it. On the demo Lap 6 at the sixth corner reads
    +0.82 s in the Laps table, Stats and the report (Stats said +0.83 s); the fourth corner's Med
    loss reads +0.06 (was +0.07) and the CORNERS note "Summed, that is 0.77 s" (was 0.78); 19
    CORNERS BY LAP hovers move by 0.01 s. The ▼ rule now rounds the median too: 3 of 144,400
    swept cells are newly marked, none on the demo.
  - **Coaching's level step** (#587, the conservative subset): Coaching never names consistency as
    the reason at a corner whose passes are level with each other, a middle half under the 0.07 s
    step Stats ▸ CORNERS uses; it names another habit that clears its own floor, or says "no one
    habit explains it: your passes here are level with each other". The ranking, the focus corners
    and the weighing of reasons are unchanged: the demo's debrief still puts its first, second and
    seventh corners on the focus list. The synthetic golden baseline was re-cut in a reviewed
    change of 18 leaves (the reason's kind, its contribution and the theme's cause only), and one
    published cell of the theme table in `studio/coaching.py` was re-measured (a chapter row's
    "consistency 74 %" now reads "coasting 26 %"). Not ranking corners that lose under 0.07 s, and
    picking the reason on the middle half instead of σ, were measured and left for the owner,
    because both would change which corners the debrief shows.
- **The media.** `accuracy.png`, `debrief.png`, `lapstrip.png` and `moments.png` were re-captured
  on the synthetic demo at a clean commit, all four byte-identical to the files already committed:
  `debrief.png` had been re-captured by #587 (its rows' reasons now say the passes are level), and
  this release records it at a real commit; `moments.png` shows nothing #586 changed. `hero.png`,
  `map.png` and `og.png` are waived again as stale, for 0.8.0's reasons; they show neither the
  slow-lap footer nor Follow. `data-trust.png` and `ideal-lap.png` are renewed: 0.12.0 changed
  Stats-page modules (the ◆ mark, the printed losses, helpers moved for the report), and among the
  modules that draw these crops only comments and new stylesheet rules for the Laps footer; a demo
  render of both shots from v0.11.0's `studio/` and from 0.12.0 is byte-identical. The export
  stills `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed with a new reason: 0.12.0
  did change export code (#584, #585), but neither change reaches a Classic export: a
  painter-level render of 192 Classic configurations on the demo, 3,072 frames overlay-only and
  composited, from v0.11.0's `studio/` and from 0.12.0 is byte-identical.
- **What could not run for it.** As at 0.11.0, one recording the real-footage checks take is on
  this machine; the rest report Skipped by name because their recordings are not here. The
  published real-footage Coaching tables (`test_the_coaching_tables_match_the_footage`) cannot be
  re-verified offline. Follow's cost was measured offscreen only. The manual half of the golden
  gate did not run; the core is unchanged, and the synthetic golden gate passed on its reviewed
  re-cut.
- **Open for the owner.**
  - Should Coaching rank a corner whose time lost is under 0.07 s at all? On the demo only the
    first corner would remain, and 5 of 9 synthetic sessions would lose their debrief landing.
  - Should Coaching weigh the consistency reason on the middle half instead of σ?
  - The apex and braking reasons have no noise floor.
  - The habit planted in the demo is ranked only on the demo's own seed.
  - The Classic lap strip colours a Δ inside 0.07 s as lost; under provisional timing the overlay
    still shows "★ BEST" and the Δ while the Laps table withholds both.
  - Should Broadcast be the default Style, and should the Extras open ticked in Classic?
  - The ◆ glyph, and Follow's default (off).
  - The landing stills: re-shoot them from another recording, and a Broadcast still; the one
    recording on this machine is not one RUL-9 approved for publishing.
  - The keys 1-5 right after a load, on a real display.
  - Pull request #582's commit list still shows a comment, since removed, that cited a real
    session; main never carried it.

## 14. Recorded at the 0.13.0 release, 2026-11-17

- **v0.13.0 is the report release**: 4 pull requests from #589 to #592, Wave 6 of the campaign
  section 8 records. The lap card's baseline line and the one-column shortcuts card (#589);
  Coaching's shortlist rule and page strings moved into `coaching.py`, with one fix, no "+0.00 s"
  card opportunity (#590); the report's pinned chart and map, its Laps headers and two leak fixes
  (#591); and the report's front page (#592).
- **Defaults applied on the owner's instruction not to be asked**, each open to his overrule:
  - **The report's figures are pinned, not grabbed** (#591). Chart: the one the app opens on, the
    best lap against the synthetic ideal lap, falling back to the two fastest laps against the
    best; a one-lap session gets Speed only. Map: the best lap coloured by speed, its brake glyphs
    and corner labels, the whole track framed, no drag cue or video marker. Both on distance, in
    the reader's unit, at fixed sizes (960×480 and 960×600), each captioned. Why: the live grab
    embedded whatever the window showed, and from the debrief an empty image. The copies are
    destroyed at once (about 14 MB per report leaked before). A figure that fails leaves a note
    rather than costing the document.
  - **The front page** (#592): the lap card beside COACHING, printed from the ordinary Coaching
    page's text (braking-direction lines included) even when exported from the debrief. No card
    on provisional timing. With too few laps, the page's own empty state. A closing note tells the
    headline's total from the ideal lap's gap; the scope note counts the shortlist the headline
    sums.
  - **The card's wording** (#589): "typical pass vs your best lap's" (`stats.TYPICAL_PASS`,
    `coaching.LOSS_BASELINE`). "median vs your best lap" was refused: it reads as the median lap.
  - **The shortcuts card is 640 px** (#589): one key column for every group, set by its widest
    cell; gesture rows are a bare verb and name their object in the description. At 560 px eight
    descriptions wrapped.
  - **Conservative choices**: the strings moved without rewording (a dump of the Stats page's
    observable state is equivalent to v0.12.0's); the card shows no opportunity rather than
    "+0.00 s"; nothing in the live app's look changed; no report screenshot was published.
- **The media.** `accuracy.png`, `debrief.png` and `moments.png` were re-captured on the synthetic
  demo in one run and `lapstrip.png` in a run of its own, at a clean commit, all four
  byte-identical to the files already committed. `hero.png`, `map.png` and `og.png` are waived
  again as stale, for 0.8.0's reasons: 0.13.0 changed nothing these pictures show (its map change
  is a report-only copy of the map), and a re-composition of `og.png` is byte-identical.
  `data-trust.png` and `ideal-lap.png` are renewed: a demo render of both shots from v0.12.0's
  `studio/` and from 0.13.0 is byte-identical. The export stills `overlay.jpg`, `best-lap.jpg` and
  `best-lap.mp4` are renewed: 0.13.0 changed no export-video code, and a painter-level render of
  96 Classic configurations on the demo, 1,536 frames overlay-only and composited, from v0.12.0's
  `studio/` and from 0.13.0 is byte-identical. The report and the share card have no published
  image.
- **What could not run for it.** As at 0.12.0, one recording the real-footage checks take is on
  this machine; the rest report Skipped by name because their recordings are not here. The
  transport keys (Space, ←/→, `,` / `.`) could not be confirmed offscreen. The manual half of the
  golden gate did not run; the core is unchanged.
- **Open for the owner** (new).
  - The report's Laps table prints lap times to 3 decimals, where the app shows 91.4.
  - The theme's "79 % of that time" is a share of all ranked corners, while the headline above it
    sums the top 3 (0.43 s).
  - A session reload can strand widgets.
  - The landing stills, and whether to add a report screenshot.
  - With nothing ranked, the lap card's "Drive a few more clean laps" sits beside COACHING's "no
    corner clears its spread".
  - A one-lap report says "Your ideal lap is 0.00 s under your best."
  - The map key in the report keeps its collapse chevron.
  - The capture tool writes different `lapstrip.png` bytes depending on what else the same run
    captures; this release shot it in a run of its own.
- **Open for the owner** (carried from section 13): ranking corners that lose under 0.07 s at all;
  weighing consistency on the middle half rather than σ; the apex and braking reasons have no
  noise floor; the demo habit is ranked only on its own seed; Classic colours a Δ inside 0.07 s;
  the overlay's ★/Δ under provisional timing; Broadcast as the default Style; Extras on in
  Classic; the ◆ glyph; Follow's default; re-shooting the landing stills and a Broadcast still;
  the keys 1-5 right after a load on a real display; pull request #582's commit list comment; the
  published real-footage Coaching tables cannot be re-verified offline.
- **The campaign ends with this release** (discovery round 3: one small wave, then stop).
  Leftovers, ranked: the open questions above; then the brake glyph colour map against the chart's,
  the "best rolling" note, one lap in two colours, the speed-panel chip, the welcome page, the
  "most of it on the apex" tail, and the fifth corner's label under the Broadcast minimap's kart
  dot.

## 15. Recorded at the 0.13.1 release, 2026-11-17

- **v0.13.1 is a patch release**: 4 pull requests from #594 to #597, Waves 7 and 8 of the campaign
  section 8 records, run after the owner said to continue past 0.13.0. Discovery round 4's verdict
  was two truth fixes, then stop. The report's edge states (#594); Coaching says only what the page
  shows (#595); the report's Laps table at the app's precision (#596); and `fmt_time` carrying the
  minute (#597). No capability was added and nothing in the live app's look changed except the
  words of two Coaching lines.
- **Defaults applied on the owner's instruction not to be asked**, each open to his overrule:
  - **When nothing ranks, the lap card repeats Coaching's headline** (#594), word for word, where
    it asked for "a few more clean laps"; that line is kept for too few clean laps, the one state it
    is true of. On a synthetic session of 4 laps that lists five corners and ranks none, the card
    and the report's COACHING section now say the same thing.
  - **No 0.00 is printed as a measurement** (#594). The ideal-gap sentence ("Your ideal lap is
    … under your best") is withheld whenever one lap won every segment, the gate the IDEAL LAP
    group already reads, which a one-lap session always meets; Med loss under two counted passes is
    a dash, and with every cell a dash the CORNERS note prints no sum.
  - **The theme's share keeps its number and names its base** (#595): on the demo, "79% of the
    time your 4 ranked corners lose is in" its first corner, under "0.43 s across your top 3
    corners", where it read "79% of that time". When the ranked count equals the shortlist the sentence is unchanged. Re-basing the
    share onto the shortlist (84 % on the demo) stays open.
  - **A level row takes no phase tail** (#595): "no one habit explains it: your passes here are
    level with each other (…, under 0.07 s)" no longer ends "— most of it on the apex" (the demo's
    seventh corner: thirds of 0.011, 0.020 and 0.001 s). The "How to find it" hover names the
    measured braking-direction line, not the estimated brake-point line retired earlier, and the
    debrief, whose rows never carry that line, has a hover of its own.
  - **The report's Laps cells print at the app's precision** (#596): whole metres, speeds to one
    decimal in the reader's unit, splits and corner times to two, a missing number as a dash. The
    lap time keeps three decimals, in seconds under the "Time (s)" header, so two laps a thousandth
    apart never read level. `laps.csv` is byte-identical to 0.13.0's.
  - **`fmt_time` carries only at the boundary** (#597): a time within half a millisecond under a
    minute prints "1:00.000", not "0:60.000"; every other printed time is byte-identical.
- **The media.** `debrief.png` was re-captured on the synthetic demo: its seventh corner's row lost
  its tail and its theme line names its base, so its bytes changed. `accuracy.png` and
  `moments.png` were re-captured in the same run and `lapstrip.png` in a run of its own, at a clean
  commit, all three byte-identical to the files already committed. The waivers granted at 0.13.0
  hold through 0.13.x (`tests/test_version.py` lapses a waiver at the next minor release), so none
  was renewed. The export stills' reason stands: 0.13.1 changed one function the overlay's clock
  calls, `fmt_time`, at the minute boundary only, and a painter-level render on the demo of 24
  Classic configurations, 384 frames overlay-only and composited, from 0.13.0's `studio/` and from
  0.13.1 is byte-identical.
- **What could not run for it.** As at 0.13.0, one recording the real-footage checks take is on
  this machine; the rest report Skipped by name. The manual half of the golden gate did not run;
  the core is unchanged.
- **Resolved from section 14**: the report's Laps table precision; the lap card's line beside
  COACHING when nothing ranks; the one-lap report's "0.00 s under your best"; the map key's collapse
  chevron in the report; the theme's base, partly (named, not re-based).
- **Open for the owner** (new).
  - The theme's share is computed from unrounded losses: the demo prints 79 %, while its printed
    cells (0.36 of 0.46 s) give 78 %.
  - A ranked corner whose loss is under the display floor would still be counted in "your N ranked
    corners".
  - A row that is not level can still say "most of it on …" over thirds that are all under 0.07 s.
  - With sector lines, the report's Laps card scrolls sideways at 1100 px.
  - `fmt_time` prints −30 s as "-1:30.000" (minus one minute, plus 30 s), a convention nothing
    exercises: no caller passes a negative.
  - One lap drawn in two colours in a race over a pick; a note when the best rolling lap is within
    0.07 s of the best lap; the welcome screen.
- **Open for the owner** (carried from section 14): a session reload stranding widgets; the
  landing stills, and whether to add a report screenshot; the capture tool's `lapstrip.png` bytes
  depending on what else the run captures; ranking corners that lose under 0.07 s at all; weighing
  consistency on the middle half rather than σ; the apex and braking reasons have no noise floor;
  the demo habit is ranked only on its own seed; Classic colours a Δ inside 0.07 s; the overlay's
  ★/Δ under provisional timing; Broadcast as the default Style; Extras on in Classic; the ◆ glyph;
  Follow's default; re-shooting the landing stills and a Broadcast still; the keys 1-5 right after
  a load on a real display; pull request #582's commit list comment; the published real-footage
  Coaching tables cannot be re-verified offline.
- **The campaign ends with this release.** Discovery round 4 found no unfinished first impression
  and no performance cliff, and asked for these truth fixes and then a stop.

## 16. Recorded at the 0.14.0 release, 2026-11-17

- **v0.14.0 is a minor release**: 5 pull requests from #599 to #603, Wave 9 of the campaign
  section 8 records, "Close the race-day loop". Discovery round 5 looked through two lenses, race
  day and a visitor's first minute, and found one truth defect (the focus list said "0 clean laps
  through it today" for corners driven 14 times) and two things the app could do that nobody would
  find. The focus list measures a window with one edge on a corner boundary (#599); the timing
  step in three figures (#600); a Coaching row's Compare (#601); the focus verdict's layout and
  timing-step gates (#602); and a Lap race button on the map toolbar (#603).
- **Process.** Each pull request's gate was CI; one local full gate ran on the combined tree
  before the release, and a QA pass drove all five together in one window for the first time.
- **Defaults applied on the owner's instruction not to be asked**, each open to his overrule:
  - **A focus window with one edge snapped onto a corner boundary is measured** (#599): the
    snapped edge joins the alignment the other edge builds, so every clean lap through it counts.
    At the demo's circuit its first corner now reads "0.36 s faster than 1 Jun (3.38 → 3.02 s, 14
    → 14 laps)".
  - **The layout check reads the corner's direction** (#602): the stored corner and today's corner
    over the same window must turn the same way, else "can't say: the corner there today turns the
    other way — a different layout?", and a list refused whole says "the layout looks different
    today" in its headline. An item stored without a direction skips the check, as does a session
    with no detected corner, rather than being refused on a guess.
  - **No faster or slower under 0.07 s** (#602): a difference under the timing step is "no change
    you can act on: under 0.07 s apart, within timing precision", its medians printed to the
    millisecond so the two never read 0.07 s apart beside it.
  - **The phase tail has a floor** (#600): "— most of it on …" only when the third it names is
    0.07 s or more.
  - **The theme's share is the ratio of its printed cells** (#600), with a guard that keeps the
    unrounded share when rounding would carry the printed ratio across the wording's line: the
    demo reads 78 %, from +0.36 of +0.46 s, where it read 79 %.
  - **"best rolling · level"** (#600): the Stats ▸ PACE tile, and the report's PACE row, when the
    best rolling lap is within the timing step of the best lap; the hover says why.
  - **Compare is the typical pass against the best lap** (#601): the lap whose pass is nearest the
    corner's median as printed, ties broken on the raw times, never the best lap itself, beside
    the best lap's pass, both videos at the corner's entry, the charts framed on it, the corner
    ringed. The status line prints the row's own Time lost, never a recomputed difference.
  - **Compare is reachable where Jump is** (#601): its own column on the maximised page; under
    Jump on a docked tab wide enough for Jump (about 557 px); absent where Jump is, at the default
    docked width and on the debrief.
  - **The Lap race button sits outside the toolbar's row** (#603), in the stretch the row leaves,
    and hides when the map panel is under about 660 px, so the window's minimum width is unchanged.
    It is View ▸ Lap race's twin: same check, enabled state and reason.
- **The media.** `debrief.png` (78 %) and `moments.png` ("best rolling · level") were re-captured
  on the synthetic demo and their bytes changed; `accuracy.png` in the same run and `lapstrip.png`
  in a run of its own are byte-identical to the files already committed. The waivers are renewed
  at 0.14.0. `hero.png` now differs from the app in one more visible way: the default window shows
  a Lap race button on the map toolbar that the picture lacks; it stays as a labelled v0.7 picture
  and re-shooting it is the owner's call, as is `map.png` (the button is on the panel it is cut
  from) and `og.png` (a re-composition is byte-identical). `data-trust.png` and `ideal-lap.png`
  render byte-identically on the demo from v0.13.1's `studio/` and from 0.14.0. The export stills
  are renewed: no export-video code changed, and 96 Classic configurations, 1,536 frames, render
  byte-identically from v0.13.1's `studio/` and from 0.14.0.
- **What could not run for it.** The two focus real-footage checks need a second recording of one
  track, which is not on this machine, and report Skipped by name with the rest whose recordings
  are not here. The transport keys (Space, ←/→, `,` / `.`) could not be confirmed offscreen. The
  manual half of the golden gate did not run; the core is unchanged.
- **Resolved from section 15**: a row that is not level saying "most of it on …" over thirds under
  0.07 s (the phase tail's floor); the theme's share from unrounded losses (now the printed cells);
  a note when the best rolling lap is within 0.07 s of the best lap.
- **Open for the owner** (new).
  - The default docked Coaching tab shows neither Jump nor Compare: drop "Done it?" there, or add a
    header action that acts on the selected row?
  - Re-shooting the window and landing pictures, now that the default window shows a Lap race
    button they lack.
  - The layout check has never seen a real track driven in reverse, or a corner reprofiled.
  - A marginal corner near the 30° detection limit could read "there's no corner there today".
  - The mixed headline's "N without enough evidence" counts layout refusals with the rest.
  - A Compare started from the maximised page returns to the grid and stays there.
  - The older "No single theme: 100% … 0% …" split on some synthetic sessions.
  - The focus verdict's spread-based line prints medians to two decimals, so "0.01 s apart (2.67 →
    2.67 s)" can show two equal medians; the timing-step line already prints three.
  - FIRST_LAP's loop paragraph does not name the two new verdicts (within timing precision, a
    different layout), and its step 8 names Jump, not Compare or the Lap race button.
  - The report's Laps card scroll with sector lines; `fmt_time` negatives; Classic's Δ colour inside
    0.07 s; Broadcast as the default Style; the welcome screen.
- **Open for the owner** (carried from section 15): a ranked corner under the display floor counted
  in "your N ranked corners"; one lap drawn in two colours in a race over a pick; a session reload
  stranding widgets; whether to add a report screenshot; the capture tool's `lapstrip.png` bytes
  depending on what else the run captures; ranking corners that lose under 0.07 s at all; weighing
  consistency on the middle half rather than σ; the apex and braking reasons have no noise floor;
  the demo habit is ranked only on its own seed; the overlay's ★/Δ under provisional timing; Extras
  on in Classic; the ◆ glyph; Follow's default; a Broadcast still; the keys 1-5 right after a load
  on a real display; pull request #582's commit list comment; the published real-footage Coaching
  tables cannot be re-verified offline.
- **The campaign ends with this release** unless the owner's next race day says otherwise: the
  question left is whether the focus loop holds on a second real session of one track.

## 17. Recorded at the 0.15.0 release, 2026-11-18

- **v0.15.0 is a minor release**: 7 pull requests from #606 to #612, Wave 10 of the campaign
  section 8 records, built to three designs the owner approved and two of his rulings.
  - #606: a track driven the other way round is "can't say" for every stored corner, and
    `synth_gopro --reverse` drives the demo's circuit backwards for the tests.
  - #607: Coaching's theme counts the corners its headline sums (the demo: 84 % of that time in
    its first corner).
  - #608: a personal best per direction; the Library names each row's way round.
  - #609: a Jump and a Compare, named for their corner, on the docked Coaching tab's focus-list
    line.
  - #610: the welcome screen says what Pacer does, leads with the demo, and lists five recent
    sessions.
  - #611: Classic and compare exports draw a Δ under 0.07 s white; the compare Δ loses its arrow.
  - #612: tests only; six slow test files trimmed, and refusal section 35 (CI tiering).
- **Owner rulings of 2026-11-18.** He approved design 1A with its question answered (a) (Jump and Compare share the
  focus-list line; at 1440×900 the focus paragraph folds to its chip while they are shown), 2A with
  (a) (one centred welcome column; for a returning user the demo is a small link) and 3A with
  (a) (the neutral colour for a gap under 0.07 s in Classic and in the compare export, with no
  hold). He approved personal bests per direction, the theme's share over the shortlist, re-shooting
  the README and landing screenshots from the demo, and a report picture. He asked for faster
  delivery: CI is the per-pull-request gate, one combined local gate runs per wave, and the full
  gate and the soak run at the release. No check was removed.
- **Defaults applied on the owner's instruction not to be asked**, each open to his overrule:
  - **A row's direction is measured, never guessed** (#608): `rotation` is stored only from a
    session's own corners; a row or focus item without it is compared as before and is never named
    by a way round.
  - **The pair aims at the selected row, else the top ranked one** (#609), selects nothing itself,
    and hides wherever the rows carry their own Jump; a list with verdicts keeps its block when the
    page has room, else the chip says how many were re-measured.
  - **"Recent" means the newest recording date** (#610): the Library stores no last-opened time.
  - **The level rule is Broadcast's own** (#611): decided on the printed value, so "+0.07" is
    always coloured.
- **#612's record.** The six files run 25 % faster locally (351.6 → 262.8 s, each alone under
  ctest). 84 planted defects were run one at a time against each file before and after the trim:
  71 were killed before and 71 after, none lost. Section 35 of `studio/docs/refused-2026-09.md`
  refuses running the export tests on a pull request only when export code changes (built in #605,
  closed): the export tests import 91 of the app's 93 modules, so a sound path list skips the tier
  on 25 of the last 200 merged pull requests and on none of the last 60.
- **The media.** Re-captured on the synthetic demo at 0.15.0: `hero.png` and `map.png`, which had
  been labelled v0.7 pictures of Sandown 3h; `og.png`, composed from the new hero; `debrief.png`,
  for its theme line (the docked page's Jump and Compare are not on the debrief, by design); and
  `accuracy.png`, `moments.png` and `lapstrip.png` (its own run), whose bytes are unchanged. New:
  `report.png`, the demo report's first screen at 2x, beside the pages' report text. The waivers of
  `data-trust.png` and `ideal-lap.png` are renewed (a demo render from v0.14.0's `studio/` and from
  0.15.0 is byte-identical), as are those of `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4`: a
  painter-level A/B of 90 configurations on the demo is byte-identical on the best lap and on
  Broadcast, and differs on Classic laps 6 and 7 only, as #611 intends. `overlay.jpg` still shows a
  red "Δ +0.05" that a current export draws white; re-shooting it needs real footage that is not
  on this machine.
- **What could not run for it.** The real-footage checks whose recordings are not on this machine
  report Skipped by name, the two focus checks among them (they need a second recording of one
  track). The transport keys could not be confirmed offscreen. The manual half of the golden gate
  did not run as a release gate; the core is unchanged.
- **Resolved from section 16**: the docked Coaching tab's missing Jump and Compare (#609);
  re-shooting the window and map pictures (now the demo's); the layout check on a track driven in
  reverse (#606, on synthetic sessions); Classic's Δ colour inside 0.07 s (#611); the welcome
  screen (#610); a report screenshot; the theme's share counted over every ranked corner (#607).
- **Open for the owner** (new).
  - With verdicts on the list, the docked chip says "3 of 3 re-measured" and the verdict lines are
    one click away at 1280 and 1440; the alternative is to hide the pair there or shrink the theme.
  - A session with no laps is left out of the welcome's list, and an unreadable library shows the
    first-visit screen.
  - The overlays use the 0.07 s step even on an estimated clock, where the Lap race and the story
    use 0.15 s.
  - A re-profiled corner that keeps its direction is still compared.
  - Focus items and Library rows stored before 0.15.0 carry no direction until their recording is
    opened again.
  - A one-corner shortlist's theme reads oddly: on a synthetic session (seed 1, 6 laps, a planted
    habit) it is "No single theme: 100% of the time on offer is in corners you have already
    driven at this pace, 0% in corners you have rarely reached", followed by that corner's name
    and "sits on the line: one lap fewer at its target and it would not count.", and one corner
    can read "No single cause dominates these corners".
  - After the docked pair's Jump the lap panel shows Corners, as every Jump does, so its Compare is
    one tab away.
  - A missing file's name in the welcome is cut to "GX01….MP4", losing its number.
  - `overlay.jpg` needs real footage to re-shoot; `og.png` changed, and it is also the repository's
    social preview on GitHub, which is uploaded by hand.
  - 13 planted defects no test catches (#612): the Export action enabled with no clip, the report's
    map, the lap card one pixel low, a hovered label, and gaps in the Broadcast, ghost and gate
    tests.
  - Two slow product paths noticed in #612: the export painter walks every frame twice, and
    windows are kept alive in `test_central_view_realqt`.
- **Open for the owner** (carried from section 16): a marginal corner near the 30° detection limit
  could read "there's no corner there today"; the mixed headline's "N without enough evidence"
  counts layout refusals with the rest; a Compare started from the maximised page returns to the
  grid and stays there; the focus verdict's spread-based line prints medians to two decimals;
  FIRST_LAP's loop paragraph does not name the two newer verdicts, and its step 8 names Jump, not
  Compare or the Lap race button; the report's Laps card scroll
  with sector lines; `fmt_time` negatives; Broadcast as the default Style; a ranked corner under the
  display floor counted in "your N ranked corners"; one lap drawn in two colours in a race over a
  pick; a session reload stranding widgets; the capture tool's `lapstrip.png` bytes depending on
  what else the run captures; ranking corners that lose under 0.07 s at all; weighing consistency
  on the middle half rather than σ; the apex and braking reasons have no noise floor; the demo
  habit is ranked only on its own seed; the overlay's ★/Δ under provisional timing; Extras on in
  Classic; the ◆ glyph; Follow's default; a Broadcast still; the keys 1-5 right after a load on a
  real display; pull request #582's commit list comment; the published real-footage Coaching
  tables cannot be re-verified offline.

## 18. Recorded at the 0.16.0 release, 2026-11-19

- **v0.16.0 is a minor release**: one pull request, #614, Wave 11 of the campaign section 8
  records. The Corners tab gets a second view, Quickest passes: per corner the quickest time, its
  lap, how many laps are level with it and a play button; a row click plays that pass and pauses
  after it; ⌘K lists one "Quickest" row per corner, naming its lap. It also carries a garbage
  collection on the GUI thread before a load worker starts (below).
- **Owner ruling of 2026-11-18/19.** He asked to see the fastest time through each corner with
  the lap it happened on, and to jump quickly to that moment in the footage. He was shown three
  options (a view on the Corners tab, a strip of corner chips under the video, a reel of the passes
  played back to back) and delegated the choice: "decide yourself… Make it very logical and simple
  to use".
- **What was chosen for him**, each open to his overrule:
  - **The Corners tab view**, behind two chips ("Lap 13 corners", "Quickest passes"), the choice
    remembered; the tab reads "Corners · quickest" while it shows.
  - **The lead-in is 2 s before the corner's entry, or the previous corner's exit when that is
    later** (on the demo the straights before three of its seven corners take 1.3 to 1.8 s).
  - **Play, then pause 1 s after the exit.** Any seek, play or pause of the driver's own drops that
    pause, so a scrub or a lap pick is never stopped by a clip he has left.
  - **Name the quickest and count the level laps**, never "fastest" for a tie: the ★ and the
    purple go only on a quickest no other lap matches within the timing step (0.07 s; 0.15 s on an
    estimated clock), never while lap timing is provisional. On the demo only its fifth corner stands clear,
    "3.52 ★" on lap 10, "none · next +0.071"; the hover of a tie says why it has no ★.
  - **Click the same row again for the next level lap**, wrapping; the row names the lap playing
    with its own time ("playing lap 7 (2.35) · 2 of 6"), and the Lap cell keeps the quickest's.
    ⌘K always plays the lap it names.
- **Refused or deferred, with the reasons.** The strip under the video is deferred: it costs
  32 px, 12 to 14 % of the video's height at 1440×900 and 1280×800, and leaves no room for the
  times the request asked for. The back-to-back reel is refused: seven passes in a row read as a
  lap that was never driven, the reason the ideal-lap film was refused
  (`studio/docs/refused-2026-09.md` §31). The word "fastest" for a tie is refused: six of the
  demo's seven corners are ties within 0.07 s, and which lap comes out on top there is timing noise
  (`studio/docs/refused-2026-09.md` §32).
- **The garbage collection, and what stays exposed.** Python's cyclic collector frees Qt widgets
  held only by reference cycles on whichever thread trips its threshold; in the test suite that
  thread was once a load worker's, and deleting a table there crashed. `gc.collect()` now runs on
  the GUI thread before a load worker starts, pinned by `tests/test_load_worker_gc.py`. It is a
  mitigation, not a cure: garbage made while a load runs, and the export and demo-resolve worker
  threads, stay exposed; the cure is fewer cycles. The crash was only seen in the test suite.
- **Process.** CI was the pull request's gate; the QA pass drove the view in the real window on
  the demo (every row, again, the keys, ⌘K, three window sizes, a reload, a start-line drag and its
  undo, both speed units, Compare, a Lap race, the maximised panel and the debrief) and with the
  real player on a recording of two chapters (a jump across the chapter seam, a clip that straddles
  it, 1× and 2×, rapid clicks, sound on, software decoding). The Stats page and the session report
  are unchanged on the demo: a page dump from v0.15.0's `studio/` and from 0.16.0 is equivalent,
  and the report's HTML is byte-identical.
- **The media.** Re-captured on the synthetic demo at 0.16.0: `hero.png`, `map.png`, `og.png`,
  `debrief.png`, `accuracy.png`, `moments.png` and `lapstrip.png` (its own run), all
  byte-identical to the files already committed; `report.png`, whose HTML is byte-identical and
  whose picture differs in 347 anti-aliased pixels of the map line. New: `quickest.png`, the window
  at 1440×900 with a tied corner's row playing, beside the pages' sentence on the view. The
  waivers of `data-trust.png` and `ideal-lap.png` are renewed (a demo render from v0.15.0's `studio/` and from
  0.16.0 is byte-identical), as are those of `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4`: no
  export-video code changed.
- **What could not run for it.** The real-footage checks whose recordings are not on this machine
  report Skipped by name. The transport keys could not be confirmed offscreen. The full gate, the
  soak and the smoke run on the release branch, not in the QA pass.
- **Open for the owner** (new).
  - The default Corners view stays the per-lap table, and Quickest passes is one remembered click
    away; he may prefer it as the default.
  - Sector lines he draws are not listed in the view yet; the Stats page's SPLITS grid marks each
    sector's best.
  - The Stats page's CORNERS BY LAP cells still do not play their pass when clicked.
  - The strip under the video stays available as a later option.
  - During a pass the chart shows the whole lap; it does not zoom to the corner.
  - A corner that follows the previous one with no straight between them starts its clip at that
    corner's exit, so its approach is barely shown.
  - A long corner window, which `studio/docs/refused-2026-09.md` §34 keeps whole, plays a long
    clip.
  - On one tab the ★ means two things: in the Lap view a time that prints as the quickest, in
    Quickest passes a quickest no other lap matches; the hover of a tie says so.
  - At the window's minimum size (1059×546 on the demo) the view's rows scroll; the play buttons
    stay reachable.
  - The status line clears after 6 s, before a long clip ends; the row keeps saying "playing".
  - The first time costs three clicks from the debrief (the Corners tab, the chip, a row); after
    that, two.
- **Open for the owner** (carried from section 17): with verdicts on the list, the docked chip
  says "3 of 3 re-measured" and the verdict lines are one click away at 1280 and 1440; a session
  with no laps is left out of the welcome's list, and an unreadable library shows the first-visit
  screen; the overlays use the 0.07 s step even on an estimated clock; a re-profiled corner that
  keeps its direction is still compared; focus items and Library rows stored before 0.15.0 carry no
  direction until their recording is opened again; a one-corner shortlist's theme reads oddly;
  after the docked pair's Jump its Compare is one tab away; a missing file's name in the welcome is
  cut, losing its number; `overlay.jpg` needs real footage to re-shoot, and `og.png` is also the
  repository's social preview, uploaded by hand; 13 planted defects no test catches; two slow
  product paths (the export painter walks every frame twice, windows kept alive in
  `test_central_view_realqt`); a marginal corner near the 30° detection limit could read "there's
  no corner there today"; the mixed headline's "N without enough evidence" counts layout refusals
  with the rest; a Compare started from the maximised page returns to the grid and stays there; the
  focus verdict's spread-based line prints medians to two decimals; FIRST_LAP's loop paragraph does
  not name the two newer verdicts, and its step 8 names Jump, not Compare or the Lap race button;
  the report's Laps card scroll with sector lines; `fmt_time` negatives; Broadcast as the default
  Style; a ranked corner under the display floor counted in "your N ranked corners"; one lap drawn
  in two colours in a race over a pick; a session reload stranding widgets; the capture tool's
  `lapstrip.png` bytes depending on what else the run captures; ranking corners that lose under
  0.07 s at all; weighing consistency on the middle half rather than σ; the apex and braking
  reasons have no noise floor; the demo habit is ranked only on its own seed; the overlay's ★/Δ
  under provisional timing; Extras on in Classic; the ◆ glyph; Follow's default; a Broadcast still;
  the keys 1-5 right after a load on a real display; pull request #582's commit list comment; the
  published real-footage Coaching tables cannot be re-verified offline.

## 19. Recorded at the 0.17.0 release, 2026-11-20

- **v0.17.0 is a minor release**: 12 pull requests from #616 to #627, Wave 12 of the campaign
  section 8 records, its theme "every number leads to the footage".
  - #616: the first-open debrief leads with the best lap's card.
  - #617: the big Δ readout is neutral under the 0.07 s timing step; the speed beside it is
    secondary.
  - #618: a played pass zooms the charts onto its corner and the map onto its stretch of track.
  - #619: export one corner pass as a clip.
  - #620: the Library's PB chart spreads one day's sessions in the order driven, and its summary
    reads them in that order.
  - #621: Loop (L) and Slow (0.25×) for a pass.
  - #622: the session report shows its chart and map right after the front page, its Stats in two
    columns on a wide screen.
  - #623: even Stats heading gaps, the export dialog's "Measuring…" hint with a 30 s probe limit,
    and the shortcuts card's key caps on their baseline, "Comma" and "Period".
  - #624: every corner time plays its pass (a Corners lap row, a CORNERS BY LAP cell, the slow-lap
    cue), ⌥← / ⌥→ walk the corners, and a right-click plays or exports a pass.
  - #625: a live readout over the fullscreen video (I hides it), and ★ / ▼ on the lap ruler.
  - #626: compare a pass with the typical pass through the same corner; a compare at a corner,
    Coaching's included, counts its readout from the corner's entry.
  - #627: an Every lap strip on each Quickest passes row.
- **Owner rulings of 2026-11-19.** He asked for comprehensive research into further features and
  for the work to be planned and implemented autonomously ("you are the CTO", "don't ask",
  "continue and don't come back to me"), and delegated the design: "very logical and simple".
- **What was decided for him**, each open to his overrule:
  - **The theme, "every number leads to the footage"**: the three discovery lanes agreed that a
    number naming a moment should play it, and that the pass deserved a closer look.
  - **One click on a row or cell that names one pass plays it, everywhere** (Quickest passes, a
    Corners lap row, a CORNERS BY LAP cell, the slow-lap cue); a ⌘- or ⇧-click is a selection and
    never plays.
  - **Loop and Slow are light switches**: they stay on for the next pass picked from any row, and
    every pass is still one deliberate click (`studio/docs/refused-2026-09.md` §31: no reel).
  - **One Esc means back to the whole lap**: it ends the zoom and the pass together (Loop and Slow
    off, the speed his again).
  - **The pass being studied lives from its play until it is left** (a seek away, a lap pick, a
    Jump, Compare, a Lap race, ▶ past it, Esc, a reload, a re-segment); the clip pausing itself
    does not leave it, so it can still be exported, looped or walked on from.
  - **A pass is compared with the typical pass only where the two printed times are not level
    within the timing step**, quicker or slower, both directions: on the demo at four of its seven
    corners.
  - **A compare at a corner shows no number before the entry and holds the passes' printed gap
    after the exit**, so the frame both panes pause on shows the gap the status line names.
  - **C keeps its whole-lap meaning** while a pass is studied: a key that changed meaning with a
    state the driver cannot see would disagree with the Compare button beside it.
  - **The strip uses each row's own time scale** with the level band at its true width, hollow
    rings for passes outside the band, and hides when it cannot fit beside the row's words or
    while Loop is on (its words then need the room).
  - **Stats headings take one 12 px gap everywhere**, at the cost of three tile labels below the
    fold when the panel is docked at 1440×900.
  - **The debrief's headline stays the shared panel header** under the picture rather than a
    larger line of its own.
  - **The Library chart spreads a day's sessions evenly in the order driven**, not at their time of
    day: two heats 40 minutes apart would sit on one line again at any span past a day.
  - **The fullscreen readout uses the 0.07 s step on every clock**, as the compare seam and the
    exports do.
  - **The garbage collection before a load worker starts is unchanged** (section 18).
- **Refused or deferred this wave, with the numbers** (discovery 6 and the pull requests).
  - A session time-loss heat map against the best lap: a per-bin sign test marks 32 of the demo's
    97 bins with losses as small as 0.002 s per 10 m; with a 0.01 s floor, 12 remain, among them a
    corner Coaching refuses to rank, while the planted habit's apex bins, slow on 8 of 13 laps, are
    hidden.
  - Two laps' racing lines compared at close zoom: 10 Hz GPS lateral noise would be drawn as a
    line difference; the zoomed map keeps one line.
  - Apex, entry and exit speed columns for the quickest pass against the typical one: on real
    footage the apex speed rarely clears the ±1.75 km/h noise of two traces, and on the demo only
    the planted habit's corners do.
  - Quickest-pass marks on the lap ruler: six of the demo's seven corners have 5 to 10 laps level
    with the quickest, and which tops a tie is noise (§32).
  - A per-corner season trend: one recording per track on this machine; on the demo and a second
    synthetic session the focus list says "can't say" for all three corners until a session record
    exists.
  - Frame-step keys: one 60 fps frame is 17 ms against 100 ms GPS samples and the 0.07 s step, and
    `,` and `.` are the marks' keys; Slow shows every source frame.
  - The strip of corner chips under the video, again: its 32 px would be 12 to 14 % of the video's
    height at 1440×900 and 1280×800.
  - The back-to-back reel, again (§31). A light theme: the owner's call. Tiering CI by changed
    paths: already refused (§35).
- **Process.** Three discovery lanes (market, workflow, craft) fed the plan. A usage-limit
  interruption on 2026-11-19 paused the wave; work resumed and nothing was left half-merged. CI
  caught two failures before merge: an undeclared telemetry-to-media clock crossing in #619, and a
  Stats scroll-guard fixture that #623's spacing changed. The QA pass drove the combined tree in the
  real window on the demo (every pass entry point, Loop and Slow across rows, the walk pressed and
  held, every right-click item, the compare at a corner and back by C and by Esc, the fullscreen
  readout and I, the Esc order with a maximised panel and video focus, a Lap race, the report, the
  Library with two same-day sessions, three window sizes) and with the real player on a recording
  of two chapters (the zoom, ten loops, Slow, a loop across the chapter seam, the walk, the
  slow-lap cue's picture, a pass export, the compare, the readout over the footage, five minutes of
  use, and once with software decoding). A Stats page dump from v0.16.0's `studio/` and from 0.17.0
  differs only in geometry, the CORNERS BY LAP cells' play hint and one hidden spacer, on the demo
  and on that recording; the report holds the same text tokens in its new order with byte-identical
  images; a painter-level render of 98 lap, session and compare export configurations, 16 frames
  each, is byte-identical; the golden gate passes, and its manual half on that recording is
  equivalent.
- **The media.** Re-captured on the synthetic demo at 0.17.0: `debrief.png` (picture first),
  `quickest.png` (the zoom, the strip, Loop and Slow, the longer status line), `hero.png` (the
  neutral readout and its secondary speed, ★ and ▼ on the ruler), `og.png` (composed from the new
  hero; it is also the repository's social preview on GitHub, uploaded by hand) and `moments.png`
  (the Stats spacing). `map.png`, `accuracy.png`, `report.png` and `lapstrip.png` (its own run) are
  byte-identical to the files already committed. The waivers of `data-trust.png` and
  `ideal-lap.png` are renewed: a demo render of both from 0.17.0 differs from v0.16.0's in spacing
  only, so the published stills show the old spacing. Those of `overlay.jpg`, `best-lap.jpg` and
  `best-lap.mp4` are renewed: the export A/B above is byte-identical.
- **What could not run for it.** The real-footage checks whose recordings are not on this machine
  report Skipped by name. Real macOS fullscreen Spaces, a second monitor and hover could not be
  checked offscreen. The full gate, the soak and the smoke run on the release branch, not in the
  QA pass.
- **Resolved from section 18**: the chart zoom during a pass (#618); the CORNERS BY LAP cells play
  their pass (#624).
- **Open for the owner** (new).
  - Quickest passes is still not the Corners tab's default view.
  - Sector lines he draws are still not in the pass family.
  - Early or late apex and a line offset are measure-first packages, not started.
  - Exporting a compare started at a corner renders the two whole laps.
  - Each compare re-entry leaves seven top-level widgets (pre-existing, measured in #626's review).
  - The readout and the overlays on real macOS fullscreen Spaces and a second monitor are
    unverified offscreen.
  - The strip's hover calls each level pass "level with the quickest" while the Quickest column
    still names one lap.
  - The strip hides at 1280×800 docked for sessions of about 60 laps or more, and for the real
    recording here; it shows at 1440×900 and maximised.
  - At 1440×900 docked the Stats page's even gaps put three tile labels below the fold.
  - On the docked video the lap ruler has no room for ▼ once laps are narrower than the glyph; a
    session of 30 to 40 laps shows only the ★ there.
  - After Esc, a lap pick or C, the status line still reads "Esc: whole lap · ⌘K: export this
    pass" for up to 6 s although the pass is left.
  - At the end of a walk that started from Quickest passes the line says "the last one with a pass
    on lap N", though that walk crosses laps.
  - Esc does not leave a Coaching Compare (C does), while a compare with the typical pass names
    "C or Esc".
- **Open for the owner** (carried from section 18): the default Corners view; drawn sectors in the
  view; the strip under the video stays available as a later option; a corner straight after
  another starts its clip at the previous exit; a long corner window plays a long clip; the ★'s two
  meanings on one tab; the rows scroll at the window's minimum size; the status line clears after
  6 s while the row keeps saying "playing"; the first time costs three clicks from the debrief;
  with verdicts on the list, the docked chip says "3 of 3 re-measured"; a session with no laps is
  left out of the welcome's list, and an unreadable library shows the first-visit screen; the
  overlays use the 0.07 s step even on an estimated clock; a re-profiled corner that keeps its
  direction is still compared; focus items and Library rows stored before 0.15.0 carry no
  direction until reopened; a one-corner shortlist's theme reads oddly; after the docked pair's
  Jump its Compare is one tab away; a missing file's name in the welcome is cut; `overlay.jpg`
  needs real footage to re-shoot; 13 planted defects no test catches; two slow product paths; a
  marginal corner near the 30° detection limit; the mixed headline's count of refusals; a Compare
  started from the maximised page stays in the grid; the focus verdict's medians to two decimals;
  FIRST_LAP's loop paragraph and step 8; the report's Laps card scroll with sector lines;
  `fmt_time` negatives; Broadcast as the default Style; a ranked corner under the display floor;
  one lap drawn in two colours in a race over a pick; a session reload stranding widgets; the
  capture tool's `lapstrip.png` bytes; ranking corners that lose under 0.07 s; consistency on the
  middle half rather than σ; the apex and braking reasons' noise floor; the demo habit ranked only
  on its own seed; the overlay's ★/Δ under provisional timing; Extras on in Classic; the ◆ glyph;
  Follow's default; a Broadcast still; the keys 1-5 right after a load on a real display; pull
  request #582's commit list comment; the published real-footage Coaching tables cannot be
  re-verified offline.

## 20. Recorded at the 0.18.0 release, 2026-11-20

- **v0.18.0 is a minor release**: 10 pull requests, #629 to #636, #638 and #640, Wave 13 of the
  campaign section 8 records, its theme "the driver's own sectors join the pass family, and a
  session that is not the demo reads true".
  - #629: six fixes from the 0.17.0 QA: a pass's status line goes when the pass is left, a walk
    from Quickest passes ends on the last corner rather than on a lap, Esc leaves a Coaching
    Compare, a slow lap narrower than its ▼ shows as a tick on the lap ruler, the map key folds
    while a pass is zoomed, and a tie's strip hover says what is true of each lap.
  - #630: early or late apex and the line offset at the apex, measured and refused
    (`studio/docs/refused-2026-09.md` §36 and §37).
  - #631: the driver's own sector lines in Corners ▸ Quickest passes, each sector row playing,
    looping, slowing and walking like a corner row.
  - #632: a test that a compare re-entry leaves nothing behind.
  - #633: ⌘K, the Library, the saved-tracks manager and three right-click menus free themselves
    when closed.
  - #634: no Stats claim printed from nothing (an empty IDEAL LAP table, a STRAIGHTS slow exit
    under the timing step, an unlisted COASTING place, one lap's 0.0 spreads).
  - #635: ⌥← / ⌥→, C and G say why when they cannot act.
  - #636: the few-laps wording: a tie "each", a cause for a trace that crosses the start/finish
    line only once, no "reload".
  - #638: File ▸ Export overlay video… and its ⌘K command open the export options again; since
    0.17.0 the action's `triggered(bool)` landed in the export's pass argument and crashed it.
  - #640: F and ⌘K "Make the video fill the screen" while comparing say why they do nothing.
- **No new owner ruling.** The wave ran under section 19's of 2026-11-19 ("continue and don't come
  back to me"), with the design delegated to "very logical and simple".
- **What was decided for him**, each open to his overrule:
  - **A sector is level with the quickest within 0.30 s**, the house rule for two figures each
    carrying the published split σ (2·√2 × 0.106 s, rounded), the same gate refusal §26 used,
    rather than the corners' 0.07 s. At that step no measured session earns a sector ★: the view
    names the quickest split and how many laps are level with it.
  - **With sector rows shown, the Quickest table hides its vertical scrollbar**, so the Every lap
    strip keeps its width beside the rows; the wheel and the arrow keys still reach every row. A
    reversible judgement call: see the open list.
  - **A sector pass plays, zooms, loops, slows and walks**, and its walk stays among the sectors;
    its export and its compare with the typical pass are greyed out with "Not for sectors yet",
    because the clip's corner-time readout and the compare's anchor are corner-shaped.
  - **The compare re-entry "leak" is closed as a counting artefact** (#632): the widgets a
    re-entry seemed to leave were already handed to `deleteLater()`, and a probe pumping
    `processEvents()` outside the event loop never delivers the deferred delete; with it delivered,
    each of the three doors leaves nothing over 30 cycles, the real player included, and a test
    holds it. Section 19's item is closed.
  - **"The GPS trace crosses the start/finish line only once" is said only on a trace whose GPS
    quality is known and not low**: dropped fixes hide real crossings, so a low- or unknown-quality
    trace keeps the plain "The GPS may not have locked…" body.
  - **A disabled button's key says the button's own reason** (C, G, and F while comparing),
    rather than a second wording of it.
- **Refused this wave, with the numbers** (§36, §37, #630). Early or late apex: the rule is safe
  (0 to 1 of 48 null cells fire) but blind to what a driver would call early or late: a 2 m shift
  never reliably fires, and on the demo it fires once, at its last corner, a constant-radius arc
  with no minimum to place. The line offset at the apex: 1 m reads as 0.58 m after the de-drift,
  and the quick-against-typical split manufactures "tighter" on recordings with no line habit
  planted (3 of 7 demo corners).
- **Process.** Discovery 7 ("the session that is not the demo", twelve synthetic sessions through
  the real loader) produced #634 to #636. The QA pass drove the combined tree in the real window,
  offscreen and jailed, at 1280×800 and 1440×900: the demo with three sector lines (every
  right-click menu on corner and sector rows after #633's deferred deletes, each menu item acting on
  the row chosen, the "not for sectors yet" refusals, the sector walk to both ends, Esc and a lap
  pick taking the pass's line down, C on a sector pass, the corner walk's end from Quickest
  passes, the widget census across menus, compares and ⌘K), synthetic sessions of zero, one, two
  and ten level laps (the no-laps body beside the Stats empty states, the keys' refusals), and the
  one real recording on this machine, read-only. A demo render of the ideal-lap and data-trust
  shots from v0.17.0's `studio/` and from 0.18.0 is byte-identical. The QA's first reading that
  the export dialogs are never freed was a probe artefact (its stand-in for `QDialog.exec()`; a
  parented dialog is freed only after the real one): with the real `exec()` every export door
  measures +0 widgets per open. The QA did not fire the File menu's export action; its crash
  (#638) was found afterwards by the lane that re-measured the dialog.
- **The media.** Re-captured on the synthetic demo at 0.18.0: `quickest.png` (the map key folds
  while the pass is zoomed, #629) and `report.png` (347 anti-aliased pixels along the drawn line
  differ from 0.17.0's; the same words and figures). `hero.png`, `og.png`, `map.png`,
  `accuracy.png`, `debrief.png`, `moments.png` and `lapstrip.png` (its own run) are byte-identical
  to the files already committed, so the social card did not change. The waivers of
  `data-trust.png` and `ideal-lap.png` are renewed: #634 changed Stats page code, in branches the
  captured session does not reach (its IDEAL LAP lists nine segments), and the demo A/B above is
  byte-identical. Those of `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed: 0.18.0
  changed no rendering code (`export_video.py`, `studio/overlay/` and `theme.py` are untouched);
  `export_controller.py` gained a guard that refuses a sector pass's export (#631) and made the
  overlay export's pass argument keyword-only (#638), both before any render.
- **What could not run for it.** The real-footage checks whose recordings are not on this machine
  report Skipped by name. Real macOS fullscreen Spaces, a second monitor and hover could not be
  checked offscreen. The full gate, the soak and the smoke run on the release branch, not in the
  QA pass.
- **Resolved from section 19**: drawn sector lines in the pass family (#631); early or late apex
  and a line offset (refused, #630); the compare re-entry widgets (a counting artefact, #632); the
  strip's hover on a tie, the ruler's ▼ on narrow laps, the status line after leaving a pass, the
  end of a walk from Quickest passes and Esc on a Coaching Compare (#629). Found and shipped
  during this release: F while comparing says why (#640).
- **Open for the owner** (new).
  - A sector pass's export and its compare with the typical pass say "not for sectors yet".
  - On a session with no complete lap the map's empty-state card sits over the middle of the
    trace.
  - Section 13's question (should Coaching rank corners that lose under 0.07 s, and name a habit
    there?) has new synthetic evidence: on a ten-lap session of one driver with GPS noise only,
    every lap level, the debrief still ranks three corners at +0.01 to +0.02 s and names a braking
    cause at the first ("brake later / shorter").
  - With sector rows shown and the scrollbar hidden, the last sector row is cut at 1280×800
    docked (on the demo with three lines, 11 px of S4), and a session whose Quickest view carries
    its "laps not counted" line loses whole rows; there the strip is hidden anyway, so the hidden
    scrollbar buys nothing. A fix is in review (#639), not in this release.
- **Open for the owner** (carried from section 19, each still true on 0.18.0's code): Quickest
  passes is still not the Corners tab's default view; exporting a compare started at a corner
  renders the two whole laps; the readout and the overlays on real macOS fullscreen Spaces and a
  second monitor are unverified offscreen; the strip hides at 1280×800 docked for sessions of
  about 60 laps or more and for the real recording here; at 1440×900 docked the Stats page's even
  gaps put three tile labels below the fold.
- **Open for the owner** (carried from sections 18 and 19, untouched by this wave's changes): the
  strip under the video stays available as a later option; a corner straight after another starts
  its clip at the previous exit; a long corner window plays a long clip; the ★'s two meanings on
  one tab; the rows scroll at the window's minimum size; the status line clears after 6 s while
  the row keeps saying "playing"; the first time costs three clicks from the debrief; with verdicts
  on the list, the docked chip says "3 of 3 re-measured"; a session with no laps is left out of the
  welcome's list, and an unreadable library shows the first-visit screen; the overlays use the
  0.07 s step even on an estimated clock; a re-profiled corner that keeps its direction is still
  compared; focus items and Library rows stored before 0.15.0 carry no direction until reopened; a
  one-corner shortlist's theme reads oddly; after the docked pair's Jump its Compare is one tab
  away; a missing file's name in the welcome is cut; `overlay.jpg` needs real footage to re-shoot;
  13 planted defects no test catches; two slow product paths; a marginal corner near the 30°
  detection limit; the mixed headline's count of refusals; a Compare started from the maximised
  page stays in the grid; the focus verdict's medians to two decimals; FIRST_LAP's loop paragraph
  and step 8; the report's Laps card scroll with sector lines; `fmt_time` negatives; Broadcast as
  the default Style; a ranked corner under the display floor; one lap drawn in two colours in a
  race over a pick; a session reload stranding widgets; the capture tool's `lapstrip.png` bytes;
  consistency on the middle half rather than σ; the apex and braking reasons' noise floor; the demo
  habit ranked only on its own seed; the overlay's ★/Δ under provisional timing; Extras on in
  Classic; the ◆ glyph; Follow's default; a Broadcast still; the keys 1-5 right after a load on a
  real display; pull request #582's commit list comment; the published real-footage Coaching
  tables cannot be re-verified offline.

## 21. Recorded at the 0.19.0 release, 2026-11-20

- **v0.19.0 is a minor release**: 6 pull requests, #639 and #641 to #645, Wave 14 of the campaign
  section 8 records, its theme "a sector pass does everything a corner pass does, and a compare at
  one pass exports as that pass".
  - #639: Corners ▸ Quickest passes shows a scrollbar over the ▶ column's right edge whenever its
    rows run past the panel; no ▶ is cut and the Every lap strip keeps its width.
  - #641: "Compare with my typical pass" on a sector row, past the split's 0.30 s step; corners and
    sectors share one rule (`stats.pass_vs_typical_of`, `PassAnchor`).
  - #642: "Export this pass…" and its ⌘K row on a sector row: the clip from 2 s before the first
    line to 1 s after the last, its plate "LAP 2   S4", then "· 11.12 s" from the last line on (the
    demo after three clicks of "Add sector").
  - #643: the gap held after the exit in a typical-pass compare is printed as timed, neutral; the
    status line says "as timed", and a refused row "within 0.07 s of your typical pass as timed".
  - #644: on a session with no complete lap, the map's card sits beside the track, not on it.
  - #645: Export comparison video… offers "This pass — S1, lap 13 against lap 5" when the compare
    was started from a pass: the two pass clips side by side, the shorter holding its last frame,
    the Δ plate blank, then live, then held.
- **No new owner ruling.** The wave ran under section 19's of 2026-11-19 ("continue and don't come
  back to me"), with the design delegated to "very logical and simple".
- **What was decided for him**, each open to his overrule and each reversible:
  - **The held gap after the exit in a typical-pass compare is neutral** (#643): printed as
    measured, with no colour and no ▲/▼, on the seam, both pane badges and the exported Δ plate.
    The quickest of many noisy passes is partly a lucky one, so the true gap behind an offered row
    is often under the step. Synthetic sessions (the demo at GPS noise 1, 2 and 4.5, two
    generator seeds at 2 and 4.5; sectors with 2, 3 and 4 lines), offered quickest rows and how
    many of them have a TRUE gap under the step:

    | | offered | true gap under the step |
    |---|---|---|
    | corners, noise 1 (the demo as published) | 4 | 0 |
    | corners, noise 2 | 11 | 5 |
    | corners, noise 4.5 | 17 | 11 |
    | corners, the seeds (no planted habit), noise 2 and 4.5 | 17 | 13 |
    | sectors, noise 1 (the demo as published) | 3 | 0 |
    | sectors, noise 2 | 6 | 3 |
    | sectors, noise 4.5 | 9 | 6 |
    | sectors, the seeds, noise 2 and 4.5 | 9 | 9 |

    The live gap inside the pass keeps the step's colour rule; a Coaching row's Compare and a plain
    C compare are unchanged. Reverting is one flag (`PassAnchor.held_neutral`).
  - **The Quickest rows' scrollbar is laid over the table** (#639), on the ▶ column's spare right
    edge, with a mask so its first pixels pass clicks to the ▶ under them, and shown only while
    the rows overflow; a laid-out bar would take its width from the Every lap strip (75 → 63 px at
    1280×800 docked, under the strip's minimum). Section 20's hidden bar is reversed.
  - **"This pass" is the default row of the comparison export when the compare was started from a
    pass** (#645), never remembered; "Both whole laps" is one row down. Each pane plays its own
    pass clip at real speed, as on screen, rather than the track lock, which would stretch pane B.
  - **A sector pass's export has the corner cards off**, with their reason in the dialog (#642): a
    sector clip shows the sector's time, and the cards are for a corner's pass.
  - **The no-laps map card is pinned beside the track** (#644), in a column on the right or a band
    along the top, whichever leaves the trace the larger scale; on synthetic sessions the centred
    card had hidden 48 to 57 % of the trace and the start/finish line it asks him to drag.
- **Process.** The QA pass drove the merged tree in the real window, offscreen and jailed, at
  1280×800 and 1440×900, with every dialog and menu through its real `exec()` closed by a timer
  and every File-menu export fired through `.trigger()` after the menu's own `aboutToShow`: on the
  demo with three sector lines placed mid-straight (not the even split "Add sector" makes, so its
  figures below differ from the changelog's), the right-click menu on the last sector row scrolled to under the
  overlaid bar (Play, Export this pass…, Compare with my typical pass), File ▸ Export overlay
  video… and Export comparison video… in five states (no pass, a corner pass, a sector pass, a
  lap compare, a pass compare), the ⌘K rows in each, and a zero-lap synthetic session (the map
  card beside the track, the Corners and Stats empty states, both exports greyed with the reason).
  The seam's held gap on screen and the exported Δ plate were read at the same five instants of
  a corner and a sector compare: the same figure, neutral after the exit in both. Three small
  demo renders were checked frame by frame: the S4 pass (491 frames, as the dialog said, plate
  "LAP 2   S4 · 13.36 s"), the S1 pass compare (335 frames, the longer clip; pane A holds its
  last frame from frame 321 exactly) and a whole-lap compare (1,349 frames). A widget census
  across the menus, dialogs and compares came back level.
- **The media.** Re-captured on the synthetic demo at 0.19.0: `quickest.png` (the ▶ buttons sit at
  their cells' top-left beside the rows' bar lane, #639; 15,254 pixels in the ▶ column differ, the
  same words and figures). `hero.png`, `og.png`, `map.png`, `accuracy.png`, `debrief.png`,
  `moments.png`, `report.png` and `lapstrip.png` (its own run) are byte-identical to the files
  already committed, so the social card did not change. The waivers of `data-trust.png` and
  `ideal-lap.png` are renewed: #641 changed `stats.py` only to share the pass-against-typical rule,
  and a demo render of both shots from v0.18.0's `studio/` and from 0.19.0 is byte-identical. Those
  of `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed although 0.19.0 changed export
  code (#642: a sector pass's clip; #645: a compare at one pass): a painter-level render on the
  demo of 96 lap, best-lap, run-up and whole-recording configurations and 2 whole-lap compares,
  1,568 frames, from v0.18.0's `studio/` and from 0.19.0 is byte-identical, so none of it reaches
  the lap clip those stills show.
- **What could not run for it.** The real-footage checks whose recordings are not on this machine
  report Skipped by name. Real macOS fullscreen Spaces, a second monitor and hover could not be
  checked offscreen. The full gate, the soak and the smoke run on the release branch, not in the
  QA pass.
- **Resolved from section 20**: a sector pass's export and its compare with the typical pass
  (#642, #641); the map's card over the trace (#644); the last sector row cut at 1280×800 docked
  (#639); and, carried from section 19, exporting a compare started at a corner renders the two
  whole laps (#645: it now opens on "This pass").
- **Open for the owner** (new).
  - The selection effect itself is not corrected: rows are still OFFERED on a lucky quickest pass,
    and only the held gap's colour is withheld. Correcting it needs a rule the app does not have.
  - A Coaching row's Compare still colours its held gap: #643 changed only the typical-pass
    compare.
  - The first frame of an export can repeat: frames 0 and 1 show the same source frame when a
    clip's first frame snaps forward. It predates this release and no test catches it.
  - The free-space estimate sizes a pass comparison by pane A's clip, up to 6.5 % low on the demo.
  - A double-click on the video while comparing does nothing and says nothing.
  - While a compare started from a Quickest row's menu runs, the row highlighted is still the pass
    played before it (S4 while S1 is compared, on the demo).
  - Each video export leaves its progress dialog and its "export finished" box parented to the
    window and never freed (a few widgets per export; it predates this release).
- **Open for the owner** (carried from section 20, each re-checked on 0.19.0's code): section 13's
  question (should Coaching rank corners that lose under 0.07 s, and name a habit there?);
  Quickest passes is still not the Corners tab's default view; the readout and the overlays on
  real macOS fullscreen Spaces and a second monitor are unverified offscreen; the strip hides at
  1280×800 docked for sessions of about 60 laps or more and for the real recording here; at
  1440×900 docked the Stats page's even gaps put three tile labels below the fold.
- **Open for the owner** (carried from sections 18 to 20, untouched by this wave's changes): the
  strip under the video stays available as a later option; a corner straight after another starts
  its clip at the previous exit; a long corner window plays a long clip; the ★'s two meanings on
  one tab; the rows scroll at the window's minimum size; the status line clears after 6 s while
  the row keeps saying "playing"; the first time costs three clicks from the debrief; with verdicts
  on the list, the docked chip says "3 of 3 re-measured"; a session with no laps is left out of the
  welcome's list, and an unreadable library shows the first-visit screen; the overlays use the
  0.07 s step even on an estimated clock; a re-profiled corner that keeps its direction is still
  compared; focus items and Library rows stored before 0.15.0 carry no direction until reopened; a
  one-corner shortlist's theme reads oddly; after the docked pair's Jump its Compare is one tab
  away; a missing file's name in the welcome is cut; `overlay.jpg` needs real footage to re-shoot;
  13 planted defects no test catches; two slow product paths; a marginal corner near the 30°
  detection limit; the mixed headline's count of refusals; a Compare started from the maximised
  page stays in the grid; the focus verdict's medians to two decimals; FIRST_LAP's loop paragraph
  and step 8; the report's Laps card scroll with sector lines; `fmt_time` negatives; Broadcast as
  the default Style; a ranked corner under the display floor; one lap drawn in two colours in a
  race over a pick; a session reload stranding widgets; the capture tool's `lapstrip.png` bytes;
  consistency on the middle half rather than σ; the apex and braking reasons' noise floor; the demo
  habit ranked only on its own seed; the overlay's ★/Δ under provisional timing; Extras on in
  Classic; the ◆ glyph; Follow's default; a Broadcast still; the keys 1-5 right after a load on a
  real display; pull request #582's commit list comment; the published real-footage Coaching
  tables cannot be re-verified offline.

## 22. Recorded at the 0.20.0 release, 2026-11-20

- **v0.20.0 is a minor release**: 6 pull requests, #647, #648 and #650 to #653, Wave 15 of the
  campaign section 8 records, its theme "every exported frame is the frame showing at its
  overlay's instant, and 0.19.0's loose ends are tied".
  - #647: every video export (a lap, a corner or sector pass, the whole recording, both panes of
    a compare) makes output frame i the source frame showing at the clip's start plus i frames:
    the latest source frame that starts at or before that instant. Before, on synthetic sources,
    a clip starting less than half a source frame in opened on a repeat of its second frame, one
    starting past half a frame ran one frame (33 ms) ahead on every frame, a clip across a chapter
    seam ran one frame behind or opened on the next frame, depending on its start, and a 59.94
    fps source exported at 30 fps ran one source frame (16.7 ms) ahead on nearly every frame.
    The decode and the sound now seek on the source's own clock, so a chapter span that reports its audio priming as its start (-21.3 ms on the
    synthetic chapters) no longer starts picture and sound early.
  - #648: Corners ▸ Quickest passes lays each Every lap strip out once per strip and cell size,
    not on every paint; on a 70-lap synthetic session a full repaint of the table went from 77 to
    12 ms, a splitter drag step from 180 to 95 ms and the first Quickest view from 423 to 125 ms.
    The pixels are identical at every strip width.
  - #650: each video export's progress window is freed when its queue ends (it was 1 more
    top-level window and 4 more widgets per export, for the rest of the session).
  - #651: while a pass is compared with the typical pass, the highlighted Quickest row is that
    pass's row, also for a compare started from ⌘K after the arrow keys moved the highlight.
  - #652: a double-click on the video while comparing, on either pane, puts on the status line
    the sentence F and ⌘K give: "Make the video fill the screen (F) — not while comparing two laps".
  - #653: a Coaching row's Compare holds the gap after the corner's exit as timed, neutral, on the
    seam, both pane badges and the exported Δ plate, as "Compare with my typical pass" has since
    #643. On eight synthetic sessions with no planted habit, 12 of the 36 Compares offered held a
    coloured gap; 8 of those 12 had a true gap under the 0.07 s step and 1 had the wrong sign.
- **No new owner ruling.** The wave ran under section 19's of 2026-11-19 ("continue and don't come
  back to me").
- **What was decided for him**, each open to his overrule and each reversible:
  - **An export's frame is the latest source frame at or before its instant**, with 0.1 ms of
    tolerance for the seek's own rounding (#647). A source whose time base is no finer than a
    frame (1/25, 1/30, 1/50) keeps the old decode, ffmpeg's accurate seek and the fps filter's
    nearest-frame rounding, because the new seek snaps to a whole frame on such a clock; GoPro
    chapters and ffmpeg's own files run on fine clocks. The old decode comes back by reverting
    `build_decode_cmd`'s branch.
  - **A Coaching row's Compare holds its gap neutral after the exit, as the typical-pass compare
    does** (#653): the best lap's pass, on a row ranked by its loss, is partly a lucky one. The
    live gap inside the corner keeps the step's colour rule; a plain C compare is unchanged.
    Reverting is the flag `CentralView.compare_at_corner` passes (`PassAnchor.held_neutral`).
  - **The highlighted Quickest row follows the pass being compared** (#651), and stays on it when
    the compare ends; a compared lap that is no row's quickest or level lap leaves no row
    highlighted.
- **Measured and not shipped.**
  - #649 (the first export click opens at once: ~0.6 s to 23 ms on this machine, by probing the
    H.264 encoder in the background) is parked, open and unmerged. Its CI run timed out
    `test_export_pass` at 480 s once; the hang did not reproduce locally and the log could not
    place it. It waits for hang diagnostics in the test harness.
  - The wave's timing round on synthetic sessions found nothing a driver repeats that reaches
    100 ms. A sector-line edit takes ~0.45 s at 70 laps; it is deferred because the work is in the
    core's caches. Holding ↓ in a table does not coalesce its steps; left as it is.
- **Process.** The QA pass drove the merged tree in the real window, offscreen and jailed, at
  1280×800 and 1440×900, every dialog, menu and the ⌘K palette through its real `exec()` closed by
  a timer, every menu action through `.trigger()`, on the demo with three sector lines placed
  mid-straight (not the even split "Add sector" makes, so its figures differ from the changelog's).
  ⌘K's "Compare lap 13 through S1 with typical lap 4", fired after S1 was played and ↓ ↓ moved the
  highlight to S3, highlighted S1 with the rows' overlay scrollbar showing (1280×800); a
  double-click on each pane's video then gave the F sentence; the rows were scrolled and both
  splitters dragged under the compare, and after a sector line was moved through the map's own
  signal the Every lap strips matched, pixel for pixel, a fresh window's in the same state. Three
  demo exports in a row, the sector pass, a lap export cancelled through its progress window's
  real Cancel button (no file left) and the S1 pass compare, left the widget census level, with no
  progress window alive. A Coaching row's Compare at the demo's first corner (lap 4's 3.39 s against
  lap 13's 3.02 s) was exported on its "This pass" row: the seam and the exported Δ plate read
  the same at five instants, "Δ —" in the lead-in, "+0.20 ▼" coloured inside the corner, "+0.37"
  neutral at the exit frame and after it. Each demo render was checked frame by frame against the
  source decoded on its own timestamps: the S4 pass (491 frames, starting 0.53 of a source frame
  in), both panes of the S1 pass compare (335 frames, pane A holding its last frame from frame
  321) and both panes of that corner compare (192 frames) show the source frame showing at every
  instant checked, and the S4 plate's time appears on the first frame at or after the last line.
  The coded-picture renders of `test_export_pass`, `test_export_pass_compare`, `test_export_seam`
  and `test_export_e2e` passed, exact from frame 0 with no steady +1 allowed.
- **The media.** Re-captured on the synthetic demo at 0.20.0: `hero.png`, `og.png`, `map.png`,
  `accuracy.png`, `debrief.png`, `moments.png`, `report.png`, `quickest.png` and `lapstrip.png`
  (its own run) are byte-identical to the files already committed, so the social card did not
  change; no captured shot shows a compare, so #651 and #653 reach none of them. The waivers of
  `data-trust.png` and `ideal-lap.png` are renewed: 0.20.0 changed no Stats page code. Those of
  `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed with a new sentence: #647 changed
  which source frame every export shows, so they come from exports made before the frame fix; a
  current export's picture can differ from theirs by at most one source frame, and the overlay
  drawn over it is unchanged. Re-shooting them needs the Sandown 3h recording, not on this machine.
- **What could not run for it.** The real-footage checks whose recordings are not on this machine
  report Skipped by name. The QA renders decoded in software: hardware-decode exports were checked
  by #647's own sweep and by the release gate, not by an independent reviewer. Real macOS
  fullscreen Spaces, a second monitor and hover could not be checked offscreen. The full gate, the
  soak and the smoke run on the release branch, not in the QA pass.
- **Resolved from section 21**: the first frame of an export repeating (#647); each video export
  leaving its progress window behind (#650; the "export finished" box was already freed); the
  stale row highlight during a compare started from a Quickest row's menu or ⌘K (#651); the silent
  double-click on the video while comparing (#652); a Coaching row's Compare colouring its held
  gap (#653).
- **Open for the owner** (new).
  - Sound after a chapter seam on the synthetic chapters still runs 16.7 ms early (38 ms before
    #647).
  - At a 30.000 fps output over a 59.94 source, about 3 frames in 300 show the next source frame:
    a source frame starting within the 0.1 ms tolerance after the output's instant.
  - Hardware-decode exports were verified by the author's sweep and the release gate, not by an
    independent reviewer.
  - #649, the background encoder probe, is parked until the test harness can say where a hang is.
- **Open for the owner** (carried from section 21, each re-checked against 0.20.0's changes): the
  selection effect is not corrected (rows are still offered on a lucky quickest pass; only the held
  gap's colour is withheld); the free-space estimate sizes a pass comparison by pane A's clip, up
  to 6.5 % low on the demo (`guard_free_space` is untouched); section 13's question (should
  Coaching rank corners that lose under 0.07 s, and name a habit there?); Quickest passes is still
  not the Corners tab's default view; the readout and the overlays on real macOS fullscreen Spaces
  and a second monitor are unverified offscreen; the strip hides at 1280×800 docked for sessions
  of about 60 laps or more and for the real recording here (#648 kept its minimum width and hide
  rule); at 1440×900 docked the Stats page's even gaps put three tile labels below the fold.
- **Open for the owner** (carried from sections 18 to 21, untouched by this wave's changes): the
  strip under the video stays available as a later option; a corner straight after another starts
  its clip at the previous exit; a long corner window plays a long clip; the ★'s two meanings on
  one tab; the rows scroll at the window's minimum size; the status line clears after 6 s while
  the row keeps saying "playing"; the first time costs three clicks from the debrief; with verdicts
  on the list, the docked chip says "3 of 3 re-measured"; a session with no laps is left out of the
  welcome's list, and an unreadable library shows the first-visit screen; the overlays use the
  0.07 s step even on an estimated clock; a re-profiled corner that keeps its direction is still
  compared; focus items and Library rows stored before 0.15.0 carry no direction until reopened; a
  one-corner shortlist's theme reads oddly; after the docked pair's Jump its Compare is one tab
  away; a missing file's name in the welcome is cut; `overlay.jpg` needs real footage to re-shoot;
  13 planted defects no test catches; two slow product paths; a marginal corner near the 30°
  detection limit; the mixed headline's count of refusals; a Compare started from the maximised
  page stays in the grid; the focus verdict's medians to two decimals; FIRST_LAP's loop paragraph
  and step 8; the report's Laps card scroll with sector lines; `fmt_time` negatives; Broadcast as
  the default Style; a ranked corner under the display floor; one lap drawn in two colours in a
  race over a pick; a session reload stranding widgets; the capture tool's `lapstrip.png` bytes;
  consistency on the middle half rather than σ; the apex and braking reasons' noise floor; the demo
  habit ranked only on its own seed; the overlay's ★/Δ under provisional timing; Extras on in
  Classic; the ◆ glyph; Follow's default; a Broadcast still; the keys 1-5 right after a load on a
  real display; pull request #582's commit list comment; the published real-footage Coaching
  tables cannot be re-verified offline.

## 23. Recorded at the 0.20.1 release, 2026-11-20

- **v0.20.1 is a patch release**: 1 user-visible pull request, #660, and three internal ones
  (#654, #656, #657). No capability was added and nothing on screen changed.
- **The hang.** A recording could fail to finish loading, and the app then wait on that load when
  quitting, if it was opened while the app was starting a helper process (ffprobe or ffmpeg: the
  export dialog's background probes, an export's render). numpy's maths library, OpenBLAS, shuts
  its worker threads down in the parent before every new process is started, and Python starts
  processes that way on macOS; a matrix product that was running on those workers in another
  thread lost them and spun forever. The one Pacer runs on every load large enough to use workers
  is the g-meter's rotation in `Session.load` (147,800 rows on the demo).
- **How it was found.** #654 made a Python test that runs into its CTest timeout print the running
  test's name and every thread's stack first. The next CI hang of `test_export_pass` (on a tree
  with #649) printed the load's main thread inside that matrix product, with no other Python
  thread alive. A minimal numpy-and-subprocess script then hung 10 runs of 10, and the app's own
  probes against a demo load, with an instant stand-in for ffmpeg, 12 of 20.
- **Default applied for the owner, 2026-11-20** (open to his overrule, reversible by deleting
  `_single_threaded_blas` in `studio/__init__.py`): **numpy's maths runs on one thread for the
  whole process**, set when `studio` is imported, before any window or load. With one thread there
  are no workers to strand, and every place the app starts a process is covered at once. A lock
  between process starts and numpy calls cannot be complete (any numpy call can use the workers),
  and starting processes another way would touch about 15 call sites. Measured on the demo
  (medians, 8 threads → 1), all within noise:

  | | 8 threads | 1 thread |
  |---|---|---|
  | `Session.load` | 256 ms | 253 ms |
  | window to loaded | 1105–1200 ms | 1097–1120 ms |
  | lap switch | 13.4–13.9 ms | 13.6–14.9 ms |
  | `rebuild_derived_views` | 62.0 ms | 62.5–62.9 ms |

  The g-meter arrays are bit-identical at 1 and 8 threads, and the golden gate's maximum |Δ| is 0.
  `tests/test_export_thread_safety.py` holds the thread count and races a forking thread against
  that matrix product in a child process under a timeout.
- **What v0.20.0 exposes, and how likely.** The race is in every release that starts ffmpeg off
  the main thread, v0.20.0 included: a recording opened within about a second of the export
  dialog's probes, or while an export starts ffmpeg, can stay on its loading screen, with the
  window still responsive, and the quit then waits on it. With the real ffmpeg the app-level
  reproduction hung 0 times in 6: the window is a matrix product of about half a millisecond
  inside a load of about 250 ms. It is rare in use, and it does not end on its own.
- **Not in 0.20.1.** #649 (the first export click opens at once, by probing the H.264 encoder in
  the background) was merged after 0.20.0 and reverted (#658) before any release: it added process
  starts beside the next load, which made the race likely in CI. Its probe logic was not the cause,
  and it will re-land unchanged.
- **The CI job limit** went from 20 to 35 minutes (#656). Five runs in a day were cancelled at 20
  minutes, two of them after every step had passed; 35 clears the slowest green run measured plus
  one test running out its 480 s timeout. The suite's time fell about 5 % (#657); its one product
  edit, measuring each distinct string once when an overlay sizes its widest text, gives the same
  widths exactly.
- **The media.** `hero.png`, `og.png`, `map.png`, `accuracy.png`, `debrief.png`, `moments.png`,
  `report.png`, `quickest.png` and `lapstrip.png` (its own run) were re-captured on the synthetic
  demo at 0.20.1 and are byte-identical to the files already committed. The waivers section 22
  renewed at 0.20.0 hold through 0.20.x and were not renewed.
- **What could not run for it.** The real-footage checks whose recordings are not on this machine
  report Skipped by name. The release lane's app-level check (ten reloads straight after opening
  the export dialog, with real ffmpeg and with a forking stand-in) finished every load on 0.20.1,
  but with the fix undone in-process it did not hang either, so it shows no regression rather than
  the fix; the unit test's race does fail with the fix disabled.
- **Open for the owner**: section 22's lists stand, re-checked against this release, which touched
  none of their code. Its item on #649 now reads: re-land it unchanged.

## 24. Recorded at the 0.21.0 release, 2026-11-21

- **v0.21.0 is a minor release**: 9 pull requests, #659, #661 and #663 to #670, Waves 16 and 17 of
  the campaign section 8 records, its theme "every 'level' is read at one reference and says what
  that covers, and the quickest of many passes is allowed its luck".
  - #659: the reference centerline (the map's last-resort gap-fill donor) is fitted only for a
    session with a GPS gap long enough to need it; a session without one no longer spends ~0.2 s
    on it, and a session with one draws its map as before.
  - #661: the Quickest passes window tests wait on their condition instead of a fixed 0.3 s.
  - #663: #649 re-landed unchanged: the H.264 encoder is probed in the background, so the first
    File ▸ Export overlay video… of a session opens at once; the hint says it is measuring the
    encoder until it knows.
  - #664: the Library's summary counts a PB only where the debrief would (`library.pb_steps`): a
    best lap within 0.07 s of the earlier PB reads "level with your PB".
  - #665: Corners ▸ Lap N leaves a Δbest or Δref under 0.07 s, as printed, in the neutral colour.
  - #666: the Library's chart is titled "Best lap by session" and rings the sessions that set a PB.
  - #667: the focus verdict's cross-session step, measured on 40 synthetic days per GPS noise (two
    days' corner typicals each carry a bias that more laps do not remove), and both medians of a
    level line printed with digits enough that their printed gap stays under the step.
  - #668: the reference-lap corner step, measured the same way, for Δref and the "vs ref" cards.
  - #669: one reference level for every step, `library.REFERENCE_RECORDING` (published recording C),
    and a hover where the driver reads "level" saying what the step covers and what a noisier
    recording would need. #667 and #668 had each set its step at recording B's noise (0.10 s and
    0.12 s); at C's both rules fall under the timing step, so both read 0.07 s at release.
  - #670: the ★ and a quickest row's "Compare with my typical pass" must clear the step plus what
    the quickest of n passes reads quick by luck alone (`stats.quickest_luck_s`, about 0.02 s at
    14 passes). The demo's one ★ (its fifth corner, 0.071 s clear) went, and `quickest.png` was re-captured.
- **No new owner ruling.** The waves ran under section 19's of 2026-11-19 ("continue and don't
  come back to me").
- **What was decided for him**, each open to his overrule and each reversible:
  - **One reference level, recording C's**: the cleanest of the three recordings
    docs/ACCURACY.md times against official timing, the GPS9 camera's, and the level the timing
    step `library.PB_PRECISION_S` was always derived at. Every other step is measured
    at the synthetic noise whose per-lap σ matches C's, and the app applies the wider of that rule
    and 0.07 s. Changing it is one constant, `REFERENCE_RECORDING`: every step follows by itself.
  - **The luck allowance is added only where a gap is read off the quickest pass** (the ★ and a
    quickest row's typical offer), never to the step itself. Measured on 40 habit-free synthetic
    days × 7 corners at C's noise: 0.07 s alone offered the typical compare on 95 of 280 quickest
    rows, 55 of them truly under 0.07 s, and wore 6 stars, 4 false by their own claim; with the
    allowance, 50 offers, 11 truly under 0.07 s, and no star. A planted 0.10 / 0.15 / 0.20 s gain
    is still offered on 5 / 8 / 8 of 8 days (7 / 8 / 8 before), starred on 1 / 4 / 8 (2 / 7 / 8).
  - **The Library counts PBs by the debrief's rule** (#664); the bar a later session must beat is
    the fastest earlier best, level steps included, as the debrief's.
  - **A corner Δ's colour is decided on its printed value** (#665), as the corner cards decide.
- **Process.** The QA pass drove the merged tree in the real window, offscreen and jailed, at
  1440×900, with the theme applied: on the demo (Corners ▸ Lap N on all 14 laps, 98 Δ cells, 40
  coloured and none under 0.07 s as printed; Quickest passes with and without three mid-straight
  sector lines; every lap × stretch pass menu, 154 of them; each Coaching Jump's status line) and
  on five synthetic race days at one track, opened one after another with the focus list and the
  dry records written through the app's own gestures. On every surface the printed gap stayed
  under the bound it is said to be within: the luck reasons print theirs to the millisecond
  ("within 0.090 s"), the focus lines theirs to three decimals ("2.316 → 2.353 s"). The Library's
  summary and chart read "1 PB · level with your PB" and one ring where the debrief of each day
  said "level" or "New personal best". A reference recording set and cleared turned the header to
  Δref and back with the same colouring, and the cards to "vs ref" and back. The first export
  click opened its dialog 44-47 ms after the menu action, with the hint measuring the encoder; 20
  more opens of the export dialog and 20 of the Library through their real `exec()` left the
  top-level and widget counts level (78 and 1,090; 78 and 1,079).
- **The media.** `hero.png`, `og.png`, `map.png`, `accuracy.png`, `debrief.png`, `moments.png`,
  `report.png` (its own run), `quickest.png` (as #670 re-captured it) and `lapstrip.png` (its own
  run) were re-captured on the synthetic demo at 0.21.0 and are byte-identical to the files already
  committed, so the social card did not change. A report captured in the same run as the other
  shots differed from the committed one by a few hundred anti-aliased pixels round two corner
  labels; the same tree captured alone reproduces it byte for byte, as v0.20.1's studio/ does. The
  waivers of `data-trust.png` and `ideal-lap.png` are renewed: a demo render of both from v0.20.1's
  studio/ and from 0.21.0 is byte-identical. Those of `overlay.jpg`, `best-lap.jpg` and
  `best-lap.mp4` are renewed: 0.21.0 changed no export painter.
- **What could not run for it.** The real-footage checks whose recordings are not on this machine
  report Skipped by name. A session with a long GPS gap (the side of #659 that still fits the
  reference line) was not opened in the window; `tests/test_reference.py` holds it. Hover timing,
  real macOS fullscreen and a second monitor cannot be checked offscreen. The full gate, the soak
  and the smoke run on the release branch, not in the QA pass.
- **Resolved from sections 22 and 23**: #649, the background encoder probe, re-landed unchanged
  (#663); the selection effect on the quickest row's typical offer and on the ★ (#670).
- **Open for the owner** (new).
  - **Which recording every step is referenced to.** Today it is C, the cleanest recording
    measured: lap, corner pass, two days' corner typicals and a corner against another recording's
    lap all read level under 0.07 s, and the hover says a noisier recording can differ by more. The
    alternative is B, the middle recording: lap 0.15 s, corner 0.12 s, cross-session 0.10 s, so
    more differences read "level" and fewer are claimed, and a best lap 0.10 s under the PB would
    read level too. The measured table is docs/ACCURACY.md's "What the 0.07 s step covers" (C 0.07 / 0.06 / 0.05 /
    0.06 s, B 0.15 / 0.12 / 0.10 / 0.12 s, A 0.25 / 0.20 / 0.16 / 0.21 s). In this release's QA a
    habit-free synthetic day at B's noise read one focus corner "0.08 s slower" than a habit-free
    day at C's: a change a B reference would have called level.
  - The luck allowance is fitted at C's noise only; at a noisier recording's the quickest pass is
    luckier than it allows.
  - Surfaces not yet luck-corrected: Coaching's time lost (against the best lap's pass), the story
    moments, the share card, the Stats sector hovers and the ideal lap's gap.
  - The split σ's re-measurement at the golden placement on the 40-day grid is deferred to its own
    package, with refused-2026-09 §26, whose new-evidence clause it is; `stats.SECTOR_LEVEL_S`
    (0.30 s) stands until then.
  - With a reference recording loaded, the Δref header's hover gives the bound twice: "reads up to
    that far apart" of the 0.07 s step, then "can differ by up to 0.06 s".
  - The Library counts no PB for a run of sessions that each beat the last by less than 0.07 s,
    however far they add up to (the debrief's own rule, now on both surfaces).
- **Open for the owner** (carried from section 22, re-checked against 0.21.0's changes): the
  selection effect stays on Coaching's ranking (the best lap's pass is partly a lucky one); the
  free-space estimate sizes a pass comparison by pane A's clip, up to 6.5 % low on the demo;
  section 13's question (should Coaching rank corners that lose under 0.07 s, and name a habit
  there?); Quickest passes is still not the Corners tab's default view; the readout and the
  overlays on real macOS fullscreen Spaces and a second monitor are unverified offscreen; the strip
  hides at 1280×800 docked for sessions of about 60 laps or more; at 1440×900 docked the Stats
  page's even gaps put three tile labels below the fold; sound after a chapter seam on the
  synthetic chapters runs 16.7 ms early; at a 30.000 fps output over a 59.94 source about 3 frames
  in 300 show the next source frame; hardware-decode exports were verified by the author's sweep
  and the release gate, not by an independent reviewer.
- **Open for the owner** (carried from sections 18 to 22, untouched by this wave's changes): every
  item of section 22's last list stands as written there.

## 25. Recorded at the 0.22.0 release, 2026-11-21

- **v0.22.0 is a minor release**: 5 pull requests, #672 and #674 to #677, Wave 18 of the campaign
  section 8 records, its theme "sector times get the receiver-drift correction corner times
  already had, and the ideal lap says in words that GPS noise lowers it too".
  - #672: the Δref header hover states its bound once (section 24's open item); Coaching's Jump
    line names its typical pass's lap and time beside "your typical pass".
  - #674: the ideal lap's sample sentence (the Stats line, the report, laps.csv) ends in a
    figure-free clause, `corner_model.IDEAL_NOISE_CLAUSE`; refused-2026-09 §39.
  - #675: the split σ re-measured at the one reference on the 40-day grid, at the worst of 13 line
    placements: the sector step 0.30 → 0.25 s, and the quickest sector's luck moved with it.
  - #676: each lap's trace is moved by its own robust receiver shift onto the session's consensus
    line before the sector lines are crossed; the step 0.25 → 0.15 s; the golden gate's sector
    leaves re-cut. A lap's start and finish do not move, so no lap time moved.
  - #677: a lap whose shift is refused is timed as measured, still counted, and its SPLITS cells,
    lap-table cells and a Quickest row it leads say so; a sector-line edit that leaves the start
    line where it was keeps the session's geometry instead of refitting it.
- **No new owner ruling.** The wave ran under section 19's of 2026-11-19.
- **What was decided for him**, each open to his overrule and each reversible:
  - **#673 was closed, not merged.** It printed the ideal lap's selection bias as a figure ("about
    0.17 s", scaled by piece and lap count). No one figure holds across recordings, piece counts
    and lap counts (0.17 s at C's noise, 0.57 s at B's, a fifth of it on a coarser cut), and a
    synthetic bias may not be printed on a surface (falsification-2026-09 §1, its last paragraph).
    The words shipped instead (#674).
  - **Refusal §39**: no luck allowance on Coaching's time lost, the biggest-loss moment, the share
    card's opportunity or the Stats sector hover; their selection bias is +0.008 to +0.019 s, under
    the timing step, and each is arithmetic on figures printed beside it.
  - **The sector step was re-derived, then de-drifted**: 0.30 s (truth matrix row 2) → 0.25 s
    (#675, the 40-day grid's worst placement, splits as timed) → 0.15 s (#676, de-drifted).
  - **The split column rests on an ASSUMPTION**: a receiver drift that decorrelates over about 30 s
    (`stats.SPLIT_DRIFT_TAU_S`). No recording has measured it; at 10 s the worst sector reads
    0.079 s, a 0.22 s rule, and the 0.15 s step under-covers.
  - **0.02 s of sampling headroom** (`stats.SPLIT_SAMPLING_HEADROOM_S`) on the house rule's 0.13 s,
    said as such; it covers every ten-day set measured but the noisiest (0.16 s).
  - **A refused lap stays counted and says so** (#677), rather than leaving the SPLITS grid and
    Quickest passes on different lap sets.
- **Resolved from section 24**: the split σ's re-measurement (#675, then de-drifted by #676, which
  meets refusal §26's first new-evidence clause; the chips stay refused until re-run); the
  surfaces not luck-corrected (refused, §39; the ideal lap's gap carries words instead); the Δref
  hover's two bounds (#672).
- **Process.** The QA pass drove the merged tree in the real window, offscreen and jailed, at
  1440×900 with the theme applied, on the demo and on four synthetic sessions (5 laps; 12 laps in
  three chapters; 14 laps with a planted 4 s GPS gap in two laps; the demo with a planted 20 m ×
  400 m excursion on one lap). On each it added 1 to 4 sector lines with the map's Add sector,
  dragged sector lines ten times through the handles' own release, the start line three times (by
  0.1 mm, then ±3 m), cleared and re-added lines, pressed Edit ▸ Undo six times, loaded and cleared
  a reference recording, and opened another session (driven the other way round) and came back.
  After each of the 30 steps every lap time, split, SPLITS matrix, Quickest sector row, drift
  status and split provenance equalled a fresh load of the same session with the same lines
  (16,948 checks, no difference); splits summed to their lap to 1 µs; no lap time moved on a
  sector-only edit; the lap table, the SPLITS grid and Quickest passes printed the session's
  values. The planted lap's cells, its Quickest row and its provenance said "timed as measured",
  and no other lap's did. A two-lap session's splits were timed as measured and its provenance
  says why. Quickest passes on six placements (2, 3 and 4 lines, mid-straight and evenly spaced):
  the legend reads "sectors 0.15 s", no ★, "Compare with my typical pass" on S1 alone, every
  greyed reason's printed gap under the bound it names (bounds to the millisecond with the luck);
  a sector compare's Δ is neutral below a printed 0.15 s. Twenty opens of the export dialog on a
  sector pass through its real `exec()` and twenty sector compares left the top-level and widget
  counts level.
- **The media.** `hero.png`, `og.png`, `map.png`, `accuracy.png`, `debrief.png`, `moments.png`,
  `quickest.png`, `report.png` (its own run) and `lapstrip.png` (its own run) were re-captured on
  the synthetic demo at 0.22.0 and are byte-identical to the files already committed. The waiver
  of `data-trust.png` is renewed: a demo render from v0.21.0's studio/ and from 0.22.0 is
  byte-identical. The waiver of `ideal-lap.png` is renewed with a new reason: the still predates
  #674's noise clause, a demo render now differs by it, and the Sandown 3h recording it is of is
  not on this machine. Those of `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed:
  0.22.0 changed no export code.
- **What could not run for it.** The real-footage checks whose recordings are not on this machine
  report Skipped by name. The de-drift's 30 s assumption cannot be checked without a recording
  whose receiver drift has been measured. A sector line at a hairpin slower than the synthetic
  track's slowest point (13.5 m/s) is unmeasured. Hover timing, real macOS fullscreen and a second
  monitor cannot be checked offscreen. The full gate, the soak and the smoke run on the release
  branch, not in the QA pass.
- **Found in this release's QA, not fixed** (each minor; only the third comes from this wave):
  Quickest passes' sector "Level with" hover and ★ tip call the 0.15 s split step "the timing
  step", which the legend beside them gives as 0.07 s; the SPLITS grid's hover gives its ▼ floor
  as "0.3 s" without saying it is a display floor, not the 0.15 s level step; refusal §39's points
  1 and 3 and its new-evidence list still read the sector step as 0.30 / 0.25 s, measured on splits
  as timed before #676; each Inspect of a number (the provenance panel) leaves one closed dialog of
  about 50 widgets alive until the window closes; `tests/test_coaching.py` leaves a full-window
  Coaching page shown, so under one pytest process (not CTest's alphabetical script run) the debrief
  hero's cursor test hovers that page instead of the hero.
- **Open for the owner** (new, most important first).
  - **Which recording every step is referenced to**: still C, the cleanest recording measured, as
    section 24 set out; B would read lap 0.15 s, corner 0.12 s and sector split 0.28 s level.
  - **The sector step's drift assumption and its headroom.** 0.15 s rests on a 30 s drift and
    0.02 s of headroom. On the 30 s grid it names a planted 0.15 s gain on 6 of 8 days against 2 of
    8 at 0.25 s on splits as timed, about twice the sensitivity, for a pass menu that offers 5 and 7
    compares truly within 0.03 s where 0.25 s offered 1 and 3 (`stats.SECTOR_LEVEL_S`'s block,
    which docs/ACCURACY.md's split column rests on). Keeping 0.15 s takes that trade. A step of
    0.18 s would sit between the two, closer to the earlier false-offer record with fewer true
    offers; it was not run on the grid, so how many of each is unmeasured. A faster drift (10 s)
    would need about 0.22 s.
  - **Whether a figure may ever be printed on the ideal lap.** Today words only (§39); a figure
    needs a way to read a recording's own noise and its piece count's effect.
  - **"Compare with my typical pass" on a NON-quickest pass carries no luck allowance.** On the
    demo with 2, 3 and 4 lines on six placements, 52 of 336 lap × sector menus offer it.
  - **A sector line at a hairpin slower than the synthetic track's slowest point** (13.5 m/s) is
    unmeasured; the split's error is largest at a slow line.
- **Open for the owner** (carried from section 24, re-checked against 0.22.0's changes): the luck
  allowance is fitted at C's noise only; the Library counts no PB for a run of sessions that each
  beat the last by less than 0.07 s; the selection effect stays on Coaching's ranking; the
  free-space estimate sizes a pass comparison by pane A's clip, up to 6.5 % low on the demo;
  section 13's question (should Coaching rank corners that lose under 0.07 s, and name a habit
  there?); Quickest passes is still not the Corners tab's default view; the readout and the
  overlays on real macOS fullscreen Spaces and a second monitor are unverified offscreen; the strip
  hides at 1280×800 docked for sessions of about 60 laps or more; at 1440×900 docked the Stats
  page's even gaps put three tile labels below the fold; sound after a chapter seam on the
  synthetic chapters runs 16.7 ms early; at a 30.000 fps output over a 59.94 source about 3 frames
  in 300 show the next source frame; hardware-decode exports were verified by the author's sweep
  and the release gate, not by an independent reviewer.
- **Open for the owner** (carried from sections 18 to 22, untouched by this wave's changes): every
  item of section 22's last list stands as written there.

## 26. Recorded at the 0.23.0 release, 2026-11-21

- **v0.23.0 is a minor release**: 9 pull requests, #679 to #687, Wave 19 of the campaign section 8
  records, its theme "any Library session can be the reference, picked and named by its day, and a
  race day's sessions are told apart and kept in order".
  - #679: section 25's three copy and leak findings: a sector row's hovers name "the step for
    sector splits", the SPLITS hover prints its ▼ floor as 0.30 s and says what it marks, and
    "Inspect this number…" frees its panel on close; refusal §39's sector figures re-read at the
    de-drifted 0.15 s step.
  - #680 (tests only): a Coaching page a test shows is closed by that test; a σ is never used as a
    step; a missing sample says so.
  - #681: a reference recording driven the other way round on the same track is refused, with
    that reason.
  - #682: Library rows, the welcome list and Open Recent print each session's local start time
    after its ISO date and sort on date then start, newest first.
  - #683: a focus verdict refused for want of a session record between sessions of one day names
    and counts them.
  - #684: Corners ▸ Lap N's Δapex is coloured only from `chart_stats.GAIN_GATE_KMH`, 1.75 km/h,
    the gate the speed chart's gain shading uses; docs/ACCURACY.md "Two speeds".
  - #685: the PB card and the status line's short confirmations end with the session they were
    about.
  - #686: the Library's row menu and a "Use as reference" button load a row as the open session's
    reference; a reference is named by its date, start time and best lap on every surface.
  - #687: the release QA's findings on #686 and its neighbours (below).
- **No new owner ruling.** The wave ran under section 19's of 2026-11-19.
- **What was decided for him**, each open to his overrule and each reversible:
  - **One speed gate for the table and the chart**: 1.75 km/h, the house rule (2√2σ) on the
    per-sample speed noise measured on a real recording (σ 0.62 km/h, recording A, median of 24
    laps). A synthetic 1.02 km/h step was refused on review: it depended on the assumed apex shape
    and coloured 7.5–17 % of truly level cells on curved and V-shaped apexes.
  - **A reversed reference is refused**; a way round the loader cannot read, or a pair where either
    track is unnamed, is left to the loader, which decides by location first.
  - **Rows keep the ISO date, with the start time after it** ("2026-11-15 16:00"), so the column
    still sorts and reads as before for a day with one session.
  - **The Library's entry reuses the one reference loader and its reasons**: a row is greyed only
    with a phrase out of the loader's own refusal, in the loader's order, so the Library never
    gives a reason the loader would not (#687's matrix, `tests/test_cross_reference.py`).
  - **No best-of-the-day mark was built in the Library**: ★ already means a session's best lap,
    and a second meaning for it would make the column ambiguous.
- **Resolved from section 25**: the sector "timing step" wording, the ▼ floor's hover and refusal
  §39's sector figures (#679); the provenance panel kept alive after close (#679); the Coaching
  page left shown by `tests/test_coaching.py` (#680).
- **Process.** The release QA drove every unreleased pull request (#679 to #686) in the real
  window, offscreen and jailed, at 1440×900 with the theme applied, on a synthetic season of 19
  recordings: four race days at the demo circuit (one wet, one driven the other way round, one
  session with a planted GPS gap), two sessions at an unnamed circuit about 160 km away, and a
  no-laps recording. It found one finding that held the release (the Library greyed an unnamed
  other-circuit row as "driven
  the other way round", where the loader refuses it for location) and six minor items, all fixed
  in #687. A re-check on the merged tree, through the real dialogs: every row's reason matched what
  the loader then said, in both directions between the circuits, before and after "Save as track"
  named the second; a refused pick kept the loaded reference and said so by its date and best lap;
  the button's no-selection and no-session states, the welcome's transients and the five same-day
  wordings matched #687, and each "Mark … dry" wrote exactly the sessions its hover named.
- **The media.** `hero.png`, `og.png`, `map.png`, `accuracy.png`, `debrief.png`, `moments.png`,
  `quickest.png`, `report.png` (its own run) and `lapstrip.png` (its own run) were re-captured on
  the pinned synthetic demo at 0.23.0 and are byte-identical to the files already committed. The
  waivers of `data-trust.png` and `ideal-lap.png` are renewed: a demo render of each from 0.23.0
  is byte-identical to 0.22.0's. Those of `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are
  renewed: 0.23.0 changed no export code.
- **What could not run for it.** The real-footage checks whose recordings are not on this machine
  report Skipped by name. A second circuit's second recording could be checked as a reference
  only through Coaching's loader until "Save as track" named the circuit: the Library lists an
  unnamed recording only once its start line is trusted. Hover timing, real macOS fullscreen and
  a second monitor cannot be checked offscreen. The full gate, the soak and the smoke run on the
  release branch, not in the QA pass.
- **Found in this release's QA, not fixed** (each minor): a 0-lap row on an unnamed far-away track
  is greyed "no valid laps", true of the row, where the loader's first words would be "different
  location"; the command palette cannot reach a row action; a different-day focus refusal with
  baselines on several days names only the first baseline's day in its collapsed line; beside
  earlier days the open session is called "today" even when it was recorded on another day.
- **Open for the owner** (new, most important first).
  - **Should the focus list be kept per direction, as the PB is?** Today a day driven the other
    way round reads "can't say" on every debrief line and promotes nothing.
  - **Coaching's apex-speed reason needs its own measured step.** It names gaps of 0.5–0.9 km/h
    that sit within 1–2× that statistic's own noise (sd 0.37–0.61 km/h on synthetic days).
  - **A best-of-the-day mark in the Library** needs a new meaning for ★ or a new mark.
  - **A wet day draws as an unmarked hump on "Best lap by session".**
  - **A recording whose first chapter is missing opens as whole**, with no notice.
  - **In mph the 1.75 km/h gate prints as 1.09** and colour starts at a printed 1.1 (a real
    1.69 km/h): consistent as printed, a hair under the chart's gate.
- **Open for the owner** (carried from section 25, re-checked against 0.23.0's changes): which
  recording every step is referenced to (still C); the sector step's 30 s drift assumption and its
  0.02 s headroom; whether a figure may ever be printed on the ideal lap; "Compare with my typical
  pass" on a non-quickest pass carries no luck allowance; a sector line at a hairpin slower than
  the synthetic track's slowest point is unmeasured; and section 25's list carried from section 24
  stands as written there.
- **Open for the owner** (carried from sections 18 to 22, untouched by this wave's changes): every
  item of section 22's last list stands as written there.

## 27. Recorded at the 0.24.0 release, 2026-11-21

- **v0.24.0 is a minor release**: 13 pull requests, #689 to #696, #698 and #700 to #703, Wave 21
  of the campaign section 8 records, its theme "recordings that went wrong: each says what happened, and none
  decides a best lap it should not".
  - #689 (docs and a probe): refusal §40, no apex-speed step of its own for Coaching's reason;
    every step that could be measured withheld more true reasons than it removed false ones.
  - #690: a session whose record says wet is a hollow point on "Best lap by session" and hovers
    "Wet"; the title adds "○ wet" while one is plotted.
  - #691: a missing first chapter is named in the session notice; a missing middle chapter is
    named and the recording decides no PB, focus list or Library row until it is in the folder.
  - #692: Corners ▸ Lap N's Δapex is coloured only when every gap its figure rounds from is past
    the gate; in mph colour starts at 1.2.
  - #693: the open session is "today" only on the day it was recorded, another day by its date,
    an undated one "this session".
  - #694: a recording with no GPS says so in its lap, chart and map panels, and the map's line
    tools are off.
  - #695: a lap left out with a long stop in it says "the kart stopped during it", not "off the
    session median"; which laps are left out is unchanged.
  - #696: a refused reference says why in the main open's plain words, and one with no GPS says
    so.
  - #698: a lap that left the line the other laps drive is kept out of the bests, listed with its
    time and a ⚠ that says why; refusal §41 records the lap-distance rule of #697 (closed, not
    merged).
  - #700: a lap timed across a missing middle chapter wears its own ⚠, "timed across a missing
    chapter", is kept out of the bests, and laps.csv flags it `chapter-gap`.
  - #701: on a recording with no GPS, Load reference recording…, Compare with your previous PB and
    the Library's Use as reference are off, with that reason.
  - #702: a wet point's hover on "Best lap by session" names its start time, as the Library row
    does.
  - #703: one ⚠ set on every surface: the Lap Race, the export ghost, Quickest passes' hover, the
    Stats page's LAPS, CORNERS BY LAP and PACE, and compare's default partner, each lap's reason
    worded from its `data_quality` kind.
- **No new owner ruling.** The wave ran under section 19's of 2026-11-19.
- **What was decided for him**, each open to his overrule and each reversible:
  - **A missing first chapter gets a notice only, and keeps its verdict, PB and Library row.** Its
    laps are real, only truncated, and a camera's loop recording deletes early chapters. **A
    missing middle chapter waits** until it is in the folder: a lap timed across the gap is wrong
    (on a synthetic three-chapter recording it was 31.798 s and became the best lap).
  - **Cut laps: a spatial rule, not a distance rule.** The lap-distance rule was refused (§41): a
    tighter line shortens a lap about as much as a cut on a twisty layout. Shipped instead: a lap
    10 m off the session's consensus line, held for 10 m of track, is off the line; only ever a
    minority, under two-fifths of the laps (with 40–60 % on another line nothing is flagged).
    Synthetic margins: legitimate laps at most 6.99 m (a 3 m receiver jump), infield cuts from
    13.5 m; it misses a cut that saves under ~9 m, as it misses an honest off.
  - **The Δapex figure is coloured only when every gap that rounds to it is past the gate**, so a
    coloured cell never stands for a gap the speed chart leaves unshaded; in mph the first coloured
    figure is 1.2, and a printed +1.1 mph stays neutral even for gaps of 1.75–1.85 km/h.
  - **"Today" only on the recording's own day.** Another day is named by its date, with the year
    added when two different days share a label.
  - **Wet is a hollow point, and only the `wet` tag counts.** Damp and mixed are the driver's
    in-between words, and the chart does not guess how wet they were.
- **Resolved from section 26**: the wet day's unmarked hump (#690); the missing first chapter
  that opened as whole (#691); the mph gate's printed 1.1 (#692); Coaching's apex-speed step,
  refused with numbers (#689, §40); "today" for a session recorded on another day (#693).
- **Process.** The release QA drove the merged tree in the real window, offscreen and jailed, at
  1440×900 with the theme applied, on synthetic recordings only: the pinned demo, and imperfect
  recordings of the demo circuit (an infield cut, the same cut recorded as three chapters with the
  first or the middle one removed, a cut and a stop in one lap, no GPS). It read
  the Laps, Corners, Quickest passes, Stats and Coaching pages, the Lap Race, the reference loader,
  the Library and the exports (laps.csv, the report, the lap card and the lap strip). It found two
  findings that held the release and four minor ones, all fixed in #700 to #703 (below). A
  re-check on the merged tree repeated every repro and added one recording with all three ⚠ kinds
  (a GPS dropout in chapter 1, chapter 2 removed, an infield cut in chapter 3): each lap wears its
  own reason in the Laps tab, the Stats page, Quickest passes, the Lap Race card, laps.csv and the
  report, and none is best, raced or counted. The demo's laps, best lap (lap 13, 0:44.950) and
  ideal lap (44.631 s) read the same from v0.23.0's studio/ and from 0.24.0; no demo lap is ⚠.
- **The media.** `hero.png`, `og.png`, `map.png`, `accuracy.png`, `moments.png`, `quickest.png`
  and `report.png` (its own run) were re-captured on the pinned synthetic demo at 0.24.0 and are
  byte-identical to the files already committed. One earlier capture of `hero.png` in this
  release came out different in the Δ chart's axis gutter (0.37 % of pixels), as did one from
  v0.23.0's studio/ on the same day: the hero render is not deterministic in that gutter, and
  the committed pixels are the ones kept. `debrief.png` changed in one line, the note's "from
  today's top corners", now "from 1 Jun's top corners" (#693: the demo is dated 1 June).
  `lapstrip.png` moved its "median" and "best" labels by a fraction of a pixel (442 pixels, the
  strip's drawing changed in #698). The waivers of `data-trust.png` and `ideal-lap.png` are
  renewed: a demo render of each from 0.24.0 is byte-identical to 0.23.0's. Those of
  `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed: the one export change is the
  ghost's unavailable sentence (#703), which no published still draws.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name, and whether any real lap is flagged off the line on Sandown 3h was not
  re-measured here (#698 measured none on its reference recording). The full gate, the soak and
  the smoke run on the release branch, not in the QA pass.
- **Found in this release's QA between its pull requests, and fixed before the tag:**
  - the Lap Race raced a cut lap as clean, so it led and finished first (#698 had left
    `Session.race_tracks` out of the ⚠ set): fixed in #703, the card now names lap 10 as not raced,
    off the line;
  - with a middle chapter missing, the lap timed across the gap was flagged "left the line your
    other laps drive by 59 m" and raced first at 31.799 s (#691 × #698): fixed in #700 (its own ⚠,
    "timed across a missing chapter (chapter 2, …)", laps.csv `chapter-gap`) and #703 (not raced);
  - Quickest passes' "not counted" hover gave dropout reasons for a cut lap, and the Stats page's
    LAPS tile, CORNERS BY LAP note and lap-time distribution hover counted only dropouts: fixed in
    #703, each lap with its own reason;
  - on a recording with no GPS, Load reference recording… stayed enabled and a refused pick said
    "different location; keeping the local best lap" (#694 × #696): fixed in #701, the entries
    are off with the reason;
  - two wet sessions on one day hovered the same text: fixed in #702.
- **Found in the re-check, not fixed** (each minor): a lap timed across a missing chapter whose
  join also reads as a GPS gap is counted twice in DATA TRUST ("GPS dropout: inside 2 of 9 laps"
  beside its "Missing chapter" row) and in the report's summary ("2 with a GPS dropout · … · 1
  across a missing chapter" over 3 ⚠ laps), while the LAPS tile and CORNERS BY LAP count it once;
  the Lap Race names a GPS-dropout lap "no on-track match" when its warp fails, as before this
  release, because that test runs before the ⚠ kind.
- **Open for the owner** (new, most important first).
  - **No "include this lap" override for a ⚠ lap.** A lap flagged off the line is out of the bests
    with no way to put it back, even when the driver knows it was an honest lap.
  - **A no-majority session flags nothing.** With 40–60 % of the laps on another line, the rule
    stands down, so a cut lap can still be the best lap.
  - **laps.csv drops an excluded lap** (stopped, or outside the band) with no row and no note.
  - **A 2D-fix stretch outside every timed lap downgrades the whole session's verdict** (discovery
    10, finding 2); unmeasured on real footage.
  - **Renamed chapter files are treated as separate recordings.**
  - **Legacy GOPR/GP chapter numbering** is named in the notice, but sibling discovery still never
    chains `GOPRnnnn` with its `GPccnnnn` chapters.
  - **The DATA TRUST "clock drifted … ppm" figure on a very short recording is fit noise.**
  - **The map's gap-fill can still borrow from an out-of-bests lap** (`render_cache.donors_for`):
    a GPS gap could be drawn from a cut lap's line.
  - **Coaching's lap account counts only dropouts** (`coaching._lap_account`); it cannot change
    what Coaching says today, but its empty-state reason would miss an off-line or gap lap.
  - **An explicitly chosen out-of-bests best lap is exempt from the race rule**, where a dropout
    best still sits out: an asymmetry between the ⚠ kinds.
  - **With a lap boundary within one fix of a chapter join, only the lap after the crossing is
    flagged** as timed across the missing chapter.
- **Open for the owner** (carried from section 26, re-checked against 0.24.0's changes): whether
  the focus list should be kept per direction, as the PB is; a best-of-the-day mark in the
  Library needs a new meaning for ★ or a new mark; and section 26's carried lists stand as
  written there.

## 28. Recorded at the 0.25.0 release, 2026-11-21

- **v0.25.0 is a minor release**: 10 pull requests, #704 to #712 and #714, Wave 22 of the campaign
  section 8 records, its theme "what leaves the app, and what a missing GPS fix does".
  - #704: each ⚠ lap is counted once, under the kind it wears, in DATA TRUST and the report's
    summary; the Lap Race names a GPS-dropout lap it leaves out "GPS dropout", not "no on-track
    match".
  - #705: laps.csv names each excluded lap in its trailer (`summary: excluded lap N`, its time,
    and `excluded-stopped`, `excluded-band` or `excluded-open` with its distance and reason); the
    report shows it as a muted row in lap order.
  - #706: the lap strip says a slow lap's bar is "clipped at" its scale line, not "cut at" it.
  - #707: an export whose folder is gone by render time says so, not "the encoder stopped".
  - #708: the export dialog's top line names the lap the Export row will render.
  - #709: the GPS-quality verdict judges the rejected-fix share over the timed laps, first to last
    crossing, with a guard band of 14 fixes beyond either edge; the status bar names rejected
    driving outside the laps when it alone would have read low.
  - #710: a 9:16 export keeps every overlay out of the top 8 % and bottom 18 % of the frame.
  - #711: a ⚠ lap's one-lap clip and compare pane say "⚠ not counted" with a neutral Δ, its
    minimap draws the best lap's line, the export dialogs name the reason, and the report's ⚠
    column is headed "Not counted" with a key.
  - #712: a lap with a GPS fix missing within the smoother's reach of its start/finish crossing,
    or with the trace starting or ending there, wears the GPS-dropout ⚠; when more than half the
    valid laps wear it the session reads GPS quality low.
  - #714 (from this release's QA, below): the off-line rule measures every lap whose trace is
    whole, skipping only a gap inside the lap or a lap timed across a missing chapter; when every
    lap is ⚠ the best lap is a dropout-only lap or none, never one off the line or timed across a
    missing chapter; the "outside your laps" notice stays when the lap vote made the session low;
    one dropout mark per hole.
- **No new owner ruling.** The wave ran under section 19's of 2026-11-19.
- **What was decided for him**, each open to his overrule and each reversible:
  - **Excluded laps go in laps.csv's trailer, not as rows.** The file promises one row per valid
    lap, and a reader who sums or averages `time_s` would take in an 81.7 s stopped lap.
  - **The GPS-quality verdict is judged inside the timed laps**, with a guard band of twice the
    smoother's reach beyond either edge (14 fixes, 1.4 s at 10 Hz). It is kept wide on purpose:
    rejected fixes ending 0.35–0.60 s before the first crossing moved that lap by up to 282 ms,
    and the band re-downgrades two synthetic sessions whose laps are exact (a 2D fix, or no lock,
    until 1.24 s before the first crossing).
  - **Timing is not changed for missing fixes; the laps are flagged instead.** A lap with a hole
    within the smoother's reach of a crossing wears the dropout ⚠. The time-centred smoother was
    measured (its largest change to an unflagged lap 4–12 ms) and deferred: it moves 25,665
    non-lap-time leaves of the synthetic golden and needs a reviewed re-cut.
  - **When more than half the valid laps wear the dropout ⚠, the session is low**: no PB, focus
    list or debrief, and a degraded Library row. Laps timed across a missing chapter do not vote.
  - **One-lap clips and compares carry "⚠ not counted" with a neutral Δ.** Full-session clips keep
    no per-lap tag (the refusal stands: a tag would appear and vanish mid-clip), but draw a ⚠
    lap's Δ neutral while it is on screen.
  - **The portrait safe area is 8 % at the top and 18 % at the bottom** of a 9:16 frame;
    landscape and square are untouched. Refusal §25 was re-measured on the row the overlay now
    uses, and still stands.
- **Resolved from section 27**: the lap counted twice in DATA TRUST and the report's summary, and
  the Lap Race's "no on-track match" for a GPS-dropout lap (#704); laps.csv dropping an excluded
  lap with no note (#705); a 2D-fix stretch outside every timed lap downgrading the whole session
  (#709, with the guard band's cost above).
- **Process.** The release QA drove the merged tree in the real window, offscreen and jailed, at
  1440×900 with the theme applied, on synthetic recordings only: the pinned demo, and the demo
  circuit with gate-rejected fixes scattered at 3 % and 5 %, single fixes missing just before 2 to
  11 of the start/finish crossings, rejected driving outside the laps with and without such
  holes, a 30 s block inside a lap, a red-flag stop and an infield cut, each with holes added at
  read time. It read the banner, the GPS LOW chip and its hover, the status bar, DATA TRUST, the
  Stats tiles, the Laps tab's hovers, the marks, the Lap Race card, the Library row, laps.csv,
  the report (rendered), the lap strip and the export dialogs, and looked at exported frames: a
  ⚠ lap's Classic and Broadcast clips in landscape and 9:16, the best lap's clip in a low
  session, and a compare. On the demo its laps, best lap (lap 13, 0:44.950) and ideal lap
  (44.631 s) read as in 0.24.0, no lap is ⚠ and the verdict is clean; its laps.csv, lap card and
  best-lap and lap-12 clips (decoded at 20 s and at the last frame) are byte-identical from
  v0.24.0's studio/ and from 0.25.0.
- **Round 2, after #714**, on the merged tree: the infield-cut recording with fixes missing at six
  crossings now names lap 10 "left the line … by 34 m" in the Laps tab, laps.csv (`off-line`),
  the report and the Lap Race card, and the best lap is lap 9 (0:45.190), a lap with no ⚠; with
  a hole at lap 10's own crossing it still reads off the line. With a fix missing at every
  crossing, lap 10 is off the line and the best is a dropout-only lap. A session in the lap-vote
  low state keeps its "outside your laps" notice, and one hole draws one mark. A forced state
  with every lap off the line (no dropout-only lap) shows no best on the Laps tab, Stats and
  report, decides no debrief or Library best, refuses the lap card and lap strip, and crashes
  nothing. The demo's figures and its laps.csv, lap card and clip frames are again
  byte-identical to v0.24.0's.
- **The media.** `hero.png`, `og.png`, `map.png`, `accuracy.png`, `moments.png`, `quickest.png`,
  `debrief.png`, `lapstrip.png` and `report.png` (its own run) were re-captured on the pinned
  synthetic demo at 0.25.0 and are byte-identical to the files already committed. One capture of
  `lapstrip.png` came out different in its "median" and "best" labels (442 pixels, the same two
  labels as at 0.24.0) and a second reproduced the committed file: that render is not
  deterministic in those labels, and the committed pixels are the ones kept. Re-checked after
  #714: `map.png`, `accuracy.png`, `moments.png`, `quickest.png`, `debrief.png` and `report.png`
  are byte-identical again; `hero.png` (and `og.png`, cut from it) came out different in the Δ
  chart's axis gutter only (0.37 % of pixels), the same output from the tree before #714 as from
  the one after it, as at 0.24.0; `lapstrip.png` flickered between its two states. The committed
  pixels are kept. The waivers of `data-trust.png`, `ideal-lap.png`, `overlay.jpg`, `best-lap.jpg`
  and `best-lap.mp4` are renewed: a demo render of the data-trust shot changed in its Timing
  row's words only (#709: "0% of fixes inside your laps rejected"), the ideal-lap shot is
  byte-identical, and the export changes (#710, #711) reach neither a landscape best-lap clip nor
  a frame of a lap with no ⚠; each was re-checked after #714 with the same result.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name, and whether any lap of Sandown 3h wears the new dropout ⚠ was not re-measured
  here (#712's real-footage golden dump was unchanged). The full gate, the soak and the smoke run
  on the release branch, not in the QA pass.
- **Found in this release's QA between its pull requests, and fixed before the tag** (#712 ×
  #698): the off-line test measured only laps with no dropout, and #712 widened the dropout to
  near-line holes. On the infield-cut recording with single fixes missing at six crossings (11 of
  14 laps ⚠, the session low), lap 10, 929 m and 34 m off the line, was "★ Session best" at
  0:44.227 in the Laps tab, the lap strip, the lap card and the report, where 0.24.0 kept it out
  on the same input; and a cut lap with a near-line hole was named "GPS dropout". Fixed in #714,
  with two minor ones found beside it: the "outside your laps" notice dropped in the lap-vote low
  state, and two identical marks for one hole.
- **Found in the round-2 QA, not fixed.**
  - **A cut lap is still the best when fewer than four laps have a whole trace**, as in 0.24.0:
    on the infield-cut recording with a 1 s gap inside 11 of its laps, lap 10 (0:44.227) is
    unflagged and best, in a session that reads low; v0.24.0's studio/ gives the same on that
    input. The off-line rule needs four laps to fit its line.
  - **The lap-vote sentence says "GPS fixes are missing at the line on 11 of 14 laps"** when the
    laps' dropouts are gaps inside them, not at the line.
  - **With no best lap, File ▸ Export overlay video… warns that the timing is provisional** and the
    clip will carry a PROVISIONAL mark, on a verified start line; the lap card and lap strip say
    "no verified lap". Seen only in a forced state with every lap off the line.
  - **The lap strip's legend truncates** "quicker, GPS dropout or left the line (not …" when
    quicker ⚠ laps of two kinds share a line.
- **Open for the owner** (new, most important first).
  - **Sector splits and the ideal lap can move by about ±46 ms when a fix is missing near a
    sector line**, with nothing flagged: the new rule looks only at the start/finish crossings.
  - **The bests fallback still crowns a dropout-only ⚠ lap when every lap is flagged** (in the
    session only; the PB is refused), and the lap card shows it as "BEST LAP" with no ⚠.
  - **The time-centred smoother's re-cut**, which would fix the values instead of flagging them.
  - **A dropout shorter than 0.35 s in the last 0.7 s before the line counts as a whole trace** for
    the off-line rule.
  - **A ⚠ lap whose only hole sits just past its finish has its mark under the neighbouring lap.**
  - **The ghost's reason says a lap with one fix missing at its line has a "place on track [that]
    is a guess".**
  - **The report's "Not counted" cell wraps "gps-dropout" at its hyphen.**
  - **DATA TRUST's Timing row can read "0% of fixes inside your laps rejected — GPS fixes missing
    at the line on 8 of 14 laps".**
  - **The lap card and the lap strip stamp "estimated timing (est)"** on a true-clock session that
    is low by the lap vote, as they already did for a low share.
  - **laps.csv has no key row for `flag`.**
  - **A ⚠ lap's corner-pass clip is untagged.**
  - **An off-line lap has no Quality code** in the report or laps.csv.
  - **The burned stamp says "% of fixes rejected"** for the share inside the laps.
  - **The export box's header says "couldn't finish" when the render never started.**
  - **A hole is judged against the trace's median period**, so a recording whose rate changes
    mid-way would misread its steps.
- **Open for the owner** (carried from section 27, re-checked against 0.25.0's changes): no
  "include this lap" override for a ⚠ lap; a no-majority session flags nothing; renamed chapter
  files are treated as separate recordings; legacy GOPR/GP chapters are named but not chained; the
  DATA TRUST clock-drift figure on a very short recording is fit noise; the map's gap-fill can
  borrow from an out-of-bests lap; Coaching's lap account counts only dropouts; an explicitly
  chosen out-of-bests best lap is exempt from the race rule; with a lap boundary within one fix
  of a chapter join, only the lap after it is flagged; and section 27's carried lists stand as
  written there.

## 29. Recorded at the 0.26.0 release, 2026-11-27

- **v0.26.0 is a minor release**: 1 pull request, #715, Wave 23 of the campaign section 8
  records, its theme "a missing GPS fix no longer moves your lap".
  - #715: the load smoother is time-aware. A fix whose 13-fix window holds a missing fix, or is
    cut by a gap over 1 s inside the trace, takes the value of a straight line fitted in time
    through the fixes within ±6.5 periods of it; every other fix keeps the old value. The
    dropout ⚠ at the line now needs two or more fixes missing in a row within 3 periods of a
    crossing, or the trace starting or ending within 7 fixes of one. `EDGE_GUARD_FIXES` goes
    from 14 to 8. The synthetic golden baseline was re-cut (reviewed: no lap-time leaf moved),
    `corner_model.IDEAL_VERSION` goes from 1 to 2, and refusal sections 24, 27, 28 and 30 to 34
    had their figures re-run (no verdict changed).
- **The owner's ruling for this wave**: fix the smoother itself and re-cut the golden baseline,
  rather than flag the laps it moves (section 28 deferred exactly that re-cut).
- **What was decided for him**, each open to his overrule and each reversible:
  - **A local straight-line fit, chosen by measurement** over the symmetric-pair boxcar and the
    time-window boxcar. Over the synthetic matrix (10 laps × 5 seeds, 10 and 18 Hz, against the
    generator's true crossings), the largest move of a lap with no interior gap at native noise
    was 3.8 ms with 1–10 % of fixes rejected (pairs 7.4, time window 132.8, the old boxcar 83.8)
    and 20.9 ms beside holes of 0.3–1.5 s (33.1, 300.7 and 305.2), with no false-fast lap; at 3×
    and 6× noise it had the lowest maximum in every family.
  - **Bit-identity on a recording with no missing fix is a hard constraint.** Every fix away from
    a hole is computed by the very same operations as before; the bundled sample clips and the
    real-recording golden dump are identical (EQUIVALENT, max |Δ| = 0). For that reason the
    trace's own first and last fixes keep the old one-sided average, and a lap whose trace starts
    or ends within 7 fixes of its crossing still wears the ⚠ (such laps moved by up to a third of
    a second).
  - **The dropout ⚠ at the line is re-scoped** to two or more fixes missing in a row within 3
    periods of a crossing, the size and reach set by a sweep on the matrix: with no hole rule,
    laps with a hole right at the line read up to 20.9 ms off at native noise (48 ms at 3×,
    111 ms at 6×). Every unflagged lap is now within 4.5 ms of its clean-trace time at native
    noise (14.5 ms at 3×, 28 ms at 6×). At 1, 2, 5 and 10 % rejected at random, 0, 0, 1 and 27 %
    of laps wear the ⚠ (37, 50, 78 and 99 % in 0.25.0), and 0, 0, 0 and 2 of 10 sessions read low
    by the lap vote (2, 4, 8 and 10).
  - **The GPS-quality guard band narrows from 14 fixes to 8** (1.4 s to 0.8 s at 10 Hz): rejected
    fixes from the start of the recording ending 0.35–0.75 s before the first crossing moved that
    lap by up to +308 ms, a trace end the fit does not reach; from 0.8 s the lap was exact. The
    1.24 s lock case section 28 named is now judged over the laps.
  - **The two demo conclusions that moved are accepted as corrections toward the truth.** The
    demo's quickest pass through corner 2 is lap 7 (2.6230 s, also the true quickest), where
    lap 11 read quickest only because a missing fix sat inside its pass, 50 ms quick of its truth; and the
    report's ideal-lap gap reads 0.30 s, not 0.32 (the demo's ideal lap 44.6315 → 44.6505 s, 19 ms
    closer to the truth of its own partition and still 29 ms under it).
  - **`IDEAL_VERSION` goes to 2**, so every Library row written before 0.26.0 shows its ideal lap
    muted, with the hover "Ideal lap measured by an older Pacer — re-open the recording to update
    it", until that recording is re-opened. Nothing is deleted or rewritten, and the best lap and
    the PB do not read the stamp. A stored row records nothing about holes, so no row could be
    declared unchanged; a recording with no missing fix re-measures the same ideal on re-opening.
  - **Removing the bias does not bring every single pass closer to the truth**, and the public
    text says so: of the four moved demo cells three are closer and one seeded pass (lap 11's,
    corner 2, on `DEMO_SEED+6`) went from 18 to 37 ms off, its own GPS noise now unmasked. The evidence for
    the fit is the matrix, not one pass.
- **Resolved from section 28**: the time-centred smoother's re-cut (#715); a missing fix near a
  sector line moving the splits by about ±46 ms, in its smoother part (on the QA's 14-lap
  synthetic recording, unflagged laps' splits moved by at most 2.3 ms at 2 % rejected and 4.4 ms
  at 5 %, where 0.25.0's moved by 65 and 74 ms; the distance-mapped part stays open, below).
- **Process.** The release QA drove the merged tree in the real window, offscreen and jailed, at
  1440×900 with the theme applied, on synthetic recordings only, and loaded each case through
  the real loader of both 0.26.0 and v0.25.0's studio/: the pinned demo (rendered locally,
  byte-identical to the published asset); a 14-lap two-chapter recording with 1, 2, 5 and 10 %
  of fixes rejected at random, one and two fixes missing before three crossings, the trace
  starting or ending 0.5 and 1.0 s from a crossing, a 1.5 s gap ending 0.5 and 0.15 s before a
  crossing, a 0.3 s hole ending 0.3 s before one, a 0.6 s hole mid-lap, every fix rejected, the
  infield cut with holes at all crossings but the cut lap's neighbours and at every crossing,
  and a three-chapter recording with its middle chapter missing and with line holes; a 63-minute
  recording with 5 % rejected; and a Library holding two rows written by v0.25.0's studio/. On
  the demo the Laps tab, Stats (IDEAL LAP 0:44.650, 0.30 s on the table), DATA TRUST, the
  debrief, the report, the lap card, the lap strip and laps.csv read 14 laps, best lap 13 at
  0:44.950, no ⚠ and a clean verdict, and no surface names lap 11 for corner 2, 44.63 or 0.32 s. With
  scattered rejections every unflagged lap stayed within 4.0 ms of the clean trace and the best
  lap was the clean one (0.25.0 flagged 8 of 14 laps at 2 % and read low); one fix before each of
  three crossings flags nothing (0.25.0: six laps), two fixes flag the two laps sharing each
  crossing; the cut lap reads off the line (28.6 m) and the best is lap 12, a lap with no ⚠, as
  in 0.25.0. The v1 Library rows were listed with their ideal muted and the hover, the best-lap
  chart and the track's best unaffected; re-opening each stamped it 2 and unmuted it, and the
  row 0.25.0 had marked degraded (8 of 14 laps ⚠ at 2 % rejected) became a trusted row with lap
  13 best. On the 63-minute recording the load took 2.0 s with 5 % rejected against 1.6 s in
  0.25.0 (1.3 s and 1.2 s clean), 3 laps wore the ⚠ (0.25.0: 65 of 83, low), and moving the
  start line or adding a sector line ran the smoother no times.
- **The media.** `hero.png` (and `og.png`, cut from it), `map.png`, `debrief.png`, `quickest.png`
  and `report.png` were re-captured on the pinned synthetic demo at 0.26.0 and changed, each
  because the demo's two missing fixes are now smoothed in time: the hero's and the quickest
  shot's Δideal reads +0.04 s where it read +0.05 (the README and landing-page alt text of the
  hero now say +0.04), the quickest shot's corner-2 row names lap 7 with 11 more laps level, the
  debrief's and the report's corner-2 row read "2 of 14 laps" and "middle half spans 0.03 s" where
  they read 3 and 0.04, the report's lap card reads +0.30 s to the ideal lap, and the map's line
  moved by under a pixel in 729 pixels. The same shots rendered from v0.25.0's studio/ in the
  same environment reproduce the committed `debrief.png`, `lapstrip.png`, `map.png` and
  `quickest.png` exactly. `accuracy.png`, `moments.png` and `lapstrip.png` are byte-identical
  (one `lapstrip.png` capture came out different in its "median" and "best" labels, 442 pixels,
  the known flicker, and a second reproduced the committed file). The waivers of
  `data-trust.png`, `ideal-lap.png`, `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are
  renewed: a demo render of the data-trust shot differs in 89 pixels of its g-g scatter with
  every row's words unchanged; the ideal-lap shot's demo render moved (0:44.631 → 0:44.650,
  0.32 → 0.30 s, 9 → 8 donor laps), and whether the published recording has a missing fix was
  not measured here; no export code changed.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. The full gate, the soak and the smoke run on the release branch, not in the
  QA pass. The Library's "Use as reference" was not driven; it reads no ideal-lap stamp.
- **Found in this release's QA, not fixed** (nothing that would hold the release).
  - **A selected Library row's muted ideal lap is drawn in the selection's full colour**, so the
    muting shows only on rows that are not selected; the hover still says it.
  - **Code comments still define `DROPOUT_AT_LINE` as "a fix missing beside its line"**
    (`session.py`, `marks.py`); it now takes two in a row.
  - **#715's media check named `debrief.png`, `quickest.png`, `hero.png` and `map.png`
    identical**; rendered here they changed, and they are re-captured above.
- **Open for the owner** (new, most important first).
  - **Sector splits still move by up to ~45 ms near a hole** at native noise in the matrix, with
    lap times within 4 ms: sector boundaries are mapped by distance, and a missing fix changes the
    cumulative distance.
  - **A hole longer than 0.40 s re-anchors the GPS9 clock** (`load.GPS9_MAX_DT_S`), so absolute
    times after it shift by tens of ms: the lap holding it is flagged, but video sync moves.
  - **One hole flags the lap finishing at a line but not the one starting there** when it ends
    0.3 s before the line.
  - **Holes move the auto-fitted start line by metres** (about 0.28 s up the straight on the
    synthetic cut-lap recording).
  - **The median fix period is one figure for the whole trace**, so a recording whose rate
    changes mid-way would misread its steps (section 28's item, carried).
  - **The smoother costs about 0.5 s** on a 70-minute recording with 5 % of fixes rejected.
- **Open for the owner** (carried from section 28, re-checked against 0.26.0's change): the bests
  fallback still crowns a dropout-only ⚠ lap when every lap is flagged, and the lap card shows
  it as "BEST LAP" with no ⚠; a dropout shorter than 0.35 s in the last 0.7 s before the line
  counts as a whole trace for the off-line rule; a ⚠ lap whose only hole sits just past its
  finish has its mark under the neighbouring lap; the ghost's reason says a lap with fixes
  missing at its line has a "place on track [that] is a guess"; the report's "Not counted" cell
  wraps "gps-dropout" at its hyphen; DATA TRUST's Timing row can read "0% of fixes inside your
  laps rejected — GPS fixes missing at the line on 13 of 14 laps"; the lap card and the lap
  strip stamp "estimated timing (est)" on a true-clock session that is low by the lap vote;
  laps.csv has no key row for `flag`; a ⚠ lap's corner-pass clip is untagged; an off-line lap
  has no Quality code; the burned stamp says "% of fixes rejected" for the share inside the
  laps; the export box's header says "couldn't finish" when the render never started; a cut lap
  is still the best when fewer than four laps have a whole trace; the lap-vote sentence says
  "at the line" when the laps' dropouts are gaps inside them; with no best lap the overlay
  export warns of provisional timing on a verified line; the lap strip's legend truncates when
  quicker ⚠ laps of two kinds share a line; and section 28's carried lists stand as written
  there.

## 30. Recorded at the 0.27.0 release, 2026-11-27

- **v0.27.0 is a minor release**: 9 pull requests, #717 to #725, Wave 24 of the campaign section 8
  records, its theme "your Library catches up by itself — when you ask".
  - #720: File ▸ Library… shows "N ideal laps were measured by an older Pacer." with **Update**
    when rows carry an older `IDEAL_VERSION` and all their files are on this Mac. Update
    re-measures those rows one at a time on a worker (`workers.RemeasureWorker`): chapter order,
    `Session.load`, the sidecar's saved lines READ only, `Session.library_entry`, then
    `library.remeasure_and_save` (one lock round the read and the write, and only while the row is
    still there and the measurement keys to it). The finish line counts what moved beyond the
    ideal and names it in its hover. `workers.start_load` is now the one door for the GUI-thread
    `gc.collect()` before a loading worker starts.
  - #717: the lap vote's sentence says where the laps lost their fixes — at the line, inside the
    laps, or both ("GPS dropped out in 14 of 14 laps, at the line on 9 of them") — and the PB
    refusal, the banner, DATA TRUST, the report and the burned stamp read the same words; DATA
    TRUST's Timing row joins a clean share and the vote's cost with ", but"; a dropout mark's
    hover is no longer doubled; the ghost's refusal names the lap's own kind of hole.
  - #718: a stale ideal stays muted on the selected Library row (`C.text_dim`, 4.80:1 on the
    selection); the lap card marks a ⚠ best lap (every lap flagged) with "⚠ GPS dropout — not
    counted in your bests".
  - #721: the report's flag cell does not wrap (`td.flag { white-space: nowrap; }`); the lap
    strip's legend gives each kind of quicker ⚠ lap its own line.
  - #719: refusal section 42, re-timing or flagging sector splits near a missing fix, with its
    probe. #722: a docs truth pass. #723: an unbuilt agent worktree gets clear reds (the bindings
    fallback, `tests/_samples.py`, a narrowed ghost-test mock, the env's `bin/` on PATH, a named
    free-space skip in a sandbox). #724: the modal watchdog in every Qt test. #725:
    `studio/dev/tests_for.py`.
- **The coordinator's rulings for this wave**, each open to the owner's overrule and each
  reversible:
  - **The Library Update is button-only and one recording at a time**, never automatic, and it
    mirrors a manual re-open: it writes each row exactly as re-opening that recording would, and
    nothing else. It raises no PB card; it names every change instead (a best lap, a lap count or
    a trust tag that moved, a row it could not measure, and "your <track> best is now …" when a
    track's best moved).
  - **Sector splits near a missing fix: refused** (refusal section 42). A split is already timed at
    the geometric crossing, exactly as a lap's own crossings are; what still moves it near a hole
    is the smoothed trace at the line, a symmetric noise redraw (148 splits quicker by over 10 ms
    and 134 slower in the matrix), and the de-drift frame, which is common to the column. The
    worst added σ keeps the published 0.15 s step.
  - **A silent skip-that-passes for a missing sample clip is a false green**: a test that needs
    the gpmf-parser samples fails fast, by name, when the submodule is empty (CI always has it).
  - **A dialog left open in a test fails in 20 s by name** (`PACER_MODAL_WATCHDOG_S`), instead of
    sitting to the CTest timeout.
  - **The docs say what is true at the release**: footage, VideoToolbox in CI, timings and
    `PYTHONPATH` (#722).
- **Process.** The release QA drove the merged tree offscreen and jailed, at 1440×900 with the
  theme applied, on synthetic recordings only. The Library Update ran end to end on a jailed
  Library whose rows v0.25.0's own `studio/` wrote (its `Session.library_entry`, `keyed` and
  `upsert`, `IDEAL_VERSION` 1), covering a clean recording, one with 2 % of fixes rejected in the
  file, a three-chapter one, a chapter subset, a recording missing its first chapter, a recording
  whose files left the Mac, a path now holding another outing, a wet session record, a 1 s gap in
  laps that 0.25.0 marked estimated, and the track renamed in every store; a second jail was
  re-opened row by row through the window's own load as the control. The line read "8 ideal laps
  were measured by an older Pacer." (the gone recording in its hover) and finished "7 updated · 1
  best lap changed · 1 could not be measured" (the other outing, "the file at that path is now a
  different recording"); every updated row equalled the control's byte for byte, the renamed track
  and the wet record held, the open session, its view, Open Recent and the PB card were untouched,
  and the only file written was `library.json`. Cancel mid-run, closing the Library, closing the
  window, Update then Cancel then Update again, Open and Use as reference during a run each left
  the store valid, every row either untouched or equal to the full run's, and nothing written
  beside the recordings. With the gone row forgotten the finish line added "your Synth Ring GP
  best is now 0:44.903". On rejected-fix cases (a 1 s gap inside every lap, two fixes before every
  crossing, both, 10 % scattered, a 0.33 s hole inside every lap) the banner, the chip, DATA TRUST,
  the report, the burned stamp and the Library row agreed, and nothing said "missing at the line"
  of a gap inside the laps. The demo read 14 laps, best lap 13 at 0:44.950, IDEAL LAP 0:44.650,
  0.30 s, nothing flagged, and a clean verdict. The 14 modal-driving test files ran twice each, two
  at a time, as registrations: none tripped the watchdog.
- **The media.** Every demo still was re-captured at 0.27.0 and came out byte-identical to the
  committed file: `hero.png`, `og.png`, `map.png`, `debrief.png`, `quickest.png`, `report.png`,
  `moments.png`, `accuracy.png` and `lapstrip.png` (one `lapstrip.png` capture differed in its
  "median" and "best" labels, 442 pixels, the known flicker, and a second reproduced the committed
  file). The waivers of `data-trust.png`, `ideal-lap.png`, `overlay.jpg`, `best-lap.jpg` and
  `best-lap.mp4` are renewed: demo renders of the data-trust and ideal-lap shots, and a best-lap
  Classic export of the demo, are byte-identical from v0.26.0's `studio/` and from 0.27.0.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. The full gate, the soak and the smoke run on the release branch, not in the
  QA pass.
- **Found in this release's QA, not fixed** (nothing that would hold the release).
  - **A row whose path now holds a different recording is offered again on every Library open**:
    Update fails it ("the file at that path is now a different recording") and leaves it as it was,
    so the line reads "1 ideal lap was measured by an older Pacer." for good.
  - **The Library's muted ideal cells un-mute all at once when the run ends**, not row by row, and
    the table shows the stored best laps until then.
  - **With every lap flagged, the export ghost's reason for each lap is "cannot be raced against
    your best lap"**, not the lap's own kind of hole.
  - **`tests/test_export_video.py`, `tests/test_session_log.py` and
    `studio/dev/golden_session_dump.py` still advise `PYTHONPATH=bindings/pacer`**, which
    tests/README now names as the cause of `No module named 'pacer._pacer'` in an unbuilt worktree.
- **Resolved from section 29**: a selected row's muted ideal lap; the code comments defining
  `DROPOUT_AT_LINE` as one missing fix; the lap card's "BEST LAP" with no ⚠ for a fallback best;
  the ghost's "place on track is a guess" for a hole at the line; the report's "Not counted" cell
  wrapping; DATA TRUST's Timing row "0% … rejected — GPS fixes missing at the line"; the lap-vote
  sentence saying "at the line" of gaps inside the laps; the doubled dropout-mark hover; the lap
  strip's legend truncating with quicker ⚠ laps of two kinds; and sector splits moving near a
  hole, refused with its reasons (section 42).
- **Open for the owner** (new, most important first).
  - **On an 18 Hz camera a 5-fix hole (0.33 s) sits under the 0.35 s dropout threshold**, so it
    wears neither the in-lap nor the line ⚠, and moved a hairpin split by up to 56 ms in the probe;
    at 10 Hz the same hole is flagged.
  - **The lap strip's headline has no ⚠ for an all-⚠ best** ("★ lap 10" over a fallback lap);
    File ▸ Export does not offer the strip for such a session (fewer than two clean laps), so it is
    drawn only when called directly.
  - **The reference-recording load still starts its worker without `workers.start_load`'s
    GUI-thread GC guard** (`StudioWindow._start_reference_worker`).
  - **Update waits while the main window's own load runs**, so a run started beside a long load
    sits on "Updating 1 of N…" until that load ends.
  - **`tests/_stale.py` still says the working recordings are all here**; one of its four folders
    was on the dev Mac on 2026-11-27.
  - **`tests_for.py`'s timings come from a stale CTest record** (the owner's checkout's was last
    written 2026-11-16), printed as a floor.
- **Open for the owner** (carried from section 29, re-checked against 0.27.0's changes): a hole
  longer than 0.40 s re-anchors the GPS9 clock; one hole flags the lap finishing at a line but not
  the one starting there when it ends 0.3 s before the line; holes move the auto-fitted start line
  by metres; the median fix period is one figure for the whole trace; the smoother costs about
  0.5 s on a 70-minute recording with 5 % rejected; the bests fallback still crowns a dropout-only
  ⚠ lap when every lap is flagged (the lap card now says so); a dropout shorter than 0.35 s in the
  last 0.7 s before the line counts as a whole trace for the off-line rule; a ⚠ lap whose only
  hole sits just past its finish has its mark under the neighbouring lap; the lap card and the lap
  strip stamp "estimated timing (est)" on a true-clock session that is low by the lap vote;
  laps.csv has no key row for `flag`; a ⚠ lap's corner-pass clip is untagged; an off-line lap has
  no Quality code; the burned stamp says "% of fixes rejected" for the share inside the laps; the
  export box's header says "couldn't finish" when the render never started; a cut lap is still the
  best when fewer than four laps have a whole trace; with no best lap the overlay export warns of
  provisional timing on a verified line; and section 28's carried lists stand as written there.

## 31. Recorded at the 0.28.0 release, 2026-11-27

- **v0.28.0 is a minor release**: 5 pull requests, #727 to #731, Wave 25 of the campaign section 8
  records, its theme "the pages say what the pictures are".
  - #727: File ▸ Library… ▸ Update no longer offers a row whose path now holds a different
    recording. The row keys on its first kept GPS fix's clock, which only a read of the recording
    gives, so the window's `IdealUpdater` remembers a `library.REMEASURE_OTHER` failure against the
    files' (real path, size, mtime) for the window's life; the dialog asks `another_recording(row)`
    and names such a row in the line's hover with that reason, as it names a recording not on this
    Mac. Files changed at the path make the row offered again. Only that failure is remembered: a
    row that "could not be measured" keeps the per-dialog rule. `IdealUpdater.row_written` redraws
    each row the moment it is written, so the Ideal cells un-mute one at a time.
  - #729: the lap strip's BEST LAP row carries the lap card's cue when the best lap is itself a ⚠
    lap (`LapStripData.best_warning`, the words of `data_quality.not_counted_line`), in caveat
    amber, clear of the median's label; `StudioWindow._start_reference_worker` starts its worker
    through `workers.start_load`, the GUI-thread `gc.collect()` every loading worker gets.
  - #728: the public pages read true against `docs/media/CAPTURED.json`: the landing footer and the
    og/twitter alts no longer call demo stills real footage; each real-footage still names its
    recording, says "captured at v<version>" and what today's app shows differently; README's merge
    gate matches CI; the 0.07 s step links to its definition in ACCURACY.md; "measured and refused"
    is in both openings; ENGINEERING.md gains "How the November work was run".
    `tests/test_landing_page.py` ties every image's alt and caption to its record and every
    `<doc>.md#fragment` link to a heading or an id.
  - #730: refusal section 43, the in-lap dropout rule counted in fix periods, with its probe
    (`studio/dev/probes/dropout_in_periods.py`). #731: `studio/dev/golden_session_dump.py`,
    `tests/test_export_video.py` and `tests/test_session_log.py` advise `pixi run build` instead
    of `PYTHONPATH=bindings/pacer`, and `tests/test_golden_hermetic.py` plants a namespace-only
    `pacer` that the dump's preflight must refuse, blaming the environment.
- **The coordinator's rulings for this wave**, each open to the owner's overrule and each
  reversible:
  - **The in-lap dropout rule stays in seconds** (refusal section 43). Its 0.35 s was a
    map-drawing threshold that assumed 10 Hz; what moves splits is the loader's time-based
    clock-run break at 0.40 s, which 0.35 s already flags at both fix rates. A rule of 3.5 fix
    periods would flag six times as many 18 Hz laps (12 of 160 laps at 5 % rejected, against 2),
    for errors inside the published steps.
  - **A Library row whose file was replaced is remembered for the window's life, not on disk**:
    after a relaunch the row is tried once more, fails once, and is then named in the hover.
  - **The public pages state each real-footage still's capture version instead of re-capturing
    it**: the recording is not on the build machine.
  - **"Measured and refused" moved into both openings**, README's and the landing page's, and
    ENGINEERING.md was brought up to November.
- **Process.** The release QA drove the merged tree offscreen and jailed, at 1440×900 with the
  theme applied, on synthetic recordings only. The Library Update ran on a jailed Library whose
  rows v0.25.0's own `studio/` wrote, with every recording folder read-only for the whole run, and
  a row added whose file is not a recording. In one window the Library was opened five times: the
  first Update failed the other outing by name and the unreadable file as could not be measured;
  the second open left the other outing out and named it in the hover, the store byte-identical to
  the first run's; files of the other outing copied over it again made it offered and failed
  again; the original files copied back made it offered and updated. The same run with the table
  sorted by Ideal lap, by Best lap (descending, with the conditions filter hiding the wet row) and
  with a search hiding one row kept the selection and the filter at every row written. Forget and
  Clear library during a run resurrected no row. A reference recording loaded from Coaching ▸ Load
  reference recording…, from the Library's Use as reference, through a second pick that cancelled
  the first mid-load (the second won), and with the window closed mid-load (closed in 0.014 s, no
  worker left, no box). The lap strip of a session with every lap ⚠ drew "⚠ GPS dropout — not
  counted in your bests" on its BEST LAP row with nothing overlapping. The landing page was
  rendered by QtWebEngine at 1280 and 390 px wide. A false alt planted on `map.png` failed the
  landing-page guard by name. The demo read 14 laps, best lap 13 at 0:44.950, IDEAL LAP 0:44.650,
  0.30 s, its second corner quickest on lap 7, nothing flagged.
- **The media.** Every demo still was re-captured at 0.28.0 and came out byte-identical to the
  committed file: `hero.png`, `og.png`, `map.png`, `debrief.png`, `quickest.png`, `report.png`,
  `moments.png`, `accuracy.png` and `lapstrip.png` (one `lapstrip.png` capture differed in the
  same 442 pixels as at 0.27.0, the known flicker, and a second reproduced the committed file).
  The waivers of `data-trust.png`, `ideal-lap.png`, `overlay.jpg`, `best-lap.jpg` and
  `best-lap.mp4` are renewed, their captions' capture versions unchanged: demo renders of the
  data-trust and ideal-lap shots are byte-identical to 0.27.0's. A best-lap Classic export of the
  demo reproduces 0.27.0's digests in the same software-decode world; with VideoToolbox available
  it gives other digests, which v0.27.0's own `studio/` reproduces, so they come from the machine's
  encoder path, not from the code.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. The full gate, the soak and the smoke run on the release branch, not in the
  QA pass.
- **Found in this release's QA, not fixed** (nothing that would hold the release).
  - **With only the other outing's row left, nothing in the Library names it**: no row is offered,
    so the Update line and its hover are hidden, and the row's muted Ideal cell says "re-open the
    recording to update it", which would open the other outing.
  - **When an Update run ends, the table re-sorts by date, newest first, and the selection moves
    to the first row**: a sort by Best or Ideal lap and the selected row are lost (the filter is
    kept). During the run a table sorted by Ideal lap moves each row as its ideal changes; the
    selection follows it.
  - **A row forgotten during a run is counted as "could not be measured"**, and a Clear library
    during a run leaves "2 updated · 1 best lap changed · 6 could not be measured" over an empty
    table (the hover says each was "forgotten or replaced meanwhile").
  - **A row whose file is not a readable recording is offered on every Library open**, as the rule
    for failures that may be transient says.
  - **The lap strip's ⚠ best cue is drawn by no user route**: a session whose best is a ⚠ lap has
    no clean lap, so File ▸ Export greys the strip and the report leaves it out.
- **Found in this release's QA, and fixed before the tag**: ENGINEERING.md said the November work
  made "one deliberate golden re-cut"; sections 13, 25 and 29 record three reviewed re-cuts (#587,
  #676, #715), and it now names all three. Its count of the late waves' refusals now includes
  section 43.
- **Resolved from section 30**: a row whose path holds a different recording offered on every
  Library open; the Ideal cells un-muting all at once at the end of a run; the lap strip's
  headline with no ⚠ for an all-⚠ best; the reference load starting without the GC guard; the
  stale `PYTHONPATH=bindings/pacer` advice (#731); and the 18 Hz 5-fix hole under the 0.35 s
  threshold, refused with its reasons (section 43).
- **Open for the owner** (new, most important first).
  - **A brake point can move by several metres from a hole of two fixes at either rate**, which no
    rule that spares single and double missing fixes can catch (section 43).
  - **The video-export worker still starts without the shared GC guard**, and `start_load`'s
    docstring says export collects for itself, which only the HTML report does.
  - **The stuck-row memory is not persisted**: after a relaunch the row is tried once more.
  - **Re-capturing the four real-footage stills** (captured at 0.2.0 to 0.6.0, 21 to 25 releases
    old) needs the owner's recordings.
  - **Whether Coaching should rank a corner whose time lost is under 0.07 s** stays the owner's
    call: the published debrief still shows two in red.
- **Open for the owner** (carried from section 30, re-checked against 0.28.0's changes): the
  export ghost's reason for every lap of an all-⚠ session is "cannot be raced against your best
  lap"; Update waits while the main window's own load runs; `tests/_stale.py` still says
  the working recordings are all here; `tests_for.py`'s timings come from a stale CTest record; and
  section 30's carried list stands as written there.

## 32. Recorded at the 0.29.0 release, 2026-11-27

- **v0.29.0 is a minor release**: 8 pull requests, #733 to #740, Wave 26 of the campaign section 8
  records, its theme "every cue without the mouse or the hue", plus the release pull request's QA
  fixes (#741).
  - #733: File ▸ Library… ▸ Update keeps the sort, the selected row and the scroll when it ends;
    Forget, Clear library and Restore stop a running Update first, and its line counts only the
    rows still there ("Stopped: 1 updated · 1 left"; no line over an empty library); a row whose
    file is now another recording says so in its own Ideal-cell hover.
  - #734: the video-export and demo workers start through `workers.start_worker`, the shared GC
    guard every loading worker gets.
  - #735: ← / → step the video on the first press from the Laps, Coaching, Marks and Stats tables
    (`widgets.pass_step_arrows`), and the Laps keyboard cursor follows the lap on screen.
  - #736: a Corners ▸ Lap N Δ gap past its step is bold as well as coloured.
  - #737: the GPS strip under the scrubber draws poor seconds hatched and moderate ones at half
    height; good stays the full bar.
  - #738: File ▸ Library…'s default button is Open, Tab leaves its table, the Notes box gives Tab
    back, and no destructive button (Delete record, Delete…, Restore…, Clear library) takes Return.
  - #739: a button reached with Tab or ⇧Tab takes Space / Return / Enter (`widgets.KeyboardPress`),
    and any mouse press drops it; ⌘K and the ? card list eleven "Controls" commands; ⌘L re-checks
    its gate when pressed; no table keeps Tab.
  - #740: Coaching ranks a corner only past the 0.07 s timing step, with a golden re-cut of 144
    coaching leaves (no timing leaf moved) and a new phase, `gopro_habit`.
- **The coordinator's ruling on Coaching.** Section 31 left to the owner whether Coaching should
  rank a corner whose time lost is under 0.07 s. Asked, he replied "continue and decide yourself",
  and the coordinator ruled: **Coaching ranks a corner only when its time lost clears the 0.07 s
  step**; a level corner is listed muted with its reason and is never put on the focus list. The
  synthetic sweep #740 measured: before the rule, 156 of 375 focus corners (42 %) truly lost under
  0.03 s; after it, 1 of the 102 it names. It drops 10 of the 92 truly lossy corners (11 %), and a
  corner planted 0.10 or 0.20 s slower is never dropped (40 of 40 kept).
  *Corrected 2026-11-28 (wave 27, cool/coaching-reach-within-the-step): the 40 of 40 counted only
  planted corners the reach gate had already ranked. On that PR's grid (72 days per plant) the
  level rule kept 46 of 46 planted 0.20 s corners and 40 of 45 planted 0.10 s ones, but the reach
  gate held the planted corner back on 26 of 72 days at 0.20 s and 27 of 72 at 0.10 s; the 0.30.0
  release section records it.* **The cost, plainly**: a
  real habit worth under the step goes unranked, and on habit-free synthetic days over half the
  sessions rank nothing, so their first open shows no debrief and no focus list. Open to the owner's
  overrule, and reversible (one threshold, one golden re-cut).
- **Defaults applied this wave**, each reversible:
  - a button answers Space / Return / Enter only when it was reached with Tab or ⇧Tab; any mouse
    press drops it, and everywhere else Space plays and pauses (#739);
  - Return in File ▸ Library… opens the selected recording, and never offers to clear it (#738);
  - Forget, Clear library and Restore stop a running Update (#733);
  - a Corners gap past its step is bold, with no ▲/▼: the grid has no width budget for a prefix
    (#736);
  - the GPS strip's verdicts carry a shape: poor hatched, moderate half height (#737);
  - no hue changed anywhere this wave; the burned export Δ's plate was measured and refused
    (refusal section 44).
- **Process.** The release QA drove the merged tree offscreen and jailed, at 1440×900 with the
  theme applied, on synthetic recordings only, with real QTest key and mouse events: the Coaching
  page of the demo (one ranked corner, after a three-habit session set a three-corner focus list)
  and of the habit-free demo circuit (nothing ranked): a Tab walk reached every visible control on
  the page and left the table; Space played with the table focused and pressed a Tab-reached Jump
  (once, no play), and played again after a map click; ← / → stepped from the table; the chip,
  Mark both dry and "Replace with 1 Jun's top corner (C1)" all ran from the keyboard; all 11 ⌘K
  "Controls" rows were listed (Ideal lap greyed with its reason) and Next slow lap ran in both
  sessions. In the Library: ⌘L opened it on a first-ever session's first load with no menu opened;
  Tab order ran search, filters, Update, table, chart, then the buttons, Open the default; Return
  in a search that left one row opened it; an Update was started from the keyboard and stopped by
  Forget ("Stopped: 1 updated · 1 left"), Clear library (no line) and its own Cancel ("Stopped: 3
  left"), and Restore after a run put the plain count back; Return on each confirmation answered
  No, ⇧Tab then Space answered Yes; sorted by Ideal lap, an Update kept the sort, the row and the
  scroll. The GPS strip of the demo drew its 8 poor seconds hatched and its 7 moderate ones at half
  height, each hover naming its class. The share card, lap-strip card, Stats ▸ CORNERS BY LAP and
  HTML report of both sessions held no "top 3", no cut line, no wrong plural. A best-lap Classic
  export of the demo through the real File ▸ Export flow from v0.28.0's `studio/` and from 0.29.0
  is byte-identical (9e6f987e…). First opens: the demo lands on its debrief with C1 promoted; the
  habit-free circuit opens on the Laps grid with its personal-best card, "no corner stands out".
- **Corners and Coaching on the same corner.** They measure different things: Corners ▸ Lap N is
  one lap against the best lap, Coaching the median over the clean laps. On the demo, C2 is bold
  red "+0.07" on lap 5's Corners page while Coaching calls C2 "level with your best lap here — the
  0.04 s is within timing precision"; C4 is bold "+0.07" on laps 1 and 9, C7 "+0.08" on lap 5 and
  "+0.07" on lap 13, and Coaching lists neither on its page (both level, +0.03 s). The Corners Δ
  header says "Δ vs the best lap's same corner", Coaching's headline "(median of 14 clean laps)";
  the level row's own sentence does not say "typical pass", which is where a reader could take the
  two as contradicting.
- **The media.** Re-captured at 0.29.0 from the pinned demo: `debrief.png` and `report.png` changed
  (#740: one ranked corner), `hero.png`, `og.png` and `quickest.png` changed in the GPS strip only
  (#737: 64 px, the hatched poor seconds); `map.png`, `moments.png`, `accuracy.png` and
  `lapstrip.png` are byte-identical (one `lapstrip.png` capture differed in the known 442 pixels, a
  second reproduced the committed file). The alts of the debrief (README, FIRST_LAP) and the report
  (landing page) describe the new pictures. The waivers of `data-trust.png`, `ideal-lap.png`,
  `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed, their captions' capture versions
  unchanged: demo renders of the data-trust and ideal-lap shots are byte-identical to v0.28.0's.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. The full gate, the soak and the smoke run on the release branch's CI, not in the
  QA pass. Full Keyboard Access on a real Mac was not checked by any lane (offscreen style only).
- **Found in this release's QA, and fixed before the tag** (#741): with nothing ranked, Coaching's
  note said every corner is listed with its reason, while a corner losing under 0.005 s is never a
  row (the habit-free circuit lists 5 of 7); and the demo's debrief read "from 1 Jun's top corners"
  for its one ranked corner.
- **Found in this release's QA, not fixed** (nothing that would hold the release).
  - **Forget this recording has no keyboard route on a Mac**: it lives only in the Library table's
    right-click menu.
  - **Coaching's level row does not say it is the typical pass** that is level (above).
- **Resolved from section 31**: whether Coaching ranks under the step (the ruling above); the
  video-export worker's GC guard (#734); the table re-sorting at the end of an Update, a forgotten
  row counted as could not be measured, and a Clear leaving a line over an empty table (#733); the
  other outing's row now names itself in its Ideal-cell hover (#733).
- **Open for the owner** (new, most important first).
  - **The real-footage coaching rows of the 0064 recording were measured before the rule** and
    need his machine to re-measure.
  - **A session where no corner clears the step opens on the normal view, not the debrief**: the
    existing rule, now more common on habit-free synthetic days (over half); on the published 0068
    tables every lap set keeps a ranked corner.
  - **The colour-blind-safe cues are reachable only from the View menu**; the smallest honest
    improvement is one Shortcuts row.
  - **The burned export Δ has no non-hue cue** (refusal section 44).
  - **Full Keyboard Access on a real Mac** was not checked.
  - **Re-capturing the four real-footage stills** needs his recordings.
- **Open for the owner** (carried from section 31, re-checked against 0.29.0's changes): a brake
  point can move by several metres from a hole of two fixes at either rate (section 43); the
  stuck-row memory is not persisted; the lap strip's ⚠ best cue is drawn by no user route (File ▸
  Export still offers the strip only with two clean laps); a row whose file is not a readable
  recording is offered on every Library open; the export ghost's reason for every lap of an all-⚠
  session; Update waits while the main window's own load runs; `tests/_stale.py` and
  `tests_for.py`'s timings; and section 30's carried list stands as written there.

## 33. Recorded at the 0.30.0 release, 2026-11-28

- **v0.30.0 is a minor release**: 11 pull requests, #742 to #751 and #753, Wave 27 of the campaign
  section 8 records, its theme "the five minutes between heats", plus the release pull request's
  QA fixes (#752).
  - #742: a level Coaching row says it is the typical pass that is level with the best lap; the
    Time lost header's hover says the number is that median, one lap's gap being on Corners.
  - #743: a first open with no debrief and no personal-best card states its PB standing in the
    status line; a ⚠ best lap never raises a PB card, a PB line or a standing.
  - #744: the debrief's ranked rows offer Compare beside Jump; leaving a debrief that ranked a
    corner (Esc, or that Compare) keeps the lap panel on Coaching.
  - #745: ⌫ / Delete on a selected File ▸ Library… row asks the Forget confirmation (No the
    default); a second confirmation cannot stack.
  - #746: the ? card names View ▸ Colour-blind-safe cues.
  - #747: the PB sentence adds how the best lap stands against the previous session ("· 0.21 s
    quicker than your 12:20 session (0:45.395)"); the PB card keeps its height by widening.
  - #748: during a Coaching row's Compare the hero counts the Δ from the corner's entry ("since C4
    entry"), as the seam does.
  - #749: a same-day focus verdict names the baseline's session ("than your 11:00 session").
  - #750: Coaching's reach gate gains the next-pass step (the ruling below), with two golden
    re-cuts, both under `drift_band.coaching_opportunities` plus the new `evidence.one_off_s`
    schema field on every phase with rows; no timing leaf moved.
  - #751: with nothing ranked and a corner past the step held back as a one-off, the headline names
    it: "C3 +0.08 s: only your best lap was that quick".
  - #753 (internal, test-only): `test_studio_features` forces both endings of a superseded load
    instead of leaving them to the clock.
- **The coordinator's amendment of an owner ruling: Coaching's reach gate.** RUL-8 builds
  COACHING-4, and its amendment (1) has a corner that only one lap (the best lap) reached at its
  target leave the ranking as a one-off. Under the owner's standing delegation ("continue and
  decide yourself", section 32), the coordinator **amended it on new measurement**: a corner only
  the best lap has reached **still ranks when its typical pass also loses the 0.07 s step against
  the next-quickest pass**, so the claim holds against a pace two laps reached; such a row is
  **printed, summed and ordered by its loss to that second-quickest pass**, and says so ("It is to
  your second-quickest pass here: your best lap was a one-off, 0.09 s quicker still", or "…, level
  with your best lap (within 0.07 s)" when the two passes print under the step apart); the headline
  then says "vs best passes". This is an amendment of a ruling the owner made, recorded as such,
  and the dated line under RUL-8 (section 1) points here.
  - **The author's measurement** (#750, generator truth, the demo circuit at the reference GPS
    noise, 9 / 14 / 20 laps; 120 habit-free days plus 72 per plant of C4 0.05 / 0.10 / 0.20 s,
    336 days): strict (0.29.0) ranked 200 corners, 2 of them truly losing under 0.03 s (1.0 %),
    and nothing on 165 days (86 of the 120 habit-free); the rule ranks 368, **6 false (1.6 %,
    one-sided Fisher p 0.42 against strict)**, nothing on 78 days (53), and keeps the planted
    corner on 21 / **66** / **72** of 72 days against strict's 14 / 40 / 46. It was chosen on the
    first half of the days and held on the disjoint second half (strict 1 false of 101, the rule
    2 of 179). A tolerance of 0.07 s on the second lap alone ranked 457 with 16 false (p 0.05); half
    the step missed planted 0.20 s corners on 4 of 72 days. A confirmation batch of 168 days whose
    seeds no other day shares: strict 106 ranked, 4 false (3.8 %), planted 8 / 14 / 22 of 36; the
    rule 201 ranked, 5 false (2.5 %, p 0.84), planted 14 / **35** / **36** of 36; nothing ranked on
    78 and 22 of 168 days.
  - **The independent reviewer's measurement** (112 days of its own seeds on the same grid, plus
    varied conditions), on the gate before the sizing below: strict 64 ranked, 2 false (3.1 %),
    planted 5 / 15 / 12 of 24; the rule 126 ranked, 3 false (2.4 %), planted 10 / 24 / 24 of 24,
    nothing ranked on 26 days instead of 62. Half the GPS noise: 43 ranked, 0 false, both plants
    12 of 12. **Double the noise: 71 ranked, 9 false (12.7 %) against strict's 4 of 40 (10.0 %)**,
    the one condition where both gates are poor. The planted corner moved to C6 or C2: 59 ranked,
    1 false. Two corners planted: 60 ranked, 0 false. A pace trend across the session: 71 ranked,
    1 false.
  - **The sizing rule** (from the review): measured on 569 ranked rows of all three batches, 263 of them
    sized, printed minus true loss on the sized rows went from **+0.0125 s on average (max
    +0.084) to −0.0200 s (max +0.061)**: from over-stating to slightly under-stating. The first
    ranked corner is the truly worst on 346 of 404 days either way.
  - **The cost, plainly.** More corners are ranked, so more focus lists and debriefs: false focus
    6 of 368 against 2 of 200, within noise but not zero. The 18 Hz camera is untested. The
    real-footage chapter rows (THEME table of ACCURACY.md, 0068 chapters 1–2, 0064 chapters 1–3)
    each held a one-off when measured and were not re-measured; they are marked so. The evidence
    table's 12 full-recording rows cannot move (no one-off among them).
  - **How to reverse it**: set `coaching.SECOND_PASS_STEP_S = None`. The strict gate is then back
    exactly (`test_the_reach_switch_off_restores_the_strict_gate` on every golden phase,
    `test_the_reach_switch_off_is_the_strict_match_exactly` on 3,000 random corners), its words
    ("no second lap has matched your best here") return, and the golden baseline is re-cut back.
    The release QA drove the switch off on the real window: the strict words and the strict
    first open (a session that ranks only through the step lands on Laps) came back.
- **A published claim corrected.** Section 32 and 0.29.0's notes said a corner planted 0.10 or
  0.20 s slower is never dropped (40 of 40). What was true: the level rule dropped none of the
  planted corners the strict gate had ranked; but strict's reach gate held the planted 0.20 s
  corner back on 26 of 72 days (0.10 s: 27 of 72). Section 32 carries a dated correction line,
  ACCURACY.md and coaching.py were corrected in #750, and CHANGELOG.md's 0.30.0 section says it.
- **A defect that shipped in 0.29.0 and earlier, fixed** (#743): "New personal best!" could be
  raised from a ⚠ dropout best lap. A ⚠ best lap now raises no PB card, PB line or standing; the
  release QA opened an all-⚠ session quicker than the PB on a jailed library: the status line said
  why nothing was judged, and no card.
- **Rulings and defaults applied this wave**, each reversible:
  - a CORNER-first Compare is allowed on the debrief (#744): RUL-7's "no" is read as covering the
    lap-first buttons it names ("Export best lap", "Compare with your PB"), which stay off;
  - leaving a debrief that ranked a corner lands on Coaching, its reason on screen (#744);
  - the PB standing is said once: card, debrief line or status line, never two (#743);
  - "previous session" is the latest trusted session at the track that STARTED before this one,
    by recording start; a heat of the same recording start within 60 s is skipped, and no clause
    is printed when that is ambiguous (#747);
  - ⌫ / Delete forget a Library row, always through the confirmation, No the default (#745);
  - the headline labels "vs best passes" (a summed row sized) and "only your best lap was that
    quick" (a held-back one-off named) (#750, #751); "vs your best passes" would have moved the
    docked lap column from 498 to 520 px and was not used.
- **Process.** The release QA drove the merged tree offscreen and jailed, with the theme applied,
  at 1280×800 and 1440×900, on synthetic recordings only (a 25 May session and four 1 Jun heats
  of the demo circuit, each its own GoPro number and clock, plus planted-habit sessions built to
  rank only through the step, to hold a true one-off back, and to rank nothing), with real QTest
  keys and mouse clicks. The heats in one library: the first-ever open said "First session
  logged"; heat 1 (previous session = the PB session) had no last-session clause; heat 2 "level
  with your 11:00 session"; heat 3 (nothing ranked) said its standing in the status line only,
  "0.34 s slower than your 11:40 session", no card; heat 4's debrief "0.21 s quicker than your
  12:20 session (0:45.395)", status empty, no card. The debrief's Compare on a sized row (seed 52:
  "+0.12 s", one-off 0.09 s) entered the pair, the hero read "Δbest +0.11 s" mid-corner and
  "+0.21 s since C4 entry" at the exit; Esc landed on Coaching with the reason on screen; Space
  then played. A best-lap Classic export of the demo through the real File ▸ Export flow is
  byte-identical to v0.29.0's (9e6f987e…, 271,627 B).
- **Found in this release's QA, and fixed before the tag** (#752):
  - a row measured to the second-quickest pass, compared from the debrief or Coaching, showed the
    best lap's pass beside it: the status said "typical loss through C4: +0.12 s" beside passes
    0.21 s apart and the hero counted +0.21 s at the exit, 0.09 s past the step with no word why.
    The status now says "+0.12 s to your second-quickest" (1205 px of the 1280 px bar; the row's
    whole clause would have been 1479 px and cut). The Compare still shows the best lap's pass:
    that is what the hero's "Δbest" names;
  - Stats ▸ CORNERS and the report's CORNERS note said Coaching measures "against your best lap"
    over a sized row whose headline says "vs best passes": now "against your best passes";
  - the theme said "only 1 of 12 laps have matched it" (a one-lap lead could not rank before
    #750); the plural guard's exemption that said such a lead needs two laps is removed.
- **Found in this release's QA, not fixed** (nothing that would hold the release).
  - **The docked lap column is 499 px, not 498, at 1280×800 on some sessions** (the sized seed-52
    session, and a habit-free one, the latter on v0.29.0 too): `_HeadlineLabel` rounds its text's
    advance and the widest wording's separately. The demo and a held-back session hold 498 / 515.
  - **A one-off held back by the step still reads "no other lap has been as quick there"** in the
    theme sentence. True, but it does not say the typical pass sits within 0.07 s of the
    next-quickest, which is why it is held back; the row says that.
- **The media.** Re-captured at 0.30.0 from the pinned demo: `debrief.png` changed (#744: Compare
  beside Jump), `report.png` changed (#742's level-row words); `hero.png`, `og.png`, `map.png`,
  `moments.png`, `accuracy.png`, `quickest.png` and `lapstrip.png` are byte-identical (one
  `lapstrip.png` capture differed in the known 442 pixels, a second reproduced the committed file).
  Captured inside the agent sandbox, `hero.png` and `og.png` came out with the Δ chart's left axis
  7 px narrower, from v0.29.0's own `studio/` too; outside it they reproduce the committed bytes,
  so the committed pixels are kept. The
  waivers of `data-trust.png`, `ideal-lap.png`, `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4`
  are renewed, their captions' capture versions unchanged: demo renders of the data-trust and
  ideal-lap shots are byte-identical to v0.29.0's, and the demo export is byte-identical.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. The full gate, the soak and the smoke run on the release branch's CI. Full
  Keyboard Access on a real Mac was not checked.
- **Resolved from section 32**: Forget has a keyboard route (#745); the level row says it is the
  typical pass (#742); the colour-blind-safe cues have a Shortcuts row (#746).
- **Open for the owner** (new, most important first).
  - **The reach-gate amendment is reversible by one constant**, `coaching.SECOND_PASS_STEP_S =
    None`, with a golden re-cut back; it is his to overrule.
  - **The real-footage coaching rows were not re-measured** under the 0.29.0 level rule or the
    0.30.0 reach gate; they need his recordings.
  - **Two cameras on one heat**: the new last-session clause skips the twin, but the PB comparison
    still treats the other camera's recording as an earlier session.
  - **Full Keyboard Access on a real Mac** was not checked.
  - **The burned export Δ still has no non-hue cue** (refusal section 44).
  - **One-off CI failures**: in two waves three different tests failed once each and passed on
    re-run. The `test_studio_features` one ("both loads never settled") was a test-timing defect:
    a cancelled superseded load reports through `failed` and the test listened only to `loaded`;
    it reproduced 50 of 50 with the worker delayed 20 ms and was fixed test-only in #753.
    `test_export_polish` (stalled at its own module import) and `test_export_pickers` (a 480 s
    timeout, not investigated) remain unexplained, most likely CI machine stalls; a reliability
    lane is still planned for them.
  - **`og.png` is unchanged**, so the social preview needs no re-upload for this release.
- **Open for the owner** (carried from section 32, re-checked against 0.30.0's diff, which touches
  none of them): a brake point can move by several metres from a hole of two fixes at either rate
  (section 43); the stuck-row memory is not persisted; the lap strip's ⚠ best cue is drawn by no
  user route; a row whose file is not a readable recording is offered on every Library open; the
  export ghost's reason for every lap of an all-⚠ session; Update waits while the main window's
  own load runs; `tests/_stale.py` and `tests_for.py`'s timings; and section 30's carried list
  stands as written there.

## 34. Recorded at the 0.31.0 release, 2026-11-29

- **v0.31.0 is a minor release**: 10 pull requests, #754 to #763, Wave 28 of the campaign section
  8 records, plus the release pull request's QA fix.
  - #754: a Coaching row's Compare, played, pauses each video 1 s past its own corner exit, so the
    Δ stays "since C… entry" and the status line naming the row stays.
  - #755: playing a compare stays real time; on a pause pane B is sought once to pane A's place
    on track, so the two still pictures show the same place; the seam's hover says which.
  - #756: L loops a corner compare in both videos (each its own pass, both restarting together
    from their lead-ins); in a corner or typical-pass compare Space drives the pair: it pauses and
    resumes both, never plays a parked video past its end, and replays the corner when both are
    parked.
  - #757: each compare video's strip prints its own speed beside its Δ, in the window's unit.
  - #758: ⌥⇧← / ⌥⇧→ step one frame of the clip's own frame rate, both videos in a compare;
    presses made while a step is still decoding are ignored; a step counts from the target it
    last sent.
  - #759: the docked lap column has a floor of its own and opens at 498 px at 1280×800 (515 at
    1440×900) whatever the session's headline says.
  - #760: two cameras on one heat (rows within 60 s of the heat's earliest row, same track and
    direction) are one heat to the personal best: judged against the other heats, celebrated
    once, counted once by the Library's chart.
  - #761 (docs): refusal section 45, no arrow beside the burned Δ, and a dated correction under
    section 44.
  - #762 (internal, test-only): the test modal watchdog no longer looks up a Qt type while the main
    thread is importing Qt (the deadlock below).
  - #763 (internal, test-only): every registration 60 s, the slow ones 120, 240 or 480 s from their
    slowest green CI run times four; the hang dump lists live child processes; no automatic retry.
- **Rulings this wave** (the coordinator's, under the owner's standing delegation, section 32),
  each reversible:
  - **playing a compare is real time, and a paused compare shows the same place**: one seek of
    pane B per pause (plus at most one correction for a late report of pane A's), never one during
    play. The live, per-frame distance lock stays refused (a dual seek measured 765 ms,
    refused-2026-09);
  - **a corner compare stops at the corner and Space drives the pair** (#754, #756): leaving the
    corner is a scrub, a lap pick, C or Esc, never ▶;
  - **L loops a clip-bounded pair** (#756); a whole-lap compare still refuses a loop (two laps
    seconds apart in length: one video would sit parked every round);
  - **the frame step ignores presses while a step is decoding** (#758). Accumulating presses into
    a pending target was tried and removed after three CI rounds;
  - **a GENERAL seek gate for every seek was tried in #758 and removed**: it reordered seeks
    across a chapter switch (an older held seek sent when the new chapter's first frame arrived,
    switching the source back) and sent a held seek during play, after ▶. The fact under it stays
    open: three quick ←/→ presses send three seeks at once (`test_player_seek_present` pins
    `[35, 34, 20] s` sent back to back);
  - **one heat celebrates once** (#760): a twin already in the Library as good as this file
    (quicker, or within the 0.07 s step) means no card, no "first session", no standing and no
    last-session clause; only a file quicker than every twin by more than the step says it again;
  - **the lap column has a floor of its own** (#759), `central_view.LAP_COLUMN_MIN_W`.
- **A refusal and a correction** (#761). Section 45 refuses an arrow beside the burned Δ: the
  number's own sign ("+0.21" / "−0.21") is a non-hue cue and read correctly on all 240 decoded
  720p H.264 frames measured, Classic and Broadcast, libx264 and VideoToolbox. Section 44's "no cue
  but its hue" was not accurate and carries a dated correction: what hue alone carries is level
  against past the step.
- **The CI stalls, explained** (#762). Two one-off 480 s timeouts (`test_export_polish`,
  `test_export_pickers`, each passing on re-run) had identical dumps: the main thread inside
  enum creation under the file's first `from PySide6.QtWidgets import …`, the watchdog thread on
  its `QApplication` lookup, and no hang-dump banner (the Python timer thread could not get the
  GIL). The other ~120 tests of those runs ran at normal speed, and the import itself takes under
  0.5 s under load: not a slow machine but a deadlock. PySide6 6.11 makes a type on first lookup,
  and the watchdog's lookup off the main thread blocked in the same C++ static initialiser while
  holding the GIL. The watchdog now waits for the import to finish and is handed the classes.
  Separately, in #758 "passes locally, fails on CI" was **three times a real defect** of CI's slow
  software-decode world (among them a step counted from a stale frame past lap A's end, and two
  steps landing on one frame), each reproduced deterministically by holding the pane's frame
  signal or position reports back, never a flake.
- **An incident, as a process note.** On 2026-11-28 the development machine ran out of memory
  under five parallel agents, one of them running a stress test, and was force-reset. Since then
  agents run one at a time with capped loads: one test process at a time, one real window or
  player at a time, no repeat loop over 30 iterations, at most one demo render and one export per
  lane.
- **Process.** The release QA drove the merged tree offscreen and jailed, with the theme applied,
  on synthetic recordings only: the rendered demo (byte-identical to the pinned one, d769608b…)
  on a real decoder, and synthetic heats of the demo circuit, each its own GoPro number and clock,
  with real QTest keys and mouse clicks.
  - **The compare from the debrief's Compare on C1 and from the docked Coaching row** (lap 4, the
    typical pass, against lap 13, the best): played in real time (pane A 0.80–0.84 s of picture
    per 0.80–0.90 s of wall clock) with **zero seeks on either video during play**;
    three pauses, one seek of pane B each, left the two pictures 0.32, 0.64 and 0.24 m apart on
    track measured from the frames' own timestamps (a frame is 0.4–0.5 m there); played on, both
    parked at their clip ends with the hero "Δbest +0.37 s since C1 entry" and the seam
    "Δ +0.37 s" held; Space with both parked replayed from both clip starts (two seeks, one per
    video); L looped three rounds, each restart two seeks in one tick, the anchor C1 throughout;
    ⌥⇧→ ×5 then ⌥⇧← ×5 while paused moved exactly one frame each, pane B 0.02–0.14 m from pane A
    after each, the strips' speeds updating; at the clip end ⌥⇧→ sent nothing and the anchor
    held; ←/→ kept the anchor; Esc landed on Coaching with no focus ring on a control, and Space
    then played.
  - **The frame step during play.** ⌥⇧→ while the pair plays or loops sends one seek per video
    (the user's own step), play and the loop run on, and nothing else is sought. But the step's
    target was kept as "where the last step sent the pane": the first step after the next pause
    was counted from it and moved the picture **14 frames back**. Fixed in this pull request.
  - **Two cameras on one heat** (an earlier heat, the two cameras 20 s apart, a later heat; opened
    in three orders): the first camera opened said the heat's standing against the earlier heat,
    the second said nothing (no line, no card, no standing), the later heat read "level with your
    personal best" with no redundant last-session clause, and File ▸ Library… listed four rows
    with "1 PB ringed", one ring, a PB count of 1.
  - **The lap column**: 498 px at 1280×800 and 515 at 1440×900 on the demo and four other
    sessions through the real window (14 laps with the planted habit, 9 with and 9 without it, 14
    without it; two of them ranked "vs best passes").
  - **Per-pane speed**: at 1280×800 docked each strip is two-row, 245 px wide, its speed shown and
    uncut in km/h (44 of 51 reserved px) and in mph after a mid-compare switch (34 of 48); at window
    widths from 800 to 1440 px no strip went under 245 px, so the speed never had to hide (the
    ladder's hiding rung was not reached on any layout tried).
- **Found in this release's QA, and fixed before the tag**:
  - **a frame step pressed during play anchored the next step** (above): `PlayerPane.step_frames`
    no longer counts from, or keeps, a heading while the pane plays. `tests/test_frame_step.py`
    (e), watched failing: "paused at frame 5749 after a step during play, one press aimed at
    [5739]".
- **Found in this release's QA, stopped on, not fixed** (nothing that would hold the release).
  - **In a typical-pass compare the hero and the seam read two different Δs side by side.** The
    hero is "Δbest", this lap against the best lap since the lap start (while comparing, the hero
    leads with the baseline the lower chart draws); the seam is this lap against its typical pass since the corner's entry
    (on the demo, lap 8 against typical lap 4 at C1: hero "Δbest +0.01 s", seam "Δ −0.38 s"; on
    the best lap itself "Δbest 0.00 s" beside "Δ −0.37 s"). Each names its baseline (the hero
    "Δbest", the seam's caption "lap 8 (3.01) vs typical lap 4 (3.39) · C1" and its hover "Counted
    from C1's entry"), but the seam's datum is on no visible label and the hero's lap-start datum
    is unlabelled while it moves. A Coaching row's Compare does not have this: there pane B is
    the best lap, so the hero reads the seam's number "since C1 entry" (#748). Giving the
    typical-pass compare the anchor's readout would print a Δ to the typical pass under "Δbest",
    or break the rule that the hero leads with the chart's baseline: a ruling, not a fix.
  - **After a pause on the software decoder, the reported position and the picture on screen can
    disagree by more than a frame** for a while; the step counts from the position. Seen while
    writing the fix's test, not measured further.
- **The media.** Every demo still was re-captured at 0.31.0, one at a time. `debrief.png`,
  `lapstrip.png`, `moments.png`, `quickest.png`, `map.png`, `accuracy.png` and `og.png` are
  byte-identical to 0.30.0's. `hero.png` and `report.png` came out different from the committed
  files, and a capture from v0.30.0's own `studio/` in the same environment reproduced 0.31.0's
  bytes exactly (hero 5f54a340…: the Δ chart's left axis 7 px narrower, the environment
  difference section 33 records; report 0e994f6e…: 398 pixels of the track map's
  anti-aliasing): the committed files are kept under a waiver granted at 0.31.0. No still shows a
  compare, so #757's speeds and the compare changes are in none; the lap column's floor moved no
  still. The waivers of `data-trust.png`, `ideal-lap.png`, `overlay.jpg`, `best-lap.jpg` and
  `best-lap.mp4` are renewed with their captions' capture versions unchanged: demo renders of the
  data-trust and ideal-lap shots are byte-identical between v0.30.0 and 0.31.0, and no export code
  changed. `og.png` is unchanged, so the social preview needs no re-upload.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. The full gate, the soak and the smoke run on the release branch's CI. A best-lap
  export of the demo ran once at 0.31.0 (the dialog's defaults) and was not compared
  byte-for-byte with v0.30.0's. Full Keyboard Access on a real Mac was not checked.
- **Resolved from section 33**: two cameras on one heat no longer judge each other (#760); the
  docked lap column's 499 px (#759, below 20 clean laps); the one-off CI failures of
  `test_export_polish` and `test_export_pickers` (#762); "the burned Δ has no non-hue cue" (#761:
  its sign is one).
- **Open for the owner** (most important first).
  - **The reach gate of 0.30.0 still awaits his word**: reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (section 33).
  - **Three quick ←/→ presses send three seeks at once.** A general seek gate needs its own pull
    request, with the two cases that sank #758's as its acceptance tests: no seek reordered across
    a chapter switch, none sent during play.
  - **The typical-pass compare's two Δs** (above): which number the hero should lead with there.
  - **Sessions of 20 to 99 clean laps open the lap column 1 to 3 px wider** at 1280×800 (499 to
    501 px; 100 or more up to 507): their widest headline does not fit 498 (#759 states it).
  - **Two cameras disagreeing by more than 0.07 s about one lap** are visible only as two Library
    rows; nothing says the cameras disagree.
  - **The Classic burned "+" is 1 px wide at 720p and under 3:1 for protan viewers** (section 45);
    it needs a hue change, which is ruled out.
  - **The renderer's `probe_video_size` / `probe_source_duration` run with no timeout**, by design
    (only the picker's ask has one).
  - **"Subprocess aborted" crashes of `test_library` / `test_session_record`** in older red CI runs
    were not investigated.
  - **The real-footage coaching rows were not re-measured** since 0.29.0; they need his recordings.
  - **Full Keyboard Access on a real Mac** was not checked; the **18 Hz camera** cannot be tested
    without its footage.
  - **A one-off held back by the step still reads "no other lap has been as quick there"** in the
    theme sentence (section 33; coaching.py is untouched since).
- **Open for the owner** (carried from section 33, re-checked against 0.31.0's diff, which touches
  none of them): a brake point can move by several metres from a hole of two fixes at either rate
  (section 43); the stuck-row memory is not persisted; the lap strip's ⚠ best cue is drawn by no
  user route; a row whose file is not a readable recording is offered on every Library open; the
  export ghost's reason for every lap of an all-⚠ session; Update waits while the main window's
  own load runs; `tests/_stale.py` and `tests_for.py`'s timings; and section 30's carried list
  stands as written there.

## 35. Recorded at the 0.32.0 release, 2026-11-29

- **v0.32.0 is a minor release**: 6 pull requests, #765 to #770, Wave 29 of the campaign section
  8 records. Two of them change what a user sees.
  - #765 (docs): refusal section 46, a seek gate for every seek on a video pane. Measured on a
    real paused player in both decode worlds, a burst of up to 10 seeks presents no intermediate
    frame and lands 2–11 ms after the last press (one seek alone: 12–15 ms): the decoder drops a
    superseded seek. A gate would land about one seek later (13–24 ms; on 4K footage, where one
    seek took 244–275 ms, 506–585 ms against 252–340 ms).
  - #766 (internal, test-only): a key sent from a timer inside a dialog's `exec()` waits until the
    dialog is the active window. With no focus window QTest's key overload aborts the process,
    which was one CI run's "Subprocess aborted" in `test_library`.
  - #767: in a compare of a pass with your typical pass (Corners ▸ Quickest passes, right-click,
    "Compare with my typical pass") the hero reads the seam's number, the gap to the typical pass
    since the corner's or sector's entry, named "Δtyp". Neither anchored compare (this one and a
    Coaching row's) shows a number in the hero while pane A is outside its clip. The hero's hover
    says the charts below still draw each lap's Δ to the best lap from the start line.
  - #768 (docs, coaching tables): the coaching rows of one real recording re-measured under the
    reach gate of 0.30.0. Its whole recording is unchanged; its two single chapters moved (ranked
    2 → 3 and 1 → 2, verdict execution → split); sentences that lean on the rows not re-measured
    are now conditional.
  - #769 (internal, test-only): each coaching lap set is its own footage check, so a recording
    that is present re-measures its own rows while an absent one skips by name: 16 → 25 footage
    checks, 226 registrations.
  - #770: the docked lap column opens at one width, 508 px at 1280×800, for every session (it
    opened at 498, 500 or 505 px by clean-lap count), and cannot be dragged narrower. Known
    exception, by design: a session of 100 or more clean laps whose top-3 total is 10 s or more
    widens it to about 515 px rather than clip its headline.
- **Rulings this wave** (the coordinator's, acting as CTO under the owner's standing delegation,
  section 32), each reversible:
  - **a typical-pass compare's hero shows the gap to the typical pass since the entry, labelled
    Δtyp** (#767). Section 34 left open which number the hero leads with there; it now prints
    the seam's quantity under a name that cannot be read as a Δbest, and Esc gives the lap-start
    readout back;
  - **no anchored compare shows a number until pane A is inside its clip** (#767's review): entered
    with the playhead past the corner's exit, the hero had read the held gap for one tick while
    the seam read "—";
  - **the lap column's floor is 508 px, over a two-digit reserve of 501** (#770): a reserve that
    printed the session's own count came back as a width that depends on the session, which is
    what #759 had been meant to end; the three-digit reserve costs every session 10 px over
    0.31.0's 498;
  - **one agent at a time on the development machine, with capped loads** (a process rule, after
    the incident section 34 records): one test process, one real window or player at a time, no
    repeat loop over 30 iterations, at most one demo render and one export per lane.
- **Process.** The release QA drove the merged tree (c509e47c) offscreen and jailed, with the
  theme applied, on synthetic recordings only, one window at a time: the demo with the inert
  media stand-in made stateful (the `test_compare_pass_clips` harness), positions pushed one
  30 Hz frame at a time, each followed by the view's own tick.
  - **Corners ▸ Quickest passes, right-click, Compare with my typical pass.** Of the demo's seven
    rows two offer it (C1, lap 7; C5, lap 10); the other five are greyed with their reason
    ("within 0.07 s of your typical pass", or within the luck allowance of 0.090 s). On C1, lap 7
    (3.00) against typical lap 4 (3.39): opened in the lead-in, and just before pane A's entry, the
    hero read "Δtyp — since C1 entry" beside the seam's "Δ —". Through the corner, at 10, 30, 51,
    71 and 91 % of pane A's pass, the hero's number was the seam's to the character (−0.04, −0.12,
    −0.21, −0.29, −0.35 s), the hero box 354 px wide throughout. Both videos parked at their own
    clip ends holding "Δtyp −0.39 s since C1 entry" and "Δ −0.39 s" (the printed passes, 3.00 −
    3.39). Space with both parked replayed from both lead-ins, the hero back to "—". Esc left the
    compare, and the hero read the ordinary "Δideal" readout with no "since" tag.
  - **A Coaching row's Compare right after it** (the docked page's Compare, C1, typical lap 4
    against best lap 13): it opened paused with "Δbest — since C1 entry"; Space played both; the
    hero read the seam's number at each sample (+0.17, +0.33 s), and both parked holding "Δbest
    +0.37 s since C1 entry" and "Δ +0.37 s". Esc gave the ordinary readout back.
  - **The lap column**: 508 px at 1280×800 on the demo (14 clean laps) and on a 45-lap synthetic
    session of the demo circuit with the planted habit, the Coaching page's minimum 508 and every
    other page's smaller (171 to 424 px). A 200 px leftward mouse drag on the handle, and a
    programmatic move to 300 px, both left it at 508; nothing was stored as a grid.
- **Found in this release's QA, not fixed** (nothing that would hold the release).
  - **At 1440×900 the column opened at 572 px, not 515, in a window that had been resized from
    1280×800 with a session open** and then opened the demo again: 40 % of the width, the
    splitter's stretch share, where a window shown at 1440×900 from the start opens at 515 (the
    sweep's pin). Whether 0.31.0 did the same was not checked; no published still is taken that
    way.
- **The media.** The demo was rendered once, byte-identical to the pinned one (d769608b…), and
  one capture run took the demo stills at c509e47c, the release's base before the version bump.
  `accuracy.png`, `debrief.png`, `hero.png`, `map.png`, `moments.png` and `og.png` came out
  byte-identical to the committed files and are recorded at 0.32.0; `hero.png` now matches its
  committed bytes, so 0.31.0's waiver for it is dropped. `lapstrip.png` came out different in
  442 pixels, all anti-aliasing of the three axis labels at the card's right edge with every word
  and bar the same; no code the card draws changed, so the committed file is kept under a waiver
  granted at 0.32.0. The run stopped at `report.png`, whose headless web view the release agent's
  sandbox refused, so neither it nor `quickest.png` was re-captured: both are kept under waivers
  (no report code changed; the quickest still is at 1440×900, where the column is 515 px before
  and after #770, and shows no compare). The waivers of `data-trust.png`, `ideal-lap.png`,
  `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed on unchanged Stats and export code.
  `og.png` is unchanged, so the social preview needs no re-upload.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. The full gate, the soak and the smoke run after this pull request, on its CI
  and once locally by the coordinator. No export ran at 0.32.0.
- **Resolved from section 34**: the typical-pass compare's two Δs (#767); the lap column 1 to 3 px
  wider for sessions of 20 or more clean laps (#770); three quick ←/→ presses sending three seeks
  at once, measured and refused as a problem (section 46: the decoder drops superseded seeks, and
  no intermediate frame is shown); the real-footage coaching rows of one recording (#768).
- **Open for the owner** (most important first).
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (section 33). There is now
    evidence (#768): on the re-measured recording the gate changes the two single-chapter lap sets
    (ranked 2 → 3 and 1 → 2, verdict execution → split), in each case only at the corner that only
    the best lap reached, and leaves the whole recording unchanged.
  - **The 0064, 0065 and 0067 coaching rows are not re-measured since that rule**; each now has a
    footage check of its own (#769). Five other footage checks still skip all-or-nothing, as the
    coaching tables' single check did.
  - **The column at 1440×900 after a window resize** (above).
  - **A session of 100 or more clean laps with a top-3 total of 10 s or more** opens the column
    at about 515 px (#770, by design).
  - Carried from section 34, untouched by 0.32.0's diff: two cameras disagreeing by more than
    0.07 s about one lap show only as two Library rows; the Classic burned "+" is 1 px wide at
    720p and under 3:1 for protan viewers; the renderer's probes run with no timeout, by design;
    the older "Subprocess aborted" crashes of `test_session_record` were not investigated (#766
    explains one of `test_library`'s); after a pause on the software decoder the reported position
    and the picture can disagree by more than a frame; Full Keyboard Access on a real Mac and the
    18 Hz camera are unchecked; a one-off held back by the step still reads "no other lap has been
    as quick there"; and section 34's carried list stands as written there.

## 36. Recorded at the 0.33.0 release, 2026-11-30

- **v0.33.0 is a minor release**: 5 pull requests, #772 to #776, Wave 30 of the campaign section
  8 records, whose lens was the window at every size. Four of them change what a user sees.
  - #772: a window resize ends at the lap-column width a session opened at that size gets. From
    1280×800 to 1440×900 the column had grown to 572 px (a session opened at 1440×900 gets 515),
    and Esc after it did too; this was older than 0.32.0. A dragged or saved layout behaves as
    before.
  - #773 (internal, footage checks and docs): the five remaining all-or-nothing real-footage checks
    are one check per recording, 25 → 44 footage checks. The brake-habit check's population is
    fixed (a row that ranked, or one the timing step now holds back as level) and its table's
    caption says so; no published figure changed.
  - #774: the speed chart's axis no longer stretches to clear its legend. The legend may cost the
    axis at most 0.4 of the data's own span (`plots_view.LEGEND_MAX_HEADROOM`) and never a
    negative speed; where no corner fits, the legend overlaps the corner that covers the fewest
    samples. In a compare at the window's minimum the axis had read −677 to 103 km/h.
  - #775: a compare lays its two videos side by side or stacked, whichever gives the bigger
    picture, judged on the smaller of the two pictures, with a 5 % band
    (`compare_layout.HYSTERESIS`) and no timer; a split the user dragged survives a flip, and the
    Δ bar sits between the pictures when stacked. At the window's minimum each compare picture
    keeps at least 54 px (`compare_layout.MIN_PICTURE_H`), at the cost of one lap-table row there
    while comparing. At the default panel split nothing changes from 1280×800 to 2560×1400; it
    stacks in tall, narrow windows and when the video panel is dragged tall (1440×900 with the
    video at 65 % of its column: 245×137 → 286×161; 1280×1440: 242×136 → 369×208).
  - #776: the map key moves to a corner clear of the lap line when its usual corner would cover it
    and another corner is clear. The corner is sticky and re-measured only when the track is
    fitted, never on a lap change; the key never folds itself. A first version that folded the key
    when no corner was clear was cut in review: three of five realistic track shapes opened folded,
    and it hopped between corners during playback.
- **Rulings this wave** (the coordinator's, acting as CTO under the owner's standing delegation,
  section 32), each reversible:
  - **a resize ends at the layout a session opened at that size gets** (#772). The first ruling,
    "a resize leaves the lap column alone", was wrong: the video lives in that column, so holding
    its width held the video small in a larger window. It was corrected in review;
  - **the speed legend may cost the axis at most 0.4 of the data's span, and never a negative
    speed** (#774). Past that the legend overlaps the trace rather than the trace shrinking: it is
    not hidden, because no other surface maps a hue or a dash to a lap;
  - **a compare's orientation is the one with the bigger picture** (#775), measured on the smaller
    of the two pictures, so a pane of another aspect is never the one sacrificed;
  - **the map key moves, it never folds itself** (#776). Auto-fold was cut;
  - **refused this wave** (by the coordinator, not written as refusal sections): re-splitting the
    vertical splitters by picture height (a single video's letterbox measured 1.4–7.9 % at
    landscape window sizes, too little to buy); new lap-table columns to fill wide windows; font
    scaling by window size.
- **Process.** The release QA drove the merged tree (2a8269c0) offscreen and jailed, with the theme
  applied, on the demo with the inert media stand-in, one window at a time, in one process; one
  screenshot of each change was looked at.
  - **The lap column after a resize**: fresh opens gave 508 px at 1280×800, 515 at 1440×900 and
    619 at 1728×1117. A window opened at 1280×800 and resized ended at 515 and 619, the fresh
    opens' widths, and at 508 back at 1280×800.
  - **The compare's orientation.** Opened at 1100×1300 it stacked, pane A on top: A's picture
    ended at y = 272, the Δ bar ran from 272 to 303, pane B's video started at 347; each picture
    312×176. Resized to 1440×900 with the compare on, it went side by side. Opened at 1440×900 it
    was side by side, 245×137 and 246×138, the panes split [253, 254]; the video panel dragged to
    65 % of its column stacked it (286×161 and 288×162), and dragged back to the opening split it
    went side by side at 245×137 again. Esc does not leave a whole-lap compare (by design: Esc
    leaves a compare at a corner; C or the Compare button leaves this one).
  - **The speed axis**: in a compare at the window's minimum (1069×570, the plot 112 px tall) the
    axis was the data's own, 44.6–101.3 km/h, the legend over the bottom-left corner; in a
    compare at 1280×800 with the charts dragged as short as they go (the plot 112 px tall), the
    same 44.6–101.3. At the default 1280×800 split the compare keeps a little headroom
    (36.3–101.3, 0.15 of the span), and a single lap at 1440×900 none (44.3–101.3).
  - **The map key**: at 1280×800 bottom-left and open, as before, with 0 px of the lap line under
    it; at 1100×1300 bottom-right and open, 0 px. Through five lap changes of a simulated playback
    there (the playhead fed into laps 1 to 5, each followed by the view's own tick) it kept one
    place. At the window's minimum it paints collapsed for lack of room, an older rule that this
    change does not touch.
  - **Combined, never checked before** (the pull requests were reviewed separately): a stacked
    compare at 1100×1300 has the map key bottom-right with 0 px of lap under it, and the speed
    legend bottom-left, clear of the traces, the axis 40.1–100.4 km/h over data of 45.5–100.4
    (0.10 of the span). Resized from there to 1440×900, the key stays bottom-right (0 px) where
    a fresh open puts it bottom-left: the sticky rule, as #776 states it.
- **Found in this release's QA**: no defect.
- **The media.** One capture run took the demo stills at 72032171 (this pull request's first
  commit, the version already bumped) from a copy of the pinned demo (d769608b…); no demo was
  rendered and no export ran. `accuracy.png`, `debrief.png`, `hero.png`, `map.png`, `moments.png`,
  `og.png` and `quickest.png` came out byte-identical to the committed files and are recorded at
  0.33.0; `quickest.png` was waived at 0.32.0 and is now captured again. `lapstrip.png` differs
  in 442 pixels of axis-label anti-aliasing, the count measured at 0.32.0, and no code the card
  draws changed: the committed file is kept under a waiver renewed at 0.33.0. `report.png` was
  left out of the run (the headless web view it needs was refused in the release agent's sandbox
  at 0.32.0) and is kept under a renewed waiver; no report code changed. The waivers of
  `data-trust.png`, `ideal-lap.png`, `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed
  on unchanged Stats and export code. No still shows a compare, a resized window, a short chart
  or a tall, narrow map, so none of this release's changes is in a still. `og.png` is unchanged,
  so the social preview needs no re-upload.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. A native window-edge drag was not driven for the compare's flip (the drag was
  a splitter move); real decoded video was driven after the release (the addendum below); nothing
  was checked on a real display. The full gate, the soak and the smoke run after this pull request,
  on its CI and once locally by the coordinator.
- **Resolved from section 35**: the lap column at 1440×900 after a window resize (#772); the five
  footage checks that skipped all-or-nothing (#773).
- **Open for the owner** (most important first).
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The 0064, 0065 and 0067 rows have never run in their new per-set checks** (#769, #773): they
    need his recordings.
  - **The debrief on very large windows**: at 2560×1400 its hero track takes about 70 % of the
    page's height. Not done.
  - **The Lap race card covers part of the track at tall window sizes.** Not done.
  - **A session of 100 or more clean laps with a top-3 total of 10 s or more** opens the column at
    about 515 px (#770, by design).
  - Carried from section 35, untouched by 0.33.0's diff: two cameras disagreeing by more than
    0.07 s about one lap show only as two Library rows; the Classic burned "+" is 1 px wide at
    720p and under 3:1 for protan viewers; the renderer's probes run with no timeout, by design;
    the older "Subprocess aborted" crashes of `test_session_record` were not investigated; after a
    pause on the software decoder the reported position and the picture can disagree by more than
    a frame; Full Keyboard Access on a real Mac and the 18 Hz camera are unchecked; a one-off held
    back by the step still reads "no other lap has been as quick there"; and section 34's carried
    list stands as written there.
- **Addendum, 2026-11-30: the compare's flip under real decoders** (`cool/compare-flip-real-video`).
  Two real `QMediaPlayer`s decoded the demo (960×540, 29.97 fps) in the real window, offscreen,
  with software decode; the window was resized between 1440×900 (side by side) and 1100×1300
  (stacked); 19 flips in all. No defect was found.
  - **Paused, 6 flips**: after each, both panes' sinks held a valid 960×540 frame (mean luma 31)
    and each surface's fitted picture was the one `compare_layout.choose` predicted: 245×137 and
    246×138 side by side, 312×176 each stacked. No frame, source or load was triggered by a flip.
  - **Playing, 6 flips**: both panes presented 10 new frames within 34 to 62 ms of each flip; no
    source was set again and no LoadingMedia was seen. The panes' offset (A's position minus B's)
    moved 0, −33, 0, +33, 0 and 0 ms, where an un-flipped playing pair spread 34 ms over 3 s (one
    frame: positions are frame-quantized).
  - **A flip during a seek** landed it (A at 630.294 s for 630.295 s, its frame at the media time
    of that position); **during a frame step**, both panes moved exactly one frame (33.4 ms). With
    the pair loop engaged at C1 (a Coaching-row compare), four flips left both panes playing and
    the anchor held; the pair restarted together three times, 0 ms apart.
  - **Video focus** is refused while comparing, by design. Maximizing the video panel while
    stacked gave 904×509 and 906×510; restored, 312×176 again. **Leaving the compare while
    stacked** and entering again: stacked, a new pane B, both pictures at 312×176.
  - **4:3** (a synthetic recording with a 480×360 picture): at 1100×1300 the compare opened side
    by side, 242×181 per pane, where a 16:9 guess would have stacked. Entered on the turn after the
    load, the first orientation it took already used the 4:3 aspect, so no jump was visible.
    Maximizing the video panel stacked it (678×509), and restoring it went back to side by side.
  - `tests/test_compare_flip_real_video.py` keeps 3 paused and 3 playing flips under real decoders
    (in `test-ciworld`). `QWidget.grab()` cannot see a video surface, so the picture was read
    from the sinks. **A native drag of the window's edge cannot be driven offscreen** and was not:
    every flip here was a programmatic resize.

## 37. Recorded at the 0.34.0 release, 2026-11-30

- **v0.34.0 is a minor release**: 4 pull requests, #778 to #781, Wave 31 of the campaign section 8
  records, whose lens was the window past the sizes the app was tuned at. Three of them change
  what a user sees.
  - #778 (internal, test-only): the compare's side-by-side/stacked flip verified with real decoded
    video, two real players on the demo, 19 flips (section 36's addendum), and one real-player
    regression test. No app change.
  - #779: on a large window the debrief is capped, not stretched: its hero track stops at 500 px
    tall (`coaching_panel.HERO_MAX_PX`) and the page's content at 1440 px wide
    (`DEBRIEF_COLUMN_MAX_PX`), left-anchored. At 2560×1400 the track went from 75 % of the page's
    height to 38 %, the finding's row from 96 % to 59 %, the gap inside that row from 1708 px to
    596. Byte-identical at the window's minimum, 1280×800, 1440×900 and the published still's size.
  - #780: while the Lap race card shows, the map frames the track beside it when that costs at most
    a tenth of its scale (`map_render.RACE_FIT_MAX_LOSS`). On main at 1280×800 the card sat on part
    of the demo's lap and each racing dot spent about 17 % of the race under it; now none. With Lap
    race off the map is byte-identical.
  - #781: the race fit moves the track just far enough (not centred in the column right of the
    card), keeps a 38 px gutter (`RACE_FIT_LABEL_GUTTER_PX`) so a corner label clears the card, and
    spends up to the 10 % cap continuously instead of all or nothing. A resize mid-race no longer
    jumps the track (the largest move per 2 px step went from 155–168 px to 0–2 px); a 3:1 stadium
    at 1280×800 went from 420 px of lap under the card to none at 9.8 % of scale; a 5:1 oval from
    589 to 441 px, at the cap.
- **Rulings this wave** (the coordinator's, acting as CTO under the owner's standing delegation,
  section 32), each reversible:
  - **on a big window the debrief is capped, not stretched** (#779). The targets first set, the
    finding's row within 55 % of the page and a 70–90-character line, were dropped: either would
    have moved the sizes the page was tuned at. The finding's row sits at 93 % of the page even at
    1280×800; that is recorded as an open design question below, not changed;
  - **Lap race fits the track around its card** (#780, #781): the cost is capped at a tenth of the
    scale, the fit is continuous in the window size, and it never re-fits during playback (a pack
    forming changes the card's height, never the fit);
  - **the compare's flip is verified with real decoded video** (#778); a native drag of the
    window's edge still is not (it cannot be driven offscreen).
- **Process.** The release QA drove the merged tree (e034c58b) offscreen and jailed, with the theme
  applied, on the demo with the inert media stand-in: one window, one process, a fresh library so
  the first open lands on the debrief. One screenshot of each surface was looked at.
  - **The debrief.** At 2560×1400 the page is 2552×1310 px: hero 500 px (38.2 % of its height),
    the first ranked row at y = 773 (59.0 %), the row's content 1440 px wide, the widest gap inside
    it 604 px. At 1728×1117: hero 500 px (48.7 %), the row at 773 (75.3 %), gap 604 px. At
    1280×800, unchanged: hero 387 px, the row at 660 (93.0 % of 710), gap 436 px; at 1440×900 hero
    487 px, the row at 760 (93.8 %). Shrunk from 2560×1400 back to 1280×800 the window shrank, and
    the page laid out exactly as at 1280×800 before.
  - **Lap race at 1280×800**: the card 297×156 px at the map's top-left; the plain fit puts 241 px
    of the lap (its 6 px paint included) under it, the race fit 0, with no corner label under it
    and no scale lost. **At 1440×900**: 22 px → 0, no label, no scale lost. At both, entry moved
    the view once (one range change); five lap changes and three scrubs moved it never (zero range
    changes, one range throughout); leaving restored the exact pre-race range and picture.
  - **A resize mid-race**, 1440 → 1500 px wide at 900 tall in 10 px steps: the lap's ends moved
    0.0 px per step and the scale 0.00 %, with 0 px of lap under the card at every step (the track
    stays just clear of the card's column while the window widens).
  - **Combined, never checked before** (the map key of #776 and the race fit of #780/#781 were
    reviewed separately). A Lap race at 1100×1300: the plain fit has 577 px of lap under the card,
    the race fit 452 px at 9.96 % of scale (the cap), and C7's label is under the card. Leaving it,
    the map key is bottom-right, open, with 0 px of lap under it, and the view equals a fresh Fit.
    A compare opened right after stacks, pane A on top: A's picture ends at y = 272, the Δ bar runs
    from 272 to 303, pane B's video starts at 347, each picture 312×176, as at 0.33.0.
- **Found in this release's QA**: no defect.
- **The media.** One capture run took the demo stills at 78878a04 (this pull request's first
  commit, the version already bumped) from a copy of the pinned demo (d769608b…); no demo was
  rendered and no export ran. `accuracy.png`, `debrief.png`, `hero.png`, `map.png`,
  `moments.png`, `og.png` and `quickest.png` came out byte-identical to the committed files and
  are recorded at 0.34.0. `lapstrip.png` differs in 442 pixels of axis-label anti-aliasing, the
  count measured at 0.32.0 and 0.33.0, and no code the card draws changed: the committed file is
  kept under a waiver renewed at 0.34.0. `report.png` was left out of the run (the headless web
  view it needs was refused in the release agent's sandbox at 0.32.0) and is kept under a renewed
  waiver; no report code changed, and its map is grabbed with no race on. The waivers of
  `data-trust.png`, `ideal-lap.png`, `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed
  on unchanged Stats and export code. The debrief still is 1100×900, where #779's caps do not
  bind, and no still shows a Lap race. `og.png` is unchanged, so the social preview needs no
  re-upload.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display; a native window-edge drag was not driven.
  The full gate, the soak and the smoke run after this pull request, on its CI and once locally by
  the coordinator.
- **Resolved from section 36**: the debrief on very large windows (#779); the Lap race card over
  the track at 1280×800 and 1440×900 (#780, #781).
- **Open for the owner** (most important first).
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **Where the finding sits on the debrief**: its first ranked row is at 93 % of the page at
    1280×800 and 94 % at 1440×900, under the hero track. Moving it would move the tuned sizes and
    the published still: a design question for him, not a fix.
  - **A Lap race at 1100×1300** still has 452 px of lap and the C7 label under the card, at the
    10 % cap: a tall, narrow map leaves no room beside a card half its width.
  - **Nothing was verified on a real display**: every figure here is offscreen.
  - **The 0064, 0065 and 0067 rows have never run in their per-set footage checks** (#769, #773):
    they need his recordings.
  - Carried from section 36, untouched by 0.34.0's diff: a session of 100 or more clean laps with a
    top-3 total of 10 s or more opens the lap column at about 515 px (#770, by design); and section
    36's carried list stands as written there.

## 38. Recorded at the 0.35.0 release, 2026-11-30

- **v0.35.0 is a minor release**: 5 pull requests, #783 to #787, Wave 32 of the campaign section 8
  records, whose lens was the session that has little to say: each was found by walking the app
  through thin synthetic sessions (a 3-lap heat, one clean lap, no complete lap, a spin, GPS
  dropouts, two near-identical laps). Plus the release pull request's QA fix (#788). All change
  what a user sees.
  - #783: Coaching reads a corner whose loss is under the 0.07 s timing step as level, its "Done
    it?" cell "level" (it read "only your best lap has been this quick here" when one lap had
    matched). With nothing ranked, the headline names the reason true of the rows shown: all level,
    "no corner stands out vs your best lap"; any row held back by its spread, the spread headline;
    otherwise "too few laps matched on track to call a corner". Wording and order only: no
    threshold moved and the ranking is unchanged. On the demo four rows (C2, C7, C4, C6) now read
    level, and C6's reason changed.
  - #784: Stats and the report take peak lateral g, peak braking g, the longest coast and the grip
    envelope over the clean laps (a GPS-dropout synthetic showed 1.90 g where its clean laps peak
    at 1.68 g); top speed stays over the valid laps; DATA TRUST's dropout row names what it leaves
    out.
  - #785: a recording with no complete lap says why (its trace ends before a second pass of the
    line, never crosses it, or crosses it but every lap was left out, with the reasons), and
    advises dragging the start line only where that can make a lap; the export tooltips follow,
    and a negative-size Qt warning is gone.
  - #786: a one-lap session shows no Δ of the lap against itself: the hero reads "Δbest —", the Δ
    chart shows "One lap: nothing to compare it against yet" (and "Compare with your previous PB"
    when there is one), and the readout "Δ to best —".
  - #787: σ lap, σ/median, "within 1 %" and every σ column of Stats and the report need 3 values,
    and show a dash with the reason below that; "Best 5-lap run" needs at least two possible
    windows; a blank tile carries its reason ("needs 3 clean laps in a row", "needs 6 clean
    laps"); DRIVING's medians come from the clean laps; with no clean lap the PACE and DRIVING
    headings say "needs 1 clean lap" and best rolling is a dash. A guard test fails if view or
    export code formats a σ without the gate.
  - #788 (this pull request): MOMENTS' note counts the rows shown and explains the 5-lap run only
    beside one (below).
- **Rulings this wave** (the coordinator's, acting as CTO under the owner's standing delegation,
  section 32), each reversible:
  - **a gap inside the timing step is level, whatever else is true of the row**; and when nothing
    ranks, the headline names the reason true of every row shown (#783);
  - **the g peaks, the longest coast, the grip envelope and the DRIVING medians come from the clean
    laps; top speed from the valid laps** (#784, #787). The first ruling put top speed on the clean
    laps too, and review showed that drops real data: a GPS hole hides fixes, it cannot inflate the
    speed at one;
  - **the no-laps message gives advice only where the advice can help** (#785): the drag is offered
    on an unverified line, or where laps were left out for not ending where they started;
  - **a Δ of a lap against itself is not shown** (#786);
  - **a spread figure needs 3 values, and a "best" run needs a choice among at least two windows**
    (#787).
  - **Kept, not changed**: the two-lap ideal lap is not gated (refusal section 39 stands), and a
    GPS-chorded lap is not un-crowned (refusal section 41 stands).
- **Baselines re-cut**: the golden baseline for 6 coaching labels (`abstain` "spread" to "level",
  three corners in each of two phases; no number moved, #783), and the hero6 load-pipeline
  baseline's one leaf `longest_coast_s`, 0.0 to null on that zero-lap sample (#784: with no clean
  lap there is no longest coast to state).
- **Process.** The release QA drove the merged tree (38898c18) offscreen and jailed, with the theme
  applied and the inert media stand-in: one real window at 1280×800, one process, a fresh library,
  synthetic recordings opened one after another (each its own GoPro number and clock); per session
  the Laps, Stats and Coaching tabs were read as text and one screenshot of each looked at; the
  report was written and read as text.
  - **Two clean laps** (verified line): PACE reads best lap 0:45.426, "median · 2 clean laps"
    0:45.654, "race pace · needs 3 clean laps in a row" —, "best rolling · level" 0:45.423, "σ lap
    · needs 3 clean laps" —, "trend · needs 6 clean laps" —; the report prints the same rows and
    adds median − best, consistency and "within 1 % of best", each dashed with "needs 3 clean
    laps"; every corner, braking-onset and straight σ is a dash ("σ needs 3 counted passes; C1 has
    2, …"). Coaching: "Not enough clean laps yet. Coaching needs 3 clean laps …; this session has
    2.", the same words in the report.
  - **One lap**: hero "Δbest —", the Δ chart's card "One lap: nothing to compare it against yet"
    with no Δ curve, the speed chart drawn, the readout "Δ to best —", the lap's Δbest cell "—".
  - **No complete lap** (a one-lap recording whose GPS stops 4 s before its second pass of the
    built-in, verified line): the map, the charts, the lap table, the Stats banner, Coaching and the
    report all read "The GPS trace ends before a second pass of the start/finish line, so it holds
    no complete lap. If it is the wrong recording, open another with ⌘O.", with no drag advice;
    the status line "No complete laps in this recording."; no Qt warning but the offscreen
    plugin's own.
  - **GPS dropouts** (`write_dropout_gopro`: six laps, laps 3 and 4 holed through C5): peak lateral
    g 1.68 g, the clean laps' maximum (their per-lap 1.61, 1.68, 1.67, 1.63 g; the ⚠ laps 1.86 and
    1.90 g); peak braking 1.27 g; top speed 98.3 km/h on lap 6, over the valid laps; grip envelope
    1.91 g on the tile and the ring alike (1.90 over every valid lap); "on the brakes / lap ·
    median" 4.9 s (the clean laps' 5.5, 4.8, 5.1 and 4.8 s; all six would give 4.8); DATA TRUST
    "⚠ GPS dropout at 2 of 6 laps — flagged ⚠ and left out of bests, σ, pace, g peaks, braking,
    coasting and grip envelope"; race pace dashed "…; this session has 4 clean laps, at most 2 in a
    row". Coaching: six rows, all "level", under "no corner stands out vs your best lap (median of
    4 clean laps)".
  - **Five laps with a spin** (lap 3 at 0:50.752): Coaching headline "C6 +0.10 s: only your best
    lap was that quick"; C6 (+0.098 s) and C7 (+0.067 s, printed "+0.07 s") are one-offs at "1 of 5
    laps", C1 and C4 (+0.02 s) level. C7 is under the step to the millisecond but its printed
    figure is at it, and the rule judges the printed figure (`coaching.loss_is_level`), so it is not
    level: by design. MOMENTS: a tied best lap and the biggest single-corner loss (lap 3, C5 +2.80
    s), no "Best 5-lap run".
  - **The demo** (14 laps): a text dump of the report's Stats, the laps summary and table, and
    Coaching's headline, theme and rows from v0.34.0's `studio/` and from this tree, on the same
    recording, differs in four Coaching rows only: C2, C7 and C4's "Done it?" cells (2, 3 and 5 of
    14 laps) and C6's (1 of 14) read "level", and C6's reason now reads level instead of "only your
    best lap has been this quick here". Every number is the same.
  - **Combined, never checked before**: three laps, two clean and the third a ⚠ dropout lap (timed
    0:44.467 across its hole, under the best's 0:45.310, not crowned). Coaching: "Not enough clean
    laps. … this session has 2: 1 of its 3 laps had a GPS dropout …"; Stats and the report:
    "median · 2 clean laps", every spread "needs 3 clean laps", peak lateral 1.64 g from the clean
    laps (the ⚠ lap's 1.84 g left out), DATA TRUST "at 1 of 3 laps"; the hero "Δideal +0.04 s" and
    the Δ chart against the two-lap ideal, the same 0.04 s Stats prints. No surface claims what
    another says it cannot.
- **Found in this release's QA, and fixed before the tag**: on the 5-lap session MOMENTS printed
  two rows under "Three measurements from this session's clean laps … The 5-lap run is the best
  median of 5 consecutive clean laps", describing a row #787 had just declined to print (the same
  was true before #787 below 5 clean laps). `story.moments_note` now counts the rows shown and
  keeps the 5-lap sentence for a 5-lap row; with all three rows it is the old note word for word,
  so the demo's page and report are unchanged. Watched failing in `tests/test_export_data.py`
  ("Two measurements" not in the report) and `tests/test_stats.py` (the heading's tooltip read
  "Three measurements …").
- **Found in this release's QA, not fixed** (nothing that would hold the release).
  - **One lap's "best rolling · level"**: PACE prints "best rolling · level 0:45.739" beside best
    lap 0:45.739: the one lap compared with itself, the case #786 removed from the charts.
  - **The hero's hover on a zero-lap recording** names the wrong cause: "No Δ to an ideal lap here:
    Pacer found no corners on this recording", where the cause is no complete lap.
- **The media.** One capture run took the demo stills at dd7cbaf6 (this pull request's version
  bump) from a copy of the pinned demo (d769608b…); no demo was rendered and no export ran.
  `accuracy.png`, `debrief.png`, `hero.png`, `map.png`, `moments.png`, `og.png` and
  `quickest.png` came out byte-identical to the committed files and are recorded at 0.35.0 (the
  debrief shows C1's ranked row only, the moments still the demo's three rows). `lapstrip.png`
  differs in the same 442 pixels of axis-label anti-aliasing measured since 0.32.0 (x 943 to 1005
  px): the committed file is kept under a waiver renewed at 0.35.0. **`report.png` changes this
  release** (#783: four "Done it?" cells read "level" and C6's reason changed) and it
  was re-captured from the pinned demo at 0.35.0 on this branch, outside the release agent's
  sandbox (which cannot run the headless web view it is drawn by); its waiver is dropped. The
  waivers of `data-trust.png` and `ideal-lap.png` are renewed on changed Stats code: on that
  recording the grip-envelope ring and the dropout row can move only if it has ⚠ laps, not
  re-measured. `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` are renewed on unchanged export
  rendering. `og.png` is unchanged, so the social preview needs no re-upload.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display. The full gate, the soak and the smoke
  run after this pull request, on its CI and once locally by the coordinator.
- **Open for the owner** (most important first).
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **One real-footage coaching row, 0064's C3, was re-labelled level by rule**, not re-measured.
  - **The published grip-envelope still** (`data-trust.png`, 1.50 g, real footage captured at
    0.5.0) can move only if that recording has ⚠ laps; not re-measured.
  - **The clock drift on short recordings** reads an implausible ppm (a discovery finding of this
    wave, not fixed).
  - **The map still shows the start-line drag handles on a zero-lap recording**, and its key still
    says "Drag = start / sector line", where the message has stopped advising a drag.
  - The two gaps above: one lap's "best rolling · level", and the hero's zero-lap hover.
  - **Nothing was verified on a real display**: every figure here is offscreen.
  - Carried from section 37, untouched by 0.35.0's diff: where the finding sits on the debrief, the
    Lap race at 1100×1300, the 0064, 0065 and 0067 rows' per-set footage checks, and section 36's
    carried list as written there.

---

## 39. Recorded at the 0.36.0 release, 2026-12-01

- **v0.36.0 is a minor release**: 4 pull requests, #789 to #792, Wave 33 of the campaign section 8
  records, whose lens was what 0.35.0 left open: the clock-drift figure on short recordings, and
  the thin-session gaps its release QA listed (section 38). Two change what a user sees (#789,
  #790); one is a refusal (#791) and one a test fix (#792). This release's pull request changes no
  app code.
  - #789: the video map applies the fitted clock rate shrunk toward zero by how well the fit knows
    it, and DATA TRUST's Video sync row prints the fit's own rate ± its uncertainty with the
    seconds the map removed. Over 90 s the drift error falls from about 44 ms to about 1.4 ms (five
    phases of the payload-packing beat, through the real `media_clock.fit`).
  - #790: "best rolling" needs two clean laps in a row on the page, in the report and in laps.csv;
    with no complete lap the hero's hover and its "vs ideal" chip state the no-laps cause; the four
    dead chart controls state the same cause; the message advises the drag for a line the user
    placed and for a saved track's line the trace never crosses. The map's handles stay in every
    state.
  - #791: refusal section 47 (below).
  - #792: `tests/test_focus_cues.py` presses each row-select table on its shown page; it failed 1 of
    15 under pytest when an earlier test had laid out the hidden Stats page. No app change.
- **Rulings this wave** (the coordinator's, acting as CTO under the owner's standing delegation,
  section 32), each reversible:
  - **the applied clock rate is the fitted rate shrunk toward zero with a 50 ppm prior**
    (`media_clock.DRIFT_PRIOR`), resting on one camera's two published rates, +26.7 and +27.1 ppm.
    The accepted cost: a clock far outside the prior is corrected less. A 200 ppm clock on a 7-lap
    synthetic drifts 13.8 ms where it drifted 1.7 ms (#789's real-loader table);
  - **the Video sync row prints the fit's own rate ± its uncertainty in both its forms, never a
    bound that depends on the prior**. The first wording's "under 110 ppm" was false for a true 200
    ppm clock. Above and below 3σ the row carries the same numbers; only the words change (#789);
  - **best rolling needs two clean laps in a row**: on the 8 session shapes #790 measured without
    such a pair, every dashed value had equalled the best lap;
  - **the app never hides a capability to match a message**: the map's line handles stay on a
    zero-lap recording. #790's first version hid them where the message advised no drag, which left
    a wrong saved-track line unmovable: a saved track is detected by its centroid within 1.5 km, so
    another layout at the same venue opens on a line its trace never crosses;
  - **the constant synthetic sync residual is not corrected** (refusal section 47): −19.7 / −26.3 /
    −29.1 ms at 26 / 7 / 1 laps, traced to the smoothed, noisy position reference the lag is
    measured against. A correction's size would depend on the receiver's filtering, which the
    synthetic does not model, and it would move the published real-footage lag figures.
- **Baselines re-cut**: the golden baseline's map-derived leaves (#789): 1,736 leaves across both
  fixtures, `media_time`, `telemetry_time` and `lap_channels_best.t_video_s` by at most 0.34 ms,
  the GPS lag by 5e-05 s, and 24 `g_at_time` readings that moved to the next 50 Hz sample. No lap,
  sector, Δ, distance, coaching or stats leaf moved. The hero6 load-pipeline baseline is unchanged.
- **Process.** The release QA drove the merged tree (e06f3bb8, with this pull request's version
  bump) offscreen and jailed, with the theme applied and the inert media stand-in: one real window
  at 1280×800, one process, a fresh library, recordings opened one after another (each synthetic
  one its own GoPro number and clock, and deleted after use). Per session the hero, its hover, the
  chart controls' tooltips, the map's handles and key, the Stats page's labels and every widget
  text or tooltip in the window holding "ppm" were read, and one screenshot of Laps and of Stats
  looked at; the report and laps.csv were written and read as text.
  - **Video sync, through the real loader** (synthetic, 27 ppm planted; the words after "the GPS
    ran 0.4x s late"): 1 lap (142 s), ", which is removed; its clock drift cannot be told from zero
    over this length (−200 ± 500 ppm), so less than 0.01 s of it is removed", where v0.35.0's
    studio/ printed "and its clock drifted 176.9 ppm (0.03 s across this recording); both are
    removed"; 7 laps in 2 chapters (419 s), "cannot be told from zero over this length (50 ± 40
    ppm), so 0.01 s of it is removed", where v0.35.0 printed "drifted 49.3 ppm (0.02 s …)"; 26 laps
    in 2 chapters (1,278 s), "and its clock drifted 25 ± 4 ppm (0.03 s across this recording); both
    are removed", where v0.35.0 printed "25.4 ppm". The demo: "drifted 32 ± 11 ppm (0.02 s across
    this recording); both are removed", where v0.35.0 printed "31.6 ppm". DATA TRUST is the only
    surface that prints the drift: no other widget text or tooltip in the window, no line of the
    Stats text copy and no line of the report holds "ppm".
  - **One lap** (`synth_gopro`, 1 lap at the demo circuit): PACE "best rolling · needs 2 clean
    laps in a row" —, tooltip "Best rolling needs 2 clean laps in a row; this session has 1.",
    beside best lap 0:45.739 (v0.35.0: "best rolling · level 0:45.739"); the report's row and note
    say the same; laps.csv's "Best rolling" trailer cell is empty.
  - **No complete lap** (the bundled hero6.mp4, its line placed automatically and crossed once):
    the hero's hover "No complete laps in this recording. The GPS trace crosses the start/finish
    line only once, and a lap needs two crossings. If this is the right track, drag the
    start/finish line on the map to set where a lap begins. If it is the wrong recording, open
    another with ⌘O."; the "vs ideal" chip's tooltip ends on the same sentences; the x-axis,
    Brake/Throttle, statistic and Ideal lap controls read "Unavailable: this recording has no
    complete laps, so there is nothing to plot." and the same; the chart card, the lap panel and
    Coaching print the same message; the handles are lit and the key keeps "Drag = start / sector
    line". No widget says "no corners".
  - **Combined, never checked before**: the one-lap session at 1440×900, the Stats tab scrolled to
    DATA TRUST. On one screen: the hero "Δbest —" over the Δ chart's "One lap: nothing to compare
    it against yet" (0.35.0), the Video sync row's "cannot be told from zero over this length (−200
    ± 500 ppm), so less than 0.01 s of it is removed", and PACE's "best rolling · needs 2 clean
    laps in a row" dash beside "median · 1 clean lap" and the dashed race pace, σ and trend.
    Coaching: "Not enough clean laps yet. … this session has 1." No surface claims what another
    says it cannot.
  - **The demo** (14 laps): a text dump of the Stats summary, the laps summary and table, the
    Video sync row and Coaching's headline, theme and rows, from v0.35.0's `studio/` and from this
    tree on the same pinned recording, differs in one line: the Video sync row, "31.6 ppm" to "32 ±
    11 ppm". Its HTML report is byte-identical between the two trees.
- **Found in this release's QA, not fixed** (nothing that would hold the release).
  - **In the docked layout a session first opens in, the Stats pane scrolls sideways** and its
    long rows are cut at the pane's edge: at 1280×800 the Video sync row's sentence, and 0.35.0's
    "race pace · needs 3 clean laps in a row" caption the same way, so the clipping is not new.
  - **On one lap the "vs ideal" chip and the Ideal lap button explain themselves indirectly**: "one
    lap was quickest through every corner and every straight, so your ideal lap IS that lap". True,
    and it agrees with the hero's "this is the session's one lap", but it names the cause less
    plainly.
- **The media.** One capture run took the demo stills at 81dd32aa (this pull request's version
  bump) from a copy of the pinned demo (d769608b…); no demo was rendered and no export ran.
  `accuracy.png`, `debrief.png`, `hero.png`, `map.png`, `moments.png`, `og.png` and
  `quickest.png` came out byte-identical to the committed files and are recorded at 0.36.0.
  `lapstrip.png` differs in the same 442 pixels of axis-label anti-aliasing measured since 0.32.0:
  the committed file is kept under a waiver renewed at 0.36.0. `report.png` could not be drawn in
  the release agent's sandbox (QtWebEngine stops on a Mach-port check); the demo's HTML report is
  byte-identical between v0.35.0's studio/ and this tree, so the 0.35.0 picture is kept under a
  waiver granted at 0.36.0. A demo render of the two real-footage Stats shots from v0.35.0's
  studio/ and from this tree: `ideal-lap` byte-identical; `data-trust` differs in 6,966 pixels, all
  in the Video sync row's second line ("31.6 ppm" to "32 ± 11 ppm"), the friction circle identical.
  So the published `data-trust.png` (real footage, captured at 0.5.0) shows an older wording of that
  row: today's app would print "26.2 ± 0.1 ppm" there (computed in #789, not re-measured). Its alt
  text, "26.2 ppm of clock drift", states that fit's rate and stays true; its caption is unchanged
  and still true. Both real-footage waivers are renewed, and so are those of `overlay.jpg`,
  `best-lap.jpg` and `best-lap.mp4` on unchanged export code. `og.png` is unchanged, so the social
  preview needs no re-upload.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display. `report.png`'s re-capture needs the web
  view outside the sandbox. The full gate, the soak and the smoke run after this pull request, on
  its CI and once locally by the coordinator.
- **Open for the owner** (most important first).
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The 50 ppm prior rests on one camera**, and its cost is real: a 200 ppm clock on a 7-lap
    synthetic is corrected less (1.7 → 13.8 ms). One constant, `media_clock.DRIFT_PRIOR`.
  - **"Lined up to the frame" rests on real-footage verification**: the synthetic shows a constant
    −20 to −30 ms residual (refusal section 47), not corrected.
  - **The g-meter reads the nearest 50 Hz sample**, so a sub-millisecond move of the map can change
    a reading (the 24 golden `g_at_time` leaves).
  - **A trusted line whose trace ends before a second pass still gets no drag advice** (#785's
    ruling, kept by #790).
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.
  - Carried from section 38, untouched by 0.36.0's diff: 0064's C3 re-labelled level by rule, the
    published grip-envelope still not re-measured, and section 37's carried list as written there.

---

## 40. Recorded at the 0.37.0 release, 2026-12-01

- **v0.37.0 is a minor release**: 4 pull requests, #794 to #797, Wave 34 of the campaign section 8
  records, whose lens was words the app writes but the user cannot read: rows cut at a pane's edge,
  and values longer than the demo's (a track named by the user, a long file name, an unknown
  track's first open). All four change what a user sees. This release's pull request changes no
  app code.
  - #794: a Stats tile row takes the most columns, up to the count the pane's width gives, at which
    its own tiles stand side by side. On a one-lap synthetic the page was 600 px wide in a 496 px
    pane at 1280×800 (104 px of sideways range, 24 labels past the pane's edge); now 0 at 21 window
    states over the demo, a one-lap and a zero-lap session. The demo's Stats grabs are
    byte-identical.
  - #795: a Stats report table that hides less than its narrowest column, and whose header padding
    covers the overflow, takes the overflow out of that padding. On the demo BRAKING hid 4 px and
    STRAIGHTS 11 at 1280×800 behind a 12 px scrollbar; both now fit. CORNERS, PER LAP and CORNERS
    BY LAP hide whole columns and keep their fitted widths and their bar.
  - #796: the Library's track filter stops at 280 px, shows a long pick elided with the full name
    on its hover, and the chart title wraps. At the dialog's 740 px a 120-character track left the
    search box 19 px and widened the dialog to 974 px; now 294 px and 740.
  - #797: the session-record form's context line elides the track name and keeps the date, laps
    and best whole (931 px at 120 characters, now 373 as for the demo); the saved-tracks list
    elides a long row with its full text on hover (286 px of sideways scroll, now 0); the welcome
    error line elides a file name with no spaces in the middle (816 px in a 640 px line, cut at
    both edges); an unknown track's lap table reads "Δbest" whole on its first open (45 px, "Δb…",
    now 52). The welcome's elided label moved to `widgets.ElidedLabel`.
- **Rulings this wave** (the coordinator's, acting as CTO under the owner's standing delegation,
  section 32), each reversible:
  - **the Stats page never scrolls sideways: a tile row reflows to the columns that fit**
    (`stats_panel.StatsView._fit_tile_cols`). The default: the count from the pane's width (width
    // `TILE_MIN_PX`) is a ceiling, and a grid whose tiles cannot stand abreast at it takes fewer;
    the page's scroll policy stays as needed. The accepted cost: on one lap the six PACE tiles sit
    in three rows of two, and the page below them is 73 to 85 px longer. To reverse: make
    `_fit_tile_cols` return its `cols` argument unchanged; the one-lap page scrolls 104 px sideways
    again;
  - **a Stats table that hides only a sliver takes it out of column padding; tables hiding whole
    columns keep their scrollbar** (`stats_common.ReportTable._take_in_sliver`). The default: a
    column gives only the padding between its header as painted (11 px semibold) and its sized
    width, never going below its cells or its label plus `SPACE_S` each side; the sorted column
    gives nothing, and a column the user dragged is left alone until the next refill. To reverse:
    drop the two calls to `_take_in_sliver` (in `fit()` and `resizeEvent`); BRAKING and STRAIGHTS
    scroll a few px again;
  - **a user-chosen name never sets a dialog's width or squeezes a neighbour: it is elided, with
    the full text on hover, and the facts beside it stay whole** (`library_dialog.
    TRACK_FILTER_MAX_PX` = 280, `widgets.ElidedLabel`). The default: 280 px is above a 36-character
    name's 273 px, so the demo's Library is unchanged; the drop-down list shows every name whole.
    To reverse: raise `TRACK_FILTER_MAX_PX`, or give the record form a plain label again; a long
    name then widens the form and squeezes the search box as before;
  - **a column header is never elided while the panel has room for it**: the lap table's blank
    Δbest column under provisional timing wants its whole header (52 px) and keeps the two-glyph
    stem only as its floor, so it elides only on a panel too narrow for it (`lap_table`'s column
    natural, floor and cap). To reverse: set that column's natural width and cap back to the stem.
- **Baselines re-cut**: none. No golden leaf moved, and no pixel pin on another page was re-pinned.
- **Process.** The release QA drove the merged tree with this pull request's version bump
  (1c1abda9) offscreen and jailed, with the theme applied and the inert media stand-in: one real
  window, one process, a fresh library, three recordings opened one after another (a copy of the
  pinned demo, a one-lap synthetic at the demo circuit, and a 14-lap synthetic at an origin no
  built-in track matches, each with its own GoPro number and clock).
  - **The four headline claims**: the demo's Stats page has no sideways range at 1280×800 (496 px
    pane) or 1440×900 (503 px), and no label is outside its pane or wider than its words; BRAKING
    fits at 468 of 468 px and STRAIGHTS at 468 of 468 (1280×800), 472 of 474 and 475 of 475
    (1440×900), with no bar, while CORNERS (114 px hidden), PER LAP (67) and CORNERS BY LAP (65)
    keep theirs. The one-lap session's Stats page has 0 px of sideways range at 1280×800, 1440×900
    and the window's minimum. The unknown track's first open reads "Δbest" whole at 52 px at both
    sizes, with no header elided.
  - **One long name, through the real path**: the unknown-track session saved as a track under a
    100-character name through File ▸ Save as track… (its prompt patched to type the name; the
    stores jailed). The timing turned verified and the status bar's confirmation fit (951 px in a
    1,069 px bar at the window's minimum, computed). The Library, opened from the window: dialog
    983 px (the width its button row needs with a session open, as before), search box 537 px
    against the 136 px its placeholder needs, track filter 280 px; picking the long track, its
    hover names it in full and the chart title holds the whole name inside the dialog. Its Session
    record… button opened the form at 373 px (minimum 194), the line drawn "Ünterwald Karting Cl…
    ·  2026-06-03  ·  14 laps  ·  best 0:44.951", the full line on hover. Its Saved tracks…
    button: 533 px, no sideways range, the long row elided at the right, every row's text on its
    hover. The welcome error line with that name as a 99-character file name with no spaces: 628
    px in its 640.
  - **Combined, never checked before**: the long-name session at the window's minimum (1069×546)
    with the lap column dragged to its narrowest, the Stats tab shown: 0 px of sideways range in
    the 496 px pane, no label outside it, and no non-wrapping label in the whole window wider than
    its words; at 1280×800 the same held with the Laps tab and with the Stats tab shown.
  - **The demo**: a text dump of the Stats summary, the laps summary and table, the Video sync row
    and Coaching's headline, theme, actions and rows, from v0.36.0's `studio/` and from this tree
    on the pinned demo, is byte-identical (7,603 bytes), and so is its HTML report (22,982 bytes).
- **Found in this release's QA, not fixed** (nothing that would hold the release).
  - **Save as track…'s status-bar confirmation names the track in full**, so a name of about 125
    characters or more is cut at the right edge of a minimum-size window for the message's few
    seconds (computed: 1,061 px of a 1,069 px bar at 120 characters).
- **The media.** One capture run took the demo stills at 1c1abda9 from a copy of the pinned demo
  (d769608b…); no demo was rendered and no export ran. `accuracy.png`, `debrief.png`, `hero.png`,
  `map.png`, `moments.png`, `og.png` and `quickest.png` came out byte-identical to the committed
  files and are recorded at 0.37.0. `lapstrip.png` differs in the same 442 pixels of axis-label
  anti-aliasing measured since 0.32.0: the committed file is kept under a waiver renewed at 0.37.0.
  `report.png` again could not be drawn in the release agent's sandbox (the web view's render
  stopped on SIGTRAP); the demo's HTML report is byte-identical between v0.36.0's studio/ and this
  tree, so the 0.35.0 picture is kept under a waiver renewed at 0.37.0. A demo render of the two
  real-footage Stats shots from v0.36.0's studio/ and from this tree is byte-identical for both
  (`data-trust` 95e9c346…, `ideal-lap` ed4513ac…), so their waivers are renewed, and so are those
  of `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` on unchanged export code. `og.png` is
  unchanged, so the social preview needs no re-upload.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display, and native tooltips' text was read but
  never shown. `report.png`'s re-capture needs the web view outside the sandbox. The full gate,
  the soak and the smoke run after this pull request, on its CI and once locally by the
  coordinator.
- **Open for the owner** (most important first).
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The coaching figures of three real recordings have never run in their per-recording
    checks.**
  - **Not tried**: a lap over 10 minutes and a 3-hour recording (reachable only by patching on
    synthetic data), and the scrollbar handle's contrast on the three whole-column Stats tables.
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.
  - Carried from section 39, untouched by 0.37.0's diff: the 50 ppm drift prior resting on one
    camera, the constant synthetic sync residual (refusal section 47), the g-meter's
    nearest-sample read, a trusted line whose trace ends before a second pass getting no drag
    advice, and section 38's carried list as written there.

---

## 41. Recorded at the 0.38.0 release, 2026-12-01

- **v0.38.0 is a minor release**: 3 pull requests, #799 to #801, Wave 35 of the campaign section 8
  records, whose lens was the user changing their mind: a gesture tried and taken back, and
  whether the app ends up where it started. All three change what a user sees or what the app
  keeps. This release's pull request adds one fix its QA found (below); it changes no store.
  - #799: Add sector, Clear sectors and Undo of either keep the picked laps. They re-segment
    through the start-line drag's path, which re-selected the two fastest laps on every edit: with
    lap id 4 picked, Add sector gave laps 11 and 12, and Undo left them there.
  - #800: Library ▸ Restore… brings back what the last Clear library removed. A single delete of a
    mark or a record, a Forget, and saving an emptied record now keep their copy in
    `marks.json.delete.bak` / `session_records.json.delete.bak`, so they no longer overwrite the
    `*.bak` Clear filled (measured on the previous code: 2 marks cleared, 1 added and deleted,
    Restore… brought back only that one). Clear removes the `*.delete.bak` copies once its own copy
    is written. A saved-tracks Restore… that undoes a rename re-keys the Library, focus list,
    records and open session too. Saving an emptied record takes the same copy as Delete and says
    so. Reviewed twice; the second round fixed a Clear that left forgotten items on disk and a
    restore that relabelled another circuit's sessions.
  - #801: compare off puts back the pick from before compare (lap id 4: [11, 12] → [4]); Cancel on
    the loading card keeps the pick and the playhead (lap 12's start → lap 4, 248.59 s); the
    Library selects the user's row again when a search or track filter that hid it is cleared; an
    empty record form for a recording with no record writes nothing.
- **Rulings this wave** (the orchestrator's defaults, acting as CTO under the owner's standing
  delegation, section 32; the owner can reverse each):
  - **(a) an edit that moves no lap keeps the lap pick** (`central_view._rebuild_keeping_pick`).
    The default: the pick is kept when every valid lap kept its id and its window within
    `_SAME_LAP_S` (0.1 ms; an Undo's lat/lon round trip moves a crossing by well under a
    microsecond); a start-line drag that re-times the laps still selects the two fastest. To
    reverse: call `_select_default()` instead of `_rebuild_keeping_pick` in `_on_lines` and
    `undo_timing_lines`;
  - **(b) Library ▸ Restore… brings back exactly what the last Clear library removed.** The
    default: single deletes (a mark, a record, a Forget, an emptied record saved) write
    `*.delete.bak`; Clear writes `*.bak` and then removes the `*.delete.bak` copies; nothing but
    Clear and the corrupt-file guard writes `*.bak`, so a `*.bak` left by an older version is still
    read by Restore… and never rewritten by a later delete. `restore(bak=delete_backup_path())`
    puts a single delete back by hand; nothing in the UI offers it. To reverse: point the single
    deletes back at `backup_path()` and drop the `remove_quietly` calls in `marks.clear` and
    `session_record.clear`;
  - **(c) a saved-tracks Restore… re-keys the other stores only when it is provably a rename's
    undo** (`track_db.renamed_between`, `LibraryController._name_in_use`, `_rekey_track`). The
    default: exactly one circuit's name differs at the same position with the same lines, and
    nothing (no library row, focus list or record, nor the open session) sits under the name
    coming back; otherwise only `tracks.json` moves, as before. Known limit: a rename onto a name
    that already has rows merges them, and a Restore… then moves all of them to the old name; that
    cannot be undone exactly without recording at rename time which rows moved. To reverse: drop
    the `_rekey_track` call from `_restore_tracks`;
  - **(d) saving an emptied record takes the same backup as Delete; an empty form for a recording
    with no record writes nothing.** The default: the save goes through
    `session_record.remove_and_save` and the status line reads `_RECORD_DELETED`; an untouched
    empty form returns like Cancel and says nothing. To reverse: write the emptied record through
    the plain save again (no copy, "session record cleared");
  - **(e) backing out returns the selection.** The default: compare off by the user's own toggle
    puts back the pick from compare's start (`CompareController._pick_before`), while a lap pick,
    a timing edit, a Lap race or a seek between laps keeps today's rule (the pair or the new pick
    stands); Cancel on the loading card puts back the pick, the playhead and the followed lap
    (`CentralView.place` / `restore_place`), not compare, a race or chart zoom; clearing the
    Library's search or track filter selects the row the user had picked
    (`LibraryDialog._reselect_visible`), and a row picked while filtered stands. To reverse: drop
    the restore branch of `CompareController.on_toggled`, the `restore_place` call in
    `_cancel_load`, or the remembered row in `_reselect_visible`.
- **Baselines re-cut**: none. No golden leaf moved, and no pixel pin on another page was re-pinned.
- **Process.** The release QA drove the merged tree (with #801's head, f3973faf) offscreen and
  jailed, with the inert media stand-in: one real window, one process at a time, a fresh library
  each run, two synthetic recordings of the demo circuit (15 laps, each with its own GoPro number
  and clock).
  - **The headline claims**: lap id 4 picked, Add sector and Undo both left [4] on the table and
    the charts; compare on gave the pair, off gave [4]; Cancel on the loading card left [4] and the
    playhead at 248.59 s in lap 4. The Library filter and the empty record form were checked by
    their pull request's tests on the real dialogs (below).
  - **Combined, never checked before**: lap id 4 picked, a sector line added, compare on and off,
    the playhead 12.5 s into lap 4, the second recording opened and Cancel pressed: [4] picked, the
    playhead at 248.59 s, the sector line kept, compare off. Then in the jailed stores: a mark and
    a record on each recording, Forget GX9002, Clear library, a mark added and deleted, Library ▸
    Restore…: `library.json` [GX9001], `marks.json` [mark-GX9001], `session_records.json`
    [GX9001], exactly the cleared set; the one `*.delete.bak` left holds only the mark added after
    the Clear, and no file holds GX9002.
  - **The demo**: the text dump of the Stats summary, the laps summary and table, the Video sync
    row and Coaching's headline, theme, actions and rows, from v0.37.0's `studio/` and from this
    tree on the pinned demo, is byte-identical (7,603 bytes), and so is its HTML report (22,982
    bytes).
- **Found in this release's QA, fixed in its pull request.**
  - **The pick compare off put back lasted one frame.** `exit` frees the auto-follow, so the first
    frame after compare off, ▶ with the playhead in the restored lap, read as a lap edge and
    re-picked that lap and the best: [4] → [4, 12]. Now a playhead inside the restored pick is
    followed already, as a pick's own seek seeds it (`CompareController.on_toggled`, 7 lines; test
    `test_the_pick_compare_off_put_back_survives_the_next_frame`, watched failing). A playhead
    outside the pick (a pair of other laps) is still followed on its next frame, as before.
- **Known gaps, not fixed** (each touches what a store writes, or was not reached).
  - The rename-onto-a-name-with-rows limit of ruling (c).
  - The corrupt-file guard still writes `*.bak`, so a store that turns unreadable after a Clear
    can take Clear's slot.
  - A Clear while `marks.json` or `session_records.json` does not exist leaves an older `*.bak` of
    that store in place.
  - Restore… is a swap, not a merge: marks or records added after a Clear leave the live store on
    Restore… and come back only with a second Restore… (a second Clear then loses them).
  - After a Coaching-row pass compare that re-paired an open compare, compare off restores the
    pick from the previous compare's start (#801's note).
  - Export cancel was not driven this wave.
- **The media.** One capture run took the demo stills at this pull request's version bump
  (a3f4ddc4) from a copy of the pinned demo (d769608b…); no demo was rendered and no export ran.
  `accuracy.png`, `debrief.png`, `hero.png`, `map.png`, `moments.png`, `og.png` and `quickest.png`
  came out byte-identical to the committed files and are recorded at 0.38.0. `lapstrip.png`
  differs in the same 442 pixels of axis-label anti-aliasing measured since 0.32.0: the committed
  file is kept under a waiver renewed at 0.38.0. `report.png` again could not be drawn in the
  release agent's sandbox (SIGTRAP); the demo's HTML report is byte-identical between v0.37.0's
  studio/ and this tree, so the 0.35.0 picture is kept under a renewed waiver. A demo render of
  the two real-footage Stats shots from v0.37.0's studio/ and from this tree is byte-identical for
  both (`data-trust` 95e9c346…, `ideal-lap` ed4513ac…), so their waivers are renewed, and so are
  those of `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` on unchanged export code. `og.png` is
  unchanged, so the social preview needs no re-upload.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display. `report.png`'s re-capture needs the web
  view outside the sandbox. The full gate, the soak and the smoke run after this pull request, on
  its CI and once locally by the coordinator.
- **Open for the owner** (most important first).
  - **Rulings (a) to (e) are the orchestrator's defaults**, each reversible as written above; (b)
    and (d) change which files appear in the user's own store folder.
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The coaching figures of three real recordings have never run in their per-recording
    checks.**
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.
  - Carried from section 40, untouched by 0.38.0's diff: Save as track…'s full-name status
    message at the window's minimum, a lap over 10 minutes and a 3-hour recording not tried, the
    scrollbar handle's contrast on the three whole-column Stats tables, and section 39's carried
    list as written there.

---

## 42. Recorded at the 0.39.0 release, 2026-12-02

- **v0.39.0 is a minor release**: 4 pull requests, #803 to #806, Wave 36 of the campaign section 8
  records, whose lens was the second launch: quit, launch again on the same store folder, and
  whether what comes back is what was left, after a file was renamed, moved or copied, or a store
  was damaged in between. Three change what a user sees or what the app writes; #806 changes only
  how one test waits. This release's pull request adds no fix.
  - #803: a renamed recording, or a second camera's on the same heat, no longer has its focus list
    judged against itself ("C1, C5 and C6 — can't say … either session" beside "Mark both dry");
    the open that finds `library.json` damaged judges no personal best and says so, where it said
    "First session logged" about a third session at the track; a recording moved or copied
    without its `.pacer.json` keeps its timing lines (ruling (a)). Reviewed twice; the second
    round added the same-recording proof after another recording with the same GoPro name was
    given the first one's hand-placed line.
  - #804: a store file that reads as empty is kept in `<file>.damaged.bak` and never in the `.bak`
    that Clear library and Restore… use. Measured on the previous code: 2 marks cleared,
    `marks.json` truncated, 1 mark added, and Restore… brought back only that one mark; the 2
    cleared marks were in no file. Reviewed once; the fix round fixed a damaged copy that could
    land in no file and a Clear that removed the damaged copies without writing its own.
  - #805: two recordings with the same GoPro file name whose first fixes are within 12 h keep a
    Library row each when chapter order and their clocks show they are different recordings
    (ruling (e)): a recording 5 h later no longer replaces the first's best lap, PB, marks and
    record. The missing-footage hint no longer promises the row updates when the file is opened.
    Reviewed once; the fix round made the rule decide by chapter order.
  - #806: `test_pb_toast` waits for the card's first paint instead of a fixed 0.4 s (one CI
    failure under four parallel tests).
- **Rulings this wave** (the orchestrator's defaults, acting as CTO under the owner's standing
  delegation, section 32; the owner can reverse each):
  - **(a) a recording keeps its timing lines when it is moved or copied.** The default: on an open
    with no sidecar beside the file, the sidecar beside the Library row's earlier path is applied
    and kept only when this session, measured over those lines, is the same recording
    (`library.same_recording`: the first fix's clock within 1 s, the same valid-lap count, the best
    lap within 0.5 ms); the lines are then written beside the opened file
    (`StudioWindow._save_carried_lines`) and the status bar says where they came from once. This
    is the one exception to "an untouched open never creates a sidecar". The old sidecar is only
    read, never modified, moved or deleted; a sidecar beside the opened file always wins. To
    reverse: return None from `LibraryController.sidecar_left_behind`;
  - **(b) the open that finds `library.json` damaged judges no personal best and says so**
    (`library.unreadable`, `LIBRARY_UNREADABLE_NOTICE`). The default: that open only; what it
    writes is unchanged (the index is rewritten from this session's row, the damaged bytes kept as
    ruling (d) says), so the next open is judged against that one row. An index whose entries are
    all invalid rows still reads as empty with no notice. To reverse: drop the
    `library.unreadable` check before the load's upsert (`LibraryController.update_library`);
  - **(c) the same heat under another file name is one session for the focus list.** The default:
    a focus item whose baseline is this heat (`library.same_heat`) and the same stored day reads as
    set this session, never as a verdict against itself (`focus._set_on_this_heat`); a session
    an hour later still asks for its record. To reverse: drop that branch from `focus.verdict`;
  - **(d) a damaged store file is kept in a copy of its own.** The default: for library, marks,
    session records and saved tracks, bytes that read as EMPTY go to `<file>.damaged.bak`, then
    `.damaged.2.bak`, then `.damaged.3.bak`; at the cap the third slot is replaced, so the first
    copy is never overwritten, and bytes a slot already holds are not copied again
    (`_jsonstore.keep_damaged`). Only when no damaged slot can be written does that one save fall
    back to `<file>.bak`. A newer-version file, the library's pre-migration copy and a tracks file
    with one bad entry still go to `.bak`. Clear library removes the damaged copies of its three
    stores (not tracks) only when it wrote its own `.bak`. Nothing restores from a damaged copy; a
    `.bak` left by an older version is never touched. focus.json, prefs.json and sidecars keep
    their own guards unchanged. To reverse: call each store's `_copy_to_backup` again in the four
    `_backup_unsafe` and drop the `remove_damaged` calls in the three `clear`s;
  - **(e) one Library row per recording.** The default: inside the 12 h outing window, a stored
    row is ANOTHER recording when chapter order and the clocks rule it out
    (`library._other_outing`): this open's first kept fix is in a chapter no later than the row's
    and the row starts more than `_START_SLACK_MS` (60 s) before it, or it is in a chapter no
    earlier and the row starts more than `_END_SLACK_MS` (10 min) after this open's last fix.
    That open then takes its own `@date` key, as a recording more than 12 h apart already did. No
    key format changes, nothing migrates, and rows an older build merged are not un-merged.
    Measured upgrade behaviour (#805): the recording the merged row holds keeps it and is shown
    every mark and record written while merged, the other recording's included; the other
    recording's next open is a first open under a new key with no marks and no record, and its PB
    is announced again against the merged row ("Your fastest session logged here … before your
    later sessions here" when it was the faster and earlier one; "0.14 s off your personal best
    there" when slower). The rule rests on the cleaner's first kept fix (`load._clean`): a change
    that moves it more than 60 s later would split every stored row on its next open, so
    `test_the_first_kept_fix_does_not_move` pins it at 25,700 ms on the seeded synthetic
    recording. To reverse: return False from the chapter-order branch of `_other_outing`;
  - **(f) refused or deferred, with reasons.** Re-keying a renamed recording is not done: a
    rename is still a second row, and its marks and record stay under the old name (a file name is
    the key, and a re-key would rewrite every store; open for the owner, as "Renamed chapter files
    are treated as separate recordings" already is). Un-merging rows an older build merged is not
    possible from stored data: a merged row keeps one recording's numbers and one key for both
    recordings' marks and records.
- **Baselines re-cut**: none. No golden leaf moved, and no pixel pin on another page was re-pinned.
- **Process.** The release QA drove the merged tree (with #805's head, 47a0e1ec) offscreen: the
  real window, one process per launch, five launches sharing ONE jailed store folder
  (`PACER_APP_SUPPORT_DIR`, the resolved path printed and checked first in every process), the
  inert media stand-in, synthetic recordings only.
  - **The headline claims**: the moved recording's lines came back (a carry, its notice, a sidecar
    written beside it, the old one byte-identical); the same-named recording 5 h later got its own
    row (#805); a renamed copy read "Focus list · 3 corners, set from this session" (#803); with
    `library.json` cut to 200 bytes between launches, the next open said "your Library couldn't be
    read — library.json is damaged, so no personal best was judged on this open", its damaged
    bytes went to `library.json.damaged.bak` and `library.json.bak` was untouched (#803, #804).
  - **Combined, never checked before**: X (`GX019001.MP4`, demo circuit, 15 laps) opened, its
    start line dragged, a mark and a record added, quit. Its MP4 alone moved to another folder,
    relaunch: lines carried, best lap 44.950 s before and after, one row, X's mark and record
    still shown. Y, another recording named `GX019001.MP4` 5 h later at the same track: its own
    row (`GX9001@2026-06-01`), "Best lap 0:45.239 at Synthetic demo circuit, 0.29 s off your
    personal best there (0:44.950)", no mark or record, its own lines, no sidecar written. Quit,
    `marks.json` cut to 40 bytes by hand, relaunch, a mark added: the 40 damaged bytes in
    `marks.json.damaged.bak`, no `marks.json.bak`. Clear library: `.bak` copies of the three
    stores (2 rows, the one new mark, X's record), the damaged copy removed. Restore…: 2 rows, 1
    mark, 1 record back, and no `*.damaged*.bak` left.
  - **The demo**: the text dump of the Stats summary, the laps summary and table, the Video sync
    row and Coaching's headline, theme, actions and rows, from v0.38.0's `studio/` and from this
    tree on the pinned demo, is byte-identical (7,603 bytes), and so is its HTML report (22,982
    bytes).
- **Found in this release's QA, not fixed** (it is how identity is decided, which this release
  does not change). After the damaged-library open above, the Library held one row, Y's, under
  the plain key `GX9001`, the key X's mark and record are filed under. On the next launch Y showed
  X's mark and record, and X, opened after it, took `GX9001@2026-06-01` and showed none. A damaged
  index loses which same-named recording owned the plain key.
- **Known gaps, not fixed** (each touches what a store writes or how identity is decided, or was
  not reached).
  - A renamed recording makes a second row, and its marks and record stay under the old name.
  - Same-named recordings still merge into one row when they are two cameras within 60 s,
    back-to-back with the later one stored first and starting within 10 min of the earlier one's
    end, or a different recording opened from a later chapter only. Whether a GoPro restarts its
    file numbering after a card format is not established.
  - A Library row older than the last line edit carries no lines (only after a failed Library
    write).
  - The saved-tracks warning says "Nothing was thrown away", although at the cap the third damaged
    copy can be replaced.
  - A newer-version or pre-migration copy can still overwrite a Clear's `.bak`.
  - The next open after a damaged library is judged against a one-row index; and the
    plain-key finding above.
  - An open after `marks.json` was damaged says nothing on screen: the marks list is empty, and
    only the session log names the file (unchanged by this wave).
- **The media.** One capture run took the demo stills at this pull request's version bump
  (277b9e23) from a copy of the pinned demo (d769608b…); no demo was rendered and no export ran.
  `accuracy.png`, `debrief.png`, `hero.png`, `map.png`, `moments.png`, `og.png` and `quickest.png`
  came out byte-identical to the committed files and are recorded at 0.39.0. `lapstrip.png` came
  out as the same capture as 0.33.0 to 0.38.0 (6ab69639…), with the same 442 pixels of axis-label
  anti-aliasing against the committed file, which is kept under a waiver renewed at 0.39.0.
  `report.png` again could not be drawn in the release agent's sandbox (SIGTRAP); the demo's HTML
  report is byte-identical between v0.38.0's studio/ and this tree, so the 0.35.0 picture is kept
  under a renewed waiver. A demo render of the two real-footage Stats shots from v0.38.0's
  studio/ and from this tree is byte-identical for both (`data-trust` 95e9c346…, `ideal-lap`
  ed4513ac…), so their waivers are renewed, and so are those of `overlay.jpg`, `best-lap.jpg` and
  `best-lap.mp4` on unchanged export code. `og.png` is unchanged, so the social preview needs no
  re-upload.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display. `report.png`'s re-capture needs the web
  view outside the sandbox. The full gate, the soak and the smoke run after this pull request, on
  its CI and once locally by the coordinator.
- **Open for the owner** (most important first).
  - **Rulings (a) to (e) are the orchestrator's defaults**, each reversible as written above; (a)
    writes a new file next to a recording on an open, (d) new files in the user's own store
    folder, and (e) changes which Library row a same-named recording gets.
  - **Ruling (f)'s renamed recording** (re-key, or keep a second row) is his call.
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The coaching figures of three real recordings have never run in their per-recording
    checks.**
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.
  - Carried from section 41, untouched by 0.39.0's diff: the rename-onto-a-name-with-rows limit,
    Restore… being a swap, a Clear while a store file is absent, compare off after a Coaching-row
    re-pair, and export cancel not driven; and section 40's carried list as written there.

---

## 43. Recorded at the 0.40.0 release, 2026-12-02

- **v0.40.0 is a minor release**: 3 pull requests, #809 to #811, Wave 37 of the campaign section 8
  records, whose lens was the first five minutes: what a stranger sees walking the demo
  (`pixi run studio -- --demo`) from its landing through the grid, the charts, compare and the
  g-meter. All three change what a user sees. This release's pull request adds no fix.
  - #809: the Δ chart's hover readout and an unknown track's start-line cue are no longer cut off
    by the edge of their plot (ruling (c)). Measured on the demo with lap 4 picked: the readout was
    up to 30.3 px past the top and 86.4 px past the right at 1280×800, now 0; the cue on a
    mirrored synthetic circuit was 23.5 px past the bottom, now 0.
  - #810: the g-meter switched on while paused shows its dot and number at once, in compare's
    second pane too (ruling (d)); it showed the rings of a recording with no g until ▶. The same
    pull request measured, on the real player, that the chart hero's "Δideal +0.30 s" after a lap
    pick is the hero at rest, not a defect (ruling (e)).
  - #811: the debrief leads with its finding (rulings (a) and (b)). Reviewed once; the fix round
    made one primary button on the page and added the compact form.
- **Rulings this wave** (the orchestrator's defaults, acting as CTO under the owner's standing
  delegation, section 32; the owner can reverse each):
  - **(a) the debrief leads with its finding.** The default: the hero's empty left column, under
    BEST LAP and its speed key, repeats the page's first RANKED row as a card
    (`coaching_panel.FindingCard`): its corner, time lost, count and sentence come from that row's
    own builders (`_corner_cell`, `_lost_cell`, `_reach_cell`, `_reason_cell`), so it says no new
    number or word, and its Jump does what the row's does. It never shows a level or unranked
    corner (`finding_opp`), and it hides rather than overlap or clip anything: the full card needs
    a hero of `FINDING_FULL_MIN_HERO_PX` (254 px on the demo circuit), the compact card (cells and
    Jump, no sentence) `FINDING_COMPACT_MIN_HERO_PX` (230 px), and under that there is no card and
    the page is as before. On the demo the finding is first read at 24.6 % of the page's height at
    1280×800 (was 93.0 %) and 21.6 % at 1440×900 (was 93.8 %). This decides the question section
    37 left open ("Where the finding sits on the debrief"). To reverse:
    `coaching_panel.HERO_LEADS_WITH_FINDING = False`, which gives a page byte-identical to 0.39.0's;
  - **(b) one primary button on the debrief.** The default: the card's Jump is the page's one
    amber button while the card shows, and the first row's Jump is drawn as every other row's;
    when the card does not show, row 0's Jump is the primary, as before (`_sync_primary`). To
    reverse: let `_sync_primary` set row 0's Jump primary whatever the card does;
  - **(c) a hover readout or cue is placed inside its plot.** The default: it keeps its usual
    place (the Δ readout above and right of the sample, the start-line cue below the line) and
    flips side only when that place does not fit (`PlotsView._keep_hover_label_inside`,
    `MapView._clamp_provisional_label`). To reverse: drop those two calls;
  - **(d) an instrument switched on while paused shows the current value at once.** The default:
    the g-meter's toggle hands the dial the playhead's g (`CentralView._feed_gmeter_now`), and in
    compare pane B's upkeep runs once (`CompareController.retick`). To reverse: drop
    `_feed_gmeter_now`'s call on the toggle;
  - **(e) measured, not changed.** The chart hero follows the lap under the playhead and reads
    Δideal, while the Laps table reads Δbest and the hero does not name its lap: a wording question
    left open (#810 measured the smallest honest change, the lap named in the hero's tail, which
    needs its width floor re-measured). Ranked by the sweep and not done: DATA TRUST's small text,
    the grid map's small track, the Library's two stacked empty states, and the shortcut glyph
    sizes.
- **Baselines re-cut**: none. No golden leaf moved, and no pixel pin on another page was re-pinned.
- **Process.** The release QA drove the merged tree (main with #811's head, 57c2a5b9) offscreen:
  the real window, themed, one process and one window at a time, each in its own jailed store
  folder (the resolved path printed and checked first), the inert media stand-in, the demo from a
  copy of the pinned file and synthetic recordings of its circuit.
  - **The headline claims**: the demo lands with the full card at both 1280×800 and 1440×900
    (card at x 16, y 175, 228×79 in the page; row 0 at 93.0 % and 93.8 %), its text equal to row 0,
    one amber button, the card's (#811). The Δ readout at the curve's highest and last samples lies
    inside its plot at both sizes (#809). The g-meter switched on while paused shows its dot and
    number, the dot equal to the playhead's g (#810).
  - **Combined, never checked before**: on the landing, the CARD's Jump emitted what row 0's does
    (C1 at 101.4 m) and left the debrief for the grid on the Corners tab, with the best lap, lap 13,
    under the playhead and a seek asked for C1's entry (607.163 s; the inert player does not move
    the playhead). The Δ chart then reads lap 13 against the ideal, and its readout at the highest
    (925 m) and last (961 m) samples is inside the plot. The g-meter on, paused: dot and "0.0 g"
    (0.05 g). C: compare, pane B's dial fed (`seen` true); at 1440×900 it is on screen, at
    1280×800 each video pane is too small for a dial, by design. Esc does not leave a whole-lap
    compare (C does, as before); the docked Coaching page then has no card and one primary, "Jump
    to C1". The demo opened again lands on the same card, equal to row 0, with one amber button.
  - **Other landings at 1280×800**: two synthetic recordings of the demo circuit with three habits,
    the second opened after the first: the first lands with the full card (hero 291 px), the
    second, with the 3-corner focus list carried and "Mark both dry", with the compact card (hero
    243 px, card 228×55). A one-lap recording does not land on the debrief, and a debrief forced on
    it has no card.
  - **The demo**: the text dump of the Stats summary, the laps summary and table, the Video sync
    row and Coaching's headline, theme, actions and rows, from v0.39.0's `studio/` and from this
    tree on the pinned demo, is byte-identical (7,603 bytes), and so is its HTML report (22,982
    bytes). The card repeats row 0; the rows' text is unchanged.
- **Known gaps, not fixed.**
  - A second-session landing with a carried 3-corner focus list at 1366×768 still has no card
    (hero 211 px, under the compact card's 230).
  - While the card shows, the bottom row's Jump is plain: that row is told apart by its place and
    its red time lost.
  - The chart hero's Δideal beside the table's Δbest, and its unnamed lap (ruling (e)).
  - One frame of a sideways scrollbar after some Stats resizes.
  - Playback and the g-meter were checked with a software-decoded or inert player only.
- **The media.** One capture run took the demo stills at this pull request's version bump
  (4940ee15) from a copy of the pinned demo (d769608b…); no demo was rendered and no export ran.
  `debrief.png` changed, as #811 said it would: it differs from 0.39.0's only in the card's region
  under BEST LAP (logical x 16 to 229, y 213 to 289 of the 1092×856 crop) and in the first row's
  Jump (x 870 to 956, y 800 to 838), now plain; it is committed and recorded at 0.40.0, and the
  README's and FIRST_LAP's alt text now name the card. `accuracy.png`, `hero.png`, `map.png`,
  `moments.png`, `og.png` and `quickest.png` came out byte-identical and are recorded at 0.40.0;
  `og.png` is unchanged, so the social preview needs no re-upload. `lapstrip.png` came out as the
  same capture as 0.33.0 to 0.39.0 (6ab69639…), with the same 442 pixels of axis-label
  anti-aliasing, and the committed file is kept under a renewed waiver. `report.png` again could
  not be drawn in the release agent's sandbox (SIGTRAP); the demo's HTML report is byte-identical
  between v0.39.0's studio/ and this tree, so the 0.35.0 picture is kept under a renewed waiver. A
  demo render of the two real-footage Stats shots from v0.39.0's studio/ and from this tree is
  byte-identical for both (`data-trust` 95e9c346…, `ideal-lap` ed4513ac…), so their waivers are
  renewed, and so are those of `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` on unchanged
  export code.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display. `report.png`'s re-capture needs the web
  view outside the sandbox. The full gate, the soak and the smoke run after this pull request, on
  its CI and once locally by the coordinator.
- **Open for the owner** (most important first).
  - **Rulings (a) to (d) are the orchestrator's defaults**, each reversible as written above; (a)
    changes the first page the demo shows and its published picture.
  - **Ruling (e)'s wording question**: whether the chart hero names its lap, and Δideal beside the
    table's Δbest.
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The coaching figures of three real recordings have never run in their per-recording
    checks.**
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.
  - Carried from section 42, untouched by 0.40.0's diff: a renamed recording is a second Library
    row, and the rest of section 42's open list as written there.

---

## 44. Recorded at the 0.41.0 release, 2026-12-02

- **v0.41.0 is a minor release**: 2 pull requests, #813 and #815 (#815 carries #814 whole: #814's
  CI was red on one declaration #815 fixes, so the two went in as one), Wave 38 of the campaign
  section 8 records, whose lens was the grid and its honesty at a glance: what the four-panel
  window and the Stats page tell a reader before they read a sentence. All of them change what a
  user sees. This release's pull request adds no fix.
  - #813: the chart hero names its lap (ruling (a)), the Library's empty state is one state
    (ruling (b)), and the Stats page shows no frame of a sideways scrollbar after a resize (ruling
    (c)). Measured before it: a 7 px sideways range right after 1440×900 → 1100×1300, 163 px
    (demo) and 247 px (one lap) after 2560×1400 → 1440×900, 170 / 254 px with the lap column at
    its narrowest.
  - #815 (with #814): DATA TRUST leads each row with its verdict (ruling (d)), and the GPS-quality
    strip sees the dropouts the ⚠ flags (ruling (e)). On a synthetic recording with 0.6 s holes at
    the line on 5 of 6 laps, DATA TRUST said "GPS dropout: at 5 of 6 laps" and, two rows below,
    "GPS quality good over all 6:09 of the footage"; it now says "GPS quality over 6:09 of footage:
    5 dropouts (3 s), the rest good · 5 of 6 laps contain a dropout or a second below good". No lap
    time, delta, Session number or stored file moves: the change reads the ⚠'s spans and writes
    nothing.
- **Rulings this wave** (the orchestrator's defaults, acting as CTO under the owner's standing
  delegation, section 32; the owner can reverse each):
  - **(a) the chart hero names its lap.** The default: the readout over the charts leads with the
    lap it reads, in the status line's words, "lap 13 · Δideal +0.30 s   whole lap", painted in the
    tags' dim ink and kept out of its `text()`, so every reader of the readout still reads the Δ
    first. The hero's floor goes from 354 to 371 px and the charts header's need from 520 to 537
    px, under the toolbar's 553, so the charts column's floor and the window's minimum do not
    move. Not during a corner compare: there the line would need a 400 px box, the header 566 px,
    and every window would lose 13 px of drag range, while the seam caption under the videos
    already names both laps. The hero stays on Δideal by design: the "vs ideal" chip governs it
    (ON = Δ to the ideal lap, OFF = Δ to the best lap), which decides section 43's ruling (e)
    question about the lap; whether Δideal beside the table's Δbest needs words stays open. To
    reverse: make `central_view._hero_lap_prefix` return ""; to name the lap in a corner compare
    too, drop its corner-tag test there (the column floor then rises to 566 px);
  - **(b) the Library's empty state is one state.** The default: with no rows, the three empty
    per-row lines and the progression chart (title and plot) are hidden and the empty card takes
    the room; over the demo the card leads with the debrief's own sentence (`DEMO_DEBRIEF_LINE`).
    With rows, the dialog is unchanged (grabs at 1 and 3 rows byte-identical). To reverse: show
    those parts again in `LibraryDialog` and stop passing `empty_lead`;
  - **(c) the Stats page shows no frame of a sideways scrollbar.** The default: when the range is
    not 0 right after the reflow, `StatsView._finish_layout` finishes the layout inside the resize
    (deepest layouts first), so the first read is 0. It costs those resizes 7.5–24 ms in the
    handler (was 1.4–4.9 ms); the resize and four event-loop rounds take 43–90 ms (was 43–94 ms),
    so the work moved rather than grew. To reverse: remove its one call in `resizeEvent`;
  - **(d) DATA TRUST leads with its verdict.** The default: each row's verdict words are set in
    semibold and a tone, the rest of the sentence in the dim note ink, and not one word changes
    (`text()`, the tooltip and the accessible strings are main's). The tone map as merged: green
    only for a weighed "agree" / "agrees" and for "GPS quality good" on a session with no dropout
    lap and a clean clock; plain (bold, no hue) for a clean clock ("GPS9 true clock"),
    "corrected" and a hedged agreement (scale not weighed); amber with a drawn ⚠ for every flagged
    row's count and each caution reason; red with a drawn × for no GPS and for DISAGREE. Colour is
    never the only cue between tones: the words are the verdict, and ⚠ / × are drawn, never text
    (in the colour-blind palette caution's hue sits 1.07:1 from the plain text, so the mark carries
    it). To reverse: `stats_trust.VERDICT_FIRST = False`, which draws the card pixel for pixel as
    0.40.0 did;
  - **(e) the GPS-quality strip sees dropouts, by the dropout rule's own definition.** The default:
    one definition of a hole, the ⚠'s (`Session.lap_dropout_spans` over the valid laps, no second
    threshold), crossed onto the strip's clock with `media_clock.without_gps_lag().to_media`; a
    GOOD or MODERATE second such a span touches becomes "no fix" on the bar, POOR stays POOR, and a
    lap with a hole is no longer graded good. The sentence must not overstate: a second covered by
    a counted dropout is reported once, as "N dropouts (T s)" (N spans, T their summed length),
    and "N s no fix" counts only no-fix seconds outside them. The marks band reads the graded strip,
    so a hole is a dropout mark and never also a degraded run. To reverse: have
    `Session.quality_timeline` return the graded strip (`_graded_timeline`);
  - **(f) measured, not changed.** The grid map's track fills 27–28 % of its pane at 1280×800,
    limited by height (a 764×192 canvas); it would fill 36 % if the toolbar and the colour bar
    moved out. "agree … within 1 %" can read green at a weak correlation (r = 0.41): whether
    "agree" is the right word there is open. On one synthetic recording a painted hole sat one
    cell early on the bar, probably an artefact of the fixture's even spread of fixes over a
    payload; not checked on real footage.
- **Baselines re-cut**: none. No golden leaf moved, and no pixel pin on another page was re-pinned.
- **Process.** The release QA drove the merged tree (main with #815's head, 42f356db) offscreen:
  the real window, themed, one process and one window at a time, each in its own jailed store
  folder (the resolved path printed and checked first), the inert media stand-in, the demo from a
  copy of the pinned file and synthetic recordings only.
  - **The headline claims**, on the demo at 1280×800 and 1440×900: the hero reads "lap 13 · Δideal
    +0.30 s whole lap" after the debrief, "lap 4 · …" with the playhead in lap 4 and "lap 13 · …"
    in lap 13, always the lap under the playhead (#813). The Library over the demo is one card
    whose body leads with the demo sentence, the progression chart hidden (#813). DATA TRUST keeps
    its words; "agree" and "agrees" are green, "GPS9 true clock", "corrected" and "8 s poor, 7 s
    moderate" plain bold (#815). The Stats page's sideways range read at once after 1280×800 or
    1440×900 → 1100×1300 and back is 0 (#813).
  - **Combined, never checked before**, at 1440×900 on `write_dropout_gopro`'s recording (laps 3
    and 4 holed for 3.2 s at C5): DATA TRUST has two amber rows, "⚠ at 2 of 6 laps" (GPS dropout)
    and "⚠ 2 dropouts (6 s), 8 s poor, 7 s moderate" (GPS quality, "· 2 of 6 laps contain a
    dropout or a second below good"), the cross-checks green, the rest plain: flagged at one
    glance. The bar paints two holes (7 and 6 px of its 499) under the two dropout marks, its
    tooltip ending in the same sentence. The hero names lap 3 and lap 5 with the playhead in each.
    A start line moved programmatically to C5's apex, where the holes' straight chords miss it,
    merges the two holed laps into one lap left out of the statistics: the ⚠ rows go (0 dropout
    laps), the sentence becomes "4 s no fix, 8 s poor, 7 s moderate, the rest good" with no lap
    count and a plain verdict, and the bar keeps only the 4 whole no-fix seconds (two 2 px holes),
    all in the same rebuild; Undo restores all three. Resized to 1100×1300 the sideways range read
    at once is 0. In the colour-blind palette the card keeps its ⚠ marks; its caution words are
    near the plain ink, as ruling (d) says.
  - **The demo**: the text dump of the Stats summary, the laps summary and table, the Video sync
    row and Coaching's headline, theme, actions and rows, from v0.40.0's `studio/` and from this
    tree on the pinned demo, is byte-identical (7,603 bytes), and so is its HTML report (22,982
    bytes).
- **Known gaps, not fixed.**
  - Most ⚠ rows show the mark twice, before the term and before the verdict.
  - Green differs from plain bold by colour and words only.
  - The items of ruling (f).
  - `og.png`, the social preview, still shows 0.40.0's unnamed hero (below).
  - A second-session landing with a carried 3-corner focus list at 1366×768 still has no card:
    the debrief's code is untouched since 0.40.0, where it measured 211 px under the 230 needed.
- **The media.** One capture run took the demo stills at this pull request's version bump
  (e19772f4) from a copy of the pinned demo (d769608b…); no demo was rendered and no export ran.
  `hero.png` and `quickest.png` changed, as #813 said they would: each differs from 0.40.0's only
  in the chart hero's line (logical x 659 to 949, y 362 to 382), now "lap 13 · Δideal +0.04 s";
  both are committed and recorded at 0.41.0, and the hero's alt text on the README and the landing
  page names the lap. `og.png`, composed from the hero, would differ the same way (4,937 pixels at
  the card's right edge), but it is also the repository's social preview, which this release does
  not re-upload, so the published 0.40.0 card is kept under a waiver that says exactly that.
  `accuracy.png`, `debrief.png`, `map.png` and `moments.png` came out byte-identical and are
  recorded at 0.41.0. `lapstrip.png` came out as the same capture as 0.33.0 to 0.40.0
  (6ab69639…), and the committed file is kept under a renewed waiver. `report.png` again could not
  be drawn in the release agent's sandbox (SIGTRAP); the demo's HTML report is byte-identical
  between v0.40.0's studio/ and this tree, so the 0.35.0 picture is kept. A demo render of the two
  real-footage Stats shots: `ideal-lap` is byte-identical (ed4513ac…), `data-trust` changes
  (95e9c346… to 2f8febc4…, 56,547 pixels, all in the verdict runs); the real-footage still cannot
  be re-taken here, so its waiver now says its verdict emphasis, and possibly its GPS-quality
  sentence, differ from today's card, unverified on that recording; its captions now say the app
  sets each verdict in bold and colour. `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` keep
  their waivers on unchanged export code.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display. `report.png`'s re-capture needs the web
  view outside the sandbox. The full gate, the soak and the smoke run after this pull request, on
  its CI and once locally by the coordinator.
- **Open for the owner** (most important first).
  - **This release changes what the app STATES about GPS quality on a recording with dropouts**
    (rulings (d) and (e)), checked on synthetic recordings only.
  - **Rulings (a) to (e) are the orchestrator's defaults**, each reversible as written above.
  - **The social preview**: re-capture `og.png` with `--only og` and re-upload it, or keep 0.40.0's.
  - **Ruling (f)'s word question**: "agree" at r = 0.41.
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The coaching figures of three real recordings have never run in their per-recording
    checks.**
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.
  - Carried from section 42, untouched by 0.41.0's diff: a renamed recording is a second Library
    row, and the rest of section 42's open list as written there.

---

## 45. Recorded at the 0.42.0 release, 2026-12-02

- **v0.42.0 is a minor release**: 1 pull request, #817, Wave 39 of the campaign section 8 records,
  whose lens was "agree must be earned": whether the two cross-check rows of Stats ▸ DATA TRUST
  say "agree" only where the measurement earns the word. It changes what a user reads, not what
  the app computes. This release's pull request adds no fix.
  - #817: on synthetic recordings with a fault added inside `synth_gopro`'s own IMU, run through
    the real `Session.load` and the real card, an IMU reading 48 % of the true cornering plus
    0.55 g of 0.3–3 Hz sway read green "agree · the g-meter's cornering force matches the GPS
    path's within 1 %" at r = 0.48, an IMU 1.65 s late read green "within 10 %" at r = 0.46, and a
    GPS path reference 31 % off read green "agrees · … within 30.9 %". They now read "loose fit ·
    the g-meter's cornering follows the GPS path's only loosely (r = 0.48), so their sizes were not
    compared" (plain), the same at r = 0.46, and "gyro agrees, path off · the gyro counts one full
    turn per lap within 0.7 %, the GPS path only within 30.9 % (outside ±10 %) …" (amber, ⚠). A
    clean recording's two rows are character for character what 0.41.0 said.
- **Rulings this wave** (the orchestrator's defaults, acting as CTO under the owner's standing
  delegation, section 32; the owner can reverse each):
  - **(a) "agree" on the IMU↔GPS row needs fit as well as size.** The rule: the row says "agree"
    only when the check passes (`CrossCheck.ok`, unchanged) AND the lateral correlation is at least
    `gmeter.AGREE_MIN_CORR`. The default applied: 0.7 (r² ≈ 0.5). The evidence: every clean
    synthetic fixture measured has r ≥ 0.82; the validation doc's real kart figures are 0.89–0.97;
    every measured cell where noise faked the size had r ≤ 0.70. Unknown: where real recordings
    fall between 0.4 and 0.7 (a helmet camera, a flexible mount, a sway-prone camera), and how
    often. Below 0.7 the row makes no size claim — no "same size", no "within N %" — because there
    the RMS size counts noise as cornering; it states the loose fit, r, and that the sizes were
    not compared, in plain bold (no hue), weighed or not. To reverse: set `gmeter.AGREE_MIN_CORR`
    back to the old floor, 0.4 (`gmeter._LAT_CORR_MIN`);
  - **(b) "agrees" on the Rotation row needs both turn counts inside ±10 %.** The rule: green
    "agrees" only when the gyro's AND the GPS path's per-lap closed-lap figures are within the
    check's existing band (`rotation._LOOP_MIN` / `_LOOP_MAX`, ±10 %, reused by name: no new
    threshold). The default applied: since `ok` already holds the gyro to that band, only the path
    can be out while `ok` is true; then the row reads "gyro agrees, path off", amber with ⚠ and
    the row's caveat, naming both numbers — caution rather than plain because the path-derived rate
    is the app's own turning model. To reverse: drop the `path_out` branch in
    `TrustSection.refresh`;
  - **(c) display only.** The rule: neither ruling changes what the app computes or uses. The
    default applied: the 0.4 floor still decides whether the meter uses IMU g (`ok` and
    `gmeter_source()` are unchanged: in the loose band the meter still draws IMU lateral g), the
    rotation check's pass / fail is unchanged, and every computed number is unchanged. To reverse:
    nothing to undo; making the meter refuse a loose fit would be a new ruling, and would change
    which g source a recording uses;
  - **(d) a boundary is judged on the printed figure.** The rule: a row never contradicts its own
    number. The default applied: the IMU row's r is compared at two decimals (no "loose fit
    (r = 0.70)"), the path's error at one decimal (a printed "10.0 %" is inside; a caution row
    always prints more than 10.0 %). To reverse: compare the raw values in `CrossCheck.loose_fit`
    and `TrustSection.refresh`;
  - **(e) the log says what the card says.** The rule: the load log (`pacer.log`, what a bug report
    carries) and the card name a recording with the same word. The default applied: the IMU
    cross-check's log line and the card's hover say `[LOOSE FIT · IMU g used]` in the loose band,
    where they said `[AGREE]`; "IMU g used" keeps `ok`'s meaning on the line. Not covered: the
    rotation log line still says `[AGREE]` when the card says "gyro agrees, path off" (it states
    both closed-lap figures, "0.7% vs 30.9% off"); found at the release QA and listed below. To
    reverse: return `CrossCheck.summary()`'s old word;
  - **(f) measured, not changed.** The IMU row's "within N %" is the RMS ratio's distance from 1
    against a GPS-derived lateral that itself reads low: an exact mount reads "within 14 %", a
    mount 10 % low "within 3 %". Gating the size on the regression slope r × gain recovered the
    true scale within ~1.5 % in every synthetic cell, but it would change which g source the meter
    uses and re-anchor a band measured on real footage, so it needs footage. "match through the
    corners" is said down to a corner r of 0.6, the rotation check's own floor.
- **Baselines re-cut**: none. No golden leaf moved, and no pixel pin on another page was re-pinned.
- **Process.** The release QA drove the merged tree (main with #817's head, 8ea57703) offscreen:
  the real window, themed, at 1440×900, one process and one window at a time, each in its own
  jailed store folder (the resolved path printed and checked first), the inert media stand-in, the
  demo from a copy of the pinned file and synthetic recordings only.
  - **The demo**: DATA TRUST's words and tones are 0.41.0's, and the card's grab is pixel for pixel
    0.41.0's ("agree … within 15 %" and "agrees … within 0.6 %" green). The text dump of the Stats
    summary, the laps summary and table, the Video sync row and Coaching's headline, theme, actions
    and rows from this tree is byte-identical to 0.41.0's release dump (7,603 bytes), and so is
    the HTML report (22,982 bytes).
  - **A faulty IMU** (#817's cell: 48 % of the true cornering plus 0.55 g of sway): the row reads
    "loose fit · … only loosely (r = 0.48), so their sizes were not compared", plain bold;
    `ok` true, `gmeter_source()` "accl", the g-meter toggle's tooltip still says cornering g comes
    from the IMU, and the dial, played into a mid-lap instant of lap 4 at 30 Hz and paused, reads
    "1.4 g" (the series there: 1.64 g). The hover and the load log both say `[LOOSE FIT · IMU g
    used]`. The only flagged rows are the start/finish line and the track, which every
    `synth_gopro` recording raises (its circuit is in no track database).
  - **A GPS path 31 % off** (the path reference × 1.3): the rotation row reads "gyro agrees, path
    off · … the GPS path only within 30.9 % (outside ±10 %) …", amber with ⚠; besides the two
    `synth_gopro` rows it is the only flagged row, and the IMU row stays green "agree … within
    14 %". In the colour-blind palette the card keeps its ⚠ marks. The rotation log line says
    `[AGREE]` with both figures (ruling (e)).
  - **Combined, never checked before**: the faulty IMU on `write_dropout_gopro`'s recording (laps 3
    and 4 holed for 3.2 s at C5), composed in a few lines because the fixture keeps `synth_gopro`'s
    IMU. The card tells one story: "⚠ at 2 of 6 laps" (GPS dropout, amber), "⚠ 2 dropouts (6 s),
    8 s poor, 7 s moderate … · 2 of 6 laps contain a dropout or a second below good" (GPS quality,
    amber), "loose fit … (r = 0.48)" plain, rotation green "agrees … within 0.8 % over 6 closed
    laps"; the Video sync row is the dropout fixture's own, as in 0.41.0. `ok` true, the meter on
    IMU g.
- **Known gaps, not fixed.**
  - The rotation log line says `[AGREE]` where the card says "gyro agrees, path off" (ruling (e)).
  - The items of ruling (f); where real recordings fall between r = 0.4 and 0.7.
  - Most ⚠ rows show the mark twice, before the term and before the verdict.
  - Green differs from plain bold by colour and words only.
  - Section 44's ruling (f) items that stand: the grid map's track fills 27–28 % of its pane, and a
    painted GPS hole sat one cell early on a synthetic recording (unverified on real footage).
  - `og.png`, the social preview, still shows 0.40.0's hero without its lap prefix (below).
  - A second-session landing with a carried 3-corner focus list at 1366×768 still has no card.
- **The media.** The demo stills were captured at this pull request's version bump (7267b025) from
  a copy of the pinned demo (d769608b…); no demo was rendered and no export ran. Every demo still
  is byte-identical to the committed file: `accuracy`, `debrief`, `hero`, `map`, `moments` and
  `quickest` are recorded at 0.42.0. `lapstrip.png` came out as the same 6ab69639… capture and the
  committed file is kept under a renewed waiver. `og.png` re-captures as 0.41.0's re-capture did
  (c90a7b74…), still differing from the published card only in the hero's lap prefix, and is kept
  untouched under a renewed waiver. `report.png` was not re-captured; the demo's HTML report is
  byte-identical to 0.41.0's, so the 0.35.0 picture is kept. Demo renders of the two real-footage
  Stats shots are byte-identical to 0.41.0's (`ideal-lap` ed4513ac…, `data-trust` 2f8febc4…).
  The `data-trust.png` still's caption gives lateral r = 0.96 and a rotation agreement within
  2.7 %, so both rows' words there are unchanged by this release, unverified on the recording
  itself; its waiver says so. `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` keep their waivers
  on unchanged export code. A capture run that took `ideal` and `trust` before `map` and `hero` in
  one process moved the map key to the other corner and narrowed the Δ chart's axis gutter; the
  stills above come from runs without them, as at 0.41.0.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display. The full gate, the soak and the smoke
  run after this pull request, on its CI and once locally by the coordinator.
- **Open for the owner** (most important first).
  - **This release changes what the app STATES about its two cross-checks** (rulings (a), (b)),
    checked on synthetic recordings only; whether real recordings land in the loose band is
    unmeasured.
  - **Rulings (a) to (e) are the orchestrator's defaults**, each reversible as written above.
  - **The social preview**: re-capture `og.png` with `--only og` and re-upload it, or keep 0.40.0's.
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The coaching figures of three real recordings have never run in their per-recording
    checks.**
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.
  - Carried from section 42, untouched by 0.42.0's diff: a renamed recording is a second Library
    row, and the rest of section 42's open list as written there.

---

## 46. Recorded at the 0.43.0 release, 2026-12-02

- **v0.43.0 is a minor release**: 2 pull requests, #819 and #820, Wave 40 of the campaign section 8
  records, whose lens was "the dial says the data": whether the g-meter's number, and the line the
  load log writes beside a card, state what the data under them says at the playhead. Both change
  what a user sees; #820 also changes what an exported video's dial shows. This release's pull
  request adds no fix.
  - #819: the dial's number is the radius of its dot, total g through a per-feed low-pass (α 0.3,
    about 0.1 s at the 30 Hz tick), and a paused playhead gets one feed. So a dial sought within a
    lap or paused after playing kept part of where it had been: on a synthetic lap "0.5 g" over a
    playhead at 1.561 g, "1.2 g" over 0.323 g; on the demo "0.3 g" over 1.066 g. Paused, it now
    reads the playhead's own sample; playing, it is the low-pass it was, and the g-meter toggle's
    tooltip says so. The rotation check's load-log line says `[GYRO AGREES, PATH OFF]` where the
    card says "gyro agrees, path off", and the card's hover names the row's word.
  - #820: `Session.g_at_time` read the dial's braking/acceleration g, the GPS speed derivative laid
    on the g grid by telemetry label, through the stamp map that places the accelerometer's
    lateral, so it ran ahead of the playhead by that map's correction. Against the same-instant
    value: 0.035 → 0.0065 g rms on the 12-minute demo, 0.172 g rms (0.718 g worst) → 0.0067 g rms
    in the last ten minutes of a 100-minute synthetic at 27 ppm. A GPS-only meter, GPS content in
    both columns, read both through the same map: at 5800 s of that synthetic the longitudinal
    read +0.279 g against +0.005 g at that instant and the lateral +0.777 g against +0.644 g; both
    are now read at the playhead's instant.
- **Rulings this wave** (the orchestrator's defaults, acting as CTO under the owner's standing
  delegation, section 32; the owner can reverse each):
  - **(a) a paused dial shows the playhead's own g, unsmoothed.** The default: when the video is not
    playing, the feed re-seeds the dial's low-pass on the playhead's sample (`DialFilter.set_g(…,
    settle=True)`), in the main pane and compare's pane B, and the tick re-feeds once on a pause.
    Playing, the dial is the low-pass it always was, and the toggle's tooltip says "smoothed over
    about 0.1 s while the video plays, the playhead's own value when paused". The exporter feeds
    without `settle`, so no exported pixel changes by this ruling. To reverse: pass
    `settle=False` in `CentralView._feed_gmeter` and in compare's pane-B feed;
  - **(b) each g column is read on the clock its content lives on.** The rule: the accelerometer's
    lateral is IMU content on its media stamps and is read through the stamp map
    (`without_gps_lag().to_media`), the very sample it was; GPS-derived content (the
    longitudinal on an IMU meter, both columns on a GPS-only meter) is read at the playhead's
    telemetry time. This moves the dial's longitudinal live and burned into exported video. To
    reverse: have `Session.g_at_time` read both columns at the stamp map's sample again (drop
    `long_t` and the GPS-only branch), which brings back the run-ahead measured above;
  - **(c) the golden baseline was re-cut for `g_at_time`'s longitudinal and total leaves only.** 800
    leaves moved, all `g_at_time[][1]` and `g_at_time[][2]`, 400 in `gopro` and 400 in
    `gopro_sectors`; the largest move is 0.151 g (`root.gopro.g_at_time[75][1]`). No lateral leaf
    and no other family moved: lap corner grip, the g-g envelope, grip utilisation, the corner
    report's grip median, the g-g cloud and the lateral bands are the previous baseline's values,
    and the truth matrix is unchanged. To reverse: with (b), re-cut the baseline back;
  - **(d) one drift-corrected axis for the g series and the lap windows: measured and refused**
    (`studio/docs/refused-2026-09.md` §48). Moving the IMU content onto the stamp map's axis removes
    the label join's ramp (≤ 0.02 s over 12 minutes, 0.16 s over 100 minutes at 27 ppm), but at
    27 ppm over 100 minutes it moved the per-corner grip error only from +4.0 … +6.0 to
    +4.6 … +5.5 points, made the recording mean worse at 100 ppm (+4.83 → +7.10), and would move
    seven golden leaf families and re-open #303's measured choice. What reopens it: a real long
    recording where per-corner grip visibly walks across the session, measured against the path
    (`rotation.measure_lag` on early against late laps), by more than the corner grip's own
    lap-to-lap spread;
  - **(e) exported video's dial changes with this release, and the published export stills were
    not re-rendered or checked.** The burned dial's longitudinal (and the total built from it) now
    reads the GPS speed derivative at the frame's own telemetry instant. On `overlay.jpg`,
    `best-lap.jpg` and `best-lap.mp4`, from real footage, a fresh export would read it one stamp-
    map correction earlier: about 0.02 s plus 1.6 ms per minute of recording at 27 ppm, derived
    from the synthetics' fitted constant and the camera's rate, not measured on that recording.
    The difference in g is the speed derivative's change over that span: small on a straight,
    larger at a braking onset late in a long recording. The lateral is the same sample. No export
    ran and nothing was re-rendered; the three keep their waivers, which now say this. To reverse:
    as (b).
- **Baselines re-cut**: the golden baseline's 800 `g_at_time` longitudinal and total leaves, in #820
  (ruling (c)). No pixel pin on another page was re-pinned.
- **Process.** The release QA drove this tree offscreen: one real window, themed, at 1440×900, in one
  process, in a jailed store folder (the resolved path printed and checked first), with the inert
  media stand-in made to report each seek's position, on a copy of the pinned demo; then one
  window-less load of a synthetic recording.
  - **Paused**: at three playheads of lap 13 (614.56, 628.05 and 641.53 s) the dial's dot equals
    `g_at_time` exactly and its number is that |g| at one decimal ("0.1 g", "0.1 g", "1.8 g").
  - **Playing**: 30 ticks at 30 Hz into a braking onset (612.38 s, −0.47 g): every feed was the
    playing (unsettled) one, and its longitudinal against the same-instant GPS speed derivative
    is 0.0075 g rms (0.027 g at most, the nearest-sample pick) over that second, where the
    stamp map's read is 0.062 g rms (the map's correction there is 0.039 s). The playing dial read
    "1.7 g" over a series at 1.729 g.
  - **Combined, never checked before**: paused at that onset, the dial reads the playhead's g
    exactly; compare on (lap 13 against lap 12, each pane sought to its lap's start): pane A's dial
    equals `g_at_time` at its playhead (603.34 s) and pane B's at its own (558.17 s), two different
    values; compare off: the dial equals `g_at_time` at the playhead again.
  - **The rotation line**: the path-off synthetic (its GPS path reference ×1.3) logs `rotation
    cross-check [GYRO AGREES, PATH OFF] …` with both closed-lap figures ("0.7% vs 30.9%").
  - **The demo**: the text dump of the Stats summary, the laps summary and table, the Video sync row
    and Coaching's headline, theme, actions and rows from this tree is byte-identical to 0.42.0's
    release dump (7,603 bytes), and so is the HTML report (22,982 bytes).
- **Known gaps, not fixed.**
  - The IMU lateral still leads the GPS path by a small constant on the stamp map (+0.072 / +0.040 s
    on the two real recordings in `media_clock`'s table); this release moved only GPS content.
  - The playing dial is smoothed (about 0.1 s) and trails at corner entries.
  - No test pins the exported dial's longitudinal on a real session: every export test drives a
    stand-in session or a constant g.
  - Synthetic recordings carry no accelerometer content delay, so they cannot check the lateral's
    alignment.
  - Section 45's gaps that stand: the IMU row's "within N %" against a low-reading GPS lateral;
    most ⚠ rows show the mark twice; green differs from plain bold by colour and words only; the
    grid map's track fills 27–28 % of its pane; a painted GPS hole one cell early on a synthetic
    recording; a second-session landing with a carried 3-corner focus list at 1366×768 has no card.
  - `og.png`, the social preview, still shows 0.40.0's hero without its lap prefix (below).
- **The media.** The demo stills were captured at this pull request's version bump (60dd554f) from a
  copy of the pinned demo (d769608b…); no demo was rendered and no export ran. Every demo still is
  byte-identical to the committed file: `accuracy`, `debrief`, `hero`, `map`, `moments` and
  `quickest` are recorded at 0.43.0, and so is `lapstrip.png`: in a run that took only the shots
  needing no recording, its capture is the committed file byte for byte (f31324a3…), where the
  captures from 0.33.0 to 0.42.0 came out 6ab69639…, 442 pixels of axis-label anti-aliasing away;
  its waiver is dropped (why those runs differed was not checked). `og.png` re-captures as 0.41.0's and 0.42.0's re-captures did (c90a7b74…), still
  differing from the published card only in the hero's lap prefix, and is kept untouched under a
  renewed waiver. `report.png` was not re-captured; the demo's HTML report is byte-identical to
  0.42.0's, so the 0.35.0 picture is kept. Demo renders of the two real-footage Stats shots are
  byte-identical to 0.42.0's (`ideal-lap` ed4513ac…, `data-trust` 2f8febc4…). `overlay.jpg`,
  `best-lap.jpg` and `best-lap.mp4` keep their waivers under ruling (e): their dial's longitudinal
  would differ in a fresh export, unmeasured.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display, and playback was a stand-in player. The
  full gate, the soak and the smoke run after this pull request, on its CI and once locally by the
  coordinator.
- **Open for the owner** (most important first).
  - **This release changes what the dial shows, live and in exported video** (rulings (a), (b),
    (e)), checked on synthetic recordings only.
  - **Rulings (a) to (e) are the orchestrator's defaults**, each reversible as written above.
  - **The social preview**: re-capture `og.png` with `--only og` and re-upload it, or keep 0.40.0's.
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The coaching figures of three real recordings have never run in their per-recording
    checks.**
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.
  - Carried from section 42, untouched by 0.43.0's diff: a renamed recording is a second Library
    row, and the rest of section 42's open list as written there.

---

## 47. Recorded at the 0.44.0 release, 2026-12-02

- **v0.44.0 is a minor release**: 3 pull requests, #822, #823 and #824, Wave 41 of the campaign
  section 8 records, whose lens was "what leaves the app says what the window says": whether a file
  or card that leaves the app states the qualifiers the window states about the same numbers, and
  whether it is written the way any other app's save would be. All three change what a user gets;
  #823 also changes the permissions of files written outside the app's folder. This release's pull
  request adds no fix.
  - #822: the lap channels CSV gains three columns appended after every channel, `lap`, `flag` and
    `quality`, holding the laps CSV's own cells for that lap (empty on a verified clean lap, `[p]`
    on provisional timing, the trailer's `excluded-…` word for a ⊘ lap). "Inspect this number…"
    ▸ Copy as CSV writes the re-derived value as a plain number (it printed `np.float64(…)`), and
    two rows appended after `source`: `recording` (the first chapter's stem) and `timing` (the
    `[p] provisional timing: …` sentence, empty on verified timing). The HTML report carries an
    invisible `<meta name="generator" content="Pacer Studio x.y.z">`.
  - #823: the lap times CSV, lap channels CSV and HTML report (`export_data.write_file`) were
    created owner-only (0600); a new one now gets what a plain `open(path, "w")` gives under the
    umask (0644 under 022), and a file already at the target keeps its own mode. A failed export
    names the path the user chose and the system's reason (it named a hidden `.….part` temp), with
    advice only where a look at the disk confirms the cause and "Nothing was written." only where
    the writer knows it; the status line leads with the file name and reason. A legal name of about
    250 characters exports (the temp's 19 extra characters made it fail).
  - #824: the lap-strip card, the report (which embeds it) and the Lap race card said "1 other
    start/finish crossing was too brief to count as a lap." on every recording measured, including
    the demo, which leaves no lap out. It was the piece the core opens at the crossing that finishes
    the last lap and never closes (2 samples, 0.000 s, 0 m on every recording measured).
    `_signal.closed_lap_ids` is the one rule that leaves it out; real slivers between two crossings
    are still counted, now exactly (a seeded jitter loop: 4, where it said 5), and the Laps tab says
    the card's sentence too when no lap is left out.
- **Rulings this wave** (the orchestrator's defaults, acting as CTO under the owner's standing
  delegation, section 32; the owner can reverse each):
  - **(a) an exported file states every qualifier the window states about its numbers, by appended
    columns or rows only.** The channels CSV carries the laps CSV's own `lap`/`flag`/`quality`
    cells as its last three columns; Copy as CSV carries `recording` and `timing` as its last two
    rows; no existing column or row moved, so a reader by name or by position is unaffected. A
    reader that parses every cell of a channels row as a number now fails on the two text columns;
    #822's docstring and this release's notes say so. To reverse: drop the three columns in
    `write_channels_csv` and the two rows in `Provenance.to_csv`;
  - **(b) exported CSV and HTML files take the user's umask default instead of owner-only.** This
    changes files written OUTSIDE the app's own folder: on a default Mac setup they become
    readable by other accounts on the Mac. Files already exported are untouched, and an export over
    a file already at the target keeps that file's mode (make it 0600 once and re-exports stay
    0600; a umask of 077 makes every new export 0600). The app's own stores keep their modes. To
    reverse: `os.fchmod(fd, 0o600)` unconditionally after `write_file` opens its temp;
  - **(c) PNG cards and the library backup keep main's write behaviour.** An atomic (rename) rewrite
    of those was built in an earlier revision of #823 and measured to replace a symlinked target
    (leaving the real file stale), fail in a read-only folder holding a writable file, let a backup
    land on `library.json` outside the store lock, and make a new backup of a 0600 index 0644; it
    was reverted before merge, and a guard test pins that both PNG savers and the backup still write
    through a symlink. Left as it was: on a full disk a failed backup or PNG save can truncate an
    existing file. To reverse: a PR of its own that designs symlinks, read-only folders, hard
    links and the backup's privacy in;
  - **(d) the open last piece is not a crossing: one shared count.** `closed_lap_ids(n)` (every
    piece but the last) feeds `lap_table.too_brief_count`, and that one count feeds the card, the
    report, the Laps strip and, when a lap is excluded, DATA TRUST's "Statistics use" row;
    `Session.race_tracks` builds the race field from the same rule. To reverse: count
    `range(lap_count())` again in `too_brief_count` and `race_tracks`, which brings back the
    sentence on every recording;
  - **(e) refused by the coordinator without a refusals-page section, because nothing was built**:
    a time zone on the clock times exported files print, and moving the default export folder off
    the recording's own folder (that one is the owner's call). Neither was measured; each reopens
    with a request or a measurement.
- **Baselines re-cut**: none. No golden figure moved (lap timing is untouched) and no pixel pin on
  another page was re-pinned; #824 re-floored two Lap race fit tests by planting the sentence they
  were measured with (`test_race_controller`).
- **Process.** The release QA drove this tree offscreen: one real window, themed, at 1440×900, in
  one process per recording, each in its own jailed store folder (the resolved path printed and
  checked first), with every export through its real File ▸ Export action and the save panel,
  name prompt and warning box patched to answer inside the lane folder; on a copy of the pinned
  demo and on an unknown-track synthetic (14 laps, 1 chapter). The process umask was 022.
  - **Modes**: laps CSV, channels CSV and report came out 0644 on both recordings; 0.43.0's tree,
    the same run on the demo, wrote all three 0600. The lap-strip card (demo) 0644, as before.
  - **The channels CSV**: on the demo (lap 13, 452 rows) its last three cells are `13`, empty,
    empty on every row; on the unknown track (lap 13, 452 rows) `13`, empty, `[p]`; each equals the
    laps CSV's `lap`/`flag`/`quality` for that lap. Its channel columns are 0.43.0's byte for byte,
    and the demo's laps CSV is byte-identical to 0.43.0's.
  - **A read-only folder** holding an older `x_laps.csv`: the box read "Could not write
    <folder>/ro/x_laps.csv" / "Permission denied. Pacer Studio isn't allowed to write in the folder
    “ro”. Choose another folder and export again. Nothing was written."; the status line "export
    failed: x_laps.csv — Permission denied — in <folder>/ro"; the old file intact and no temp
    left. 0.43.0's tree named `.x_laps.csv.<random>.part` in both.
  - **The brief-crossing sentence**: on both recordings the lap-strip card's line, the Laps strip,
    DATA TRUST's row and the Lap race card's line are empty, the race field leaves the open piece
    out, and no report says "too brief"; on the demo 0.43.0's tree had the sentence on the card and
    the race card, and the open piece (id 14) in the race field.
  - **Combined, never checked before**: on the unknown track, the channels CSV exported provisional
    (`[p]`), its mode set to 0640, then File ▸ Save as track (timing turns verified), then the
    channels CSV exported again over the SAME file: same lap (13), same 452 rows and channel
    columns, the markers now empty, the mode still 0640. Then "Inspect this number…" on lap 13's
    Time cell through the table's own context-menu handler ▸ Copy as CSV: `recording` GX019001,
    `timing` empty, `re-derived` a plain number, no `np.float64(` anywhere.
  - **The demo**: the text dump of the Stats summary, the laps summary and table, the Video sync row
    and Coaching's headline, theme, actions and rows is byte-identical to 0.43.0's release dump. Its
    HTML report, exported through the menu by 0.43.0's tree and by this one, differs in exactly two
    lines: the added generator tag, and the embedded lap-strip card, which is 0.43.0's published
    `lapstrip.png` (f31324a3…) there and the re-captured one (49ecfebd…) here.
- **Known gaps, not fixed.**
  - On a full disk, a failed library backup or PNG card save can still truncate an existing file
    (ruling (c)).
  - A CSV or report export replaces a symlink at the target rather than writing through it, as
    before.
  - DATA TRUST says nothing about real brief crossings when no lap is excluded (its row exists only
    beside an excluded lap); the card and the Laps tab do.
  - An inspect panel already open when the start line is dragged copies its old numbers.
  - No export guards against spreadsheet formula injection from a file name.
  - The channels CSV's `g_long`/`g_lat` headers carry no unit or sign convention.
  - Nothing exported visibly names the app version; the report's tag is invisible.
  - The default export folder is the recording's own folder.
  - Section 46's gaps that stand, as written there.
- **The media.** The demo stills were captured at this pull request's version bump (c0ac47ef) from
  a copy of the pinned demo (d769608b…); no demo was rendered and no export ran. **`lapstrip.png`
  was re-captured** (f31324a3… → 49ecfebd…): 5,237 pixels differ, all in one band (x 72–733,
  y 1195–1219 of 1080×1350), the legend's last line "1 other start/finish crossing was too brief to
  count as a lap." gone, nothing else changed. `accuracy`, `debrief`, `hero`, `map`, `moments` and
  `quickest` are byte-identical to the committed files and recorded at 0.44.0. `og.png` re-captures
  as 0.41.0's to 0.43.0's did (c90a7b74…) and is kept untouched under a renewed waiver.
  `report.png` could not be re-captured (the headless web view stopped on SIGTRAP again); its
  waiver now names the two differing lines, the lap strip being below the picture's first screen.
  Demo renders of the two real-footage Stats shots are byte-identical to 0.43.0's (`ideal-lap`
  ed4513ac…, `data-trust` 2f8febc4…). **`data-trust.png`, from real footage, still shows "1 other
  start/finish crossing was too brief to count as a lap."** in its "Statistics use" row; by #824's
  measurement that is the open piece, so on that recording 0.44.0 most likely drops the sentence
  (or names one fewer); unverified, kept under a waiver that says so. `overlay.jpg`, `best-lap.jpg`
  and `best-lap.mp4` keep their waivers: no video-export code changed.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display. The full gate, the soak and the smoke run
  after this pull request, on its CI and once locally by the coordinator.
- **Open for the owner** (most important first).
  - **This release changes what Pacer writes outside its own folder** (ruling (b)): exported CSVs
    and reports are no longer owner-only.
  - **Rulings (a) to (e) are the orchestrator's defaults**, each reversible as written above; the
    default export folder (e) is his call.
  - **`data-trust.png`** still prints the sentence #824 removed; re-shooting it needs his recording.
  - **The social preview**: re-capture `og.png` with `--only og` and re-upload it, or keep 0.40.0's.
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The coaching figures of three real recordings have never run in their per-recording
    checks.**
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.

---

## 48. Recorded at the 0.45.0 release, 2026-12-02

- **v0.45.0 is a minor release**: 3 pull requests, #826, #827 and #828, Wave 42 of the campaign
  section 8 records, whose lens was "the file that goes wrong": what the app opens, says and writes
  when a recording is damaged, has GPS over only part of it, or arrives beside things that are not
  recordings. All three change what a user gets; #826 also adds a field to the Library store and
  opens recordings 0.44.0 refused. This release's pull request adds no fix.
  - #826: a chapter `Session.load` cannot chain (cut short, no permission, gone, a complete video
    with no GoPro telemetry) is skipped with its own reason (`ingest.chapter_refusal`,
    `session.skip_reasons`) and the rest loads; before, the whole recording was refused and the
    dialog blamed the intact chapter 1. A skipped chapter follows the missing-chapter rules: between
    two that loaded it is a gap (`chapters.absent_chapters`), so no first-open verdict, no Library
    row and the wait clause; at either end the recording starts later or ends earlier. DATA TRUST
    ("Chapter not read", or "Break in series" for a gap), the report header ("Not read") and the
    copied summary ("Not read:") say which chapter and where; every PB sentence, the share card's
    mark, and the Library and welcome rows carry "chapter N not read"; the Library row records
    `"unread": [n]`. The video chip names the recording's own chapter number when a chapter was
    skipped. Every real-footage check and probe loads through `Session.load_whole`
    (`chapters.whole_or_raise`), which refuses exactly the kinds `Session.load` refused before.
  - #827: on a recording where more than 25 % of the footage had no usable GPS fix, the IMU↔GPS
    cross-check is computed only where both exist and says what it covered; with under 35 s of
    driving on GPS it says "not checked"; a recording with no GPS trace says its accelerometer was
    not used, and why, where it said "no accelerometer in this recording". Which g is shown, its
    series, `g_at_time` and every export are unchanged on every recording measured (synthetic).
  - #828: several items handed over at once (a drop, several command-line files, a folder) open the
    first that can be opened, in the order given after grouping into recordings; the notice says
    which it opened only once the load has landed, and names what was set aside and why; if nothing
    opens, one message names each. A folder on the command line opens as when dropped. File ▸ Open
    writes its last folder only after a successful open.
- **Rulings this wave** (the orchestrator's defaults, acting as CTO under the owner's standing
  delegation, section 32; the owner can reverse each):
  - **(a) a chapter that cannot be read is skipped, not fatal.** The recording opens without it and
    the status line, DATA TRUST, the report and the summary name the file and its reason. When no
    chapter can be chained the load still fails, naming the first chapter refused with that file's
    own reason. To reverse: in `Session.load`, raise on the first `ingest.chapter_refusal` instead
    of adding it to `skip_reasons` (0.44.0's behaviour; not-video chapters were skipped then too);
  - **(b) a skipped middle chapter withholds the verdict as a missing chapter does; a skipped first
    or last chapter keeps it, with the qualifier.** The middle case is the existing missing-chapter
    rule (`chapters.absent_chapters` → `part_of_recording`): no first-open verdict, no PB moment,
    no Library row. At either end every lap is timed right, so the verdict stands, and every PB
    sentence carries "— chapter N not read" (short form) or ", among the laps that could be read —
    chapter N could not be" (long form). The owner has never ruled on a missing LAST chapter. To
    reverse for it (withhold the verdict instead): one line in `chapters.absent_chapters`, which
    now leaves a skipped chapter past the last one loaded out of the chapters it counts as absent;
  - **(c) the Library store gains a field, `"unread": [n]`**, the chapter numbers a load could not
    read. It is written only when a chapter was skipped, so a whole recording's row is byte for
    byte unchanged. 0.44.0 and older read such a row, keep every other field and drop `unread` on
    their next save of the Library (any upsert); its PB sentences then carry no qualifier until a
    build with #826 opens the recording again. A stored row is kept back from a load that read
    less only when it shows it covered more: its first-fix clock (`start_ms`) earlier by more than
    `library._START_SLACK_MS` (60 s), then more valid laps stored than measured now
    (`library._covered_more`). Residual: on a row 0.44.0 wrote with the same 0-byte chapter, a
    start-line edit that lowers the valid-lap count is held back once; the next open that measures
    at least as many laps replaces it. To reverse: stop writing the key in `Session.library_entry`
    (a row that holds it keeps it until it is rewritten);
  - **(d) the cross-check on partial GPS: the verdict comes from the overlap, the SOURCE does not
    move.** Above `gmeter.PARTIAL_GPS_MIN_SHARE` (0.25 of the footage with no usable fix) the
    verdict, n, r and gain use only samples inside the GPS trace and within
    `PARTIAL_GPS_MAX_GAP_S` (1.0 s) of a fix; under `CROSS_CHECK_MIN_OVERLAP_S` (35 s) of moving
    overlap there is no verdict. Which g is shown is still decided by 0.44.0's whole-recording
    check. The three constants were measured on synthetic recordings only. Cutting the span on
    every recording, not only above the threshold, was measured and not done: it moves 14 leaves of
    the golden gate's `gmeter_cross` (7 families, in its `gopro` and `gopro_sectors` phases; n
    147,000 → 138,582, lateral r 0.88374 → 0.88307; re-measured at this release with the threshold
    set to 0) and the demo's published cross-check figures (n 147,800 → 139,401). To reverse:
    `PARTIAL_GPS_MIN_SHARE = 1.0`;
  - **(e) several items at once: the first that opens wins, the others are named.** Every item the
    user named (dropped or typed) that was set aside is named with its reason; items a folder
    held that `ingest.recording_carries_telemetry` proves are not recordings (ordinarily the app's
    own exports beside a recording, and stray non-video files) stay unmentioned, unless nothing
    opens. To reverse: drop the `quiet` test in `StudioWindow._open_recordings`, so a folder's
    every item is named;
  - **(f) refused by the coordinator without a refusals-page section, because nothing was built**:
    repairing a truncated chapter; admitting `.360`, `.MOV` or `.LRV` files; a GPS-clock
    continuity check between chapters of two different outings that share a GoPro number. Each
    reopens with a request or a measurement.
- **Baselines re-cut**: none. No golden figure moved; no pixel pin on another page was re-pinned.
  #827 re-pinned the rows of one bundled clip with no GPS (`karma.mp4`) in
  `test_data_trust_verdicts`, `test_accelerometer_without_gps` and `test_central_view_realqt`, each
  with its reason; #828 changed the expected notices in `test_import_ergonomics` and
  `test_whole_recording_doors`, listed in its body.
- **Process.** The release QA drove this tree offscreen: one real window, themed, in one process
  per case, each with its own store folder (the resolved path checked first), every open through a
  real door (File ▸ Open with the file dialog patched, a drop through `dropEvent` with real mime
  data, or the command line), on synthetic recordings of at most 6 laps and 3 chapters, inert media.
  - **A truncated last chapter** (3 chapters, 6 laps, at a named circuit with a prior best of
    0:45.000): it opens chapters 1 and 2, no dialog; the notice "Best lap 0:45.278 at Atlantic Test,
    0.28 s off your personal best there (0:45.000) — chapter 3 not read · Skipped GX039301.MP4
    (incomplete copy): the recording ends at chapter 2" (1,100 px, inside the bar's 1,251 px at
    1280×800); DATA TRUST "Chapter not read" and the report's "Not read" row "1 chapter could not
    be read and was left out (chapter 3, GX039301.MP4: its telemetry track couldn't be read, so the
    copy is probably incomplete), so the recording ends at chapter 2 and its last minutes are
    missing"; the debrief's line ends ", among the laps that could be read — chapter 3 could not
    be."; the Library row 4 laps, best 45.278, `"unread": [3]`, labelled "· chapter 3 not read".
    The whole chapter put back and re-opened: the row is replaced (6 laps, best 44.874), the field
    and the qualifier gone.
  - **A truncated middle chapter** at the named circuit, timing verified: it opens chapters 1 and 3;
    no Library row; the notice "Skipped GX029301.MP4 (incomplete copy): your PB and focus list wait
    until chapter 2 can be read; the recording jumps across it", its wait clause ending at 602 px
    of 1,251 at 1280×800.
  - **A filed whole recording, then chapter 3 replaced by a 0-byte file** and re-opened: "Skipped
    GX039301.MP4 (not video): the recording ends at chapter 2", 4 valid laps; the 6-lap row and its
    best 44.874 are kept and `library.json` is byte-identical.
  - **GPS only in the last 20 %** (2 chapters, 4:39): DATA TRUST "IMU↔GPS cross-check: agree · the
    accelerometer's cornering force matches the GPS path's within 14 % (checked over the 0:39 of
    driving with GPS; 80 % of the 4:39 of footage had no usable GPS fix)" and "g-meter: GPS lateral
    · GPS-derived longitudinal — the accelerometer is not shown: 80 % of the 4:39 of footage had no
    usable GPS fix, and without GPS its forward and sideways axes cannot be found". The g series
    and `g_at_time` hash as 0.44.0's (a `git archive v0.44.0` copy run on the same file): source
    gps, times 243c4858…, lateral 1edba25a…, longitudinal 528eca17…, `g_at_time` 2de8e021….
  - **No GPS at all**: "g-meter: the accelerometer was not used: there is no GPS trace to check it
    against or to tell its forward from its sideways axis — lateral g, braking g and grip are
    unavailable."; the g-meter button is disabled with the same reason; the only g figure on the
    Stats page is the coasting method's fixed 0.03 g band in two help tooltips.
  - **Several items**: junk + a recording dropped on the welcome: the recording opens, no dialog,
    the notice ending "Opened recording 9301 · 3 chapters; set aside GX010002.MP4 (not video)."; the
    same over that session with another recording: "… Opened recording 9302 · 3 chapters; set
    aside notes.MP4 (not video)."; junk + junk over a session: one dialog "Pacer Studio couldn't
    open a recording. / None of these could be opened: GX010002.MP4, notes.MP4 (not video). / Your
    loaded session is unchanged.", the same session object, lap pick and playhead.
  - **Combined, never checked before**: a FOLDER dropped on the welcome holding a 3-chapter
    recording whose chapter 3 is cut short and whose GPS starts at 40 % of its length, a complete
    video with no telemetry named as the app names its exports, and a text file named `notes.MP4`.
    It opened chapters 1 and 2, no dialog; the notice "Skipped GX039302.MP4 (incomplete copy): the
    recording ends at chapter 2 · unknown track — start/finish line was auto-fitted; drag it into
    place to fix lap timing; your PB and debrief wait for it" (1,175 px, whole at 1280×800), naming
    neither the export nor the text file (ruling (e)); DATA TRUST "Chapter not read" as above for
    GX039302.MP4, "IMU↔GPS cross-check: agree · … within 14 % (checked over the 1:39 of driving
    with GPS; 60 % of the 4:10 of footage had no usable GPS fix)", "g-meter: GPS lateral ·
    GPS-derived longitudinal — the accelerometer is not shown: 60 % of the 4:10 of footage had no
    usable GPS fix, …"; no Library row (an unknown track's first open waits). Every sentence is
    true of that file: 149 s of the 250 s loaded had no fix (59.6 %), and the g shown hashes as
    0.44.0's on chapters 1 and 2. 0.44.0 refused that recording outright.
  - **The demo**: the text dump of the Stats summary, the laps summary and table, the Video sync row
    and Coaching's headline, theme, actions and rows is byte-identical to 0.44.0's, as are its laps
    CSV and its Library row, exported and stored through the window. Its HTML report, exported
    through the menu by 0.44.0's tree and by this one, differs only in the generator line.
- **Known gaps, not fixed.**
  - The lap across a skipped middle chapter is excluded from bests, but the recording is timed as
    if the gap were not there.
  - The Library's PB chart and its "N PBs" line do not mark a partial row.
  - The share card's mark overruns with four skipped chapters or two-digit chapter numbers.
  - A GPS-derived dial sits frozen at its edge value outside the GPS span. On a recording whose own
    whole-recording check still trusts the accelerometer (a synthetic locking 60 s in, 32 % without
    a fix), the accelerometer dial before the lock is split along a held heading, as before.
  - With several clauses, a status line can still clip its later ones at 1280×800: the skip and PB
    clauses come first and stay visible; the unknown-track clause and "Opened …; set aside …" come
    after them.
  - A recording that loads with no laps counts as an open and stops a multi-item open.
  - Chapters of two different outings sharing a GoPro number are still joined in silence.
  - `.360`, `.MOV` and `.LRV` files are refused without a word.
  - Section 47's gaps that stand, as written there.
- **The media.** The demo stills were captured at this pull request's version bump (2a4df21f)
  from a copy of the pinned demo (d769608b…); no export ran. Every demo still is byte-identical to
  the committed file and recorded at 0.45.0: `accuracy`, `debrief`, `hero`, `lapstrip`, `map`,
  `moments`, `quickest`. `og.png` re-captures as 0.41.0's to 0.44.0's did (c90a7b74…) and is kept
  untouched under a renewed waiver. `report.png` could not be re-captured (SIGTRAP in the headless
  web view again); the report differs from 0.44.0's only in the generator line. Demo renders of
  the two real-footage Stats shots are byte-identical to 0.44.0's (`ideal-lap` ed4513ac…,
  `data-trust` 2f8febc4…); on the demo, which has full GPS, the IMU row's words are unchanged.
  `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` keep their waivers: no video-export code changed.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display. The full gate, the soak and the smoke run
  after this pull request, on its CI and once locally by the coordinator.
- **Open for the owner** (most important first).
  - **This release changes what Pacer opens and what it writes to its Library** (rulings (a) to
    (c)): a recording with a chapter that cannot be read opens where it was refused, and its row
    carries `unread`, which older versions drop.
  - **Rulings (a) to (f) are the orchestrator's defaults**, each reversible as written above; a
    missing LAST chapter (b) is his call.
  - **The partial-GPS threshold and floor (d) rest on synthetic recordings only.**
  - **`data-trust.png`** still prints the sentence #824 removed; re-shooting it needs his recording.
  - **The social preview**: re-capture `og.png` with `--only og` and re-upload it, or keep 0.40.0's.
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The coaching figures of three real recordings have never run in their per-recording
    checks.**
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.

---

## 49. Recorded at the 0.46.0 release, 2026-12-11

- **v0.46.0 is a minor release**: 3 pull requests, #830, #831 and #832, Wave 43 of the campaign
  section 8 records, whose lens was "one playhead, every surface": after an edit, a jump or a
  marker drag, whether every surface that names a lap or an instant names the one the video is at.
  None changes a number, a stored file or anything the app writes; all three change what the
  window shows. This release's pull request adds no fix.
  - #830: after a re-cut (a start-line or sector edit, its Undo, clear sectors, revert, a reference
    load or clear) `CentralView.rebuild_derived_views` ends with `_reapply_playhead`, which re-reads
    the hero, the Laps table's ▶ row, the map highlight and marker, the chart cursors, the readout
    strip, the live readout and the g-meter lap at the playhead's instant in the same pass. On the
    two-chapter synthetic the hero said "lap 4 · Δideal +0.52 s" with the paused playhead in the new
    lap 5, and now says "lap 5 · Δideal +0.15 s". After a start-line re-time the charts, Corners tab
    and strip follow a playhead paused inside a lap at once (ruling (b)). A mark jump (`.`, `,`, a
    Marks row) into another lap takes the charts there (`CentralView.follow_jump`); into a lap the
    charts already draw it keeps the pick (ruling (c)). The map key is re-placed when the map
    canvas itself resizes (the speed legend under it hiding or coming back), not only the panel.
  - #831: in a compare, paused, a map-marker drag, a mark jump into lap A and, in a cross compare,
    a Coaching or Stats MOMENTS Jump move pane B by the slider's pairing rule
    (`CompareController.fanout_seek_b`); on the demo circuit the panes had been 171, 297 and 53 m
    apart on track after the marker drag, `.` and a Marks row, and are now within 0.01 m. A compare
    played to lap A's end holds pane A 1 µs inside the lap's end (`timeline.LAP_END_INSIDE_S`), so
    the hero, the ▶ row and the map name lap A there (they named the next lap, "lap 7 · Δbest 0.00
    s" under lap 6's charts), and C off at that point stays on lap A.
  - #832: a map-marker drag lands on `Timeline.drag_time`: anywhere in the piece of driving it is
    in at once, and only the nearby part of the adjacent piece. Dragged across a finish line it
    continues into the next lap (it jumped back to the same lap's start, −46 s on the demo); in the
    out-lap and the tail it stays there (it teleported into a racing lap up to 644 s away); in a
    compare it stops at lap A's end and start. A seek aimed inside a compare's lap window lands
    inside it (`PlayerPane._kept_in_window`; it landed up to 1 ms before lap A's start, the hero
    naming the lap before). The shortcut card lists the marker drag, ↑/↓ and PageUp/PageDown in the
    Laps table; Home/End were measured not to move the pick and are not listed.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; the owner can reverse each):
  - **(a) the video's instant is the truth.** An edit never moves the video, and after any re-cut
    every surface re-derives from the playhead's instant in the same pass as the re-cut. Cost: one
    re-apply per drop or Undo (none per drag step, none at idle); a start-line drop that follows the
    playhead redraws the charts twice, +7 % on one drop (0.134 → 0.144 s, median of 5, on the
    demo). To reverse: drop the `_reapply_playhead` call at the end of
    `CentralView.rebuild_derived_views` (the surfaces then keep the old cut's lap until the video
    moves, as at 0.45.0);
  - **(b) AMENDMENT of section 41's ruling (a).** That ruling was a coordinator's default, not an
    owner ruling, and this amendment changes what the user sees. The selection after a start-line
    re-time is still the two fastest laps; but when the playhead is paused inside a lap, the charts,
    the Corners tab, the readout strip and the table selection follow it at once in the same pass:
    its lap plus the comparison lap the auto-follow pairs it with, the cursor on it. That is what
    the first play or seek after the edit already did. In the out-lap, the tail or with no laps the
    two fastest stay drawn, cursor hidden, as before; a sector edit's kept pick is unchanged. To
    reverse: pass `follow=False` to `_reapply_playhead` in `rebuild_derived_views` (the readouts are
    still re-read; the charts stay on the two fastest until the next play or seek);
  - **(c) a jump into a lap the charts already draw keeps the pick.** A mark jump into any lap of
    the pick, not only its first, seeds the follow with that lap and points the Corners tab at it,
    leaving the pick and its order as the user made them (a pick of laps 4 and 9 stays so on a
    jump into lap 9; the PR's first version replaced it with lap 9 and the best). A jump into a lap
    not drawn clears the follow, so the charts go there as playing across the boundary does. To
    reverse: in `CentralView.follow_jump`, clear `_playback.followed_lap` on every jump;
  - **(d) a paused compare pairs pane B through every door by the slider's rule; a playing one
    does not.** A marker drag, a mark jump into lap A and a cross compare's Coaching and Stats
    Jumps call `fanout_seek_b`, once per drained seek (one per tick, never per mouse-move). While
    playing nothing changed: the panes run on lap time, and the live distance lock stays refused
    (section 34, refused-2026-09: a dual seek measured 765 ms). Lap A's end belongs to lap A: pane A
    parks `timeline.LAP_END_INSIDE_S` (1 µs) inside the window's end, read by
    `PlayerPane._on_position`'s clamp and the compare scrub's right edge; outside compare nothing
    reads it, and a lap's end instant still names the next lap. To reverse: remove the four
    `fanout_seek_b` calls (`ScrubController.drain_marker_seek`, `CentralView.follow_jump`,
    `StudioWindow._jump_to_opportunity`, `CentralView._on_stats_moment_jump`), and
    `LAP_END_INSIDE_S = 0` puts the parked end back on the next lap;
  - **(e) the marker drag goes where the pointer is, along the drive** (`Timeline.drag_time`). The
    candidates are the whole piece of driving the marker is in (a lap, the out-lap, a gap, the
    tail) and, of the pieces next to it, the part within `timeline.DRAG_SPAN_S` = 10 s of the
    marker's instant. Inside the piece the pick is the plain nearest point (inside a lap exactly
    `nearest_time_in_lap`'s answer); between two pieces whose nearest points are within
    `timeline.DRAG_PASS_TOL_M` = 5 m of the same distance from the pointer, the one nearer in time
    wins; a neighbour's point wins outright only when more than 5 m nearer. A drag's memory lives
    from the press to the release. In a compare the same pick is clamped to lap A's window. Both
    constants were measured on synthetic recordings only (the demo, the two-chapter synthetic, a
    dropout synthetic, and figure-8, hairpin and circle shapes): 10 s crosses a line continuously
    (a one-move drag past a finish steps 6 s) and is under a quarter of the demo's shortest lap
    (44.95 s); 5 m is about half a track's width, well above the ~1 m lap-to-lap GPS scatter. Cost:
    a drag step 5 → 17–19 µs. To reverse in part: `DRAG_SPAN_S = 0` keeps every drag inside the
    piece it started in; whole: `MapView.take_marker_seek` back to `nearest_time_in_lap`;
  - **(f) seek rounding changed ONLY inside a compare's lap window.** A seek aimed inside the window
    that truncation to the millisecond would land before its start moves up to the window's first
    millisecond (`PlayerPane._kept_in_window`); every other seek still truncates, as before.
    Rounding every seek up was measured to move `test_compare_pass_clips`' pinned loop-restart
    millisecond and was not done, so outside a compare a mark placed exactly on a lap's start still
    lands up to ~0.9 ms early (measured: −0.892 ms), the hero naming the previous lap. To reverse:
    return `local` unchanged from `_kept_in_window`.
- **Baselines re-cut**: none. No golden figure moved; no pixel pin on another page was re-pinned.
  #830 changed `test_change_of_mind`'s start-line test to park the playhead in the out-lap first
  (ruling (b)) and the landing pages' "260+" to "280+ CTest registrations"; #831 changed
  `test_compare`'s two lap-window expectations by `LAP_END_INSIDE_S`; #832 the help card's row
  count (54 → 57) and declared `PlayerPane._kept_in_window` in `test_media_clock`'s crossings.
- **Process.** The release QA drove this tree offscreen: one real window, themed, in one process per
  case, each with its own store folder (the resolved path checked first), on a demo generated
  locally by `studio/dev/make_demo.py` (byte-identical to the pinned one, d769608b…) and a default
  two-chapter synthetic, with the stand-in player made to report each seek back, advance when
  played and load a chapter it is switched to; marker drags went through pyqtgraph's own
  `TargetItem.mouseDragEvent`; ⌘Z, `.`, `,` and C were driven through the handlers their keys call.
  After each step every surface was read as displayed (the playhead's lap, the hero, the ▶ row, the
  table selection, the map highlight and marker, the charts and cursor, the Corners tab, the
  strip; in a compare both panes' times, laps and track positions, the badges and the seam).
  - **A start-line edit that renumbers the playhead's lap** (demo, lap 4 picked, paused 30 % in,
    the line put half a lap on): every surface on lap 3, the hero "lap 3 · Δideal +0.86 s" (re-read
    at that instant: +0.860), charts laps 3 and 12, cursor on; ⌘Z: every surface on lap 4, "lap 4 ·
    Δideal +0.57 s", charts laps 4 and 13. On the two-chapter synthetic no line placement tried
    renumbered the lap at 30 %; every surface agreed after each.
  - **Mark jumps** (demo): lap 2 picked, `.` to a mark in lap 13: every surface on lap 13, charts
    lap 13 with the cursor; a pick of laps 4 and 9, a Marks row into lap 9: every surface on lap 9,
    the pick kept as laps 4 and 9.
  - **Marker drags** (demo and the two-chapter synthetic): across lap 5's finish in 15 moves, lap 6,
    +0.009 s / +0.006 s from the aim; 6 s along the out-lap and 4 s along the tail, staying there
    (0.05 s from the aim at most), no lap named; two and three drags in a row in laps 3 and 9, each
    within 0.05 s of its aim, on the lap aimed at.
  - **Compare** (demo, lap 6 against lap 13): a marker drag, `.` into lap A, played to lap A's end
    (pane A −1 µs from it), a drag past lap A's end (held there) and back past its start (+0.28 ms
    inside it): pane B within 0.01 m of pane A on track after each, badges equal and opposite, every
    surface on lap 6.
  - **Combined, never checked before** (demo): laps 4 and 8 picked, paused 30 % into lap 4; the
    start line moved half a lap (the playhead's lap renumbered 4 → 3: every surface on lap 3,
    charts laps 3 and 12); C on without moving the playhead (lap 3 against lap 12; pane A put at
    lap 3's start, as entering a compare does; both panes 0.17 m in); the marker dragged past lap
    A's end (held 1 µs inside it, both panes at 960.99 m); a mark placed in lap A: `.` said "no
    more marks ahead" (the mark was behind the playhead) and `,` went to it (473.87 / 473.85 m);
    played to lap A's end (pane A −1 µs from it); C off (every surface on lap 3, "Δideal +0.95 s");
    ⌘Z the line edit (the playhead's instant is in lap 4 again: every surface on lap 4, "Δideal
    +0.65 s"). After each step every surface named the same lap, and in compare the two panes were
    at the same place on track (0.02 m apart at most).
  - **The demo**: the text of the Laps, Stats and Coaching pages (every label, button, table cell
    and tooltip), its laps CSV and its Library row, written and stored through the window, are
    byte-identical to 0.45.0's (a `git archive v0.45.0` copy run on the same generated demo); its
    HTML report differs only in the generator line.
- **Known gaps, not fixed.**
  - A single mouse-move covering about 10 s or more of driving across a finish line still jumps to
    the same lap's start, as before (in a compare, to lap A's start).
  - From early in a lap, pointing just before the line lands on the previous lap's end.
  - With the pointer resting on the start line, the lap number can flicker between two laps while
    the video moves 0.1–0.2 s.
  - Outside a compare, a mark placed exactly on a lap's start lands just under a millisecond early
    and the hero names the previous lap (ruling (f)).
  - A start-line drop is ~7 % slower (ruling (a)); a drag step costs 17–19 µs (ruling (e)).
  - In a compare while PLAYING the panes still run on lap time, as stated on screen (ruling (d)).
  - Nothing in this wave ran with a real media player except the study's two runs: pane B's real
    frame timing during a marker drag and a real player's report at lap A's end are unverified. The
    study's unexplained observation (a real player, a slider click back across a chapter seam
    landing at chapter 1's start, 2 of 2 tries) was not re-run.
  - Section 48's gaps that stand, as written there.
- **The media.** The demo stills were captured at this pull request's version bump (b9b53ba4) from
  the locally generated demo, byte-identical to the pinned one (d769608b…), so they are the stills
  the published demo gives; no export ran. Every demo still is byte-identical to the committed file
  and recorded at 0.46.0: `accuracy`, `debrief`, `hero`, `lapstrip`, `map`, `moments`, `quickest`.
  No published still shows the shortcut card. `og.png` re-captures as 0.41.0's to 0.45.0's did
  (c90a7b74…) and is kept untouched under a renewed waiver. `report.png` could not be re-captured
  (SIGTRAP in the headless web view again); the report differs from 0.45.0's only in the generator
  line. Demo renders of the two real-footage Stats shots are byte-identical to 0.45.0's
  (`ideal-lap` ed4513ac…, `data-trust` 2f8febc4…). `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4`
  keep their waivers: no video-export code changed.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display or with a real media player. The full
  gate, the soak and the smoke run after this pull request, on its CI and once locally by the
  coordinator.
- **Open for the owner** (most important first).
  - **Ruling (b) amends section 41 (a)'s visible outcome**: after a start-line drag the charts show
    the playhead's lap, not the two fastest, when the playhead is paused inside a lap.
  - **Rulings (a) to (f) are the coordinator's defaults**, each reversible as written above.
  - **The drag constants (e) rest on synthetic recordings and shapes only.**
  - **`data-trust.png`** still prints the sentence #824 removed; re-shooting it needs his recording.
  - **The social preview**: re-capture `og.png` with `--only og` and re-upload it, or keep 0.40.0's.
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The coaching figures of three real recordings have never run in their per-recording
    checks.**
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.

---

## 50. Recorded at the 0.47.0 release, 2026-12-11

- **v0.47.0 is a minor release, and a verification release**: one pull request, #834, and a
  measure-only study before it, Wave 44 of the campaign section 8 records, whose lens was "what only
  a real player shows". Waves 39 to 43 had checked the playhead, compare and marker-drag behaviour
  of 0.42.0 to 0.46.0 with a stand-in for the video player; the study re-ran it with a real
  software-decode `QMediaPlayer`, offscreen, and found two defects the stand-in could not show. No
  number, stored file or anything the app writes changes. This release's pull request adds no fix.
  - **The study** (no pull request; offscreen, the H.264 demo at 960×540 and 29.97 fps and a
    two-chapter synthetic, six windows). Every way of moving the playhead left the readouts within
    one frame (33.4 ms) of the picture once settled; paused, picture against readouts, median
    −11.5 ms, worst −31 ms, n = 33. A compare played to lap A's end auto-paused 5 of 5 times with
    pane A 1 µs inside the end and every surface on lap A. After a paused marker drag pane B
    settled within 0.36 m of pane A on track (single-tick spikes up to 10.2 m during the drag). The
    paused g dial matched the playhead exactly. An open shows the poster first (1.00 s and 0.87 s
    to the first frame), and ▶ starts 27–32 ms after it. It confirmed, 5 of 5, that a mark placed
    exactly on a lap's start lands 0.2–0.9 ms early and names the previous lap (left open, (d)).
  - **#834**: a click on the slider's groove across a chapter seam lands on the clicked instant. On
    0.46.0 it landed at chapter 1's start (0.396 s) going back, or at the seam (116.511 s instead of
    163.961 s) going forward, paused and playing: the real player reports position 0 from inside
    its source switch, that report reached the slider, and the click's second slider action read
    it back as the new target (ruling (a)). In a compare no slider door sends pane A before lap A's
    start: ← landed 0.970 ms before it, naming the lap before, and now lands 0.030 ms inside it
    (ruling (b)). A real-player test now holds the seam click in CI's software-decode world.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; the owner can reverse each):
  - **(a) a position the player reports during a source switch is not a place.** From
    `PlayerPane._set_source` for a chapter switch that defers a seek, until that seek is applied in
    `_apply_pending`, `PlayerPane._reopening` drops every position report: none reaches the slider,
    the readouts or a pending seek's target, and the pane's last position stands. It reopens before
    the switch's own `setPosition`, so that seek's report goes through; `_apply_pending` runs on the
    genuine load, or on the seam watchdog (`_SEAM_RESUME_WATCHDOG_MS`, 8 s) if the load never
    comes, so a stuck load reopens it after 8 s at most. `durationChanged` is not gated. To
    reverse: delete the `if self._reopening: return` at the top of `PlayerPane._on_position` (a
    groove click across a seam then lands at chapter 1's start or at the seam again, as at 0.46.0);
  - **(b) in a compare, the slider's ends are lap A's ends, for every door.**
    `VideoView._slider_ends` returns lap A's exact start and its end less
    `timeline.LAP_END_INSIDE_S` (section 49 (d)), not the slider's integer range, which is lap A's
    window floored to whole milliseconds and starts up to 1 ms inside the lap before. A groove
    click, a handle drag, ← → ⇧← ⇧→ and the frame step all clamp to it; outside a compare it is
    the slider's own range, as before. The slider's integer range is unchanged. To reverse: return
    the slider's range from `_slider_ends` in a compare too;
  - **(c) the stand-in results of waves 39 to 43 hold on a real player.** Re-measured with a real
    software-decode player, offscreen, on small H.264 files: the readouts within one frame
    (33.4 ms) of the picture once settled after every way of moving the playhead (paused: median
    −11.5 ms, worst −31 ms, n = 33); lap A's end in a compare (section 49 (d): auto-paused 5 of 5,
    pane A 1 µs inside the end, every surface on lap A); pane B's pairing after a paused marker
    drag (section 49 (d) and (e): within 0.36 m once settled); the paused g dial at the playhead;
    the open's poster before ▶ (1.00 s and 0.87 s to the first frame, ▶ 27–32 ms after it). This
    does NOT cover VideoToolbox decoding, 4K HEVC footage (where the player's own notes put a
    paused seek at 136–410 ms to the screen; the real-player seeks measured here took 12–62 ms), a
    real display, or the macOS style's own drawing of the slider (its left-click rule was emulated
    on Fusion). To reverse: nothing to undo; a later measurement of those cases replaces this
    ruling;
  - **(d) left open, by decision.** Seek rounding outside a compare (section 49 (f)): a mark placed
    exactly on a lap's start still lands just under a millisecond early and the hero names the
    previous lap. A groove click inside one chapter still sends two player seeks, the second the
    first one's own report read back 1 ms earlier (47–62 ms to land while playing); removing it
    means restructuring `VideoView._on_slider_action`. A key pressed while the player is switching
    files steps from the old position, since the pane's last position stands during the switch
    (ruling (a)). To reverse: each is a fix of its own, not a change to this release.
- **Baselines re-cut**: none. No golden figure moved; no pixel pin on another page was re-pinned.
  #834 changed one expectation, `test_video_view_compare`'s slider move past lap A's end, which now
  fans out to lap A's end less `LAP_END_INSIDE_S` (ruling (b)).
- **Process.** The release QA used three real-player launches, software decode
  (`QT_FFMPEG_DECODING_HW_DEVICE_TYPES=none`), offscreen, one window per process, each with its own
  store folder (the resolved path checked first), on the demo generated locally by
  `studio/dev/make_demo.py` (byte-identical to the pinned one, d769608b…) and a two-chapter
  synthetic whose lap 2 straddles the seam; the harness was `tests/test_player_seek_present.py`'s:
  the picture read from each pane's video sink, waits on the settled state with a timeout, the
  slider given macOS's left-click rule by a proxy style. After each step: both panes' positions,
  the hero, the ▶ row, the map highlight, the charts, the Corners tab and, in a compare, the seam.
  - **Seam clicks** (synthetic, from chapter 2): paused, back to lap 1's middle 0.15 ms before the
    click, forward to lap 3 0.55 ms before it, settled in 17 and 26 ms; playing, the first frame
    after the click 6.4 ms and 3.5 ms before the target, settled in 25 ms each; every surface on the
    clicked lap each time.
  - **Compare** (demo, lap 6 against lap 13): ← from 0.4 s into lap A put pane A 0.28 ms inside lap
    A's start; the handle dragged past the right end held pane A 1 µs inside lap A's end, past the
    left end 0.28 ms inside its start; pane B within 0.01 m of pane A on track each time, every
    surface on lap 6.
  - **Combined, never checked before** (synthetic, lap 2 across the seam against lap 3): C on (both
    panes 0.25 m in); a groove click inside lap A from chapter 1 to chapter 2 (0.39 ms before the
    click, 744.65 / 744.66 m) and back (0.27 ms before it); ← to lap A's start (0.42 ms inside it,
    0.01 / 0.01 m); played from 2 s before the seam, across it, to lap A's end (auto-paused, pane A
    1 µs inside the end, 960.47 / 960.47 m); C off (every surface on lap 2); a groove click across
    the seam outside compare (lap 1, 0.15 ms before the click). After every step every surface
    named the playhead's lap, and in compare the panes were within 0.01 m on track. The one
    same-chapter click in it sent two seeks and landed 1.3 ms before the click (ruling (d)).
  - **The demo** (stand-in): the text of the Laps, Stats and Coaching pages, its laps CSV and its
    Library row are byte-identical to 0.46.0's (a `git archive v0.46.0` copy run on the same
    generated demo); its HTML report differs only in the generator line.
- **Known gaps, not fixed.**
  - Everything real-player here is software decode on small H.264 files, offscreen: VideoToolbox,
    4K HEVC and a real display are unverified (ruling (c)).
  - A mark placed exactly on a lap's start lands just under a millisecond early and the hero names
    the previous lap (ruling (d)).
  - A key pressed while the player is switching files starts from the old position (ruling (d)).
  - A groove click inside one chapter still sends two player seeks (ruling (d)).
  - Section 49's marker-drag gaps (a single move of about 10 s or more of driving across a line;
    the lap number flickering on the start line) and its compare-while-playing gap stand.
  - Closed by the study and no longer listed: pane B's frame timing during a marker drag, a real
    player's report at lap A's end, and section 49's unexplained seam observation (it was the
    defect ruling (a) fixes).
  - Section 48's gaps that stand, as written there.
- **The media.** The demo stills were captured at this pull request's version bump (c58545b4) from
  the locally generated demo, byte-identical to the pinned one (d769608b…); no export ran. Every
  demo still is byte-identical to the committed file and recorded at 0.47.0: `accuracy`, `debrief`,
  `hero`, `lapstrip`, `map`, `moments`, `quickest`. `og.png` re-captures as 0.41.0's to 0.46.0's
  did (c90a7b74…) and is kept untouched under a renewed waiver. `report.png` could not be
  re-captured (SIGTRAP in the headless web view again); the report differs from 0.46.0's only in the
  generator line. Demo renders of the two real-footage Stats shots are byte-identical to 0.46.0's
  (`ideal-lap` ed4513ac…, `data-trust` 2f8febc4…). `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4`
  keep their waivers: no video-export code changed.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display or with VideoToolbox. The full gate, the
  soak and the smoke run after this pull request, on its CI and once locally by the coordinator.
- **Open for the owner** (most important first).
  - **Rulings (a) to (d) are the coordinator's defaults**, each reversible as written above.
  - **Section 49's rulings, (b)'s amendment of section 41 (a) among them, still await his word.**
  - **`data-trust.png`** still prints the sentence #824 removed; re-shooting it needs his recording.
  - **The social preview**: re-capture `og.png` with `--only og` and re-upload it, or keep 0.40.0's.
  - **The reach gate of 0.30.0 still awaits his word**, reversible by one constant,
    `coaching.SECOND_PASS_STEP_S = None`, with a golden re-cut back (sections 33 and 35).
  - **The coaching figures of three real recordings have never run in their per-recording
    checks.**
  - **Nothing was re-measured on real footage**, and nothing was verified on a real display.

---

## 51. Recorded at the 0.48.0 release, 2026-12-12

- **v0.48.0 is a minor release**: 4 pull requests, #836, #837, #838 and #839, Wave 45 of the
  campaign section 8 records, whose lens was "what we keep carrying": the gaps the last releases
  re-listed each time, closed where a fix was small and true, and re-decided where it was not. No
  lap time, golden figure or published number changes. What the app writes changes in how it reaches
  the disk (one atomic writer), and four Library and saved-tracks acts now stop when the copy they
  take first cannot be written. This release's pull request adds no fix.
  - **#836**: a seek lands at or after the instant it was aimed at. A mark exactly on a lap's start
    (the automatic "lap left out" mark, or a hand mark) landed 0.2–0.9 ms early and the hero, the ▶
    row and the map named the lap before (section 50 (d)); it now lands inside the lap (+0.783 ms
    and +0.344 ms in #836's read-backs). A chart cursor scrubbed to its right edge stays in the
    scrubbed lap.
  - **#837**: one atomic writer for exports, PNG cards, Library ▸ Back up… and every store copy. A
    write that fails part-way (a full disk, measured with an injected failure) leaves the earlier
    file whole, where a card or a backup was left a 4,096-byte or 16-byte stump. Clear library and
    Restore… are one act over the three stores; Forget, deleting a mark or a session record, and a
    save over a newer file stop (in part, for Forget) when their copy fails, and say so.
  - **#838**: DATA TRUST names start/finish crossings too brief to be laps whenever the session has
    them; with no excluded lap it said nothing, while the Laps tab and the lap-strip card did.
  - **#839**: the saved-tracks store takes its copies through #837's writer; delete, rename, restore
    and a save over a damaged file stop when the copy fails, naming the file and the way out; the
    rescue warning says what it replaced.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; the owner can reverse each):
  - **(a) a seek lands at or after its aim, on every door, never past its window (#836).**
    `media_clock.landing_ms` picks the first millisecond the pane reads back at or after the aim,
    judged through `PlayerPane._on_position`'s own map; `PlayerPane._landing` hands it the clock and
    the ends: the chapter file's end, and in a compare lap A's window end less
    `timeline.LAP_END_INSIDE_S` (section 49 (d)); at an end it keeps the last millisecond inside.
    Every door goes through it (the slider, the frame step, the lap-row click, the corner, coaching
    and Stats Jumps, pass clips and their loops, marks, pane B's fan-out, the chart scrub, the
    marker drag, a reload's restored place and a chapter switch's deferred seek); about 1 aim in 33
    changes the frame shown at 29.97 fps. `PlayerPane._kept_in_window` (#832, section 49 (f)) is
    removed as redundant: its tests pass on the general rule. A chart scrub stays in the scrubbed
    lap: its right edge is the lap's last instant less `LAP_END_INSIDE_S`, now outside a compare too
    (on the PR's first head it landed up to 0.84 ms into the next lap; now −0.161 ms and −0.904 ms,
    inside). A mark exactly on a lap's END belongs to the next lap: lap windows are half-open.
    `theme.LAP_SEEK_NUDGE_S` (+10 ms on the lap-row click, the poster's best-lap seek and the
    compare lap-start seek) existed to dodge the old truncation; it is left in place, since removing
    it moves those landings by 10 ms and their pins. This closes section 49 (f) and the
    seek-rounding half of section 50 (d). To reverse: return the truncated millisecond from
    `media_clock.landing_ms` (a mark on a lap's start then names the lap before again);
  - **(b) one atomic writer for everything the app writes outside a store save (#837).**
    `_jsonstore.write_bytes` / `copy_file` serve the CSV and HTML exports, the lap and lap-strip
    cards, Library ▸ Back up…, and every library, session-record and marks copy
    (`_jsonstore.back_up`). **This AMENDS section 47 (c)**, which kept PNG cards and the library
    backup on main's in-place write deliberately unchanged, and does what (c) asked for: a pull
    request of its own that designs symlinks, read-only folders, hard links and the backup's privacy
    in. The rules: a failed write leaves the destination intact or complete (a sibling temp of the
    symlink's target, then `os.replace`); a write goes through a symlink and keeps the link; a
    writable file in a read-only folder, or a hard-linked one, is saved in place with its old bytes
    read first and put back if the write fails; a new file gets section 47 (b)'s umask mode, an
    existing one keeps its own, and a store's copy keeps the store's mode and mtime; a `.bak` that
    is the store itself (a copy onto its own source, or a hard link of it) is refused; a 0444 file
    in a writable folder is refused where main refused it (cards, Back up…, every store `.bak`), and
    exports still replace one, as #823's rename did. **Clear library and Restore… are
    all-or-nothing**: `_jsonstore.replace_stores` takes the three store locks in one fixed order and
    holds them to the end, and `replace_all` stages every file's new bytes in a temp before one
    rename per file; a staging failure changes nothing, and any exception between two renames puts
    back what was already renamed, then re-raises. **Forget** keeps a recording's session record and
    marks when their copy fails (its library row and sidecar are still removed: they have no copy
    and come back on re-open, as before). **A save over a newer-version or needs-merge file** is
    refused when its copy fails, with wording that names the file and what it is, not "check
    permissions". The stop sentence is shown on the status bar and in the Library dialog's own line.
    This reverses the "a backup must never be the reason a write doesn't happen" line those
    docstrings carried. To reverse: `_jsonstore.back_up` logging instead of raising `BackupFailed`
    brings back "the act goes ahead"; the writer itself is not reversible in part without the stump
    it removed;
  - **(c) DATA TRUST names brief crossings whenever the session has them, on a plain row (#838).**
    **This amends section 47 (d)**, which fed the count to DATA TRUST only beside an excluded lap
    (the end of its "Statistics use" row). With an excluded lap nothing changes. With none, the card
    gains a `Crossings` row (`stats_trust.BRIEF_CROSSINGS_TERM`), first of the provenance rows,
    whose value is the Laps tab's sentence word for word, in a NEUTRAL tone with no ⚠: a crossing
    too brief to be a lap times nothing and touches no lap, and the card keeps ⚠ for facts that
    break trust. The Laps strip, the lap-strip card and DATA TRUST now agree on all four
    combinations (#838's measurement); the Lap race card agrees by reading the code (not measured).
    To reverse: compute the count only inside `if excluded:` in `TrustSection.refresh` again;
  - **(d) saved tracks take their copies through the same writer (#839).** `track_db`'s delete,
    rename and a save over a partly readable or unreadable file are refused when the copy fails,
    each naming the file, its folder, the system's reason and a way out chosen by the error; a save
    over an unreadable tracks file demands its damaged copy (`keep_damaged(required=True)`), which
    is stricter than the Library's, whose damaged copy stays best-effort. Inside Restore… the
    `.swap` is the copy: Restore… is never refused for a second one, so it stays the way out of a
    damaged store. The rescue warning says "Nothing was thrown away" only when nothing was, and
    counts the older copies it claims are kept (`_jsonstore.Kept`: `displaced`, `older`). **SLOT
    POLICY UNCHANGED, a default awaiting the owner**: damaged-copy slots 1 and 2 are never
    overwritten, and from the 4th damaged file the 3rd slot is replaced, so the copy lost is the
    newest of those kept before (measured in #838's stopped half: C, then D); when no slot is usable
    the damaged bytes replace the last good `.bak`. The app now says so; which copy should survive
    is his call. To reverse the refusals: `keep_damaged(required=False)` and a logging `back_up` in
    `track_db`;
  - **(e) not taken up this wave**, each with the reason, and no refusals-page section because none
    was measured with a number:
    - renaming `g_long` / `g_lat` or adding a version line to the CSVs: it breaks every existing
      reader of those files for no measured gain;
    - a spreadsheet-formula guard on CSV export: the CSVs carry no free text, so there is no vector;
    - squeezing the debrief card into the 211 px a carried 3-corner focus list leaves at 1366×768
      (section 43);
    - merge-on-Restore (Restore… swaps the stores with their `.bak`, as before);
    - an app-side "fix" for a test-teardown artefact: entering and leaving a compare the way the
      running app does produced no errors;
    - reopening the marker wrap on one move of about 10 s or more across a line (section 49 (e)).
    Each reopens with a request or a measurement;
  - **(f) one standing list replaces the per-release "known gaps".** From this release on, the
    release notes carry ONE standing list, "Open, and waiting for the owner or real footage", edited
    in place: a release names only what it changed in that list (a line closed, a line added), and
    does not re-list every earlier section's gaps. The list at 0.48.0 is below.
- **Baselines re-cut**: none. No golden figure moved and no pixel pin on another page was re-pinned.
  Expectations changed: #836 `test_media_clock`'s two seek pins (the sent millisecond is the first
  that reads back at or after the aim), `test_compare_pass_clips`' loop-restart millisecond (the
  pane's own `_landing`; restarts now land +0.569 / +0.825 ms inside the pass, not −0.431 /
  −0.175 ms before it), and `test_controllers`' fake video's `seek` signature; #837
  `test_export_disclosures`' injected-failure chunk (`allow=0`, the writer now hands the file one
  write) and `test_data_safety`'s Restore injection (`restore_plan`); #839
  `test_track_db::test_backup_is_best_effort_and_never_blocks_the_save`, renamed
  `test_a_backup_that_cannot_be_written_blocks_the_save` (the old test pinned the loss). New test
  files: `test_a_seek_lands_in_its_lap`, `test_a_failed_write_loses_nothing`,
  `test_a_failed_save_says_so`, `test_saved_tracks_lose_nothing`, `test_saved_tracks_say_so`.
- **Process.** Each pull request measured main and its branch on synthetic data in jailed store
  folders, a failed write injected part-way (a write failing after 16 bytes, or `RLIMIT_FSIZE`; no
  disk was filled), and each passed a data-safety review round. #836's read-backs used the stand-in
  player reporting each seek back, in a real window and on a synthetic with a real 6 s stop; its
  `test_frame_step` and `test_player_seek_present` ran on a real software-decode player. Successful
  writes are byte-identical to 0.47.0's, with the same mode, and within 0.12 ms of its median time
  (#837: 20 saves per door). The release itself ran no QA window and no capture.
- **The media.** No capture ran at 0.48.0. Every demo still (`accuracy`, `debrief`, `hero`,
  `lapstrip`, `map`, `moments`, `quickest`) is kept at its 0.47.0 capture (c58545b4) under a waiver
  granted at 0.48.0: no layout and no drawing code of those shots changed; #836's sub-millisecond
  seek landing is not read by them (they put the window at the telemetry time and the hero's frame
  is pulled with ffmpeg), and `lapstrip.png`'s writer is byte-identical (#837). `data-trust.png`
  shows the excluded case, which #838 leaves as it was, and the demo has no brief crossing. `og.png`
  is untouched; `report.png`, `ideal-lap.png`, `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` keep
  their waivers, renewed with this release's reason.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked on a real display, with VideoToolbox or on a really full
  disk. The full gate, the soak and the smoke run after this pull request, on its CI and once
  locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, ruling (f)).
  1. Real footage, VideoToolbox, 4K HEVC and a real display were not run in these waves (every
     `footage.*` check skipped by name).
  2. Figures only real recordings can settle: IMU "within N %", the 0.04–0.07 s lead, the 25 % /
     35 s partial-GPS thresholds, r 0.4–0.7.
  3. Three recordings' coaching figures have never been run.
  4. The reach rule (`coaching.SECOND_PASS_STEP_S = None` undoes it, amending COACHING-4 (1),
     sections 33 and 35) awaits his word.
  5. Library keys: should a renamed recording keep its row and notes (`library.same_recording`
     already recognises it); should same-name recordings starting close together stay one row.
  6. Backup policy (ruling (d), measured in #837 and #839): when no damaged-copy slot is usable a
     damaged file replaces the last good `.bak` (in the Library that loses Clear's undo); a
     saved-tracks `.bak` holding a deleted circuit is overwritten by the next rescue; from the 4th
     damaged file the newest earlier copy is the one replaced. The app now says so; which copy
     should survive is his call.
  7. GoPro numbering after a card format; pictures that need real footage or an upload (`og.png` and
     the social preview are never replaced by the coordinator).
  8. Small and still true: a seek aimed inside the last part-millisecond of a chapter lands up to
     0.7 ms early; a hard crash in the few milliseconds between Clear's renames can leave some
     stores cleared; replacing a file drops its Finder tags and creation date; a restore or save
     whose final write fails after `.bak` was already replaced only logs it.
  - **Closed this release and gone from the list**: a mark on a lap's start landing in the lap
    before (#836); a failed card or backup save truncating a file, and an export replacing a symlink
    (#837); DATA TRUST silent on brief crossings with no excluded lap (#838).
  - **No longer listed** (closed earlier, or never gaps): the debrief card at 1366, the default
    export folder, formula injection, the performance lines, compare on lap time while playing, the
    junk-plus-junk background load and the cosmetic lines.

---

## 52. Recorded at the 0.49.0 release, 2026-12-12

- **v0.49.0 is a minor release**: 3 pull requests, #841, #842 and #843, Wave 46 of the campaign
  section 8 records, whose lens was "what you show someone else": the video export, the lap card
  and the exported clip, looked at as the person who receives them sees them, with no app around
  them. No lap time, golden figure or published number changes. Every Classic export's Δ pill
  changes (it now names its baseline, so it is wider), and a footage export gains one static line
  by default. This release's pull request adds no fix.
  - **#841**: a video export that fails or is cancelled leaves the earlier file as it was. On
    0.48.0 the overlay export handed ffmpeg the chosen path and its clean-up removed the output on
    a failure or a cancel, so exporting over the previous export of a lap and failing left the
    folder empty, and an earlier 0444 file was refused by ffmpeg and then removed by the same
    clean-up.
  - **#842**: the lap card names its lap (`★ lap N`), says its clock in plain words, gives the
    height of a row it does not have to the map, and sets its opportunity line at the heading's
    size where it fits.
  - **#843**: the clip says what its Δ is measured against and, by default on footage exports,
    where and when it was recorded.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) a video export replaces the earlier file only with a complete render (#841).** Every
    video door renders to a hidden sibling temp (`_jsonstore.stage_render`: `.<name>.<12
    hex>.part<ext>`, in the destination's own folder, keeping the extension ffmpeg picks its muxer
    from) and swaps it in on success; a failure, a cancel or any exception discards the temp. A PNG
    sequence stages its frames in a hidden folder and no longer deletes the earlier frames at the
    Replace question. A 0444 earlier file is refused before a frame, with main's box, and kept
    (main deleted it). A read-only folder holding a writable file, a hard-linked destination, or a
    folder that forbids replacing render IN PLACE, as before: there, and only there, a failure still
    loses the earlier file, and the app does not claim it was kept (`_jsonstore.renders_in_place`).
    When the final swap is refused for permission the finished render is written in place, and if
    that fails too the box names the hidden file holding it. **Behaviour change**: a re-export now
    needs room for the old and the new file together, and is refused up front ("Nothing was
    written") when the disk cannot hold both; the space guard counts the earlier file as freed only
    where it renders in place. A replaced video no longer keeps its Finder tags or creation date
    (the same trade #837 made for every other file). A temp of the same destination untouched for
    an hour or more (`STALE_RENDER_S`) is swept when that destination is staged again. To reverse:
    hand the renderer the destination itself in `VideoExportWorker.run` (the loss on failure comes
    back with it);
  - **(b) the lap card names its lap and says its clock plainly (#842).** The lap card prints
    `★ lap N` beside its time, through `share_card.best_lap_tag`, which the lap-strip card now
    shares, so the two cards cannot word one lap differently. Both cards' footer says "timed on the
    camera's GPS clock" in place of "GPS9 true clock" (`share_card.card_footer`), on the same
    condition as before (clean timing). The turn-direction glyph (⟳/⟲) is removed from the card: it
    is not in the card's font, and the map does not mark direction either, a small accepted loss
    (`lap_table.CORNER_DIR_GLYPH` is gone with it). A row the card lacks gives its height to the map
    (`share_card.map_room`). The opportunity baseline is 28 px (from 24) beside a single corner; a
    tie's wider heading stays at 24. The ideal-lap sublabel stays 24 px: at 28 it clips (937 px on
    the demo in a 936 px box). To reverse: the footer's words are one string in `card_footer`;
  - **(c) the clip names its Δ's baseline and, by default, its track and date (#843).** The Classic
    overlay's Δ uses Broadcast's label, `Δbest` or `Δref` (`export_video.delta_name`, which is
    `overlay.broadcast.baseline_name`), and its pill is still fitted once per clip to the widest
    string the clip burns, now including the name, so it does not jitter. A static `Track · date`
    line (`studio/overlay/track_date.py`, the lap card's own track and date, nothing invented
    where either is missing) is an export option, Extras ▸ "Track and date": default ON for
    footage exports, remembered (`export_track_date`); OFF for overlay-only exports and PNG
    sequences, where a tick lasts for that export only. The honesty stamp moves the line down by
    rule. The disclosure says the frame names the track and the date without quoting them (a narrow
    frame carries the name cut short). The app's live Δ and the clip agree digit for digit at 24
    instants, so the mid-lap neutral `+0.01` under the 0.07 s step is consistent with the app, and
    NO threshold moved. **This changes every Classic export's pill (wider) and adds a line to
    footage exports by default**: a default the owner may reverse by unticking the line (the choice
    is remembered), and awaiting his word. To reverse the default: `export_track_date` defaults to
    off; the pill's name goes with `delta_name`;
  - **(d) not ruled, awaiting the owner**: whether Broadcast becomes the default overlay style or
    Classic's sizes grow. The wave's study measured Classic's capitals at about 2 % of the frame's
    height, about 4 pt on a phone held upright, against Broadcast's speed at about 6 %. Nothing was
    changed;
  - **(e) found, not fixed** (each small, each true on 0.49.0):
    - cancelling an all-laps export after file 1 finished says only "exported lap 1"; nothing says
      the rest were cancelled;
    - a batch's failure box names only the failed file;
    - emoji in a track name draw as blank gaps on the clip;
    - several export test files fail when they share ONE pytest process (order-dependence that
      exists before this wave); CTest runs each file alone, so the gate is not affected;
    - a 9:16 export from 540p footage is 304×540, because the export never upscales;
    - the lap card's fine print other than the baseline line is unchanged in size;
  - **(f) process facts.** #841's test helper clicked Cancel in every test and raced on the CI
    runner; #843 fixed it to click Cancel only where a render is meant to be cancelled. #843's first
    new test file (`test_export_track_date`) exceeded CTest's 60 s limit on the runner (24 s
    locally) and was cut to 9 s without loosening a pin. An implementer overran its encode budget:
    about 39 small encodes against the 3 it was given.
- **Baselines re-cut**: none. No golden figure moved and no pixel pin on another page was re-pinned.
  Expectations changed: #842 `test_share_card` (the lap tag, the footer words, the map's room) and
  `test_glyph_vocabulary` (the ⟲/⟳ exemption removed with the constant); #843 the Classic strip's
  Δ text and pill width in `test_export_broadcast`, `test_export_pill_budget`, `test_export_polish`,
  `test_export_level_gap` and their neighbours. New test files:
  `test_a_failed_export_keeps_the_earlier_video`, `test_export_overwrite_window`,
  `test_lap_card_layout`, `test_export_track_date`.
  CTest registers 299 tests at 0.49.0 (5 Catch2 executables, 243 Python files, 44 footage checks,
  6 VideoToolbox checks and 1 soak), 4 more than at 0.48.0.
- **Process.** Each pull request measured 0.48.0 and its branch on the demo or synthetic
  recordings, each in its own temp folder: #841 with a write made to fail part-way (`RLIMIT_FSIZE`)
  and real small libx264 encodes; #842 by rendering six cards to PNG before and after and logging
  every text rect; #843 by rendering frames of each door and reading the app's live Δ against the
  clip's. The release itself ran no QA window and no capture.
- **The media.** No capture ran at 0.49.0; every still is kept under a waiver renewed at 0.49.0.
  Three are now known stale and say so in their waivers: `lapstrip.png` shows the old footer words
  ("GPS9 true clock", now "timed on the camera's GPS clock", #842), and `overlay.jpg`,
  `best-lap.jpg` and `best-lap.mp4` show the Classic overlay without the `Δbest` label and without
  the track · date line (#843). The other demo stills (`accuracy`, `debrief`, `hero`, `map`,
  `moments`, `quickest`) are kept at their 0.47.0 capture (c58545b4): no layout or drawing code of
  those shots changed. `data-trust.png`, `ideal-lap.png` and `report.png` keep their waivers,
  renewed with this release's reason. `og.png` is untouched.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked with VideoToolbox, at 4K, with ProRes at size, on a real
  phone or display, on a really full disk or on a network volume. The full gate, the soak and the
  smoke run after this pull request, on its CI and once locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, section 51 (f)).
  1. Real footage, VideoToolbox, 4K HEVC and a real display were not run in these waves (every
     `footage.*` check skipped by name).
  2. Figures only real recordings can settle: IMU "within N %", the 0.04–0.07 s lead, the 25 % /
     35 s partial-GPS thresholds, r 0.4–0.7.
  3. Three recordings' coaching figures have never been run.
  4. The reach rule (`coaching.SECOND_PASS_STEP_S = None` undoes it, amending COACHING-4 (1),
     sections 33 and 35) awaits his word.
  5. Library keys: should a renamed recording keep its row and notes (`library.same_recording`
     already recognises it); should same-name recordings starting close together stay one row.
  6. Backup policy (section 51 (d), measured in #837 and #839): when no damaged-copy slot is usable
     a damaged file replaces the last good `.bak` (in the Library that loses Clear's undo); a
     saved-tracks `.bak` holding a deleted circuit is overwritten by the next rescue; from the 4th
     damaged file the newest earlier copy is the one replaced. The app now says so; which copy
     should survive is his call.
  7. GoPro numbering after a card format; pictures that need real footage or an upload (`og.png` and
     the social preview are never replaced by the coordinator).
  8. Small and still true: a seek aimed inside the last part-millisecond of a chapter lands up to
     0.7 ms early; a hard crash in the few milliseconds between Clear's renames can leave some
     stores cleared; replacing a file (a video too, since #841) drops its Finder tags and creation
     date; a restore or save whose final write fails after `.bak` was already replaced only logs it;
     an all-laps export cancelled after file 1 says only "exported lap 1", and a batch's failure box
     names only the failed file; emoji in a track name draw as gaps on the clip; a 9:16 export from
     540p footage is 304×540 (no upscale); export test files are order-dependent in one pytest
     process.
  9. The overlay style default (Broadcast, or a larger Classic) awaits his word (ruling (d)).
  10. The Track · date line defaults ON for footage exports, reversible by unticking; it awaits his
      word (ruling (c)).
  - **Closed this release**: a video export that failed or was cancelled deleting the earlier file
    it replaced (#841; it was not on the list).

---

## 53. Recorded at the 0.50.0 release, 2026-12-12

- **v0.50.0 is a minor release**: 4 pull requests, #845, #846, #847 and #848, Wave 47 of the
  campaign section 8 records, whose lens was "what happens when you stop it part-way": a download,
  a batch export, a drag and a window, each stopped before it ends. No lap time, golden figure or
  published number changes, and nothing a still on the page shows. What changes is what a stop
  does, and the words a stopped or failed export says. This release's pull request adds no fix.
  - **#845**: Cancel on the demo download stops the download. On 0.49.0 it stopped only the
    window's waiting: the download ran on to its end, and closing the window then waited it out in
    the close's 60 s drain and aborted the process ("QThread: Destroyed while thread is still
    running").
  - **#846**: a video batch that ends early says what finished, what was kept and how many files
    were not started. On 0.49.0 a Cancel while file 1 of 3 was being written said "exported lap 1",
    and a failure box named only the failed file.
  - **#847**: a timing-line drag that ends without its release is not an edit. On 0.49.0 the handle
    was left where the pointer let go, and pyqtgraph's scene still held it, so the next drag
    anywhere on the map moved the abandoned handle and its release re-timed the laps.
  - **#848**: a window that closes while a video export runs stops it as Cancel does. On 0.49.0 the
    close cancelled the worker but not the batch, so the next file was started and the end of the
    queue raised a box over the closing window.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) cancelling the demo download stops it (#845).** The fetch reads on a background daemon
    thread (`demo-fetch`), one receive at a time (`read1`, 64 KiB at most), and checks the stop flag
    after every receive; the calling thread polls every 0.1 s (`demo._DEMO_POLL_S`) for Cancel and
    for the stall clock. A stall is 15 s with no byte (`_DEMO_TIMEOUT_S`, the per-socket-op bound
    it already had), wherever it stalls (name lookup, connect, TLS, redirect, between chunks), and
    the clock resets on every receive, so a download that keeps delivering bytes is never cut off;
    a stall ends with the existing "check the connection" message and one log line. A stopped
    fetch removes its partial file and can never put a file in the cache (the stop flag is set
    under the lock the reader takes before the rename). Closing the window during the download
    closes at once (0.02–0.10 s against the drain's 60 s and an abort). A download that completes
    at the moment of Cancel says it finished just before Cancel and is ready to open, and the
    welcome is rebuilt to open it. A click right after Cancel is held until the old worker has
    ended (about 0.1 s), then fetches; it is never refused. To reverse: drop the `cancel=` the
    worker passes to `_try_download_demo`. **Carried, not changed**: a demo file already in the
    cache is not checksummed on reuse; a fetch superseded by opening a recording still runs to its
    end and fills the cache;
  - **(b) a batch export that ends early says what happened (#846).** The words follow the outcome
    (`studio/export_outcome.py`, Qt-free): a Cancel that reaches a finished file that is not the
    last is a stopped batch ("stopped the export after 1 of 3 files. The finished file was kept"),
    not "exported lap 1"; every stopped or failed batch names the finished files (at most 3, then
    "… and K more", where it listed 5), says which file of how many it stopped at, and counts the
    files not started, adding that the earlier files under those names are unchanged where there
    were any. One box says one noun: "file", or "frame folder" for a PNG batch. A note a finished
    file's render raised (a hidden copy that could not be removed, an extra that sat out) is carried
    once into the stopped and the failure boxes, where it was dropped. A Cancel during file 1 raises
    no box, as before; its status line gains the not-started count. Cancel at the Replace question
    and No at the provisional-timing question say "video export not started — nothing was
    replaced", not "video export cancelled". A Cancel that arrives while the LAST file is being
    written still reports the finished export. Single-file words are byte-for-byte 0.49.0's
    (pinned). Nothing written to disk changes. To reverse: the words are one table in
    `export_outcome.py`. **Carried, not changed**: the Replace question counts a frames folder
    holding only `.DS_Store` as an earlier export; a cancelled or failed in-place render (a
    read-only folder holding a writable earlier file) leaves a small broken file at the path, which
    the box does not mention;
  - **(c) a timing-line drag that ends without a release is not an edit (#847).** The ways a drag
    loses its release, each measured offscreen on 0.49.0: Esc, the window deactivated (the
    app-switch path), a modal opening, the map hidden, a popup opening, a second button pressed,
    and the release simply lost (the next press). On each the handle goes back to the session's
    line at once: nothing is committed, nothing re-timed, no undo entry, no store write, no status
    line. pyqtgraph's scene forgets the abandoned drag, so the next drag moves only the handle under
    the pointer. Esc cancels a drag and is consumed only then (an application filter installed only
    while a handle drag is in flight); with no drag, Esc travels as before (pinned). Add sector,
    Clear sectors and a rebuild of the lines (an undo) cancel a drag in flight before they read or
    replace the handles.
    **Behaviour changes against 0.49.0**, flagged for the owner: a modal, a second button, or a
    popup opening mid-drag now revert where they committed; and a second-button gesture is ignored
    (no zoom, pan or menu) until all buttons are up. The popup revert and a real ⌘Tab are
    unverified on a real Mac. The scene reset touches pyqtgraph 0.14 internals (`dragItem`,
    `dragButtons`, `clickEvents`, `lastDrag`), pinned only by `pixi.lock` (`pyproject.toml` says
    `>=0.13`): a rename would fail the tests by behaviour, not by name. To reverse: remove the
    cancel paths from `map_view.py`'s viewport filter (the abandoned-handle defect returns with
    them);
  - **(d) a window that closes while a video export runs stops it as Cancel does (#848).**
    `ExportController.stop_for_close` sets the batch's cancelled flag and a closing flag, then
    cancels the worker as the Cancel button does; `closeEvent` calls it before the drain. The file
    in flight ends as Cancel ends it, no further file is started, and nothing modal and no status
    line follow the close: one session-log line ("video export stopped by closing the window"),
    naming no path. Closed during a file's final write, that file is allowed to finish, as with
    Cancel. **Not verified**: whether a red-button, ⌘W or ⌘Q close reaches a window blocked by the
    window-modal progress dialog on macOS; Cancel then close is reachable for certain and is
    tested. How long real encoders take to shut down was not measured (the code bounds the mux wait
    at 30 s and the drain at 60 s). No quit prompt exists and none was added;
  - **(e) not ruled, awaiting the owner**: everything the standing list below carries, unchanged,
    and one new question: whether closing the window with an export running should ask first (a
    quit prompt for multi-file batches or long renders). Nothing was added;
  - **(f) found, not fixed** (each small, each true on 0.50.0):
    - other workers a quit can wait on (#845's table, from reading the code): the export's
      pre-render size probe runs ffprobe with no timeout; an encoder's shutdown after a cancel
      (about 40 s, bounded); a session load on a stalled volume (the open is not cancellable); the
      Library's re-measure, the same load per row;
    - offscreen, a Cancel followed by a close before the export's worker ended left the app running
      with no window until a 20 s safety quit, on 0.49.0 and on #848's branch alike; the cause is
      not identified, and it may happen only offscreen;
    - nothing in the code refuses a second export while one runs; only the window-modal progress
      dialog stands in the way, and whether the macOS menu bar reaches the export actions under it
      was not verified;
    - a demo file already in the cache is not checksummed on reuse (ruling (a));
    - the Replace question counts a `.DS_Store`-only frames folder as an earlier export (ruling
      (b));
    - a failed or cancelled in-place render leaves a small broken file the box does not mention
      (ruling (b)).
- **Baselines re-cut**: none. No golden figure moved and no pixel pin was re-pinned. Expectations
  changed: #846 `test_export_polish` (Replace answered Cancel) and `test_export_gates` (provisional
  declined) now expect "video export not started — nothing was replaced"; #845 changed only
  stand-ins to the new call shape (`test_studio_features`, `test_load_affordances`,
  `test_welcome_first_touch`, `test_first_run_path`). New test files: `test_demo_cancel`,
  `test_a_lost_line_drag_goes_back`, `test_closing_the_window_stops_the_export`. CTest registers 302
  tests at 0.50.0 (5 Catch2 executables, 246 Python files, 44 footage checks, 6 VideoToolbox checks
  and 1 soak), 3 more than at 0.49.0.
- **Process.** Each pull request measured 0.49.0 and its branch on synthetic sessions and stand-ins,
  each in its own temp folder: #845 with in-memory `urlopen` stand-ins and a real
  `http.client.HTTPResponse` over a socket pair (no port, no network); #846 and #848 with the real
  dialog, the real `VideoExportWorker` and a stand-in renderer (one real libx264 clip in #846's
  study, none in #848); #847 with an offscreen real `MapView` and real QTest events. The release
  itself ran no QA window and no capture.
- **The media.** No capture ran at 0.50.0; every still is kept under a waiver renewed at 0.50.0.
  No pull request of this wave changed what a still shows (no still shows an export box, and
  `map_view.py` changed no paint code), so the three known stale at 0.49.0 stay stale for the same
  reasons and no new one is added: `lapstrip.png` (the old footer words), and `overlay.jpg`,
  `best-lap.jpg` and `best-lap.mp4` (no `Δbest` label and no track · date line). `og.png` is
  untouched.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked with a real mouse, a real ⌘Tab or ⌘Q, real encoders'
  shutdown time or a real slow network. The full gate, the soak and the smoke run after this pull
  request, on its CI and once locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, section 51 (f)).
  1. Real footage, VideoToolbox, 4K HEVC and a real display were not run in these waves (every
     `footage.*` check skipped by name).
  2. Figures only real recordings can settle: IMU "within N %", the 0.04–0.07 s lead, the 25 % /
     35 s partial-GPS thresholds, r 0.4–0.7.
  3. Three recordings' coaching figures have never been run.
  4. The reach rule (`coaching.SECOND_PASS_STEP_S = None` undoes it, amending COACHING-4 (1),
     sections 33 and 35) awaits his word.
  5. Library keys: should a renamed recording keep its row and notes (`library.same_recording`
     already recognises it); should same-name recordings starting close together stay one row.
  6. Backup policy (section 51 (d), measured in #837 and #839): when no damaged-copy slot is usable
     a damaged file replaces the last good `.bak` (in the Library that loses Clear's undo); a
     saved-tracks `.bak` holding a deleted circuit is overwritten by the next rescue; from the 4th
     damaged file the newest earlier copy is the one replaced. The app now says so; which copy
     should survive is his call.
  7. GoPro numbering after a card format; pictures that need real footage or an upload (`og.png` and
     the social preview are never replaced by the coordinator).
  8. Small and still true: a seek aimed inside the last part-millisecond of a chapter lands up to
     0.7 ms early; a hard crash in the few milliseconds between Clear's renames can leave some
     stores cleared; replacing a file (a video too, since #841) drops its Finder tags and creation
     date; a restore or save whose final write fails after `.bak` was already replaced only logs it;
     emoji in a track name draw as gaps on the clip; a 9:16 export from 540p footage is 304×540 (no
     upscale); export test files are order-dependent in one pytest process. New at 0.50.0: the
     other workers a quit can wait on (ruling (f)); a Cancel then close that left the app running
     windowless offscreen, cause unknown; a second export while one runs, not refused in code; a
     cached demo file not checksummed on reuse; a `.DS_Store`-only folder counted at the Replace
     question; a small broken file after a failed in-place render.
  9. The overlay style default (Broadcast, or a larger Classic) awaits his word (section 52 (d)).
  10. The Track · date line defaults ON for footage exports, reversible by unticking; it awaits his
      word (section 52 (c)).
  11. Whether closing the window with an export running should ask first (a quit prompt for
      multi-file batches or long renders) awaits his word (ruling (e)).
  - **Closed this release**: the batch cancel and failure wording (an all-laps export cancelled
    after file 1 saying only "exported lap 1", a batch's failure box naming only the failed file),
    by #846; and, not on the list, the demo download that Cancel did not stop (#845), the abandoned
    timing-line handle (#847) and the batch a closing window kept running (#848).

---

## 54. Recorded at the 0.51.0 release, 2026-12-12

- **v0.51.0 is a minor release**: 4 pull requests, #850, #851, #852 and #853, Wave 48 of the
  campaign section 8 records, whose lens was "what happens when something the app depends on is
  slow, gone or damaged": a second export, a video file that does not answer, a worker that cannot
  stop at quit, and a disk that refuses a write. No lap time, golden figure or published number
  changes, and nothing a still on the page shows. What changes is when an export may start, how
  long the app waits on what does not answer, how a quit ends, and the words a failed save says.
  This release's pull request adds no fix.
  - **#850**: one video export at a time. On 0.50.0 a second export started through
    `_run_video_export` under the first one's progress dialog began at once, replaced the first in
    `_video_batch` and `_video_worker`, and a close then cancelled only the second: the first
    rendered on through the 60 s drain and the process aborted (exit 134).
  - **#851**: the export's asks before its first frame obey Cancel. On 0.50.0 Cancel on
    "Preparing…" hid the dialog but the export ended only when a stand-in ffprobe gave up by itself
    (20.02 s); an ffprobe that never answers never ended it. On the branch: 0.04 s.
  - **#852**: a quit never ends in an abort. On 0.50.0 a close with a worker that could not stop
    (a load stuck in one read, an export past its last frame) took 60 s with the window on screen,
    then aborted (SIGABRT, exit 134). On the branch a stuck reader is left after 2.0 s, exit 0.
  - **#853**: a failed save names its true cause. On 0.50.0 six message sites said "check
    permissions on …" for a full disk, a read-only disk, a refused folder and an I/O error alike,
    and three more showed the raw system text with an absolute path.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) one video export at a time (#850).** The hold is taken at the door: from a video door's
    click, through its picker, save panel and Replace question, and from `_run_video_export` until
    the batch's last `on_done` has ended it, a Cancel still winding down included. It is released
    at one place, `_end_video_export`, which the door's `finally` and the batch's `on_done`
    `finally` both pass through (and `_run_video_export` when its first file cannot start). A
    worker whose thread ends without its `finished_export` signal counts as a failure: the
    `QThread.finished` backstop ends that file through the same `on_done` (once per file) and
    releases the hold, with the existing failure box. Export overlay video… and Export comparison
    video… (and their ⌘K rows) are greyed with a reason, "… — another video export is open", on
    every menu sync, a predicate and not a latch. A refused door changes nothing and says one of
    three sentences by stage: choosing, "a video export is already being set up — finish or cancel
    that first"; running, "a video export is already running — wait for it or cancel it first";
    stopping, "the last video export is still stopping — wait a moment"
    (`export_outcome.busy_status`, Qt-free). The data exports (CSV, report, cards, Save as track,
    Library) stay open beside it. A pass's right-click and its ⌘K row refuse but are not greyed.
    **Not verified**: whether the macOS menu bar keeps the video items live under the window-modal
    progress sheet; the doors refuse either way. To reverse: drop `refuse_second_video_export`'s
    calls;
  - **(b) every ask before an export's first frame obeys Cancel and is bounded (#851).** Inside a
    worker (`export_video.export_probes(cancel)`) each ffprobe and ffmpeg ask is polled every
    50 ms (`_PROBE_POLL_S`) and, at Cancel or the window's close, killed and reaped; a child that
    will not die is waited for at most 2 s (`_PROBE_KILL_WAIT_S`), then left to the OS with one log
    line. The free-space check asks each source at most once per run, gives up at 30 s
    (`HINT_PROBE_TIMEOUT_S`) and then refuses nothing (an unknown frame refuses nothing, the
    existing rule). The renderer's own asks get 120 s (`RENDER_PROBE_TIMEOUT_S`): a source that
    answered in 35 s rendered on 0.50.0 and still does. A timed-out ask has its own true sentence,
    "The video file did not answer in time — the disk or network share holding it may be slow or
    disconnected. Nothing was changed.", in place of "The encoder stopped partway through." The
    H.264 / ProRes encoder capability probes are not killed, since their cached answer is shared
    with the dialog's warm-up and the next export; only the wait for them ends at Cancel. Outside
    a worker every ask is the plain `subprocess.run` it was, and the healthy path is unchanged
    (same argv and values; `guard_free_space` on `hero6.mp4` about 650 ms on both trees). Worst
    case before a failure box with a hung source and no Cancel: 150 s, where 0.50.0 had no limit.
    To reverse: run `VideoExportWorker.run` outside `export_probes`;
  - **(c) a quit never ends in an abort (#852).** Each worker kind has its own grace after it is
    asked to stop: readers (a session load, the Library's re-measure, the demo fetch) 2 s
    (`QUIT_GRACE_READER_S`); the export and any unknown kind 60 s (`QUIT_GRACE_WRITER_S`, treated
    as a writer). The window hides at once when a close finds a worker still running. The hard
    exit happens only in `main()`, after `app.exec()` has returned and everything is saved (window
    geometry, the grid layout, every store already written at its change), via
    `_leave_without_destroying`: one log line naming the worker kinds, `logging.shutdown()`, then
    `os._exit`, 0 when only readers were left and 1 when a writer was. The UI temp folder
    (`pacer-ui-*`) is removed first. A grid-layout drag still in its 400 ms debounce is flushed on
    close (`CentralView.flush_grid_save`): a behaviour change on every close, which used to lose
    it. An abandoned export's hidden `.part` temp is left for the existing stale sweep; a file it
    was replacing is untouched unless the folder made it write in place. Measured, production
    graces: a stuck load, re-measure or demo fetch 60.0 s and SIGABRT → 2.03–2.04 s, exit 0; an
    export at the write 60.04 s and SIGABRT → 60.03 s, exit 1. **Not done**: a "finishing the
    export" state (during the 60 s wait the window is hidden and says nothing); an export stuck in
    its pre-render preflight still gets the writer's 60 s (it now ends with exit 1, not an abort);
    both need a stage flag in the export worker. To reverse: set both graces to 60 and drop the
    `_leave_without_destroying` call;
  - **(d) a failed save names its true cause, from the errno only (#853).**
    `_jsonstore.why_not_written` (Qt-free): ENOSPC and EDQUOT say "no space left on the disk";
    EROFS "the disk is read-only"; EACCES and EPERM "permission denied on <folder>" (or just
    "permission denied"); any other errno, or none, claims no cause, and the system's words stay in
    the session log. The tail says what is on disk: "the Library and PB history won't include it"
    only when the index truly has no row for the recording, otherwise "the Library keeps it as last
    saved". The raw system text with a path (`str(exc)`) is no longer shown at three sites (Save as
    track, the saved-tracks Rename/Delete/Restore box, Library ▸ Back up…): the cause, or the
    system's reason alone in brackets, with no filename. No message is wider than 0.50.0's in the
    status bar's font (Save as track excepted: it now names the folder, and still fits at 1280).
    The `BackupFailed` sentences are unchanged (section 51 (b)). A structural guard (an AST scan
    of every string literal in `studio/`) fails any new message that hard-codes "permission"
    outside the helper and a 6-entry allow-list. To reverse: the words are one table in
    `_jsonstore.py`;
  - **(e) not ruled, awaiting the owner**: everything the standing list below carries, unchanged.
    Nothing was added;
  - **(f) found, not fixed** (each true on 0.51.0, from the pull requests' reading and
    measurements):
    - after the first frame a Cancel or a close can wait up to about 80 s at the write (the mux:
      writer drain, reader close, encoder and decoder waits, by reading), past the 60 s close
      deadline; a quit then ends with exit 1, not an abort;
    - the window is hidden and silent during an export's 60 s close wait (ruling (c));
    - `free_bytes` and `os.stat` on a volume that does not answer are system calls no Cancel can
      reach;
    - an encoder capability probe's ffmpeg outlives the app until its own 20 s timeout when the
      window closes while the renderer waits on it; a hung encoder child outlives the app after
      the hard exit, as it did after 0.50.0's abort;
    - a load stuck in its post-ingest compute for longer than 2 s is now left at 2 s with exit 0,
      where 0.50.0 waited for it;
    - when the Library and the timing lines both fail, the cause is said twice and the status bar
      elides the second clause; "the disk" does not say which disk;
    - "could not open <folder>" (revealing a folder in Finder) still prints a full path; it is
      not a save.
- **Baselines re-cut**: none. No golden figure moved and no pixel pin was re-pinned. Expectations
  changed: #853 `test_studio_features` (a Library write failure: `_library_unwritable` is a
  `LibraryRefused` tuple, the notice the EACCES words) and `test_debrief_lands_right` (the ENOSPC
  words). New test files: `test_one_video_export_at_a_time`, `test_the_export_check_obeys_cancel`,
  `test_a_quit_never_ends_in_a_crash`, `test_a_full_disk_is_called_a_full_disk`. CTest registers
  306 tests at 0.51.0 (5 Catch2 executables, 250 Python files, 44 footage checks, 6 VideoToolbox
  checks and 1 soak), 4 more than at 0.50.0.
- **Process.** Each pull request measured 0.50.0 and its branch on synthetic sessions and
  stand-ins, each in its own temp folder: #850 with stand-in renders through the real
  `_run_video_export`; #851 with a stand-in ffprobe that only sleeps, a stand-in child that
  ignores SIGKILL, and the real dialog and renderer; #852 with the real `main()` on the bundled
  sample in a child process, stand-in workers blocked on an event; #853 with the store writer made
  to raise ENOSPC, EROFS, EACCES and EIO at its fsync and rename in one real offscreen window. No
  disk was filled, nothing was mounted, and no real share hung. The release itself ran no QA
  window and no capture.
- **The media.** No capture ran at 0.51.0; every still is kept under a waiver renewed at 0.51.0.
  No pull request of this wave changed what a still shows (`studio/overlay/`, `map_view.py`,
  `share_card.py` and the Stats page are untouched; `central_view.py` gained only a close-time
  flush and an errno field), so the three known stale at 0.49.0 stay stale for the same reasons
  and no new one is added: `lapstrip.png` (the old footer words), and `overlay.jpg`,
  `best-lap.jpg` and `best-lap.mp4` (no `Δbest` label and no track · date line). `og.png` is
  untouched.
- **What could not run for it.** No real footage was used, so every `footage.*` check reports
  Skipped by name. Nothing was checked with a real ⌘Q on a real Mac, a real hung network share or
  a really full disk. The full gate, the soak and the smoke run after this pull request, on its CI
  and once locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, section 51 (f)).
  1. Real footage, VideoToolbox, 4K HEVC and a real display were not run in these waves (every
     `footage.*` check skipped by name).
  2. Figures only real recordings can settle: IMU "within N %", the 0.04–0.07 s lead, the 25 % /
     35 s partial-GPS thresholds, r 0.4–0.7.
  3. Three recordings' coaching figures have never been run.
  4. The reach rule (`coaching.SECOND_PASS_STEP_S = None` undoes it, amending COACHING-4 (1),
     sections 33 and 35) awaits his word.
  5. Library keys: should a renamed recording keep its row and notes (`library.same_recording`
     already recognises it); should same-name recordings starting close together stay one row.
  6. Backup policy (section 51 (d), measured in #837 and #839): when no damaged-copy slot is usable
     a damaged file replaces the last good `.bak` (in the Library that loses Clear's undo); a
     saved-tracks `.bak` holding a deleted circuit is overwritten by the next rescue; from the 4th
     damaged file the newest earlier copy is the one replaced. The app now says so; which copy
     should survive is his call.
  7. GoPro numbering after a card format; pictures that need real footage or an upload (`og.png` and
     the social preview are never replaced by the coordinator).
  8. Small and still true: a seek aimed inside the last part-millisecond of a chapter lands up to
     0.7 ms early; a hard crash in the few milliseconds between Clear's renames can leave some
     stores cleared; replacing a file (a video too, since #841) drops its Finder tags and creation
     date; a restore or save whose final write fails after `.bak` was already replaced only logs it;
     emoji in a track name draw as gaps on the clip; a 9:16 export from 540p footage is 304×540 (no
     upscale); export test files are order-dependent in one pytest process. From 0.50.0: an
     encoder's shutdown after a stop, a session load on a stalled volume and the Library's
     re-measure are workers a quit can still wait on (now 2 s for the readers, ruling (c)); a
     Cancel then close that left the app running windowless offscreen, cause unknown; a cached demo
     file not checksummed on reuse, and a damaged one is a dead end; a `.DS_Store`-only folder
     counted at the Replace question; a small broken file left after a failed in-place render. New
     at 0.51.0: the items of ruling (f); the Library on a stalled volume stats on the GUI thread; a
     sidecar written by a newer version is called "damaged"; pyqtgraph is pinned only by the lock.
  9. The overlay style default (Broadcast, or a larger Classic) awaits his word (section 52 (d)).
  10. The Track · date line defaults ON for footage exports, reversible by unticking; it awaits his
      word (section 52 (c)).
  11. Whether closing the window with an export running should ask first (a quit prompt for
      multi-file batches or long renders) awaits his word (section 53 (e)).
  - **Closed this release**: from line 8, the export's pre-render size probe that ran with no
    timeout and ignored Cancel (#851), and the second export nothing refused (#850); and, not on
    the list, a close that could end in an abort with exit 134 (#852) and a full disk called a
    permissions problem (#853).

---

## 55. Recorded at the 0.52.0 release, 2026-12-13

- **v0.52.0 is a minor release**: 10 product pull requests, #855, #856, #858, #859, #865 and #881
  to #885, Wave 49 of the campaign section 8 records, whose lens was "two places that state the
  same fact must agree", and the test-and-CI work of the same wave (below). Lap times do not move.
  Corner segmentation moves on purpose: Sandown Park has 8 corners, not 7 (#856), which moves its
  corner numbers, its ideal lap and its coaching and braking figures. The synthetic golden baseline
  was re-cut once, in #881, for two text leaves (max |Δ| = 0 on numbers). This release's pull
  request adds no fix.
  - **#855**: one gap at the flag. At a lap's finish the hero, the chart readout and the exported
    clip state the Laps table's gap to the best, the difference of the two printed times (demo
    lap 5: +0.90, where the hero read +0.89 beside the table's +0.895). A 2-decimal print rounds
    the integer milliseconds half up. The step at the flag over 34 synthetic laps is under 1 ms
    (max 0.846 ms). The laps CSV, the stats summary and the HTML report are byte-identical.
  - **#856**: a sweeper and a hairpin are two corners. A merged span is cut at its curvature
    valley when the valley is at most 0.6 of the lower apex on either side (`VALLEY_RATIO`) and
    each side turns at least 90° (`MIN_SPLIT_TURN_DEG`). On a Sandown Park recording the first
    corner (179.5 m, 364.7°) becomes a sweeper (164.1°) and a hairpin (200.6°); the ideal lap
    goes 46.196 → 46.143 s against a best of 46.808 s ("on the table" 0.612 → 0.665 s), brake
    events 251 → 258, every braking commitment rises 2.2 % and every brake-point bound moves
    −0.1 to −0.4 m. The stored MK centreline keeps 12 corners and the synthetic circuit 7 (pinned).
    The 11 footage checks on that recording were re-cut and pass; rows on two other Sandown
    recordings are marked pre-split and not re-measured, and their checks now FAIL by design
    where the recording is present, until re-measured. The Library's ideal-lap stamp goes 2 → 3:
    every older row reads "Ideal lap measured by an older Pacer" until Library ▸ Update or a
    re-open. Saved focus items keep their stretch and read today's numbers.
  - **#858**: each brake has one corner. A brake onset belongs to the corner whose geometric apex
    it lies past, not to the slowest speed sample; coaching counts a brake in two corners' shared
    stretch once. No coaching table cell on the re-measured recording moved. Pane B of a
    cross-recording compare uses the printed-times gap at its flag like pane A; a zero prints
    with no sign ("≈ 0.00 s").
  - **#859** and **#865**: a window opens faster. The grid is built top-down and no page renders
    twice at open: the bundled sample's first open to first frame 446 → 304 ms (the changelog's
    0.45 → 0.30 s), the demo's window build 580 → 530 ms of CPU and one Stats render 114 → 87 ms.
    58 of 58 grabs pixel-identical (#865); every #859 grab byte-identical.
  - **#881**: a GPS-degraded mark over a mixed stretch says its make-up ("15 s: 8 s poor, 7 s
    moderate" on the demo, where it said every fix of the 15 s was rejected). DATA TRUST's
    sentence is byte-identical (100 random timelines).
  - **#882**: a ⚠ lap's gap has one colour. `data_quality.gap_is_neutral` decides it for the app
    and the exports: neutral, no ▲/▼, in the hero, the Laps bar, the Corners tab, the compare
    badges and the lap strip. The numbers do not change.
  - **#883**: one gap to the ideal. At a lap's finish Δideal is the lap's printed time less the
    ideal's (demo lap 5: +1.19 → +1.20; lap 12: +0.51 → +0.52); "on the table", the report row,
    the CORNERS note and the share card print best less ideal by the same rule, level exactly
    when the print is "0.00" (`_signal.prints_level`).
  - **#884**: "slowest corner · typical" is "slowest point · typical lap" (47.2 km/h on the demo,
    unchanged; no corner's median apex prints 47.2).
  - **#885**: a tie at print is a tie. A lap whose time prints as the best's wears the ★ (Laps
    table, video ruler, Stats PER LAP, report); `best_lap_id` stays the one Δ reference. Stats top
    speed names every lap that prints it: the demo reads "top speed · laps 4 and 7".
- **Tests and CI, internal (no changelog entry)**: #857, #860 to #880 (#868 and #872 were
  timing probes, closed unmerged) and #886. The pull-request
  CI run went from about 19 minutes to 206–244 s: five macOS shards with one deciding verdict
  (#867), 16 bundles of small files, shared windows, a recording cache, ctest seeded
  longest-first with median costs (#878), and submodules and build in the background of setup
  (#879). The floor measured with five shards is about 199 s (4 s queue, 44 s setup, 136 s tests,
  6 s post, 9 s aggregate). The soak and a new slow tier (14 checks: three re-measurements and the
  full matrices of eight sweeps) run off the PR path, on pushes to main, tags, manual runs and
  the weekly schedule. #870 fixed a frame-step test race; #886 closed two order-dependent tests at
  the test that leaked the state.
- **OWNER RULING, 2026-12-13, on CI speed: "Stop here".** The CI speed-up is closed at about
  200–240 s per pull-request run: no more runners and no further trimming rounds. Reaching 180 s
  would need about 20–26 s more (300–400 fewer test-seconds) or more runners; neither is to be
  proposed again without new evidence.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) a finished lap's gap is the difference of the printed times (#855, #883)**, rounded half
    up at 2 decimals; the switch is at `Session.at_flag`, 1 µs inside the lap's end. Mid-lap the
    running Δ is unchanged. To reverse: the hero and readout read `delta_at_lap` again;
  - **(b) the Sandown Park layout is 8 corners (#856)**, the split's two constants and their
    measured bands as above; when unsure the detector keeps one corner. A double-apex corner whose
    valley falls to 0.6 of its lower apex or below, with at least 90° each side, WILL read as two.
    To reverse: `VALLEY_RATIO = 0`;
  - **(c) a ⚠ lap's gap is neutral everywhere (#882)**, the default the exports already applied
    (section 28's one-lap clips). To reverse: `gap_is_neutral` returns False;
  - **(d) the best lap is one lap; a printed tie wears its mark (#885)**. To reverse:
    `_signal.best_lap_mark_ids` returns the best lap alone;
  - **(e) not ruled, awaiting the owner**: everything the standing list below carries, and three
    new questions (lines 12 to 14);
  - **(f) found, not fixed** (each true on 0.52.0, from the pull requests' reading and
    measurements): the Stats CORNERS-BY-LAP grid stars one lap on a tie, by design (its ★ marks
    the lap every corner window is matched to); `VideoView.exit_compare` would show a stray
    top-level window if compare were entered and left in one event-loop turn, which no gesture
    can do today; `test_central_view_realqt.py` leaves five windows shown; the PB sentence's
    fallback is tested only with an empty Library; the export's text-outline cache was not
    measured.
- **Baselines re-cut**: the synthetic golden baseline, once, in #881:
  `root.gopro.auto_marks[0][0].note` and `root.gopro_sectors.auto_marks[0][0].note` read "14 s: 8 s poor, 6 s moderate" where
  they read "GPS poor for 14 s — every fix here was rejected — no 3D lock, or DOP above 10"; no
  number moved (max |Δ| = 0). #855, #856, #858, #883, #884 and #885 left it unmoved. The 11
  footage tables of #856's recording were re-cut against the real recording. Expectations
  changed: #855 five text and value pins (0.16 → 0.17 s and 0.30 → 0.31 s among them), #883
  `test_export_disclosures`' card gap, #885 the demo's top-speed caption and the Laps-table width
  floor, #884 the demo's slowest-point caption, #882 one `_qtwait` source hash. CTest registers
  351 tests at 0.52.0 (5 Catch2 executables, 265 Python files, 16 bundles, 44 footage checks,
  6 VideoToolbox checks, 1 soak and 14 slow checks), 45 more than at 0.51.0.
- **Process.** Each product pull request measured 0.51.0 and its branch on the demo and synthetic
  recordings; #856 and #858 also re-measured one real Sandown Park recording. #882, #883 and #885
  had an adversarial review whose fix round was not re-reviewed. Every CI pull request had an
  adversarial reviewer with planted mutants. The release itself ran no QA window and no capture.
- **The media.** No capture ran at 0.52.0; every still is kept under a waiver renewed at 0.52.0,
  each saying what this release changed in it. One is now known stale because of this release:
  `ideal-lap.png` (Sandown Park in 7 corners; #856 makes it 8). The four known stale before stay
  stale: `lapstrip.png` (the old footer words), `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4`
  (no `Δbest` label and no track · date line), and `data-trust.png` keeps the sentence #824
  removed. No other still shows a mark's note, a ⚠ lap, a hero at a lap's finish, a printed tie or
  the renamed Stats captions. `og.png` is untouched.
- **What could not run for it.** The release used no real footage, so every `footage.*` check
  reports Skipped by name in its runs. The full gate, the soak, the slow tier and the smoke run
  after this pull request, on its CI and once locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, section 51 (f)).
  1. Real footage, VideoToolbox, 4K HEVC and a real display were not run in these waves (every
     `footage.*` check skipped by name).
  2. Figures only real recordings can settle: IMU "within N %", the 0.04–0.07 s lead, the 25 % /
     35 s partial-GPS thresholds, r 0.4–0.7.
  3. Three recordings' coaching figures have never been run; two Sandown recordings' tables are
     marked pre-split since #856 and need re-measuring.
  4. The reach rule (`coaching.SECOND_PASS_STEP_S = None` undoes it, amending COACHING-4 (1),
     sections 33 and 35) awaits his word.
  5. Library keys: should a renamed recording keep its row and notes (`library.same_recording`
     already recognises it); should same-name recordings starting close together stay one row.
  6. Backup policy (section 51 (d), measured in #837 and #839): when no damaged-copy slot is usable
     a damaged file replaces the last good `.bak` (in the Library that loses Clear's undo); a
     saved-tracks `.bak` holding a deleted circuit is overwritten by the next rescue; from the 4th
     damaged file the newest earlier copy is the one replaced. The app now says so; which copy
     should survive is his call.
  7. GoPro numbering after a card format; pictures that need real footage or an upload (`og.png` and
     the social preview are never replaced by the coordinator).
  8. Small and still true: a seek aimed inside the last part-millisecond of a chapter lands up to
     0.7 ms early; a hard crash in the few milliseconds between Clear's renames can leave some
     stores cleared; replacing a file (a video too, since #841) drops its Finder tags and creation
     date; a restore or save whose final write fails after `.bak` was already replaced only logs it;
     emoji in a track name draw as gaps on the clip; a 9:16 export from 540p footage is 304×540 (no
     upscale); export test files are order-dependent in one pytest process. From 0.50.0: an
     encoder's shutdown after a stop, a session load on a stalled volume and the Library's
     re-measure are workers a quit can still wait on (now 2 s for the readers); a Cancel then close
     that left the app running windowless offscreen, cause unknown; a cached demo file not
     checksummed on reuse, and a damaged one is a dead end; a `.DS_Store`-only folder counted at
     the Replace question; a small broken file left after a failed in-place render. From 0.51.0:
     the items of section 54 ruling (f); the Library on a stalled volume stats on the GUI thread; a
     sidecar written by a newer version is called "damaged"; pyqtgraph is pinned only by the lock.
     New at 0.52.0: the items of ruling (f) above.
  9. The overlay style default (Broadcast, or a larger Classic) awaits his word (section 52 (d)).
  10. The Track · date line defaults ON for footage exports, reversible by unticking; it awaits his
      word (section 52 (c)).
  11. Whether closing the window with an export running should ask first (a quit prompt for
      multi-file batches or long renders) awaits his word (section 53 (e)).
  12. A ⚠ lap can still take the ★ corner-best mark in the Corners tab (seen on the synthetic
      dropout recording, inside the lap's own GPS gap: laps 3 and 4 wear 4 stars each, #882):
      should a ⚠ lap's corner be eligible for the corner best?
  13. The gap to the BEST at a printed 5 ms reads "0.00 s" on the hero, "+0.005" in the Laps table
      and "0.01" in the PB sentence (#855's band, pinned by its test): should it be settled the way
      #883 settled the ideal, level only when the print is "0.00"? *Answered at 0.53.0: yes, by
      section 56 (b) (#889).*
  14. The speed chart's gain/loss shading is still coloured on a ⚠ lap (left on purpose in #882, a
      per-metre comparison rather than the lap's gap): should it go neutral too?
  - **Closed this release**: from line 8 nothing; not on the list, the hero, chart readout and clip
    disagreeing with the Laps table at a lap's finish (#855), the Sandown sweeper and hairpin read
    as one corner (#856), a brake counted for two corners (#858), a mixed GPS mark calling every fix
    rejected (#881), a ⚠ lap's gap coloured in the app but not on its clip (#882), the Δideal at the
    flag a hundredth off its printed times (#883), a "slowest corner" that was no corner (#884) and
    a printed tie unstarred (#885); and the `test_coaching` reverse-order dependence (#886).

---

## 56. Recorded at the 0.53.0 release, 2026-12-14

- **v0.53.0 is a minor release**: 2 product pull requests, #888 and #889, and one test pull
  request, #890, of the wave after section 55's. Lap times do not move, and nor does corner
  segmentation. The synthetic golden baseline was not re-cut, and no pixel pin was re-pinned. This
  release's pull request adds no fix.
  - **#888**: the same NEW PB mark on every open. The lap card (and the report's card, which embeds
    it) read the first open's PB verdict, and a re-open decides none, so one recording against one
    Library gave a card with "NEW PB" on its first open and without it on every open after. On two
    synthetic heats the re-opened card's PNG now hashes as the first open's (`ed0a2c1841d2`, "NEW
    PB · −0.69 s"); a recording alone in an empty Library is unchanged. Only the card changes.
  - **#889**: one figure for a 5 ms gap. A finished lap exactly 5 ms off the best printed "0.00"
    on the hero, the burned Classic tail, Broadcast's Δ and the compare seam, and "+0.01" in the lap
    strip's legend and the Lap race readout (−5 ms the same with a minus); on a synthetic session
    every 2-decimal surface now prints ±0.01 at ±5 ms, and the rows from −7 to +7 ms other than ±5
    are unchanged. The 3-decimal Laps table is unchanged.
- **Tests, internal (no changelog entry)**: #890. `test_central_view_realqt.py` hid none of the
  five windows it showed; each test now hides them, and the file fails if anything it showed is
  still on screen at its end. `test_export_gates.py` and `test_app_chrome.py` replaced
  `sidecar.sidecar_path` at import with one shared file, so in one pytest process every later
  recording shared it and two `test_debrief_lands_right` tests failed after either file; the
  diverted path is now one file per recording.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) the lap card's NEW PB mark is a function of the session and the Library as it stands,
    never of whether this open was the first (#888).** A later session on the track, faster or
    slower, means no mark. Recordings of the same heat (the existing 60 s start rule,
    `library.heat_rows`) are left out when judging, and only the heat's fastest file (and any file
    with an equal best) carries the mark. Known edges, not fixed: a camera started more than 60 s
    late counts as a later session, so no card of that heat carries the mark; renaming the circuit
    after the card was decided leaves it as decided; on a re-open the toast and the debrief still
    say nothing about the standing. To reverse: `LibraryController.card_pb` returns the load's
    `pb_standing` and `previous_pb` date again, as before #888;
  - **(b) one gap prints one figure on every 2-decimal surface (#889)**, the figure
    `printed_gap_ms` gives; the zero band (`theme.DELTA_EVEN_EPS_S`) stays only on the raw running
    Δ, and the colour and arrow of a printed gap follow what is printed (`theme.reads_even`). At
    exactly ±5 ms this changes the hero, the burned overlay tail, Broadcast's Δ, the compare seam,
    the compare pane badges (now coloured, with an arrow), the hero tooltip, the compare export's
    finish frame and the cross-recording reference gap. To reverse: `format_delta_value` and
    `reads_even` treat a `PrintedGap` as the raw Δ, inside the band;
  - **(c) not ruled, awaiting the owner**: the standing list below, among it from section 55 a ⚠
    lap taking the corner ★ (line 12) and the speed chart's shading on a ⚠ lap (line 14). Section
    55's line 13, the gap to the best at a printed 5 ms, is answered by (b) above;
  - **(d) found, not fixed** (each true on 0.53.0, from the pull requests' runs):
    `tests/test_fullscreen_readout.py` run before `tests/test_central_view_realqt.py` in one pytest
    process fails `test_tab_bar_switches_pages_and_names_the_corners_lap` (the tab reads "Corners ·
    quickest" where the lap's name is expected; likely `tests/_shared_window.py` never closing its
    pooled windows, so a corners-view preference outlives them); `test_quickest_strips_and_compares`' 30 ms
    median repaint budget failed once in CI on a slow runner (about 40 ms) and passed on re-run.
- **Baselines re-cut**: none. Expectations changed: #889 moved `test_one_gap_at_the_flag`'s ±5 ms
  rows from the band to the print and its arrow pin to the print. CTest registers 351 tests at
  0.53.0 (5 Catch2 executables, 265 Python files, 16 bundles, 44 footage checks, 6 VideoToolbox
  checks, 1 soak and 14 slow checks), as at 0.52.0.
- **Process.** Each product pull request measured its branch against main on synthetic recordings
  only, with the app support jailed, and had one review round whose fixes landed in the same pull
  request (#888: the heat's other cameras and equal bests; #889: the compare badges and the hero
  tooltip). The release itself ran no QA window, no screenshot and no capture.
- **The media.** No capture ran at 0.53.0; every still is kept under a waiver renewed at 0.53.0,
  each saying what this release changed in it. None becomes known stale because of this release:
  no still shows a re-opened lap card or a finished lap exactly 5 ms off the best (argued from the
  code, not checked by a render). The five known stale before stay stale: `ideal-lap.png` (Sandown
  Park in 7 corners), `lapstrip.png` (the old footer words), `overlay.jpg`, `best-lap.jpg` and
  `best-lap.mp4` (no `Δbest` label and no track · date line), and `data-trust.png` keeps the
  sentence #824 removed. `og.png` is untouched.
- **What could not run for it.** The release used no real footage, so every `footage.*` check
  reports Skipped by name in its runs. The full gate, the soak, the slow tier and the smoke run
  after this pull request, on its CI and once locally by the coordinator.
- **Open, and waiting for the owner or real footage**: section 55's standing list, lines 1 to 14,
  stands, except line 13 (answered by (b)); line 8 gains the items of ruling (d) above.
  - **Closed this release**: section 55's line 13 (#889); and, not on the list, the lap card's
    mark changing with which open it was (#888), section 55 (f)'s `test_central_view_realqt.py`
    leaving five windows shown (#890), and the shared test sidecar behind two
    `test_debrief_lands_right` failures in one pytest process (#890).

---

## 57. Recorded at the 0.54.0 release, 2026-12-14

- **v0.54.0 is a minor release**: 4 product pull requests, #892 to #895, of the wave after
  section 56's. Lap times do not move, and nor does corner segmentation. No Session, timing,
  geometry or Δ number changes, the synthetic golden baseline was not re-cut, and no pixel pin was
  re-pinned. This release's pull request adds no fix.
  - **#892**: the Coaching page says on its first open what any refresh says. On the demo at
    1440×900 its first open hid the one-line theme sentence and pinned the third row a line too
    tall (73 px, not 58); a bare re-layout showed it. The cause was the vertical scrollbar's width
    read while the page was off screen (`isVisible()` is False there for a bar still taking its
    12 px), so the bar came off twice. One helper, `_narrow_viewport_px`, reads it from geometry
    (`maximumViewportSize` less the bar) for all three sites. At 1280×800 the sentence still hides,
    on page height, as on 0.53.0.
  - **#893**: one speed at the playhead. The chart readout strip and the datum line read the
    plotted ~400-point curve, so the strip could print another speed than the hero ("speed 68.7
    km/h" under "67 km/h" on the demo) and a Δ off the hero's source (on a noisy synthetic
    recording up to 13.7 ms, median 0.47 ms). They now read the hero's sources
    (`Session.speed_at_time`; `ideal_delta_shown` or `lap_delta_shown` for the chart's baseline),
    one decimal finer. Over every lap of three synthetic recordings, 0 positions differ beyond a
    rounding tie (118, 112 and 164 on 0.53.0). About +6 µs per tick.
  - **#894**: Compare off puts the playhead back where it was. Entering compare parks pane A on
    lap A's start, and leaving it restored the lap pick but left the playhead on the line (demo:
    parked at 5:02.963, back at 4:42.400). Now the user's toggle off, or Coaching ▸ Clear
    reference under a cross-recording compare, seeks back once, and paused stays paused.
  - **#895**: mph means mph in the hovers too. In mph the chart readout's noise (±0.39 mph, was
    ±0.62 km/h) and the speed chart's gain gate (±1.09 mph, was ±1.75 km/h) convert, also in a
    window built with mph already saved; the Stats STRAIGHTS hovers say "a few mph". A walk of
    every visible text and hover in an mph window found no other km/h.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) one speed at the playhead (#893).** Every surface that prints the playhead's speed or Δ
    reads the session's value there: the hero, the chart readout strip, both ends of the datum
    line, the compare panes and the export overlay. The window statistics, the datum interval's
    interior and its "Δ … over it", and the Δ hover dot stay on the drawn line. A rounding tie
    between the hero's whole number and the strip's tenth (session 91.476: "91" and "91.5") is
    accepted as one value at two precisions, about 1 position in 20 (3–7 of 96 per recording);
    the hero, the compare panes and the burned export frames are not moved to close it. The same
    holds for the Δ's 2 and 3 decimals. To reverse: `PlotsView._speed_at_time` and
    `_delta_at_time` read the plotted curve again, as before #893;
  - **(b) inside a GPS hole the strip prints the hero's sample (#893)**, which can sit about
    15 km/h from the drawn line, a straight chord across the hole (15.2 km/h, 53 px, stepping every
    0.1 s through a 3.2 s hole of the synthetic dropout recording; outside holes at most 2.8 km/h).
    What a hole should print, on the hero and the strip alike, is OPEN (line 15 below). To
    reverse: as (a);
  - **(c) Compare off returns the playhead only if it was not moved inside Compare (#894).** Any
    move of pane A more than half a frame (17 ms) from entry's target, even one back to the line,
    a lap-A pick (even of the same lap) or a pass compare forgets the place. Only the toggle off
    and Clear reference under a cross compare restore; every other way out (a lap pick, a Lap
    race, a timing edit) restores nothing. To reverse: `CompareController._back_to_place` returns
    without seeking;
  - **(d) the CSV export hovers say "metric units" (#895)**, since km/h is not SI. The Units menu's
    own "km/h" item, its hover naming both choices, and the fixed-schema CSV (`entry_kmh`,
    `C1_apex_kmh`) stay km/h. To reverse: the two hovers in `app.py` say "SI units" again;
  - **(e) found, not fixed** (each true on 0.54.0, from the pull requests' runs and reading): in
    #893 the strip's Δ with a reference recording loaded is not pinned by a test (a mutant sending
    it back to the curve survives; pinning it would cost about 0.8 s), and the compare mode's strip
    against pane A's badge for one tick was not measured in a live compare; in #892 only the first
    of the three helper sites is pinned (reverting either other site alone changed nothing visible
    at 21 sizes); #894's two lap checks at the restore are defensive and unreachable today, so
    unpinned; after a load, File ▸ Export's items keep the no-session or no-laps reason as their
    hover until the menu is first opened (`ExportController` re-syncs the gate on `aboutToShow`).
- **Baselines re-cut**: none. Expectations changed: #895 moved `test_chart_instruments` from the
  `SLOPE_FLOOR_NOTE` constant to `slope_floor_note()`. No test file was added or removed; CTest
  registers 351 tests at 0.54.0 (5 Catch2 executables, 265 Python files, 16 bundles, 44 footage
  checks, 6 VideoToolbox checks, 1 soak and 14 slow checks), as at 0.53.0.
- **Process.** Each product pull request measured its branch against main on the demo and
  synthetic recordings only, with the app support jailed, and planted mutants against its own
  tests (#893: 15 of 16 killed; #894: 12 of 15, the three survivors argued above or equivalent).
  #894 also ran the real `QMediaPlayer` in software decode once each way. No pull request used real
  footage or a reference recording made from it. The release itself ran no QA window and no
  capture; it measured two stills' readout strips (below).
- **The media.** No capture ran at 0.54.0; every still is kept under a waiver renewed at 0.54.0,
  each saying what this release changed in it. Three become known stale because of this release,
  each in one character of the chart readout strip (#893): `hero.png` prints "speed 93.3 km/h"
  where 0.54.0 prints 93.2 at the same playhead, `og.png` is cut from it and shows the same strip,
  and `quickest.png` prints "speed 69.0 km/h" where 0.54.0 prints 69.3. Measured by opening the
  demo built by `make_demo` in the real window offscreen, at each shot's own playhead, on the tree
  before #893 (93.3 and 69.0, as published) and on 0.54.0; not a capture. `debrief.png` already
  shows the Coaching summary sentence #892 is about. The five known stale before stay stale:
  `ideal-lap.png` (Sandown Park in 7 corners), `lapstrip.png` (the old footer words),
  `overlay.jpg`, `best-lap.jpg` and `best-lap.mp4` (no `Δbest` label and no track · date line),
  and `data-trust.png` keeps the sentence #824 removed. `og.png` is not re-uploaded.
- **What could not run for it.** The release used no real footage, so every `footage.*` check
  reports Skipped by name in its runs. The full gate, the soak, the slow tier and the smoke run
  after this pull request, on its CI and once locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, section 55's, carried
  forward).
  1. Real footage, VideoToolbox, 4K HEVC and a real display were not run in these waves (every
     `footage.*` check skipped by name).
  2. Figures only real recordings can settle: IMU "within N %", the 0.04–0.07 s lead, the 25 % /
     35 s partial-GPS thresholds, r 0.4–0.7.
  3. Three recordings' coaching figures have never been run; two Sandown recordings' tables are
     marked pre-split since #856 and need re-measuring.
  4. The reach rule (`coaching.SECOND_PASS_STEP_S = None` undoes it, amending COACHING-4 (1),
     sections 33 and 35) awaits his word.
  5. Library keys: should a renamed recording keep its row and notes (`library.same_recording`
     already recognises it); should same-name recordings starting close together stay one row.
  6. Backup policy (section 51 (d), measured in #837 and #839): when no damaged-copy slot is usable
     a damaged file replaces the last good `.bak` (in the Library that loses Clear's undo); a
     saved-tracks `.bak` holding a deleted circuit is overwritten by the next rescue; from the 4th
     damaged file the newest earlier copy is the one replaced. The app now says so; which copy
     should survive is his call.
  7. GoPro numbering after a card format; pictures that need real footage or an upload (`og.png` and
     the social preview are never replaced by the coordinator).
  8. Small and still true: the items section 55's line 8 lists; from 0.53.0, the items of section
     56 ruling (d); new at 0.54.0, the items of ruling (e) above.
  9. The overlay style default (Broadcast, or a larger Classic) awaits his word (section 52 (d)).
  10. The Track · date line defaults ON for footage exports, reversible by unticking; it awaits his
      word (section 52 (c)).
  11. Whether closing the window with an export running should ask first (a quit prompt for
      multi-file batches or long renders) awaits his word (section 53 (e)).
  12. A ⚠ lap can still take the ★ corner-best mark in the Corners tab (seen on the synthetic
      dropout recording, inside the lap's own GPS gap: laps 3 and 4 wear 4 stars each, #882):
      should a ⚠ lap's corner be eligible for the corner best?
  13. *Answered at 0.53.0 by section 56 (b) (#889).*
  14. The speed chart's gain/loss shading is still coloured on a ⚠ lap (left on purpose in #882, a
      per-metre comparison rather than the lap's gap): should it go neutral too?
  15. What a GPS hole should print at the playhead (ruling (b)): the nearest sample, up to 1.6 s
      away, which the hero and now the strip print, or something the drawn chord agrees with.
  16. The hero clamps a negative Δ-to-ideal to "Δideal 0.00 s" (`theme.format_ideal_run`) while
      the chart readout strip prints it signed ("Δ to ideal −0.020 s"): 2 of 40 noisy best-lap
      positions and 1 of 40 on the demo, on 0.53.0 and 0.54.0 alike (#893). Should they agree?
  17. At rest after a load the hero prints the lap's whole gap ("Δideal +0.30 s whole lap" on the
      demo) while the strip prints the playhead's ("Δ to ideal 0.000 s"), on 0.53.0 and 0.54.0
      alike (#893). Should they agree?
  - **Closed this release**: nothing on the list; not on it, the Coaching page's first open hiding
    its summary at 1440×900 (#892), the strip and the datum line printing another speed and Δ than
    the hero (#893), Compare off leaving the playhead on the start line (#894), and three hovers
    in km/h in an mph window (#895).

---

## 58. Recorded at the 0.55.0 release, 2026-12-16

- **v0.55.0 is a minor release**: 6 product pull requests, #897, #898 and #900 to #903, and one
  test pull request, #899, of the wave after section 57's. Its theme: what was shown for one
  recording or one timing no longer outlives it. Lap times do not move, and nor does corner
  segmentation. No Session, timing, geometry or Δ number changes, the synthetic golden baseline
  was not re-cut, and no pixel pin was re-pinned. This release's pull request adds no fix.
  - **#897**: a reference belongs to the recording it was picked for. A reference load still
    running when another recording finished opening was adopted onto it with no message, opened a
    previous-PB cross compare on it, or raised a modal "these don't look like the same track" over
    it. A pick now remembers its recording (the sidecar path, `_recording_identity`); a result for
    a recording no longer open is dropped (`_drop_orphaned_reference`) with one status line,
    "Reference not loaded — you opened another recording while it was loading.", and a result that
    arrives before the primary load settles is held, not refused.
  - **#898**: video focus ends with the view that entered it. F, then opening another recording,
    left the window full screen over a new view with nothing in focus, and it took Esc twice to get
    out. `CentralView.dispose` now calls `set_video_focus(False)`, the path F and Esc take. A full
    screen chosen with ⌘⌃F and no F survives a reload.
  - **#900**: an Inspect panel closes with its recording. "Inspect this number…" panels were
    parented to the window, so one for the previous recording stayed on screen over the next
    ("0:45.752", the old recording's), and a start-line move left three panels stating the old
    time. They are now parented to their table, and `CentralView.close_inspect_panels` runs at
    dispose and on `timingEdited`.
  - **#901**: a timing edit ends the PB card it outdated. A drag that moved the ★ (lap 2 → 4 on a
    synthetic recording) left the card stating 0:45.195 for the rest of its 6 s, and indefinitely
    under the pointer. `timingEdited` now calls `LibraryController.clear_pb_card`, connected before
    the Library refresh, so a card the edit's own retried verdict raises stays up.
  - **#902**: an expired status line gives the bar back. "Load cancelled — kept the recording
    already open." (and every timed line over a notice) left the bar empty when it expired.
    `StudioWindow._give_the_bar_back`, on `QStatusBar.messageChanged`, re-decides the notice
    whenever the bar empties while the session view is central. A census found 74 timed
    `showMessage` calls; all are covered with no call site changed. #897's own per-line timer is
    removed.
  - **#903**: a timing edit that re-times the laps ends the debrief. A start-line drag under the
    first-open debrief (best 0:44.949 → 0:45.113, shortlist C1/C5/C6 → C7/C4/C5) left its lead and
    focus list stating the old figures; at an unknown circuit, Undo or Revert put the auto-fitted
    line back under a debrief still up. `CentralView._end_outdated_debrief` on `timingEdited`
    compares the laps the debrief was shown on with the current ones and closes it through Esc's
    path when they differ; a sector edit leaves it up.
- **Tests, internal (no changelog entry)**: #899. `test_video_view_compare.py` built parentless
  views and panes and never deleted them; the cycle collector later emptied them mid-teardown and a
  `PlayerPane.eventFilter` traceback fired in whatever test ran then (one three-file pytest process
  failed on main). Every test now releases what it builds, and the file fails if any view it built
  is left alive or on screen.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) a reference result belongs to the recording it was picked for (#897).** The same
    recording, by sidecar path, keeps it (a reopen, or Load full recording over a one-chapter
    subset of it); a pick made during a load belongs to what that load leaves open (the incoming
    recording if it lands, the kept one if it is cancelled, fails or rolls back); a late result for
    another recording is dropped with a status line, never a dialog. To reverse:
    `_drop_orphaned_reference` drops nothing;
  - **(b) video focus ends when its view is disposed, by the same path as F and Esc (#898).** To
    reverse: `CentralView.dispose` no longer calls `set_video_focus(False)`;
  - **(c) the Inspect panel closes when its recording is replaced or a timing line changes; it is
    not refreshed live (#900).** A closed panel is re-opened by right-clicking the cell again. To
    reverse: drop `close_inspect_panels` from `CentralView.dispose` and from `timingEdited`;
  - **(d) a committed timing edit ends the personal-best card; a card the edit itself earns stays
    (#901).** To reverse: `timingEdited` no longer calls `clear_pb_card`;
  - **(e) whenever the status bar empties over an open recording, however it was emptied, that
    recording's own notice comes back; over the loading card or the welcome page it stays empty
    (#902).** This covers explicit clears too (`_retract_status`, a gate refusal cleared, a load's
    start while the old view is still central). To reverse: `_give_the_bar_back` returns at once;
  - **(f) a timing edit that re-times the laps closes the debrief like Esc; it is not rebuilt
    (#903)**, because a rebuild would rewrite the focus picks saved under the old corner numbers
    (this open's default is already in `focus.json`, and `pre_promote_focus` fills free slots
    only). A sector edit leaves it up. To reverse: `_end_outdated_debrief` returns at once.
- **Baselines re-cut**: none. No test file was added or removed and no bundle or CTest table
  changed, so CTest registers 351 tests at 0.55.0, as at 0.54.0 (counted from the file list, not
  from a build).
- **Process.** Each product pull request measured its branch against main on synthetic recordings
  only, offscreen, with the app support jailed, and watched its new tests fail on the unfixed tree
  (except one #902 test: a failed open already kept its notice on main). #897 also planted three
  mutants (all killed), #902 two (both killed), and #903 one that survived and is argued in it
  (slot order does not matter; the snapshot does). No pull request used real footage or a real
  display. The release itself ran no QA window and no capture.
- **The media.** No capture ran at 0.55.0; every still is kept under a waiver renewed at 0.55.0.
  None of the six pull requests changes a still at rest: each acts on a reload, a reference load,
  a timing edit, an Inspect panel, F, or a status line's expiry, and no shot does any of these
  (argued from the code and the published pixels, not checked by a render). The known stale
  stay stale: `hero.png` and `og.png` (93.3 where the app prints 93.2), `quickest.png` (69.0 where
  it prints 69.3), `ideal-lap.png`, `lapstrip.png`, `overlay.jpg`, `best-lap.jpg`, `best-lap.mp4`,
  and `data-trust.png`. `og.png` is not re-uploaded.
- **What could not run for it.** The release used no real footage, so every `footage.*` check
  reports Skipped by name in its runs. The full gate, the soak, the slow tier and the smoke run
  after this pull request, on its CI and once locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, section 57's, carried
  forward). Lines 1 to 17 stand as section 57 lists them. Added at 0.55.0, the items of line 8
  below and lines 18 to 21:
  - line 8, new at 0.55.0: `test_export_probe` failed once in CI on its probe timing
    (`test_the_first_export_click_opens_at_once_and_the_hint_waits_for_the_h264_probe`, on #898's
    run) and passed 5 of 5 runs locally at the release; F, then a slow open, then Cancel on the
    loading card returns to the same recording out of full screen (by reading the code; Cancel is
    not driven by a test); the Inspect panel's title does not name its recording; the re-parented
    Inspect panel was only run offscreen, so its stacking above the main window on a real display
    was not checked; the outgoing recording's notice stays on the bar while another recording
    loads (#902).
  18. At an unknown circuit, placing the line lands the debrief; Undo closes it (#903); placing the
      line again does not bring it back, because the landing's retries are spent, and no command
      re-enters it.
  19. Every committed timing edit, a sector edit included, ends the PB card even when the best lap
      did not change (#901). Should only an edit that moves the best end it?
  20. A recording moved or copied to another folder counts as another recording for a pending
      reference pick (the identity is the first chapter's sidecar path, #897).
  21. A window maximized before F is not restored to maximized when F, Esc or a reload ends the
      focus: `showNormal` clears it (#898). Restoring the pre-F state would belong in `app.py`.
  - **Closed this release**: nothing on the list; not on it, a reference landing on the wrong
    recording (#897), a reload landing full screen with nothing in focus (#898), an Inspect panel
    outliving its recording or timing (#900), a PB card stating a best the ★ had left (#901), an
    empty bar after a timed line (#902), and a debrief stating the old best and corners after a
    re-timing edit (#903).

## 59. Recorded at the 0.56.0 release, 2026-12-16

- **v0.56.0 is a minor release**: 5 product pull requests, #905 to #909, of the wave after section
  58's. Its theme: what you saved is what you get back. Lap times do not move, and nor does corner
  segmentation. No Session timing, geometry or Δ number changes; the synthetic golden baseline was
  not re-cut (#905 keeps it with a 1 µs same-lap tolerance, without which one leaf moved by
  4.7e-9), and no pixel pin was re-pinned. This release's pull request adds no fix.
  - **#905**: the rotation cross-check counts the laps on screen. `Session._build_rotation` took
    it once, over the laps the loader's lines cut, and nothing took it again after a saved line was
    restored or the start line was dragged: with 6 laps in the table the row said "within 0.6 %
    over 7 closed laps", across a quit and reopen too, and the same saved line printed 0.6 % or
    0.7 % depending on which line the loader fitted first (synthetic, seed 603). `rotation.recheck`
    re-takes it over the valid laps when they differ from the load's (3.0 ms over 7 laps, against
    11.4 ms for the load's check with its sweep); on the loader's laps `Session.rotation_cross`
    returns the load's own object.
  - **#906**: a deleted circuit's sessions keep its name. A reopen detects no circuit once the
    circuit is deleted, and `library.upsert` replaced the row of the same chapters whole, so each
    reopen set its `track` to None, against the track manager's promise. `_keeps_its_circuit`
    carries the stored name when the replacement detected none; a detected name still replaces it.
  - **#907**: Forget this recording takes the focus-list corners set on it. `focus.forget_and_save`
    drops every item whose baseline is that recording, after a copy to `focus.json.delete.bak`
    (`_jsonstore.back_up`, which changes nothing when the copy cannot be written). On main the
    Coaching page went on saying "There's no session record for 23 Aug and 30 Aug…" about the
    forgotten recording. The confirm now names the corners and their copy (400 × 207 → 400 × 239).
  - **#908**: Restore… and Back up… say what they hold. The Restore confirm now says "Your session
    records and your marks are put back with it"; Back up…'s tooltip and done line say the copy is
    the library index only, not the session records, marks or saved tracks. What is copied and
    restored did not change (the copy's keys are `entries` and `version`, as on main).
  - **#909**: a verified best survives an unverified reopen. After #906, a recording timed on the
    deleted circuit's line came back on an auto-fitted line, and its reopen replaced the verified
    row (0:45.082 verified → 0:45.103 provisional on a synthetic, off the PB chart).
    `library._verified_row_outlives` now keeps such a row whole at a load and in Library ▸ Update,
    which counts it "kept: its circuit is no longer saved" (`REMEASURE_KEPT`) instead of "updated".
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) the rotation cross-check is measured over the laps on screen (#905).** It is re-taken
    when the valid laps differ from the load's; the installed GPS lag is untouched (the picture is
    not re-synced) and the load's lag measurement is carried over into the re-taken check. To
    reverse: `Session.rotation_cross` returns the load's check whatever the laps;
  - **(b) a Library row keeps the circuit name it was analysed under when the same recording is
    reopened and no circuit is detected; a detected name still replaces it (#906).** To reverse:
    `library._keeps_its_circuit` returns `new`;
  - **(c) at a load and in Library ▸ Update, an unverified measurement that detects no circuit does
    not replace a stored row that is verified and names a circuit (#909).** A timing edit in the
    open session (a drag, Revert start/finish line, Save as track) always writes what the session
    measures; the kept row still takes new file paths, so a moved recording is not "Footage not
    found". To reverse: `library._verified_row_outlives` returns False;
  - **(d) Forget also removes the focus-list corners set on that recording, after a
    `.delete.bak` copy (#907).** Items set on other recordings stay; a refused copy keeps them and
    the status bar says so. To reverse: `_forget_recording` no longer calls
    `focus.forget_and_save`;
  - **(e) the Restore… confirm names only what the restore will put back (the index, the session
    records and the marks); Back up… copies the library index only and says so (#908).** What is
    copied was NOT changed, only the words. To reverse: put the 0.55.0 sentences back.
- **Baselines re-cut**: none. Expectations changed on purpose: #907's
  `test_every_other_write_to_the_record_store_moves_the_verdict_too` (it pinned the stale "no
  session record for 23 Aug" after a Forget), #908's
  `test_the_privacy_note_names_the_file_holding_your_circuits` (new tooltip words, tracks.json still
  named as not copied), and #909's rewrite of #906's second-recording assertion to the kept
  verified row. Three test files were added (`test_rotation_counts_the_laps_on_screen`,
  `test_deleted_circuit_keeps_its_sessions_name`,
  `test_a_verified_best_survives_an_unverified_reopen`), none bundled, so CTest registers 354 tests
  at 0.56.0 (268 Python files), against 351 at 0.55.0 (counted from the file list, not from a
  build).
- **Process.** Each product pull request measured its branch against main on synthetic
  recordings only, offscreen, with the app support jailed, and watched its new tests fail on the
  unfixed tree. #909 also dropped each of its rule's four conditions in turn (all four killed) and
  planted three review mutants (all killed). No pull request used real footage or a real display.
  The release itself ran no QA window and no capture.
- **The media.** No capture ran at 0.56.0; every still is kept under a waiver renewed at 0.56.0.
  One still shows a row this release changed: `data-trust.png`'s Rotation cross-check, "within
  2.7 % over 62 closed laps", which README.md and `docs/index.html` quote in its alt text. Since
  #905 that figure could differ only if the capture had a saved start/finish line restored over the
  loader's laps; it was not re-measured (no real footage). The published pixels print 62 in that
  row and 62 laps used in the Statistics row, so a restored line, if any, kept the lap count, but
  #905 measured a 0.1-point move at the same count on a synthetic, so 2.7 % is not proven to stand.
  No still shows the Library dialog or the Back up…, Restore… or Forget texts #907 and #908
  changed. The known stale stay stale, as section 58 lists them. `og.png` is not re-uploaded.
- **What could not run for it.** The release used no real footage, so every `footage.*` check
  reports Skipped by name in its runs. The full gate, the soak, the slow tier and the smoke run
  after this pull request, on its CI and once locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, section 58's, carried
  forward). Lines 1 to 21 stand as section 58 lists them. Added at 0.56.0, the items of line 8
  below and lines 22 to 24:
  - line 8, new at 0.56.0: a second Forget overwrites the first one's `.delete.bak`, marks and
    focus list alike (by reading: one fixed slot per store); when all three copies fail at a Forget,
    the status-bar sentence is about 420 characters (built from the code's words, not rendered), so
    the bar cuts its last clause, the focus list's, while the Library dialog's wrapped line under
    the list shows it whole; the File menu's "Back up library…" tooltip does not say what it leaves
    out (#908 left `app.py` alone); after a Forget of a recording whose circuit was deleted, its
    next open is a first open on an auto-fitted line, so it writes no row until a line is placed,
    and that row has no circuit name (by reading the code); the rotation hover's lag clause keeps
    the installed lag, so it can print 0.43 s where a check measured first over the saved line
    would print 0.42 s (#905); the "2.7 % over 62 closed laps" quoted on the public pages was not
    re-measured (above); with two focus corners set on different days, the Coaching page names
    only one of those days (as on main, seen in #907); rulings (b) and (c) key on "no circuit
    detected" whatever the cause, and only the deleted-circuit case was run.
  22. Clear library leaves the focus list untouched, and neither its confirm nor its tooltip says
      so (they name the index, the session records and the marks; #907 left Clear as it was).
      Should Clear take the focus list too, or say it stays?
  23. Should Back up… copy the session records, the marks and the focus list too? It copies
      `library.json` only, and since #908 says so.
  24. A reopened recording whose circuit was deleted shows provisional figures in the window
      (0:45.103 on an auto-fitted line) while its Library row keeps the verified 0:45.082, by design
      of ruling (c) (#909). Is that what the owner wants?
  - **Closed this release**: nothing on the list; not on it, a stale rotation lap count after a
    timing edit or reopen (#905), a deleted circuit's name wiped from its sessions' rows (#906), a
    forgotten recording's focus-list corners left on the Coaching page (#907), a Restore confirm
    that did not mention the marks and a Back up… that did not say what it leaves out (#908), and a
    verified best replaced by provisional times at a reopen (#909).

## 60. Recorded at the 0.57.0 release, 2026-12-16

- **v0.57.0 is a minor release**: 5 product pull requests, #911 to #915, and one test-only pull
  request, #916, of the wave after section 59's. Its theme: a provisional session says it is
  provisional, everywhere. Lap times do not move, and nor does corner segmentation. No Session
  timing, geometry or Δ number changes; the synthetic golden baseline was not re-cut, and no pixel
  pin was re-pinned. On a verified session every text these pull requests touch is byte-identical,
  apart from an "&" in an Open Recent label (#915). This release's pull request adds no fix.
  - **#911**: the Corners caption names no lap number as the best on provisional timing. On the
    best lap it said "Lap 13 is the session best — Δ is against itself." while the Laps grid
    withheld the ★; it now says "The best lap, 0:44.951, is this lap — Δ is against itself.", the
    exports' wording for a provisional best, and its hover adds the grid's provisional line
    (`CornerTable.refresh`; synthetic demo circuit moved to an unknown origin).
  - **#912**: the live speed chart's legend names the best lap by its time on provisional timing.
    One helper, `PlotsView._lap_name`, names the lap for the curve and the two gain-shading rows:
    "lap 13 0:44.951 · best" became "best lap 0:44.951", "lap 13 quicker here" became "best lap
    quicker here". The report's chart already did; its caption and PNG are byte-identical on both
    sessions.
  - **#913**: the compare panes wear no ★ on provisional timing. `_lap_caption` and
    `_lap_choice_labels` ask the Laps table's question through `_starred_lap_id`: the picker's
    "lap 13  (0:44.951)  ★" became "lap 13  (0:44.951)". The lap ruler was already gated.
  - **#914**: the Inspect panel says when the line is unconfirmed. `ProvenancePanel._build` shows a
    note under the value whenever `prov.provisional` is set, for a lap time, a sector split and a
    corner best alike, in the words the copied CSV's `timing` row already used (one source,
    `provenance.PROVISIONAL_TIMING_WORDS`), without the CSV's `[p]` code.
  - **#915**: File ▸ Open Recent takes its track words from `library.track_text`, as the Library
    window and the welcome rows do: "Track B  — 0:46.456" became "Track B  · provisional  —
    0:46.456", a two-way track names its way round, and a single "&" (taken as a mnemonic, so
    "Kart & Co" showed as "Kart  Co") is doubled.
  - **#916** (tests only): `test_seventy_laps_repaint_the_table_without_laying_a_strip_out` judges
    the fastest of its 7 repaints under 20 ms instead of their median under 30 ms. The median failed
    twice on loaded CI runners (about 40 ms at 0.53.0; on #912's shard 1, samples
    `[9.6, 141.5, 40.4, 57.8, 18.9, 10.8, 31.4]`). The layout counter is unchanged.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) on provisional timing the window names no lap as the best by number or ★.** The Corners
    caption says "The best lap, <time>, is this lap — Δ is against itself." (#911), the live
    chart's legend and its gain-shading rows say "best lap" (#912), and the compare panes print no
    ★ (#913). To reverse: in `CornerTable.refresh`, `provisional` is False; `PlotsView._lap_name`
    returns "lap N" whatever `timing_verified`; `CompareController._starred_lap_id` returns
    `self.session.best_lap_id()` whatever the timing;
  - **(b) the Inspect panel shows the provisional sentence whenever its provenance is flagged
    provisional, in the words its CSV already used, for a lap time, a sector split and a corner
    best alike (#914).** To reverse: `Provenance.provisional_note` returns "";
  - **(c) File ▸ Open Recent takes its track part from `library.track_text`** (the provisional
    tag, a two-way track's direction, the unread-chapter note), with "&" shown literally (#915).
    To reverse: `_recent_label` builds it from `entry["track"] or "unknown track"` again;
  - **(d) the 70-lap repaint time bound is judged on the fastest of 7 samples under 20 ms, not the
    median under 30 (#916).** It no longer catches a cost paid on only some repaints: two such
    cases measured in review, every other repaint (`[34.4, 7.1, 33.5, 6.8, 34.5, 7.4, 34.3]`) and
    a cost growing with each repaint (`[88.1, 106.8, 131.3, 139.9, 5.7, 26.6, 48.1]`), failed the
    old median rule and pass the new one. It now catches a lost cached layout (samples about 23 to
    27 ms) that the median rule passed. Its risk: a runner so loaded that even its fastest of 7
    exceeds 20 ms fails it; the worst minimum seen in CI is 9.6 ms. To reverse: assert
    `statistics.median(ms) < 30` again.
- **Baselines re-cut**: none. Expectations changed on purpose: #912's
  `test_gain_shading_takes_its_sign_from_the_maps_delta_rate` formats the shading templates with
  the whole name (`lap="lap 2"`; the strings it checks are unchanged), and #916's bound above. No
  test file was added (#911 to #916 each added tests to an existing file), so CTest still registers
  354 tests at 0.57.0 (268 Python files), as at 0.56.0 (counted from the file list, not from a
  build).
- **Process.** Each product pull request measured its branch against main in a real window,
  offscreen, jailed, on the synthetic demo circuit and the same circuit at an unknown origin (#915
  on synthetic Library rows), and watched its new test fail on the unfixed tree. Two read-only
  studies ran beside the wave: one dumped every text of the window on provisional and verified
  timing, the other compared the exports with the window in 10 states (base, mph, two line drags,
  a drag reverted, an unknown circuit, two GPS-dropout states, a reference loaded, a sector
  edit). The export-vs-window study found NO disagreement between them in those 10 states. No pull
  request used real footage or a real display. The release itself ran no QA window and no capture.
- **The media.** No capture ran at 0.57.0; every still is kept under a waiver renewed at 0.57.0.
  Two stills show a surface this release changed: `hero.png` (and `og.png`, cut from it) and
  `quickest.png` show the live speed chart's legend ("lap 13 0:44.950 · best"), but on the verified
  demo, where #912 measured every legend row byte-identical. `debrief.png`, `hero.png` and
  `quickest.png` show the Corners tab's label, not the caption #911 changed; `quickest.png` shows
  the Corners page in its Quickest passes view. No still shows the compare panes, an Inspect panel
  or the Open Recent menu. The known stale stay stale, as section 58 lists them. `og.png` is not
  re-uploaded.
- **What could not run for it.** The release used no real footage, so every `footage.*` check
  reports Skipped by name in its runs. The full gate, the soak, the slow tier and the smoke run
  after this pull request, on its CI and once locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, section 59's, carried
  forward). Lines 1 to 24 stand as section 59 lists them. Added at 0.57.0, the items of line 8
  below and lines 25 and 26:
  - line 8, new at 0.57.0: the Corners caption still says "The best lap" on provisional timing,
    with "provisional" only in its hover (#911); the Δ chart's axis hover still says "Δ against
    this session's best lap"; the HTML report's details table reads "Recording · recording 9001"
    (the word twice), and an unknown circuit is named three ways: "unknown" in the report's Track
    row, "Unknown track" on the share card, and left out of the copied Stats summary's head; timing
    flakes: only the repaint bound #916 replaced (seen on #912's CI run), none other; not covered
    by the two studies: encoded overlay video frames, the channels CSV's contents, the lap card as
    pixels, the video's overlays and badges and the g-meter on provisional timing, per-lap map
    hovers, the debrief, the native macOS menu bar's drawing of "&" (#915 ran offscreen Qt only),
    the Library detail pane and the PB card for an unverified row; a timing drag that changes the
    lap COUNT was not run against the exports.
  25. On provisional timing the hero prints "Δbest 0.00 s" and "Δideal +0.27 s", in the same form
      as on verified timing, while the Laps grid's Δbest column prints "—" for every lap (the amber
      banner sits above it). Should the hero be muted too?
  26. The Corners table's per-corner ★ shows on provisional timing (#911 left it), while the
      Quickest passes table gates its ★ on `timing_verified` and the corner best's Inspect
      provenance is flagged provisional (#914). A corner pass time does not depend on the start
      line. Which is right?
  - **Closed this release**: nothing on the list; not on it, a lap number named as the best on
    provisional timing in the Corners caption (#911) and the speed chart's legend (#912), a ★ in
    the compare panes on provisional timing (#913), an Inspect panel silent on an unconfirmed line
    (#914), and an Open Recent label that dropped the provisional tag, a two-way track's direction
    and an "&" (#915).

## 61. Recorded at the 0.58.0 release, 2026-12-16

- **v0.58.0 is a minor release**: 5 product pull requests, #918 to #921 and #923, and one
  test-only pull request, #922, of the wave after section 60's. Its theme: after a change, the
  window is what a fresh one would be (a timing edit that changes the lap count, pages that were
  hidden, the lap that is playing). Lap times do not move, and nor does corner segmentation. No
  Session timing, geometry or Δ number changes; the synthetic golden baseline was not re-cut, and
  no pixel pin was re-pinned. This release's pull request adds no fix.
  - **#918**: Edit ▸ Undo and Edit ▸ Revert re-segmented the session first and only then forced
    compare off, so the exit restored the charts against laps the new segmentation no longer had:
    on the demo circuit, ⌘Z back to a 7-lap line while comparing laps 13 and 12 raised
    `IndexError: LapTime: index 11 >= size 11` at the excepthook ("Something went wrong"). All
    three timing edits now take one ordered helper, `CentralView._retime`; after the Undo the Laps
    table equals a fresh window's on the saved timing.
  - **#919**: after a start-line drag, Undo or Revert, the Coaching page painted budgeted blocks it
    had folded (the focus headline over its chip, docked at 1440×900; the theme over the table at
    1100×720 and 960×640). A block's fill showed it, and the Resize that show caused ran the height
    budget inside it, leaving a block both hidden and painted. Every fill now goes through
    `OpportunitiesPanel._fill_block`, which holds the budget's re-entry flag across the fill.
  - **#920**: a Coaching page put away by its tab asks only for its header and rows as its minimum
    width. Resized on Laps, then opened on Coaching, the lap column read 567 px at 1440×900 and
    1125×720; it now reads 515 and 508. A page on screen is unchanged: the reviewer's 10-resize
    trace sitting on Coaching reads identically on main and on #920.
  - **#921**: a programmatic select on the showing Laps page centres its row, as it already did
    behind another tab: `_sync_cursor` restores the vertical scroll its cursor move made. At
    1100×720 a timing-line edit and a reference load left the row at the bottom edge (scroll 3/5);
    they now centre it (5/5), as with Laps hidden.
  - **#923**: the row `_keep_selection_visible` keeps in view is the ▶ lap's when the selection
    holds it. On a 45-lap session (best lap 8) at 1125×720, laps 11 to 45 played with their row
    not fully visible (14 to 45 at 1440×900); now every lap's row is in view. The follow marks the
    ▶ before it selects: 62 scroll emissions over 37 lap changes became 8 at table level.
  - **#922** (tests only): extends #918's test to kill two mutants that survived the whole suite:
    `CompareController.exit`'s last `_on_pair_changed()`, the only redraw when compare is left with
    no pick to restore, and the no-op guards of Undo and Revert, which keep compare on.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) every timing edit (line drag, Undo, Revert) leaves compare BEFORE re-cutting the laps,
    through one helper, `CentralView._retime` (#918).** An Undo or Revert with nothing to restore
    returns before touching compare (#922 pins it); a replay the session refuses now leaves compare
    off and re-gates the toggle, where before it returned with compare still on. To reverse: in
    `_retime`, leave compare after `apply()` instead of before it (which brings #918's IndexError
    back on an Undo to fewer laps);
  - **(b) the Coaching page's focus, theme and debrief blocks are filled through one guarded
    helper, so the height budget decides once, after the fill (#919).** To reverse:
    `OpportunitiesPanel._fill_block` calls `fill(*args)` without holding `_theme_budgeting`;
  - **(c) a Coaching page hidden behind another tab asks only for its header and rows as its
    minimum width (#920).** The layout-history fix was SHRUNK to this. The root-cause route, the
    page's minimum always that of its narrowest layout, was tried and FROZE the app: showing
    Coaching at 1440→1540, or dragging the main handle to 560, looped forever in `_relayout` in a
    547–551 px band; it also folded the focus list at the commonest sizes. It was not shipped. To
    reverse: `OpportunitiesPanel.minimumSizeHint` ignores `_parked`;
  - **(d) the Laps table keeps the ▶ (playing) row in view when it is selected and the selection
    cannot all fit, and the follow marks the ▶ before selecting, so a lap change scrolls at most
    once; a window resize made while the ▶ row is scrolled away brings it back (#921, #923).** To
    reverse: `_keep_selection_visible` anchors on `rows[0]`, `set_current_lap` drops its re-check,
    and `_follow_current_lap` selects before `set_current_lap`.
- **Baselines re-cut**: none. Expectations changed on purpose: #918's
  `tests/test_grid_and_timing_guards.py` routes its duck-typed views through the real `_retime`,
  and #923's `test_follow_switches_only_on_lap_edge` asserts the follow marks the ▶ before it
  selects. No test file was added (#918 to #923 each added tests to an existing file), so CTest
  still registers 354 tests at 0.58.0 (268 Python files), as at 0.57.0 (counted from the file
  list, not from a build).
- **Process.** Each product pull request measured its branch against main in a real window,
  offscreen, jailed, on synthetic recordings, and watched its new test fail on the unfixed tree;
  #920 also ran the slow 20-recording sweep (exit 0, 113.1 s). Two read-only studies ran beside the
  wave; what they did not drive is listed under line 8. No pull request used real footage or a
  real display. The release itself ran no QA window and no capture.
- **The media.** No capture ran at 0.58.0; every still is kept under a waiver renewed at 0.58.0.
  Opened for the waivers: `debrief.png` shows #919's three Coaching blocks, whole, at rest after a
  first open with no timing edit, where #919 changes nothing, with the lap panel maximized (no Laps
  table, no lap column); `hero.png` (and `og.png`, cut from it) shows the Laps table with its one
  selected row, ▶ ★ 13, fully in view, where #921 and #923 scroll nothing; `quickest.png` shows the
  Corners page, not the Laps table. #920 changes the lap column's width only for a window resized
  while the Coaching page, shown wider before, was put away; the capture script resizes one window
  between shots, so whether #920 moves the column in `hero.png` or `quickest.png` was not
  determined. No still shows compare after a timing edit. The known stale stay stale, as section 58
  lists them. `og.png` is not re-uploaded.
- **What could not run for it.** The release used no real footage, so every `footage.*` check
  reports Skipped by name in its runs. The full gate, the soak, the slow tier and the smoke run
  after this pull request, on its CI and once locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, section 60's, carried
  forward). Lines 1 to 26 stand as section 60 lists them. Added at 0.58.0, the items of line 8
  below and line 27:
  - line 8, new at 0.58.0: while the Coaching page is ON SCREEN its minimum width still ratchets
    up after a wide moment: Coaching 1920→1440 reads a 567 px lap column where a window resized on
    Laps, then opened on Coaching, reads 515 (#920); after that ratchet a tab click at 1440×900
    moves the column 567↔547, where main before #920 stayed at 567 on both tabs; a 1920×1200
    window reads 728 px against 688 when the minimum was raised at the moment of the resize
    (#920); at 1920×1200 after a drag the Coaching panel is 767 px wide against 688 in a fresh
    window, with different texts, the same on main before #919; #920 has no real-window test (it
    cost 0.66 s against a 0.6 s budget); a Revert that REMOVES laps could not be produced on the
    synthetic recording, so #918 pins only the order for Revert; a review run and #923's own count
    on main before #923 differ by one lap (laps 10 to 45 against 11 to 45 at 1125×720, 13 to 45
    against 14 to 45 at 1440×900), unexplained; #923 does not chase the ▶ row when it is not
    selected (playing out of compare's lap A), and a 14-lap session now scrolls at lap 5 to show
    the best lap too, where main before #923 stayed at the top until lap 11; not reported checked
    for #923: a lap race, a studied pass, excluded-lap rows, a provisional session, a real media
    player; the wave's two studies
    did not drive: sector Add/Clear and their Undo, the PB card, a real mouse drag of the line
    handles, the debrief, the Library dialog, Inspect, the compare panes as pages, windows
    narrower than 1125 px, a screen reader; seen and not acted on: one Stats card is 12 px taller
    after a resize while on screen.
  27. With the ▶ row now kept in view, the Laps table scrolls to the playing lap at each lap
      change even if you scrolled away to read another lap (at most once per lap change, never
      within a lap; #923). Is following the playing lap what you want, or should a manual scroll
      pause it until you click a lap?
  - **Closed this release**: nothing on the list; not on it, an Undo or Revert while comparing
    that failed with "Something went wrong" (#918), Coaching blocks painted over the page after a
    timing edit (#919), a lap column held at a hidden Coaching page's wide width (#920), a picked
    row left at the Laps table's edge (#921), and a playing lap's row scrolled off below the best
    lap (#923).

## 62. Recorded at the 0.59.0 release, 2026-12-17

- **v0.59.0 is a minor release**: 7 product pull requests, #925 to #929, #931 and #932, of the
  wave after section 61's; #930 was closed unmerged. Its theme: found with a real player, and the
  open list paid down. #925 and #926 came from running the last waves' fixes with a real media
  player (Qt's FFmpeg backend, software decode) on synthetic recordings; #927, #928, #929, #931
  and #932 are items that had sat on the notes' open list. Lap times do not move, and nor does
  corner segmentation. No Session timing, geometry or Δ number changes; the synthetic golden
  baseline was not re-cut, and no pixel pin was re-pinned. This release's pull request adds no fix.
  - **#925**: ▶ after a recording played to its end let Qt replay the LOADED file from its own 0,
    which on a multi-chapter recording is the last chapter: on a 2-chapter synthetic recording
    (seam at 370.37 s) playback restarted at 370.770 s, in chapter 2; it now restarts at 0.444 s,
    in chapter 1, the recording's first frame (`to_telemetry(0.0)`). A one-chapter recording read
    0.410 s before and after. A compare's lap window and a looping pass own their rewinds and are
    unchanged.
  - **#926**: a chapter file Qt cannot open (missing, zero bytes, cut, a garbage header:
    `errorOccurred`, then `InvalidMedia`, never a load) left the chip on "loading next chapter…"
    for the 8 s watchdog, then a black picture with nothing said; ▶ did nothing and a seek into
    that chapter was dropped. It is now said about 10 ms after the seam, the pane is not playing
    and stands where it was sent, and ▶ or a seek into that chapter opens the file again. Planted
    defects: 11 of 11 killed.
  - **#927**: the status-bar notices that named a folder by its full path (Reveal in Finder,
    accepted and declined; the library folder's refusal; Back up…'s success; the carried-lines
    notice) name it from home, `~/…`; the refusal builds its reason with `_jsonstore.with_reason`
    ("— permission denied") where `str(exc)` repeated the path. What is revealed is unchanged.
  - **#928**: the frames-folder Replace question counts the frames Replace takes out plus any
    case-variant frame name a new frame overwrites (`export_video.png_frames_in_the_way`): a folder
    holding only `.DS_Store` asks nothing, and `.DS_Store` beside 2 frames reads "already holds 2
    frames — replace them?" where it read 3 files. What Replace deletes is unchanged.
  - **#929**: the HTML report's Recording row reads "9001 · 3 chapters", not "recording 9001 · 3
    chapters"; a file name from another camera stays whole, and the window title, the page's
    `<title>` and the copied stats summary are unchanged.
  - **#931**: the Inspect panel's title reads "Pacer Studio — Lap 18 · lap time · recording 0060",
    the recording named exactly as the main window's title names it; the copied text is
    byte-identical.
  - **#932**: while the "Loading telemetry…" card is up over a reload, the status bar no longer
    shows the outgoing recording's untimed notice; a timed line runs on its own clock, and Cancel
    or a failed load gives the outgoing notice back.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) ▶ after the end of the recording restarts from the START OF THE RECORDING, whatever the
    number of chapters (#925)**; it restarted at the last chapter's start on a multi-chapter
    recording. To reverse: delete the `if self._at_recording_end():` rewind in
    `PlayerPane._resume`;
  - **(b) a chapter whose video cannot be opened is SAID (#926)**: the status bar reads "Couldn't
    open <file name>, so this chapter has no video; the map, charts and laps still work", the chip
    "chapter N of M · no video"; the player stops there, ▶ and a seek into it retry the file, and a
    seek into a healthy chapter clears it. The message names the file, never a path and never a
    chapter number. To reverse: drop the `InvalidMedia` branch in `PlayerPane._on_media_status`
    (the pane then waits for the seam watchdog again);
  - **(c) user-visible messages name a folder from home (`~/…`), not by its full path, and a
    refusal says its reason without repeating the path (#927).** To reverse: the five sites print
    the folder itself again in place of `_jsonstore.shown(...)`, and the refusal appends `str(exc)`
    in place of `_jsonstore.with_reason`;
  - **(d) the frames-folder Replace question counts frames, case-insensitive on the extension, so
    a folder holding only `.DS_Store` asks nothing, and a one-lap "All laps" VIDEO export whose
    file exists asks the existing one-file question where it raised an error before (#928).** To
    reverse: `_holds_earlier` asks `os.listdir(out)` again, and the one-spec branch drops its
    `or not png`;
  - **(e) the Inspect panel's title names its recording exactly as the main window's title does,
    through a new `recording_label` the session stamps, kept out of the copied text (#931).** To
    reverse: `provenance_panel.window_title` returns the headline alone;
  - **(f) while the loading card is up the status bar holds nothing of the outgoing recording;
    Cancel or a failed load gives its line back (#932)**, amending what #902 left (the notice stayed
    on the bar under the card). To reverse: delete the `bar.clearMessage()` of the outgoing notice
    in `StudioWindow._show_loading_placeholder`.
- **Withdrawn**: #930 (File ▸ Back up library… says on hover what the copy leaves out) was CLOSED
  unmerged: a native macOS menu action's tooltip is shown by nothing (the measured note in
  `studio/app.py`), so no user would ever read it, and the open-list item was withdrawn.
- **Baselines re-cut**: none. Expectations changed on purpose: #928's two-frame pin now reads
  "already holds 2 frames — replace them?", and the FFmpeg-like fake player models the end of a file
  (#925) and a file that will not open (#926), as measured with the real one. No test file was
  added (#925 to #932 each added tests to an existing file), so CTest still registers 354 tests
  at 0.59.0 (268 Python files), as at 0.58.0 (counted from the file list, not from a build).
- **Process.** Each product pull request watched its new test fail on the unfixed tree and planted
  defects against it, offscreen, jailed, on synthetic recordings; #925 and #926 measured a real
  `QMediaPlayer`, software decode. No pull request used real footage or a real display. The
  release itself ran no QA window and no capture.
- **The media.** No capture ran at 0.59.0; every still is kept under a waiver renewed at 0.59.0.
  Opened for the waivers: `hero.png` shows the video pane of the one-file demo, where the chapter
  chip is hidden (it shows only on a multi-chapter recording), and an empty status bar;
  `quickest.png` shows the same pane with no chip and a status bar holding the studied pass's line,
  which no pull request here changes; `report.png` shows #929's Recording row, reading
  "pacer-demo.MP4", a file name #929 leaves whole; `debrief.png` is the maximized lap panel, with
  no video pane and no status bar. No still shows the Inspect panel's title, the loading card or
  an export's Replace question. The other stills were not opened (`og.png` is cut from
  `hero.png`). The known stale stay stale, as section 58 lists them. `og.png` is not re-uploaded.
- **What could not run for it.** The release used no real footage, so every `footage.*` check
  reports Skipped by name in its runs. The full gate, the soak, the slow tier and the smoke run
  after this pull request, on its CI and once locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, section 61's, carried
  forward and edited). Lines 1 to 7 and 9 to 27 stand as section 61 left them. Line 8 is edited:
  - **taken out of line 8**: no longer true or never a defect: the 30 ms repaint flake of
    `test_quickest_strips_and_compares` (its bound was replaced by #916), the Stats corners-by-lap
    grid starring one lap on a tie (by design), the second of two entries for the broken stub a
    failed in-place render leaves (one is kept), the "timing flakes" status remark, the File ▸
    Export items' hover before the menu is first opened (not observable: a hover needs the menu
    open, and opening it re-syncs), and the File menu's Back up library… tooltip (not observable,
    #930); fixed: "could not open <folder>" printing a full path (#927), the Replace question
    counting a folder holding only `.DS_Store` (#928), the report's "Recording · recording 9001"
    (#929), the Inspect panel's title not naming its recording (#931), and the outgoing recording's
    notice staying on the bar while another loads (#932);
  - **moved out of line 8 into owner questions 28 to 31**: the unknown circuit named three ways,
    the second Forget's `.delete.bak`, the 9:16 export from 540p footage, and pyqtgraph's bound;
  - line 8, new at 0.59.0: a file cut short WHILE it is playing gives no error, the pane skips
    silently to the next chapter (#926); a very long file name pushes the end of the "Couldn't
    open…" line off the status bar (#926); compare was not redesigned for a dead chapter beyond the
    message (#926); the crash dialog's main text shows an unhandled file error with its full path
    (by reading the code: it prints the exception), and three more export lines (the Replace
    question's and the export-finished box's folder line, "Could not write <path>") plus the "disk
    holding …" messages still print full paths (#927); `tests/test_a_window_is_styled_once.py`
    failed once in CI ("re-styled 607 times over 396 styled widgets", #927's first run) and passed
    on re-run, cause unknown; no player handler exists for Stalled or Buffering, `hasVideo` or
    `hasAudio`, `seekable` or an audio device change (by reading the code), and no pull request
    reports driving one; not checked for the whole wave: hardware decode, real footage, a real
    display, sound, a drive actually unplugged.
  28. An unknown circuit is named three ways: "unknown" in the report's Track row, "Unknown
      track" on the share card, and left out of the copied Stats summary's head. Which one?
  29. A second Forget overwrites the first one's `.delete.bak`, for the marks and the focus list
      alike (one fixed copy per store). Which copy should survive?
  30. A 9:16 export from 540p footage is 304×540 (no upscale). Should it be scaled up?
  31. pyqtgraph has only a lower bound in `pyproject.toml` (`>=0.13`); the lock file pins it.
      Add an upper bound?
  32. ▶ after a pass or lap played out to the recording's very end with Loop off restarts the
      whole recording (#925's rule, ruling (a)). Right, or should it replay the pass?
  33. Playback stops at a chapter whose video cannot be opened and does not skip to the next
      healthy one: chapter 3 behind a dead chapter 2 is reachable only by a seek (#926). Skip
      it, or stop as now?
  - **Closed this release**: on the list, the five fixed items above (#927, #928, #929, #931,
    #932); not on it, ▶ after the end restarting at the last chapter's start (#925) and a chapter
    whose video would not open shown as loading, then silent (#926).

## 63. Recorded at the 0.60.0 release, 2026-12-17

- **v0.60.0 is a minor release**: 8 product pull requests, #934 to #936, #938 and #940 to #943,
  and two test-only pull requests, #937 and #939, of the wave after section 62's. Its theme: what
  the player and the files never told you. Every item came from the notes' open list or from this
  wave's own reviews, and the player items were measured with a real media player (Qt's FFmpeg
  backend, software decode) on synthetic recordings. Lap times do not move, and nor does corner
  segmentation. No Session timing, geometry or Δ number changes; the synthetic golden baseline was
  not re-cut, and no pixel pin was re-pinned. This release's pull request adds no fix.
  - **#934**: a `.pacer.json` whose schema version is above this build's was called "damaged;
    place the start/finish line again to rewrite it"; it is now named as "written by a newer
    version of Pacer, so the start/finish line was fitted", by file name only. Its `.bak` copy is
    made by `_jsonstore.back_up`, which raises when the copy cannot be written, so the save is
    refused and the file is byte-identical; before, a failed copy was only logged and the file was
    overwritten.
  - **#935**: the export Replace question, the export-finished box, the kept-files text of a batch
    that ended early, the failed-write box and its status line, and the crash dialog's headline
    name a folder from home (`~/…`): 9 of 9 messages printed the home folder on main. Reveal in
    Finder and the crash dialog's Details keep the full path. `app.home_shortened` shortens a home
    prefix only where it starts a path.
  - **#936**: on a chapter with no sound track the PRIMARY pane's mute button was enabled, said
    "Audio on — click to mute (M)", and a click flipped the run's choice; it is now disabled and
    says "This chapter has no sound" ("recording" for one chapter), and the choice is kept. Read
    off `hasAudio()` at the genuine load, past the seam gate (measured: False until the file loads,
    the old file's answer through a switch's LoadingMedia). M and the ⌘K row put the tooltip on the
    status bar.
  - **#937** (test only): the styled-once census keyed widgets by the address of wrappers PySide
    frees after each call, so it saw about 400 of 730 styled widgets and counted 1.17 to 2.00
    re-stylings each, depending on the heap. It now holds every wrapper: 837 over 730 (1.147) in
    every run, alone or beside a busy process. Both counting tests share a limit of 1.3, which
    fails the planted defects that passed at the old 1.5 and 3.0.
  - **#938**: on a chapter whose file will not open the mute button is disabled and a press keeps
    the choice; the button follows `hasAudioChanged` for the loaded file only, asking the player
    rather than trusting the signal's argument.
  - **#939** (test only): two sweeps (`test_focus_cues.py`, `test_compare_pane_speed.py`) no longer
    key what they saw by a freed wrapper's address. The count is unchanged (18 buttons; 3760
    strings).
  - **#940**: the unread-file timing-lines clause leaves the status line once a placed line is
    saved, and stays gone after a cancelled load; a save refused over a newer file says so in its
    own clause, which leads the line: its key words end at 876 px, inside about 1108 px of room at a
    1125 px window.
  - **#941**: a chapter with telemetry but no video track played a black pane with nothing said;
    the status bar now says "<file> has no video track, so this chapter has no video; the map,
    charts and laps still work" for 6 s, and the chip reads "chapter N of M · no video". Playback
    is not stopped.
  - **#942**: playing across the end of such a chapter froze: the position reached the duration,
    the status stayed BufferingMedia and the state PlayingState, and EndOfMedia never came (no
    audio output attached, or no sound track). `PlayerPane._ran_out_unseen` now moves on when the
    position is within 50 ms of the duration; at the last chapter the pane pauses and ▶ restarts
    the recording. A healthy chapter still waits for its EndOfMedia. Planted defects: 8 of 8
    killed.
  - **#943**: a video export that needs a picture from a file with no video track is refused at
    the door, before the Replace question and the render, by file name. Before, a lap failed with
    "The encoder stopped partway through" and the full path behind Details, an All-laps batch
    stopped at the first such lap, and the full session "exported" 374.4 s with chapter 1's last
    frame held for the whole 124 s chapter. A comparison checks both panes. A new test file,
    `tests/test_export_no_video_track.py`.
- **Rulings this wave** (the coordinator's defaults, acting as CTO under the owner's standing
  delegation, section 32; NOT owner rulings; the owner can reverse each):
  - **(a) a save over a newer Pacer's timing-lines file is REFUSED when its backup copy cannot be
    made (#934)**, as the library, marks and session records refuse; a damaged file keeps its
    best-effort copy. To reverse: delete the `if written_by_newer(path):` branch in
    `sidecar._backup_unreadable` (the newer file is copied best-effort and overwritten again);
  - **(b) a chapter with no sound, or whose file will not open, DISABLES the mute button rather
    than letting it toggle (#936, #938)**; the button says "This chapter has no sound" and the run's
    choice is never written there. To reverse: drop the `if self.pane.has_sound() is False:`
    branches in `VideoView._sync_mute_button` and `VideoView.toggle_mute`;
  - **(c) a chapter with no video track is NOT stopped: it plays on a black pane with a sentence
    (#941), and counts as ended when the player stands within 50 ms of its duration (#942)**: about
    45 ms early at 1×, about 190 ms of wall time at 0.25×. To reverse the first: stop the player in
    `PlayerPane._follow_video_track` when `missing`, as `_on_unopened` does; the second: set
    `_NO_PICTURE_END_TOL_MS = 0` in `studio/player_pane.py` (only a report that lands exactly on the
    duration then moves on; every measured run did);
  - **(d) exports that need a picture REFUSE a lap with no footage; an overlay-only export still
    renders when the file its frame is sized from has a picture; All laps exports the rest and
    names those left out (#943).** To reverse the batch rule: in `ExportController._with_picture`,
    drop the `if batch and kept:` branch so a batch with any lap lacking footage is refused whole;
    to reverse the refusal itself: delete the `self._with_picture(specs, batch)` call in
    `_overlay_door` (and `_compare_without_picture`'s in `_compare_door`);
  - **(e) the styled-once limits, 1.5 and 3.0, become one `_RESTYLE_LIMIT = 1.3` (#937)**, set on
    the exact census. To reverse: put the two old numbers back in
    `tests/test_a_window_is_styled_once.py`;
  - **(f) while a refused save stands, its clause LEADS the status line and the clauses after it
    are cut by the bar first (#940).** To reverse: move `refused_notice` from the head of the
    clause tuple in `StudioWindow._session_notice` (the `" · ".join(...)` it returns) to after
    `sidecar_notice`.
- **Baselines re-cut**: none. Expectations changed on purpose: the stand-in and FFmpeg-like fake
  players model `hasAudio`/`hasVideo` and their change signals, the no-video file's missing
  EndOfMedia and its `duration()`, as measured with the real one; the styled-once limit is 1.3.
  One test file was added (#943), so CTest registers 355 tests at 0.60.0 (269 Python files),
  against 354 at 0.59.0 (counted from the file list, not from a build).
- **Process.** Each product pull request watched its new test fail on the unfixed tree and
  planted defects against it, offscreen, jailed, on synthetic recordings; #936, #938, #941, #942
  and #943 measured a real `QMediaPlayer` with software decode or a real offscreen window. No pull
  request used real footage, a real display or sound heard. The release itself ran no QA window
  and no capture.
- **The media.** No capture ran at 0.60.0; every still is kept under a waiver renewed at 0.60.0.
  Opened for the waivers: `hero.png` and `quickest.png`, which show the video pane's mute button
  (the muted glyph, drawn enabled), no chapter chip, and a status bar that is empty or holds the
  studied pass's line. The demo has no sound track, so in the running app its mute button is now
  disabled once the file loads; the capture harness's inert player never loads, so a capture draws
  it enabled, as published. No still shows an export box, the crash dialog or a timing-lines
  notice. The other stills were not opened (`og.png` is cut from `hero.png`). The known stale stay
  stale, as section 58 lists them. `og.png` is not re-uploaded.
- **What could not run for it.** The release used no real footage, so every `footage.*` check
  reports Skipped by name in its runs. The full gate, the soak, the slow tier and the smoke run
  after this pull request, on its CI and once locally by the coordinator.
- **Open, and waiting for the owner or real footage** (the standing list, section 62's, carried
  forward and edited). Lines 1 to 7 and 9 to 33 stand as section 62 left them. Line 8 is edited:
  - **closed on line 8**: the crash dialog's headline and the three export lines printing full
    paths (#935; the "disk holding …" messages and `share_card.py`'s "could not write <path>",
    which a failed write box shows after the file name, still print full paths and stay);
    `tests/test_a_window_is_styled_once.py` failing once in CI, cause unknown (#937: the census
    keyed freed wrappers' addresses); no player handler for `hasVideo` or `hasAudio` (#936, #938,
    #941 added them; Stalled, Buffering, `seekable` and an audio device change stay); from 0.51.0,
    a timing-lines file written by a newer version called "damaged" (#934); from the 0.59.0 "seen
    and not acted on" item, unmute accepted on a recording with no audio track (#936) and a
    telemetry-only file playing a black pane with no message (#941), its other two parts stay;
  - line 8, new at 0.60.0: a damaged and a newer timing-lines file share one `.bak`
    (`sidecar.backup_path`), so a later damage-then-save can replace the newer bytes (#934's review;
    older than this wave); after a REFUSED save, cancelling a load drops the refusal clause and the
    old "was fitted" clause returns while the unsaved line is on screen (#940's re-review); while a
    refusal stands the PB standing is cut at 1125 and 1280 px, and "1 of 3 chapters — Load full
    recording" even at 1440 px (#940's re-review); a loop or compare lap window set to end up to
    50 ms AFTER a no-video chapter's end can freeze if the player's last report is 1 ms short of
    the duration (reproduced on the stand-in only; the real player reported the exact duration;
    #942's re-review); at 0.25× a no-video chapter's last 50 ms of session time is skipped (#942);
    frame-step does nothing in a no-video chapter (seen in #942's review, on main too); a
    one-chapter recording with no video track says its sentence for 6 s and then nothing says why
    the pane is black, as for #926 (#941's review); on a dead chapter M's status line replaces
    "Couldn't open…" with "This chapter has no sound" (#938's review, by reading the code); the
    export check reads each chapter file once on the GUI thread, 434 ms for 12 files cold, 0 ms
    cached (#943's review); a MISSING file at export still gets the old render failure (#943); not
    measured: the pass-compare door, the comparison's before (#943), and an un-muted pane with an
    audio output attached at a no-video chapter's end after #942's review round (#942's and #943's
    re-reviews); not checked for the whole wave: hardware decode, real footage, a real display,
    sound heard, a real camera file with no video track (every fixture was made by stripping a
    synthetic file);
  34. A chapter with no video track plays on a black pane with a sentence (ruling (c)). Should
      playback skip it instead, as question 33 asks for a dead chapter?
  35. All laps with some laps lacking footage exports the rest and names those left out (ruling
      (d)). Should it refuse the whole batch instead?
  - **Closed this release**: on the list, the five items above (#934, #935, #936, #937, #941);
    not on it, a chapter whose file will not open offering unmute (#938), the unread-file notice
    outliving the save that answered it (#940), the freeze at a no-video chapter's end (#942), and
    an export of a lap with no footage failing in the renderer or exporting a frozen frame (#943).

---
