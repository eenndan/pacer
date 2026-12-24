# Pacer web: visual and interaction spec (2026-12-24)

How to read it. "Phone / tablet / desktop" = <768 / 768–1263 / ≥1264 px. Sizes are CSS px. Contrast ratios here were computed (WCAG formula).
Everything marked † is my recollection or design judgement, not something a source confirmed. The rest of the platform claims link to §9.

## 1. Art direction: "Night session"
A floodlit kart track after dark. The page is near-black and neutral, and nearly all colour comes from the drivers' own material: video, the glowing racing line, the times. Pacer's own mark is **heat**: a line that goes from ember through flame to white-hot as speed rises, used for track art, progress bars and the story ring. Lap times are the headline typography: big, tight, tabular, slightly condensed-feeling through weight and tracking. Two shapes repeat: the **racing line** (rounded, glowing) and the **kerb** (a slanted 12° cut used on rank chips and the active tab mark, nowhere else). The interface moves like a kart: quick to respond, one small overshoot, settled. Borrow Instagram's habits (rail, rings, double tap, sheets, 3-column grid), not its look: no pink-purple gradient, no script logo. The one thing no rival has is **two laps side by side in one tap from any post**, so Compare gets the centre of the bar.

Rules that keep it modern:
1. Media first, chrome last. Every feed item begins with a picture ≥ 60% of its height.
2. No boxed cards on phone. Separate by space, not borders. Borders only on inputs and floating layers.
3. One filled accent button per screen. Everything else is tonal (surface-2 fill) or an icon.
4. No underlined text links as actions, no native-looking `<select>`: use chips, segmented controls and sheets.
5. No explanatory sentence under a heading. Move "samples / this browser only" to one dismissible notice in Me > Settings, plus the small "Sample" tag already on items.
6. Relative time ("2 d"), full date in `title`.
7. Every tap gives visible feedback in <100 ms, before any storage write.

