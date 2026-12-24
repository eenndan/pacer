# Lap video comparison: what to build
Read at `c736c218`. **[M]** = measured by this repo earlier, **[S]** = a linked source, **[J]** = my judgement or design figure, not measured. Nothing here was prototyped.

## 1. The short version
1. **Ship the modes on the two `<video>` elements first.** Ghost, wipe, difference and PiP are CSS on two stacked videos (`opacity`, `clip-path`, `mix-blend-mode`, `transform`). `PairSync` does not change. It works wherever the pair plays today, Firefox for Android included.
2. **Then add a second engine, `FramePair`**: a worker decodes both clips with WebCodecs and draws both into one canvas from one clock. That gives true lock-step, instant stepping and reverse. `PairSync` stays as the fallback.
3. **The 82 dropped frames are mostly not a decoder fault.** See §2. A canvas cannot bring back frames the screen has no refresh for; change what is counted.
4. **Drawn notes are data, not pixels**: vectors in picture coordinates, pinned to a place on the lap, attached to the comment that already has `atM`.
5. What the consumer coaching apps lack and pacer has: sync needs no manual marking, because both clips already carry position. Dartfish, Kinovea and RaceRender users set sync points by hand. Never show a sync step; do show a "Line up pictures" step for the overlay modes only.

## 2. The dropped frames, properly
From `docs/WEB-REPORT.md` (WEB-141) **[M]**:
- Two laps alike: 7-14 lost per lap after the rate was steadied (25-33 before).
- Your lap against a sample lap: 82. Rates reach 3.47×.
- Rate running 0.3× to 3.3×: 143-151 lost with our correction, 148 with none. 103 of 1,417 frames start and end between two refreshes.
- At a steady 4×, 7 of 1,206 lost: the decoder keeps up.

So there are three causes, with three different answers:

| cause | size | answer |
|---|---|---|
| B's rate × fps is above the screen's rate (29.97 fps × 3.47 = 104 pictures/s on 60 Hz) | most of the 82 | Impossible to show. Do not count it as a loss |
| The beat between 29.97 × rate and 60 Hz, plus rate changes, inside the media element | the 7-14 | `FramePair`: choose per refresh the frame that belongs there. Below 60 pictures/s every frame then has a refresh |
| Telling is late (rVFC is best effort and may come one refresh late [S1]) | jitter of the lock | One clock for both, no feedback loop |

**New measure:** `avoidable = expected − shown`, where `expected` is the number of distinct B frames an ideal scheduler shows for that lap pair at that refresh rate (pure function of `ta`, `tb`, fps, Hz). Target: 0-2 avoidable per lap at 1×. Report `place error` too: |place(A frame) − place(B frame)| in ms of B's lap; it cannot be better than half a B frame (17 ms at 30 fps).

Cheap relief now **[J]**:
- Sample-lap rates of 3.5× come from how unlike the synthetic lap is. Between real karts expect about 0.7-1.4×. Check the distribution on real pairs before spending more on it.
- `Even pace` option: where B would need more than 2×, slow A so B stays at 2×. Smoother, but A is no longer real time, so it must say so on the clock. P2.

## 3. Modes
A = the page's lap, B = the other. Every mode shares one transport, scrubber, Δ and cursor on map and trace. Changing mode never reloads, seeks or stops the video.

| mode | what it answers | default when | priority |
|---|---|---|---|
| **Side by side** | what does each driver do | desktop | have it |
| **Stacked** | same, wide pictures | phone upright | have it (CSS); make it a choice |
| **Wipe** | where is the kart on the track, same place | never by itself | P0 |
| **Ghost** | how far apart are line and heading | never by itself | P0 |
| **PiP** | watch one, glance at the other | phone on its side | P0 |
| **Corner loop** | this corner, again and again | from a row of the corner table | P0 (the engine has `stretch`) |
| **Difference** | is the line-up right; what moved | inside "Line up" | P1 |
| **Race** (same clock, not same place) | how big the gap looks on track | toggle | P1 |
| **Freeze pair** | two stills at apex, brake point, exit | from a corner | P1 |

