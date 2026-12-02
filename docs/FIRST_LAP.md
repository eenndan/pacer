# Read your first lap

A 30-second path from a GoPro recording to *"where am I losing time, and what do I do about it?"* —
the reason Pacer exists.

![Pacer on the synthetic demo — one window on a GoPro-format recording: synced video, a speed-coloured track map with brake points and corner apexes, the live Δ-to-ideal readout over distance-aligned speed and Δ charts, and the lap table with the session best starred](media/hero.png)

## 1 · Open a recording

Drag a GoPro `.MP4` onto the window, or **File ▸ Open**.

Pacer reads the GPS9 + motion data the camera already recorded — no transponder, no extra sensors.

**A long recording is split into chapters** (`GX01…`, `GX02…`, same 4-digit recording number), and
Pacer lays them on one timeline. **Dropping** a chapter or picking one in **File ▸ Open** opens the
whole recording, its chapters in order. Only the command line can open part of one
(`pixi run studio -- GX010062.MP4` loads that chapter alone), and then the window says so — *"1 of 3
chapters — File ▸ Load full recording to analyse the whole recording"* — and that menu item is live.
Your personal best and focus list wait for the whole recording, so part of one never decides them.

> **No footage of your own? Open the demo.** `pixi run studio -- --demo` downloads, once (about
> 11 MB), and opens a **synthetic** session. **Nothing in it was filmed or driven:** a simulated kart
> laps a fictional circuit placed in the open Atlantic, written by `studio/dev/make_demo.py` in the
> same HERO13-shaped format a real recording has — GPS9, accelerometer, gyroscope, gravity and
> orientation. No person, kart, place or camera footage is in it. Its video is a rendered slate that
> says so on every frame, with a running timecode and a dot at the kart's true position, so you can
> check Pacer's map against the picture yourself. The circuit is one Pacer ships, so step 2 below
> is done for you and the timing opens verified. One habit is planted in it on purpose — on 8 of
> its 14 laps the kart brakes early into C1 and carries less speed through it — so its debrief has
> a real call to make, and one you can check. The welcome screen offers it too, from the first
> launch: it says what Pacer does and leads with **Open the demo (synthetic session)**, which
> states its download size and downloads it on that click, and drops the size once it is here;
> offline, either way says plainly that the download failed. Once your own sessions are in the
> Library, the welcome lists the five newest instead — one click reopens one — and the demo becomes
> a small link.

## 2 · Set where a lap begins (only on a new track)

The **first time** you analyse a circuit Pacer doesn't know, it can't know where the start/finish
line is, so it places a **sensible default** (across the main straight) and marks the timing
**provisional** — the lap times show muted/italic and a banner over the map reads *"Lap timing is
unverified — drag the start/finish line on the map to where a lap begins."*

**Drag the start/finish line on the map** to where a lap actually begins: its handles show while
the timing is provisional, and whenever the pointer comes near the line. The lap times snap to
it, the banner clears, and the placement is **remembered for that recording**. Want it to
auto-detect next time? **File ▸ Save as track…** turns your line into a named track.