## 2. Tokens
```css
:root{ color-scheme:dark;
/* surfaces: neutral, no blue tint. Elevation = lighter surface, not a border */
--bg:#0b0b0d; --sf1:#141417; --sf2:#1d1d21; --sf3:#28282e; --hair:#ffffff14; --hair-2:#ffffff29;
--fg:#f5f5f7; --fg-2:#b4b4bd; --fg-3:#8b8b96;            /* 18.1 / 9.6 / 5.8 :1 on bg; fg-3 not on s3 (4.35) */
/* brand */
--flame:#ff5a1f; --flame-t:#ff7a45; --amber:#ffb21e; --on-flame:#1a0800;   /* dark ink on flame 6.2:1; white is only 3.1, never use it */
--g-heat:linear-gradient(100deg,#ffb21e,#ff5a1f 62%,#f0341a);  /* primary button, own-lap accents */
--g-ring:conic-gradient(from 210deg,#ffb21e,#ff5a1f,#f0341a,#ff5a1f,#ffb21e); /* unseen story */
--g-scrim:linear-gradient(to top,#000c 0,#0009 35%,#0000 100%);
/* lap rank: ONLY for a lap's or sector's standing */
--rank-record:#c07bff; --rank-pb:#2ee27d; --rank-off:#ffd60a;  --on-record:#1a0a2e; --on-pb:#04200f; --on-off:#201a00;
/* delta: always with sign AND ▲▼, never colour alone */
--gain:#2ee27d; --loss:#ff5c5c;
/* compare identities: fixed in map, chart, video frame and label */
--me:#ff7a1a; --rival:#35c8ff; --third:#f5f5f7; --fourth:#ff8ad8;
--like:#ff2e63; --link:#6cb8ff; --err:#ff8f85; --err-bg:#331614;
/* speed ramp: lightness rises with speed, so it survives colour blindness and greyscale */
--v0:#a83214; --v1:#ff5a1f; --v2:#ffb45e; --v3:#fff3d6;
/* space, radius */
--s1:4px; --s2:8px; --s3:12px; --s4:16px; --s5:24px; --s6:32px; --s8:48px; /* spacing: unchanged from today */
--r-s:8px; --r-m:12px; --r-l:18px; --r-xl:28px; --r-full:999px;
/* shadow: floating layers only */
--e1:0 1px 2px #0006; --e2:0 8px 24px #0008; --e3:0 24px 64px #000b;
/* glass: bars over moving media only */
--glass:#0b0b0dcc; --blur:saturate(1.6) blur(20px);
/* motion */
--d-1:90ms; --d-2:180ms; --d-3:280ms; --d-4:420ms;
--out:cubic-bezier(.2,.8,.2,1); --in:cubic-bezier(.4,0,1,1);
--spring:cubic-bezier(.3,1.5,.5,1); --glide:cubic-bezier(.2,.9,.2,1); }
@supports (transition-timing-function:linear(0,1)){:root{
--spring:linear(0,.097,.315,.565,.79,.959,1.066,1.116,1.126,1.108,1.079,1.048,1.021,1.001,.99,.985,.984,.987,.991,.995,.998,1,1.002,1.002,1); /* damping .55: hearts, chips, badges; 420ms */
--glide:linear(0,.065,.206,.369,.525,.658,.765,.846,.905,.946,.973,.989,.999,1.004,1.006,1.006,1.006,1.005,1.004,1.003,1); /* damping .85: sheets, tabs; 280–420ms */ }}
/* light: follow the system, with a manual override on <html data-theme> */
[data-theme=light]{ color-scheme:light;
--bg:#fff; --sf1:#f6f6f8; --sf2:#ececf0; --sf3:#e0e0e6; --hair:#0000001a; --hair-2:#00000033;
--fg:#111114; --fg-2:#55555f; --fg-3:#6a6a75; --flame-t:#c23a06; --rank-record:#7a2be0; --rank-pb:#0a7a3f; --rank-off:#8a6500;
--gain:#0a7a3f; --loss:#c9201f; --me:#b34600; --rival:#0070a8; --third:#111114; --fourth:#a3247c; --like:#c01040; --link:#0a5fc2; --glass:#ffffffd9; --e2:0 8px 24px #0000001f; --e3:0 24px 64px #0003 }
```
- **Light text on rank fills**: in light theme rank chips are tinted (12% colour fill + coloured text), not solid. In dark they are solid with the `--on-*` ink.
- **Media stays dark in both themes**: video, track art, HUD and the watch feed keep the dark tokens (`data-theme=dark` on the container). Charts follow the theme.
- **Purple conflict**: avatars now use purple, blue and green fills, which will read as ranks. New avatar palette: `#8f4a2a #7a5a1e #4d5f66 #6b4a55 #3f5a5a #5a5148`, white initials.
- **Speed ramp conflict**: the present red→yellow→green ramp means "bad→good" beside green/red deltas. The heat ramp fixes that. In a comparison, the map uses `--me`/`--rival` or gain/loss, never the ramp at the same time.
- The palette's neutral shift follows Linear's 2026 refresh, which left its blue-ish dark for a warmer, less saturated grey, dimmed its sidebar and cut dividers [1].

**Type** (system stack; no web font). `--font: ui-sans-serif,-apple-system,"SF Pro Text","Segoe UI Variable","Segoe UI",Roboto,sans-serif`
| token | size/line/weight/tracking | use |
|---|---|---|
| time-xl | clamp(56px,16vw,96px)/.92/800/-.045em | lap hero, watch end card |
| time-l | 40/40/800/-.035em | feed overlay |
| time-m | 22/24/750/-.02em | leaderboard, grid of 2 |
| title | 24/28/750/-.02em | page title, track name |
| head | 17/22/650/-.01em | section, sheet title |
| body | 15/21/400/0 | captions, comments |
| meta | 13/18/450/0 | time, counts, secondary |
| tag | 11/14/700/.02em | chips, tab labels. Nothing smaller than 11 |

All times: `font-variant-numeric:tabular-nums`. Render thousandths at 62% size, same baseline, `--fg-2`: 0:35.<small>673</small>. This one detail makes a time look designed. Section heads are sentence case; drop the grey CAPITALS labels.