**Honest limit of ghost and wipe:** onboard cameras are mounted differently, so the overlay shows the camera's difference as well as the driver's. TV ghosts solve this with positioning data, track scans and hand correction, reported at about 90 minutes a piece [S2]. Dartfish keeps background-matched blending (SimulCam) apart from its plain blend [S3]. Therefore: offer Ghost and Wipe always, but recommend them only for the same recording or camera (`sameRecording`), and show "Different cameras: line up the pictures" otherwise.

### 3.1 Desktop UX
- Mode switch: segmented control above the pictures with icons and words: `Side · Stack · Wipe · Ghost · PiP`. Keys `1`-`5`. Remembered per browser; carried in the link (`?view=wipe&at=0.42&c=4`).
- **Wipe:** 2 px seam with a round 44 px handle; drag anywhere on the seam. `V` turns it horizontal. Handle is `role="slider"`, arrows move 2 %. Name and speed chips sit in their own half and fade when the half is under 20 %. Double-click returns to the middle.
- **Ghost:** A solid, B over it at 50 %. One slider, "A ↔ B". Hold `B` to blink to B alone and release to return: blinking shows small shifts better than a static blend.
- **PiP:** B in a corner at 28 % width, drag to any of four corners (snaps), click to swap which is big. Swap exchanges styles, not sources, so no frame is lost.
- **Zoom:** wheel or pinch, 1-4×, drag to pan. Linked in both panes by default; a chain button unlinks.
- **Line up:** opens Difference at 0.25× stop. Drag B, wheel to scale, shift-wheel to rotate; or click two points in A and the same two in B (kerb, steering wheel). Saved per pair of recordings.
- Transport: `J K L`, `,` `.` one frame, `[` `]` loop in and out, `Shift+←/→` previous and next corner. Speeds 1, 0.5, 0.25, and 0.1 (canvas engine only: 0.1 × 30 fps is three pictures a second, say so in the tooltip).
- Scrubber carries corner ticks (C1...), the Δ as a thin coloured band, and pins for comments and drawings. Hover shows both thumbnails (P1).
- HUD per picture: name, lap clock, speed. Shared: one big Δ on the seam. Brake and throttle state only where the recording has it; never guessed.

### 3.2 Phone UX
- Upright: Stacked by default, pictures edge to edge, transport in the thumb zone under them, map and trace below in a horizontal pager. The pictures stay pinned while the page scrolls.
- On its side: full screen, PiP by default; controls hide after 2 s.
- Mode switch is one button that opens a bottom sheet of five picture tiles.
- Gestures: tap play/pause; press and hold = blink to B; pinch = zoom; two fingers drag = pan. In Wipe a drag that starts within 32 px of the seam moves it. One-finger horizontal drag elsewhere scrubs. Every gesture has a button too.
- Corner loop: a row of corner chips under the pictures; swipe the chips for the next corner.
- At most one sound. Haptics are not on iOS Safari; do not rely on them.

## 4. Technical design