*(On the tracks Pacer already ships — Daytona Milton Keynes, Sandown Park and the demo's synthetic
circuit — and on any track you've saved, this step is done for you.)*

## 3 · Land on the debrief (a recording's first open)

A recording's first open, once its lap timing is trusted (step 2), lands on its **debrief** rather
than the four panels: the **Coaching** page (step 5), full-window. Its first line says where this
session's best lap stands against your personal best at that track, driven the same way round (a
track run the other way round keeps a record of its own), and Pacer has already put the
session's top corners (three at most) on that track's **focus list**, each with a baseline measured
on this session and a **Remove** beside it: a default, not a decision. **Esc** returns to your usual
layout. On timing Pacer calls estimated (a GPS5 camera's video clock, for one) it gives neither the
line nor the list, because neither could be compared honestly. A session where no corner loses more
than the 0.07 s timing step has nothing to rank, so it opens on the four panels instead, with its
personal-best card.

That list is the loop. The next session you open at that track re-measures the same stretches and
says, corner by corner, whether each got faster, got slower or stayed inside its own lap-to-lap
spread, or why it can't say: a provisional start line, estimated timing, or no session record
saying the two days were alike.

The demo lands here on every open, and keeps nothing: no Library row, no personal best, and a focus
list that lasts only while the demo is open.

![The synthetic demo's debrief: the Coaching page full-window, led by the best lap's time, with the first ranked corner, C1, its reason and a Jump under it, beside its speed-coloured line with its focus corner ringed; under it a first line saying nothing is saved, C1, the one corner Pacer put on the focus list, with its baseline and a Remove, and the one ranked corner with its reason, a Jump to the video and a Compare of your typical pass with your best lap's there](media/debrief.png)

## 4 · Read the lap

The window is four panels — video, map, charts, and a tabbed panel under the video. Any panel
maximises to the whole window (the ⛶ button in its header, or double-click the header), and every
divider between them drags.

- **Track map** — your racing line, with corners, brake points, and the start/sector lines you can
  drag. One dropdown switches what the line is coloured *by*: **Off**, **Speed**, **Δ to best**,
  **Grip (est)** (how much of the available grip you used) or **Elevation**. The key names every
  mark on the plot. Grip is the one to read with care, here and in its Corners and Stats columns:
  compare it lap to lap within the same corner, not corner to corner. A lower reading does not
  mean that corner has more grip to spare.
- **Speed · Δ to ideal charts** — the speed trace and the cumulative time delta, distance-aligned
  so corners line up. The live readout leads with **Δideal**: how far you are off your **ideal
  lap** — your quickest time through each corner and each straight, stitched together (not a
  single lap you have driven) — right where you are on track. Two toggles add a **Brake/Throttle**
  band under the speed curve and overlay the ideal lap itself.
- **The tabbed panel**, five full-height pages on the digits **1–5**:
  - **Laps** — every lap and its sector splits, sortable, session best starred (★). The **Entry**
    column is the corner-entry speed; toggle **View ▸ Units** for mph. A slow lap carries a
    muted **▼ C5** cue naming the corner that cost it; hover it for where the rest went. A
    footer counts the slow laps marked ▼, and **next ›** scrolls to each without selecting it.
  - **Corners** — the same corners, for the *one* lap you have selected: time-in-corner, that
    lap's Δ vs the best lap, apex/entry/exit speeds.
  - **Stats** — session totals, the pace distribution, the g-g friction circle, corner/braking/
    straights reports, the **IDEAL LAP** block and the **DATA TRUST** card. **⌘⇧S** opens it
    full-window.
  - **Coaching** — see below.
  - **Marks** — the one page that holds a *conclusion* rather than a measurement: what you wrote
    down against this recording, plus what Pacer detected for you (GPS dropouts, laps left out of
    your times, stretches of degraded GPS). **B** drops a mark at the playhead; **,** and **.**
    jump between them.

## 5 · See where the time goes (the coaching)

The **Coaching** tab (press **4**; the same rows in a resizable window under **Coaching ▸
Opportunities**) ranks your corners by **time lost vs your best**, taken as the *median* over
your clean laps, each with a **reason** (apex speed, braking, coasting, a line difference, or else
consistency) read off those same laps, and a count of how many of them already matched your best
there — one row telling you
*how much* time and whether you have *already done it*. It does not
follow your lap selection; the **Corners** tab is the per-lap view. Where your own laps show it,
a row also says which way your braking went with your quicker passes through that corner
("Braking later went with quicker passes here (36 laps)"). That is measured from your laps, and it
is never a distance: Pacer's braking model can't honestly say how many metres.

Stats ▸ **IDEAL LAP** answers the next question — *how much is actually on the table* — and says
what it was built from: which of your laps donated each corner and straight, how many of your laps
have already been that fast there, and how many laps the whole thing was minimised over. That last
number matters: the ideal is a sum of per-segment minima, so it drops the longer you stay out.

## 6 · Race a lap side-by-side

Scrub the lap and the **GoPro video** follows. **Load a reference recording** (**Coaching ▸ Load
reference recording…**) to play your lap **next to** the best lap of *another* recording of the
same track — yours from last month, or a friend's GoPro file. Or pick it by its day: a row's
**Use as reference** in the **Session Library** (step 7) loads that session. Picking another lap
while comparing ends the comparison and says so. **R** sets every clean lap off together on the
map; **⇧R** follows the pack.

## 7 · Come back faster

Every session lands in the **Session Library** (**File ▸ Library…**, or **⌘L**), which charts your **personal-
best progression per track** over time. Beat your previous best on a track and Pacer says so, and
that session's debrief (step 3) says whether your focus corners moved.

## 8 · The rest of the window

- **Stats** is a full page — PACE, **MOMENTS** (your best lap, your biggest single-corner loss and
  your best 5-lap run, each a jump to where it happened), IDEAL LAP, SECTORS, CORNERS (◆ marks
  the corners where your passes vary most and cost most), BRAKING, STRAIGHTS, DRIVING, SPEED · G
  and **DATA TRUST**. The IDEAL LAP's gain column sums to the headline.
- **Coaching** has a button that jumps the video to your best lap at each corner. No model, no ML:
  every number is a reduction of a validated channel.
- A g-meter and the brake / coast / grip channels ride along with the charts.
- Dragged a start/finish or sector line to the wrong place? `⌘Z` undoes.
- `⌘⌃F` for full screen, km/h ↔ mph, colour-blind-safe cues, and privacy controls under
  `Help ▸ Your data & privacy`.
- Nothing is keyed off the camera's model name: the loader looks for the GPS9 stream and reports
  which clock it actually built.

---

**Trust, honestly labelled.** Timing from a GPS9 camera (a Hero 11, Hero 13, MAX2 or MISSION 1, by
GoPro's spec) is validated against a real transponder on a Hero 13; GPS5 cameras — Hero 5 through
Hero 10, the Fusion and the original Max — fall back to the video clock and are flagged as
approximate. A Hero 12 has no GPS receiver at all and cannot be lap-timed.
Inferred channels (brake/throttle/grip) and braking-point hints carry an `(est)` / `EST` label.
Provisional (unset start line) timing is muted until you place the line. When in doubt, the number
tells you how much to trust it.

Found a bug or a GoPro model that doesn't parse? **Help ▸ Report a problem…**