**Icons: Phosphor** (MIT, six weights incl. matching Regular and Fill [2]; the desktop app already uses Phosphor, so the two match). Inline `<path>`, viewBox 0 0 256 256, `fill=currentColor`. 24px in feed and rail, 26 in the bottom bar, 28 in watch, 20 in meta rows. Regular = off, Fill = on: that swap *is* the selected state. Needed: house, film-slate, columns (compare), compass, plus-square, heart, chat-circle, paper-plane-tilt, bookmark-simple, bell, magnifying-glass, trophy, flag-checkered, map-trifold, gauge, dots-three, x, play, pause, speaker-high/slash, caret-*, lock-simple, arrows-left-right, sliders-horizontal, share-network, user-circle. Copy the SVG paths from the repo and keep its licence text beside them.

**Text size.** Write text sizes and line heights in px, as they are at the usual default of 16 px: the build says them in rem
(`scripts/text-plugin.mjs`), so they follow the size a person set in their browser; width queries, in CSS and in `matchMedia`, too. `12PX` stays
as it is. A box that holds text has no fixed `height`: `min-height`, with `calc(32px + var(--up))` where one line must still fit; a column of figures is
`calc(48px + var(--up) * 2)` or `max-content`, not `48px`. On a canvas multiply by `TEXT` (`kit/textSize.ts`); saved pictures and clips never do.
With a default above 16 px the page has `data-big` and takes `kit/bigText.css`. In front of it the build puts, for every sheet, that text cut with an
ellipsis wraps, a line clamp is twice as long and a one-line box of a fixed `height` grows; what a component needs besides stands in that file, as
`:root[data-big] …`, never in the component's own. Heights in queries stay px. `npm run smoke -- big-text` walks six pages at 24 px.

## 3. App shell
**Navigation, five destinations** (seven text words today): **Home · Watch · Compare · Explore · Me**. Tracks and Records become tabs in Explore. Library/Analyse live in Me and in Create. Activity is the bell, top right of Home (phone) or a rail item. Instagram moved Create to the top-left and gave Reels and DMs the two best slots because they drove growth [3]; our equivalents are Watch and Compare.

| | phone | tablet | desktop |
|---|---|---|---|
| nav | bottom bar 50 + safe area, 5 icons at 26, no labels except Compare's filled pill 52×34 | rail 72, icons only, tooltip on the right | rail 244, icon + 15px label, row 48, radius 12 |
| top bar | 48, only on Home: `+` left, wordmark centre, bell right; hides on scroll down, returns on scroll up | none | none |
| content | full bleed, gutter 16 for text, 0 for media | one column 600, centred | feed 560 + gap 48 + aside 320, centred in the rest |
| aside | – | – | you row 56, "Beat this week" (one target lap), 4 rivals, records for your home track |
| sheets | bottom sheet, 28 top radius | centred dialog 560 | dialog 560, or right panel 400 beside media |

(†Instagram web measures about 244 rail / 72 collapsed / 470 feed; only 470 turned up in a third-party stylesheet. We go to 560 because our media carries numbers.) Threads also went back from many columns to one feed with a labelled left rail in 2026 [4].

- Rail order: wordmark 72 high · Home · Watch · Compare · Explore · Activity · Create · Me (avatar 26) · spacer · More (theme, settings, shortcuts). Active = Fill icon + 700 weight + 3px kerb-cut flame bar at the left edge. Rail text is `--fg-2` otherwise, so content leads.
- Pages wider than the feed (compare, track, records): max 1440 with 24 gutters. Watch: full window minus the rail.
- Glass only on the phone's two bars and controls over video, with an 80% opaque base so text holds without blur. NN/g's critique of Liquid Glass is that text over see-through layers loses contrast [5]. Under `prefers-reduced-transparency` or no `backdrop-filter`: `--glass` becomes `--sf1`.
- `z`: content 0, bars 10, sheet 30, toast 40. Use `<dialog>`/popover, so no z wars.
- Give the scrolling page `padding-bottom: calc(50px + env(safe-area-inset-bottom))`; use `100dvh`, never `100vh`.