### 4.1 Split the player into engine, compositor, view
`SideBySide.tsx` today makes the elements, owns `PairSync` and draws the controls. Split so agents can work apart:
```
web/src/compare/                 new, its own lazy chunk
  types.ts        interfaces below; merge FIRST, then all others in parallel
  schedule.ts     pure: which frame of A and B belongs to a refresh; expected/avoidable count
  elementEngine.ts  wraps the existing social/pairSync.ts, unchanged
  frameEngine.ts    page half of FramePair
  frame.worker.ts   decode, ring buffers, WebGL2 draw
  shaders.ts      one fragment shader, mode as a uniform
  cssCompositor.ts  the modes as styles on two <video>s
  align.ts        pure: two-point fit → Align; storage key
  ComparePlayer.tsx  stage + transport + mode switch
  Wipe.tsx LineUp.tsx CornerLoop.tsx
web/src/notes/
  drawing.ts      types, validate, smooth, hit test (pure)
  paintDrawing.ts one painter for canvas: page, card, export
  DrawLayer.tsx   pointer input and tools
```
```ts
// compare/types.ts
export type View = 'side' | 'stack' | 'wipe' | 'ghost' | 'diff' | 'pip'
export type Lock = 'place' | 'clock'            // same place on track | both started at the line
/** One clip as an engine needs it: ClipVideo plus who it is. */
export interface CompareClip {
  id: string; url: string; width: number; height: number; fps: number
  /** ClipVideo.t: seconds into the clip at each sample of the trace. */
  t: readonly number[]
}
/** B's picture laid on A's; dx, dy in fractions of A's width and height. */
export interface Align { dx: number; dy: number; scale: number; rot: number }
export interface Look {
  view: View
  wipe: number; wipeAxis: 'x' | 'y'
  mix: number                                   // 0 = A alone, 1 = B alone
  pip: { corner: 'tl' | 'tr' | 'bl' | 'br'; big: 0 | 1 }
  zoom: { k: number; x: number; y: number }
  align: Align
}
/** Extends the page's own cursor tie, so LapPage, Corners and `once` keep working. */
export interface CompareEngine extends Clip {   // Clip: social/clipSync.ts
  readonly kind: 'frames' | 'elements'
  readonly place: number
  rate: number
  lock: Lock
  step(n: number): void                         // frames of A, either way
  look(l: Look): void
  sound: 'off' | 'a' | 'b'
  /** Both pictures of this place are on the screen. */
  settled(): Promise<void>
  still(which: 0 | 1): Promise<ImageBitmap>     // freeze pair, share card, poster
  stats(): CompareStats
  close(): void
}
export interface EngineEvents {
  moved(f: number): void                        // playing moved the cursor
  shown(clip: 0 | 1, f: number): void           // the picture now on the screen
  state(s: 'loading' | 'ready' | 'playing' | 'paused' | 'stalled'): void
  failed(why: string): void                     // page falls back to 'elements' at the same place
}
export interface CompareStats { shown: [number, number]; expected: [number, number]; placeErrMs: { p50: number; p95: number }; lateRefreshes: number }
export function makeEngine(host: HTMLElement, a: CompareClip, b: CompareClip, on: EngineEvents): Promise<CompareEngine>
```

### 4.2 Step one: elements + CSS (P0)
Both `<video>`s go in one `.cmp-stage` grid. `data-view` on the stage picks the layout.
- Wipe: same grid cell, B has `clip-path: inset(0 0 0 var(--wipe))`. Ghost: `opacity: var(--mix)`. Diff: `mix-blend-mode: difference` with `isolation: isolate` on the stage. Align and zoom: `transform` with `will-change`.
- Write only the custom property from the pointer handler; no Preact render per move.
- The stage takes A's aspect ratio; B is `object-fit: contain`. If the shapes differ, say so and prefer Side.
- Cost: overlays blended by the compositor may lose the hardware overlay path. Measure on a phone before release.
- The page has a strict `style-src` (`csp-plugin.mjs`): set styles through the DOM API, as the app does now, never a `style` string in HTML.

### 4.3 Step two: FramePair (measured in WEB-271, not shipped)
**Built as a prototype, measured against the two `<video>` elements, and left out of the bundle.** The rule was: default only where it is better, and no worse in start-up and memory. It lost no fewer frames, and it starts later.

How: synthetic films only (4K59.94 HEVC with a key frame a second; 720p29.97 H.264 likewise). Two laps from one file and from two; lap 2 near lap 1's pace ("mild") or gliding 0.5-2x ("wild"). Headless Chrome, 1440x900 at 2x, an M3 Pro, engines interleaved, 4 runs a cell. **The machine was busy with other work (load average 15-50), so start-up and seek vary a lot between runs.** Medians of the runs, elements / FramePair:

