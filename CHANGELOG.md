# Changelog

All notable changes to Pacer are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project aims to follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.60.0] — 2026-12-17

### Highlights

- **A chapter with no video track plays on to the next**: the clock froze at its end under a ▶
  that said playing, the next chapter never loading; it now moves on about 45 ms before the end,
  and at the recording's last chapter it stops there (#942)
- **A chapter with no video track is said**: a black pane and no word became "GX029001.MP4 has no
  video track, so this chapter has no video; the map, charts and laps still work", and the chip
  reads "chapter 2 of 2 · no video"; playback is not stopped (#941)
- **An export with no footage is refused at the door**: the full session "exported" 374.4 s with
  chapter 1's last frame held for a 124 s chapter; it and a lap are now refused by file name, and
  All laps names the laps it left out (#943)
- **A chapter with no sound offers no unmute**: the button said "Audio on" and a press overwrote
  the run's choice; it is now disabled, "This chapter has no sound", on a silent chapter and on one
  whose file will not open (#936, #938)
- **A newer Pacer's timing-lines file is not called damaged**: it is named as written by a newer
  version, and if its copy cannot be made the save is refused, where it was overwritten (#934)
- **The timing-lines notice leaves once a line is saved**, and a refused save leads the status
  line: its key words end at 876 px, inside the bar's ~1108 px at a 1125 px window (#940)
- **Export boxes and the crash headline name a folder from home**: 9 of 9 messages printed the
  home folder; they print `~/…`, and Reveal and Details keep the full path (#935)

### Fixed

- A video export of a lap with no footage (its chapter file has no video track) is refused up front,
  naming the file; All laps exports the laps that have footage and says which it left out. (#943)
- A comparison video whose lap A or lap B has no footage is refused up front, naming the file and
  the pane, instead of failing partway or freezing pane B's picture. (#943)
- Playing past the end of a chapter with no video track moves on to the next chapter instead of
  freezing the clock under ▶; at the recording's end it stops there, and ▶ starts it over. (#942)
- A chapter whose file has telemetry but no video track says so on the status line and the chip ("·
  no video") instead of showing a black picture without a word. (#941)
- The notice about unread timing lines leaves once a placed line is saved, and a newer version's
  file that could not be copied first is named as the reason nothing was saved. (#940)
- On a chapter whose file would not open, the mute control is disabled as on a silent one, and a
  press there no longer changes the mute choice; it comes back when a chapter's file opens. (#938)
- On a chapter with no sound track the mute control is disabled and says "This chapter has no sound"
  (or "recording"), where it offered "Audio on"; the choice made elsewhere is kept. (#936)
- An export's Replace question, finished box and failed-write box, and the crash dialog's headline,
  name a folder from home (`~/…`), not its full path; Reveal and Details keep the full path. (#935)
- A timing-lines file a newer Pacer wrote is said as such, not "damaged", and is never saved over
  unless a copy of it was made first. (#934)

## [0.59.0] — 2026-12-17

### Highlights

- **▶ after the end starts the recording over**: on a two-chapter recording ▶ at the end restarted
  at 370.770 s, the second chapter's start; it now starts at 0.444 s, the recording's first frame
  (#925)
- **A chapter whose video won't open is said**: at the seam a missing file showed "loading next
  chapter…" for 8 s, then a black picture in silence; now the status bar names the file about
  10 ms after the seam, and the chip reads "chapter 2 of 2 · no video" (#926)
- **A folder is named from home**: Reveal in Finder, Back up… and the carried-lines notice print
  `~/Movies/…`, not the full path, and a refused folder says "permission denied" once (#927)
- **A .DS_Store is no earlier export**: a frames folder holding only Finder's `.DS_Store` asked
  "already holds 1 file — replace the frames in it?"; it asks nothing now, and beside 2 frames it
  counts 2 frames, not 3 files (#928)
- **The report says "recording" once**: its Recording row reads "9001 · 3 chapters", not
  "recording 9001 · 3 chapters"; a file name from another camera stays whole (#929)
- **The Inspect panel names its recording**: "Pacer Studio — Lap 18 · lap time · recording 0060",
  in the main window title's words; the copied text is unchanged (#931)
- **The outgoing line leaves while loading**: under the "Loading telemetry…" card the status bar no
  longer shows the previous recording's notice; Cancel or a failed load gives it back (#932)

### Fixed

- The "Loading telemetry…" card takes the previous recording's status line down; Cancel or a failed
  load puts it back with that recording. (#932)
- The Inspect panel's title names the recording its number was measured on ("… · recording 0060"),
  as the main window's title does. (#931)
- The HTML report's Recording row reads "9001 · 3 chapters", not "recording 9001 · 3 chapters" under
  its own Recording header. (#929)
- A PNG frames folder holding only Finder's `.DS_Store` no longer asks to replace an earlier export,
  and the Replace question counts the frames it would replace, not every file in the folder. (#928)
- Reveal in Finder, the library folder's refusal, Back up… and the carried-lines notice name a
  folder from home (`~/…`), not its full path; the refusal no longer repeats the path. (#927)
- A chapter whose video file won't open is said at once, by file name, with "no video" on the chip;
  playback stops there, and ▶ or a seek into that chapter tries the file again. (#926)
- ▶ after a recording plays to its end starts it over from the beginning; a multi-chapter recording
  restarted at its last chapter's start. (#925)

## [0.58.0] — 2026-12-16

### Highlights

- **Undo while comparing no longer fails**: ⌘Z back to a line with fewer laps raised "Something
  went wrong"; every timing edit now leaves compare before the laps change, and the Laps table
  then matches a fresh window on the same timing (#918)
- **A Coaching block with no room stays folded after an edit**: after a line drag, Undo or Revert
  the focus list, theme or debrief lead no longer paints over the page; it folds, as in a fresh
  window on the same timing (#919)
- **The lap column forgets a wider Coaching page**: resized on Laps, then opened on Coaching, a
  1440×900 window reads a 515 px lap column, not 567, and a 1125×720 one 508, not 567 (#920)
- **A lap picked for you is centred on the showing Laps page**: a reference load or a timing-line
  edit centres its row, as it already did behind another tab, instead of leaving it at an edge
  (#921)
- **The playing lap's row stays in view**: on a 45-lap session at 1125×720, laps 11 to 45 played
  with their ▶ row off the Laps page below the best lap; now every lap's row is in view (#923)

### Fixed

- Playing or comparing a lap far below the best lap keeps its ▶ row in view on the Laps page; a pair
  that fits is shown whole. (#923)
- A lap picked for you (a reference load, a timing-line edit) is centred in the Laps table while it
  shows, as it already was behind another tab: a picked row no longer sits cut off at its edge.
  (#921)
- A window resized on another tab no longer keeps the lap column as wide as the Coaching page was
  when it was last shown in a wider window. (#920)
- After a start-line drag, Undo or Revert, the Coaching page no longer paints a focus list, theme or
  debrief lead it has no room for over the page: a block the page folds stays folded. (#919)
- ⌘Z or Edit ▸ Revert while comparing two lap videos no longer fails with "Something went wrong"
  when the restored line has fewer laps: compare now closes before the laps change. (#918)

## [0.57.0] — 2026-12-16

### Highlights

- **The Corners caption names no lap as the best on provisional timing**: it reads "The best lap,
  0:44.951, is this lap", as the exports do, and its hover says the timing is provisional (#911)
- **The speed chart says "best lap", not a lap number**: on an auto-fitted line its legend and
  its "quicker here" / "slower here" rows name the best lap by its time, as the report's does (#912)
- **A provisional compare wears no ★**: the compare panes' lap pickers and captions drop the star,
  as the Laps table and the video's lap ruler already did; a verified session keeps it (#913)
- **Inspect says when the line is unconfirmed**: on a lap time, sector split or corner best it
  shows the provisional-timing sentence its copied CSV already carried, in the same words (#914)
- **Open Recent says what the Library says**: a provisional best says so, a track driven both ways
  names the way round, and an "&" in a track name shows instead of vanishing (#915)

### Fixed

- File ▸ Open Recent names each recording as the Library does: a provisional best says so, a track
  driven both ways round names the way, and an "&" in a track name shows. (#915)
- On an auto-fitted start/finish line, Inspect on a lap time, split or corner best now says the
  timing is provisional, in the words its copied CSV already used. (#914)
- On an auto-fitted start/finish line the compare panes' lap pickers and captions no longer star the
  quickest lap, as the Laps table and the video's lap ruler already did not. (#913)
- On an auto-fitted start/finish line the speed chart's legend, shading rows included, no longer
  names the best lap by number: it reads "best lap <time>", as the report's chart does. (#912)
- On an auto-fitted start/finish line the Corners caption no longer calls a lap number the session
  best: it names the best lap by its time, as exports do, and flags the timing provisional. (#911)

## [0.56.0] — 2026-12-16

### Highlights

- **The rotation check counts the laps you see**: after a start/finish line is moved or restored
  on reopen, Stats ▸ DATA TRUST's rotation row counts the laps in the table, not the loader's (#905)
- **A deleted circuit's sessions keep its name**: reopening one of its recordings no longer wipes
  the circuit name from its Library row, as the track manager promises (#906)
- **A verified best survives a reopen**: a reopen that can only measure provisional times on an
  auto-fitted line keeps the row's verified best; placing the line still updates it (#909)
- **Forget takes the focus list too**: forgetting a recording also takes the focus-list corners set
  on it (a copy is kept), so Coaching stops asking about a recording that is gone (#907)
- **Restore and Back up say what they hold**: Restore… says your marks come back too, and Back up…
  says it copies the library index only, not your session records, marks or saved tracks (#908)

### Fixed

- Reopening a recording whose circuit was deleted no longer swaps its verified Library row for the
  provisional times of an auto-fitted line; placing the line again still updates it. (#909)
- Library ▸ Restore… now says your marks come back with your session records, and Back up… says it
  copies the library index only, not your session records, marks or saved tracks. (#908)
- Library ▸ Forget this recording now also takes the focus-list corners set on it (a copy is kept),
  so the Coaching page no longer asks about a recording the Library no longer has. (#907)
- A deleted circuit's sessions keep its name in the Library when they are opened again, as the track
  manager promises; a circuit the reopen detects still renames the row. (#906)
- Stats ▸ DATA TRUST's rotation cross-check now counts the laps on screen after a start/finish line
  is moved, undone or restored on reopen, instead of the laps the loader first cut. (#905)

## [0.55.0] — 2026-12-16

### Highlights

- **A reference stays with its recording**: a reference picked for one recording no longer lands
  on, opens a compare on, or raises a dialog over another one opened before it was ready (#897)
- **Video focus ends with its recording**: opening another recording while the video fills the
  screen (F) no longer leaves a full-screen window with nothing in focus (#898)
- **Inspect panels close with their figures**: an "Inspect this number…" panel closes when another
  recording opens or a timing line moves; before, it went on showing the old lap time (#900)
- **The PB card ends with a timing edit**: moving the start/finish line closes the personal-best
  card, which went on quoting a best lap the Laps table's ★ had moved away from (#901)
- **The status bar gives the notice back**: when a short status line fades over an open recording,
  its own notice comes back; after "Load cancelled" the bar used to stay empty (#902)
- **The debrief ends when the laps are re-timed**: a start/finish line moved, undone or reverted
  under the first-open debrief closes it as Esc does; it kept the old best lap and corners (#903)

### Fixed

- Moving the start/finish line while the personal-best card is up now closes the card, so it no
  longer states a best lap the Laps table's ★ has moved away from. (#901)
- Opening another recording while the video fills the screen (F) leaves the video focus first, as F
  or Esc would: the new recording no longer lands in a full-screen window with nothing in focus.
  (#898)
- A reference picked on one recording no longer lands on a different one opened before it is ready:
  it is dropped with a status-bar line, no compare, no dialog; reopening that recording keeps it.
  (#897)
- A start/finish line moved, undone or reverted while the first-open debrief is up now closes the
  debrief as Esc does, so it no longer states the old best lap and corner numbers. (#903)
- An "Inspect this number…" panel now closes when you open another recording or reload, and when you
  move a timing line, instead of going on showing a lap time that is no longer on screen. (#900)
- A short status-bar line ("Load cancelled — kept the recording already open.", an undo summary) no
  longer leaves the bar empty when it fades: the open recording's notice comes back. (#902)

## [0.54.0] — 2026-12-14

### Highlights

- **The Coaching summary on the first open**: the Coaching page shows its one-line summary the
  first time it opens, as every later refresh already did (#892)
- **One speed at the playhead**: the chart readout and the datum line print the hero's speed, one
  decimal finer; on the demo the hero said "67 km/h" over a readout "speed 68.7 km/h" (#893)
- **One Δ at the playhead**: the chart readout's Δ reads the hero's own figure, not the plotted
  curve, which sat up to 14 ms off it on synthetic recordings (#893)
- **Compare off keeps your place**: turning Compare off puts the playhead back where it was, unless
  you moved it while comparing; before, it was left on the lap's start line (#894)
- **mph means mph in the hovers**: in mph the chart readout and the gain shading's hovers speak mph,
  in a window opened in mph too, and the CSV hovers say "metric units", not SI (#895)

### Fixed

- In mph, the chart readout's noise (±0.39) and the gain shading's gate (±1.09) are in mph, and the
  Stats STRAIGHTS hovers say "a few mph"; they said km/h. The CSV hovers say metric, not SI, units.
  (#895)
- Turning Compare off (or clearing the reference under a cross compare) puts the playhead back where
  it was, instead of at the lap's start line, unless you moved it while comparing. (#894)
- The chart readout and the datum line print the hero's speed at the playhead, one decimal finer:
  they read the plotted curve, so "speed 68.7 km/h" could sit under a hero "67 km/h". (#893)
- The chart readout's Δ at the playhead reads the hero's source, not the plotted curve, which sat up
  to 14 ms off it. Inside a GPS dropout the speed is the hero's sample, off the drawn line. (#893)
- The Coaching page shows its one-line summary on its first open, as every later refresh did; it no
  longer depends on what the window did while the page was out of sight. (#892)

## [0.53.0] — 2026-12-14

### Highlights

- **The NEW PB mark stays on a reopen**: the lap card (and the report's card) shows the same mark on
  every open of a recording, judged on the session and the Library as they stand (#888)
- **One heat, one mark**: the other cameras' recordings of the same heat are left out when the card
  is judged, and only the heat's fastest file (or one with an equal best) carries the mark (#888)
- **One figure for a 5 ms gap**: a finished lap exactly 5 ms off the best prints ±0.01 on the hero,
  the burned overlay and the compare seam, as the lap strip and race readout already did (#889)
- **Colour and arrow follow the print**: at ±5 ms the compare badges and the hero tooltip colour the
  gap and give it an arrow as they do at 6 ms; the raw running Δ keeps its zero band (#889)
- **Tests leave nothing behind**: the real-Qt central-view tests close every window they show, and
  each test recording keeps its own sidecar, so the debrief tests pass after the export tests (#890)

### Fixed

- A finished lap 5 ms off the best printed "0.00" on the hero, the burned overlay and the seam but
  "+0.01" in the lap strip and race readout; every 2-decimal surface now prints the same figure.
  (#889)
- At exactly ±5 ms a cross-recording Δref and a compare export's finish frame now print ±0.01 too,
  and the compare badges colour it as they colour ±0.01 at 6 ms. (#889)
- The lap card's "NEW PB" mark (and the report's card) no longer vanishes when a recording is
  reopened: it follows the session and the Library as they stand, not which open this is. (#888)

## [0.52.0] — 2026-12-13

### Highlights

- **Sandown Park has 8 corners**: the long sweeper and the hairpin it tightens into are two corners
  now; the numbers after the first shift by one, and Library ▸ Update re-measures old ideals (#856)
- **Each brake belongs to one corner**: where two corners meet, the track decides which corner a
  brake is for, and coaching counts its time once, not for both (#856, #858)
- **One gap at the flag**: at a lap's finish the hero, the chart readout and the clip state the Laps
  table's gap to the best (demo lap 5: +0.90, not +0.89 beside the table's +0.895) (#855)
- **One gap to the ideal**: at a lap's finish Δideal is the lap's printed time less the ideal's
  (demo lap 5: +1.20, not +1.19), and "on the table" follows the same rule (#883)
- **A ⚠ lap's gap is never a gain or a loss**: neutral, with no ▲/▼, in the hero, the Laps bar, the
  Corners tab and compares, as its exported clip already was (#882)
- **A tie at print is a tie**: a lap that prints the best lap's time wears the ★ too, and Stats top
  speed names every lap that prints it ("laps 4 and 7") (#885)
- **A GPS-degraded mark says what it is made of** ("15 s: 8 s poor, 7 s moderate"), as DATA TRUST
  counts it, not "every fix here was rejected" (#881)
- **A recording opens faster**: the bundled sample reaches its first frame in 0.30 s, from 0.45 s,
  and the Stats page renders with about a quarter less CPU (#859, #865)

### Changed

- Stats, report and summary: "slowest corner · typical" is now "slowest point · typical lap", and
  STINTS says "Slowest point": the figure is each lap's slowest speed, not a corner's apex. (#884)
- Opening a recording builds its window with ~8 % less CPU (580 → 530 ms on the demo recording), and
  the Stats page renders with ~25 % less (114 → 87 ms); what they show is pixel-identical. (#865)
- A recording opens about 30 % faster: the bundled sample goes from opening to its first frame in
  0.30 s, from 0.45 s. (#859)
- On Sandown Park the numbers after the first corner shift by one: the old C2 is C3, and so on.
  (#856)
- Focus list items you saved keep their stretch of track and show today's number for it: an old C1
  reads "C1–C2", an old C3 reads "C4"; your next edit of the list saves today's numbers. (#856)
- The ideal lap gains one more piece at Sandown Park, so it and "on the table" change a little.
  (#856)
- At Sandown Park brake points stay where they were, but braking commitment and the brake-point
  bound move by about 2 %: the hairpin's own brakes now count toward your hardest braking. (#856)
- Library rows say "Ideal lap measured by an older Pacer" until updated: Library ▸ Update
  re-measures every row whose recordings are on this Mac in one click; opening one also does. (#856)

### Fixed

- A lap whose time prints the same as the best lap's wears the ★ too (Laps table, video ruler, Stats
  PER LAP, report), as level with the best; the best lap itself is unchanged. (#885)
- Stats top speed names every lap that prints the top speed ("laps 4 and 7"), in the report too.
  (#885)
- At a lap's finish the hero's Δideal and the Δ-to-ideal chart readout state the lap's printed time
  less the ideal lap's (demo lap 5: +1.20, where it read +1.19 beside 0:45.845 and 0:44.650). (#883)
- "On the table" on Stats and in the report, the CORNERS note and the share card print the best lap
  less the ideal lap as the two printed times differ, rounding half up (a 0.295 gap reads 0.30).
  (#883)
- A ⚠ lap's gap to the best is never drawn as a gain or a loss: neutral with no ▲/▼ in the hero, the
  Laps bar, the Corners tab, compare badges and the lap strip, as its exported clip already was.
  (#882)
- A GPS-degraded mark over a mixed stretch now says what it is made of ("15 s: 8 s poor, 7 s
  moderate"), as DATA TRUST counts it, instead of calling every fix in it rejected. (#881)
- Where two corners meet, the second keeps its brake point even when you start braking for it inside
  the first: which corner a brake belongs to is read off the track, not your speed. (#858)
- Coaching counts each brake once: a brake where two corners meet no longer adds its time to both.
  (#858)
- Comparing against a reference lap, both video panes show the same gap once parked at the finish.
  (#858)
- A gap that prints as zero carries no sign: "≈ 0.00 s", not "≈ +0.00 s", in the Lap race readout,
  and "0.00" for a corner's Med loss. (#858)
- A focus list item refused as another layout no longer says "(old numbering)" when nothing was
  renumbered. (#858)
- Sandown Park has 8 corners, not 7: the long sweeper and the hairpin it tightens into are two
  corners now, not one corner that turned a full circle. (#856)
- One brake counts for one corner: where two corners meet, a brake begun after the first corner's
  apex is the next corner's brake point, not both corners'. (#856)
- Remove on the focus list takes off exactly the item you clicked, even when two saved items carried
  the same corner number. (#856)
- At a lap's finish the hero, the chart readout and the exported clip now state the Laps table's gap
  to the best (lap 5 of the demo: +0.90, not +0.89 beside the table's +0.895). (#855)
- A gap printed to 2 decimals rounds its milliseconds half up everywhere: 0.165 s reads 0.17 in the
  PB sentences, the card's NEW PB mark, the Lap race readout and the lap strip. (#855)

## [0.51.0] — 2026-12-12

### Highlights

- **One video export at a time**: while one runs, every other way to start one says so and changes
  nothing, and the two video items in File and ⌘K are greyed until it ends (#850)
- **Cancel stops an export stuck on "Preparing…"** within a twentieth of a second, where it used to
  wait out a video file that did not answer (#851)
- **A video file that does not answer no longer holds an export forever**: the box says the file did
  not answer in time (#851)
- **Quitting while a load or a Library update is stuck no longer aborts**: the window goes at once
  and the app exits cleanly within about 2 s, not after a minute and a crash (#852)
- **An export still writing when you quit gets its full minute**, then the app exits without
  aborting; a panel resize made just before quitting is remembered (#852)
- **A failed save says why**: no space left on the disk, a read-only disk, or permission denied, and
  no longer "check permissions" every time (#853)
- **A failed save no longer shows raw system text with a full file path** in Save as track, the
  saved-tracks box and Library ▸ Back up… (#853)

### Fixed

- A failed save now says why: no space left on the disk, a read-only disk, or permission denied —
  not "check permissions" every time (Library, timing lines, marks, session records, tracks). (#853)
- A re-open whose Library write fails no longer says the Library "won't include it": its earlier row
  is still there, as last saved, and the notice now says so. (#853)
- Save as track, the saved-tracks Rename/Delete box and Library ▸ Back up… no longer show a failed
  write's raw error and full file path: the cause, or the system's reason alone. (#853)
- Quitting while a load, Library update or demo download is stuck no longer waits a minute and then
  aborts: the window goes at once and the app exits cleanly within about 2 s. (#852)
- An export still writing its file when you quit is given the full minute, then the app exits
  without aborting; a file it was replacing is kept unless the folder made it write in place. (#852)
- A panel resize made just before quitting is remembered. (#852)
- Cancel, or closing the window, stops an export on "Preparing…" at once while its look at the video
  file is stuck; a stuck look that will not stop is left to macOS after 2 s. (#851)
- A video file that does not answer no longer holds an export forever: the space check gives up
  after 30 s, the render after 2 min, and the box says the file did not answer in time. (#851)
- One video export at a time: while one runs, every way to start another says so in the status bar
  and changes nothing. The two video items in File and ⌘K grey until it ends, however it ends.
  (#850)
- A second export can no longer take over the first one's progress, so a close can't leave the first
  one rendering until the app aborts, whether or not macOS lets the menu through the sheet. (#850)

## [0.50.0] — 2026-12-12

### Highlights

- **Cancel on the demo download stops it**: the partial file is removed, and closing the window
  mid-download closes at once instead of waiting up to 60 s and then crashing (#845)
- **A demo download that receives nothing for 15 s ends** with the "check the connection" message,
  wherever it stalls (#845)
- **A batch export stopped part-way says what happened**: which files finished and were kept, and
  how many were not started, not just "exported lap 1" (#846)
- **A batch whose file fails says which file of how many** stopped it, and the status line says
  where (#846)
- **Cancel before an export begins says nothing was replaced**: "video export not started", not
  "video export cancelled" (#846)
- **A timing-line drag that ends without a release puts the line back** and edits nothing; the next
  drag no longer moves the abandoned handle and re-times the laps (#847)
- **Closing the window during a video export stops it as Cancel does**: no further file is
  rendered and no box appears after the close (#848)

### Fixed

- A window that closes while a video export runs stops the export: nothing more is rendered and no
  box appears after the close. (#848)
- A timing-line drag that ends without a release (Esc, switching apps, a dialog opening) puts the
  line back and edits nothing; the next drag used to move the abandoned handle and re-time the laps.
  (#847)
- An All-laps export cancelled while a file was being written says the batch stopped, not "exported
  lap 1", and every stopped batch says how many files were not started. (#846)
- A batch whose file fails says which file of how many, the finished files it kept and the rest not
  started; the status line says where it stopped. (#846)
- Cancel at the Replace question or at the provisional-timing question says the export was not
  started and nothing was replaced, no longer "video export cancelled". (#846)
- Cancel on the demo download now stops it and removes the partial file; it used to stop only the
  waiting, while the download ran on to its end. (#845)
- Closing the window during the demo download closes at once; it used to wait for the download, up
  to 60 s, and then quit with a crash. (#845)
- A demo download that receives nothing for 15 s now ends with the "check the connection" message,
  wherever it stalls; one stuck looking up the server had no time limit of its own. (#845)

## [0.49.0] — 2026-12-12

### Highlights

- **A video export that fails or is cancelled keeps the earlier file**: it was deleted; only a
  complete render replaces it now, and the box or status line says the earlier file was kept (#841)
- **A PNG sequence keeps its earlier frames until the new one is complete**, and a read-only earlier
  video is refused without being removed (#841)
- **Exported clips can name the track and the date** in one static line under the lap strip: on by
  default for footage exports, off for an overlay-only track (Extras: "Track and date") (#843)
- **The Classic overlay's Δ names its baseline**: "Δbest +6.18" (or "Δref"), in Broadcast's and the
  app's words, not a bare "Δ +6.18" (#843)
- **The lap card names its lap** beside the time ("★ lap 13"), in the lap-strip card's words (#842)
- **Both cards' footer says "timed on the camera's GPS clock"**, not "GPS9 true clock" (#842)
- **A lap card with no coaching opportunity or no ideal-lap gap gives the room to the map**, not to
  empty canvas, and its opportunity line is set at 28 px where it fits (#842)

### Added

- Exported clips can name the track and the date in one static line under the lap strip — on by
  default for footage, off for an overlay-only track (Extras: "Track and date"). (#843)

### Changed

- The Classic overlay's Δ names its baseline as Broadcast and the app do: "Δbest +6.18" (or "Δref"
  with a reference loaded), not a bare "Δ +6.18". (#843)
- The lap card names its lap beside the time ("★ lap 13"), in the lap-strip card's words. (#842)
- The lap card's and lap-strip card's footer says "timed on the camera's GPS clock", not "GPS9 true
  clock". (#842)
- The lap card's opportunity baseline is set at 28 px, the heading's size, where it fits. (#842)
- A lap card with no coaching opportunity or no ideal-lap gap gives the room to the map, not to
  empty canvas; the corner is named bare ("C1"), without an unexplained ⟳ mark. (#842)

### Fixed

- A video export that fails or is cancelled no longer deletes the earlier file it was replacing;
  only a complete render replaces it, and the box or status line says the earlier file was kept.
  (#841)
- A PNG sequence's earlier frames stay until the new sequence is complete, and a read-only earlier
  video is refused without being removed. (#841)

## [0.48.0] — 2026-12-12

### Highlights

- **A save that fails part-way leaves the earlier file whole**: a full disk no longer turns a lap
  card, a lap-strip card or a Library backup into a half-written stump (#837)
- **Clear library and Restore… change all three stores or none**: when a copy cannot be written
  first, nothing is cleared or restored, and the Library dialog says which copy stopped it (#837)
- **Deleting a mark, a session record or a saved track stops when its backup copy fails**, where it
  went ahead with no copy anywhere; the refusal names the file and the way out (#837, #839)
- **A jump to a mark on a lap's start lands in that lap**: it landed up to 1 ms early, and the hero,
  the ▶ row and the map named the lap before (#836)
- **DATA TRUST names start/finish crossings too brief to be laps whenever a session has them**, on
  a plain row, as the Laps tab and the lap-strip card already did (#838)
- **The saved-tracks rescue warning says when its copy replaced an earlier one**, where it always
  said "Nothing was thrown away" (#839)
- **CSV and HTML exports write through a symlink**, and save over a writable file in a read-only
  folder (#837)

### Fixed

- Deleting, renaming or restoring a saved track stops when its copy can't be written first, and
  names the file to fix; the earlier copy is never left half-written. (#839)
- Saving a track over a damaged track file is refused, in a box naming the file, when no copy of it
  can be kept. Restore… still works out of a damaged track file. (#839)
- The saved-tracks rescue warning says when its copy replaced an earlier one, rather than "Nothing
  was thrown away". (#839)
- A damaged file's copy in any store never leaves a half-written file over an earlier copy. (#839)
- DATA TRUST names start/finish crossings too brief to be laps when no lap is excluded, on a plain
  row (they time nothing), as the Laps tab and the lap-strip card already did. (#838)
- Clear library and Restore… change every store or none when a backup copy cannot be written, and
  say so in the Library; the backups already there stay whole. (#837)
- Forget keeps a recording's session record and marks when their copy cannot be written, and says
  so; its library row and timing-line sidecar are still removed. (#837)
- A lap card or lap-strip card that fails to save (a full disk) leaves the previous file whole.
  (#837)
- Library ▸ Back up… that fails part-way leaves a backup already at that path whole. (#837)
- CSV and HTML exports write through a symlink, and save over a writable file in a read-only folder.
  (#837)
- A save refused because its copy could not be made says why, not "check permissions". (#837)
- A jump to a mark on a lap's start lands in that lap: a "lap left out" mark (Marks list, `,` / `.`)
  or one placed there landed up to 1 ms early, and the hero, ▶ row and map named the lap before.
  (#836)

## [0.47.0] — 2026-12-11

### Highlights

- **A click on the slider in the other chapter lands where you clicked**: it landed at chapter 1's
  start or at the seam, paused or playing, with the hero and the map on the wrong lap (#834)
- **In a compare, the slider's left end is lap A's start for every key and drag**: ←, ⇧← and a
  drag past it landed a millisecond early, in the lap before (#834)
- **The playhead, compare and marker-drag behaviour of 0.42–0.46 was re-checked with a real video
  player**, and a real-player test now holds the chapter-seam click in CI (#834)

### Fixed

- A click on the slider at a point in the other chapter lands there, not at the chapter's start
  (#834)
- In a compare, ←, ⇧← and a drag past the slider's left end stop at lap A's start, in lap A (#834)

## [0.46.0] — 2026-12-11

### Highlights

- **After a start-line edit or ⌘Z, every surface names the playhead's lap at once**: the hero, the
  ▶ row and the map no longer keep the old lap number until the video moves (#830)
- **Paused inside a lap, the charts follow it after a start-line re-time**, where they showed the
  two fastest laps until the next play or seek (#830)
- **A jump to a mark in another lap takes the charts there**; a jump into a lap already drawn keeps
  your two-lap pick (#830)
- **In a compare, every paused door moves both pictures to the same place on track**: the map
  marker, a mark jump into lap A, and a Coaching or Stats Jump pair pane B as the slider does (#831)
- **A compare played to lap A's end still names lap A** on the hero, the ▶ row and the map, and C
  off there stays on it (#831)
- **Dragging the map marker across a finish line continues into the next lap**; in the out-lap or
  the tail it stays there, and in a compare it stops at lap A's end and start (#832)

### Fixed

- Dragging the map marker across a lap's finish line continues into the next lap; it jumped back to
  the same lap's start. Dragged in the out-lap or the tail it stays there, not in a racing lap.
  (#832)
- In a compare, the map marker dragged across lap A's end or start line stops there, pane B paired;
  it jumped to the other end of lap A. (#832)
- In a compare, a Marks row on lap A's start and Space at its parked end land in lap A; they landed
  a millisecond early, and the hero, ▶ row and map named the lap before. (#832)
- The shortcut card lists the map-marker drag and the Laps table's ↓ / ↑ and page keys. (#832)
- In a compare, a map-marker drag, a mark jump into lap A and (cross compare) a Coaching or Stats
  Jump move pane B to the same place on track, as the slider does; they moved pane A alone. (#831)
- A compare played to lap A's end, or scrubbed to the chart's right edge, keeps the hero, the Laps
  table's ▶ row and the map on lap A, and C off there stays on it; they named the next lap. (#831)
- A start-line drag or ⌘Z while paused re-reads the hero, the Laps table's ▶ row and the map
  highlight at the playhead: they no longer stay on the old lap number until the video moves. (#830)
- After a start-line drag with the playhead paused in a lap, the charts, Corners tab and readout
  strip show that lap at once, instead of the two fastest laps until the next play or seek. (#830)
- A jump to a mark in another lap (`.`, `,` or a Marks row) takes the charts and the Corners tab to
  that lap, as playing across the boundary does; they stayed on the picked lap. (#830)
- The map key stays in its corner when the speed legend under the map hides or comes back. (#830)

## [0.45.0] — 2026-12-02

### Highlights

- **A chapter Pacer can't read takes only itself out of the recording**: a truncated, locked or
  deleted chapter no longer refuses the rest; the status line names that file and why (#826)
- **A skipped middle chapter holds the personal-best verdict, as a missing one does**: no Library
  row on a first open, and a lap timed across the gap is never a best (#826)
- **A best from a recording missing its first or last chapter says so everywhere**: PB sentences,
  the share card, DATA TRUST, the report and the Library row say which chapter was not read (#826)
- **The IMU↔GPS cross-check on partial GPS compares only where both exist and says so**: the g the
  meter shows is unchanged; under 35 s of driving with GPS it says "not checked" (#827)
- **A recording with no GPS no longer reads "no accelerometer in this recording"**: DATA TRUST, the
  g-meter button and Stats say the accelerometer was not used, and why (#827)
- **Several files or a folder handed over at once open the first that can be opened**: the notice
  names what was set aside and why, and if nothing opens, one message names each (#828)

### Fixed

- Dropping or giving several files at once opens the first one that can be opened, not just the
  first one; once it has, the notice names each file you handed over that was set aside, and why.
  (#828)
- When nothing handed over can be opened, one message names each file and why, and the session on
  screen is left as it was — the status line no longer says a recording opened that failed. (#828)
- A folder on the command line opens the recordings inside it, as dropping it on the window does.
  (#828)
- File ▸ Open remembers the picked folder only once the recording has opened. (#828)
- On a recording with GPS over only part of it, the IMU↔GPS cross-check compares the two only where
  both exist, says what it covered, and no longer calls a good accelerometer faulty. (#827)
- With under 35 s of driving on GPS the accelerometer is not judged, and DATA TRUST says why; the g
  the meter shows is unchanged. (#827)
- A recording with an accelerometer and no GPS trace no longer reads "no accelerometer in this
  recording": DATA TRUST, the g-meter button and Stats say it was not used, and why. (#827)
- A chapter Pacer can't read (truncated, locked or deleted) no longer refuses the whole recording:
  the rest opens, and the status line names that chapter, why, and what its loss means. (#826)
- A recording with a chapter skipped between two it read no longer judges a personal best or writes
  a Library row from the laps either side, exactly as when that chapter is missing. (#826)
- DATA TRUST, the session report and the copied summary say which chapter could not be read and
  whether the recording starts later, ends earlier or jumps across it. (#826)
- A personal best from a recording missing an unreadable chapter says it is the best among the laps
  read; its Library row records it in a new `unread` field, which older versions drop on saving.
  (#826)
- A complete video with no GoPro telemetry is no longer called an incomplete copy. (#826)
- A reference recording that can't be loaded now names its file, and loading a reference no longer
  wipes the status line about the recording on screen. (#826)

## [0.44.0] — 2026-12-02

### Highlights

- **The lap-strip card, the report and the Lap race stop claiming a brief crossing**: "1 other
  start/finish crossing was too brief" was the piece after the last lap, on every recording (#824)
- **A real too-brief crossing is still counted, exactly, and the Laps tab now says it too**: it was
  over-counted by one, and only the card said it when no lap was left out (#824)
- **The lap channels CSV ends each row with its lap, `flag` and `quality`**: the laps CSV's own
  cells, so a provisional lap reads `[p]`; the existing columns are unchanged (#822)
- **Copy as CSV names the recording and its timing's footing**: plain numbers, a `recording` row
  and a `timing` row that says `[p] provisional timing` when the line is unconfirmed (#822)
- **Exported CSVs and reports take your Mac's usual permissions, not owner-only**: a file you
  overwrite keeps its own, and a failed export names the file you chose and why (#823)

### Added

- The lap channels CSV ends each row with the lap number and that lap's `flag` and `quality` cells
  from the laps CSV, so a provisional lap reads `[p]`; the existing columns are unchanged (#822)
- The HTML report names the Pacer Studio version that wrote it, in an invisible generator tag (#822)

### Changed

- Exported CSVs and HTML reports get your Mac's usual file permissions (readable by others, like the
  PNG cards) instead of owner-only; a file you overwrite keeps the permissions it had (#823)

### Fixed

- The lap-strip card, the report and the Lap race no longer say "1 other start/finish crossing was
  too brief to count as a lap" on every recording: that piece is where the last lap ends (#824)
- With a lap left out (⊘), the Laps tab's note and the DATA TRUST row drop that sentence too (#824)
- A real start/finish crossing too brief to be a lap is now said on the Laps tab, as on the card,
  even when no lap was left out (#824)
- A failed CSV or report export names the file you chose and the system's reason, not a hidden
  temporary file, and the status bar shows the file name and reason before the folder (#823)
- A CSV or report with a long but legal file name no longer fails with "File name too long" (#823)
- "Inspect this number…" ▸ Copy as CSV writes the re-derived value as a plain number, names the
  recording, and says when its start/finish line is unconfirmed (provisional timing) (#822)

## [0.43.0] — 2026-12-02

### Highlights

- **A paused g dial reads the playhead's own g**: after a seek or a pause it no longer shows a blend
  of where the video came from, up to 1.1 g off on a synthetic lap (#819)
- **The dial's braking/acceleration g reads the playhead's instant**: 0.035 → 0.0065 g rms on the
  demo, 0.172 → 0.0067 g rms late in a 100-minute synthetic, in the app and in exports (#820)
- **A GPS-only g dial reads both its numbers at the playhead**: without a usable accelerometer, both
  used to run ahead of the picture the same way (#820)
- **The g-meter toggle says what the number is**: total g, smoothed ~0.1 s while playing, the
  playhead's own value when paused (#819)
- **The rotation line in the load log says the card's word**: "gyro agrees, path off" where DATA
  TRUST says it, not AGREE (#819)

### Changed

- The g-meter toggle's tooltip says what the number is: total g, smoothed ~0.1 s while playing.
  (#819)

### Fixed

- The g dial's and the export overlay's braking/acceleration g now read the playhead's own instant;
  late in a long recording they ran up to ~0.2 s ahead of it. (#820)
- With GPS-only g (no usable accelerometer) both of the dial's g readings now match the playhead
  too; both used to run ahead of it the same way. (#820)
- Paused, the g-meter's dot and number are the playhead's g: a seek inside a lap or a pause no
  longer leaves them part-way to where the video was before (up to 1.1 g off on a synthetic lap).
  (#819)
- The rotation line in the load log says "gyro agrees, path off" where DATA TRUST does, not AGREE.
  (#819)

## [0.42.0] — 2026-12-02

### Highlights

- **"agree" on the IMU↔GPS cross-check is earned**: green only when the two lateral signals track
  each other (r ≥ 0.70) as well as match in size (#817)
- **Below r = 0.70 the row says "loose fit"**, in plain ink, with r shown and no size claim: a weak
  fit used to read green "within 1 %" (#817)
- **The rotation cross-check reads "gyro agrees, path off"** when the GPS path's turn count is more
  than 10 % out, flagged ⚠ with both numbers, where it read green "agrees" (#817)
- **Display only**: the g-meter uses the same g source as before, and a clean recording's card
  reads exactly as in 0.41.0 (#817)

### Changed

- DATA TRUST's IMU↔GPS row says "agree" only at lateral r ≥ 0.70; below it, "loose fit" with r shown
  and no size claim, in plain ink, as does the load log. The meter still uses the IMU (#817)

### Fixed

- The rotation cross-check no longer reads green "agrees" when the GPS path misses one turn per lap
  by more than 10 %: it says "gyro agrees, path off", flagged, with both numbers (#817)

## [0.41.0] — 2026-12-02

### Highlights

- **DATA TRUST leads each row with its verdict**: set in semibold and its tone's colour, a drawn ⚠
  or × in front of a flagged one; not one word on the card changed (#815)
- **The GPS-quality bar sees dropouts**: it paints each hole the GPS-dropout ⚠ flags; a hole under
  a second long used to leave the bar green (#815)
- **The GPS-quality sentence no longer says "good over all of the footage" beside a dropout**: it
  names "N dropouts (T s)" and counts the laps that contain one (#815)
- **A lap with a GPS dropout is no longer graded good** in DATA TRUST; no lap time, delta or stored
  file changes (#815)
- **The readout over the charts names its lap**: "lap 13 · Δideal +0.30 s", as the status line
  does (#813)
- **The demo's Library is one empty state** that says the demo saves nothing, and the Stats page no
  longer flashes a sideways scrollbar for a frame after a resize (#813)

### Changed

- Stats ▸ DATA TRUST leads each row with its verdict: "agree", "corrected", "auto-fitted, not
  confirmed" and the like are set in semibold, in their tone's colour; the words are the same (#815)
- The readout over the charts names the lap it is about, as the status line does ("lap 4 · Δideal
  +0.73 s"), so its whole-lap figure before the playhead moves is not read as another lap's (#813)
- The empty Library is one state: no blank lines or empty progression chart under its card, and over
  the demo it says the demo saves nothing (#813)

### Fixed

- The GPS-quality bar and its sentence no longer say "good over all of the footage" while laps wear
  the GPS-dropout ⚠: the bar shows each dropout, the sentence names "N dropouts (M s)" (#815)
- A lap with a flagged GPS dropout no longer counts as all-good in Stats ▸ DATA TRUST (#815)
- Resizing the window no longer flashes a sideways scrollbar on the Stats page for a frame (#813)

## [0.40.0] — 2026-12-02

### Highlights

- **The debrief leads with its finding**: its first ranked corner now sits under the best lap,
  read at 24.6 % of the page's height at 1280×800 instead of 93.0 % (#811)
- **The card is that row, word for word**: the same figures, sentence and Jump, never a level
  corner; a shorter window gets a compact card, a too-short one none (#811)
- **One amber button on the debrief**: the card's Jump while the card shows, the first row's
  otherwise (#811)
- **The Δ chart's hover readout stays inside the chart**: on a slow lap it was cut off over most
  of the lap (#809)
- **The g-meter switched on while paused shows its dot and number at once**, in compare's second
  pane too (#810)

### Changed

- The debrief's hero now repeats its first ranked corner under the best lap, with that row's
  figures, sentence and Jump, so the finding is read second, not at the foot of the page (#811)

### Fixed

- **The g-meter turned on while paused shows its dot at once**: it used to show empty rings, as on a
  recording with no g, until ▶ or a seek moved the playhead (#810)
- The Δ chart's hover readout stays inside the chart, on a plate: near the top or right edge it was
  cut off (on a slow lap, over most of the lap), so the Δ under the mouse was unreadable (#809)
- On an unknown track the map's "drag to set start/finish" cue goes above the start line when
  hanging below would leave the map; on a start line near the bottom its lower half was cut (#809)

## [0.39.0] — 2026-12-02

### Highlights

- **A moved or copied recording keeps its timing lines**: the first open there brings them over
  from the old folder, leaves that file as it was, and saves them beside the recording (#803)
- **Two recordings with the same file name, hours apart, keep a Library row each**: the second no
  longer replaces the first's best lap, its PB, its marks or its session record (#805)
- **A damaged library.json no longer makes an open say "First session logged"**: that open judges
  no personal best and says why (#803)
- **A damaged store file is kept in a copy of its own**, `<file>.damaged.bak`, so it no longer
  overwrites the copy Library ▸ Restore… brings back (#804)
- **A renamed recording's focus list is no longer judged against itself**: the same heat under
  another file name reads as set this session, with no "Mark both dry" (#803)

### Fixed

- A damaged library, marks, session-record or saved-tracks file is now kept as `<file>.damaged.bak`
  (numbered, up to 3), so it no longer overwrites the `.bak` copy that Restore… reads (#804)
- Clear library also removes the damaged copies of the three stores it clears (#804)
- Two recordings with the same GoPro file name, hours apart, now keep a Library row each: the second
  no longer replaces the first's best lap, its PB, its marks or its session record (#805)
- A missing recording's Library hint no longer promises the row updates when the file is opened
  (#805)
- A renamed recording, or a second camera's on the same heat, no longer has its focus list judged
  against itself ("can't say … either session", "Mark both dry"): it is set this session (#803)
- The one open that finds library.json damaged no longer says "First session logged": it judges no
  personal best and says why, then rewrites the Library from this session's row, as before (#803)
- A recording moved or copied without its .pacer.json keeps its timing lines: the first open there
  brings them over from the old folder (left untouched) and saves them beside the file (#803)

## [0.38.0] — 2026-12-01

### Highlights

- **A sector line, or its Undo, keeps the lap you picked**: with lap 5 picked, Add sector switched
  the table and charts to laps 12 and 13, and Undo left them there (#799)
- **Library ▸ Restore… brings back what Clear removed**: one mark deleted after a Clear used to
  take the slot, and the cleared marks were gone; single deletes now keep their own copy (#800)
- **A saved-tracks Restore… after a rename puts the old name back everywhere**: the Library, focus
  list, records and open session no longer keep the new name (#800)
- **Emptying a session record keeps a copy, as Delete does**; an empty form for a recording that
  never had a record writes nothing (#800, #801)
- **Compare off puts back the laps you had picked**, instead of leaving the compared pair, and
  they stay picked when you press ▶ (#801, #802)
- **Cancel on the loading card keeps your lap and playhead**, and the Library selects your row
  again when you clear a search or filter (#801)

### Fixed

- Turning compare off puts back the laps you had picked before you turned it on, instead of leaving
  the compared pair selected (#801)
- Cancel on the loading card keeps the lap you had picked and the playhead where it was, instead of
  going back to the best lap (#801)
- In the Library, a row hidden by a search or a track filter is selected again when you clear it
  (#801)
- Saving an empty session record for a recording that never had one writes nothing (#801)
- Adding or clearing a sector line, and undoing either, keeps the laps you had picked in the Laps
  table and on the charts instead of switching to the two fastest laps (#799)
- The laps that compare off puts back stay picked when you press ▶: the first frame no longer swaps
  them for that lap and the best lap (#802)
- Library ▸ Restore… brings back what Clear library removed, even after a mark or record was deleted
  since: a single delete keeps its own `*.delete.bak` copy (#800)
- Saved tracks ▸ Restore… after a rename puts the old name back in the Library, focus list, session
  records and the open session, not only in the track list (#800)
- Saving an emptied session record keeps a copy first and says so, exactly as Delete record does
  (#800)

## [0.37.0] — 2026-12-01

### Highlights

- **Stats never scrolls sideways**: on a one-lap session the page was 104 px wider than its pane
  and cut DATA TRUST's rows; tile rows now reflow to the columns that fit (#794)
- **A Stats table that misses its pane by a sliver fits it**: BRAKING and STRAIGHTS lose a 4–11 px
  scrollbar that cut their last column; tables hiding whole columns still scroll (#795)
- **A long track name leaves the Library's search box its room**: 120 characters left it 19 px and
  widened the dialog to 974 px; now the box keeps 294 px and the dialog 740 (#796)
- **A long track name no longer widens the session-record form**: 931 px at 120 characters, now
  373 px as for the demo; the name elides, the date, laps and best stay whole (#797)
- **The saved-tracks list and the welcome error line elide a long name** with the full text on
  hover, instead of scrolling 286 px sideways or cutting a file name at both edges (#797)
- **An unknown track's lap table reads "Δbest" whole** on its first open, instead of "Δb…" (#797)

### Fixed

- A long track name no longer widens the session-record form: the name elides (date, laps and best
  stay whole), the full line on hover. (#797)
- The saved-tracks list elides a long name, the full row on hover, instead of scrolling sideways.
  (#797)
- The welcome error line elides a long file name with no spaces in the middle instead of cutting it.
  (#797)
- On an unknown track's first open the Laps table reads "Δbest" whole instead of "Δb…". (#797)
- A long track name no longer squeezes the Library's search box away: the track filter stops at 280
  px, shows a long pick elided with the full name on hover, and the chart title wraps. (#796)
- Stats: a table only a few px too wide for its pane (BRAKING, STRAIGHTS at 1280x800) now fits it,
  instead of cutting its last column behind a tiny scrollbar; wider tables still scroll as before.
  (#795)
- Stats no longer scrolls sideways on a short session: tiles whose "needs N clean laps" captions
  cannot stand three abreast wrap onto a further row, so DATA TRUST's rows are no longer cut. (#794)

## [0.36.0] — 2026-12-01

### Highlights

- **Video sync applies only the clock drift the fit can measure**: one lap's fitted −176 ppm is no
  longer applied to a 27 ppm clock; over 90 s the drift error falls from 44 to ~1 ms (#789)
- **The Video sync row prints the fit's own rate ± its uncertainty**: "25 ± 4 ppm" on 26 laps; one
  lap "cannot be told from zero over this length (−200 ± 500 ppm)", not a bare rate (#789)
- **"best rolling" needs two clean laps in a row**: on one lap it shows a dash with that reason, on
  the page, in the report and in laps.csv, instead of the best lap a second time (#790)
- **With no complete lap, the hero's hover and its "vs ideal" chip say why**, in the words every
  other panel uses, instead of "Pacer found no corners" (#790)
- **The zero-lap messages agree about the drag**: the chart controls say the card's cause, and a
  line you placed or a saved line the trace never crosses gets the drag advice; handles stay (#790)

### Fixed

- Stats, the report and laps.csv: "best rolling" no longer repeats the best lap without two clean
  laps in a row; it reads "needs 2 clean laps in a row", since such a loop needs laps back to back.
  (#790)
- With no complete lap, the hero's hover and its "vs ideal" chip state the no-laps cause the other
  panels give, instead of "Pacer found no corners". (#790)
- With no complete lap, the chart controls' tooltips state the same cause, and the messages advise
  the drag for a line you placed or a saved track's line the GPS trace never crosses. (#790)
- Video sync on short recordings: the map no longer applies a drift rate the fit cannot measure (one
  lap read −176.1 ppm for a 27 ppm clock); a 90 s span drifts ~1 ms where it drifted 44. (#789)
- DATA TRUST's Video sync row prints the fitted drift with its ± and the seconds removed; under 3σ
  it says the drift "cannot be told from zero over this length" with the same figures. (#789)

## [0.35.0] — 2026-11-30

### Highlights

- **A corner inside the 0.07 s timing step reads "level" in Coaching**, its "Done it?" cell too: on
  the demo four rows now say level, and C6 no longer reads "only your best lap" (#783)
- **A recording with no complete lap says why**: the trace ends before a second pass, never crosses
  the line, or every lap was left out; it offers the line drag only where that can make a lap (#785)
- **One lap is not measured against itself**: "Δbest —" in the hero, and the Δ chart says "One lap:
  nothing to compare it against yet" instead of drawing a flat zero (#786)
- **A GPS hole no longer sets the session's g peaks**: on a synthetic dropout session peak lateral
  g reads 1.68 g from the clean laps, not 1.90 g from inside a hole; top speed is unchanged (#784)
- **A spread needs 3 laps and a "best" run a choice**: σ, σ/median and "within 1 %" dash below 3
  clean laps, and every dash says what it needs ("race pace · needs 3 clean laps in a row") (#787)
- **MOMENTS describes only the rows it shows**: a 5-lap session no longer reads "Three
  measurements" over two rows (#788)

### Fixed

- Stats prints a σ (lap, corner, braking onset, straight, sector, run) only from 3 laps; the report
  likewise for σ lap, corner σ, σ/median, median − best and "within 1 %". Below: a dash with why.
  (#787)
- A dashed race pace or trend says why on the tile ("race pace · needs 3 clean laps in a row") and
  in its tooltip ("…; this session has 4 clean laps, at most 2 in a row"); the report says the same.
  (#787)
- MOMENTS names a "Best 5-lap run" only when there are two 5-lap windows to choose from. (#787)
- DRIVING's braking and coasting medians leave out ⚠ GPS-dropout laps, where a hole hides a brake
  event, as the g peaks do; with no clean lap PACE and DRIVING (best rolling too) say they need one.
  (#787)
- Charts: a session with one lap no longer draws a flat Δ of that lap against itself; the Δ chart
  says "One lap: nothing to compare it against yet" and the speed chart keeps drawing the lap.
  (#786)
- The hero reads "Δbest —" there instead of "Δbest 0.00 s", and the readout "Δ to best —"; with a
  previous PB at the track, the Δ chart offers "Compare with your previous PB", as the PB card does.
  (#786)
- A recording with no complete lap now says why (the trace ends before a second pass, never crosses
  the line, or every lap was left out) and drops the drag advice where the line is trusted. (#785)
- The greyed exports, lap card and lap strip on such a recording give the same reason. (#785)
- Stats and the report take peak lateral and braking g, the longest coast and the grip envelope over
  the clean laps: a ⚠ lap's g peak inside its GPS hole no longer wins. Top speed unchanged. (#784)
- Coaching: a corner whose loss is under the 0.07 s timing step reads "level" (its "Done it?" too),
  never "only your best lap has been this quick here", so it agrees with Quickest passes. (#783)
- Coaching: with nothing ranked, "no corner stands out" only when every corner shown is level; a
  corner held back by its spread, or for too few matched laps, gets its own headline instead. (#783)
- Coaching: a page whose corners were matched on too few laps no longer blames the spread in its
  headline: it says "too few laps matched on track to call a corner". The share card follows. (#783)
- Stats ▸ MOMENTS and the report: the note counts the rows shown and explains the 5-lap run only
  beside one; a 5-lap session read "Three measurements" over two rows. (#788)

## [0.34.0] — 2026-11-30

### Highlights

- **On a large window the debrief leads with its finding, not a poster of the track**: at 2560×1400
  the track takes 38 % of the page's height (was 75 %), the first ranked corner sits at 59 % (#779)
- **1280×800 and 1440×900 lay the debrief out exactly as before**: its caps, 500 px of track and
  1440 px of page, bind only above the sizes it was tuned at (#779)
- **Lap race keeps its card off the track**: on the demo at 1280×800 and 1440×900 no part of the lap
  and no corner label is under the race card, at no cost of scale (#780, #781)
- **The race never moves the map while it runs**: one move on entry, none on lap changes or a scrub,
  and leaving puts back the exact view you had (#780)
- **Resizing the window mid-race glides the track** where it jumped 155 to 168 px in one step (#781)
- **A track that cannot clear the card spends at most a tenth of its scale**: a 3:1 stadium at
  1280×800 went from 420 px of lap under the card to none (#781)

### Changed

- Lap race: the map moves the track just far enough to clear the race card, so resizing the window
  mid-race glides it instead of jumping it 150-170 px. (#781)
- Lap race: a track that cannot clear the card at nine tenths of its scale now uses that tenth,
  leaving less of it under the card (a 3:1 stadium at 1280×800: 420 px of lap to none). (#781)
- On a large window the debrief no longer becomes a poster of the track: its picture stops at 500 px
  tall and the page at 1440 px wide, so the first corner's loss sits higher on the page. (#779)

### Fixed

- Lap race: the map frames the track beside the race card when that costs at most a tenth of its
  scale (the demo and compact tracks), so the card no longer hides their racing dots at 1280×800.
  (#780)

## [0.33.0] — 2026-11-30

### Highlights

- **A compare lays its two videos side by side or stacked, whichever shows the bigger pictures**:
  stacked at 1100×1300 each is 312×176 px where side by side gave 242×136 (#775)
- **At the window's smallest size each compare video keeps a picture at least 54 px tall**, at the
  cost of one lap-table row there while comparing (#775)
- **A short speed chart keeps its axis on the traces**: in a compare at the window minimum it read
  −677 to 103 km/h to clear its legend; now the traces' own 45 to 101 (#774)
- **The map key moves to a corner clear of the lap line** when its usual corner would cover it, and
  never folds itself (#776)
- **A window resize ends at the lap-column width a session opened at that size gets**: 515 px at
  1440×900, where a resize from 1280×800 had left 572 (#772)

### Changed

- A compare stacks its two videos, the Δ between them, whenever that shows bigger pictures: a tall,
  narrow window, or the video panel dragged tall. At the default split 1280×800 and 1440×900 stay.
  (#775)
- At the window's smallest size each compare video keeps a 54 px tall picture (28 px before, 0 with
  the video panel dragged short); the lap table shows one row fewer there while comparing. (#775)

### Fixed

- The map key moves to a corner clear of the track when its usual corner would cover it: in a tall,
  narrow window it sat on part of the lap. It never folds itself; where no corner is clear it stays.
  (#776)
- A short speed chart (the window's minimum size, or the charts dragged short) no longer stretches
  its axis to clear the legend: it read −677 to 103 km/h in a compare; the traces now fill it.
  (#774)
- Resizing the window leaves the lap column at the width a session opened at that size gets; it grew
  to 572 px from 1280×800 to 1440×900 (515 when opened there), and Esc after it did too. (#772)

## [0.32.0] — 2026-11-29

### Highlights

- **Comparing a pass with your typical pass shows one Δ**: the big readout reads the number under
  the videos, "Δtyp" since the corner's entry, where it read the lap-start Δbest beside it (#767)
- **No compare at a corner shows a number before the videos reach the corner**: the big readout
  and the number under the videos both read "—" until then (#767)
- **The docked lap column opens at 508 px at 1280×800 for every session**, and a drag cannot make
  it narrower (#770)

### Changed

- The docked lap column opens at one width, 508 px at 1280×800 (it was 498, and up to 508 for
  sessions of 20 or more clean laps, whose Coaching headline did not fit 498 px). (#770)
- The docked lap column can no longer be dragged narrower than 508 px. (#770)

### Fixed

- Comparing a pass with your typical pass, the big readout shows the number under the videos: "Δtyp"
  since the corner's or sector's entry. Esc gives the usual readout back. (#767)

## [0.31.0] — 2026-11-29

### Highlights

- **A Coaching row's Compare stays on the corner**: played, both videos park 1 s past their own
  exit with the Δ held "since C… entry", and Space plays, pauses or replays the pair (#754, #756)
- **Playing a compare is real time; paused, both videos show the same place on track**, from one
  seek of the right video per pause and none during play (#755)
- **L loops a corner compare in both videos**, each its own pass, both restarting together from
  their lead-ins (#756)
- **⌥⇧← / ⌥⇧→ step one video frame**, at the clip's own frame rate, both videos in a compare (#758)
- **Each compare video says its own speed beside its Δ**, in your speed unit (#757)
- **Two cameras on one heat are one heat**: judged against your other heats, it celebrates once,
  and File ▸ Library… counts its personal best once (#760)
- **The docked lap column opens at 498 px at 1280×800 for every session**, where a short heat
  opened it at 493 px and some at 499 px (#759)

### Added

- ⌥⇧← / ⌥⇧→ step the video one frame back / forward, at the clip's own frame rate; in a compare both
  panes move together; held, it steps as fast as the footage decodes. In ⌘K and the ? card. (#758)
- Compare: each pane's strip shows that pane's speed beside its Δ, in your speed unit, so lap B's
  speed is on the video too, not only on the chart. (#757)
- L loops a compare at a corner in both videos: each plays its own pass, and both restart together
  from their lead-ins. Loop and Slow show on the transport; L again or Esc stops the loop. (#756)

### Changed

- In a compare at a corner, Space plays and pauses both videos together, and at the corner's end it
  replays the corner instead of playing on out of it. (#756)
- A paused compare shows both videos at the same place on track (one seek of the right video when
  you pause); playing stays real time, so the gap you see is the time gap. The Δ's hover says which.
  (#755)

### Fixed

- Two cameras on one heat (starts within a minute) are one heat to the personal best: the second
  camera's file is judged against your other heats, never against its twin. (#760)
- A heat celebrates once: the second camera's file says nothing unless its best lap beats its twin's
  by more than the timing step. (#760)
- File ▸ Library… counts such a heat's personal best once, on its best row, and its trend reads it
  against the other heats. (#760)
- The docked lap column opens at one width for every session at 1280×800 (498 px), where a short
  heat opened it at 493 px and some sessions at 499 px. (#759)
- A Coaching row's Compare, played, pauses both videos 1 s after their own corner exit: the Δ stays
  "since C… entry" and the status line stays, instead of jumping to the gap since the start line.
  (#754)

## [0.30.0] — 2026-11-28

### Highlights

- **A ⚠ GPS-dropout best lap never raises "New personal best!"**, a PB line or a standing: 0.29.0
  and earlier could crown a dropout lap (#743)
- **Coaching ranks a corner only your best lap reached when your typical pass also loses 0.07 s to
  your next-quickest**, and measures it to that pass; `SECOND_PASS_STEP_S = None` undoes it (#750)
- **The personal-best sentence says how you did against your previous session** ("0.21 s quicker
  than your 12:20 session"), once: in the card, the debrief or the status line (#743, #747)
- **The debrief's ranked corners offer Compare beside Jump**, and its Δ readout counts from the
  corner's entry ("since C4 entry"); Esc keeps you on Coaching, the reason on screen (#744, #748)
- **With nothing ranked, Coaching names a held-back one-off** ("C3 +0.08 s: only your best lap was
  that quick"), and a level row says it is your typical pass that is level (#742, #751)
- **⌫ or Delete forgets the selected Library row**, asking first; the ? card names View ▸
  Colour-blind-safe cues (#745, #746)

### Added

- The ? card names View ▸ Colour-blind-safe cues (blue/orange instead of red/green); ⌘K already runs
  it. (#746)
- File ▸ Library…: ⌫ or Delete on the selected row forgets it, asking first as the right-click menu
  does; the menu item and the ? card name the key. (#745)
- The debrief's ranked corners offer Compare beside Jump: your typical pass against your best lap's
  at that corner, in one click, as the docked Coaching row does. (#744)

### Changed

- Coaching ranks a corner only your best lap has reached when your typical pass is also 0.07 s
  behind your next-quickest pass there; its "Not ranked" row says when it is not. (#750)
- A focus-list verdict against a corner set earlier the same day names that session, "faster than
  your 11:00 session", instead of the day itself. (#749)
- The personal-best line also says how your best lap stands against your previous session there:
  "0.21 s quicker than your 12:20 session", slower, or level within timing precision. (#747)
- Leaving a debrief that ranked a corner (Esc, or a row's Compare) keeps the lap panel on Coaching,
  so the corner's reason stays on screen. (#744)
- A first open with no debrief and no personal-best card now says in the status line where its best
  lap stands against your personal best: "0.34 s off", or level within timing precision. (#743)
- A level Coaching row says it is your typical pass that is level with your best lap, and the Time
  lost header's hover says the number is that typical pass, with one lap's gap on the Corners tab.
  (#742)

### Fixed

- With nothing ranked, Coaching no longer says "no corner stands out" over a corner past the step
  that only your best lap reached: it names it ("C3 +0.08 s: only your best lap was that quick").
  (#751)
- During a Coaching row's Compare the big Δ readout counts from the corner's entry ("Δbest +0.14 s
  since C4 entry"), so it agrees with the row and the seam, not the lap start. (#748)
- A ⚠ GPS-dropout best lap no longer raises "New personal best!", a PB line or a standing; 0.29.0
  and earlier could raise the card from a dropout lap. (#743)
- 0.29.0's notes said a corner planted 0.10 or 0.20 s slower was never dropped: true of the level
  rule, but the reach gate held the 0.20 s corner back on 26 of 72 synthetic days. (#750)
- A Compare from a row measured to your second-quickest pass says so in the status line ("+0.12 s
  to your second-quickest"), beside passes that count the one-off too. (#752)
- Stats ▸ CORNERS and the report say Coaching measures against your best passes when a ranked row is
  measured to the second-quickest; "only 1 of 12 laps has matched it", not "have". (#752)

## [0.29.0] — 2026-11-27

### Highlights

- **Coaching ranks a corner only when its time lost clears the 0.07 s timing step**: a level corner
  is listed muted, says so, and is never put on the focus list (#740)
- **When no corner stands out, Coaching says so in one sentence** and points to your consistency and
  ideal lap; such a first open lands on the normal view with its personal-best card (#740)
- **A button you reach with Tab presses on Space or Return**, and after a click Space still plays;
  ⌘K and the ? card list eleven more controls, greyed with the reason when off (#739)
- **The dialogs work from the keyboard**: Return in File ▸ Library… opens the selected recording,
  Tab leaves every table, and Return never presses Delete, Clear or Restore (#738)
- **← / → step the video on the first press from every table**, and ↑ / ↓ in the Laps table move
  from the lap on screen (#735)
- **Colour is no longer the only cue**: a Corners gap past its step is bold, and the GPS strip draws
  poor seconds hatched and moderate ones at half height (#736, #737)
- **Library ▸ Update keeps your sort, row and scroll when it ends**, and Forget, Clear library or
  Restore stop it first, so its line counts only the rows still there (#733)

### Added

- ⌘K and the ? card list Ideal lap, Brake/Throttle, vs ideal, Snap to track, Add sector, Reset
  sectors, each panel's Maximize and Next slow lap, greyed with the button's reason when off. (#739)
- The ? card lists the Laps table's multi-select keys: ⌘↓ then ⌘Space adds a second lap, ⇧↓ / ⇧↑
  extend the selection. (#735)

### Changed

- Coaching ranks a corner only when its time lost clears the 0.07 s timing step; a level corner is
  listed as level with your best lap, muted, and is never put on the focus list. (#740)
- When no corner stands out, Coaching says so in one sentence, recommends no corner's Jump, and
  points to your consistency and your ideal lap instead. (#740)
- A first open with no corner past the step opens on the normal view, not the debrief, with its
  personal-best card. (#740)
- The GPS-quality strip under the scrubber gives each verdict a shape as well as a colour: poor is
  hatched, moderate is the lower half, good stays the full bar, so "where" reads without the hue.
  (#737)
- Corners ▸ Lap N: a Δbest/Δref or Δapex gap past its step is now also bold, so "measurable" vs
  "level" no longer rests on colour alone (green vs neutral nearly vanishes in red-green CVD).
  (#736)

### Fixed

- With no corner ranked, Coaching's note under the table no longer says every corner is listed: a
  corner that loses under 0.005 s is not a row. (#741)
- The first-open debrief says "from <day>'s top corner" when one corner is ranked, not "top
  corners". (#741)
- The lap panel's width no longer follows the Coaching headline's wording, and Quickest passes asks
  for the width its "Level with" words need whole. (#740)
- A button you reach with Tab or ⇧Tab presses on Space, Return or Enter (once, even held); after a
  click, or anywhere else, Space still plays and pauses. (#739)
- ⌘L opens the Library from the first load of a first-ever session, without opening a menu first.
  (#739)
- Tab reaches "Lap race" before the map toolbar's other controls, in the order they sit. (#739)
- File ▸ Library…: Return opens the selected recording; it used to offer "Clear library". Tab now
  leaves the table, so Open, Use as reference and Close are reachable from the keyboard. (#738)
- The session record's Notes box, the ⌘K list and the "Inspect this number…" tables give Tab back;
  Delete record, Delete… and Restore… are never pressed by Return. (#738)
- Export overlay video…: Tab reaches "Use defaults" first, where it is drawn, not last. (#738)
- ← / → (⇧ for 5 s) step the video on the first press with focus in the Laps, Coaching, Marks or
  Stats tables, instead of moving an invisible cell cursor. (#735)
- ↑ / ↓ in the Laps table move from the lap on screen: the best lap at load, a ⌘K, map or strip pick
  now carries the keyboard cursor with it. (#735)
- Library ▸ Update keeps your sort, selected row and scroll when it ends, and its hover stops saying
  "muted until" once nothing it could measure is left muted. (#733)
- Forget, Clear library or Restore during an Update stops it first: its line counts only the rows
  still there at the version it wrote, never a removed one as "could not be measured". (#733)
- A row whose file is now another recording says so in its own Ideal-cell hover, not "re-open".
  (#733)

## [0.28.0] — 2026-11-27

### Highlights

- **File ▸ Library… ▸ Update stops offering a row it cannot update**: a row whose file is now a
  different recording fails once, then is left out while the window stays open (#727)
- **That row is named in the line's hover with its reason**, like a recording not on this Mac, and
  is offered again if the files at its path change (#727)
- **Ideal laps un-mute one row at a time as Update writes them**, instead of all at once when the
  run ends (#727)
- **The lap-strip card can mark a ⚠ best lap** in the lap card's words, "⚠ GPS dropout — not
  counted in your bests"; File ▸ Export still offers the strip only with two clean laps (#729)
- **The public pages say what each picture is**: the demo's stills are called the demo's, and each
  real-footage still names its recording and the version it was captured at (#728)
- **The in-lap dropout rule stays in seconds**, measured and refused as a rule counted in fix
  periods (refused §43, #730)

### Fixed

- The lap-strip card's headline says "⚠ … — not counted in your bests" when its best lap is itself a
  ⚠ lap (every lap flagged), as the lap card does. (#729)
- Library ▸ Update no longer offers again a row whose file is now a different recording: its hover
  names it with that reason. Each row's Ideal cell un-mutes the moment its row is written. (#727)

## [0.27.0] — 2026-11-27

### Highlights

- **File ▸ Library… ▸ Update re-measures the ideal laps an older Pacer measured**, one recording
  at a time, only when you press it, and writes each row exactly as re-opening it would (#720)
- **The Update touches nothing else.** The open session, Open Recent and the files beside your
  videos are left alone; a recording not on this Mac is named and left as it is (#720)
- **It raises no PB card and names every change instead**: a best lap or trust tag that moved,
  a row it could not measure, and "your <track> best is now …" when a best moved (#720)
- **A low session says where its laps lost GPS**: at the line, inside the laps, or both, on the
  banner, DATA TRUST, the report and the burned stamp alike (#717)
- **A ⚠ best lap carries its ⚠ on the lap card**, with "not counted in your bests", and a muted
  ideal lap stays muted on the selected Library row (#718)
- **The report keeps each flag on one line**, and the lap-strip card names quicker ⚠ laps of
  each kind on a line of their own instead of one cut-short line (#721)

### Added

- File ▸ Library… offers "Update" when ideal laps were measured by an older Pacer: it re-measures
  those recordings one at a time in the background, as re-opening each would, and says what changed.
  (#720)

### Fixed

- The session report's Laps table keeps "gps-dropout" (and every flag) on one line. (#721)
- The lap-strip card names quicker ⚠ laps of different kinds on a line each, with each lap's own
  reason, instead of one "…GPS dropout or left the line (not co…" line cut short. (#721)
- File ▸ Library…: an ideal lap measured by an older Pacer stays muted on the selected row too.
  (#718)
- The lap card marks a best lap that is itself a ⚠ lap (every lap flagged) with its ⚠ and "not
  counted in your bests", as the lap table does. (#718)
- A session made low by GPS dropouts now says where they were: at the line, inside the laps, or
  both, instead of "missing at the line" for gaps inside the laps; the burned stamp says it too.
  (#717)
- DATA TRUST's Timing row reads as one sentence when the rejected share is clean but laps lost
  fixes. (#717)
- A dropout mark's hover no longer reads "GPS dropout — GPS dropout — …". (#717)
- The export ghost's refusal for a lap with a short hole at its line says its time is in doubt, not
  that its place on track is a guess. (#717)

## [0.26.0] — 2026-11-27

### Highlights

- **A missing GPS fix no longer moves your lap.** Beside a hole the trace is smoothed in time, so
  a lap timed across scattered missing fixes stays within 4.5 ms of its clean time (#715)
- **Recordings with no missing fix are timed exactly as before**, to the bit: only fixes beside a
  hole are smoothed differently (#715)
- **The dropout ⚠ at the line is kept for what the fit cannot close**: two or more fixes missing
  in a row within 3 fixes of a crossing, or the recording starting or stopping there (#715)
- **Scattered rejected fixes no longer make a session read low.** At 1, 2, 5 and 10 % rejected,
  0, 0, 1 and 27 % of laps wear the ⚠, where 37, 50, 78 and 99 % did (#715)
- **The GPS-quality guard band narrows from 1.4 s to 0.8 s** beyond the first and last crossing,
  measured where rejected fixes still move a lap (#715)
- **Library ideal laps measured by an older Pacer show muted** until the recording is re-opened;
  nothing is deleted, and best laps and PBs are unaffected (#715)
- **The demo's quickest C2 pass is lap 7 and its ideal lap 0.30 s under the best** (lap 11 and
  0.32 s before): lap 11's pass read quick only because a missing fix sat inside it (#715)

### Fixed

- A missing GPS fix near the start/finish line no longer moves the lap time: the trace is smoothed
  in time there, and the lap stays in the bests instead of wearing the dropout ⚠. (#715)
- Only a hole right at the line (two or more fixes in a row) or a recording that starts or stops
  there still flags the lap, so scattered rejected fixes no longer make a session read low. (#715)

## [0.25.0] — 2026-11-21

### Highlights

- **A missing GPS fix at the line is flagged.** A lap with a fix missing within the smoother's
  reach of its start/finish crossing wears the GPS-dropout ⚠ and is kept out of the bests; a lap
  that cut the track still reads "off the line" (#712, #714)
- **Most laps flagged means GPS quality low.** When more than half the laps wear that ⚠, the
  session says so and judges no PB, focus list or debrief on it (#712)
- **"GPS quality low" is judged inside your laps.** Fixes rejected on the out-lap or in-lap no
  longer withhold a PB; driving that lost its GPS outside the laps is named (#709)
- **Exports say "⚠ not counted".** A ⚠ lap's clip and compare carry the tag with a neutral Δ, the
  export dialogs name the reason, and the dialog's top line names the lap it renders (#708, #711)
- **laps.csv and the report name excluded laps.** Each goes in the CSV's trailer with its reason,
  and in the report as a muted row; each ⚠ lap is counted once, under its own reason (#704, #705)
- **9:16 exports stay clear of the apps' bands**: nothing in the top 8 % or bottom 18 % (#710)
- **Wording fixes.** A missing export folder says so, and the lap strip says a slow lap is
  "clipped at" its scale, not "cut at" it (#706, #707)

### Changed

- When most laps wear the GPS-dropout ⚠, the session reads "GPS quality low" and says why; no PB,
  focus list or debrief is judged on it, and its Library row is marked degraded. (#712)
- A 9:16 vertical export keeps every overlay clear of the top 8 % and bottom 18 % of the frame,
  where social apps put their own buttons and captions; landscape and square exports are unchanged.
  (#710)
- "GPS quality low" is judged on the fixes inside your laps, first to last crossing: a receiver
  still acquiring on the out-lap no longer withholds a session's PB, focus list and debrief. (#709)
- The status bar names rejected driving outside your laps when it alone would have read low. (#709)

### Fixed

- A lap that cut across the infield is flagged off the line again when most laps miss a GPS fix
  at the line; it was crowned best lap. Such a lap reads "left the line", not "GPS dropout". (#714)
- When every lap is ⚠, the best lap is never one off the line or timed across a missing chapter.
  (#714)
- One GPS fix missing at a start/finish line draws one dropout mark, not two. (#714)
- "GPS fixes rejected … outside your laps" still shows when most laps miss a fix at the line.
  (#714)
- A lap with a GPS fix missing just before or after its start/finish line now wears the dropout ⚠
  and stays out of the bests: the missing fix could move its time by tens of ms, unflagged. (#712)
- A ⚠ lap's clip and compare say "⚠ not counted", draw its Δ neutral (never a green "faster than
  best"), and its minimap draws the best lap's line; the export dialogs name the reason. (#711)
- The report's ⚠ column is headed "Not counted" (was "GPS"), with a key for the kinds present.
  (#711)
- The overlay export dialog's top line names the lap it will render: "Best lap 13 · 0:44.950" with
  Export set to Best lap, not the selected lap's time; All laps and Full session say so too. (#708)
- A video export whose folder was moved, renamed or unmounted before it rendered says so ("The
  folder you chose isn't there any more…") instead of "The encoder stopped partway through". (#707)
- The lap-strip card's legend says a slow lap's bar is "clipped at" the scale line, not "cut at" it:
  the same card marks a lap that cut the track, so a slow lap no longer reads as a cut one. (#706)
- laps.csv names each excluded lap in its trailer with its time, distance and why
  (`excluded-stopped`, `excluded-band`, `excluded-open`); the lap rows are still the valid laps.
  (#705)
- The report's Laps table shows an excluded lap as a muted row with its reason, in lap order. (#705)
- A lap timed across a missing chapter is no longer also counted as a GPS dropout in DATA TRUST and
  the report's summary: each ⚠ lap is counted once, under the reason it wears. (#704)
- The Lap Race card names a GPS-dropout lap it leaves out as "GPS dropout", not "no on-track match";
  which laps race is unchanged. (#704)

## [0.24.0] — 2026-11-21

A minor release: 13 pull requests, #689 to #696, #698 and #700 to #703. Its theme: recordings that
went wrong. A cut lap, a missing chapter, no GPS, a stop and a refused reference each say what
happened, and none of them decides a best lap it should not.

### Highlights

- **A lap that cut the track or crossed a missing chapter is kept out.** It stays listed with its
  time and a ⚠ giving its own reason, but is never best lap, PB or ideal, does not race in the Lap
  Race and counts in no Stats figure (#698, #700, #703)
- **A recording missing a chapter says so.** A missing first chapter is named and keeps its PB and
  Library row; a missing middle chapter decides no PB until that chapter is in the folder (#691)
- **A recording with no GPS says so.** The lap, chart and map panels say no lap can be timed, and
  the map's line tools are off instead of reporting edits that do nothing (#694)
- **A lap with a stop is explained by the stop.** A lap left out for a red flag or a pit visit says
  "the kart stopped during it", not "off the session median" (#695)
- **A refused reference says why in plain words.** No error names or file paths, a reference with
  no GPS says so, and a recording with no GPS offers no reference at all (#696, #701)
- **A wet session is drawn hollow** on the Library's "Best lap by session", and its hover says
  "Wet" with the session's start time (#690, #702)
- **Wording fixes.** The open session is "today" only on the day it was recorded, and in mph a
  Δapex is coloured only from 1.2 mph (#692, #693)

### Changed

- The Library's "Best lap by session" draws a session recorded as wet hollow, its hover says "Wet",
  and the chart title adds "○ wet" whenever one is plotted. (#690)

### Fixed

- A lap kept out of the bests (a cut across the infield, a lap across a missing chapter) no longer
  races in the Lap Race; the card and the export ghost say which reason left it out. (#703)
- The Stats page counts it in the LAPS tile's ⚠ and CORNERS BY LAP's "Not in the grid", and the
  Quickest passes "not counted" hover names each lap's own reason. (#703)
- Library ▸ Best lap by session: a wet point's hover names its start time as the Library row does
  ("2026-10-04 14:10 · best 0:47.600 · Wet"), so two wet heats on one day no longer read the same.
  (#702)
- On a recording with no GPS, Load reference recording…, Compare with your previous PB and the
  Library's Use as reference are off, saying there is nothing to compare a reference with. (#701)
- A lap timed across a missing middle chapter now wears ⚠ "timed across a missing chapter" and is
  kept out of the bests, instead of "left the line … by 59 m"; laps.csv flags it `chapter-gap`.
  (#700)
- A lap that cut across the infield is no longer the best lap, PB, Δbest reference, ideal-lap
  segment or the map's reference loop: it stays listed with its time, flagged ⚠ with why. (#698)
- A reference recording that fails to load is now refused in the same plain words as opening it,
  without error names or file paths, and one with no GPS says so instead of "different location".
  (#696)
- A lap left out because of a long stop (a red flag, a pit visit) now says "the kart stopped during
  it" instead of "off the session median"; which laps are left out is unchanged. (#695)
- A recording with no GPS now says so in the lap, chart and map panels ("no lap can be timed; the
  video still plays"), and the map's line tools are off instead of reporting edits that do nothing.
  (#694)
- The focus list, its offers and the debrief call the open session "today" only when it was recorded
  today; an older one is named by its day ("20 Sep"), an undated one "this session". (#693)
- In mph, Corners ▸ Lap N no longer colours a Δapex of +1.1 that may be under the speed chart's 1.09
  mph threshold: colour starts at 1.2 mph (1.8 km/h, as before), and the hover says so. (#692)
- A recording whose first chapter is not in the folder says where it starts ("This recording starts
  at chapter 2: …"); it keeps its PB, focus list and Library row, since every lap in it is real.
  (#691)
- A missing middle chapter says a lap timed across the gap is wrong, and its PB and focus list wait
  until that chapter is in the folder. (#691)

## [0.23.0] — 2026-11-21

A minor release: 9 pull requests, #679 to #687. Its theme: any session in the Library can be the
reference, picked and named by its day, and a race day's sessions are told apart and kept in order.

### Highlights

- **Any Library session can be your reference.** ⌘L, select a row, press "Use as reference": the Δ
  charts, the lap table and the map measure against that session's best lap (#686)
- **A reference is named by its day.** The chip, the legend, the Δ hovers and the compare pane read
  "2026-09-13 17:00 · best lap 0:45.046", not a file number (#686)
- **A race day's sessions are told apart.** Library rows, the welcome list and Open Recent print
  each session's start time after its date, and sort by it, newest first (#682)
- **A reference driven the other way round is refused.** The Library never greys a row for a reason
  the reference loader would not give, and the loader says why when it refuses one (#681, #687)
- **Apex-speed gaps are coloured only past GPS noise.** Corners ▸ Lap N colours a Δapex from
  1.75 km/h, the gate the speed chart shades from; a smaller one stays neutral (#684)
- **The PB card no longer lingers.** It goes when another recording starts loading, and so do the
  status line's short confirmations (#685)
- **Wording fixes.** Same-day focus verdicts count their sessions, a refused reference names the one
  it keeps, and a sector hover names its own step (#679, #683, #687)

### Added

- The Library's row menu leads with "Use as reference for the open session", and a "Use as
  reference" button repeats it; a row that can't be one is greyed with the loader's own reason.
  (#686)
- A loaded reference is named by its day and best lap ("2026-09-13 17:00 · best lap 0:45.046") on
  the reference chip, the chart legend, the Δ hovers and the compare pane, not by its file number.
  (#686)

### Changed

- Corners ▸ Lap N's Δapex is coloured only from 1.75 km/h, the gate the speed chart shades from;
  inside it the figure stays neutral, so a "0.0" is never green or red, and its hover says why.
  (#684)
- A race day's sessions are told apart: Library rows, the welcome list and Open Recent print each
  session's local start time after its date ("2026-11-15 16:00"). (#682)
- They also sort on date then start time, newest first, so one day's sessions no longer keep the
  order they were opened in and the welcome's five newest reach a later session of an earlier day.
  (#682)

### Fixed

- A reference pick refused while another reference is loaded says it keeps that one, not "the local
  best lap" (which it never was). (#687)
- "Compare vs reference recording" with none loaded points to Coaching ▸ Load reference recording…
  (it said File ▸) or a Library row's Use as reference. (#687)
- The personal-best card goes when another recording starts loading (or the session closes), instead
  of lingering for its 6 s over a different session; so do status-line confirmations. (#685)
- A focus verdict refused for want of a session record between sessions of one day names and counts
  them ("any of the 3 sessions on 13 Sep"); "Mark … dry" names each day once. (#683)
- A reference recording driven the other way round on the same track is refused with that reason,
  instead of being adopted and measuring every corner's Δ against a different corner. (#681)
- Quickest passes: a sector row's hovers name its step "the step for sector splits", not "the timing
  step", which the legend beside them gives as the corners' smaller figure. (#679)
- Stats SPLITS: the hover prints the ▼ floor as 0.30 s and says it only marks where a ▼ is drawn,
  not the step two splits read level within. (#679)
- "Inspect this number…" frees its panel when it is closed, instead of keeping every closed one.
  (#679)

## [0.22.0] — 2026-11-21

A minor release: 5 pull requests, #672 and #674 to #677. Its theme: sector times get the receiver
drift correction corner times already had, so two splits read level within 0.15 s instead of
0.30 s, and the ideal lap says in words that GPS noise lowers it too.

### Highlights

- **Sector times are de-drifted before they are timed.** Each lap's GPS drift comes off its trace
  before the sector lines are crossed: two splits read level within 0.15 s, not 0.30 s. Lap times
  do not move, and a lap's splits still add up to it (#675, #676)
- **A real sector gain is offered more often.** On synthetic race days "Compare with my typical
  pass" names a planted 0.15 s gain on 6 of 8 days, not 2; a few more offers land on passes
  truly within 0.03 s, and the docs say so (#676)
- **A lap that ran wide keeps honest sector times.** The drift fit trims a lap's wide stretches; a
  lap too far off its line is timed as measured, still counted, and its sector cells say so (#677)
- **The ideal lap says GPS noise lowers it too.** Its note on the Stats page, in the report and in
  laps.csv says part of its gap is timing luck, in words, with no figure (#674)
- **Two hovers read cleaner.** The Δref header hover states its bound once, and Coaching's Jump
  line names the typical pass's lap and time right beside it (#672)

### Changed

- A lap too far off the line for its GPS drift to be taken off says so on its sector times: in the
  Stats page's SPLITS grid, the lap table and a Quickest passes sector row it leads. (#677)
- Sector splits take each lap's GPS receiver drift off before they are timed, as corner times do,
  and their step was re-measured: two splits are now level within 0.15 s, not 0.30 s. Lap times do
  not move. (#675, #676)
- The ideal lap's note (Stats, report, laps.csv) now says GPS noise lowers the ideal too: part of
  its gap is timing luck, not time to find, by an amount no single recording can measure. (#674)

### Fixed

- The Δref header hover states its bound once: the 0.07 s colour step, and that from GPS alone a
  lap's corner time and another recording's can differ by up to 0.06 s at the cleanest noise. (#672)
- Coaching's Jump status line puts the typical pass's lap and time beside "your typical pass", not
  after the luck clause, in a shorter sentence. (#672)

## [0.21.0] — 2026-11-21

A minor release: 9 pull requests, #659, #661 and #663 to #670. Its theme: every "level" in the app
is read at one reference, the cleanest recording measured, and says what that covers; and the
quickest of many passes is allowed its share of luck.

### Highlights

- **The Library agrees with the debrief.** A best lap within 0.07 s of your PB reads "level with
  your PB", not a new PB; the chart is titled "Best lap by session" and rings the PBs (#664, #666)
- **Corner gaps inside the timing step stay neutral.** Corners ▸ Lap N no longer paints a Δbest or
  Δref under 0.07 s green or red; the figure is still printed (#665)
- **The first export click opens at once.** File ▸ Export overlay video… no longer freezes the
  window for about half a second the first time; the hint says while it measures the encoder (#663)
- **Opening a session skips work it never uses.** A session without long GPS gaps no longer spends
  ~0.2 s fitting a reference line for its map; one with a gap draws as before (#659)
- **One reference for every step, said where you read "level".** Each step is measured at the
  cleanest recording's noise; the hover says how far a noisier recording can differ (#669, #667)
- **Stars and typical-pass offers allow for luck.** The quickest of 14 passes reads about 0.02 s
  quick by chance alone, so a ★ or an offer must clear the step plus that, and says so (#670)

### Changed

- Quickest passes: a ★ and "Compare with my typical pass" on a quickest row now also allow for luck:
  the quickest of 14 passes reads about 0.02 s quick by chance alone, and the hover says so. (#670)
- The hover on "level" (Corners Δ header, Quickest passes, a focus line) says how far that figure
  can differ from GPS noise alone, inside 0.07 s on the cleanest recording, more on noisier ones.
  (#669)

### Fixed

- Focus list: a corner level with its baseline day (under 0.07 s) prints both times with digits
  enough that their printed gap never reaches the 0.07 s it is said to be under. (#667)
- The Library's chart is titled "Best lap by session", which is what it draws (it said "PB
  progression" over slower days too); the sessions that set a PB are ringed. (#666)
- Corners ▸ Lap N: a Δbest or Δref within timing precision (under 0.07 s) is no longer painted green
  or red; the figure stays, in the neutral colour, as the Laps table and the corner cards read it.
  (#665)
- The Library's summary line no longer counts a best lap within timing precision of your PB as a new
  PB: it reads "level with your PB", as the debrief does for the same session. (#664)
- The first Export overlay video… of a session opens at once instead of freezing the window about
  half a second: the hint says it is measuring the encoder until it knows which one renders. (#663)
- Opening a session without long GPS gaps no longer spends ~0.2 s fitting a reference line it never
  uses (the demo has none); a session with a gap draws its map exactly as before. (#659)

## [0.20.1] — 2026-11-20

A patch release: 1 pull request, #660. A recording opened while an export was starting ffmpeg could
fail to finish loading, and the app then waited on it at quit; that can no longer happen.

### Highlights

- **A load can no longer hang beside an export.** numpy's maths now runs on one thread, so a new
  process can never strand it; on the demo, loads and lap switches take the same time (#660)

### Fixed

- A load or a calculation can no longer freeze for good when an export starts ffmpeg at the same
  moment: numpy's maths now runs on one thread, which a new process can never strand. (#660)

## [0.20.0] — 2026-11-20

A minor release: 6 pull requests, #647, #648 and #650 to #653, Wave 15 of the campaign. Its theme:
every exported frame shows the footage at the instant its overlay is drawn for, and the loose ends
of 0.19.0 are tied.

### Highlights

- **Every exported frame is the right frame.** Each frame of every video export is now the source
  frame showing at its overlay's instant; a 59.94 fps synthetic source exported at 30 fps used to
  run one source frame (17 ms) ahead on nearly every frame (#647)
- **No repeated first frame, no lag across a seam.** A clip no longer opens on the same picture
  twice, and a clip across a chapter seam no longer runs one frame behind its telemetry (#647)
- **The Coaching compare's held gap is a measurement.** After the exit a Coaching row's Compare
  holds the gap as timed, uncoloured, as "Compare with my typical pass" does (#653)
- **The highlighted row is the pass you compare.** A ⌘K compare highlights its row in Quickest
  passes, even after the arrow keys had moved the highlight (#651)
- **Quickest passes stays smooth on long sessions.** Each Every lap strip is laid out once per
  size: on a 70-lap synthetic session a full repaint went from 77 to 12 ms, same pixels (#648)
- **Every export gives its window back.** The progress window is freed when an export ends (#650),
  and a double-click on the video while comparing says why it cannot fill the screen (#652)

### Changed

- A Coaching row's Compare holds the gap after the corner's exit as timed, uncoloured, as "Compare
  with my typical pass" does: the best lap's pass is partly a lucky one. Its hover says so. (#653)

### Fixed

- A double-click on the video while comparing two laps now says why the video cannot fill the
  screen, as F does, instead of doing nothing. (#652)
- Corners ▸ Quickest passes: while a pass is compared with your typical pass, its row is the one
  highlighted, also when the compare came from ⌘K after the arrow keys had moved the highlight.
  (#651)
- Each video export's progress window is freed once it ends: it used to stay behind, hidden, one
  more per export for the rest of the session. (#650)
- Corners ▸ Quickest passes stays smooth on long sessions: each Every-lap strip is laid out once per
  size, not on every repaint (70-lap synthetic: 77 → 12 ms a repaint), same pixels. (#648)
- Every exported frame now shows the footage at the instant its overlay is drawn for: a clip no
  longer opens on a repeated frame or runs a frame (17-33 ms) ahead of its telemetry. (#647)
- Across a chapter seam, an export's picture and sound no longer start 21 ms early on a recording
  whose chapters report their audio priming as their start. (#647)

## [0.19.0] — 2026-11-20

A minor release: 6 pull requests, #639 and #641 to #645, Wave 14 of the campaign. Its theme: a
sector pass does everything a corner pass does, and a compare at one pass exports as that pass.

### Highlights

- **Export a sector's pass.** Right-click a sector row ▸ "Export this pass…" renders its clip with
  "LAP 2   S4" on the plate and the split from the last line on, "· 11.12 s" on the demo (#642)
- **Compare a sector with your typical pass.** With "Add sector" clicked three times on the demo,
  S1's quickest, lap 13 (11.20), plays beside the typical lap 5 (11.75): 0.55 s quicker (#641)
- **Export the pass you are comparing.** Export comparison video opens on "This pass — S1, lap 13
  against lap 5": both pass clips side by side, the shorter one holding its last frame (#645)
- **The held gap is a measurement, not a verdict.** After the exit the compare holds the two
  passes' gap as timed, with no colour or arrow: the quickest of many passes is partly luck (#643)
- **Every sector row in reach.** A scrollbar beside the ▶ buttons appears when the rows run past
  the panel, so the last sector is one scroll away and no ▶ is cut (#639)
- **A no-laps map shows its track.** The "No complete laps" card sits beside the trace instead of
  over it; on synthetic sessions it used to hide 48 to 57 % of the trace (#644)

### Added

- Export comparison video opens on "This pass" for a compare started at a corner or sector: both
  pass clips side by side as played, the gap blank, live, then held; "Both whole laps" stays. (#645)
- "Export this pass…" and ⌘K export a sector row's pass as a clip, like a corner's: 2 s before its
  first line to 1 s after its last, with "LAP 13   S2 · 5.93 s" from the last line on. (#642)
- "Compare with my typical pass" works on a sector row of Quickest passes, where the typical split
  is 0.30 s or more slower; elsewhere the item says the two are level within 0.30 s. (#641)

### Changed

- "Compare with my typical pass" holds the gap after the exit as timed, neutral (no colour or
  arrow), and says so; a refused row says "within 0.07 s of your typical pass as timed". (#643)
- In a compare at a corner, the pane Δ badges are neutral, without ▲/▼, inside 0.07 s, as the seam's
  big Δ already was. (#641)

### Fixed

- With no complete lap, the map's "No complete laps" card sits beside the track instead of over it:
  the trace and the start/finish line it tells you to drag stay clear, and the line stays on screen.
  (#644)
- Corners ▸ Quickest passes shows a scrollbar beside the ▶ buttons when its sector rows run past the
  panel, so the last sector is visibly one scroll away; the Every lap strip keeps its width. (#639)

## [0.18.0] — 2026-11-20

A minor release: 10 pull requests, #629 to #636, #638 and #640, Wave 13 of the campaign. Its
theme: the driver's own sectors join the pass family, and a session that is not the demo reads
true.

### Highlights

- **The File menu's export works again.** File ▸ Export overlay video… and its ⌘K row open the
  export options again; both had crashed since 0.17.0 (#638)
- **Your own sectors in Quickest passes.** Draw sector lines on the map and S1, S2… list under the
  corners: the quickest split, its lap and the laps level with it within 0.30 s, twice a split's
  noise. A sector row plays, loops, slows and walks (⌥← / ⌥→) like a corner row (#631)
- **A refusal says why.** C and G on a disabled button, F while comparing, ⌥→ on a session too
  short for corner times and a sector's export or compare put the reason on the status line (#635,
  #640)
- **No Stats claim from nothing.** No empty IDEAL LAP table, no STRAIGHTS slow exit the timing step
  cannot tell from level, no COASTING place too small to list, "—" for one lap's spreads (#634)
- **A short session reads true.** A clean GPS trace that crosses the start/finish line only once
  says so on every no-laps panel; Coaching's too-few-laps note no longer says to reload (#636)
- **Status lines end with their state.** Leaving a pass or a compare at a corner takes its line
  down at once; a walk from Quickest passes ends on "C7 is the last corner" on the demo (#629)
- **Nothing piles up.** ⌘K, the Library, the saved-tracks manager and the right-click menus free
  themselves when closed: on the demo each Library open used to leave 113 widgets behind (#633)
- **Measured and refused: early or late apex, and the line at the apex.** On the demo the apex rule
  fires once, at C7, a constant-radius arc with no minimum to place (#630)

### Added

- Quickest passes lists your own sectors (S1, S2…) below the corners when you draw sector lines: the
  quickest split, its lap and the laps level with it (within 0.30 s, twice a split's noise). (#631)
- A sector pass zooms, loops, plays slow and walks (⌥←/⌥→ step the sectors) like a corner pass; its
  export and compare say "not for sectors yet". (#631)

### Fixed

- File ▸ Export overlay video… and its ⌘K command open the export options again (broken since
  0.17.0). (#638)
- F and ⌘K "Make the video fill the screen" while comparing two laps now say why they do nothing
  on the status line, as C and G already do, instead of staying silent. (#640)
- A clean GPS trace that crosses the start/finish line only once now says so on every no-laps panel,
  instead of guessing that the GPS did not lock or the recording is too short. (#636)
- Coaching's "Start with …" tie reads "at +0.01 s each" when its two ends round to the same figure.
  (#636)
- Coaching's too-few-laps message no longer says to reload: the remedy is more laps next session.
  (#636)
- ⌥→ / ⌥← on a session too short for corner times says why no pass plays, instead of claiming "the
  last one with a pass"; with no complete lap it says so, not "No corners on this track yet". (#635)
- C and G on a disabled Compare or g-meter button put the button's reason on the status line instead
  of doing nothing and saying nothing. (#635)
- Stats ▸ IDEAL LAP no longer shows an empty table over "These 0 segments hold 0.00 s": when no
  segment reaches 0.05 s, one sentence says the gap is spread under that in every segment. (#634)
- Stats ▸ STRAIGHTS no longer names a "slow exit costing the most" whose extra time down the
  straight the timing step cannot tell from level. (#634)
- Stats ▸ COASTING no longer names a place its own heading counted as too small to list. (#634)
- With one lap, BRAKING's Span m and STRAIGHTS' Exit Δ print "—" instead of a spread of 0.0. (#634)
- ⌘K, the Library, the saved-tracks manager and the right-click inspect menus free themselves when
  closed, instead of each open leaving its whole window behind until you quit. (#633)
- Leaving a played pass (Esc, a lap pick, C, a Lap race, a Jump, a reload) takes its status line
  ("Esc: whole lap · ⌘K: export this pass") down at once instead of 6 s later. (#629)
- A corner walk (⌥→) from a Quickest passes row ends on "C7 is the last corner", not on a lap.
  (#629)
- Esc leaves a Coaching row's Compare as it leaves "compare with my typical pass" (C still does).
  (#629)
- A slow lap narrower than its ▼ on the video's lap ruler shows as a small tick instead of nothing.
  (#629)
- The map key folds to its title while a pass is zoomed and comes back as you left it. (#629)
- A Quickest strip's hover on a tie says what is true of each lap: the named one, or level with it.
  (#629)

## [0.17.0] — 2026-11-20

A minor release: 12 pull requests from #616 to #627, Wave 12 of the campaign, built to the
owner's request of 19 November to research and build the next features on his own authority,
with the design left to us. Its theme: every number that names a moment plays it.

### Highlights

- **Every corner time plays its pass.** A Corners lap row, a Stats CORNERS BY LAP cell and the
  Laps table's "▼ C5" cue play that lap's pass, not the lap's start: on the demo the cue plays lap
  6 through C5 (6.45). Right-click a pass to play, export or compare it (#624)
- **A played pass zooms onto its corner.** The charts frame the corner as a third of their width
  and the map frames that stretch of track; one Esc brings back the whole lap (#618)
- **Loop it, slow it, walk on.** While a pass plays, L loops it and Slow plays it at 0.25×; both
  stay on for the next pass you pick. ⌥← / ⌥→ step to the previous / next corner, one pass per
  press, even held (#621, #624)
- **This pass beside your typical pass.** On the demo, lap 13's C3 (2.32) beside the typical lap 1
  (2.40): "0.08 s quicker through C3". The seam shows no number before the corner and holds
  −0.08 s after it; offered at the 4 of 7 demo corners where the two are not level (#626)
- **Every lap at a glance.** Each Quickest passes row draws every lap's time through the corner,
  the 0.07 s level band at its true width: the demo's C1 shows two clusters, C5 one lone quickest
  dot (#627)
- **Export one corner pass.** "Export this pass…" opens the overlay export on that pass; the clip
  runs from the lead-in to 1 s after the exit and names its corner time, with no lap clock (#619)
- **Numbers in fullscreen.** With the video filling the screen (F), a readout shows the lap, its
  clock, Δ, speed and the pass playing; I hides it. The lap ruler marks the best lap ★ and the
  slow laps ▼ (#625)
- **Pictures first.** The debrief opens on the best lap's card, and the session report's track
  map now starts 1,115 px down at 1100 px wide instead of 4,777, its Stats in two columns (#616,
  #622)

### Added

- Quickest passes: each row draws every lap's time through the corner as a dot, the level band at
  its true width and the typical pass dashed; the lap a click plays is ringed. Hover a dot for it.
  (#627)
- Compare a pass with your typical pass through the same corner (right-click a pass, or ⌘K): both
  panes from the lead-in, zoomed; offered where the two are not level within the timing step. (#626)
- A compare at a corner names its pair on the seam and counts Δ through the corner only, holding the
  corner's gap after the exit; Jump says how the best lap's pass stands. (#626)
- With the video filling the screen (F), a live readout sits over it: lap, lap clock, Δ and speed as
  the hero shows them, and the corner pass playing. I hides it. (#625)
- The video's lap ruler marks the best lap ★ and the slow laps ▼, as the Laps table does; hover a
  lap for its number and time. (#625)
- A Corners lap row, a Stats CORNERS BY LAP cell and the Laps table's "▼ C5" cue play that lap's
  pass through the corner, zoomed; a pass not matched on track says why instead. (#624)
- ⌥← / ⌥→ walk the corners, one pass per press (held, still one); right-click a pass to play or
  export it. A ⌘- or ⇧-click selects as before and plays nothing. (#624)
- While a Quickest passes row plays, the video bar shows Loop (L) and Slow (0.25×): the pass replays
  from its lead-in, slower; its row says "looping". (#621)
- Both stay on for the next row you pick; Esc, a seek, lap pick, Compare or Lap race turns them off
  and gives back your speed. (#621)
- Export one corner pass as a clip, the one Quickest passes plays (lead-in to 1 s after the exit):
  ⌘K "Export the C3 pass — lap 13…" (the status line says so), or the export dialog's "This pass"
  (#619)
- A pass clip names its lap and corner, and from the exit the corner time ("C3 · 2.32 s"); it shows
  no lap clock, no lap Δ and no ghost, and its corner cards keep to that corner (#619)

### Changed

- The session report shows its track map and chart right after the lap card and COACHING, then the
  Stats groups, in two columns on a wide screen; printed, no group or figure splits across pages.
  (#622)
- A pass played from Corners ▸ Quickest passes zooms the speed and Δ charts onto its corner and the
  map onto that stretch of track; leaving the pass, a lap pick or Esc shows the whole lap again.
  (#618)
- The big Δ readout over the charts stays neutral, without ▲/▼, while the printed gap is under the
  0.07 s timing step, like the compare seam and the exports; the speed beside it is now secondary.
  (#617)
- The first-open debrief leads with its picture: the best lap's time and speed-coloured track sit at
  the top of the page, above the headline, the lead, the focus list and the ranked corners. (#616)

### Fixed

- Stats: every section heading sits the same gap under the block above it; SPEED · G, DRIVING and
  the sections after a table no longer sit flush under the previous section's note. (#623)
- The overlay export dialog says it is measuring the footage instead of quoting a guessed size that
  later changed, and its rows no longer shift when the measured size arrives. (#623)
- The export dialog stops measuring a recording ffprobe cannot answer within 30 s, and shows its
  estimate instead of "Measuring…" for as long as it stays open. (#623)
- Shortcuts card: key caps sit on their description's baseline, "," and "." read Comma and Period,
  and the card opens with whole rows rather than one cut through at its foot. (#623)
- Library: sessions on the same day no longer stack on one line in the PB chart; a day's heats
  spread across it in the order driven, and the date axis ticks whole days, never hours. (#620)
- Library: on a race day the progress line beside the PB chart ("improving", "off your PB") reads
  the heats in the order they were driven, as the chart does. (#620)

## [0.16.0] — 2026-11-19

A minor release: one pull request, #614, Wave 11 of the campaign, built to the owner's request of
18-19 November: your quickest time through each corner, the lap it was on, and that moment in the
video one click away. The design was his to delegate, and he did.

### Highlights

- **Your quickest pass through each corner, in one list.** Corners ▸ Quickest passes: per corner
  the quickest time, its lap and how many laps are level with it. On the demo, C3 reads 2.32 on
  lap 13 with "5 more laps"; the times are Stats ▸ CORNERS Best, nothing new computed (#614)
- **One click plays it, then stops.** A row, its ▶ or Return seeks to 2 s before the corner, or
  the previous corner's exit if later (1.3-1.8 s at the demo's C2, C4, C7), plays, and pauses 1 s
  after the exit. The map rings the corner and the charts show that lap (#614)
- **A tie is told as a tie.** At six corners of seven on the demo the quickest is level within
  0.07 s with 5 to 10 other laps: no ★, and its hover says why. Only C5 stands clear, "3.52 ★" on
  lap 10, "none · next +0.071"; no ★ while lap timing is provisional (#614)
- **Click again for the next level lap.** C3 again plays lap 7, and the row reads "playing lap 7
  (2.35) · 2 of 6" while it plays, so the lap on screen always shows its own time (#614)
- **From the keyboard too.** ↑/↓ and Return in the list, key 2 back onto it, and ⌘K's "Quickest
  C3 — lap 13", which plays the lap it names every time (#614)

### Added

- Corners tab: a "Quickest passes" view beside "Lap N" — per corner your quickest time, its lap and
  how many laps are level with it (the demo's C5: 3.52 ★ on lap 10, the next +0.071 s). (#614)
- Click a row (or ▶, or Return) to play that pass: 2 s before the corner to 1 s after it, then it
  pauses. Click the same row again for the next level lap; ⌘K lists "Quickest C3 — lap 13". (#614)

## [0.15.0] — 2026-11-18

A minor release: 7 pull requests from #606 to #612, Wave 10 of the campaign, built to three designs
and two rulings the owner gave on 18 November: a welcome screen, Jump and Compare on the docked
Coaching tab, a level gap drawn level in exports, and a track driven both ways kept as two records.

### Highlights

- **Jump and Compare at the size you use.** On the docked Coaching tab, at 1280×800 and 1440×900,
  "Jump to C1" and "Compare C1" sit beside the focus list's chip; pick C2 and they read C2; Return
  in the table jumps. On the demo, Compare puts lap 4's typical pass beside lap 13's, +0.36 s (#609)
- **A welcome that says what Pacer is.** "Lap times, corners and coaching from your GoPro's GPS.",
  the demo first with its 11 MB download named; once the Library has sessions, the five newest,
  each one click from reopening, a moved file greyed and named (#610; rows checked on test rows)
- **The theme counts what the headline sums.** On the demo, "Apex speed is the common thread — 84%
  of that time is in C1" under "0.43 s across your top 3 corners", the same on the debrief, the
  Coaching page and the exported report (#607)
- **Both ways round are two records.** The demo's circuit driven in reverse is "First session
  logged at Synthetic demo circuit this way round: best lap 0:45.105", not 0.18 s off a clockwise
  lap; the Library names each row's way and charts each way's own PB (#608; synthetic sessions)
- **The focus list knows a reversed track.** Corners stored clockwise and re-measured on the track
  driven the other way read "can't say: today's laps run the other way round — a different layout
  of the track?", never faster or slower (#606; synthetic sessions)
- **No colour for a gap the timing cannot see.** A Classic export draws a Δ under 0.07 s in white,
  as Broadcast does: 716 of the 1,359 frames of the demo's lap 7. The best lap and Broadcast export
  as in 0.14.0; the compare export's Δ follows, with no ▲/▼ under the step (#611)

### Added

- Coaching: at the tab's normal docked size, "Jump to C1" and "Compare C1" sit beside the focus
  list's chip, for the row you picked (else the top one); Return in the table jumps too. (#609)

### Changed

- Exported video: a Δ under the 0.07 s timing step is drawn white, as Broadcast already does. New
  Classic exports of a lap that is not your best look different there: "Δ +0.03" is no longer red.
  (#611)
- Compare video export: its Δ follows the same rule, with no ▲/▼ under the step; the number and its
  sign still print. (#611)
- The welcome screen says what Pacer does and leads with the demo, labelled with its 11 MB download
  until the demo is on your Mac, and says the demo is generated, not filmed. (#610)
- Once the Library has sessions, the welcome lists the five newest — one click reopens one; a moved
  file is greyed and named, a provisional best keeps its mark — with Library… and the demo below.
  (#610)
- Coaching's theme counts the corners its headline sums: the demo reads "84% of that time is in C1"
  under "0.43 s across your top 3 corners", and the theme never names a corner off that shortlist.
  (#607)
- With more ranked corners listed below, the theme says "All of the time in your top 3 corners …",
  not "the time on offer"; "Start with" no longer names a tied corner that prints +0.00 s. (#607)

### Fixed

- A personal best is no longer compared with a session known to have run the track the other way
  round; a recording logged by an earlier version learns its direction when it is opened again.
  (#608)
- The Library names each row's way round on a track driven both ways, and charts its PB line, its
  summary and its like-for-like line from the selected row's way only. (#608)
- Focus list: a track driven the other way round is "can't say: today's laps run the other way
  round" for every corner; it read "0.99 s faster" where a reversed corner turned the stored way.
  (#606)
- Focus list: a stored corner that today's detection drops says "no corner was picked out there
  today — a different layout?", not that the layout changed. (#606)
- Focus list: the debrief no longer tops up a list set on the track driven the other way round.
  (#606)

## [0.14.0] — 2026-11-17

A minor release: 5 pull requests from #599 to #603, Wave 9 of the campaign, after discovery round 5
looked at race day and at a visitor's first minute: the focus list measures what it stored and
claims only what it can, and a row's loss and the Lap race are each one click away.

### Highlights

- **The focus list measures what it stored.** A corner whose stored stretch ends on one of today's
  corner boundaries read "can't say: 0 clean laps through it today"; at the demo's circuit C1 now
  reads "0.36 s faster than 1 Jun (3.38 → 3.02 s, 14 → 14 laps)" (#599)
- **Its verdict claims only what it can.** A layout that turns the other way is "can't say: … a
  different layout?"; corners under 0.07 s apart are "no change you can act on: under 0.07 s
  apart, within timing precision", their medians to the millisecond (#602)
- **Compare shows a row's loss at the corner.** Each ranked Coaching row has a Compare: on the demo,
  C1's typical pass (lap 4, 3.39 s) beside the best lap's (lap 13, 3.02 s), both videos at the
  corner's entry, the charts framed on it, the status line carrying the row's +0.36 s (#601)
- **A Lap race button you can see.** The map toolbar has one, the same command as View ▸ Lap
  race and R: ticked while a race runs, greyed with its reason when one can't (#603)
- **Three figures said at the timing step.** No "— most of it on …" tail on a third under 0.07 s;
  the theme's share is its printed cells' ratio (the demo: 78 %, was 79 %); a best rolling lap
  within 0.07 s of the best lap is "best rolling · level", in the app and the report (#600)

### Added

- Map: a "Lap race" button on the map toolbar, the same command as View ▸ Lap race and R: ticked
  while a race runs, greyed with the menu's reason when it can't, set aside when the bar is narrow.
  (#603)
- Coaching: each ranked row has a Compare that puts the corner's typical pass beside your best
  lap's, both videos at the corner's entry, the charts framed on it (C is unchanged). (#601)

### Changed

- Coaching: a row no longer ends "— most of it on the apex" when the third it names is under the
  0.07 s timing step; at or over the step the tail is unchanged. (#600)
- Coaching: the theme's percentages are the ratio of the printed cells (the demo: 78 %, from +0.36
  of +0.46 s, where it read 79 %); which theme, cause and corners it names is unchanged. (#600)
- Stats ▸ PACE: a best rolling lap within the timing step of the best lap is captioned "best rolling
  · level", on the page and in the exported report; its hover says why. (#600)

### Fixed

- Focus list: a corner that turns the other way today (another layout of the track) is "can't say",
  not a verdict between two different corners; the headline says the layout looks different. (#602)
- Focus list: corners under 0.07 s apart are "no change you can act on … within timing precision",
  never "0.03 s faster", so a verdict reads the same compared in either direction. (#602)
- Focus list: a corner whose stored stretch ends on one of today's corner boundaries is re-measured
  on every clean lap instead of "can't say: 0 clean laps through it today". (#599)

## [0.13.1] — 2026-11-17

A patch release: 4 pull requests from #594 to #597, Waves 7 and 8 of the campaign: every surface
says only what its page shows, with no 0.00 printed as a measurement, no phase tail on a level
corner, a share that names its base, and the report's Laps table at the app's precision.

### Highlights

- **The report's edge states say only what is measured.** When no corner ranks, the lap card
  prints Coaching's headline, not "Drive a few more clean laps"; a one-lap report no longer says its
  ideal lap is 0.00 s under the best, and its map key loses a caret a picture can't use (#594)
- **Coaching says only what the page shows.** A corner whose passes are level no longer ends "—
  most of it on the apex" (the demo's C7), and the "How to find it" hover no longer promises a
  retired brake-point line; the debrief has its own (#595)
- **The theme names its base.** Under "0.43 s across your top 3 corners" the demo now reads "79%
  of the time your 4 ranked corners lose is in C1", not "79% of that time" (#595)
- **The report's Laps table reads like the app.** Lap 2 on the demo: 960 m, 93.1 km/h, C1 3.41 s
  at 47.2, as the Laps and Corners tabs print them, in km/h or mph; laps.csv is unchanged (#596)
- **Lap times carry the minute.** A lap of 59.9996 s prints 1:00.000, not 0:60.000, in the Laps
  table, the report, the lap card and the exported overlay's clock (#597)

### Fixed

- Times: a time just under a minute boundary carries the minute — 59.9996 s prints 1:00.000, not
  0:60.000 — in the Laps table, report, share card, exported overlay clock and compare captions.
  (#597)
- Session report: the Laps table prints the app's precision — 960 m, 93.1 km/h, C1 3.41 s at 47.2 —
  not laps.csv's 960.427 / 93.089 / 3.407 / 47.196; a missing number is a dash, as in Stats. (#596)
- Coaching: a corner whose passes are level no longer ends "— most of it on the apex", a part
  smaller than the 0.07 s step the same sentence calls level (debrief, page, report, lap card).
  (#595)
- Coaching: the "How to find it" hover names the measured braking-direction line under ranked rows,
  not the retired estimated brake-point line; on the debrief, which has none, it names neither.
  (#595)
- Coaching: the theme's percentages name their base when it is not the headline's top corners: "79%
  of the time your 4 ranked corners lose is in C1" under "0.43 s across your top 3 corners". (#595)
- Lap card: with corners listed but none ranked it prints the Coaching headline, not "Drive a few
  more clean laps"; that line is kept for too few clean laps, the one state it is true of. (#594)
- CORNERS (Stats, report): no "ideal lap is 0.00 s under your best" when one lap won every segment
  (always so with one lap); Med loss under two passes is a dash, not "+0.00" or a 0.00 s sum. (#594)
- Report map: the map key keeps its title without the collapse caret, a control a picture can't use;
  the live map's key is unchanged. (#594)

## [0.13.0] — 2026-11-17

The report release: 4 pull requests from #589 to #592, Wave 6 of the campaign to make the app
cooler and still true: the session report opens the way the app does, its chart and map no longer
depend on the window, and the lap card says what its opportunity is measured against.

### Highlights

- **The report opens on the answer.** File ▸ Export ▸ Session report (HTML) opens like the debrief:
  the lap card beside COACHING, with its headline, "Start with C1" and every row in the Coaching
  page's words, before the Stats groups (#592)
- **No more empty pictures.** In 0.12.0 a report exported while the first-open debrief was up came
  out with empty chart and map images. Both are now drawn on their own, the best lap against the
  ideal and the whole track by speed, identical whatever the window shows (#591)
- **Two gaps, told apart.** The lap card says what its opportunity measures, "typical pass vs your
  best lap's" (C1 +0.36 s on the demo, under a +0.32 s ideal-lap gap); the report says why the two
  differ (#589, #592)
- **The report speaks the app's words.** Its Laps table carries the app's headers ("Time (s)", "C1"
  over time and apex), with no sideways scroll at 1100 px; on provisional timing it names the best
  lap by its time (#591)
- **No "+0.00 s" opportunity.** When no corner's loss survives rounding, the lap card shows none,
  as the Coaching page does (#590)
- **One key column.** The keyboard-shortcuts card (F1 or ?) lines every description up on one
  column and is wider; each drag or click row names its gesture in the description (#589)

### Changed

- The session report opens like the debrief: the lap card beside a COACHING section (headline,
  "Start with …", every row and reason, in the Coaching page's words), before the Stats groups.
  (#592)
- No lap card on provisional timing, as in the app; with too few laps COACHING says why, as the
  Coaching page does. Its CORNERS note now ties COACHING, the ideal lap and Med loss together.
  (#592)
- The keyboard-shortcuts card lines every description up on one column; its drag and double-click
  rows name the gesture in the description ("Drag the chart cursor: …"), and the card is wider.
  (#589)

### Fixed

- Coaching's headline hover counts the corners the headline sums ("top 2", "your worst corner", or
  no total when none is ranked) instead of always "your top 3 corners". (#592)
- Report chart: the chart Pacer opens on (best lap vs ideal, else the two fastest), captioned, with
  no key hint or cursor, whatever laps were up; a one-lap session gets no flat Δ chart. (#591)
- Report Laps table: the app's headers ("Time (s)", "C1" over time and apex) instead of CSV names;
  no sideways scroll at 1100 px and no header broken mid-word on paper. (#591)
- Report map and chart exported from the first-open debrief are no longer empty, and the map is the
  best lap by speed, whole track framed, whatever the window shows (race, zoom, compare). (#591)
- On provisional timing the report's figures name the best lap by its time, not its number. (#591)
- The lap card no longer shows a "+0.00 s" opportunity when every ranked corner's loss rounds to
  zero; like the Coaching page, it then shows no opportunity. (#590)
- The lap card's biggest opportunity names its baseline, "typical pass vs your best lap's", so it no
  longer reads as a part of the "vs your ideal lap" gap above it (on the demo it was the larger).
  (#589)

## [0.12.0] — 2026-11-16

The one-story release: 13 pull requests from #574 to #587, Wave 5 of the campaign to make the app
cooler and still true: the session report tells the Stats page's story in the app's own colours, a
consistency mark one unusual lap cannot earn, a slow-lap finder, and a Lap race that can follow.

### Highlights

- **The session report tells the Stats page's story.** File ▸ Export ▸ Session report (HTML) is
  drawn in the app's dark colours and prints on white; it carries MOMENTS, CORNERS with ◆, the
  slow-lap notes and the lap strip, in the Stats page's order and words (#581)
- **A consistency mark one lap cannot earn.** Stats ▸ CORNERS marks with ◆ the corners where your
  passes vary most and cost most, ranked by middle half × median loss. On the demo C1 and C5 carry
  it; C6, whose σ is one lap's, no longer does, and its hover says so (#574)
- **Find the slow laps.** A Laps footer counts them, "1 slow lap marked ▼" on the demo, and
  "next ›" scrolls to and outlines each without selecting it, so a comparison stays put; ↑/↓
  takes the outline off (#582, #586)
- **Follow the race.** In the Lap race, ⇧R (or the card's crosshair) zooms the map onto the pack
  and moves with it, with a scale bar. Off by default, and remembered once you choose (#576)
- **Broadcast reads over anything.** The Δ bar's scale, the honesty stamp and the g readout sit on
  plates, and the minimap's corner labels carry a heavier outline. Classic is unchanged (#585)
- **One number per corner pass.** Lap 6 at C6 reads +0.82 s in the Laps table, Stats and the
  report alike (Stats said +0.83 s); CORNERS' Med loss is its printed cells' difference (#586)
- **Level passes, said plainly.** Coaching no longer names consistency as the reason at a corner
  whose passes are level with each other within 0.07 s; the ranking and the focus corners are
  unchanged (#587)
- **Measured, then refused.** "N of M slow laps at one corner", and splitting a long corner in
  two, each re-run on the demo by one probe; §29's figures were corrected (#579, #580)

### Added

- A Laps table footer counts the slow laps marked ▼, and "next ›" scrolls to and outlines each in
  turn without selecting it, so the charts, the video and a comparison stay as they are. (#582)
- The Lap race can follow the field: the map zooms in on the pack and moves with it, with a scale
  bar. It is off by default; turn it on from the race card's crosshair button or with ⇧R. (#576)

### Changed

- The HTML session report is drawn in the app's dark colours, and prints on white paper. (#581)
- The HTML session report now carries MOMENTS, CORNERS with the ◆ mark and middle half, the
  slow-lap notes and the lap strip, in the Stats page's order and words; every row it printed
  before is kept. (#581)
- Stats ▸ CORNERS marks the corners where your passes vary most and cost most. (#574)
- The CORNERS mark ranks them by middle half × median loss, not σ × loss: one unusual pass no
  longer earns it. (#574)
- The CORNERS σ hover names the one pass when a single pass carries most of a corner's σ. (#574)
- The CORNERS mark is now ◆ instead of ▲, because ▲ means "ahead" in every Δ readout. (#574)
- No CORNERS mark under 5 counted passes, or on a middle half under 0.07 s, the level step. (#574)

### Fixed

- Coaching no longer names consistency as the reason at a corner whose passes are level within
  0.07 s, the step Stats ▸ CORNERS uses; the corner keeps its rank and says no one habit
  explains it. (#587)
- A corner pass's gap to its typical pass is now the printed pass minus the printed typical: on the
  demo, lap 6 at C6 reads +0.82 s in the Laps table, Stats and the report (Stats said +0.83 s).
  (#586)
- CORNERS Med loss is the printed Median minus the printed Best beside it (the demo's C4 read +0.07
  beside 3.08 and 3.02; now +0.06), and its sum adds the printed cells. (#586)
- Moving through the Laps table with ↑/↓ (or picking a lap elsewhere) after "next ›" takes the
  outline off the slow lap it found, so two rows are never marked at once with motion off. (#586)
- The report's map no longer shows the "drag to set start/finish" cue, nor a key row for the video
  position it does not draw; the report still says the timing is provisional. (#586)
- Broadcast export: the Δ bar's scale, the honesty stamp and the g readout now sit on plates, and
  the minimap's corner labels carry a heavier outline, so they read over bright sky and grass.
  (#585)
- Reopening the export dialog in quick succession ran up to 14 hardware ProRes checks at once; it
  now runs one, and every dialog and export shares its answer. (#584)
- A hardware ProRes check that fails once is no longer remembered for the rest of the run (a guard:
  no such failure was seen in 1,912 checks); each export asks it at most once. (#584)
- On a busy Mac the debrief's best-lap picture could paint, then jump a few pixels and redraw on a
  first open; it now waits for the page's last layout pass and draws once. (#578)
- Picking another lap or mark while comparing ends the comparison and says so, instead of moving
  only the charts under the two videos; the Laps table now shows the two laps being compared. (#575)

## [0.11.0] — 2026-11-16

The it-tells-the-story release: 6 pull requests from #566 to #573, Wave 4 of the campaign to make
the app cooler and still true: a slow lap that names the corner where its time went, the middle
half of your laps beside σ, and three moments of the session, each a jump to where it happened.

### Highlights

- **Where a slow lap's time went.** A slow lap's Laps row names the corner that cost it, "▼ C5",
  when one or two corners hold the loss; hover it for each corner's share and the rule that called
  it slow, and click it to ring that corner on the map (#567, #569)
- **One baseline, said out loud.** The note measures the lap against your typical lap, the median
  clean lap, and each corner against its typical pass; "slow" is a default, and every tooltip
  says so. A slow lap right after a lap left out of your times says that too (#567, #573)
- **σ, and the middle half beside it.** The σ lap tile also says how far the middle half of your
  clean laps spans: on the demo σ is 1.54 s, carried by one 51 s lap, and the middle half spans
  0.59 s. Never shown under five laps (#568)
- **Three moments of the session.** Stats ▸ MOMENTS names your best lap, the biggest single-corner
  loss and the best 5-lap run, each with a Jump that selects the lap and rings the corner; it
  stays away when it would only repeat the best lap (#570, #573)
- **Ties named, not ranked.** Figures within 0.07 s of each other are named as level, 0.15 s on
  an estimated clock: on the demo, "every 5-lap median in Laps 8–14 is level". The PACE tile now
  reads "race pace · best 3-lap mean" (#567, #570)
- **A corner's spread, two ways.** Hover a corner's σ in Stats ▸ CORNERS for the middle half of its
  passes; the exported session report adds the middle half to PACE (#568)
- **Measured, then refused.** Four more ideas lost to their numbers: brake-onset bands, "what you
  nailed", an ideal-lap film, and two moments (the best pass per corner, the longest run with no
  ▼), each re-measured on the demo by one probe (#566)

### Added

- The Stats page shows three moments of the session: the best lap, the biggest single-corner loss
  and the best 5-lap run, each with a Jump to its lap. (#570)
- A slow lap's Laps row names the corner that cost it ("▼ C5") when one or two corners hold the
  loss; hover its lap or time for where its time went and the rule that called it slow. (#569)
- A slow lap right after a lap left out of your times says so in its note. (#573)
- The σ lap tile also prints how far the middle half of your laps spans, so one spin no longer
  speaks alone; the Corners σ hover and the exported report show it too. (#568)

### Changed

- The PACE tile and the exported report's row read "race pace · best 3-lap mean". (#570)

## [0.10.0] — 2026-11-16

The it-leaves-the-app release: 6 pull requests from #556 to #571, Wave 3 of the campaign to make
the app cooler and still true: a Broadcast look for the clip, a ghost and corner cards on it, a
lap card that shows where, and a lap-strip card of the whole session.

### Highlights

- **Broadcast: a second look for the clip.** File ▸ Export overlay video… has a Style row:
  Classic, as before, or Broadcast, with a timing tower, a Δ bar, a big speed and a bigger
  minimap that names its corners (#565)
- **Same figures, either look.** Broadcast's clock, Δ and speed are the Classic overlay's own on
  every frame; the tower names the Δ's baseline, the honesty stamp keeps its size, and the Δ bar
  takes each lap's own scale (#565)
- **The lap you just finished, after the line.** On a whole-recording Broadcast export, for 2 s
  after each crossing the tower reads that lap's time and its Δbest, as the Laps table prints
  them (#571)
- **A ghost of your best lap.** Extras ▸ Ghost of your best lap rings the minimap where the best
  lap was at the same lap time; beside the kart it rings the dot and never covers it. The best
  lap's own clip gets none, and the dialog says why (#556, #571)
- **Corner cards.** Leaving each corner, its minimum speed and its time against the same corner
  on your best lap, the Corners table's own cells; inside the 0.07 s timing precision it reads
  "≈ best" (#558)
- **Classic stays Classic.** The extras open off in Classic and ticked in Broadcast, remembered
  per style; leave Style on Classic with nothing ticked and your clip comes out exactly as 0.9.0
  made it, frame for frame (#556, #558, #565)
- **The lap card shows where.** Its track carries the start/finish mark and the way the laps
  run, rings your biggest-opportunity corner and names the rest; its footer says how the time
  was taken (#560)
- **A lap-strip card.** File ▸ Export ▸ Lap-strip card… draws every lap as a bar in the order
  driven: height is time off the best, the best a ★ on the zero line, the median marked, a lap
  off the scale cut and named with its real gap (#564)

### Added

- The overlay export has a Style row: Classic, as before, or Broadcast, with a timing tower, a Δ
  bar, a big speed and a bigger minimap that labels its corners. (#565)
- Broadcast shows the Classic figures, names the Δ's baseline and keeps the honesty stamp; the ghost
  and the corner cards start ticked there and stay off in Classic. (#565)
- File ▸ Export ▸ Lap-strip card… saves a PNG of every lap as a bar, in the order driven, with the
  best lap named. (#564)
- Extras ▸ Corner cards shows, as you leave each corner, its minimum speed and its time against the
  same corner on your best lap: “≈ best” inside 0.07 s. (#558)
- In File ▸ Export overlay video…, Extras ▸ Ghost of your best lap puts a ring on the minimap where
  your best lap was at the same lap time. It is off by default in Classic. (#556)

### Changed

- The lap card's track shows the start/finish mark and the way the laps run, rings and names your
  biggest-opportunity corner, names the other corners small, and carries the speed key. (#560)
- The lap card's "vs your ideal lap" line is neutral, not red, and its footer says how the time was
  taken, in the exported report's words ("verified start line · GPS9 true clock"). (#560)
- The debrief's picture shows the map's chequered start/finish mark and its arrow. (#560)

## [0.9.0] — 2026-11-15

The it-moves release: 9 pull requests from #549 to #562, Wave 2 of the campaign to make the app
cooler and still true: laps that race on the map, a live compare Δ, and a map that moves.

### Highlights

- **Lap race (R): your clean laps race each other on the map.** Each runs on its own lap clock
  from the start line; the card lists packs, the laps the timing cannot split from their leader,
  and only a pack's leader has a position (#549, #553)
- **The race claims only what the timing holds.** On an unconfirmed start line it runs unranked,
  with no intervals; on a video-clock recording ties widen to 0.15 s; the selected lap's gap is to
  the best lap, a reference that never changes (#553)
- **Compare says its gap out loud.** A big live Δ on the seam under the two videos names its pair,
  "lap 4 vs lap 9", and takes a colour only beyond the 0.07 s timing precision (#552)
- **See where a lap gains.** With two laps on the distance axis, the speed chart shades between
  them, green or red, only where the gap is beyond twice the noise of two traces (±1.75 km/h) and
  the Δ-rate agrees; the time axis shades nothing, and its legend says why (#552)
- **The map moves with you.** The playhead dot leaves a fading 2.4 s tail of what you just drove;
  hover a corner label on the speed chart and the map rings that corner, and the other way round
  (#554, #555)
- **The Δ readout rolls, and only there.** After a seek within one lap it counts to its new value
  in 180 ms; never while playing, never across a lap or baseline change (#557)
- **Reduce motion.** View ▸ Reduce motion turns the roll off; until you choose, it follows macOS's
  own Reduce Motion setting (#557)
- **Keys that say why.** R starts a race whenever the map is on screen and otherwise names the
  reason in the status bar; ⌘Z and ⌘⇧S say why too, instead of doing nothing (#561)

### Added

- The Δ readout counts to its new value after a seek within a lap (never while playing, never on a
  lap or baseline change); View ▸ Reduce motion turns it off. (#557)
- Map: the playhead dot leaves a short fading tail of the last 2.4 s driven, the comet the exported
  clip's map already draws; it starts fresh after a seek. (#555)
- Hover a corner label on the speed chart and the map rings that corner, and the other way round;
  the label also follows a Corners, Stats or Coaching row's ring. (#554)
- View ▸ Lap race (R): every clean lap leaves the start line together on the map, each on its own
  lap clock, with a card of the packs the timing cannot split; Esc ends it. (#553)
- Compare shows its Δ big on the seam under the two videos, "lap 4 vs lap 9" and the live gap,
  coloured only beyond the 0.07 s timing precision. (#552)
- The speed chart shades where a lap gains: two laps on the distance axis, green/red where the speed
  gap is beyond twice the noise of two traces (±1.75 km/h). (#552)

### Fixed

- ⌘Z with nothing to undo, and ⌘⇧S before a recording is open, now say why in the status bar instead
  of doing nothing. (#561)
- A paused compare no longer shows Δideal beside a chart titled Δ TO BEST: entering or leaving
  compare re-names the big readout's baseline at once. (#552)

## [0.8.0] — 2026-11-14

The first-look release: 9 pull requests, #541 to #550 without #549. Seven, #543 on, are Wave 1 of
a campaign to make the app cooler and still true: what a first open, the map, the lap table and the
charts show first.

### Highlights

- **The debrief leads with a picture.** The best lap's time, large, beside its speed-coloured
  line, with your focus corners ringed; click a ring to jump to that corner (#544)
- **Every lap's gap to your best, in the lap table.** A Δbest column with a bar; a gap inside the
  0.07 s timing precision stays uncoloured (#545)
- **The map's lap line reads first.** Twice as wide over a dark casing, violet brake points of
  their own, and a chequered start/finish with an arrow the way the laps run (#546)
- **CORNERS BY LAP is a heat-map.** Each cell is shaded by its gap to that corner's typical:
  light from ¾ of the corner's ▼ step, full at the ▼ (#547)
- **The speed chart names its corners.** C1… sit at the same geometric apex the map labels, and
  the grey coast bands are named "coasting" in its legend (#548)
- **Every Δ names its baseline.** The big readout colours only its Δ, not the speed beside it,
  and reads Δideal, Δbest or Δref (#548)

### Added

- The speed chart labels every corner C1… where the map does (the bend's geometric apex); crowded
  labels are dropped, never overlapped, and the grey coast bands are named "coasting" in the legend.
  (#548)
- Laps: a Δbest column beside Time — each lap's gap to your best, with a bar; a gap inside timing
  precision (0.07 s) is not coloured, and an outlier lap's bar ends in a break mark. (#545)

### Changed

- The charts' big readout colours only its Δ; the speed beside it stays neutral. With "vs ideal" off
  it reads "Δbest" (or "Δref" with a reference), so every Δ on the panel names its baseline. (#548)
- Stats: CORNERS BY LAP is a heat-map — each cell shaded by its gap to that corner's typical as a
  share of the corner's own ▼ step: light from ¾ of it, full at the ▼; the best lap carries ★.
  (#547)
- The map's lap line is a hero stroke: twice as wide, round-capped, over a dark casing so its colour
  reads against the grey all-laps ribbon in every line mode. (#546)
- Brake points on the map have one violet of their own, no longer the best lap's green (the Speed
  line's "fast"); in compare, lap B's are hollow. The map key shows the same. (#546)
- Start/finish is a chequered mark across the track with an arrow the way the laps run; the drag
  handles appear when the pointer comes near a timing line, after Add sector, or while provisional.
  (#546)
- The Elevation legend says it is GPS altitude and that its noise is not measured. (#546)
- The first-open debrief leads with a picture: the best lap's time, large, beside its speed-coloured
  line, with your focus corners ringed (click one to jump to it). (#544)
- Only the top corner's Jump is the amber button; the others are ordinary buttons. (#544)

### Fixed

- Stats: View ▸ data trust no longer lands with the neighbouring column's heading cut off. (#547)
- Laps: the best lap keeps its green (and a ★ split its purple) while its row is selected. (#545)

## [0.7.0] — 2026-11-13

The first-open release, after the freeze ended: 14 pull requests, #526 to #539, on the debrief a
recording's first open lands on, its personal-best line and the focus list.

### Highlights

- **One verdict for a first open.** Whether an open is a first, a re-open or the demo is decided
  once, in one Qt-free place; a first open whose Library row the disk refused keeps its debrief
  and is decided again later, with its card shown once (#529, #530, #531, #538)
- **A personal best is ordered by when you drove it.** First opening an older, faster recording,
  even one from the same day as a later session, reads as your fastest session there, not "New
  personal best" with a later session as its "previous" (#527, #538)
- **Two cameras, one GoPro number, two sessions.** A second camera's recording whose GoPro file
  number matches the first's gets its own Library row and debrief instead of replacing it (#532)
- **No compare offered against footage known missing.** "Compare with your previous PB" is greyed
  with the date of the footage that is gone; the debrief and PB card leave it out (#528)
- **One gate for the focus list.** Add, the debrief's default and Replace ask the same question,
  so an older session can no longer put its corners on a focus list set later (#535)
- **The theme line names the deciding corner.** When one corner on the reach line would tip the
  Coaching theme, the line gives both halves and names that corner (#536)

### Changed

- The Coaching theme line no longer picks a side that one corner on the reach line decides: it gives
  both halves and names that corner ("C1 sits on the line between the two"). (#536)

### Fixed

- Opening an older session no longer lets Add put its corners on a focus list set later: the button
  is off and says why, as the debrief's default and Replace already refused. (#535)
- A second camera's recording with the same GoPro number gets its own Library row and first-open
  debrief, instead of replacing the first recording's row and its personal best. (#532)
- A first open whose Library row the disk refused keeps its debrief: the next open, line drag or
  Save as track decides it again once the disk allows, instead of saving the session with no
  debrief. (#529)
- An older demo copy left in Pacer's app-support folder opens as the demo: no Library row is kept.
  (#529)
- "Compare with your previous PB" is no longer offered when that PB's footage is already missing:
  the Coaching item says "its footage (date) is missing", and the debrief and PB card leave it out.
  (#528)
- First opening an older recording that is faster than a later one no longer reads "New personal
  best": it is your fastest session there, with no forward-in-time "previous PB" to compare. (#527)
- A faster session opened after a LATER session of the same day is your fastest, not a "New personal
  best" with the later one as its "previous": the PB line orders them like the focus list. (#538)
- A session the library couldn't save no longer shows "First session logged here" beside that
  notice; the card comes once, when a retry saves the row. (#538)

## [0.6.1] — 2026-11-12

The Δ frame and the follow-ups after the showcase release: 16 pull requests, #509 to #524.

### Highlights

- **Δ where the time went.** The Δ trace, readout, map and compare badge read laps on the Corners
  table's own on-track alignment: on real footage the trace's rise through a corner now matches
  the table to about 1 ms, where it was ~80-100 ms off (#512)
- **The older-GoPro warning states its measured bound.** Up to ~0.15 s a lap, measured on nine GPS5
  clips (138 ms worst), the same figure the accuracy pages give (#518, #521)
- **Records that hold themselves.** Two more refusals with their numbers (§21 a de-drift refit,
  §22 a 2 s VideoToolbox keyframe interval), their prose tied to the measurements, and CI on a
  macos-15 runner that runs all six VideoToolbox export checks (#509, #510, #515, #522, #523)

### Fixed

- The Δ trace now compares laps at the same place on track, so a corner's loss shows at that corner
  and its rise matches the Corners table; the readout, compare badge and map Δ follow. (#512)
- A reference lap from another recording is matched on track too, so a start line a few metres away
  or a different line no longer shifts its Δ and its Corners column. (#512)
- The warning on an older GoPro without GPS9 now states the bound measured on such cameras: a lap
  may read up to ~0.15 s off, the same video-clock figure the accuracy pages give. (#521)
- A video export whose hardware decode stops partway retries once on the software decode, instead
  of reporting that the footage stops partway through the clip. (#524)

## [0.6.0] — 2026-09-30

The showcase release: 63 pull requests, #445 to #507, from the fix plan of the 2026-09-28 review.
Each line names its pull request (`github.com/eenndan/pacer/pull/<N>`), where the measurements
behind it live.

### Highlights

- **Check the timing yourself, with no footage.** `pixi run verify` times a synthetic GoPro file of
  known truth through the real loader (noise-free, every lap within 0.41 ms at a line mid-straight);
  a truth matrix measures the core at three GPS noise levels (#468, #482)
- **Coaching reasons come from your laps' habit.** A reason's lever and the Entry·Apex·Exit bars are
  the median over your clean laps, not one lap's; "line" needs a measured slower-apex, faster-exit
  signature, and lap-to-lap spread is called "Consistency" (#454, #460, #465)
- **Sector times at the true line crossing.** A split is interpolated where the lap crosses its
  sector line, not at the nearest fix: σ under 1 ms noise-free, 0.11 s and 0.24 s at two recordings'
  GPS noise; no official timing has checked a split (#477, #489)
- **The demo shows the loop.** A fresh launch offers "Get demo", downloaded on that click; the demo
  (demo-data-v2) plants one fixable habit, so its debrief ranks that corner first and lands with the
  focus list filled (#491, #500)
- **One checked number up front.** The README and landing lead with lap times that match official
  timing to σ 0.025 s over 14 laps at one circuit, re-measured by a real-footage check. The demo is
  three commands in; the landing is lighter, more accessible (#495, #496, #498, #499, #501, #504)

### Added

- `pixi run verify` times a synthetic GoPro recording against its known truth (noise-free laps
  within 0.41 ms at a line mid-straight), then runs the golden gate: a timing check with no footage.
  (#482)

### Changed

- A fresh launch offers the demo: the welcome's second button says "Get demo" with its size and
  downloads it on that click ("Open demo" once cached); a failed download keeps the button. (#500)
- Camera support names the MAX2 and MISSION 1, which GoPro's spec now lists with GPS9 (neither is
  tested with a real file), and the Fusion among the GPS5 cameras that time on the video clock.
  (#493)
- The `--demo` session carries one planted, fixable habit (C1, on 8 of 14 laps), so its debrief
  ranks C1 first at 0.36 s against 0.04 s for the next; an older cached demo is not reused. (#491)
- Lap distance, average speed and session distance now say they read about 1-3% short of the
  distance driven: the load-time smoothing rounds every corner off (Stats, lap table, exports).
  (#485)
- The ideal-lap tooltips say GPS noise makes a minimum read fast, and the gap large, by an amount
  one recording cannot size; an ideal-lap row says when its donor lap gave the gain back next door.
  (#484)
- The published accuracy gives each recording's mean error as a point estimate, +0.001 to +0.003 s,
  no longer as a bound; the accuracy chart's caption says the same. (#482)
- The Stats page's DRIVING tooltip says GPS noise adds time on the brakes, so compare that time only
  between sessions of similar GPS quality. (#481)
- Saved tracks… no longer lists the fictional demo circuit unless the demo is open (or you refined
  its line); `--demo` still opens with verified timing. (#478)
- Coaching names lap-to-lap spread "Consistency"; it said "line", which nothing measured. "Line" now
  needs your best lap slower at the apex and faster out than your laps, both by ≥ 1 km/h. (#465)
- Coaching's Entry·Apex·Exit bars and "most of it on …" are the median over your clean laps, the
  numbers the Stats CORNERS tooltip shows, not one typical lap's; the bars name no lap or net.
  (#460)
- A best lap within timing precision of your PB (under 0.07 s, either side) now reads "level with
  your personal best", not "0.00 s faster"; the lap card drops its "NEW PB" mark there. (#451)

### Fixed

- On a Retina screen the welcome's chevron mark is now whole: it was drawn at twice its size, so
  only its top-left quarter showed. (#507)
- The Stats STRAIGHTS note no longer ranks a slow exit on a straight whose IDEAL LAP row says the
  lap that set its best gave all of that time back in the corners beside it; it says so instead.
  (#488)
- Sector times are read where the lap crosses a sector line, not at the nearest fix. Noise-free, the
  worst synthetic split error drops from 85 to 9 ms; at a real recording's GPS noise, 193 ms (#477)
- The lap export picker's "N frames to render" counts the finish frame a clip cut on the line ends
  on, as the render does: it said 2025 frames for a 2026-frame file. (#476)
- A "needs new speed, not repetition" theme no longer sits above "Consistency is the common thread":
  under a pace theme the spread fallback states no cause line (Sandown 3h's debrief). (#475)
- "Start with" names every corner it cannot rank ("C1, C4, C7 or C6", not "or 1 more"), and the
  Stats straights note names them the same way. (#475)
- The lap card names a tie's fourth corner as the page does ("C1 · C4 · C7 · C6", not "1 more"); a
  wider tie still names three and counts the rest. (#475)
- The lap card no longer crowns one "BIGGEST OPPORTUNITY" when the Coaching page cannot rank the top
  corners: it names the same tied set ("TOP OPPORTUNITIES · too close to rank", "C5 · C2 · C8").
  (#474)
- An older GoPro's timing warning no longer says the video clock drifts or runs fast: the app, the
  report and laps.csv's [e] key say a lap may read up to ~0.1 s off, the packet-timing error. (#469)
- Holding the video slider still while it plays no longer lets the picture run on: it pauses under
  the handle and resumes from it on release (Space while holding decides whether it resumes). (#466)
- A "Source" video export larger than one 4K frame (5.3K, 4K 4:3, or 4K in 9:16 or 1:1 "whole
  picture") is held to one, so the hardware encoder takes it and phones play it; the hint says so.
  (#464)
- A menu-path arrow (▸), ✕, ⟳ or ⟲ no longer costs about 65 ms of font lookup on the UI thread the
  first time one is painted; the text looks exactly as before. (#463)
- A coaching reason's lever (apex speed, braking, coasting) is the median over your clean laps, not
  one median-time lap's: four of five concrete instructions on the working set were one lap's.
  (#454)
- The line reason states the middle half of your laps (the spread its gate reads), not ±σ. (#454)
- On a short session, "Start with" names every corner the laps cannot separate from the lead: the
  tie margin now widens with fewer laps (a 19-lap MK session names C5, C2 or C8, not C5 or C2).
  (#448)
- At a circuit Pacer doesn't know, Add sector or Clear sectors no longer confirms the fitted start
  line: your PB, the Library row and the debrief still wait for a start line you actually moved
  (#446)
- On a low-GPS first open at an unnamed circuit, the status bar says why placing the line decides
  nothing, and no longer promises a PB and focus list that saving the track cannot bring (#445)

## [0.5.1] — 2026-09-27

Everything merged since v0.5.0: 8 pull requests, #436 to #443, from the round-3 QA of v0.5.0: its
regressions, the next race day end to end, a fresh clone's first hour. Each line names its pull
request (`github.com/eenndan/pacer/pull/<N>`), where the measurements behind it live.

### Highlights

- **A fresh clone runs.** On a new machine, `pixi run studio -- --demo` said the telemetry was
  corrupt: `import pacer` found the C++ sources, not the bindings. The build now installs the whole
  bindings package, and CI launches the app the README's way (#436)
- **The slider lands where you let go.** While the handle was held, the playing video pulled it back
  to the lagging picture, so a release could jump up to 102 s; a held handle now follows only the
  pointer (on MK, 4 of 20 drag sequences missed, now 0 of 20) (#438)
- **The demo shows the loop.** Every demo open lands on the first-open debrief, saving nothing, and
  the README and the first-lap guide describe the debrief and the focus list (#437)
- **Your plan stays in reach.** Show focus list shows it, a one-line focus row stands in when space
  is short, Coaching ▸ Compare with your previous PB is one click, and an older session is no longer
  judged against a newer focus list (#440, #442)
- **Comparison videos play anywhere.** They open on 1080p panes; Source is capped at one 4K frame,
  so the hardware encoder takes it (level 5.1, not 6.0). The last frame shows both lap times, and
  every clip's finish frame is a keyframe, so its lap time reads cleanly (#439)
- **Honest messages, one minus.** An internal error no longer blames your file; a first open with
  poor GPS says why it decides nothing; every signed number, exports included, uses one true minus
  (#436, #443)
- **The public pages match the app.** Its screenshots are re-shot, and the counts, times and sizes
  they quote are now checked by tests (#441)

### Changed

- A first open on poor GPS lands on your usual layout and says why ("GPS quality low (10% of fixes
  rejected)…"); Add to focus list is off there, as its corner could never be checked (#443)
- The lap card of a new PB says so beside the time ("NEW PB · −0.10 s vs 30 Aug") (#443)
- The comparison video keeps its own resolution, opening on 1080p panes; "Source" is capped at one
  4K frame, as two 4K panes (3840×4320) were a 299 MB file phones don't play (#439)

### Fixed

- One minus everywhere: Coaching rows, chart readouts, the map key and exported overlays printed a
  hyphen ("Δ -0.31") where the Stats page prints "−" (#443)
- Each Coaching row states its "N of M laps" count once, and its bar names the lap it reads (#443)
- The lap card's coaching line no longer ends cut mid-word ("4 of 36 laps match…") (#443)
- Opening a session older than your focus list no longer grades it backwards or offers to replace
  the newer list with its corners: one line says the list is newer (#442)
- A first launch no longer sits silent for about 15 s: it says Qt is loading for the first time, and
  a first `--demo` says how big its one download is (11 MB) (#441)
- Coaching ▸ Show focus list shows the list: the Coaching page full-window, where it has room (#440)
- A focus list the Coaching page has no room for keeps one line, with a pending "Both dry?"; a click
  shows it whole (#440)
- Coaching ▸ Compare with your previous PB, after the debrief and its card have gone (#440)
- A reference pick no longer moves the folder File ▸ Open starts in (#440)
- The comparison video ends on both lap times as the table shows them; it stopped a frame short, at
  0:46.799 / 0:46.903 for 0:46.808 / 0:46.912 (#439)
- The first export dialog of a session states the size and time at "Source" once the footage is
  measured, and says it is measuring until then (#439)
- Dragging the playback slider while the video plays keeps the handle under the pointer, and the
  video resumes where you let go; on release the handle could jump over a minute away (#438)
- The demo lands on its first-open debrief again and still saves nothing: its first line says so,
  and its focus list lasts only while the demo is open (#437)
- `pixi run studio` loads recordings and `--demo` on a fresh clone: the build now installs the whole
  bindings package into the environment, so no run needs `PYTHONPATH` (#436)
- A load that fails on Pacer's own error says so and names the log, instead of calling your file
  corrupt and sending you back to the SD card (#436)

## [0.5.0] — 2026-09-26

Everything merged since v0.4.2: 16 pull requests, #419 to #434, all from the 2026-09-26 hands-on QA
(round 2) of the owner's next race day. Each line names its pull request
(`github.com/eenndan/pacer/pull/<N>`), where the measurements behind it live.

### Highlights

- **Opening a recording gives you all of it.** File ▸ Open, the welcome button and a drop open the
  whole recording in chapter order, and command-line chapters load in chapter order; a new PB is
  never decided on part of one (SD_19_09 via Open had said 0:46.862 for a true 0:46.808) (#420)
- **The first-open debrief lands right.** A tab click returns to the usual layout; at a new
  circuit the map and its start-line cue stay up and the debrief waits for the line; focus
  baselines are the Stats corner measurements, and a check offers today's top three (#424, #426)
- **Braking means time on the brakes.** "On the brakes / lap" counts time actually braking (MK
  26.0 → 17.8 s, SD_19_09 14.5 → 9.4 s), and coaching's "longer on the brakes" uses the same
  measure (#421, #429)
- **One number, one name.** The Stats page, Coaching and the charts agree: lap counts add up, the
  ideal-lap gain reads 1.48 s everywhere, signed numbers use one minus, and "Done it?" counts laps
  instead of flipping at one (#425, #428, #433)
- **Sound and scrubbing.** Un-muting can no longer leave the audio thread waiting on Python while it
  holds a Qt lock (a rare freeze), sound stays on across opens, and dragging the playback slider
  shows the picture, about 3.5 frames a second on 4K, in both compare panes (#419, #422)
- **Exports quote what they will make.** The H.264 size estimate matches the file (it was about 25 %
  high), and the comparison video's options now quote a size and a time (#427)
- **The Library and the layout tell the truth.** Ideal laps from older builds are marked, rows with
  missing footage say where it was, and the corner tables, Marks, ⌘K and the map fit a 1440×831
  window without clipping text or covering labels (#430, #431)

### Added

- The comparison video's options say how big the file will be and about how long it takes, as the
  lap export's do, from its own two-pane frame (#427)
- After the focus check, the Coaching page offers "Replace with today's top 3 (C1, C5, C7)" when
  today's biggest corners are not the ones on the list: one click, baselines from this session
  (#426)

### Changed

- DATA TRUST states its cross-checks and the video sync in words (figures on the hover); STRAIGHTS
  names the slow exit costing the most; STINTS and COASTING headers say what they measure. (#433)
- The DISTRIBUTIONS note is one short line per chart (the method is on its hover), and the DRIVING
  tiles' tooltip leads with what they count, trimmed. (#433)
- Coaching: "Done it?" and the reason sentence give the count ("6 of 19"), not a verdict that
  flipped at one lap; a theme holding all of the time says "All"; the bars read "Typical lap Δt".
  (#428)
- Charts: at rest the hero reads "whole lap" beside the lap's total instead of the lap-start speed,
  and in compare it names the same baseline as the chart header. (#428)
- Focus-list baselines are measured as the Stats CORNERS table measures a corner, and say how many
  laps each stands on ("2.43 s over 16 of 19 laps"); an older list keeps its own measure (#426)
- Stats: "GPS trace" names the trace's length beside the footage's, "slowest corner · typical"
  replaces one lap's slowest moment, and the ideal lap is called "ideal lap" on every tile. (#425)
- Sound stays on when you open another recording, until you quit; every launch still starts muted
  (#419)

### Fixed

- A video export whose encoder hangs as it starts is stopped after 10 s; that wait could grow to 30
  times the export's start-up, a minute when starting took 2 s (#434)
- At 1440×831 and 1280×800 the Stats CORNERS table fits whole, Marks and ⌘K rows wrap instead of
  ending in "…", and the speed legend moves off the trace. (#431)
- CORNERS BY LAP keeps the lap and its time in view while it scrolls; the map frames the circuit
  rather than stray GPS, and its corner labels no longer cover each other, the start line or glyphs.
  (#431)
- The Library mutes an ideal lap an older Pacer measured and says so on hover: rows kept whatever
  ideal the last build to open them computed (Sandown 19 Sep: 0:46.063 there, 0:46.196 in Stats)
  (#430)
- A "(file missing)" row in the Library can be selected: Open is off, and one line says where the
  footage was and that opening it from its new place with File ▸ Open… updates the row (#430)
- Coaching's "~X s longer on the brakes" counts time braking, as the Stats page does, not the brake
  events' length through the lift-off: SD_19_09's C5 read 1.00 s, of which 0.30 s was braking (#429)
- The export options' H.264 size estimate matches the file: it quoted VideoToolbox's target bitrate,
  and real files came out about a quarter smaller (#427)
- Stats: the lap count adds up (19 of 21 laps, 2 excluded, 1 crossing too brief), the ideal-lap gain
  reads as time to find (1.48 s), and every signed number uses one true minus. (#425)
- Stats: the CORNERS note quotes the Coaching tab's own total and counts its unranked corners; the
  grid Coaching page says how many corners it cannot fit and how to see them. (#425)
- Clicking a tab on the first-open debrief restores the grid, as Esc does: it kept the lap panel
  full-window, with no video, map or charts (#424)
- At a new circuit, the first open keeps the map and its start-line cue on screen; the debrief lands
  once the line is placed, and Save as track adds the PB line and the focus list (#424)
- Opening the demo no longer writes a Library row, a PB, a focus list or an Open Recent entry (#424)
- At a new circuit that crosses itself, the auto-fitted start/finish line no longer sits where the
  other pass cuts it; there it split every lap into two half-laps (#423)
- Dragging the playback slider now shows the video as you drag, about 3.5 frames a second on 4K and
  in both compare panes; the picture stayed frozen until you let go (#422)
- Stats "on the brakes / lap" and PER LAP Brake s count the time actually braking, not each brake
  event's length through the lift-off: MK 26.0 → 17.8 s a lap, and no longer overlaps Coast s (#421)
- File ▸ Open and the welcome's Open recording… open the whole recording, as a drop does: a first
  open's PB, debrief and focus list were decided on chapter 1 alone (#420)
- Chapters named on the command line load in chapter order, once each: reversed ones lost a lap and
  overwrote the recording's Library row (#420)
- Part of a new recording (one chapter on the command line) decides no PB or focus list; File ▸ Load
  full recording then gives the whole recording's, once (#420)
- Un-muted video could, rarely, freeze the app for good when playback stopped or another recording
  opened; the audio thread no longer waits on Python while it holds a Qt lock (#419)

## [0.4.2] — 2026-09-25

Everything merged since v0.4.1: 3 pull requests, #415 to #417, all from the 2026-09-25 hands-on QA.
Each line names its pull request (`github.com/eenndan/pacer/pull/<N>`), where the measurements
behind it live.

### Highlights

- **A recording opens on its best lap's picture, and ▶ plays that lap.** It opened black, ▶
  started at 0:00 or at chapter 2's start, and a best lap in chapter 2 read "loading next chapter…"
  for 7.5 s; on four recordings tested, ▶ now starts on the ★ lap (#417)
- **Compare and scrubbing show the frame you asked for.** Compare's pane B plays lap B, not the
  recording's start; a paused jump into another chapter shows its frame, not black; a scrub drag
  moves the picture 3.1-3.6 times a second on MK's 4K footage, was 0.9 (#417)
- **Exports say which lap, and an unpadded clip ends on the lap time.** Names carry the lap again
  (`GX010067_lap14_overlay.mp4`); a clip cut on the timing line gains its finish frame, so MK's
  best lap with no run-off ends on 1:07.479, the table's time, where it read 1:07.465 (#416)
- **Exports ask before replacing, and clean up after a cancel.** All laps confirms once before it
  replaces files; a PNG export gets its own lap folder, and a cancel removes what it wrote; the
  lap card's map draws only the best lap; each video export logs its start and end (#416)
- **The live map's dot moves on every frame.** It stepped at the GPS's 10 Hz; now it moves
  between samples on 2,024 of 2,025 playback ticks at 30 fps (was 674), by the rule the exported
  map already used (#415)
- **A faster start from source, and honest test reports.** An unchanged build no longer
  regenerates the bindings (0.1 s, was 1.5-3.5 s), and the missing-"SF Mono" warning is gone; the
  VideoToolbox checks report Skipped, not Passed, where they cannot run, as on CI (#415)

### Changed

- Every video export writes one line to the session log when it starts and one when it ends (#416)
- `pixi run studio` opens 1.5-3.5 s sooner: an unchanged build now takes 0.1 s, and the missing
  "SF Mono" font no longer costs about 60 ms at every launch (#415)

### Fixed

- Opening a recording shows the ★ best lap's frame, and the first ▶ plays that lap: the video was
  black, and ▶ started at 0:00 or at chapter 2's start, while the table, map and charts showed the
  best lap (#417)
- Video compare's pane B starts at lap B; it played the start of the recording (#417)
- A paused lap click, scrub or map drag into another chapter shows its frame instead of black, and
  opening a recording whose best lap is in chapter 2 no longer reads "loading next chapter…" for 7 s
  (#417)
- Dragging the chart cursor or the map dot moves the picture while you drag (3-4 frames a second on
  4K footage); it used to stay frozen until you let go (#417)
- Export names say which lap again (`GX010067_lap14_overlay.mp4`, `_session_overlay.mp4`,
  `_lap14_vs_lap15_compare.mp4`, `_lap14_card.png`); PNG frames get their own lap folder (#416)
- A clip cut on the timing line now ends on its finish frame, which shows the lap time (#416)
- All laps asks for a folder and confirms once before replacing files; a cancelled batch lists the
  files it kept (#416)
- A cancelled PNG sequence removes its frames; re-exporting into a folder of frames confirms and
  replaces them instead of mixing two exports (#416)
- The lap card's map is the best lap's own trace, drawn from data, not a grab of the live map
  (#416)
- The disk-space refusal reads as one sentence and is not repeated behind Show Details (#416)
- The map dot glides with the video instead of jumping ten times a second: it moves on every frame,
  between the GPS samples, as the exported map's dot already did (#415)

## [0.4.1] — 2026-09-25

Everything merged since v0.4.0: 8 pull requests, #406 to #412 and #414, six of them on video export.
Each line names its pull request (`github.com/eenndan/pacer/pull/<N>`), where the measurements
behind it live.

### Highlights

- **Video export runs 1.3× faster at 1080p and up to 2× at 4K.** Decode, overlay and encode now run
  side by side, and every frame is painted byte for byte as before: MK's best lap takes 26 s at
  1080p (was 35 s), and 50 s at 4K with 5 s either side (was 101 s) (#412)
- **Overlay-only ProRes on the hardware encoder.** VideoToolbox renders the transparent ProRes 4444
  track wherever a probe proves it keeps a true alpha, prores_ks otherwise: a 4K MK lap took 65 s
  instead of 145 s, and #412 makes it 1.8× faster again (#408, #412)
- **The export opens on footage, overlay and sound, every time.** "Overlay only" is chosen per
  export, never remembered, so no old choice turns the next export into a black, silent track; that
  file is now `_overlay_alpha.mov` and says what it is (#410)
- **The exported map follows the kart.** Its comet tail ends on the marker and trails it by 2.4 s at
  every resolution (it sat elsewhere on the lap, twice as long at 4K), and the marker glides every
  frame instead of stepping at the GPS's 10 Hz (#409)
- **Overlay-only files an editor can line up.** 29.97 fps off 59.94 footage, the footage's own
  timecode embedded, Rec. 709 colours from either encoder, and a finished message that says where in
  which file the clip starts (#408, #409)
- **The export dialog names what it remembered.** A remembered Source resolution is named as the
  dialog opens, with "Use defaults" to put every row back, and "Source" now shows the size of the
  file it will write (#408, #410)

### Changed

- Video export is 1.3-2x faster, every frame unchanged: MK's best lap renders in ~50 s at 4K (was
  ~100 s) and ~26 s at 1080p (was ~35 s); decode, overlay and encode now run side by side (#412)
- An overlay-only ProRes export is named `<recording>_overlay_alpha.mov`, apart from the burned-in
  `<recording>_overlay.mp4` beside it (#410)
- The picker and the finished message say an overlay-only .mov plays black in QuickTime, timed on
  the camera's clock, and name the row that exports a video to watch (#410)
- Overlay-only ProRes 4444 renders on VideoToolbox where it keeps a true alpha, with prores_ks as
  the fallback: it cut a 4K MK lap from 145 s to 65 s and a 1080p one from 42 s to 24 s (#408)
- The export picker gives "Source" a size, and every row a time to render naming its encoder; the
  dialog names a remembered Source resolution and offers "Use defaults" (#408)

### Fixed

- The video export opens on "Footage with the overlay burned in" every time: "Overlay only" is
  chosen per export, so a remembered one no longer turns the next export into a black track (#410)
- The exported map's comet tail now ends on the marker and trails it by the last 2.4 s at every
  resolution; it used to sit still elsewhere on the lap, and ran twice as long at 4K (#409)
- The exported map marker now glides every frame instead of stepping at the 10 Hz GPS rate, and
  holds still across a GPS dropout rather than cutting across the infield (#409)
- Overlay-only exports line up in an editor: 29.97 fps off 59.94 footage, the footage's own timecode
  embedded, and the finished message says where in which file the clip starts (#409)
- ProRes overlays are now converted and labelled Rec. 709, so both encoders give the same colours
  (#408)
- The export picker's "about M:SS to render" follows the faster renderer: it had kept quoting the
  old times, up to twice as long as a render then took (#414)

## [0.4.0] — 2026-09-25

Everything merged since v0.3.0: 15 pull requests, #389 and #391 to #404. Each line names its pull
request (`github.com/eenndan/pacer/pull/<N>`), where the measurements behind it live.

### Highlights

- **A first open lands on its debrief.** Coaching, full-window: your PB standing, the seconds your
  top corners cost against your best lap, and those corners added to your focus list where it has
  room, said on screen with a Remove on each; Esc returns to your layout (#391)
- **Your new PB against the one it beat, in one click.** "Compare with your previous PB" loads the
  recording it beat and plays both best laps side by side, or names the file that has moved; the
  comparison video is one click further (#393)
- **Braking advice that is measured, or silent.** "Brake ~N m later" said "later" at all 33 corners
  of four recordings, by construction. A row now names a direction only where your laps hold one
  after a Holm correction (2 of 33), and Stats labels its figure a model's bound (#395, #399, #401)
- **An unknown track's start line survives a GPS glitch.** The auto-fit sits where the speed stays
  highest, not at the fastest single fix. On MK run as an unknown track, a one-fix 106 km/h spike
  had cost 4 of its 19 valid laps; now it counts 19, as the circuit's own line does (#394)
- **Words that agree with the numbers.** "1 clean laps" and its kind are fixed in 30-odd places and
  guarded; the charts' Δ readout opens on the lap's total, not +0.00 s; a first session's PB card
  no longer offers to share a best with nothing to beat (#396, #404)
- **A problem report carries the whole story.** Failure notices that went only to a terminal, which
  a Finder-launched app discards, now reach the session log, beside what each load found: its laps,
  the g and rotation cross-checks, the GPS lag it corrected (#402)
- **CI checks the math through the real loader.** The golden gate fingerprints a synthetic GoPro
  session loaded the way a recording is: 113,388 values (was 40,833), in any timezone, and three
  planted regressions it missed now fail it. pyright gates 30 Qt-free core modules (#389, #392)
- **Measured, then refused, and tidied.** Three more ideas lost to their own numbers (refusals
  §15–§17); timing lines and lap points leave the bindings as copies (no app path kept a view);
  four Stats sections left a 4,584-line file (#394, #395, #397, #398, #400, #403)

### Added

- Where your laps show it, a Coaching row says which way braking went with your quicker passes
  through that corner, e.g. "Braking later went with quicker passes here (36 laps)" (#399)
- ⌘K finds the focus list: Coaching ▸ Show focus list, and Add selected corner to focus list (#396)
- A new PB offers "Compare with your previous PB": one click loads the recording it beat and plays
  both best laps side by side, or says which file has moved; the export is one click on (#393)
- A recording's first open lands on its debrief: the Coaching page full-window with its PB line, one
  ranked total and its top corners; Esc returns to your layout and remembered tab (#391)
- The debrief puts its top corners on the track's focus list where it has room, says so, and keeps
  any corner already there; each corner on the list has its own one-click Remove (#391)

### Changed

- The session log records what each load found: its laps, the g and rotation cross-checks, the GPS
  lag it corrected, and where the demo was downloaded from (#402)
- Stats ▸ BRAKING's "m later" column is now "Bound m (est)", and its hover says what it is: a
  braking model's bound that real braking never reaches, not metres you could brake later (#401)
- The Coaching rows no longer print the estimated "Brake ~N m later": it said "later" at every
  corner by construction, a bound of the braking model rather than advice (#399)
- The charts' Δ readout opens on the lap's total and follows the playhead once it moves (#396)
- A first session's PB card says "First session logged here", offers no share for a best with
  nothing to beat, and no PB card covers the excluded-laps strip (#396)
- The Library states its privacy promise in one line, with a "Your data & privacy…" button (#396)
- The PB card leads with "Compare with your previous PB"; "Share your PB" stays on it, as a link
  (#393)
- The first open shows the PB on its debrief instead of the card (#391)

### Fixed

- A count of 1 now reads as English in ~30 places: "These 1 segments hold…", "1 clean laps", "1 of 1
  laps found", "1 raw GPS fixes", "these 1 clean lap", "1 of 40 cells are muted" (#404)
- The session log now also keeps the failure notices that only reached a terminal: a refused
  reference, timing lines not saved, the GPS lag not applied, the IMU g refused, and more (#402)
- The Library's PB chart no longer prints a day tick into the month label ("31Aug") (#396)
- On an unknown track the auto-fitted start line no longer follows a single GPS speed glitch; it
  sits where the speed stays highest, before the braking point, so every lap is counted (#394)

## [0.3.0] — 2026-09-24

Everything merged since v0.2.0: 165 pull requests, #222 to #388. Each line names its pull request
(`github.com/eenndan/pacer/pull/<N>`), where the measurements behind it live.

### Highlights

- **Try it without footage of your own.** `pixi run studio -- --demo` fetches an 11 MB synthetic
  session once (generated, not filmed) and opens it with 14 laps, 7 corners, ranked coaching and
  verified timing (#377)
- **Lap timing re-proven on current footage.** A Milton Keynes sprint (18 Sep 2026) locks to the
  circuit's own Club Speed timing without hand-matching: σ 0.0247 s over 14 clean laps, mean error
  +0.001 s (#382)
- **Synced to the frame, checked against truth.** The ~0.4 s GPS lag is measured per recording and
  taken out; on a synthetic GoPro with known truth, run through the real loader in CI, the map dot
  now leads its frame by 18 ms, not 122 ms (#301, #371, #383)
- **Your data survives.** Opening one chapter no longer replaces a recording's Library row or its
  PB, and every JSON store writes atomically and locks its read-modify-writes: two racing writers
  kept every row in 10 of 10 trials, 0 of 10 before (#375, #380)
- **Damaged recordings fail safe.** A corrupt duration no longer hangs the load (300 fuzzed files: 9
  timeouts, now 0), opening another file or quitting stops a slow load, and a native crash leaves
  its Python stack in the session log (#378, #387)
- **One answer, then a verdict.** Coaching owns the ranking and the Stats page shed 7 of its 31
  tiles; a rental-kart driver reaches a two-session focus verdict in two clicks, and a change of
  kart is named, not refused (#381, #384, #386)
- **Every number can show its work.** Right-click a lap time, split or corner best for the raw GPS
  fixes behind it; the ideal lap shed a 44 % projection artifact, and an interpolated corner never
  counts (#228, #263, #331)
- **Exports worth sharing.** Any lap, every lap or the whole session, 9:16 or 1:1, an alpha overlay
  and a two-lap video locked to track position; plus marks, session records, ⌘K and slow motion
  (#256, #258, #262, #269, #273)

### Added

- When the focus list can't compare two sessions for want of a record, the Coaching page offers
  "Both dry? Mark both dry": one click writes those two records, conditions only (#386)
- The session record has a Kart no.; a focus verdict or Library comparison across two karts names
  both instead of passing over it (#386)
- `pixi run studio -- --demo` opens a synthetic session — generated, not filmed — with laps,
  corners, a ranked Coaching page and verified timing on a built-in fictional circuit (#377)
- A log file for problem reports, `<app-support>/logs/pacer.log`, named by the error dialog (#368)
- An export the disk plainly cannot hold is refused before it renders, never one that fits (#364)
- Sandown Park is a built-in track, timed on the owner's own start/finish line (#362)
- Map line mode **Pedal (est)**: the chart's brake/throttle band, painted on the racing line (#347)
- Corners are matched after removing each lap's GPS drift: 422 of 456 D24 0060 cells, not 220 (#335)
- Stats ▸ **CORNERS BY LAP**: which laps lost time in which corner, marked only where matched (#329)
- Stats ▸ **COASTING**: where you coast, by place, and whether that ranking separates at all (#327)
- The GPS-quality chip opens the DATA TRUST row that explains it (#333)
- Cross-recording compare can play any comparable lap of the reference, not only its best (#316)
- The window reopens at the size and place you left it, never on a display that is gone (#313)
- DATA TRUST's **Video sync** row says whether the picture/telemetry corrections landed (#312)
- Saved tracks can be renamed and deleted, taking their focus lists, records and PBs along (#295)
- ⌘L opens the Session Library (#293)
- **Export comparison video…**: two laps in one MP4, held at the same point on track (#273)
- laps.csv and the HTML report carry standard quality symbols ([e] [p] [u] [b]) with a key; a break
  in series also gets a DATA TRUST row (#272)
- **Marks** (B): notes at the playhead, a Marks page, and auto marks for dropouts, excluded laps and
  bad GPS (#269)
- A **focus list** of up to three corners, re-measured on the same stretch next session (#268)
- Stats counts your runs on track with per-run pace, adds a split-time matrix, and says what sector
  lines unlock when a recording has none (#267)
- **Inspect this number…**: a lap time, split or corner best re-derived from its raw fixes (#263)
- Export any lap, every lap or the whole session; 9:16 and 1:1; overlay-only with alpha (#262)
- A per-second GPS-quality strip under the scrub bar, and DATA TRUST's gyro closed-lap check (#261)
- A **session record** per recording: conditions, tyres, pressures, setup; Library columns (#258)
- Chart tools: a datum cursor (D), window statistics, and N to tour the lap's biggest losses (#257)
- Slow motion (0.25×–2×), with map and charts locked to the frame; a ⌘K command palette (#256)
- Coaching says if you have driven a corner at pace before, and abstains inside its spread (#255)
- Stats ▸ **DISTRIBUTIONS**: time at speed and at lateral g, fastest vs slowest quartile (#254)
- Map line mode **Δ rate**: where time is being lost or gained right here (#253)
- The camera's 200 Hz gyroscope is read for the first time, as a measured yaw-rate channel (#250)
- A themed error report, shown once per distinct failure; repeats are logged instead (#238)
- Stats names the baseline each "loss" is measured against, and reconciles its three answers (#237)
- The share card, laps CSV and a new stats HTML report state the ideal lap's sample (#230)

### Changed

- The session-record form leads with Conditions and Kart no.; tyres, pressures and setup fold under
  "Own kart…", remembered once opened and always open when the record holds them (#386)
- Coaching ▸ Opportunities opens the Coaching tab full-window instead of a second copy of its
  ranking; the tab carries each row's entry/apex/exit bars and Jump wherever it has room (#384)
- The Stats page shows 6 PACE tiles instead of 10, one phase tile instead of three, and no SECTORS
  heading on a track with no sector lines; the friction circle sits under SPEED · G (#384)
- Accuracy re-proven on current footage: a Milton Keynes sprint (18 Sep 2026) locks to the circuit's
  Club Speed timing at σ 0.0247 s over 14 clean laps; the D24 rows stay, labelled June 2026 (#382)
- The Coaching tab shows its top three corners whole at the default window: an empty focus list is
  one line, and the summary above the table gives way before the ranking does (#381)
- The Stats "fix first" tile is now a line under STRAIGHTS that says what it measures (exit
  leverage) and names the corner the Coaching tab starts with, or agrees with it (#381)
- A built-in track you refined can be deleted, restoring Pacer's line, but not renamed (#362)
- The ideal lap's hovers quote figures re-measured on recordings Pacer can still open (#358)
- One name for grip, **Grip (est)**, on every surface (#353)
- Every grip surface says it compares laps of one corner, not corners with each other (#350)
- The map's colour ramp runs red → yellow → green, clear of the amber start line and glyphs (#340)
- Sentences spell the product "Pacer"; the formal name "Pacer Studio" is unchanged (#340, #355)
- The Library's privacy note is set at a readable 83-character measure (#340)
- Dragging the start/finish line is about twice as fast: Stats renders only when shown (#337)
- Coaching names both corners when it cannot separate its top two (#311)
- Every lap's corners are located by spatial match, which moves the ideal lap and coaching order,
  never lap times (#300)
- DATA TRUST states each recording's gyro-vs-GPS clock offset (0.48 / 0.46 s on D24) (#291)
- The friction circle states its two smoothing windows (0.15 s lateral, 0.35 s longitudinal) (#264)
- Honesty copy reads its numbers live; ⚠ means "don't trust this" everywhere, gains wear ▲ (#237)
- The welcome screen hides Open demo when no demo clip resolves offline (#232)
- The g-meter overlay is a dot, a trail and one number, and absent without an accelerometer (#231)

### Fixed

- The session log now keeps the Python stack of a native crash, and 58 failure reports that only
  reached a terminal — which a Pacer opened from Finder does not have (#387)
- The map dot, speed readout and exported overlay no longer run up to ~0.1 s ahead of the video:
  they show the GPS sample nearest each frame, and the GPS delay is no longer overstated (#383)
- Two Pacer windows (or Pacer and a tool) saving at once can no longer wipe the Library, marks,
  session records, tracks, focus list or prefs; an unreadable one is logged and kept as .bak (#380)
- A damaged recording whose metadata claims to last for years no longer loads for hours, and opening
  another recording or quitting now stops a slow load instead of waiting for it (#378)
- One damaged byte in the camera's name no longer stops an otherwise intact recording opening (#378)
- Opening one chapter no longer replaces the whole recording's Library row, or its PB; rows from
  before 18 June that split one recording in up to three are merged into one (#375)
- Saving, deleting, forgetting, clearing or restoring a session record now updates the Coaching
  page's focus verdict at once, not only after the recording is re-opened (#373)
- A VideoToolbox export that starts slowly no longer falls back to libx264 (#367)
- A slow export no longer says the disk is full: ffmpeg's "No space left" is checked on it (#365)
- A lift is no longer read as a brake: strings of one-sample blips were 5–7 % of brake glyphs (#357)
- The map's video marker is magenta, a hue no line mode paints; a "GPS poor" mark is red (#356)
- laps.csv is ASCII again; exports name a degraded clock in the chip's word; a no-GPS recording
  stops asking for a start line (#354)
- The Brake/Throttle band paints each braking zone whole; 36.5–50 % of zones were split (#349)
- The corner-match copy says each lap's drift is removed before the 3 m test, and stops saying
  Coaching counts interpolated corners (#342)
- Dropping a folder no longer offers Pacer's own exports as recordings to open (#338)
- An interpolated corner time or speed never counts as a measurement: Stats, Corners, the ideal
  lap, coaching and brake points count matched cells only (#331, #339, #352)
- laps.csv and the report list each lap's interpolated corners in `corners_interpolated` (#339)
- The rotation cross-check no longer says DISAGREES on every clockwise recording (#334)
- A piece of a lap no longer counts as a lap, and every excluded lap says why (#325)
- An unknown track no longer opens as quarter-laps (SD_30_08: 25 × 13 s pieces, not 23 laps) (#322)
- Published tables that code changes had moved are re-measured, and tests derive the prose from
  them (#274, #319, #321, #324)
- The channels CSV's `t_media_s` held telemetry time; now `t_telemetry_s` and `t_video_s` (#320)
- The note under a corner time no longer names a drift gate the app no longer has (#310)
- The g-meter dial reads the accelerometer on its content's own clock, no longer ~0.39 s behind the
  speed beside it (#301, #309)
- Every GPS-derived overlay was ~0.46 s late against the picture, in the app and in exports (#301)
- The provenance panel labels a lap time's window in telemetry seconds, not media; a shorter window
  crosses `without_gps_lag()`, per `p5_clock_crossing_scale` (#306, #318)
- A recording with no GPS no longer claims the GPS9 true clock (#296, #304)
- A greyed-out menu item says why on its own label and in ⌘K, where macOS shows it; a stray
  ellipsis is gone (#293)
- An exported clip holds every frame it planned, and a render that runs dry is refused (#292)
- The export progress bar no longer freezes short of the end (#305)
- The map key paints both timing lines it names, and a corner's ring wears the accent (#294)
- A coaching row's reason and its phase split are measured in the same corner window (#289)
- The Stats page no longer names an accelerometer or a braking window a recording lacks (#288, #297)
- Degenerate states say what removed the laps; five number-story frictions are fixed (#247, #287)
- A recording whose gravity disagrees with its accelerometer is refused, and says why (#277, #283)
- One rule for the "session best" ★ on every surface; excluded laps count out of one total; the
  report names no best on an unconfirmed line (#281)
- An overlay export on provisional timing says so in the frame (#276)
- The Stats page says which filter each braking number reads (#276)
- Coasting read 5.9 % / 4.5 % of the real figure (GPS noise); it now reads 2.8 s a lap (#275)
- A lap with a stop of 3 s or more no longer counts as a clean lap (#271)
- A corrupt session-record store that still parses as JSON is backed up before it is replaced (#270)
- Video seeks convert GPS time to the media clock; the two drift up to 0.17 s apart (#266)
- Coaching and Stats ▸ BRAKING give one "brake later" figure, the clean-lap median (#265)
- The inferred rotation channel no longer divides by one distance and multiplies by another (#259)
- A chapter starts at the end of the previous chapter's video, not its telemetry (#252)
- The exported map inset fits the track; 40 % of its box was empty (#246)
- The PB chart's empty state no longer covers its one point; Jump buttons are not clipped; the hero
  Δ stops resizing (#244, #245, #290)
- A GPS-dropout lap can no longer win a corner's session best (#242)
- A full disk fails an export at once instead of re-rendering it first (#240)
- A failed library or timing-line write says so on the status bar (#239)
- Coaching's phase bars are read off the lap's own clock and add up to the corner time (#236)
- The ideal lap's headline was ~44 % projection artifact (#228)
- The ⌘⇧S stats dashboard composes at width, and chart axis titles are legible (#227)
- A recording could be its own previous best, and the PB toast fired only once (#226)
- A second successful File ▸ Open could strand the window (#225)
- The video export no longer builds a widget on its worker thread (#224)
- A sibling file that isn't video no longer kills the whole recording (#223)
- One bad byte plus any write no longer wipes every preference (#222)

## [0.2.0] — 2026-09-06

Everything merged since v0.1.0 — 203 pull requests, 477 commits — grouped by theme.

### Added

- **The ideal lap is a plan now, and it says what it was built from.** With the theoretical best
  finally a lap nobody drove (see *Fixed*), Stats gained an **IDEAL LAP** block under PACE: the
  target, the gap it claims against your best, and beneath them the **decomposition** — every
  corner and straight the composite is stitched from, the time your best lap gives away there, how
  many of your clean laps have already driven that segment at least that fast, and the lap that set
  the mark. The gains over every segment sum *exactly* to the headline (residual < 1e-14 on all
  five test recordings) and the note under the table accounts for the rows below its 0.05 s floor,
  so the table and the tile above it always add up. Rows rank by gain × beat-rate and both factors
  are columns, so the order is checkable by eye. The block replaced a tile that had been *hidden*
  on every recording the owner has: it used to gate on "this session has sector lines", which is
  the state of none of them.
- **The ideal lap discloses its sample, because it is an order statistic and not a floor.** A sum
  of per-segment minima falls as a session accumulates laps: measured over 200 random subsets per
  lap count, D24's three chapters read **67.957 s at 5 laps and 66.563 s at 65**, still dropping
  0.38 s per doubling with the decrement *growing* — same driving, same recording, a gap that
  prints −0.90 s or −1.64 s depending only on how long you stayed out. Nothing on screen said so.
  Now the tile's caption carries the lap count, a sample line names the donors and the partition
  ("Stitched from 18 of your 65 clean laps, across the 12 corners and 13 straights pacer found
  here"), the hero's `vs ideal` chip — the only ideal surface with no prose beside it — appends the
  same counts, and both tooltips carry the mechanism and the rate. The Library gained a fifth
  column, **Laps**, from a `lap_count` every entry has stored since schema v1 and never rendered.
  The ideal column stays sortable: the *best lap* is a minimum over the same laps and falls
  0.033–0.221 s per doubling — on two of five recordings it is the more sample-dependent of the two
  — so un-sorting one while ranking the other would advertise a distinction the numbers do not
  support. The confound belongs to the row, so the row states its sample.
- **A control vocabulary in `studio/widgets.py` + `studio/theme.py`** (mostly developer-facing) —
  one way to build each of the three things the app clicks on, replacing nine hand-rolled copies.
  `icon_button()` is the single square glyph button (it replaces two undeclared size families,
  26x24 with a 15 px glyph and 32x30 with an 18 px glyph, *neither of which painted what it said*:
  a stylesheet `min-height` on a blanket selector REPLACES a widget's own minimum, so the four ⛶
  panel buttons stood at 26x28 and the five video-transport buttons at 32x28). `ToggleButton`
  is the single checkable control — the "setCheckable + recolour the glyph in a `toggled` handler"
  pattern appeared seven times in four files, and six of the seven disagreed with the others about
  the height an iconed toggle ends up at, whether the OFF glyph is tinted or left at the icon
  helper's default, or whether the ON colour is a token or a palette ACCESSOR resolved at paint
  time. `chip()` + the new `[role="Chip"]` rule are the single pill. New theme roles retire the
  fourteen labels that each spelled `color: <text_dim>` out for themselves: `Note`, `Hint`,
  `Title`, `Tagline` and `KeyCap`, plus rules for the four `objectName`s that had a name and no
  rule at all (`LoadingCancel`, `LapExcludedStrip`, `LapExcludedList`, `PBToastShare`) and for the
  map's action notice and the video scrub bar, which were being styled from strings inside their
  view files.
- **`tests/test_inline_styles.py`** — the control half of the guard, beside the colour
  (`test_contrast.py`) and dimensional (`test_design_system.py`) ones: inline `setStyleSheet` sites
  outside `theme.py` are down from 34 to 7 and every survivor is named in prose as a PER-DATUM
  colour a stylesheet cannot express; no new bare `color:` may creep back (and an exempt merge must
  write a qualified selector, or be a leaf label, because an unqualified `color:` cascades to a
  widget's children); every `objectName` and `role` really has a rule; all eight icon buttons are
  one `theme.ICON_BTN` with one `theme.ICON_PX` glyph, measured on the real view at both shipped
  window sizes; and `setCheckable(True)` on a button belongs to `ToggleButton` alone.

- **A spatial design system in `studio/theme.py`** (developer-facing plumbing) — the dimensional
  half of the token set the colours already had: a 4 px spacing scale with one 2 px sub-step
  (`SPACE_XXS`…`SPACE_3XL`), three radii by role (`RADIUS_S/M/L` — controls, cards, large
  surfaces), declared sizes (`CTRL_H`, `ICON_BTN`, `PANEL_HDR_H`, `TOOLBAR_H`, `HIT_MIN`,
  `BORDER_PX`, plus the pre-existing `SPLITTER_HANDLE_PX` / `FOCUS_RING_PX` folded in), and two
  helpers that DERIVE the awkward numbers instead of nudging them — `ctrl_content_h` (a QSS
  `min-height` is a content box, so a control that must paint at `CTRL_H` computes what to declare)
  and `focus_pad` (the padding a `:focus` rule gives back so the thicker ring cannot move the outer
  box). The theme's own stylesheet is migrated onto the scale: 21 distinct px values → 16, 7 border
  radii → 3, 17 padding pairs → 7, and the two hand-computed `5px 11px` / `4px 9px` focus paddings
  are now generated. The type scale gains a fourth defined step (`EMPHASIS` 15, promoted from
  `stats_panel.TILE_VALUE_PT`) and `CAPTION` moves 12 → 11, so the four sizes are 11 / 13 / 15 / 22
  instead of three sitting within two pixels of each other.
- **`tests/test_design_system.py`** — the dimensional guard beside the colour one: every
  padding / margin / border-radius / min-height in the theme's stylesheet must be a token or a
  stated derivation of tokens (a `min-height` is checked by reconstructing the outer box it
  actually paints); an AST walk over `studio/` for hand-picked `setContentsMargins` / `setSpacing`
  / `setFixedHeight` / `setFixedSize` values, labelled by the class and method that owns each, with
  the not-yet-migrated view surfaces in a prose-justified exemption list; and a live check that a
  real button, combo box and tab bar all paint at `CTRL_H`.

- **Session Statistics page** — a third page on the lap panel's **Laps | Corners | Stats**
  toggle (⌘⇧S or View ▸ Session statistics opens it as a full-window dashboard): session
  totals (time on track, moving time, distance, wall-clock window), the pace distribution
  (best / median / σ / race pace / consistency rating / laps-within-1% / a robust
  Theil–Sen trend), top-speed & peak-g tiles, a **g-g friction circle** with the
  demonstrated-envelope ring, brake/coast reductions, per-sector best/median/σ, a per-lap
  channel table, a sortable **corner-by-corner report** (worst corners tinted; rows ring
  the corner on the map), the **entry/apex/exit phase-loss** headline ("where the corner
  time goes"), **braking repeatability + commitment** per corner, the **straight-line
  report** with trap speeds and the exit-leverage **FIX FIRST** tile, a coaching digest
  ("median lap · top 3 fixed" — the projected lap), and a **DATA TRUST card** surfacing
  the IMU↔GPS cross-check that was previously stdout-only.
- **Coaching front door** — the persistent top-3 opportunities panel under the lap table,
  the Δ-to-ideal hero readout, corner time-loss attribution (entry/apex/exit thirds), the
  braking-point optimizer ("you can brake ~N m later"), a synthetic brake/throttle band
  under the speed chart, the continuous ideal-lap delta, and grip-utilization map
  colouring.
- **Trust & honesty surfaces** — provisional-timing chrome for unverified start lines, the
  data-quality signal (media-clock fallback / dropped-fix fraction), honest ESTIMATED
  labelling on derived channels, colour-blind-safe cues, the "new personal best!" moment,
  and 1-based lap numbers everywhere.
- **Sharing** — the one-tap shareable lap-card image (with an honesty gate) and clean map
  exports.
- **Library v2** — trustworthy PB history per track, search, schema-bump backups,
  last-folder memory, and a guard against merging unrelated dropped recordings.
- **Tracks** — the track database (auto-detect + File ▸ Save as track), geometry
  track-match for unknown tracks, the peak-speed start-line heuristic, opt-in
  hill-compensated brake coaching, and an Elevation map channel.
- **Layout** — per-panel maximize (⛶ / double-click a header), window full screen (⌘⌃F),
  the fullscreen-video gesture, the calm-default left column (collapsible coaching +
  View-menu hide toggles), the ⊘ excluded-laps strip, and the welcome drop-zone with
  drag-and-drop import.
- **Speed units** toggle (km/h ↔ mph), persisted preferences, and an undo for start-line
  edits + a privacy disclosure / forget-recording flow.
- **Packaging & infra** — macOS .app/.dmg packaging (PyInstaller) with a build-only CI
  smoke, off-thread cancellable session load, bulk IMU bindings, the synthetic
  golden-equivalence CI gate, and the branded app icon + QApplication identity.

### Changed

- **Every surface that shows the ideal lap reads the one ideal, and stops apologising for it.** Six
  of them described, hid or duplicated the number the old maths produced. The hero's note explaining
  that `Δideal` is "structurally zero on your best lap" is gone — on the default selection it now
  sweeps 0.00 → +1.64 s across a D24 lap, so the apology was documenting a defect rather than a
  property. (The Δ-to-*best* note stays: that one is still measurably 0.000 s for the whole lap.)
  The Library's "Theoretical" column is **Ideal lap** everywhere the app writes prose, while the
  `laps.csv` trailer keeps its old label because that one is a machine-readable contract. The
  ideal's display clamps at zero and now says so on hover exactly when the clamp is doing visible
  work: inside a segment the ideal replays its donor's pace, so a lap that brakes later can be
  transiently ahead — measured over 420,088 samples on five recordings the floor is −0.159 s on
  2.09 % of them, and the shipped hero had been printing a minus sign on up to 4.02 % of frames
  under a colour ramp that asserted the gap could never go negative. And the three states where
  there is no composite to show — one lap donating every segment, no corner partition at all, no
  ideal on the session — now disable the surfaces that cannot answer, with the reason, instead of
  printing `+0.00` or a bare em dash one level down.
- **Every surface in the app is on the spacing scale** (mostly internal). The dimensional guard
  shipped with a migration backlog of eight exempt surfaces; it is now empty, and the exemption set
  is pinned at zero so the next off-scale literal has to be argued for rather than excused. The last
  eight were the Help/About/Privacy cards, the export-options dialog, the loading card, the
  excluded-lap strip and the coaching phase bar, all excused together as "prose surfaces with their
  own typographic measure … off the scale and off it *consistently*". They were not consistent —
  20/18/20/16, 12/10/12/12 and 16/14/16/14 for the same job — so instead of a second scale each
  surface now states which kind it is: the two copy cards take the reading inset `SPACE_XL`, the
  Shortcuts reference and the export dialog take control spacing because they are a table and a
  form, and the loading card takes `SPACE_L` between its three groups because it is glanced at and
  clicked, not read. Visibly, the copy cards gain a little air (the About card is 22 px taller, the
  privacy card 52) and the excluded-lap strip loses 6 px, giving those pixels back to the lap grid.
  The guard also now watches `setHorizontalSpacing` / `setVerticalSpacing`, which it had never
  looked at — that is how the Shortcuts card kept a 6 px row gap through a phase about gaps.
- **DATA TRUST is a list of facts, not a paragraph.** The card was a single word-wrapping label
  holding up to seven `·`-separated sentences joined by newlines — the densest block on a page
  otherwise made entirely of values-with-names, and the only thing on it you had to read rather
  than scan. Each fact is now its own row: a dim term on the left ("Timing", "g-meter", "IMU↔GPS
  cross-check") and its value on the right, wrapping inside the pane so nothing can be cut again.
  The trust-BREAKING facts — an unconfirmed start line, an unknown track, laps left out of every
  statistic, in-lap GPS dropouts — lead the card and are marked ⚠, so it can no longer read the
  same on a session where three of them are wrong and one where none are. Every sentence is the
  one that shipped; nothing moved into a tooltip, and in particular the IMU↔GPS lateral GAIN is
  still stated on the surface.
- **The Stats page's spacing is on the design scale.** The tile grid's 18 px columns and 1 px
  value-to-caption gap, and the page's 6 px block gap, were the last off-scale dimensions on this
  surface; they are now `SPACE_L`, `SPACE_XXS` and `SPACE_XS`, and the stat tile itself has moved
  into `studio/widgets.py` as `Tile` so the Library and Coaching pages can use the same object.

- **Visible control changes from the control-vocabulary pass.** Icon buttons are one 28x28 size
  with a 16 px glyph, so the four ⛶ panel buttons grew 2 px wider and the five video-transport
  buttons lost 4 px of width and 2 px of glyph — the transport row now agrees with the "Compare"
  button beside it, which the old fixed height had been standing 30 px tall against every other
  control's 28. The charts toolbar's "vs ideal" is a real amber CHIP rather than a plain button
  borrowing the generic checked state, so it reads as the reference the hero number is measured
  against rather than as a third overlay switch. The About card's name and the privacy card's
  heading share one `Title` style at the type scale's 22 px (the privacy heading was an 18 px step
  no scale declared). The PB toast's "Share your PB →" now stands at the same 24 px hit floor as
  the two buttons beside it instead of 4 px taller. The export dialog's size/quality hint ranks
  below the description by SIZE rather than by `C.text_muted`, the 3.17:1 token the colour contract
  reserves for disabled chrome.

- **Every panel now wears the same header, and its controls have a row of their own.** The four
  panels used to stand at four different heights — nothing declared one, so each header came out as
  tall as whichever control it happened to hold. They are now one declared height, with the panel's
  name (or its tabs) on the left, its live readout beside it and the ⛶ maximize button on the right,
  in all four. The map's line/snap/sector controls and the charts' toggles moved to a toolbar
  underneath. The visible payoff is on the **charts panel**: its header used to be so crowded that
  it hid things to survive — at the app's default window the two chart toggles showed as bare icons,
  and on a narrower window the panel lost its own title entirely, leaving a Δ number over an unnamed
  chart. Nothing hides any more. **Brake/Throttle** and **Ideal lap** keep their labels at every
  window size, the chart's Δ baseline is always named, and you can drag the lap table **≈200 px
  wider** than before. The map and charts panels each give up ~32 px of height for their toolbar.
  The Coaching page's summary strip matches the header above it, which costs it one listed corner at
  small window sizes (the full ranking is still under **Coaching ▸ Opportunities…**).
- **The lap panel is a real tabbed panel** — one native tab bar (**Laps · Corners · Stats ·
  Coaching**, digits 1–4), every page at the panel's full height. The under-table coaching +
  consistency strips (and their height caps, collapse chevrons and View-menu hide toggles)
  are gone: coaching is a full tab, the consistency content lives in Stats (trend sparkline +
  the corner σ/tint columns). The active tab and any grid-splitter drag now persist across
  reloads and relaunches.
- `Session` decomposed into injected services (`Bests`, `CornerModel`, `DrivingChannels`,
  `Timeline`, `SessionStats`, the map render cache); `app.py` slimmed via extracted
  workers/overlays; compare-mode ownership unified under `CompareController`.
- Docs pivoted to the portfolio/craft showcase: the moat-first README, the GitHub Pages
  landing, `docs/ACCURACY.md` (the transponder-validation story), `AGENTS.md` as the
  single agent front door, and `studio/README.md` as a full module map.
- Contributor-governance boilerplate and dead ImGui-era config removed (the solo-dev +
  agents posture).

### Fixed

- **The "ideal lap" had never once shown a lap nobody drove.** On every recording tested it came out
  *byte-identical to the best lap* — 68.20060941901284 s against 68.20060941901284 s on D24's three
  chapters, and the same equality on all five, in both implementations, by construction.
  `ideal_lap_elapsed()` took the pointwise minimum of *cumulative elapsed* on a 400-bin
  normalized-distance grid; but every lap starts at elapsed 0 and every lap ends at `s = 1`, so the
  minimum at the flag **is** the best lap time. A theoretical best is `∫ min(rate)`, and this
  computed `min(∫ rate)` — a curve that banked time mid-lap and handed all of it back at the line.
  The sum-of-best-sectors path degenerated for a different reason: sector lines default to none, a
  lap with no sector line is one sub-sector whose split is its own lap time, and on D24 that
  "theoretical best" landed **0.136 s slower than the best rolling lap** — a target already beaten.
  Downstream, the hero `Δideal` (the app's largest text, at 22 px) carried nothing Δ-to-best did
  not, the share card's gap was structurally zero so it always printed *"level with your ideal
  lap"*, and the Library's Theoretical column was a byte-identical duplicate of the Best lap column
  beside it.

  Both are now the **corner/straight composite**: per segment of the 2N+1 corner-and-straight
  partition, the fastest you drove it across your clean, dropout-free laps. `segment_times()`
  asserts a lap's segments sum *exactly* to its lap time, so stitching one lap's best corner 3 onto
  another's best back straight double-counts nothing and drops nothing — the guarantee the sector
  path never had, where each lap projected the same midpoint onto its own odometer and the pieces
  tiled nothing. On D24's three chapters the ideal is **66.563 s against a 68.201 s best: 1.637 s
  on the table, drawn from 18 donor laps of 65**; 1.141 s on Sandown, 0.939 s on one D24 chapter.
  Ten of the 25 segments carry more than 0.05 s and hold 1.387 s of the total. It is not
  noise-mining: split-half over disjoint halves of the laps lands at 67.977 / 68.078 s, leave-one-
  lap-out spreads 0.075 s, and even a *second*-best-per-segment composite is 0.658 s under the best
  lap. Three details earn their keep — a lap donates a segment only if it carries at least half that
  segment's reference span (the boundary projection can collapse a real segment to zero width on one
  lap, which a naive minimum banks as free time nobody drove: 1 cell in 885 on Sandown, worth
  0.111 s of a claimed 1.252 s); between the partition edges the curve follows its **donor's own
  profile** rather than a straight line (drawing a 163 m / 9.9 s corner as a line sent the live
  Δ-to-ideal to −0.87 s on 18.4 % of samples); and a session where one lap wins every segment, or
  where no corner is detected at all, is *detected and withheld* rather than silently republished as
  the best lap under another name.
- **A video export of a lap that crosses a chapter boundary is no longer a second out of sync.**
  Any lap whose window spans two GoPro chapter files decodes through ffmpeg's concat demuxer, and
  that path used to position itself with a concat `inpoint` at the lap start. `inpoint` is
  keyframe-granular: the picture began at the keyframe at or *before* the lap, up to a whole GOP
  early, while every burned-in overlay frame was stamped from the requested time exactly — so the
  speed, the Δ and the lap clock described a moment up to a second later than the footage under it, for
  the entire clip. Measured on the real three-chapter test recording against the chapter's own
  frames, exact-pixel: **0.956 s early on lap 22, 0.193 s on lap 47** (it depends on where in the
  keyframe interval the lap begins), with no run-up and with 10 s of it alike. The span
  now declares each chapter's duration in the concat list — which is the only thing that makes a
  concat input seekable, and which pins the concatenated clock to the same numbers the app's global
  clock is built from — and seeks it with the ordinary accurate seek the single-chapter path
  already used. The first frame is now the frame that was asked for, byte for byte, and the audio
  moves with it. Laps that sit inside one chapter are untouched. As a side effect the export's
  up-front "window past the end of the footage" guard starts working on seam-crossing laps: the old
  list made ffprobe report no duration at all, so that check had been silently skipping.
- **Nothing burned into an exported clip can spill out of the pill behind it, and the audio can no
  longer cut the video short.** Fitting both HUD pills to their own ink left the width *budget*
  load-bearing, and the budget was an estimate re-derived from the same series the painter reads
  under different conventions — two functions sampling one series two ways, which is the shape of
  both overflows. The speed budget masked `tt < t1` while the per-frame lookup is a *ceiling*
  search, so every frame past the last in-window sample read the first sample at or after the end:
  at 10 Hz GPS and 30 fps that is the last two or three frames of every clip, measured at **+9.57 px
  of ink outside the readout pill**. The Δ budget sampled its window with the endpoint excluded and
  so never asked about the instant a lead-out *freezes* on — **+6.59 px outside the strip pill, held
  there for the full 10 s**, glyph without its dark backing. Rather than patch two estimators, the
  budget now asks the painter: it walks the render's own frame times through the render's own lookup
  and the painters' own run builders, so the set the pill is measured against *is* the set the
  compositor draws. Four estimators and two fallback constants are gone; exactness costs 28.5 ms on
  a 90.6 s lap (0.03 % of the render) and moved 0 of 378 real D24 pill widths. Separately, a clip
  clamped to the end of the footage delivered one frame fewer than it promised — not the decoder,
  which wrote every frame it was asked for, but the muxer: `-shortest` ends the file with the
  shortest stream, and a GoPro chapter's audio can be shorter than its video (D24 chapter 3: video
  1590.005083 s, audio 1589.994667 s), so the last video frame was dropped and the progress bar sat
  at 100 % over a clip 0.011 s short. The audio is padded with silence now, making the video — the
  stream whose length the export promised — the shortest one: 480 of 480 frames at exactly
  16.000000 s.
- **Running pacer no longer writes into its own source tree — and a frozen `.app` keeps its combo
  chevron.** Applying the theme rendered the QComboBox chevron to a PNG and saved it over a
  *tracked* file on every boot, so merely launching the app, or running any test that themes a
  QApplication, left `git status` dirty. "Write it only when the bytes change" would have been the
  same bug with a smaller window: the committed bytes reproduce only offscreen at 96 dpi — which is
  exactly how the test suite runs, and the only reason this survived — while a normal desktop boot
  writes a different `pHYs` chunk and a Retina one writes a different 48×48 image altogether. The
  file was never a cache either; nothing ever read it back. Its real lifetime is one process, so it
  is rendered into a per-process temp directory the interpreter removes on exit and the tracked PNG
  is deleted. Two pacer windows at different device pixel ratios can no longer fight over one file,
  and inside a read-only signed bundle — where the save simply failed and the stylesheet fell back
  to the native arrow — the chevron the app designed is finally the one it draws.
- **Both Δ columns on the Corners tab keep their names in a narrow panel.** A "Δbest" (seconds)
  column and a "Δapex" (km/h) column could paint the same bare `…`, leaving a reader no way to tell
  which was which. Two causes, both closed. The width the budget buys for a header was computed as
  the advance of `Δb…`, which is the widest box at which the `b` is *lost* — Qt keeps the prefix
  that fits strictly inside the box minus the ellipsis — so a column granted exactly what it asked
  for still painted `Δ…`; the width is now derived and then checked against Qt's own elide. And the
  budget's fallback was all-or-nothing: one column the panel could not afford dropped the stems of
  all eight, which is why the app's own minimum window size showed both Δ headers as `…` while a
  horizontal scrollbar was already up and the fallback was buying nothing. It now grants every stem
  when the table already overflows, and otherwise spends what slack there is on the headers that
  can be mistaken for each other first. Swept across every window width from 973 to 1440 px, the
  two Δ headers are now distinct at all but 22 of them, where they were identical at 227 — and the
  scrollbar appears at exactly the same widths as before.
- **The personal-best celebration no longer jumps across the window.** On every real load the card
  was shown at the bottom centre of the *window*, over the Δ-to-ideal chart, painted there six or
  seven times across ~130 ms, and then moved 462 px onto the lap panel where it belongs. The card
  was being shown before the newly-built view had been laid out, so the first placement — and the
  one on the next turn of the event loop — both fell back to the whole window. The card now waits
  for a placement it can trust before it appears (the anchor genuinely is not final until the grid
  splitters restore, 120 ms in), so it is drawn once, in the right place, and its dismiss clock
  starts when it becomes visible.
- **Help ▸ Keyboard shortcuts fits a small display.** The longest card in the app opened 733 px
  tall and refused any height below 717, with no scrollbar — so on the two smallest 13-inch scaled
  modes (1152x720 and 1024x640) the Close button and the HELP group sat off the bottom of the
  screen with no way to reach them. It was the one Help card built without the scroll column and
  85%-of-the-display cap that About and Your data & privacy already had. It now has both: measured
  on 615 / 695 / 775 / 900 px displays it opens at 570 / 638 / 706 / 717 px and scrolls for the
  rest.
- **The lap panel always shows all four of its tabs.** Dragged narrow, the panel used to hide part
  of `Coaching` behind a pair of scroll arrows — two 21x28 px buttons **overlapping each other by
  11x28**, both under the app's own 24 px pointer floor, and the only way to reach a tab you could
  no longer see. The cause was not the arrows: the left column carried a hand-written 280 px
  minimum width, and Qt takes an explicit minimum *instead of* what a widget's contents need rather
  than merging the two — so at that floor the header handed a 240 px row of tabs 228 px and Qt
  raised the arrows to cover the shortfall. The column's floor is now the one Qt derives from the
  panels themselves (292 px), which costs the window 12 px of minimum width and means the arrows
  are never needed at any size the app can be driven to. They are still there as the fallback for a
  future fifth tab or a wider font, and they are now 25x28 each, sharing only the single pixel Qt
  makes two adjacent buttons share.
- **"Share your PB →" shows the keyboard where it is again.** The personal-best card's primary
  action — the one that saves the shareable lap card — painted **zero** changed pixels when the
  keyboard landed on it, while the ✕ and the progression link beside it changed 36 and 656. Its new
  `objectName` rule declared a `border`, and in Qt's stylesheet cascade an ID selector outranks the
  shared `[variant="primary"]:focus` ring, so the ring was never drawn: a keyboard user could not
  tell they were on the button the card exists for, on a card that deletes itself after six
  seconds. The ring is back (512 changed pixels, with the control's box unmoved). The same trap had
  taken the **load card's Cancel button** — its only control — down to 0 changed pixels of 186x28;
  that one is fixed here too, and a new guard now fails the build for any future `#Name` rule that
  borders a focusable control without declaring its own `:focus`.
- **The personal-best card lands on the lap grid, not across the Δ chart.** It was supposed to
  appear at the bottom of the lap panel's body. On the app's own load path it never did: the window
  builds the new view and celebrates in the same breath, before Qt has shown that view, so the card
  fell back to "somewhere in the window" and landed at (571, 792) — 449 px from the lap panel,
  covering 298x86 px of the Δ-to-ideal chart, on first load and on every reload. The card now
  re-asks where it belongs once the layout has settled, and follows its panel if the window is
  resized while it is up.
- **The Corners table's `Δbest` header no longer elides to a bare `Δ…`.** At 1280x800 the column
  carrying lap-time deltas painted a delta sign and an ellipsis — no letter — next to a km/h column
  reading `Δa…`. Both Δ columns now ask for the width their header needs to keep naming them, taken
  from the slack the other columns are holding above their own values, so nothing a column *shows*
  is squeezed to pay for it. The same rule keeps the lap grid's sector columns from painting `…`
  where an `S2` should be.

- **The panel headers and toolbars are visible again.** All four quadrant headers (VIDEO, the lap
  tab bar, MAP, SPEED · Δ TO IDEAL), both panel toolbars and the excluded-lap strip were painting
  the flat window canvas instead of the surface-coloured bar and 1 px separator the theme has
  declared for them since the app had panels — so the four quadrants ran into each other with no
  chrome between them, and the "double-click the header to maximize" target had no visible extent.
  Qt hands a stylesheet's background and border to a plain `QWidget` automatically but *not* to a
  `QWidget` subclass, which needs `WA_StyledBackground`; these bars used to be plain `QWidget`s and
  became subclasses when the panel chrome was consolidated. Measured from the window composite at
  1440x900: fill `#15181E` → `#21252E` and hairline `#15181E` → `#2D323C` on all six bars, 22,127
  changed pixels in the top 120 rows alone (19,201 at 1280x800).
- **The status-bar reference chip now shows its "unverified" caveat.** When a cross-recording
  reference is matched by GPS location rather than a confirmed track name, the chip is meant to be
  tinted as well as labelled — but the tint it applied was the exact colour the chip already
  painted, so the two states rendered identically (0 of 12,338 pixels differed). It wears the
  app's amber trust tint now, redundantly with the "— unverified" text it already carried.

- **The "new personal best" card no longer lands on the MAP panel's header — and it is a card
  now.** It was placed top-centre of the WINDOW, 16 px from its top edge: a rule from when the
  window was one picture rather than four panels. Measured on the shipped app at 1440x900 it sat at
  (579, 16, 281x96) — 36 px deep into the map's header (across the word "MAP"), over all 32 px of
  the map's toolbar and 20 px into the track itself; with the lap panel maximized it sat on THAT
  header instead, cutting the "Dist (m)" column label in half. It now sits in the LAP panel's body,
  bottom-centre: the panel whose ★ session-best row is the lap the card is announcing, and whose
  rows scroll, rather than the one canvas where every pixel is the racing line, the corner markers
  and the draggable start/finish handles. A collapsed lap panel (any other quadrant maximized)
  hands the card to whichever panel IS on screen, so a six-second celebration can never be placed
  off it. And it finally paints the card the theme has always drawn it: `#PBToast` has had a
  background, an amber border and a rounded corner since the moment shipped, and a bare `QWidget`
  honours none of that without `WA_StyledBackground` — so the "card" was transparent, which read as
  a card only while it happened to be over the map's empty top-left corner.
- **The lap and corner tables' numeric headers now sit over their own numbers.** `Time`,
  `Dist (m)` and `Entry (km/h)` — and all seven numeric corner columns — were CENTRED over
  right-aligned digits. Measured from the pixels at 1440x900, each header's ink ended 39 / 40 /
  42 px short of its column while the digits it names ended 13 / 12 / 12 px short: a label floating
  26-30 px to the left of its own data, and further on every extra pixel of column width (a
  maximized lap panel gives each data column 240 px). The app already enforced the opposite for the
  Coaching table. Column widths are unchanged to the pixel at both shipped window sizes. The lap
  grid's sort indicator moves out of the way rather than over the label: under a stylesheet, Qt
  stops subtracting the arrow's width from a header's text rect, so a right-aligned "Time" would
  have painted straight through the ▲.

- **The Stats page no longer clips DATA TRUST mid-word, and no longer scrolls sideways in its own
  quadrant.** Two widgets pinned themselves WIDER than the pane they live in — the widest report
  table to the exact width of its nine columns (730 px) and the friction circle to 2:1 around a
  fixed 220 px height (440 px) — and the larger of those became the scroll body's minimum. So in
  the 503 px quadrant the app opens at, the whole page was laid out 742 px wide and then had to be
  scrolled to: every section heading, every tile row and the entire DATA TRUST card was wrapping at
  a width the reader could not see, and the card's longest line ran 61 px past the right edge and
  stopped mid-number ("…longitudinal r=+0.82 · 3468"). At 1280x800 it was 119 px. Both widgets now
  size themselves from the pane — a report table takes `min(pane, its own columns)` and grows its
  OWN horizontal scrollbar when the pane is narrower, so no column is ever hidden without a bar
  saying so, and the friction circle shrinks with the pane instead of forcing the page wider than
  itself. Measured after: body width equals the viewport, no page-level horizontal scrollbar, and
  0 px of the trust card off-screen at 1440x900 and 1280x800, in the quadrant and maximized, in
  both palettes.
- **The charts panel's axis names are no longer sliced.** `speed (km/h)` and `Δ to ideal (s)` lost
  their left 2 px and `distance (m)` its bottom 5.8 px — at every window size, from 1440x900 down
  to the app's own 845x414 minimum, because the cause was arithmetic rather than a squeeze:
  pyqtgraph reserves `0.8 ×` an axis title's bounding height and then places the title 5 px further
  OUT than it reserved, and Pacer's 2 px focus-ring border on every chart leaves the last rows of
  the scene outside the viewport. The panel now MEASURES what its titles need and reserves it,
  rounded up to the spacing scale, so the budget follows the font instead of a constant chosen
  against one machine's. Measured after: 0 px of overflow on every title at both window sizes and
  at the window minimum.
- **The friction circle can state which way is braking again.** Its rotated y-axis title
  ("longitudinal g (− braking · + accelerating)") is a 304 px box and the axis is 173 px tall in
  the quadrant, so pyqtgraph centred it and cut 88 px off BOTH ends — including the word
  "accelerating". Both axis titles are now stacked over two or three short lines, which costs
  thickness the axis has to spare and saves length it does not, and both get the same measured
  gutter as the charts panel (the x title was losing 7.4 px through its descenders).

- **The status bar no longer spends window height on a chip nobody can see.** `QStatusBar` sizes
  itself from its children's size hints and counts a permanent widget that is merely HIDDEN, so the
  cross-recording reference chip — invisible on any session without a reference, which is nearly
  all of them — was costing the four panels 3 px between them (391/452/321/522 against
  393/453/322/524, measured on the real window). It is now added to and removed from the bar rather
  than shown and hidden.

- **A brake point on the map can no longer be mistaken for a corner apex, and the map key
  draws the glyphs that are actually on the map.** Giving each lap's brake glyphs their own
  SHAPE handed identity slot 1 the circle — which is the corner-apex dot, in the identical
  hue, so in compare mode two different marker classes drew the same mark. Slot 1 is a star
  now (mask distance 0.645 from the circle), the circle is reserved to the apex dots, and the
  key's "Brake point" row paints the real per-lap glyphs instead of one fixed triangle in the
  video marker's colour.
- **The Stats page's charts and the Library's PB progression keep their line weight on a
  Retina display.** A pyqtgraph pen width is in DEVICE pixels, so the sparkline, the friction
  circle's rings and grip envelope, and the PB line and its axes all drew half their design
  weight on the screens they are usually read on, while the speed/Δ charts beside them had
  already been fixed. The guard that was meant to prevent this walked a hard-coded list of two
  file names; it now finds every module that draws with pyqtgraph, and rejects a bare colour
  handed to `setPen` (an implicit one-device-pixel gridline pen) as well as a literal width.
- **Every stat tile paints its value larger than its caption again**, and the Stats page's
  notes, the coaching phase-bar numbers and the Library dialog's summary/privacy text are back
  at the sizes they were written for. The theme's base stylesheet rule carried a `font-size`
  that matched *every* widget, and a stylesheet font outranks a programmatic `setFont` — so all
  29 tiles painted a 13 px value over a 13 px caption where 15 over 12 was intended, and only
  colour separated "1:08.771" from "best lap". The app-wide default font now comes from
  `app.setFont()`, which a widget's own font wins against. Same cause: the Stats page's muted
  "provisional timing" target tiles only rendered italic after a *second* refresh, so the cue
  was missing on every single-refresh path.
- **The bundled track centerline is no longer armed as a gap-fill donor on circuits it has
  nothing to do with.** `studio/mk_centerline.json` traces one circuit (Daytona Milton Keynes),
  but the closed-loop fit that places it computed a residual, printed it, and handed the ring
  back regardless — so `LapRenderCache.donors_for` offered it on every session, and on a
  recording whose only valid lap has a dropout it was the *only* fill source. Measured on real
  recordings: on Sandown it fitted at 39 % of the size it takes on its own track (RMS 9.4 m,
  72 % coverage) and on an unnamed kart track at 30 % (RMS 6.0 m, 85 %). The fit is now an
  admission test — the ring is returned only when its shape actually matches (coverage ≥ 98 %
  and RMS ≤ 3 m, thresholds bracketing 65 real Daytona MK laps against 26 laps of two other
  circuits) — and a refusal simply removes the donor, leaving `gapfill`'s own dashed spline
  bridge. The Daytona MK behaviour is unchanged.
- **An exported HTML report is the same document from any Mac.** The report's figures are
  `QWidget.grab()` snapshots, which render at the screen's device pixel ratio, and they were
  embedded with no stated width — so the browser laid each figure out at its *device* width and
  the exported document silently described the machine that wrote it. Measured on one recording
  exported twice from the same 1512 × 982 logical screen: figures 917 px wide from a non-Retina
  screen and 1120 px from a Retina one (+22 %), the page 168 px longer, moving the page break in
  a print or PDF. Each figure now states its logical width, so the layout is identical
  everywhere while the extra Retina pixels stay in the file and keep the figure crisp when
  zoomed or printed.
- **Changing units or turning on colour-blind cues no longer kills the app after ordinary
  lap-panel use.** The Statistics page re-places its tiles into their grid whenever the column
  count changes — which its own scrollbar appearing makes happen the first time the page is
  shown — and handed each tile straight back to `QGridLayout.addWidget` while the grid still
  held it. Qt reacts to that by deleting the tile's existing layout item from *inside* the
  `addWidget` call, and one such pass over the page's ~30 tiles left the process in a state
  where the next burst of Qt-object destruction segfaulted: a View ▸ Units or View ▸
  Colour-blind-safe cues toggle, after nothing but tab switching, took the window down with no
  dialog and no chance to save. Each tile is now taken out of the grid before it goes back in.
  Measured on the reporting sequence: 7 crashes in 10 runs before, 0 in 12 after.
- **Turning colour-blind-safe cues on now recolours the brake-point glyphs too.** The glyphs on
  the speed chart and on the map trace are drawn from a cached colour, so they alone did not
  follow the flip: the best lap's curve turned colour-blind blue while its own markers stayed
  the standard palette's green — a hue that palette exists to remove — until you happened to
  click a lap. The palette refresh now re-pushes them.
- **Opening a recording no longer leaves a timer and a worker thread behind.** Every load left
  its loading-card `QTimer` and its finished loader `QThread` attached to the window for the
  rest of the session — one more of each per recording opened, with no plateau. Both are
  released now, the thread only ever from its own `finished` signal, so a cancelled or
  superseded load (neither of which stops the read) can never free one that is still running.
- **Chart and map lines are their designed weight on a Retina display, and the two
  colour-blind cues that stopped short now reach the surfaces they missed.** pyqtgraph
  builds every pen `cosmetic`, so its width is in DEVICE pixels and Qt never scales it:
  measured on a fixed 1512x982 logical screen, the Δ-plot gridlines drew 1.0 logical px at
  DPR 1 but 0.5 at DPR 2, the always-on best-lap trace and its legend swatch degraded to
  near-invisible hairlines, and the map's rainbow ribbon halved from 3 to 1.5 logical px so
  its parallel strands stopped merging — in the window, in the exported HTML report and on
  the shared lap card. Every chart/map pen width now goes through `theme.line_width` and is
  re-resolved when the window moves to a screen with a different ratio. Separately, the
  hero Δideal readout — the largest text in the window — read the raw `C.behind` token, so
  it kept the standard palette's red in BOTH palettes (a render of it was byte-identical
  between them) while the Corners table below painted the same meaning in the colour-blind
  orange; and the brake-point glyphs were one filled triangle in six hues, two of which are
  a single colour for a deuteranope (CIE76 dE 1.27), so they now carry a per-slot SHAPE plus
  an outline that stops adjacent laps' markers fusing into one blob.

- **A reference recording is read the way its owner saved it, and a copy of the open
  recording can no longer be its own reference.** Loading another recording as a
  cross-recording reference went through `Session.load` alone, which returns telemetry cut at
  the loader's auto-fitted start line — the line the owner had dragged and confirmed lives in
  that recording's sidecar and was applied only when the recording was opened in a window. So
  the same recording measured 740 m laps when opened and 199 m fragments as a reference, and
  the lap-length band refused it (0.27x) with advice to drag a start line that was already
  saved on disk. The restore is now one shared seam
  (`Session.restore_saved_timing_lines`) that both the primary open and the reference
  adoption call, so a reference is segmented exactly as opening it would segment it.
  Separately, "is this reference my own footage?" was decided purely by comparing file paths,
  so a byte-identical copy under another name (a duplicated folder, an external-drive backup,
  a re-download) was accepted as a reference against itself and every corner Δ printed
  "+0.00" as though it were a measurement. Identity now also asks an intrinsic question —
  the GPS wall clock at both ends of the recording plus its kept point count — and the
  downstream `reference_is_own_recording()` fallback no longer shares a predicate with the
  refusal: it can tell from the adopted lap's own numbers alone, so the Δ dashes hold even if
  both provenance checks are wrong.

- **A mis-dragged start/finish line always has a way back, and a saved track no longer
  vouches for a line that isn't its own.** Re-opening a recording used to lock a bad drag
  in for good — the undo stack died with the session, and nothing else in the app offered
  the auto-fitted line back (a 12 m nudge moved the session best 4.2%, silently). The
  history now carries across a re-open of the same recording, and Edit gained "Revert
  start/finish line", enabled only when it would move the line and itself undoable.
  Separately, `File ▸ Save as track…` followed by one Undo left every "verified" surface
  lit on the auto-fitted line the app had just called provisional: a track name now
  certifies only the geometry it was attached to. Undo also says which kind of line it
  restored, instead of naming the start/finish line after a sector-only edit, and the
  map's "⌘Z puts them back" plate retracts the moment ⌘Z is pressed.
- **The Library dialog now fits the privacy note it ships with, and never re-opens too small
  to show the library.** Naming `tracks.json` in that note made it 194 characters longer, but
  a word-wrapped label reports a *one-line* height to the layout — so the dialog's minimum
  size never grew, and at the smallest size a drag can reach the note needed 128 px in the
  83 px it was given: 45 px of it painted through the button row, taking both new sentences
  about `tracks.json` with it. The paragraph is now a `WrapLabel` (the wrapper the Help cards
  already use, promoted to `studio/widgets.py`), so the dialog's own minimum includes the
  height its text really wraps to. Separately, the size the dialog remembers had no floor: one
  drag to the corner stored a size showing 0.97 of one row of a 201-recording library, and
  every future open came back that way with nothing to undo it. What is *stored* is still
  exactly what the user left — the floor is applied to what *opens*, so the app is never
  caught silently forgetting a resize — and the library now opens showing at least five
  recordings, or as many as the screen allows.

- **Every surface that names the Δ baseline now names the one actually in use, and a
  recording can no longer be its own reference.** With a cross-recording reference loaded,
  the charts header, the Δ chart's y-axis and the Corners Δ column all still read "best"
  while the numbers under them were measured against another recording's lap — the chart
  legend, three inches away, named it correctly, so one panel gave two different baselines
  the same word. The baseline is now plumbed as a *kind* (best · ideal · reference), so each
  caption follows it (`Δ TO REF` / `Δ to ref (s)` / `Δref`), with the recording spelled out on
  hover. Separately, the reference picker happily accepted the recording already open:
  every other guard passes there, and the result was twelve corner rows of `+0.00` and a
  cross-compare pinning the same lap of the same file in both panes, all presented as
  measurements. That is refused now ("that is the recording you already have open"), and the
  two surfaces that had assumed a reference is always a *different* recording — the Corners
  self-Δ dashes and the compare same-lap badge — ask instead of assuming. Clearing the
  reference also ends the cross-recording compare it was the entire point of, instead of
  leaving a "REFERENCE" pane naming a recording the rest of the app says is gone.
- **The map no longer draws a reference racing line at the wrong size.** The cross-recording
  reference ring was accepted on its fit RESIDUAL alone, but that fit is a *similarity* fit —
  it is free to resize the loop — so a mis-sized reference was simply shrunk onto your track
  until the residual looked good: a real 190.6 x 124.8 m reference lap was drawn at
  54.2 x 72.1 m (scale 0.40) for an RMS of 4.33 m, a third of the 12 m tolerance. Both
  recordings are already measured in metres, so the fit is now gated on SCALE as well —
  the same +-10 % band the session already demands of a reference lap's length, applied
  symmetrically so the verdict cannot flip when you swap which recording is the reference
  (measured: every one of 163 real laps across two circuits fits at 0.964-1.035). And a
  reference whose line cannot be drawn is no longer silent: the map says so, says the faint
  line you can see is still your own best lap, and says the delta charts and lap table do
  still use the reference. The map's notice plate also grew to fit multi-line text instead
  of slicing through it.

- **The two ways back from a destroyed library or track database are now reachable, and the app
  says when it uses one.** Rewriting a `tracks.json` pacer could not fully read now warns and
  names the copy it kept, instead of reporting a successful save while the circuit list quietly
  got shorter; the Library's `Restore…` — the other half of `Back up…` — is now built and wired;
  and the privacy note names `tracks.json`, the file holding every saved circuit's coordinates,
  which `Clear library` leaves alone and `Back up…` does not copy.
- **Clearing the library can be undone.** “Clear library” wiped the whole analyzed history —
  every recording, track, best lap and PB progression — and kept no copy of it. The index
  backup only ever ran for a file the app couldn’t read or a newer one it couldn’t migrate, so
  the one destructive button you can reach from the UI was the one write with no way back — two
  buttons along from a “Back up…” that had no “Restore”. The wipe now copies the index to
  `library.json.bak` first, and the confirm says so and names the folder “Reveal in Finder”
  opens, so a mis-click is recoverable.
- **The library opens big enough to browse.** With 200 analyzed recordings the list was given a
  139-pixel viewport — 4.6 rows, 2.3% of the library — while the PB chart sat on its 150-pixel
  floor and then took a share of every pixel the window gained (260 px at 860 tall) to draw the
  same handful of dots; and a window you enlarged opened back at 720×600 the next time. The
  library now opens at 880×860 (clamped to your screen), the PB chart is held to a 150–200
  pixel band so the list keeps the rest, and a size you change is remembered.
- **Saving a recording as a track now updates everything it changes.** `File ▸ Save as track…`
  named the circuit and made the lap timing trusted, but only the trust strip over the map
  noticed. In the same frame the map canvas still painted the amber “drag to set start/finish —
  lap timing provisional” callout, the Laps table still showed the lap in provisional italics with
  its ★ best mark withheld, and the Library row still read “unknown track · provisional” — so the
  lap was silently missing from the PB progression of the track it had just created, until you
  happened to re-open the file. The same stale-library gap applied to a start/finish drag, which
  also left the library quoting the pre-drag lap times. Every one of those surfaces now refreshes
  with the trust flag.

- **A reference recording must now hold a lap the same LENGTH as yours.** "Load reference
  recording…" only ever checked that the other file was the same *track* — so a recording of the
  same circuit whose start line was in a different place, cutting it into laps 3.7× longer, was
  adopted as the Δ baseline anyway. Every "vs best" surface then reported the length difference as
  time: the session's own best lap plotted at **−35.4 s** on a chart whose x-axis had silently
  stretched to the reference's 740 m, and the Corners tab showed **7.37 s gained in one corner of
  a 13-second lap**, in green. The reference lap now has to sit within ±10% of your session's
  median lap distance — the identical band the app already uses to decide which of your own laps
  count — and a mismatch is refused with both lengths named ("counted laps here run ~203 m; the
  reference lap runs ~740 m"), the local best lap left untouched, and the fix pointed at: drag the
  start/finish line onto the right place and load the reference again.
- **Saving a track can no longer wipe every circuit you had already saved.** If `tracks.json`
  couldn't be read — a crash mid-write, a hand-edit through Reveal in Finder, or a file written by
  a newer build of Pacer — Pacer fell back to an empty database, and the very next ordinary
  **File ▸ Save as track…** rewrote the file from that empty view: three saved circuits went to
  one, with no copy kept, no warning, and a status bar that reported success. Every start/finish
  line, sector line and location anchor in that file was gone, and the recordings that used to
  auto-detect their track went back to "lap timing provisional". Now a save that is about to
  overwrite a database Pacer could not read in full copies the original to `tracks.json.bak`
  first, so nothing is ever lost silently — the same protection the session library has had since
  its own schema bump. A database written by a **newer** version of Pacer is no longer treated as
  corrupt either: its circuits are read as far as this build understands them and survive the
  downgrade, and dropping a single malformed circuit to repair the file now keeps the original
  alongside it.
- **Opening a second recording over one already loaded no longer bricks the window.** On any
  recording big enough for the "Loading telemetry…" card to appear (about half a second), that card
  replaced the live view — which destroys it — and the swap back to the newly loaded session then
  crashed on the remains. The window stayed on the card **forever**, with the recording it had just
  finished loading unreachable behind it and nothing but a Cancel button, plus a stale reference
  chip still naming the previous recording's reference. The only way out was to quit. The card now
  releases the view it replaces while that view is still alive, and every teardown step is guarded
  so a half-destroyed pane can never strand the window again.
- **Timing-line edits now show a wait cursor while they work.** Dragging the start/finish line,
  Add sector, Reset sectors and ⌘Z all re-segment the whole session synchronously — measured
  456–518 ms on a 66-lap three-chapter recording — and the window simply froze, with no cursor
  change, no status line and nothing on screen moving. The two gestures that *do* post a notice
  posted it after the freeze it was meant to cover. The cost scales with the session, so the
  recordings where you most want to place a line are the ones where the app went most quiet.
- The **overlay-video export** now obeys the same timing-trust verdict as the lap card. On a
  recording whose start line the app auto-fitted, `Lap card (image)…` and `Copy lap card` were
  correctly greyed out — and `Export overlay video…` beside them rendered a 40 MB clip with an
  unverified lap time burned across every frame and nothing anywhere saying it was an estimate.
  It now warns and asks before rendering (a provisional clip is still useful for reviewing your
  own footage; a silent one is not), naming the way out. `Save as track…` says the same thing in
  its prompt before promoting auto-fitted lines into the reusable track database.
- A recording with **no complete laps can no longer "export"**. `Lap times (CSV)` stayed enabled
  on a session whose own panels read "No complete laps found in this recording", wrote a 76-byte
  header-only file and reported success. All four data exports now switch off with the rest of
  the session, and every gated export action's tooltip states the **reason** it is off and how to
  fix it instead of describing a feature you cannot reach.
- The **HTML report** no longer mixes units on one page. Its embedded chart axis read
  `speed (mph)` and its map colour bar `17 … 54 mph` while the lap table 100 px below was headed
  `entry_kmh` — 13 of 29 columns — with `73.589` for the lap the app and the chart both called
  `45.7`. The report follows the unit you are reading on screen. The CSV exports are unchanged:
  they stay canonical SI (`entry_kmh`, `speed_mps` beside `speed_kmh`, every column
  unit-suffixed), which their tooltips now say.
- The report's **map snapshot no longer bakes in the app's editing chrome** — the video-position
  marker and the start-line drag handles were embedded in the exported document. The explanatory
  "Brake point" / "Corner apex" key stays: unlike a share image, a document has nowhere else to
  explain its own glyphs.
- The **video-export options dialog** puts a number on the trade-off it sells. "High — larger
  file" and "Standard — smaller file" quantified nothing, on a choice that spans ~3× (one 23 s
  lap: 40 MB vs 122 MB); the hint now estimates the size, states the exact frame count and names
  the encoder that will run, and refreshes on **both** menus rather than only Resolution.
- The export dialog's resolution and quality now really are **remembered** — they were window
  state that reset to 1080p/High on every relaunch while every other UI choice persisted.
- **Reveal library in Finder** says whether it worked. It discarded the system handler's result
  and reported nothing either way, while "Back up library…" one row over reported both outcomes.
- **Save as track…** no longer silently overwrites a different circuit that happens to share a
  name. Saving one recording's lines as "My Circuit" and then another recording's, from a track
  **79 km away**, replaced the stored entry in place — start line, sector lines and GPS anchor
  gone, with no confirmation, no undo and a success message byte-identical to a fresh save. A name
  reused for somewhere else is now refused and reported by name and distance; refining the lines
  of the track you are actually at (a built-in included) still saves in one step. The save now
  **asks** rather than refusing outright — the confirm names how far away the circuit it would
  replace is — and the status line afterwards says "replaced", not "saved".
- The **new personal best** card no longer asks you to hit a 20×19 px target against a running
  clock. Its dismiss ✕ (20×19) and "See your progress →" (133×19) both sat under the 24×24
  hit-target floor — on the one card in the app that deletes itself after 6 s — while the
  "Share your PB →" button beside them cleared it at 130×30. Both now stand 24 px, and the
  auto-dismiss **holds while the pointer is on the card**, so a celebration cannot disappear
  from under the click it is asking for.
- A video seek across a chapter boundary no longer renames the chapter banner to a chapter that
  has not loaded. Seeking backwards from chapter 2 relabelled the banner "chapter 1 of 3"
  immediately, with no busy affordance, while the reopen was still in flight — the identical
  reopen reached by playing off the end of a chapter had always shown "loading next chapter…".
  Both routes now show the hint, and both clear it when the destination genuinely presents.
- Compare mode no longer offers to compare a lap with itself. Both lap pickers listed every
  valid lap, so picking the left pane's lap on the right gave two identical pickers, two
  `Δ +0.00 s` badges and a chart overlaying one lap on itself, with nothing anywhere saying so.
  Each picker now drops the lap the other pane holds — in both directions, and again after
  every repoint — and a pair set to one lap twice reads "same lap" rather than a dead-even Δ.
- The compare Δ badges carry the ▲/▼ direction glyph again. They hand-rolled their own format
  and so were the one Δ surface in the app without the non-colour ahead/behind cue: the hero
  readout showed `Δ +1.46 s ▼` beside a badge reading `Δ +1.22 s`. They now route through the
  same formatter as every other Δ.
- The g-meter overlay's "only re-pin on change" guard now actually holds. Its target size was
  computed from an aspect ratio that disagreed with the dial's own minimum height (120×134
  against a 120×140 floor), so the guard was false on every tick and re-issued a `setGeometry`
  Qt clamped straight back — 600 of 600 ticks measured. No rendering change: the overlay
  received no move or resize events from those calls either way.
- The **Ideal lap** toggle no longer lights up and does nothing. With the session best selected
  alone — the state the app opens in — the lower chart is already Δ-to-*ideal*, so the overlay had
  nothing to add and the click changed **0 of 441,077 pixels** while the button latched amber. It
  now goes disabled there, and its tooltip keeps its own description *and* gains the reason.
- The chart's lap curves can be told apart without colour vision. The lap-identity palette is
  deliberately **not** swapped by the colour-blind option (those colours say *which lap*, not who is
  faster), but hue was the only cue, and two of the six collapse under deuteranopia — `#B794F6` vs
  `#7FA8F5` is **CIE76 ΔE 1.27**, half the ~2.3 JND. Each palette slot now also carries a **dash
  pattern**, which pyqtgraph strokes into the legend swatch as well as the curve, so the legend maps
  to a curve with no colour at all. The single-lap default is unchanged: slot 0 stays solid.
- The km/h axis no longer prints a tick through the ESTIMATED brake/throttle strip. The strip gets
  its own reserved space below the speed trace, but the axis kept ticking it: a **`20` km/h label**
  inside a pedal band, on a lap whose true minimum was **28.5 km/h**. Ticks inside the strip are
  suppressed and the strip now names itself on the chart — *brake / throttle (est)*.
- The speed legend moved off the trace. Pinned top-left, it sat exactly where a lap's data is (you
  cross the line flat out) and hid **413 of 2,800 plotted samples (14.8%)** at a six-lap selection;
  anchored to the measured-emptiest corner that is **268 (9.6%)**, and 0.0% on two other fixtures.
  It has always been draggable — now the cursor and a tooltip say so, and the hide threshold sits at
  the largest legend the app can actually produce instead of one row above it.
- The charts empty state says what to do next — *drag the start/finish line on the map* — and the
  three chart controls no longer stay live and latching over a page that cannot draw anything.
- **A GPS fix that teleports no longer inflates the session distance.** The SESSION "distance"
  total summed every chord between consecutive fixes with no sanity check, so one dropped fix —
  177.8 m across 56 ms, an implied **11,500 km/h** — put **2.3 km** on a 9.6-second clip whose own
  speed channel caps the distance at **72 m** (a 31× overstatement). Each chord is now weighed
  against what that same speed channel allows over the same interval, and when too little of the
  trace survives to mean anything the tile shows a dash with the reason rather than a number. On
  real recordings this changes nothing: measured across four sessions on two tracks it kept
  **100.00 / 100.00 / 100.00 / 99.98 %** of the chord length.
- **The g-meter's trust gate can now see a mis-scaled channel.** It judged the accelerometer by
  its *correlation* with the GPS-derived g — and Pearson r is scale-invariant by construction, so
  halving the g channel left the correlation, the verdict and the whole DATA TRUST card
  **byte-identical** while the dial, the peak-g tiles and the friction-circle envelope all halved.
  The verdict now also weighs **magnitude** (the lateral RMS gain, which must sit near ×1), the
  DATA TRUST card states that gain beside the correlation, and a channel that fails falls back to
  the GPS-derived g as it always did for a bad correlation. Measured gains on four real
  recordings: **1.077–1.114**, comfortably inside the band. Where there is too little cornering to
  weigh a magnitude against, the gain is reported but not gated on.
- **The single-lap honesty rule is applied by every tile that describes a distribution.** With one
  clean lap, σ, consistency, trend and race pace correctly dashed while "median − best" printed a
  measured-looking **+0.00 s**, "within 1% of best" printed **1 / 1**, and the median tile read
  "1 clean **laps**". Spread and the within-1% count now carry σ's own minimum-sample gate in the
  data layer, so the tiles can no longer drift apart, and the caption is singular.
- **The friction circle says what it plots.** Both axes were unnamed and unitless — the only
  labels were the ticks `-2.0 / +0.0 / +2.0` — and nothing distinguished the dashed p98 grip-
  envelope ring from the fixed 0.5 g reference rings. The axes are now named and directed
  ("lateral g − right · + left", "longitudinal g − braking · + accelerating"), a one-line key names
  both kinds of ring and carries the envelope's own value, the section header names the unit like
  its peers, and the origin tick is unsigned.
- **The friction circle is the same size on every screen.** Its width came from pyqtgraph's
  `sizeHint`, which moves with the device pixel ratio, so the identical 1440×900 window laid it
  out **440×220 at DPR 1 and 300×220 at DPR 2**. It is now pinned in both axes.
- **The ⌘⇧S dashboard uses more of the window it takes over.** The tile grid was capped at 4
  columns at every width; above a dashboard-width pane the cap now rises to 6 and the friction
  circle grows with it, so the same content occupies fewer, wider rows (data content reaches
  **611 → 742 px** of a 1700 px pane; page height 1063 → 1026 px). The 2–4 column reflow in a
  normal quadrant is unchanged. A related ordering bug is fixed too: the reflow measured the
  scroll viewport from inside its own resize handler, where it still holds the *previous* width,
  so a page sized before it was first shown kept the narrow layout until resized by hand.
- **Esc now restores a maximized panel.** The Shortcuts card and all four ⛶ tooltips promised
  "Esc / click again to restore", but the key was ignored: its handler was gated on the window
  being full screen, which maximizing a panel never makes it. Measured across 3 window sizes ×
  4 panels, Escape moved **0 of 1,296,000 pixels**; it now backs out of whichever "one thing
  fills the frame" state is on — video focus, a maximized panel, then window full screen.
- The welcome screen no longer offers menu items that do nothing. **17 of 25** actions stayed
  enabled with no recording open, and three were completely inert (⌘⇧S Session statistics,
  Coaching ▸ Opportunities…, View ▸ Show excluded laps left the window unchanged, said nothing
  and opened nothing). The Coaching and View menus now grey their session-only items out — and
  do it from the first frame, so ⌘⇧S is inert rather than silently ignored.
- A coaching **Jump** now says where it landed. It opened the Corners tab on a 12-row grid with
  nothing marking the corner you clicked; the matching row is now the current cell, scrolled
  into view (at 1100×620 it was off-screen entirely), and named on the status bar together with
  the lap the table is showing. Jumping also stopped overwriting your saved lap-panel tab — quit
  after a jump and the panel reopens on the page you chose, not on Corners.
- The crash dialog calls the app **Pacer Studio**, the name every other surface uses. It was the
  one place rendering a lower-case "pacer", on the surface that only appears when something has
  already gone wrong (macOS shows no window title on that dialog, so the body is the only naming
  it has).
- The Coaching page now uses the room it is given. Maximized it used to be **3 rows in 808 px**
  — 78% dead canvas — while the ranking behind it held **11** corners; it now shows as many
  ranked corners as the page can hold (still at least the top 3 the headline sums). And every
  column header sits over its own data instead of being centred: "How to find it" floated
  **611 px** away from the sentences it labels.
- At the app's own minimum window the Coaching page no longer starves the one column carrying
  words. The three numeric columns took 198 of the 270 px available and the reason column fell
  back to 100 px, overflowing into a **horizontal scrollbar** with the header hard-clipped to
  "How to find". ±σ now yields first (its value is spelled out in the reason sentence anyway),
  the reason column keeps what it frees (**100 → 128 px**), a shortened header says so with an
  ellipsis, and all four headers — which carried none — explain themselves on hover.
- The **±σ** column said `±0.12` while the sentence in the same row said `σ 0.12 s`. It is
  seconds, and now says so, matching the `+0.13 s` cell beside it.
- The ESTIMATED brake-point hint no longer recommends braking from inside the corner. The
  optimum is constant-decel, straight-line physics, which only holds on the approach — on one
  D24 corner it landed **59 m into a 79.6 m corner window, 19.4 m before the apex**, and the
  cell asked to "Brake ~50 m later" next to its own measured "~0.36 s longer on the brakes". A
  target more than one brake zone past turn-in now shows no metres, and the hints that remain
  name their target against the corner's turn-in instead of a bare lap-odometer reading.
- The CHARTS header no longer leads with a different Δ baseline from the chart underneath it.
  It used to say `Δideal` while the lower chart plotted Δ-to-best, with the one label that
  reconciles them hidden at every window size the app ships at (it needed a ~1633 px window;
  the default is 1440). The bar now spends its width on meaning first: the baseline naming
  survives, and the **Brake/Throttle** and **Ideal lap** toggles fall back to their icon —
  with the full label on hover and in their accessible name — instead of being centre-clipped
  into `Brake/Thrott` and `Ideal la`. The x-axis combo, which had no tooltip at all, keeps its
  full text at every width and now says what it switches.
- The MAP/CHARTS column can no longer be dragged narrower than its own header. At the old
  360 px minimum the header's children overlapped: the hero readout ran past the panel edge and
  the amber "vs ideal" chip painted straight through the live Δ number, while the map's buttons
  clipped at both ends into `ld sect` / `et sec`. **Add sector** and **Reset sectors** also
  gained the tooltips they never had — the destructive one included.
- The ⛶ panel-maximize buttons are 26×24, clearing the 24×24 hit-target floor. They are the only
  always-visible way back from a maximized panel.
- The hero Δideal readout — the largest text in the window — now explains on hover why it cannot
  move on the lap the app opens on: that lap is your best, and the theoretical ideal is stitched
  from its own sections, so the gap is near zero by construction.
- A discarded lap/corner table could raise `AttributeError` out of its Qt event filter during
  teardown (the filter outlives the object's Python attributes), turning an unrelated widget
  construction into a crash.
- The Stats page no longer presents PROVISIONAL lap statistics as verified. The full-window
  dashboard hides the map — and with it the app's only "Lap timing is unverified" banner — so
  the page now carries its own, and the PER LAP **Time** column mutes exactly like the Laps
  tab (with no ★ best against an auto-fitted start line). The measured speed/g tiles and
  columns keep full authority: only the numbers the start line actually moves are demoted.
- The **DATA TRUST** card now names the session's own trust problems — an unconfirmed
  start/finish line, an unknown track, and how many laps are ⊘ excluded from every statistic
  on the page — instead of printing provenance that read identically on a clean session. It
  also moved directly under SESSION: at the foot of the page it sat below the fold of even a
  1728×1117 dashboard.
- DATA TRUST said *"0% of fixes rejected"* on recordings where the loader rejected hundreds.
  The figure is deliberately measured over the retained **moving** trace, so the card now says
  so ("N% of moving fixes rejected", with the basis in its tooltip); the number is unchanged.
- With no accelerometer the trust card went silent about the g channel exactly when it was
  missing. It now states the absence, and repeats it beside the em-dashed SPEED · G tiles.
- The 0-lap Stats page was 15 em-dashes with no on-page reason. The dash-only groups are
  replaced by one block carrying the explanation and the next action.
- Stats and Coaching stated **different totals for the same three corners** (0.31 s vs
  0.32 s): Stats summed the raw losses while the Coaching headline sums the 2-dp rows you
  can add up by eye — and the Stats tile then subtracted 0.3134 while printing 0.31. The
  digest now runs the Coaching panel's own arithmetic (its rows, its count, its rounding),
  so the two pages agree and the tile agrees with itself.
- The Stats coaching-digest tile now names its base — **"median lap · top 3 fixed"**. It is
  the median lap rebased (deliberately: best − losses would overclaim, because your best lap
  already banks some of those corners), so it can read slower than the "best lap" tile a row
  above; uncaptioned that looked like a target you had already beaten. Its tooltip says so.
- That tile also stopped painting a "→" it could not honour: it had no click handler, no
  pointing cursor and no focus, so pressing it did nothing. It points at the Coaching tab in
  words instead.
- A short mis-segmented lap can no longer be crowned session best (the lap-distance band
  in the real-lap filter); band-excluded laps are surfaced instead of silently vanishing.
- The Corners page no longer opens on a quarter-table of `+0.00`. It opens on the session
  best — the lap the Δ columns measure *against* — so both Δ columns were the model's
  documented self-zeros rather than measurements. They now read "—", with a caption naming
  the lap ("Lap 42 is the session best — Δ is against itself"). A loaded cross-recording
  reference is the baseline instead, so every local lap keeps its numbers.
- On a recording with **no** complete lap the Corners page asked you to "Select a lap" —
  an instruction that cannot be followed. It now states the fact and the reason, in the
  Laps grid's own words, and both placeholders end on one next action.
- The ⊘ excluded-laps strip scales with the problem. Half a session going missing was
  reported by the same muted one-liner as one stray out-lap: past a fifth of the laps it
  now takes the warning voice, states the share in words, and puts the kept-vs-excluded
  distance comparison on screen instead of only in a tooltip. Its count also reconciles
  ("24 excluded of 49 laps", with any brief sub-lap crossings accounted for) — the panel
  used to show 25 rows and "24 excluded" on a 50-lap recording.
- Expanding that strip lists **every** excluded lap in a height-bounded scroll, instead of
  6 of 24 plus a dead "+18 more" naming laps no surface in the app would show.
- **Lap columns can be sorted from the keyboard.** Sorting was mouse-only: the header could
  not take focus, so no Tab press ever reached it and Space/Return left the indicator where
  it was — with no menu action and no shortcut offering a way in. One Tab out of the grid now
  lands on the header, ←/→ (and Home/End) walk the sortable columns, and Space/Return sorts by
  the focused one, which wears the app's focus ring so you can see what you are about to sort
  by. While it has the keyboard it also takes Space back from the video's play/pause.
- **The ★ says what it means.** The mark for "session best in this context" was drawn with an
  empty tooltip on every cell that carried it, in both tables, and explained in exactly one
  column header. Every ★ cell and every column that can wear one now carries the legend — on
  top of, not instead of, the GPS-dropout or provisional note the cell already had.
- **The Corners rows admit they are clickable.** Clicking one rings that corner on the map and,
  from a maximized lap panel, restores the grid on the way so the map has pixels to paint on —
  and the panel shrinking 5.2× was the first feedback the click produced. The rows now take the
  pointing-hand cursor and fill on hover, and the Corner column's tooltip names the click.
- **The Corners table names its units.** Seven columns of unit-bearing numbers carried no unit
  anywhere on screen (they were in the header tooltips, which is hover-only) while the Laps
  header says "Entry (km/h)" and the Stats page captions the same data. A caption above the grid
  now states times, speeds and grip, and follows the km/h ↔ mph setting.
- False "GPS quality low" on clean recordings (the dropped-fix denominator counted the
  trimmed stationary lead-in); clock-aware degraded-timing copy.
- `speed_long_g` run-seam NaN that silently dropped brake/coast events; the brake-onset
  seam blip.
- Library wipe on a schema bump (now backs up + reveals); undo/forget seam bugs.
- Unknown-track recordings are no longer quarantined in the Library: a recording with valid
  laps is listed, selectable, openable and offered in Open Recent whether or not its circuit
  is in your track database — it just carries the usual "provisional" tag instead of a
  bogus "(no laps)" beside its own best lap.
- The Library names the recording FILE: every row hovers to its filename + full path, and
  the "forget this recording" confirm leads with it, so two sessions from the same day on
  the same unknown track are told apart before a sidecar is deleted.
- The PB chart's explanatory empty-state sentence is actually visible (it was positioned in
  data coordinates on a pixel-space item, ~1.8e9 px off-screen) and stays centred on resize.
- The library's progress line no longer counts your FIRST session on a track as a personal
  best ("1 session · 1 PB"); PBs now count only sessions that beat the running best.
- The PB chart's axis reads lap times, not decimal seconds — it printed "69" / "70.5" under
  "best lap (s)" while the Best lap column 40 px above it read "1:09.905". Both now come from
  the app's one time formatter.
- A library search that matches nothing no longer blanks the dialog. It says which term matched
  none and how to get back, the header counts what is on screen ("0 of 3 analyzed recordings"
  rather than still claiming 3), and the chart drops the de-selected recording's axis range
  instead of leaving its numbers labelling an empty grid.
- The track filter can reach unknown-track recordings. It listed only named circuits, so on a
  typical library — where the registry knows about one track — most rows could not be filtered
  to at all; there is now an "Unknown track" bucket, and the search box matches the label those
  rows actually show.
- A Track cell that is too narrow for its label now hovers to the whole thing (it elides by 31 px
  at the dialog's own minimum width, and its tooltip previously named only the file).
- The library header and the Clear-library confirm say "3 analyzed recordings" / "Forget all 3
  recordings" instead of the "(s)" placeholder plural, matching the summary line below them.
- Share-card overflow, leaked chrome in map grabs, plot-overlay and corner-label
  collisions, and self-contradicting coaching copy.
- Demo-download UI freeze (socket timeout); single-flight loads + a GIL-friendly worker
  drain (CI deadlocks); the drift-gated per-corner loss alignment.
- The colour-blind-safe option now actually reaches the charts and the map ramp. The
  best-lap curve was pinned to the default green by a module constant, so it disagreed
  with the lap table's recoloured cue; it resolves the palette at draw time now (as do
  the brake-point glyphs and the ideal-lap star). And the map's speed ramp no longer goes
  flat over its lower half in that palette — it shared the amber mid anchor with the
  colour-blind "behind" orange, which made half the ramp indistinguishable (adjacent
  buckets stepped 0.90–1.16 in deuteranopia-simulated CIE76 ΔE, worse than leaving the
  option off); the palette has its own mid anchor now, with a minimum step of 7.01.
- Keyboard focus is visible again. Four of the app's fifteen tab stops painted **nothing** when
  the keyboard arrived — the lap table (0 changed pixels of 213,725), any toggle that happened to
  be **checked** (`:focus` and `:checked` both drew the same 1 px amber border, so all four
  checkable buttons showed a 0-pixel difference), and both plot canvases. They all share one
  focus ring now — 2 px, in the brighter accent the checked state does not use — and it is
  reserved in the resting state, so arriving recolours pixels instead of resizing the control.
  The lap table also gets its current-cell marker back, replacing the dotted rectangle the
  stylesheet had suppressed as illegible.
- Text contrast: four roles that borrowed the disabled-chrome grey (the empty-state body,
  the welcome subtitle and error, and placeholder text) were below WCAG AA at 3.17–3.68:1
  and now clear it at 5.90–9.35:1.
- A failed load no longer whispers: the message was the exact colour of the marketing
  subtitle one pixel smaller — on the "Open demo" path, the only response to the click.
  It now reads in the warning amber at body size with the ⚠ glyph.
- `Δ -0.00` is gone. Float noise inside the even dead band printed a negative zero, which
  reads as "behind" on a level lap — and it was burned into 14.3 % of the frames of an
  exported overlay video, where the recipient cannot correct it.
- **Lap and Corners tables now fit their panel.** Content-tight columns left a maximized
  Laps panel 79% empty (382 px of data, 1050 px parked in a blank spacer) and, at the
  default quadrant, pushed the Corners table's "Grip (est)" column and the sector columns
  the map's own "Add sector" button creates clean off the viewport. Spare width is now
  shared across the data columns (capped), a short panel gives the slack back down to each
  column's own values, headers elide to a tooltip instead of centre-clipping, and every lap
  and corner header carries its full text on hover.
- **Provisional timing demotes every start-line-derived column**, not the lap Time alone —
  Dist (the distance between crossings) and Entry (the speed at one) move with the start
  line too, and used to render at full confidence beside a greyed-out time. A degraded
  *clock* still demotes only the durations.
- **The pre-selected best lap is scrolled into view.** The app opens on your best lap and
  draws four panels from it, but the row itself sat below the viewport at every window
  size, so the lap table read as "nothing selected".
- **Video transport chrome** — the compare panes' Δ badge no longer paints on top of the
  lap picker (it overlapped the lap time by 67 px at the default window size); the strip
  now budgets its width across the role caption, the lap picker and the Δ. The scrub bar
  moved to its own full-width row with a 24 px handle, and its lap ruler decimates to
  every 2nd/5th/10th... lap instead of collapsing into a 4 px hatch on a long session, and
  its tooltip now says the ticks are lap boundaries. The ⤢ fullscreen-video button no
  longer latches ON when compare refuses the gesture (it is disabled there, with a reason),
  gained the **F** shortcut — its first keyboard route anywhere — and the compare toggle
  gained a visible "Compare" label, the app's first visible use of the word.
- The **g-meter dial burned into an exported video** now carries the provenance tag the
  exporter always set ("IMU lat · GPS long") — it was snapshotted and never painted, so a
  shared clip showed four bare numbers with nothing saying where they came from. The dial
  also states its unit (labelled 0.5 g / 1.0 g rings) and names all four cardinal peaks
  (BRAKE / ACCEL / TURN R / TURN L, in the dial's felt-force convention), on screen and in
  the export alike; the live dial's source tag has its own reserved band so it can no
  longer overprint the bottom peak number, and reads at 5.2:1 instead of 2.2:1.
- The track map is no longer a one-way door: a scroll-wheel zoom or a drag left it at an
  arbitrary view — up to fully blank — that nothing in the app could undo. A **Fit** button
  now appears over the map the moment the view is moved (double-clicking the canvas does the
  same), and the map re-frames itself after a redraw or a panel resize.
- The map now draws the **whole recording's trace** as a faint layer under the two lap
  overlays, so a recording with no complete laps finally has a track to drag the
  start/finish line onto — the exact state where the app asks you to do that — and the view
  is framed on the trace and the lap overlays together, which also keeps the draggable video
  marker on canvas when the complete laps cover only part of the drive.
- One drag of a grid splitter could **delete a whole column** (past ~740 px the panels
  collapsed to 0 px instead of clamping at their stated minimum), and the deletion was
  persisted, so every relaunch reopened with the map and charts — or the video — gone,
  recoverable only through the 8 px handle left against the window edge. Drags now clamp;
  a prefs file already holding a deleted panel falls back to the default layout. Maximizing
  a panel still fills the window.
- A start/finish drag that left **no complete lap** was saved to the recording's sidecar,
  replacing the last placement that worked with one the loader always rejects — so the
  recording reopened as provisional with a saved line nothing on screen could show or
  clear. It was also pushed onto the undo stack, where the same rejection made **⌘Z a
  permanent no-op**. Neither store records an unsegmentable placement now: the edit still
  applies on screen, ⌘Z reverts it, and quitting reopens on the last placement that worked.
- The Corners table's four speed tooltips said km/h over cells holding mph (wrong by
  1.61×) whenever mph was the remembered preference rather than a change made in-session.
- **A failed reload no longer strands the window on an endless "Loading telemetry…" card** —
  the loaded session's UI is handed back before the error dialog claims it is unchanged.
  Relatedly, a reload no longer blanks a working session at all unless the load runs past
  400 ms, and the dialog's reassurance is now stated only where it is true.
- **Load errors name the actual problem and a next step** — a folder, a missing path, a
  0-byte file, an unreadable file, a truncated *real* GoPro chapter and a non-GoPro file
  each get their own message (a truncated GoPro chapter used to read "this doesn't look
  like a GoPro recording").
- **The multi-recording drop warning survives the load it starts** and stays discoverable
  for the session, instead of being overwritten mid-load; a multi-recording drop now opens
  the recording that was dropped first rather than the alphabetically first.
- **The "start/finish line was auto-fitted — drag it into place" status line retracts when
  you place the line**, re-decided from the same seam that rebuilds the derived views (it
  used to survive byte-identical across the very drag that answered it).
- **"Open demo" no longer freezes the window while it fetches.** Resolving the demo clip
  falls through to a download, and it ran inline in the button's own slot: the welcome
  screen stayed painted, the button stayed enabled, and not one timer tick was delivered
  for the whole fetch — nothing on screen distinguished "working" from "ignored your
  click". It runs on a worker thread now; the button says it is fetching and stops taking
  clicks, and the loading card comes up if the fetch outruns the same 400 ms grace period
  a reload gets.
- **The loading card has a Cancel.** The app's longest routine wait carried zero controls
  while its own video export has offered a Cancel all along. Cancelling hands your open
  session straight back (or the welcome screen, on a first load) and drops the in-flight
  load's result.
- **Dropping a FOLDER of GoPro chapters works.** A camera hands you a folder and the
  welcome screen invites "a GoPro recording", but a dropped folder was a total no-op — the
  drag was never even accepted. A dropped folder is now expanded to the .MP4 files inside
  it. (A folder holding no recordings is still refused, which is the correct answer.)
- **One sentence for "no complete laps".** The status bar authored a fourth phrasing of the
  fact and restated the lap table's reason almost verbatim, so a 0-lap recording said the
  same thing four ways in one frame. The wording is single-sourced now; the bar states the
  headline and leaves the reason and the "drag the start/finish line" next action to the
  panels that have room for them.
- Coaching's "~N s longer on the brakes" no longer counts whole brake events by their onset
  alone: the time each application spends *inside* the corner window is integrated on the
  lap's own clock, so a brake that begins a few metres before the window is no longer scored
  as zero. On the D24 session the C3 advice drops from "~0.90 s" to "~0.67 s" against a
  corner losing 0.109 s.
- Every ranked corner in the Opportunities list now carries a measured reason; rows below
  the top three used to print "find time here" because they were never analysed.
- Sector splits that meant a different stretch of track on different rows. A sector line
  dropped within the collapse tolerance of another used to be fused **per lap**, so in a
  ~2 m band some laps kept the pair and some fused it — one lap's S2 was a 17 s sector
  beside another's 0.2 s sliver, the purple session best could land on a sliver, and the
  theoretical best was summed from pieces that never tiled a lap. The decision is now made
  once for the whole session, so every lap reports the same boundaries and every S column
  is the same stretch of track on every row.
- The Coaching tab now states its scope. Its numbers are the whole session's (a median
  over your clean laps), but its sibling Corners tab re-scopes to the lap you select and
  both tooltips promised the same "vs the best lap" — so the coaching headline read as the
  selected lap's number and understated it. The headline and both tab tooltips now name
  which question each page answers.
- A Coaching row no longer drops its "(est)" braking line at the default window size: row
  heights were measured at a width 16 px wider than the one the cell is painted into, so a
  sentence that fit the measurement wrapped past the paint and lost a whole line.
- A corner whose typical lap is *faster* than best through all three thirds now shows it —
  the entry/apex/exit bar painted those thirds at 1.19:1 against the row, so the only cue
  reconciling them with the row's cross-lap "time lost" was a tooltip. Faster thirds take
  the ahead colour, segments are sized by |Δt|, and the window's net is on the row face.
- **Help ▸ Keyboard shortcuts** no longer slices a wrapped row in half (the LAYOUT row's
  second line painted outside its row and over the row below); ⌘O has a row at last, and
  every accelerator's glyphs now come from its own `QKeySequence`, so the card reads what
  the menu bar paints (⇧⌘S, not ⌘⇧S) instead of hand-typed text that could drift.
- **Help ▸ Your data & privacy** now discloses all four stores, not two: the preferences
  file (`prefs.json`, which holds the last folder you opened) and the saved-track database
  (`tracks.json`, which holds GPS coordinates) were undisclosed and unreachable by either
  documented removal route.
- **About / Your data & privacy** can no longer be shrunk below their own copy — both cards
  refuse the shrink and scroll if the text ever outgrows the display.
- **The map's "drag to set start/finish — lap timing provisional" callout stays on the
  canvas.** Centred on the start line, it painted its outer half off the panel whenever that
  line sat near an edge — 39.8 px off a 1272 px map, where the only readable words were "o
  set start/finish". The caption now slides its anchor to stay inside the plot, and a line
  with room on both sides is still centred.
- **The map no longer paints a full red→green gradient under two identical labels.** A
  re-segmentation that left a 2-sample segment (43.24 km/h at both ends) produced a complete
  colour ramp legended "43" → "43 km/h". A channel whose two ends round to the same number
  now shows one sentence instead — "speed is 43 km/h for this whole lap — no gradient" —
  the same treatment the Δ channel already gives the best lap.
- **The Elevation channel's legend is stated relative to the lap.** It quoted two absolute
  GPS altitudes to the metre, and GPS altitude drifts: across 21 laps of one recording the
  low end ranged 79.9–83.0 m, a 3.2 m disagreement about the same track against a lap
  profile only 4.5 m tall. The colours were always the *within-lap* shape (min/max normalised
  per lap), so the legend now says exactly that — "lowest" → "+5 m" — and the channel
  dropdown, which never mentioned Elevation at all, explains the caveat.
- **"Reset sectors" says what it did.** Clearing three hand-placed sector lines took one
  click, 59 ms and produced no dialog, no status line and nothing on the map. It stays
  immediate (it is fully ⌘Z-reversible) but now posts a notice over the map naming the count
  and the way back; clearing zero lines says so instead of silently re-segmenting.
- **"Add sector" divides the lap evenly and reports the new split.** Each click bisected only
  what was left, so three clicks gave sectors of 49.9 / 16.8 / 8.6 / 24.7 % of the lap — the
  third carving an 8.6 % sliver. The set is re-spaced as a whole (24.5 / 25.4 / 25.4 / 24.7 %)
  for as long as the lines are still the app's own suggestions; once you drag one, a click
  appends and leaves your placements alone.
- The developer gates hold their own weight again. `pixi run smoke` works in a clean
  checkout: it now sets the same `PYTHONPATH` every Python test already gets, because the
  build drops the compiled module into a `pacer/` directory with no `__init__.py`, so a bare
  `import pacer` resolved to an empty namespace package and the run died inside `Session.load`
  with "module 'pacer' has no attribute 'Laps'". That failure then took ~11 minutes to
  surface — the smoke harness suppressed only the *static* `QMessageBox` helpers, so the load
  error's `box.exec()` on a message-box INSTANCE sat on an undismissable modal until CI killed
  the step; it now exits in ~1 s printing what the dialog said. And the reentrant-load test
  waits for both load workers to report in rather than for a view to appear, so its "a
  superseded result is never applied" assertion can no longer run against a half-settled
  window.

## [0.1.0] — 2026-06-22

First public release: a local desktop race-telemetry studio that turns a single GoPro
recording into a full telemetry workstation — no transponder, no extra hardware.

### Added

- **True-clock lap & sector timing** from the GoPro GPS9 stream on the camera's own clock,
  validated unbiased against a real transponder.
- **Speed-coloured track map** with auto-detected corners, brake points, and draggable
  start/sector lines for re-segmentation.
- **Distance-aligned Δ-to-best charts** (speed + cumulative time delta) so corners line up
  across laps.
- **Lap table** with sortable columns, per-sector splits, session bests (purple cells),
  theoretical-best and best-rolling footer rows, and GPS-dropout flags.
- **Synced GoPro video** — scrub the lap and the footage follows; **side-by-side two-lap
  compare**, including the best lap of *another* recording of the same track.
- **G-meter** overlay driven by the camera IMU (per-chapter camera→kart Procrustes fit, with
  an automatic fallback to a GPS-derived signal for helmet cams).
- **Driving channels** — brake, coasting, and grip derived from the trace (brake/coast on the
  GPS speed-derivative; lateral grip from the IMU).
- **Corner coaching** — the top time-loss opportunities with a measured reason and a one-click
  jump to that corner on the best lap.
- **Consistency analysis** — per-corner σ × time-loss ranking over the clean laps.
- **Exports** — burned-in telemetry video overlay (via ffmpeg) and per-lap channel CSV.
- **Session library** — a local index of analysed recordings with per-track PB progression.

### Engineering

- C++ core (GPMF ingest, geometry, GPS9 lap/sector segmentation) exposed to a PySide6 +
  pyqtgraph app via nanobind; reproducible builds via pixi.
- GPS-dropout laps are excluded from the headline best lap, the Δ-baseline, and session-best
  splits (their reconstructed distance / timing is less reliable), while still shown ⚠ in the
  table.
- Crash-safety guards for degenerate input: a co-located reference pair no longer produces a
  NaN start line, and non-finite GPS coordinates are dropped at the quality gate.

[Unreleased]: https://github.com/eenndan/pacer/compare/v0.60.0...HEAD
[0.60.0]: https://github.com/eenndan/pacer/compare/v0.59.0...v0.60.0
[0.59.0]: https://github.com/eenndan/pacer/compare/v0.58.0...v0.59.0
[0.58.0]: https://github.com/eenndan/pacer/compare/v0.57.0...v0.58.0
[0.57.0]: https://github.com/eenndan/pacer/compare/v0.56.0...v0.57.0
[0.56.0]: https://github.com/eenndan/pacer/compare/v0.55.0...v0.56.0
[0.55.0]: https://github.com/eenndan/pacer/compare/v0.54.0...v0.55.0
[0.54.0]: https://github.com/eenndan/pacer/compare/v0.53.0...v0.54.0
[0.53.0]: https://github.com/eenndan/pacer/compare/v0.52.0...v0.53.0
[0.52.0]: https://github.com/eenndan/pacer/compare/v0.51.0...v0.52.0
[0.51.0]: https://github.com/eenndan/pacer/compare/v0.50.0...v0.51.0
[0.50.0]: https://github.com/eenndan/pacer/compare/v0.49.0...v0.50.0
[0.49.0]: https://github.com/eenndan/pacer/compare/v0.48.0...v0.49.0
[0.48.0]: https://github.com/eenndan/pacer/compare/v0.47.0...v0.48.0
[0.47.0]: https://github.com/eenndan/pacer/compare/v0.46.0...v0.47.0
[0.46.0]: https://github.com/eenndan/pacer/compare/v0.45.0...v0.46.0
[0.45.0]: https://github.com/eenndan/pacer/compare/v0.44.0...v0.45.0
[0.44.0]: https://github.com/eenndan/pacer/compare/v0.43.0...v0.44.0
[0.43.0]: https://github.com/eenndan/pacer/compare/v0.42.0...v0.43.0
[0.42.0]: https://github.com/eenndan/pacer/compare/v0.41.0...v0.42.0
[0.41.0]: https://github.com/eenndan/pacer/compare/v0.40.0...v0.41.0
[0.40.0]: https://github.com/eenndan/pacer/compare/v0.39.0...v0.40.0
[0.39.0]: https://github.com/eenndan/pacer/compare/v0.38.0...v0.39.0
[0.38.0]: https://github.com/eenndan/pacer/compare/v0.37.0...v0.38.0
[0.37.0]: https://github.com/eenndan/pacer/compare/v0.36.0...v0.37.0
[0.36.0]: https://github.com/eenndan/pacer/compare/v0.35.0...v0.36.0
[0.35.0]: https://github.com/eenndan/pacer/compare/v0.34.0...v0.35.0
[0.34.0]: https://github.com/eenndan/pacer/compare/v0.33.0...v0.34.0
[0.33.0]: https://github.com/eenndan/pacer/compare/v0.32.0...v0.33.0
[0.32.0]: https://github.com/eenndan/pacer/compare/v0.31.0...v0.32.0
[0.31.0]: https://github.com/eenndan/pacer/compare/v0.30.0...v0.31.0
[0.30.0]: https://github.com/eenndan/pacer/compare/v0.29.0...v0.30.0
[0.29.0]: https://github.com/eenndan/pacer/compare/v0.28.0...v0.29.0
[0.28.0]: https://github.com/eenndan/pacer/compare/v0.27.0...v0.28.0
[0.27.0]: https://github.com/eenndan/pacer/compare/v0.26.0...v0.27.0
[0.26.0]: https://github.com/eenndan/pacer/compare/v0.25.0...v0.26.0
[0.25.0]: https://github.com/eenndan/pacer/compare/v0.24.0...v0.25.0
[0.24.0]: https://github.com/eenndan/pacer/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/eenndan/pacer/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/eenndan/pacer/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/eenndan/pacer/compare/v0.20.1...v0.21.0
[0.20.1]: https://github.com/eenndan/pacer/compare/v0.20.0...v0.20.1
[0.20.0]: https://github.com/eenndan/pacer/compare/v0.19.0...v0.20.0
[0.19.0]: https://github.com/eenndan/pacer/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/eenndan/pacer/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/eenndan/pacer/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/eenndan/pacer/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/eenndan/pacer/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/eenndan/pacer/compare/v0.13.1...v0.14.0
[0.13.1]: https://github.com/eenndan/pacer/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/eenndan/pacer/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/eenndan/pacer/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/eenndan/pacer/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/eenndan/pacer/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/eenndan/pacer/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/eenndan/pacer/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/eenndan/pacer/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/eenndan/pacer/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/eenndan/pacer/compare/v0.5.1...v0.6.0
[0.5.1]: https://github.com/eenndan/pacer/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/eenndan/pacer/compare/v0.4.2...v0.5.0
[0.4.2]: https://github.com/eenndan/pacer/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/eenndan/pacer/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/eenndan/pacer/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/eenndan/pacer/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/eenndan/pacer/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/eenndan/pacer/releases/tag/v0.1.0