## 4. Screens and components
### 4.1 Feed post (phone 390)
```
[avatar 36] Apex Otter · 2 d                    [Follow][…]   row 56, gutter 16
┌────────────── media 390×488 (4:5), radius 0 ─────────────┐
│ [▰ PB] rank chip 24h, top-left 12        [speaker 32]     │
│                video cover-cropped, or track art          │
│ 0:35.673  time-l, bottom-left 16        track mini 84×84  │
│ Quillmere Park · Senior · Damp   (meta, white)            │
│ ▁▂▅▃▂▆ speed line 28h, playhead runs over it              │
└───────────────────────────────────────────────────────────┘
♥ 56   💬 3   ➤          [ ⇄ Compare  +3.409 ]   🔖         row 48
Caption, 2 lines then "more"                                body
View 3 comments                                             meta
```
- Order after the media is fixed. The **Compare pill** (h 34, `--sf2`, `--rival` icon, gap to *your* best at that track) is the only labelled action. No lap there yet: "Compare" against the record.
- Text over media sits on `--g-scrim` over the bottom 45%; aim for ≥60% black under white text (5.7:1 even over white video).
- **No video?** Draw *track art*: 4:5 dark canvas, racing line 6px in the speed ramp + 24px blurred copy at 45% for glow, radial floodlight `#2a1408→#0b0b0d` behind it, a kart dot running the lap at 4× when ≥60% in view. Pre-render to a bitmap; animate only the dot.
- **Autoplay**: muted, one at a time, the post nearest the centre with ≥60% visible (IntersectionObserver); pause on leave. Poster always present so nothing flashes. `prefers-reduced-motion` or `saveData`: no autoplay, 64px play button.
- **Comparison post**: media is two 16:9 videos stacked (390×219 each, 2px gap), identity-coloured 3px left edge, live delta pill between them (h 32, centred). **Session post**: carousel by scroll-snap, best lap / all laps / progress, dots 6px.
- Desktop: media 560×700 max, `max-height:min(700px,100dvh - 180px)`, radius 12. Gap between posts 32 (phone 20). First post fully visible at 1280×800.
- Every 5th slot is a non-post row: rivals to follow (cards 156×200), a challenge, or "record fell at your track".

### 4.2 Stories row = "Hot laps"
Top of Home. Row 108: ring 72 (3px ring, 3px gap, avatar 60), name 11/14 one line, pitch 84, gutter 12, scroll-snap, no scrollbar. First item: your avatar with a 22px flame `+`. Ring: unseen `--g-ring`; a record inside: solid `--rank-record`; seen `--hair-2`. Content: each followed driver's laps of the last 7 days. Viewer: 9:16, segments 2px at the top, tap right/left thirds, hold to pause, swipe down to close, swipe sideways for the next driver, a bottom "Compare with mine" button. Desktop viewer: centred 420×747 with neighbours at 60% scale and 40% opacity.

### 4.3 Watch: vertical video feed
- Container `height:100dvh; scroll-snap-type:y mandatory; overscroll-behavior:contain`; each item `scroll-snap-stop:always`. Keep 3 mounted (previous, current, next); preload the next poster and first segment only.
- Phone: video covers the screen. A 16:9 GoPro loses about two thirds of its width in a 9:16 crop, so give a **Fit** control (or pinch): 16:9 at full width at 18% from the top, over a blurred still of the poster (blur the still once, not the live video), telemetry below.
- Right column, 12 from the edge, bottom 96: avatar 48 with follow `+` 20, like, comment, compare, save, share; icon 28 in a 48×48 target, count 12/700, gap 12.
- Bottom-left, width `calc(100% - 88px)`, bottom 20: name + Follow, time-l + rank chip, track · class, caption 1 line. Bare text on the scrim: **remove both opaque panels**.
- HUD: speed as a 34/800 number with a 96px arc gauge top-right; mini track 88×88 beside it; delta pill under the top bar, centre. Long press (or the eye icon) hides everything.
- Scrubber: 3px line at the very bottom, grows to 8 with a 14 thumb on touch; corner ticks at each corner; scrubbing shows a "C5 · 71 km/h" bubble. No permanent control bar.
- Top: two text tabs, "For you / Following", 17/700, 24 gap. Never a floating X.
- Desktop: video stage centred, height `100dvh - 32px`, radius 16, natural 16:9 up to 1100 wide. Action column outside at the right, prev/next round buttons 44 at the far right. Comments open as a 400 panel and the stage shrinks with `--glide`. ↑↓ J K, space, L like, C comments, V compare. TikTok's desktop redo likewise went for a modular, less distracting layout and kept a floating player [6]: offer Document/Video PiP where present.