| case | start-up ms | seek p50 ms | step p50 ms | apart p50, frames | apart p95, frames | memory MB |
|---|---|---|---|---|---|---|
| 4K, one file, mild, ghost | 172 / 239 | 125 / 176 | 83 / 17 | 0.7 / 0.3 | 2.0 / 0.7 | 638 / 323 |
| 4K, two files, mild, side | 159 / 224 | 167 / 192 | 67 / 17 | 0.8 / 0.2 | 2.3 / 0.8 | 502 / 188 |
| 4K, one file, wild, side | 373 / 348 | 184 / 257 | 91 / 17 | 0.9 / 0.3 | 3.8 / 0.9 | 554 / 248 |
| 4K, two files, wild, side | 122 / 235 | 175 / 217 | 75 / 17 | 0.9 / 0.3 | 3.8 / 0.9 | 498 / 184 |
| 720p, one file, mild, ghost | 31 / 92 | 17 / 50 | 17 / 17 | 0.7 / 0.3 | 1.8 / 0.8 | 210 / 109 |
| 720p, two files, wild, side | 31 / 64 | 22 / 42 | 17 / 17 | 0.8 / 0.4 | 2.1 / 1.0 | 273 / 87 |

- **Lost frames** (counted as in section 2: a frame the screen has no refresh for is no loss): medians -0.2 to 0.5 % at 4K for both. At 720p lap 2 lost 1.6-1.7 % with elements and 0 % with FramePair, but the elements' runs drew at 44-49 Hz there and FramePair's at 60, so that is not a clean win.
- `droppedVideoFrames` says 180-206 in 10 s where lap 2 runs at up to 2x, while the avoidable loss is about nothing: 60 pictures a second cannot show 120. WEB-262's 3-11 % is probably this. That is a guess: its runs were not repeated.
- **Apart, by a barcode in real screenshots:** at 4K about the same in the middle (0.1-0.9 frames against 0.3-0.8), with a better worst case for FramePair (up to 1.0 against up to 3.1). At 720p FramePair was worse in the middle (0.7-1.9 against 0.6-0.7): its two canvases are not shown in one refresh. One canvas for both would mend that; not built.
- **What it wins:** a step takes one refresh instead of 4-5 at 4K, the two stay closer by the decoder's clock, and memory is a half to a third.
- **What it costs:** it starts 60-110 ms later in five of the six cases, seeks 25-75 ms later, and adds about 159 KB (raw) of worker.

If it is taken up again: use it for stepping while paused, where it is plainly better, and leave playing to the elements. The design below is kept for that.

**Three and four laps** (`compare/Grid.tsx`) run on elements. Measured at load 13-16 with 2, 3 and 4 films: at 4K60 the further laps keep to lap 1 within 1.3 ms p50 and 2 ms p95, laps 2-4 each lose about 3.5 % of their frames, and it is the same 3.5 % with two films as with four. At 720p30 the loss is at most 0.3 %. Memory at 4K: 77 MB for two, 208 for three, 323-327 for four. So four is the cap because the table holds four laps, not because of the decoder. All of them ran at lap 1's pace here; four 4K films gliding at different paces, and any phone, were not measured.

Why not rate control alone: rVFC is best effort and the web.dev article itself points to WebCodecs for frame-accurate work [S1]; WebKit has open bugs on wrong `mediaTime` and wrong frames from it [S4]. Two media elements have no promise of staying together.

**Pipeline** (one worker, both clips):
1. `mediabunny` 1.66 is already a dependency. Open each clip from its Blob; later from a URL with byte ranges. The clips are H.264, 720p at most, 30 fps, **a key frame each second** (`CLIP_*` in `export.worker.ts`), so any frame is at most 30 decodes away.
2. One iterator per clip, `VideoSampleSink.samples()`, starting at the wanted place. It avoids decoding a packet twice [S5].
3. On output: upload to a WebGL2 texture ring at once, then `close()` the frame. Unclosed frames can stall a decoder [S6], and Chrome on Android has an open bug where a decoded frame can be drawn only once [S7]; a texture copy avoids both.
4. On each refresh, `schedule.ts` picks A's frame for the clock's time, then B's frame for **that A frame's place**, not for the clock. Draw both in one call. They cannot be apart by more than half a B frame.
5. Post `{fA, fB}` to the page at most once per refresh; the page moves map, trace and clocks from it.
```ts
// schedule.ts, pure and tested without a browser
export function pick(clockS: number, a: CompareClip, b: CompareClip, lock: Lock): { kA: number; kB: number; f: number }
export function expectedFrames(a: CompareClip, b: CompareClip, hz: number, rate: number): [number, number]
```
**Clock and sound.** Sound off: `performance.now()` × rate in the worker. Sound on: a hidden `<audio>` of that clip is the master and its `currentTime`, smoothed as `PairSync.heard` does, drives the worker. B's sound at a gliding rate warbles; when B is chosen, make B the clock and let A follow.

**Scrub.** While the pointer moves: keep only the latest wish; show the nearest frame already in the ring, then the exact one. If p95 is over 80 ms, add a 640×360 all-frames cache of the second around the cursor. No separate proxy file for shared clips: 720p with 1 s GOPs is one already. The analysis page has its own 720p proxy (`proxy.worker.ts`).

**Step and reverse.** Decode the whole GOP to the half-size cache, show from it, then swap in the sharp frame at rest.

**Loop.** Keep the first 6 frames of the loop's start as textures, so the turn has no seek.

**Memory.** A 1280×720 RGBA texture is 3.7 MB. Ring of 8 per clip = 59 MB for both. Half-size GOP cache 0.92 MB × 30 × 2 = 55 MB. Drop the cache when hidden or on a phone with low `deviceMemory`.

**WebGL2, not WebGPU, first.** One shader of about 60 lines covers every mode. WebGPU's external textures are zero-copy but die at the end of the task [S8], which does not fit a ring; support is also younger. Revisit only if upload is measured as the bottleneck.

### 4.4 Which engine, where

| browser | FramePair | note |
|---|---|---|
| Chrome, Edge | yes | open bug: decoder throttled 5-10× on displays of 144 Hz and up [S7]. Watch starvation, fall back |
| Safari | 26+ by caniuse [S9] | probe, do not read the version |
| Firefox desktop | 130+ [S9] | probe; H.264 depends on the OS |
| Firefox Android | no WebCodecs, no MediaRecorder listed [S9, S10] | elements + CSS; no voice notes |

Choose by `VideoDecoder.isConfigSupported` for both clips, WebGL2 in a worker, and a first frame within 1 s. **Fallback at run time:** starved on more than 5 % of refreshes over 3 s → element engine at the same place. That is the rule `ComparePane` uses for its pane B.

### 4.5 The analysis app's Compare
`ComparePane.tsx` runs free in real time while playing, on purpose: the gap between pictures is the time gap, and live distance lock was refused on the desktop for its ~765 ms double seek. FramePair makes no seeks while playing, so the reason does not carry over, **but it is an owner ruling**. Offer `Same place | Real time` there with Real time as default, P1. Original 4K HEVC chapters should use the 720p proxy for FramePair; two 4K decodes are not in this budget.

### 4.6 Export
`CompareConfig.layout` gains `'wipe' | 'ghost' | 'pip'`. `compareGeometry` returns one-pane size for these; the worker's pane draw (`export.worker.ts`, near line 701) needs a clip or alpha. `comparePlan` already locks B by place, so timing is unchanged and what you watch equals what you save. The defaults must stay as they are: `check.mjs` holds them to the desktop's. Add `freeze: { atS, holdS, drawing }[]` in P1.

## 5. Performance budget
Design targets **[J]** on an M-series Mac and a mid-range phone; add to `budgets.json` once measured.

| | desktop | phone |
|---|---|---|
| open pair → both first pictures | 500 ms | 1200 ms |
| avoidable lost frames per lap, 1× | ≤ 2 | ≤ 10 |
| place error p95, playing / at rest | ≤ 1 B frame / 0 | same |
| scrub → exact pair, p95 | 80 ms | 160 ms |
| one frame step, p95 | 33 ms | 60 ms |
| mode change | next frame, no seek | same |
| GPU memory | ≤ 130 MB | ≤ 70 MB (no GOP cache) |
| JS added to first load | 0 | 0 |

`SideBySide.js` has a 3,650-byte budget today: give the new player its own chunks and rows. `mediabunny` stays in the worker chunk.