### 4.4 Lap page and Compare
- **Lap hero**: phone media 390×488 edge to edge with the time-xl on the scrim; desktop 16:9 stage on the left (max 960), 400 panel at the right holding driver, time, sectors, comments. Under it one row: `Compare with my lap` (filled, h 48), like, comment, save, share, more. "Learn", "Open in analysis" and "Beat this lap" go to a second row of tonal chips h 36.
- Sector strip: 3 blocks, h 56, gap 4, filled with rank tint (purple/green/yellow), time 17/750 inside. Colours follow live timing: purple = best of all, green = own best, yellow = no improvement [7].
- **Compare stage, phone**: 390×219 video A, 44 delta bar, 390×219 video B, then a sticky 56 transport, then tabs `Speed · Line · Corners · Sectors`. Stage stays pinned at half scale while the tabs scroll. **Desktop**: two videos side by side above, 72 delta ribbon across both, chart left 2/3 and map right 1/3, all on one playhead.
- Delta: number 40/800 in gain/loss with ▲▼; ribbon chart fills from its zero line. Drag anywhere on chart, map or ribbon to scrub all of them.
- Lap picker: a sheet with search, chips `My best · Record · Rivals · Following · Same class`, rows 64 with track art 48. Swap button turns 180°.
- Share result: 9:16 or 4:5 card with both names, delta, map coloured by who is faster.