## 6. Draw on the video (telestrator)
**What others do.** Pixellot: tools beside a paused video (pencil, square, circle, arrow, spotlight, text); the video stops when a drawing is reached, with a setting to pause only for a while [S11]. Hudl Studio: animated drawings, live drawing in coach mode [S12]. Onform: markup and voice-over that is shared at a tap [S13].

**UX**
- Pencil button or `D` pauses and freezes both pictures on the exact frames. Toolbar: pen, arrow, line, circle, spotlight, angle, text; three colours (A's, B's, white); undo; clear. Five tools on a phone, in a bottom bar.
- Draw on either picture. "Both" mirrors the shape to the same spot on the other picture (Side, Stack).
- Done → one text field, "Say what you see", then Post. It becomes a comment with a drawing at this corner.
- On playback the drawing fades in at its place and the pair holds 2 s (setting: hold, show without stopping, off). A held clock shows a pause mark, so no one reads it as lap time.
- Pins on scrubber and map. Tapping a comment seeks to it and shows the drawing.
- Keyboard and screen reader: the comment's text carries the meaning; the drawing gets an `aria-label` such as "Arrow and circle at C4, on Mia's picture".

**Stored as data**
```ts
/** Points are 0..1 of the source picture, before zoom, wipe or align; top left is 0,0. */
export type Pt = readonly [x: number, y: number]
export type Shape =
  | { k: 'pen' | 'line' | 'arrow'; p: Pt[]; c: Ink; w: number }   // w: fraction of picture height
  | { k: 'circle' | 'spot'; at: Pt; rx: number; ry: number; c: Ink }  // of picture width, height
  | { k: 'angle'; p: readonly [Pt, Pt, Pt]; c: Ink }              // degrees are worked out, not stored
  | { k: 'text'; at: Pt; s: string; c: Ink }
export type Ink = 'a' | 'b' | 'white'                             // theme colours, not hex
export interface Drawing {
  v: 1
  /** The clip each layer is on: a post id, so it survives A and B being swapped. */
  layers: { postId: string; clipS: number; shapes: Shape[] }[]
  holdS: number                                                   // 0..10
  view?: Pick<Look, 'view' | 'wipe' | 'mix' | 'align'>            // to show it as it was drawn
}
// social/contracts.ts, both optional so old comments and backups stay valid
interface Comment { /* … */ drawing?: Drawing; vsPostId?: string }
```
- **Position is the anchor:** `Comment.atM` (exists, metres along the lap). `clipS` is the exact frame for that clip. If the start line is moved or the clip is cut again, `atM` wins and the frame is found again through `ClipVideo.t`.
- Why not a PNG: vectors stay sharp at any size, weigh about 1-4 KB, can be edited, moderated and drawn into an export.
- Limits, checked where it is written and on import (`lapFile.ts`, backup): 40 shapes, 200 points a stroke, 140 characters a text, 16 KB in all, all numbers finite, x and y within −0.1..1.1. Text goes through `fillText` or `textContent`, never HTML, and through the same moderation as comments.
- Pen: keep pointer positions from `getCoalescedEvents`, simplify (Douglas-Peucker, 0.002), draw as quadratic curves.
- Privacy: a drawing on a private or friends-only lap has that lap's audience, never wider.

**Voice notes (P1).** `MediaRecorder` on the microphone only, 60 s at most. **Do not record the screen**: store the sound plus an event list `{ atMs, place?, rate?, look?, shape? }[]` and replay it through the engine. Small, sharp, editable, and each viewer has the video already. Pick the type with `isTypeSupported` and keep it in the record; check that a file made in one browser plays in the others, else convert with `mediabunny`. Permission is asked at the button press; keep the text field as an equal way in.

## 7. Order of work
**P0** (after `types.ts` lands, 1-5 run in parallel)
1. `ComparePlayer` stage with the mode switch, CSS modes Side, Stack, Wipe, Ghost, PiP; desktop and phone.
2. Corner loop chips, previous and next corner, keys, Δ band and corner ticks on the scrubber.
3. `schedule.ts` + the avoidable-loss and place-error measure in `check:pair` and `social-side-by-side`.
4. `frame.worker.ts` + `frameEngine.ts`, off by default (`?engine=frames`) until it beats elements on the §5 table; then default with fallback.
5. Drawings: `drawing.ts`, painter, `DrawLayer`, `Comment.drawing`, hold on playback.
6. Links that open the exact view: mode, place, corner, loop, drawing. Joins 1, 2 and 5, so it goes last.

**P1**: Line up (two-point, difference); linked zoom; Race lock and the toggle in `ComparePane`; wipe, ghost and PiP export with freezes; freeze pair at apex as a share card; voice notes; thumbnails on the scrubber; 60 fps clips when the source has them (0.25× is 7.5 pictures a second at 30 fps; about doubles the size).

**P2**: automatic line-up from picture features of the static kart; Even pace; three or more laps; WebGPU; drawings that follow a point; live drawing with others; AI-suggested corner to look at.

**Do not build**: manual sync marking as a normal step; a drawn ghost kart inside the onboard picture (GPS sideways error is too large; F1 needs scans and hand work [S2]).

## 8. Risks

| risk | answer |
|---|---|
| Ghost looks broken with different mounts | recommend by same camera, Line up, Side stays default |
| Two decoders and a GL ring on a weak phone | probe, starvation rule, element engine, smaller ring |
| 144 Hz decoder throttle in Chrome | test on a 120/144 Hz screen; the starvation rule catches it |
| Tab hidden: worker keeps decoding | pause on `visibilitychange`, free rings after 10 s |
| Clips later come from another origin | page is COEP `require-corp`: the server must send CORP/CORS and byte ranges; CSP `connect-src` and `media-src` need that host |
| Colour differs between `<video>` and canvas (open Chrome bug on macOS H.264 colour space [S7]) | both pictures go through one path, so they match each other |

## 9. Sources
- [S1] https://web.dev/articles/requestvideoframecallback-rvfc
- [S2] F1 ghost cars, via search summaries, articles not opened: https://www.autosport.com/f1/news/how-the-incredibly-tight-f1-2025-is-told-through-ghost-cars/10759038/ · https://the-race.com/formula-1/why-f1-shouldnt-be-afraid-to-embrace-ghost-cars/
- [S3] https://support.dartfish.tv/en/support/solutions/articles/27000048151-blended-comparison-video-overlay-
- [S4] WebKit 260798, 283448, 321014 in https://bugs.webkit.org/buglist.cgi?quicksearch=requestVideoFrameCallback
- [S5] https://mediabunny.dev/guide/media-sinks
- [S6] https://www.w3.org/TR/webcodecs/ · https://developer.chrome.com/docs/web-platform/best-practices/webcodecs
- [S7] https://www.remotion.dev/docs/mediabunny/webcodecs-bugs
- [S8] https://webgpufundamentals.org/webgpu/lessons/webgpu-textures-external-video.html
- [S9] https://caniuse.com/webcodecs (via search) · [S10] https://caniuse.com/mediarecorder
- [S11] https://docs.pixellot.tv/portal/en/kb/articles/telestrations
- [S12] https://www.hudl.com/products/studio (via search) · [S13] https://apps.apple.com/us/app/id1490334045 (via search)
- Also: Kinovea sync and 50 % superposition https://kinovea.readthedocs.io/en/latest/comparison/synchronization.html · RaceRender https://racerender.com/RR3/docs/HowTo-TwoVehicleMap.html · Circuit Tools, two laps with green and red borders for faster and slower (via search) https://vboxmotorsport.co.uk/en/circuit-tools · TikTok Duet layouts (via search) https://newsroom.tiktok.com/feature-highlight-new-layouts-for-duet?lang=en · steering by rate with a seek for big drift https://github.com/tjenkinson/media-element-syncer

**Not covered:** GoPro Quik was not researched. Nothing useful came back on Coach's Eye beyond its retirement in 2022 (sources disagree on the month). No product was tried by hand. Browser support is as listed on the pages above, not tested.