### 4.5 Profile
Phone: cover 390×140 (their best lap's track art, faded to bg) → avatar 88 overlapping by 44, ring if hot laps → name title, handle meta, bio 2 lines, one line "Senior · 125 two-stroke · Quillmere Park" → stats row 3 equal cells (laps, followers, records; value 20/750 above label 13) → buttons h 36, radius 10: `Follow` flex 1, `Compare` flex 1, `…` 36 → pinned highlight circles 64 (one per track) → sticky icon tabs 48: Grid, Videos, Progress, Saved.
Desktop: avatar 150, header column 935 max†, same grid.
**Grid**: 3 columns, gap 2 (desktop 4), tile 3:4 (Instagram's grid has been 3:4 since 2025 [8]), 129×172 on phone. Tile = poster or track art, time 15/750 bottom-left on scrim, rank mark 16 top-right, comparison/session glyph 16. Nothing else: no date, chips or track name. Hover (fine pointer): 40% dim, ♥ and 💬 counts. Filter chip row above by track.

### 4.6 Explore
Search field 44, radius 12, sticky; focus opens a full page with recent and suggestions. Segments: `Laps · Tracks · Records · Drivers`. **Laps mosaic**: phone 3 columns, gap 2, block of 3 rows: one 2×2 tile (autoplays muted) and five 1×1, big tile alternates left/right. Desktop 4 columns, max 1080, gap 4. CSS grid with `grid-auto-flow:dense`, tile ratio 3:4. **Tracks**: 2 columns, 171×214, track art, name, your best / record. **Drivers**: cards 156×200, avatar 72, one reason ("2 tenths ahead of you at Tinder Hollow"), Follow h 32.

### 4.7 Comments sheet
Phone: sheet at 70dvh, drag to 100 or closed, grab bar 36×4, title "3 comments" 48. The media stays visible, scaled above it. Row: avatar 32, name 13/650 + time inline, text 15/21, "Reply" 13, heart 16 at the far right with count under. **Moment chip** `C5 · 167 m` h 24, `--sf2` with flame dot: tap seeks video, map and chart. Quick reaction row of 6 above the keyboard (🔥 👏 😮 😂 🏁 💜, 40×40). Composer 52, sticky, avatar 28, round field, Send appears only with text; a "pin to this moment" toggle prefilled with the playhead. Desktop: 400 panel. Remove "Comment on this place" as a heading.

### 4.8 Create and share
`+` opens a sheet with 4 rows of 64: **Add video** (GoPro drop), **Post a lap**, **Post a comparison**, **Open lap file**. The dashed drop band leaves Home; dropping a file anywhere still works, showing a full-window flame-tinted overlay.
Post flow, 3 steps, full screen on phone / 960×640 dialog on desktop (media left 560, form right 400):
1. *Pick*: horizontal lap tiles 112×150, best pre-chosen, star on PB.
2. *Cover*: Video, Track art, or Comparison; scrub to pick the frame.
3. *Say*: caption (autofocus, suggestion as grey ghost text with a "Use" chip), then track, class, conditions, audience as rows of 52 that open pickers, all pre-filled. `Post` h 48, full width.
Posted: the preview flies into the top of the feed (view transition) and a 24-particle flame burst if PB, once.
**Send sheet**: rivals row (avatars 64), then round 56 actions: Copy link, Story picture, Vertical clip, Lap file, System share (`navigator.share` with files when `canShare`). Vertical clip editor: preview 9:16 on top, timeline trim below, style chips; no stack of selects and sliders.

### 4.9 Activity
Grouped `Today · This week · Earlier`, head 17. Row 64: avatar 44 with a type badge 18 (heart, flag, person, chat), text max 2 lines with the name bold and time in `--fg-3`, at the right a 44×59 lap thumb or a Follow button h 32. Unread = 8px flame dot on the right, not a left stripe. Merge ("Kerb Heron and 4 others"). First class: "**Turbo Turnip took your record** by 0.024" with a `Beat it` button. Bell badge: count in a 16 pill, `--like`.

### 4.10 Leaderboard (Track, Records)
Track header: track art 390×300 full bleed (desktop 21:9), name title, stats inline "697 m · 9 corners · 26 laps". **Podium**: three columns, first in the middle (avatar 72, others 56), record holder's ring purple, time-m. List rows 60: position 28 wide 17/750, avatar 40, name + class, time-m right, gap 13 below it in `--fg-2` (**not red**: being behind the leader is normal), thin gap bar 2px scaled to the slowest. Tap a row = compare with me; a `⇄` icon shows it. Your row: `--sf2`, sticks to the bottom edge when off screen, "3 tenths to P3". Filters: one chip row, classes then `Dry/Wet`, `Time`. Records page: class segmented control, then track cards (art 72, holder, time in purple, "held 12 d").

### 4.11 Empty, loading, error
- Skeleton in the real layout's exact size, `--sf1` with a slow heat sheen (1.6 s); only after 150 ms, so cached pages never flash. Images fade in 180 ms over a 2-colour poster.
- Lap analysis loading: the racing line draws itself with real progress (`stroke-dashoffset`), percent in time-m. This is our spinner.
- Empty: 160 track-art drawing, one head line, one filled button. E.g. Following: "Your grid is empty" → three driver cards inline. Never a blank page as in Activity now.
- Errors: toast 48 high, radius 12, above the bar, 4 s, with Undo/Retry. Offline: a 28 strip "Offline: your laps still work".

## 5. Gestures and micro-interactions
| action | what happens |
|---|---|
| Double tap media | like only, never unlike. Heart 96 at the finger: scale 0→1.15→1 `--spring` 420, tilt ±12°, hold 300, rise 40 and fade 220. Single tap waits 250 ms to tell them apart |
| Tap heart | icon Fill, scale .8→1 `--spring`; ring expands 24→44 and fades; count rolls up 180 |
| Tap video | pause/play in Watch, open the lap in the feed |
| Long press (400 ms) | feed/grid: peek at 92% with Like, Compare, Save, Send. Watch right half: 2× speed while held |
| Swipe left on a post or tile | drag past 72 opens Compare with my lap; an icon fills as you pull. Use `touch-action:pan-y` and leave 24 at each edge for browser back |
| Swipe between tabs | profile and Explore tabs only, by horizontal scroll-snap; indicator follows the scroll |
| Pull to refresh | at top, `overscroll-behavior-y:contain`, 0.5 resistance, trigger 72: a kart dot laps a 28 ring, then one full turn |
| Sheet drag | follows the finger 1:1; closes past 35% or at >0.5 px/ms. Drive by pointer events; `--glide` for release |
| Follow | flame fill → tonal "Following", width animates, tick draws 180 |
| Save | bookmark drops 4 and fills; toast "Saved · Add to a set" |
| New PB / record | time counts from old to new in 600, chip flips in, one burst, `navigator.vibrate?.(12)` |
| Press on any button | scale .97 in 90, back in 180 |
| Number change | tabular roll 180. **Never** animate live delta or speed: write the text each frame |

Every gesture has a visible button that does the same (WCAG 2.5.1/2.5.7), and `:hover` effects sit in `@media (hover:hover)`.

## 6. Motion engineering
- **Shared element**: tile/post media → lap page hero with `document.startViewTransition`; set `view-transition-name:lap-media` on the tapped element only, just before, and clear after. Baseline since October 2025 with Firefox 144 [9]. Group 320ms `--glide`, root cross-fade 160. Preact must finish rendering inside the callback: `flushSync` from `preact/compat`, or await the render. Missing API: just navigate. Back reverses and restores scroll.
- **Sheets, dialogs, menus**: `@starting-style` + `transition-behavior:allow-discrete`, Baseline since August 2024 [10]. Enter 280 `--glide` from `translateY(100%)`; exit 180 `--in`; backdrop fade 180.
- **Springs**: `linear()` in CSS variables behind `@supports`, as Josh Comeau advises; curves for transform only, not colour or opacity; an interrupted CSS spring turns abruptly, so finger-driven things use pointer events [11].
- **Scroll-driven**: profile cover parallax and shrinking title, `animation-timeline:scroll()`. Chrome 115+, Safari 26+, Firefox 159+ [12]; put it in `@supports (animation-timeline:scroll())` and let the page be complete without it.
- Animate `transform`/`opacity` only. `content-visibility:auto; contain-intrinsic-size:auto 720px` on posts.
- `prefers-reduced-motion`: transitions become 120 ms fades, no autoplay, no burst, no parallax.
- Fits our limits: hashed-style CSP (set inline styles through the DOM's style object, not style strings in HTML) and per-chunk byte budgets in `web/budgets.json` (expect to raise the CSS ones; put shell + tokens in the first load, watch/create/stories in lazy chunks).

## 7. What looks dated now, screen by screen
| screen | dated because | fix |
|---|---|---|
| all | text-only top nav and text bottom bar with 6 words; blue-slate boxes with 1px borders, everything the same weight | §3 shell, icons, neutral black, no boxes |
| home | drop zone, privacy line, title, disclaimer, links and filters come first: at 1280×800 the first lap starts at y≈395; half the card is empty; date printed in full | delete the band (→ Create), stories + media-first post. First media at y ≤ 180 |
| watch 1280 | two opaque panels cover the picture, sample text shows through behind, web-form Follow button, permanent player bar, disabled "Compare" | §4.3 bare text on scrim, side action column, thin scrubber, Compare always live (falls back to the record) |
| watch 390 | video is a 212 px strip in a black page; controls wrap to two rows | full-bleed video, HUD on it |
| profile | admin-style card, "CLASS / KART / HOME TRACK" key-values, 5 framed cards with chips; the same track drawn again and again | cover, big avatar, 3-column 3:4 grid, filter by track; vary art (video poster first, rotate and crop the line) |
| lap | giant time on nothing, the picture is a flat line map; seven actions in one text row; chart looks like a spreadsheet | media hero, one filled action, chart with area glow, 2.5px line, no box, 3 gridlines |
| explore | two tables; no pictures at all; six identical Follow buttons | mosaic + reason cards |
| track | map small in an empty box, 5 loose stats, HTML table with underlined "vs you" and red gaps for everyone | art header, podium, 60 rows, tap to compare |
| records | 16+ rows of the same amber number; "Broken 3 times" links | class switch, track cards, purple times, "held 12 d" |
| pair | good function, plain look: native selects for speed and sound, explanatory sentence, both laps in similar styling, delta small in a corner; on a phone the second video is cut by the bar | identity colours, delta as the hero, both videos in the first phone screen, icon transport |
| activity | two rows and a blank page, left stripe, disclaimer | §4.9 |
| share | eight stacked form fields, native selects | 3 visual steps, prefilled |
| comments | big ids like "167 m" with no picture link, "Sample" on every row | corner names, tap-to-seek, one notice for samples |

## 8. Build order (each can go to a separate agent once 1 is in)
1. Tokens + icons + shell (`index.html`, `nav.*`, `ui.tsx`). Keep the old names as aliases (`--panel:var(--sf1)`, `--raise:var(--sf2)`, `--acc:var(--flame)`, `--dim:var(--fg-2)`) so nothing breaks at once. The surfaces are named `--sf1/2/3` because today's `--s1…--s8` are spacing.
2. Shared pieces: `Media` (poster, autoplay, scrim, like burst), `TrackArt`, `RankChip`, `LapTime`, `Sheet`, `Segmented`, `Toast`, `Skeleton`.
3. In parallel: feed + stories · Watch · Compare/lap · profile + explore · track + records · create/share · activity + comments.
4. View transitions, gestures, light theme, reduced-motion pass. Hex colours are also hard-coded in TS and must change with the tokens: `app/{Race,StatsCharts}.tsx`, `app/{format,canvas,trackMapView}.ts`, `analysis/{reportHtml,reportPaint,reportFigures,ownMarks,chartHands}.ts`, `export/overlay.ts`, `video/lapRuler.ts`.

Done when: a lap picture is on screen without scrolling at 390 and 1280; Compare is ≤ 2 taps from any post; no `<select>` in social screens; text contrast ≥ 4.5:1 in both themes; targets ≥ 44 on touch; CLS < 0.1; scrolling holds 60 fps on a mid phone.

## 9. Sources
1. Linear, 2026 refresh: https://linear.app/now/behind-the-latest-design-refresh (read)
2. Phosphor licence and weights, third-party comparisons: https://dev.to/svgicons/lucide-vs-tabler-vs-phosphor-which-free-icon-set-fits-your-ui-4ocl (search summary; confirm against the repo's LICENSE when copying)
3. Instagram navigation, Oct 2025 test: https://www.engadget.com/social-media/instagram-tests-new-layout-that-puts-the-spotlight-on-reels-and-dms-215407062.html (summary); iPad, May 2026: https://9to5mac.com/2026/05/08/instagram-redesigns-ipad-app-to-what-it-always-should-have-been (read)
4. Threads web, Apr 2026: https://thenextweb.com/news/threads-website-redesign-direct-messages-desktop (summary)
5. NN/g on Liquid Glass: https://nngroup.com/articles/liquid-glass (summary)
6. TikTok desktop, Feb 2025: https://newsroom.tiktok.com/new-features-bring-tiktok-magic-to-desktop?lang=en (read)
7. Timing colours: https://racingnews365.com/what-sectors-are-f1-and-what-do-the-different-colours-mean (summary; not an official F1 page)
8. Instagram 3:4 grid: https://www.oktopost.com/blog/instagram-grid-size-guide/ (summary; Buffer and Fstoppers said 4:5)
9. View transitions Baseline: https://web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available.md (summary)
10. Entry animations: https://web.dev/blog/baseline-entry-animations (summary)
11. linear() springs: https://www.joshwcomeau.com/animation/linear-timing-function/ (read)
12. Scroll timelines support: https://caniuse.com/mdn-css_properties_animation-timeline_scroll (read)

Not found: any late-2026 account of Instagram's or TikTok's desktop web sizes, of a new Strava feed card, or of a 2026 Apple Sports redesign. Strava and Apple Sports therefore back nothing here. The logged-in sites were not opened. Pixel sizes in §3–4 are design decisions, not measurements of those apps.
