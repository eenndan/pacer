# The social pages: what is here, and what a backend must do

A front end only. Laps shared by people, on tracks, with likes, comments, follows and leaderboards,
in the analysis app's design. Everything is answered inside the browser: the content is synthetic
(invented people, tracks and laps from a seed, `src/social/synthetic.ts`), and what you add is kept
in this browser's IndexedDB, its videos in the browser's private file system. No request leaves the page's origin; accounts are not connected.

To see them: `npm ci && npm run build && npm run preview` in `web/`, then the address it prints. Seen in Chrome, and in Playwright's WebKit with a
phone's profile; **not** in real Safari, on a real phone, or as an app really installed. What is proven, with the times: [WEB-REPORT.md](../../../docs/WEB-REPORT.md).

| route | page | |
|---|---|---|
| none, `#/`, `#/following` | Home, the first screen: the drop screen as a band, below it laps newest first, everyone's or those of the drivers I follow, and the lap records (on a phone those are on Explore, so that the first lap is on the first screen; WEB-178) | [1280](home-1280.png) · [390](home-390.png); with a video playing on a card: [1280](preview-1280.png) · [390](preview-390.png); new laps waiting: [1280](fresh-1280.png); nobody has shared: [1280](empty-1280.png) · [390](empty-390.png); nobody followed: [1280](following-1280.png) · [390](following-390.png); `?track=`, `class`, `cond` (Dry, Wet…), `when` (1d, 7d, 30d), `video=1`, `sort=pace` narrow and order it (behind Filters): [1280](filters-1280.png) · [390](filters-390.png) |
| `#/search?q=` | drivers and tracks by name | [1280](search-1280.png) · [390](search-390.png) |
| `#/activity` | what others did about my laps | [1280](activity-1280.png) · [390](activity-390.png) |
| `#/analyse` | the analysis app: the bare drop screen, or the open session | [1280](drop-1280.png) · [390](drop-390.png) |
| `#/lap/:id`, `#/lap/:id/vs/:mine` | a lap: its video, map, speed and Δ to the record of its class (or to a lap of mine; `open-3` is lap 3 of the open recording), where the time goes corner by corner, thirds, comments | [1280](lap-1280.png) · [390](lap-390.png); with its video: [1280](video-1280.png) · [390](video-390.png); two videos side by side: [1280](pair-1280.png) · [390](pair-390.png); the corners: [1280](corners-1280.png) · [390](corners-390.png); comments pinned to a place: [1280](pinned-1280.png) · [390](pinned-390.png) |
| `#/session/:id` | a shared session: its lap times as a chart and a table, how even they were, its best lap (which opens as any lap does), comments. The id is the best lap's; a lap shared alone leads to its own page | [1280](session-1280.png) · [390](session-390.png) |
| `#/lap/:id/analysis`, `…/analysis/vs/:mine` | the lap in the analysis app's own map, speed chart, Δ and g-meter, read only, with the comments pinned to a place | [1280](analysis-1280.png) · [390](analysis-390.png); with its video: [1280](analysis-video-1280.png) · [390](analysis-video-390.png) |
| `#/learn/:lap`, `#/learn/:lap/vs/:mine` | learn from a lap: a step per corner, my biggest loss first or in the track's order, each with that stretch alone (with no lap of mine there, beside the record of its class or, on the record, the next best; `refs.ts` `bestBeside`): both lines, both speeds, what was measured, the video round and round, the driver's notes; on my own lap, the notes to write. `?c=4` is the corner open | [1280](learn-1280.png) · [390](learn-390.png); one's own lap: [1280](learn-notes-1280.png) · [390](learn-notes-390.png); studied, under Saved: [1280](studied-1280.png) · [390](studied-390.png) |
| `#/records` | the best lap of each class at every track: holder, date, margin, who held it before | [1280](records-1280.png) · [390](records-390.png) |
| `#/track/:id?class=&cond=&when=` | the outline with its corners' numbers, facts; the leaderboard by class, conditions and period with my place in it; the best of everyone; the record's history; who drives there most; recent laps | [1280](track-1280.png) · [390](track-390.png); the best of everyone: [1280](best-of-1280.png) · [390](best-of-390.png) |
| `#/vs/:a/:b` | two drivers: every track they share, their best laps there, who is quicker in how many corners, a link to compare the two laps | [1280](versus-1280.png) · [390](versus-390.png) |
| `#/clubs`, `#/club/:id?track=&class=`, `#/club/new` | clubs; one with its drivers, its leaderboard per track and class, its challenges and its drivers' laps, to join or leave, for its maker to edit or close, for others to hide or report; the form that makes one | [1280](club-1280.png) · [390](club-390.png); the list: [1280](clubs-1280.png) · [390](clubs-390.png) |
| `#/challenges`, `#/challenge/:id`, `#/challenge/new?club=&track=` | challenges by state; one with its standings, the time left and, once it has ended, its podium; the form that makes one | running: [1280](challenge-1280.png) · [390](challenge-390.png); finished: [1280](challenge-finished-1280.png) · [390](challenge-finished-390.png); the list: [1280](challenges-1280.png) · [390](challenges-390.png); the form: [1280](challenge-new-1280.png) · [390](challenge-new-390.png) |
| `#/explore` | the week's records, drivers to follow, some challenges and clubs, laps nearest one, the most studied | [1280](explore-1280.png) · [390](explore-390.png) |
| `#/watch`, `#/watch/:id` | Watch: one lap to a screen, the next a swipe, a turn of the wheel or an arrow key away; its video with speed, clock, gap to the class record and the map over it, or the lap driven again on its map | [1280](watch-1280.png) · [390](watch-390.png); without a video: [1280](watch-map-1280.png) · [390](watch-map-390.png); its comments: [1280](watch-talk-1280.png) · [390](watch-talk-390.png) |
| `#/tracks` | every track: outline, record, counts, a search by name | [1280](tracks-1280.png) · [390](tracks-390.png) |
| `#/u/:handle` | a driver: class, kart, home track, follow, counts, laps | [1280](profile-1280.png) · [390](profile-390.png) |
| `#/me`, `#/me?saved` | my own page, its edit form; signed out, the form alone. The laps I saved to study | [1280](me-1280.png) · [390](me-390.png); its form: [1280](me-edit-1280.png) · [390](me-edit-390.png); saved: [1280](saved-1280.png) · [390](saved-390.png) |
| `#/me?privacy` | Settings: units, colours, the app, signing out; who sees a new lap, who may comment, what a shared lap holds, whom I muted, blocked and reported, and the delete of everything I shared | [1280](privacy-1280.png) · [390](privacy-390.png) |
| `#/me?progress`, `#/u/:handle?progress` | a driver's laps by date at each track and class, the best so far as a line that steps down, what the best lap has over the first, part by part, and every lap in a table | [1280](progress-1280.png) · [390](progress-390.png) |
| `#/me?goals` | my goals: a time or a lap to beat, the gap left and the corners with the most of it; my rivals, track by track | [1280](goals-1280.png) · [390](goals-390.png) |
| `#/library` | every recording opened in this browser: day, track, laps, best lap, whether its files are there, what was shared from it; search, order, rename, remove (WEB-127); its session record, ideal lap, the track's best laps over time, the tracks you saved (WEB-172) | [1280](library-1280.png) · [390](library-390.png) |
| `#/library/compare/:rec.:lap/:rec.:lap` | a lap of one recording against a lap of another, nothing shared; two layouts get a sentence and no Δ. `:rec` is `mine.ts` `tokenOf`: a hash, no file name | [1280](library-compare-1280.png) · [390](library-compare-390.png) |
| "⋯" on a lap, a comment or a driver's page | mute, block, report | [1280](moderate-1280.png) · [390](moderate-390.png) |
| "Share lap…", "Share session…" in an open session | the share sheet, for one lap or for the whole session | [1280](share-1280.png) · [390](share-390.png); a session: [1280](share-session-1280.png) · [390](share-session-390.png) |
| after Share, in the same sheet | what the lap says: its place, my best before, the record, the corner with the most time in it (WEB-131) | [1280](share-says-1280.png) · [390](share-says-390.png) |
| "Whose lap to learn from", on `#/me` and at the end of a lap's page | up to three laps a little quicker than mine; where there is none, nothing | [1280](teachers-1280.png) · [390](teachers-390.png) |
| "Save as file…" on a lap or session of one's own; a `.pacerlap` dropped anywhere, or "Open a lap file…" on Home | the lap as a file, and a friend's, which opens on its own page | the save sheet: [1280](savefile-1280.png) · [390](savefile-390.png); a friend's lap: [1280](lapfile-1280.png) · [390](lapfile-390.png) |
| "Save a picture…" on a lap or session of one's own, and on two laps head to head | a PNG to post somewhere: 1:1, 4:5 or 9:16 ([code](../../src/cards)) | [1280](picture-1280.png) · [390](picture-390.png) |
| "Save a vertical clip…" on a lap of one's own; both also in the export box of the open recording | an upright MP4 of the lap or one corner, by the export worker | [1280](vertical-1280.png) · [390](vertical-390.png) |

`?social-latency=600` delays every answer, to see the loading states. `?social-scale=500` makes the sample world 500 laps
long (the newest 60 of the usual 96 first, then on into the past), 0 an empty one. `?social-as=kerb_heron` opens the pages as that sample driver, over the
same store: what another reader sees of my laps (WEB-111).

What a newcomer needs is said where it is missed (WEB-143): an empty tab on Me and a challenge with no lap yet each hold a link or
button to the next step, and a sample whose video this browser has not made says so on its card. The card's rows are as high as
their text in em, so a browser that enlarges the text alone cuts nothing; `edge -- --only social-newcomer` holds all of it.

One's own things are behind one button (WEB-145): "More" on one's lap or session (`OwnMenu.tsx`, fetched at the press), in three rows: its words and who sees it, what to save it as, Delete. Me's settings are one tab (WEB-178).
A lap with no video says "No video", on its page and in Watch: its map is the picture. On a phone Records is on Explore and Library on Me.

## The code

`boot.ts` fetches `social/nav.ts` on idle, once the drop screen is interactive. That adds the
navigation and follows the hash; the pages (`SocialApp`) and the sheet (`ShareSheet`) are fetched
when asked for. The analysis app is hidden under a social page, not unmounted. Views import `api`
from `api.ts` and types from `contracts.ts`, never an implementation.

**For every reader** (WEB-124). The edge case `social-a11y` opens each page at 390 and 1280 px and holds every text to 4.5:1 (3:1 when large) and every control to
a name (`scripts/a11y.mjs`): a new route belongs in its list. Faster and slower always have a sign beside the colour; two laps of one time have neither. In Windows' high
contrast the maps and charts keep their own ground, because they are drawn in fixed greys.

**By the keyboard** (WEB-149). `keepPlace.ts` puts the focus where a thing was that went at its own press; a part that sees to the focus itself does so in the same render,
and is left alone. Do not add a second way for one button. `social-keyboard` walks every page with the Tab key (each stop shown, none under the navigation; `walk` in
`scripts/a11y.mjs`), `a11y-analysis` the analysis: a new route belongs in the first. What sticks to the edge of a scroller needs a `scroll-padding` there. A message
is a `role="status"` that was there before its text, or an `alert`, never one in the other.
A list's "Load more" with the keyboard's focus asks for nothing by itself; a page already on its way comes in above it and the button stays where it is in the
window. Pressed, the focus goes on to the first lap that came (`onMore` in `ui.tsx`, for Home's list and the grids; WEB-160; `load-more-stays`).

**What is typed stays** (WEB-137). A form is drawn once it is known that it is the page's (`useAsync` has no answer and "nobody" apart: an answer that may be null is put in an
object). Words not sent are in `Rewrite.tsx` `useDraft`; an answer clears only what was sent, and takes the focus from no field (`typing`). `?social-latency=500` shows what a
late answer does; the edge case `social-typed-stays` holds it. A still is a `Poster` (`ui.tsx`), never a bare `<img>`: one drawn while the page is left is a ping to the browser, and refused.

**Home is the first screen, and costs the first paint nothing** (WEB-102). `index.html` paints the drop screen as a
band (`body.home`); the laps come below it once `nav.ts` is in, after first paint, and move nothing above them. A
recording dropped at any moment moves the address to `#/analyse` (`main.ts`): Home's pages come down, or are never
fetched, and the sample world, which is built 5 ms at a time, waits until the first lap is up (`localApi.ts`
`inSlices`). Home's laps and records are asked for in one task and answered from one reading of the store (`state()`). Back leads to Home again, with a line that leads back to the session.

A social address opened cold: a line in `index.html` hides the drop screen before it is painted, and
the page stays blank until its code is in; `boot.ts` brings the drop screen back if it does not come.

**Home's laps, at any length** (`FeedList.tsx`, `Card.tsx`, `feed.css`; WEB-114). Only the cards within 600 px of the window are in the page,
each at its own place in a box as tall as all of them: 263 elements after 500 laps, where it was 14,645. A card has one height at a given width (but where the text alone is enlarged, WEB-143), every
row's room stated in `feed.css`; the skeleton is made of the same boxes. The height used is the one measured in the page, and when it changes (another
width) the card at the top stays there. `kept.ts` holds the laps, the scroll and the heights outside the views, so Back paints the same cards at the same
places in its first frame, with the focus on the card that was left. The list is an ARIA feed: a card says which it is of how many, Page Down and Page Up
go from one to the next, and the card with the focus stays in the page, with its neighbours, wherever the scroll goes. The browser's own find in page sees only
the cards that are there.

**The store, at any size** (WEB-148, `localApi.ts`). What the store holds is read once, 400 records to a task, and derived in slices; what was made of it stands
while `rev` says the same and `State.until` has not come (the next thing a sample driver does, or the end of a minute to undo). `rev` holds the ids of the last
40 changes, whichever tab made them: whoever is behind reads those alone, and everything only when further behind. **So every change goes through `commit`**; one that
writes past it is not seen. A lap's trace is in `~trace:<lap>`, beside its `~tele:<lap>`: both sort after what a look reads. So does `~clock:<lap>` (WEB-195, `clocks.ts`), a copy of the
telemetry's `t` in 1.6 KB, made behind the page once "The best of everyone" has read it: it goes past `commit`, for nothing shown changes, is in no backup, and goes with its lap. `State.posts` is without them; `dress` gives
an answer its traces and the state of its videos on its way out, on copies, for a page may change its own. An answer with laps that a new method gives must be
in the list at the end of the file. A store of an older build is read as it is, and its traces are put apart behind the page (`setApart`, `inOut.ts`).
`scripts/scale.mjs` seeds two seasons (8,000 laps, 20,000 comments and reactions, 300 recordings) and times the pages; `edge -- --only scale-seasons` holds how much
is read. Long lists of rows end in `<More>` (`grow.tsx`). A canvas put by for Back is taken out of its page first (`putBy`, `ui.tsx`): it had kept all of it in memory.

**What is not done twice** (WEB-135). Every canvas of these pages takes its size from one `ResizeObserver` (`ui.tsx` `Canvas`), so none makes the page be laid
out to ask for it, and is drawn before the frame that first shows it. A lap's map and trace that leave the page stay in memory (`drawings`, the last 8 million
pixels, 32 MB) and are copied when the lap comes back, by Back or by a scroll. While the page is scrolled on, a new lap's drawing waits: two canvases a frame, none
after a frame that came late, the rest once the scroll has stopped for 120 ms; the picture's box has its place meanwhile. Back begins with the cards in sight and
adds those past the window's edges 150 ms later. A page opened before is there without "Loading", and a page asks its questions before its first frame, not after.

**What was kept and may be seen no more** (WEB-138, `gone.ts`). Home's lists, the records beside them and Watch's laps are shown before the store is asked again.
So `LocalApi` says at once which laps an unfollow, a mute, a block, a delete, a lap closed to followers or to its author, or a sign-out took from this reader; the
other tabs hear it on a `BroadcastChannel` (`pacer.gone`: ids of records, nothing else). Those laps go from every kept and open list before the next frame, and
the other cards stay where they are. An answer under way meanwhile is asked for again (`standing`). Drawings need no such rule: one is shown only for a lap that
a list or a page has. **Every other page** (WEB-142) has it from `useAsync` (`ui.tsx`): `spared` (`gone.ts`) takes out of the answer it shows each row that is such
a lap or is about one, puts null where the contract has null for "none" (`record`, `best`, `against`, `leader`), drops an answer that is about the lap as a whole,
and the question is asked again behind what is left. Nothing is made anew, so a comment half written stays in its field. What a new page has to do: ask through
`useAsync`; give a list that is without the muted `'feed'`; say `'still'` where the answer has nobody's lap in it or is asked for by the ids in its `deps`; not
put a lap that may go in a tuple, or under one of those names where it may not be null. State of a page's own (`Search`, `Activity`, `Picture`) listens itself.
**In between** (WEB-156): what was asked for before a lap went, and comes after, must not bring it back. An answer got outside `useAsync` is asked for through
`standing`, and written with `set((was) => …)` where it adds to what is shown; a dialog in a chunk of its own opens on what the page shows by then, or not at all
if its button is gone (`Opens` in `OwnPost.tsx`). A tab may also miss the message (kept in the history, frozen). As its copy of the store moves on, by
the log or by reading everything, `missed` (`localApi.ts`) compares the laps before and after and tells the pages what no message did; a tab that is come back to
looks at once. What it shows until then is as it was left.

**The cold start** (WEB-138). The pages' code is read, Home is made, and the sample laps begin, each in a task of its own, the date format in one after that: in one
task they were what Lighthouse's phone counted as blocking.

**The logbook** (WEB-172) is of this browser alone too. A recording's `diary` (`analysis/diary.ts`, the desktop's session record) is written by `app/diaryDialog.ts`; the share
sheet starts with its conditions and shows the rest as not shared. `analysis/pbChart.ts` says which recordings count for a best and draws nothing itself (`Logbook.tsx` does).
A saved track is a record `circuit:<name>` in the social store (`store/tracks.ts`): its lines are in latitude and longitude, so it must never go into anything shared or to a
backend. The scan worker reads them itself (`worker/saved.ts`). `localApi.ts` skips them.
A recording's own lines are kept twice (WEB-179): in the frame they were set in, and as `earth` in latitude and longitude for any other set of its chapters. That is as
private as a saved track. `sum` is the ideal lap and how far the laps are to be trusted, kept with the row when its Session goes.

**The library and the installed app** (WEB-127) are of this browser alone: neither asks `SocialApi` for anything, and a backend changes neither. `libraryWork.ts`
reads the recordings' records (`store/sessions.ts`) and, once for each, its kept Session: its size, its day, the shape of its best lap (`SessionRecord.lib`, good for one
`savedAt`). A record of an older build has none of it and is read the same way. `layouts.ts` says whether two laps are of one layout. `installed.ts`, fetched by
`nav.ts`, adds the manifest's link (so the first bytes of the page are as they were), keeps the browser's offer to install for the button on Me, and hands
what the system opens (`file_handlers`) to the page as a drop, handles and all. There is no `share_target` (DECISIONS WEB-127.10). The icons are `scripts/make_icons.mjs`'s.

**A card's video** plays muted, one at a time: the one nearest the middle of the window of those at least 60 % in sight, once the scroll has rested for
250 ms. It lies over the poster (or the map) and moves nothing. Never with reduced motion or data saving asked for; the button in its corner stops all of
them, for this browser. It is a file already in OPFS; for a sample lap that is one whose video was made before, on its own page: Home makes none.

**New laps** are asked for once a minute, and when the tab is returned to. They wait behind a button and move nothing. R, the button beside Filters, or a pull from
the top asks for the list anew, the old one standing until the answer is there.

What it costs is in `npm run budgets -- --only feed`: the first card, a scroll through 500 laps, a tap to the lap's page, and Back.
It scrolls by the wheel's gesture: DevTools' touch gesture scrolls nothing on Linux (WEB-116).

**The clip of a lap** (`clips.ts`, its own chunk). The share answers first; then the export worker makes
the clip in `clip` mode: 1280×720 at most, ~30 fps, 4 Mb/s (32 MB a minute measured, with sound), no
overlay, about ten times real time on the dev Mac. It is written straight to `clips/<post id>.mp4` in OPFS, its first
frame to `.jpg` beside it. The page making it holds the Web Lock `pacer-clip:<post id>`: a post that is
'preparing' with nobody holding the lock was cut short, and is shown as failed. Try again finds the lap through
`mine.ts`, which keeps a hash of the recording beside the post, never in it.

**A shared lap in the analysis views** (`Study.tsx`, its own chunk). `toSession.ts` makes a `Session` of the lap (lap 1)
and the one it is compared with (lap 2), and the app's own `TrackMap`, `SpeedChart` and `GMeter` draw it, with
markers of their own: the open session behind the page is not touched. What a shared lap cannot say (the
ideal lap, coaching, statistics) is left out of that `Session`, and off the page. Its corners are marks only: the Δ pairs
equal fractions of the two laps, as the lap's page does; `check.mjs` holds the two equal at every sample of every sample lap.

**Learning a lap corner by corner** (`LearnLap.tsx`, its own chunk; WEB-120). The corners and figures are `cornerWork.ts`'s, asked
of the same worker, which also says (`lessonWork.ts`) whether the two laps go the same way round and where the GPS was away. `lesson.ts` cuts the stretch
(from 12 m before the earlier braking to 12 m past the exit) and words the facts. They are facts only: where each lap brakes, never "brake later", which was
measured and refused (`studio/docs/refused-2026-09.md` §16), and no cause. The chart's Δ starts at 0 with the stretch; the video's is the lap's.
The video loops by `Clip.stretch` in `clipSync.ts` and `pairSync.ts`, at rest until Play. A driver's note is a comment of theirs pinned to the corner's apex
(`Comment.atM`), so it is on the lap's page too, and is changed, deleted and brought back like any comment of one's own (WEB-117).
A gap is told from the trace alone, there being no flag for one in a shared lap: 0.35 s or longer where the line is dead straight while the speed changes or the
line turns at its ends. `check.mjs`: none is seen on the 96 sample laps, and every one of 1.5 s put into a corner is; of gaps under about 0.8 s most are not.

**The cursor and the picture** (`clipSync.ts`). A place on the lap is a time in the clip by `ClipVideo.t`, one time
per sample of the trace, taken from the camera's clock. The cursor seeks the clip; a playing clip moves the
cursor by each presented frame's `mediaTime`. The edge case `social-video` reads the frame number painted
in a synthetic recording off the page: within one frame, by hand and playing.
Moved by hand, the cursor is at the new place in the next frame, and the picture is there when its seek is over. Until then the clock beside the picture
is still that picture's: `ClipSync` tells of the place whose picture is on the screen (`shown`) apart from the cursor's (`moved`), and the clocks of the lap's
page, of each video side by side and of Watch take the first (WEB-141; `clock-on-picture`, in which every seek takes 250 ms to begin).
Firefox names a frame before it is on the screen now and then, and with `loop` counts on past the film's end. `video/shownFrame.ts` puts both right, for
these videos and the analysis page's alike (WEB-160; `watch-stamps` tells any browser's frames that way).

**Two videos side by side** (`pairSync.ts`, `SideBySide.tsx`, their own chunk; WEB-105). Both clips are tied to one place on
the track. The page's lap plays in real time; the other's playback rate is that of its lap through this place relative to
the first's, plus a fifth-of-a-second correction of the error measured from the frames both have just shown
(`requestVideoFrameCallback`); an error past 0.2 s is closed by a seek. At rest both are sought to the middle of the
frame shown, so the lock is exact. A frame is told of up to a refresh late, now more and now less, so each video has a clock in `pairSync.ts` that
runs on at its rate and that a frame puts right by a tenth: a rate that shook with every telling made Chrome drop frames, however fast it decodes (WEB-141;
`npm run check -- pair` holds how steady the rate is, and the lock, on two made-up laps). The edge case `social-side-by-side` reads the frame numbers off both
pictures: at most one frame out while playing, none at rest.

**Where the time goes** (`Corners.tsx`, its own chunk; `cornerWork.ts` in `corners.worker.ts`; WEB-107). The worker finds the corners of the
track on its outline (WEB-109: one numbering for every lap there; on the page's lap only where the outline shows none) with the analysis app's own code (`analysis/corners.ts`, `channels.ts`, `brakePoints.ts`), and takes both
laps' times, speeds and braking points at the same fractions of their distance, as the Δ does. The edges are whole milliseconds, so the rows
and the straights are the lap's Δ exactly; `check.mjs` holds that for every sample lap, and each row to the step of the Δ strip.
The sentence (`learn.ts` `takeaway`) is a template over those figures. `CornersLater.tsx` keeps the table's room until it is there. A row plays its
corner through `Clip.once` of `clipSync.ts` or `pairSync.ts`.

**Watch** (`Watch.tsx`, `watchHud.ts`, `watch.css`, their own chunk; WEB-118). Home hands its list over (`kept.ts` `keepWatching`), so the laps are Home's, in its
order and under its filters; opened by its address, it is the lap named and then everyone's. Only the lap in sight and its two neighbours are in the page. A `<video>`
is made for the lap in sight and the next one in the direction of travel, whose first frame is therefore decoded before it is asked for; the lap that slides out
keeps its own until the scroll rests, then its `src` is taken away and the decoder with it. A swipe is the browser's own scroll, with snapping; a key, a button or the
wheel glides 220 ms. `clipSync.ts` ties the picture to the lap, as on the lap's page; each frame it reports is one blit of a map drawn once, a dot and three figures on
one canvas, with no component drawn again. A lap without a video runs on a clock of its own (`Replay`). The edge case `watch-video` reads the frame number off the
picture against the clock over it, times the press to the next lap's first frame, and holds every `<video>` ever made to see that it was let go of.
A film that is ready only after its lap has been driven on the map goes on from there: the map stays over the `<video>`, at rest, until a frame of that place has
been told of, and the clock takes that frame's time (WEB-139; `watch-film-late`, which also goes round the end of a film: `loop` is a seek of the browser's own).

**The best of everyone** (`BestOf.tsx` in `TrackPage.tsx`'s chunk; `segments.ts`; WEB-112). `lapClocks()` gives every lap's time at 801 places, and
`cornerWork.ts` `partsOf` cuts each at the edges of the track's corners, in `corners.worker.ts`, by the code of the corner table. The edges are whole
milliseconds, so every lap's parts are its time, and the least of each is the total shown, exactly; `check.mjs` holds that for every class at every track, and
`social-best-of-all` on the page. `segments.ts` says whose each part is, what the record and the reader's own best parts lose to it, and what their best lap
loses to their own best parts.

**Head to head** (`Versus.tsx`, its own chunk) opens the page of a lap against *any* lap of the track: `/vs/:id` in a lap's address was one of mine only
(`refs.ts` `useOther`). A lap of mine and another's is that of the other's lap, as before.

**Progress, goals and rivals** (`Progress.tsx`, `Goals.tsx`, each its own chunk; counted in `strive.ts`, fetched with them or for a reader who has a goal or a
rival; WEB-119). Facts of the laps there are, and no more: `studio/docs/refused-2026-09.md` §8, §10 and §38 measured that what a driver learned cannot be told
from what the day gave, nor a corner's change from the scatter. So the parts of the best lap against the first are called the difference of two laps, a part
nearer than 70 ms is not named but summed into "The rest", and nothing is forecast, scored or praised. The rows add up to the lap's Δ exactly. A lap keeps the day it was
*shared*; when it was driven is not in a post. `GoalButton.tsx` is "Beat this lap", on the page of another's lap and in each leaderboard row not slower than one's own.

**Explore** (`Explore.tsx`; counted in `discover.ts`, a chunk Home does not fetch). `discover.ts` is the reference for a backend. Its "now" is the clock's, and
the sample laps end on 20 December 2026: a week later it shows the latest records and says that none is new.

**A session** (`SessionPage.tsx`, its own chunk; `sessionLaps.ts`; WEB-109). It is the post of its best lap with `LapPost.session` beside it: the lap
times as driven, with their thirds. So likes, comments, saves, records and the clip are the lap's own, and a post without it is a lap shared
alone, as before. The median, the spread and σ are counted on the page, as `analysis/stats.ts` does; `check.mjs` holds the two equal.

**The share sheet waits** (WEB-109). Every field has an answer, so Share is never refused: pressed before `tracks()` has answered, it waits for it, and says
so after 250 ms. An unknown track is called "My track", "My track 2"… and renamed on its page. See the edge case `social-share-early`.

**One press** (WEB-131). `prefill.ts` is what the sheet starts from: the user's own laps and nothing else. The track is known by this recording, by its name or
by its line (`sameTrack.ts`); class and conditions are those of the last lap there; the audience is the last one, never wider than the setting on Me. The caption
is offered under its line with "Use it", and is taken out again when a changed field makes it untrue. The edge case `social-share-one-press` holds all of it.

**What a lap says** (`SharedSays.tsx`, its own chunk, fetched once a lap was shared) and **whose lap to learn from** (`Teachers.tsx`, on Me and, through
`TeachersLater.tsx`, on a lap's page). `standing.ts` is the reference for a backend. The corner is counted on the page, by the worker and the order of
steps that "Learn this lap" has (`lesson.ts` `stepsOf`), so the link opens on the corner it names. Differences of two laps, no advice and no forecast.

**The first lap** (`shareFirst.ts`). "Share a lap…" presses the drop screen's own button and opens the sheet when that file's laps are there. From Home: that, the
file, Share. Before WEB-131 it was Choose files, the file, "Share lap…", Share. The edge case `social-first-lap` counts them.

**Everything as a file** (`BackupSheets.tsx`, `backup.ts`, `backupCheck.ts`, `backupFile.ts`; WEB-157). "Back up…" and "Restore…" in the library.
[BACKUP.md](BACKUP.md) has the format and what a restore does. **A new kind of record, or a new field in one, has to be added to `backupCheck.ts`**: it makes every
record anew from the fields it knows. `typecheck`, `check` and `contract` fail until it is there, or on the list of what is left out (WEB-164).

**A lap as a file** (`lapFile.ts` and `SaveFile.tsx`, two chunks; `openFile.ts`; WEB-115). [LAPFILE.md](LAPFILE.md) has the format and what becomes of a
friend's lap. The save is the report's: the browser's own dialog, opening on Documents, or a download. The clip is never held whole: 26 MB are written in
about 0.2 s on the dev Mac, 1 MiB in memory at a time. `openFile.ts` listens for the drop ahead of `main.ts`, so the critical path has no code for it: a drop with an MP4
in it is always a recording's, and a lap file dropped before the navigation is in (the first moments of a cold load) gets the drop screen's "No .MP4 file" line.

**Clubs and challenges** (`Clubs.tsx`, `Challenges.tsx`, each its own chunk, with `ChallengeList.tsx` and `Standings.tsx` between them; counted in `groups.ts`,
which Home fetches only for a reader who has a public lap; WEB-126). A challenge goes by when a lap was *shared*: a post holds no time of driving (WEB-98.8), and the
page says so. Nothing of a standing is kept: it is worked out from the laps the reader may see, so one that is deleted, hidden or edited is out at once, also after the
end. After the end none may come in: a post keeps when it was first public (`open`) and, once edited, its earlier class and conditions with the time (`tags`). The sample
has four clubs and two rows of rounds without an end, a club's week and everyone's month, both in UTC, so that at any date one is over, one is on and one is to come.
The sample's laps end in December 2026: later rounds are empty until somebody shares, and one that ended empty is not listed.
Whoever made one may edit it in place, end or close it (WEB-173). What others drove for stays: once somebody else has a lap in a challenge only its name can change, and it
is ended, not deleted. A club kept before its maker was (`KeptClub.by`) is told by who was in it from its first moment. Everybody else has "⋯" (`GroupMore`, `Moderate.tsx`
`openGroup`): hide it, or report it; both are listed on Me, under Settings.

**Whose lap it is** (WEB-173). `LapPost.mine` is the reader's own, and not a copy out of a file. Beside a name it says "You · @handle" (`ui.tsx` `Handle`), in a tile or a row
"You" stands for the name (`whose`). A track's leaderboard opens on the class of the reader's lap there; `class=all` is a choice, and in the address.

**The sample laps' videos** (`export/sampleFrame.ts`, `sampleClip.ts`). The export worker draws the road ahead from the lap's own
line, with the frame's number in words and in a strip of 16 black or white cells, 640×360 at 30 fps, no sound, when such a lap is
first opened. Kept in OPFS like any clip.

**Units** (`app/format.ts` `U`, `setUnits`). Read from `localStorage` when that lazy chunk is evaluated, and only at display. The contract
stays in m/s and metres.

**Activity** (`reactions.ts`). `itemsOf` derives the page from laps, comments, likes and follows: the reference for a backend. `trickle`
is the sample drivers' part, and goes when there are real ones.

**Who sees what** (WEB-111). `new LocalApi(latency, as?)` has a reader: this browser's profile, or a sample driver. `localApi` `state()` drops
what the reader may not see before anything is counted, so every method agrees; `maths.ts` `ranks` keeps to public laps. What a sample driver does as
a reader is stored beside mine, under `by:<their id>:`. The invented likes, comments and followers of a lap of mine come only for the time it was
public. `Moderate.tsx` (the sheet behind "⋯") and `Privacy.tsx` (under Settings on Me) are chunks of their own, fetched at the click.

**Words** (WEB-117). `Comments.tsx` is the thread, a chunk of its own at the end of a lap's page; `EditPost.tsx` the edit sheet; `OwnPost.tsx` what an author can do
with a post; `Rewrite.tsx` one's own comment changed and the undo of a delete, also beside a corner's notes (`LearnLap.tsx`: they are comments). `MentionInput.tsx` is the one line of text in which `@` offers names (the ARIA combobox pattern), `mention.ts` the one rule of what a name in a text is, and
`Words` in `ui.tsx` shows a text with its names as links, as text nodes. The store's side of writing is `words.ts`, which Home does not fetch.

**Safari and phones** (WEB-123). Safari lets a `<video>` sound, or start at all on a phone saving its battery, only while a press is being handled: act on
the element in the handler, not in an effect (`Watch.tsx` `onFilm`). `clipStore.ts` `NoFiles` is the reason no clip can be kept: a private window has no
private file system, and Safari can write to it from a page since 26. In CSS, `pointer: coarse` holds the 44 px reach and the 16 px fields (iOS zooms into a
smaller one), and `env(safe-area-inset-*)` is taken by `body`, and again by whatever is fixed. `npm run edge -- --browser webkit` uses a profile on disk: WebKit's
other contexts are private windows. A swipe can be made only in Chrome (`finger`): Playwright's mobile WebKit has a tap and no scroll. `--browser firefox` (WEB-147) drives Playwright's
Firefox: no `isMobile`, no CDP, whole pixels only. Two things to know of its videos: `mediaTime` of a paused seek is the time asked
for, and with `loop` it runs on past the end instead of starting again. WEB-182, of Safari: a pressed button does not get the keyboard, so it never has a `blur`
either, unless it says `tabIndex={0}`: a question asked twice in place needs that. Its Tab stops at fields alone (`TAB` in `edge-cases.mjs`). While a page is in
the browser's full screen, WebKit and Firefox keep Esc for themselves; on an iPhone there is none for a page's part, so ask for `.slot-video.fs`, not `fullscreenElement`.

**Retries.** `kept.ts` `requestKey` gives a share or a comment one key for as long as it says the same thing, so pressing again after an error makes no second.

**What is stored, and two tabs** (WEB-134). `store/db.ts` `change` reads, decides and writes in one transaction; nothing that belongs
together is written any other way. What `localApi.ts` decides needs more than a transaction can wait for, so it looks first, and `keep(ops, s)`
holds the write to that look `s`: every change puts another `rev` in the store, and a write whose `rev`, or number of records (an older
build puts no `rev`), is not the look's comes to nothing and the method runs again. So a method that writes passes `s` and stands in the list at the
end of the file; one that only edits a record by itself needs neither. A tab still open on an older build could overwrite a record that is
there already: **raise `VERSION` in `db.ts`** whenever such a tab must write no more (WEB-142), and the browser closes the store to it. It then says once, in one
line, that it needs a reload; it reads and saves nothing from there on, and what is typed stays on the page. Builds from before WEB-142 are shut out too, but
blame a full storage. The number is still 2: nothing stored has changed since. A lap's files are written under its lock (`clipState.ts` `LOCK`) before its record; `inOut.ts` `sweep` deletes what a page left that was closed
between the two. A record whose file is gone says so. What each earlier build wrote is in `scripts/contract/shapes.ts`: a change
of a record's shape adds a step there.

## The contract, for the backend

`contracts.ts` is the boundary. Write a class that implements `SocialApi` over HTTP, and change the
one line in `api.ts`. `npm run contract` holds an implementation to it (WEB-110); [BACKEND.md](BACKEND.md) has
each method's guarantees, what the interface still lacks and what only the owner can decide. `npm run reference` (WEB-146,
`scripts/reference/`) is such an implementation for developers, on 127.0.0.1 alone and in no build that ships. What it must keep:

- **Plain JSON.** Metres, seconds, m/s; epoch milliseconds. Speeds become km/h only on screen.
- **Paging.** `Page<T>` with an opaque `next` (null: the end). Use a keyset, not an offset, so a lap
  shared meanwhile neither repeats nor hides one.
- **`LapTrace`.** Samples at equal steps of the lap's distance, five columns of one length (201
  today, ~5 KB of JSON). The last `t` is the lap time, and `sectorsS` are the thirds of it. Lists
  carry it whole, for the thumbnails; a server may thin it there and send it all from `post(id)`.
- **`LapTelemetry`** (WEB-102), what "Open in analysis" reads: `telemetry(id)`, never part of a post or a list. The
  trace's columns at 801 samples (four per step of the trace, ~1.3 m on a 1 km track), and `g` where the recording
  has a g-meter: `across` (+ left), `along` (+ accelerating), `source`. To store per lap: 26.7 KB of JSON, 7.9 KB
  gzipped (medians of the sample laps; 18.5 and 6.6 KB without `g`), or 11.2 KB as seven 16-bit columns. Distance is
  not stored: it is `i / 800 × lengthM`. Every fourth sample must be the trace's own, or the two pages print
  different Δs: derive `trace` from the telemetry on the server. A lap without telemetry answers with its trace.
- **Records.** `recordBook()`: per track and class the holder, the margin to the next *driver's* best, and the history,
  newest first. `LapPost.honour`: what the lap was when it was shared (`record` or `best`, by how much, whether it
  still stands); `share()` answers with it. The rules, in `maths.ts` `honoursOf`: only laps of the same track and
  class count; a lap must be strictly quicker, so of two equal laps the earlier holds and the later is nothing; the
  first lap of a class is its record; a driver's first is never a personal best; conditions are not told apart. All of
  it (and a profile's `stats.records`) is derived from the laps that exist: a deleted lap gives its record back, so keep it derived, or recompute it on
  every delete. Only public laps count.
- **`LapPost.toRecordS`** (WEB-114): seconds behind the record of its class at its track as it stands, 0 for a lap nothing is quicker than. Only public laps
  hold records, so a lap that is not public, or came in a file, has it only while it is behind one. In every answer
  that has the lap; derived at read time, as `honour` is. Left out, the card says nothing of it.
- **Privacy.** A post has no latitude, longitude, file name or recording time; `x`/`y` are metres
  about the lap's own middle. Reject a post that carries more. A new track is only a name and a
  shape: deciding that two people mean the same circuit is the server's to solve.
- **Leaderboards.** Each driver's best lap in the filter; equal times share a rank and the next is
  skipped; `gapS` is to the first of the filtered table (`maths.ts` `rankLaps` is the reference).
  `share` holds a time to its samples (WEB-111, `checks.ts`); whether they are believable is the server's to judge.
- **Visibility** (`public`, `followers`, `private`), muting and blocking are enforced here in every list, record, leaderboard, count and address
  (WEB-111), and the suite asks for it with a second reader. The files of a clip are a server's to guard as well. The rules: BACKEND.md.
- **`share` with a `key`, `comment(…, key)`** (WEB-111): the same key again is the same request. Keep the key in the same transaction as the lap.
- **`like` and `follow` set a state**, they do not toggle, so a retry is harmless.
- **Errors** are `SocialError`: a code, and one line fit to be shown.
- **Sign-in.** `signIn` / `signOut` are stubs over a local profile. `me()` is null when signed out,
  and a write then fails with `signed-out`, which sends the reader to `#/me`.
- **Video.** `LapPost.media`: absent, or `preparing` → `ready` | `failed`.
  - *Receiving it.* `share({ …, video: true })` answers with a post whose media is `preparing`. The
    author's page then calls `setMedia(id, update)`, the one method that takes bytes: an optional
    poster (JPEG, 640 px, ~40 KB) while preparing, then `ready` with the MP4 and its figures, or `failed`
    with a line. Over HTTP: a `PUT` of each file, then the state; repeating any of them is harmless. The
    file is on disk in OPFS until it is sent, so an upload can be resumed.
  - *Serving it.* `video.url` goes into a `<video>` as it is, and the player seeks at every move of the
    cursor: answer `Range` with 206 and `Accept-Ranges: bytes`, a `Content-Type` of `video/mp4`, and an
    address that stays good while a page is open. The MP4's index is at its front. A list should carry
    `posterUrl` only; `video.t` (201 numbers) is needed by `post(id)` alone.
  - *Checks a server owes.* The size and length against the lap, and that the file has a video and a
    sound track and nothing else: a GoPro original carries its GPS track, a clip made here does not.
  - *Deleting.* `remove(id)` takes the clip and the poster with it. Media follows the post's visibility.
  - `media-src` in the page's policy allows this origin and `blob:`; a media host must be added.
- **`feed(cursor, query)`** (WEB-105 made the scope a query): `scope` 'following' is the laps of the people I follow, without mine;
  `trackId`, `vehicleClass`, `conditions`, `video` (ready, not preparing) and `since` all apply together; `sort` is 'newest' or 'pace'. A page of 'pace'
  carries `offRecord` on each lap: lap time over the record of its class at its track, minus 1, the record being that of *all* laps the reader may
  see, not of the filtered ones. `maths.ts` `feedOf` and `pageOf` are the reference. The cursor holds the sort value, time and id
  of the last row; index laps by (track, class, time) and by creation time. When a record falls, every `offRecord` of its class moves: compute it at
  read time.
- **`search(text)`**: drivers by name or handle, tracks by name or country; without accents or capitals; a word that begins so before
  a match inside one (`maths.ts` `matches`). It is asked at every letter: answer the newest, and cap the lists (here they are whole).
- **`activity(cursor)`, `unread()`, `seen(at)`**: eleven kinds, `reply` and `mention` (WEB-117), whose lap may be anybody's, `like`, `comment`, `follow`, `beaten` and, for one's own goals and rivals, `goal` and `rival` (WEB-119), and for the challenges one has a lap in `ending`, `ended` and `passed` (WEB-126); but for `goal`, `ending` and `ended`, never one's own. A like taken back takes its item with it;
  one `beaten` per record of mine lost to someone else, naming the lap that took it. `seen` only moves forward, and is per account, not
  per browser. `unread()` is asked after each page and once a minute while one is open: keep it cheap, or push it. Leave out `sample`.
- **`Comment.atM`** (WEB-107): the place a comment is about, metres from the line along that lap; absent, the whole lap (every comment
  stored before). `comment(postId, text, atM?)`: refuse one off the lap; it is kept to 0.1 m. `Comment.sample` marks a sample driver's: leave it out.
- **`save(postId, on)`, `saved(cursor)`, `LapPost.savedByMe`** (WEB-107): a shelf of the reader's own. `save` sets a state, like `like`; the list is newest
  saved first; nobody else is told who, the lap's author included; `explore()` tells how many, from three up. A deleted lap leaves every shelf; one the reader may no longer see is left out.
- **`lesson(postId)`, `tryCorner(postId, corner, of, on)`, `lessons(cursor)`** (WEB-120): the corners of a lap the reader marked as tried, by the track's numbers,
  with how many there are, and the laps with at least one, the last newly marked first. Nobody else is told, the author included. Each corner is a record of its
  own, so two marks at once are both kept. A deleted lap takes them with it; one the reader may no longer see is left out, and back when it is seen again.
- **`LapPost.session`, `ShareDraft.session`** (WEB-109): the laps of a shared session, two to 500, ascending by `n`, times to the millisecond;
  `bestN` is the post's own lap. Refuse one whose lap `bestN` has another time than `lapTimeS`. About 60 bytes of JSON a lap; lists need it for
  the card. A comment, a like or a save of the session is one of the lap. No time of day is in it: keep it so.
- **`User.vehicleClass`, `User.kart`, `UserProfile.homeTrack`, and four more fields of `ProfileDraft`** (WEB-109): all optional. A field absent from the
  draft is kept as it was, so an older page cannot wipe it; `null` clears. The avatar is a hue and initials: there is no picture to store.
- **`renameTrack(id, name)`, `TrackPage.mine`** (WEB-109): only who added a track may rename it, and not to a name another track has ('taken').
- **`Track.outline`** numbers the corners (WEB-109). Do not replace a track's outline once laps are commented on, or C4 becomes another corner.
- **`leaderboard(…, { conditions, since })`** (WEB-112): both optional, `since` inclusive; rank and gap are those of the filtered table.
- **`recordBook(trackId?)`, `regulars(trackId)`, `lapClocks(trackId, class)`** (WEB-112): one track's records; its drivers by how many laps; every lap of a class there,
  oldest first, with the telemetry's `t` alone (801 numbers a lap, about 6 KB of JSON). For a track with thousands of laps a server should cut them at the outline's
  corners once, on `share`, and keep the least of each part; the page then needs those and the reader's own.
- **`versus(a, b)`** (WEB-112): two drivers, and the best lap of each per shared track and class; with no class in common there, their best of any and `vehicleClass: null`.
- **`editPost(id, change)`, `LapPost.editedAt`** (WEB-117): caption, class and conditions, and nothing that was driven. The class moves the lap to the other class's
  ranks with its old date, so recompute both classes' records.
- **`Comment.replyTo`, `editedAt`, `likeCount`, `likedByMe`; `editComment`, `deleteComment`, `restoreComment`, `likeComment`** (WEB-117): one level of answers in one flat
  list. A delete is a mark for a minute, then an erasure: the page's "Undo" (8 s) calls `restoreComment`; nothing waits in the page, so closing it cannot lose a delete.
- **`mentions`, `mentionable(text)`** (WEB-117): who an `@handle` is, for this reader. Asked at every letter after an `@`. The rules: [BACKEND.md](BACKEND.md), "Names in a text".
- **`explore()`** (WEB-112): one answer for the page. How many saved a lap is told from `SAVES_TOLD` (three) up, never who.
- **`progress(handle)`** (WEB-119): every lap of a driver that the reader may see, by track and class, with only what a chart needs of each.
- **`goals()`, `setGoal(draft)`, `dropGoal(id)`, `LapPost.goal`** (WEB-119): kept are the track, the class, the time, when, and the lap if it was one; the rest is derived at
  read time by `strive.ts` `goalsOf`. The target's time stays when its lap goes.
- **`rival(handle, on)`, `rivals()`, `UserProfile.rival`** (WEB-119): a private list of at most `RIVALS_MAX` (five). The rival is not told, by anything.
- **`learnFrom(postId)`, `standing(postId)`** (WEB-131): laps a little quicker than one's own, and where one's own lap stands. Both derived at read time, nothing is kept.
- **`clubs()`, `club(id)`, `makeClub(draft)`, `joinClub(id, on)`; `clubId` in `FeedQuery` and `LeaderboardFilters`** (WEB-126): who was in when has to be kept, not only who is
  in: a finished challenge of a club goes by its members at the end.
- **`challenges(clubId?)`, `challenge(id)`, `makeChallenge(draft)`, `dropChallenge(id)`, `challengesOf(lap)`** (WEB-126): times are epoch milliseconds, the start is in, the end is
  out; a time zone is the page's matter alone.
- **`editClub`, `closeClub`, `editChallenge`, `closeChallenge`, `hideGroup`, `hiddenGroups`; `Club.mine`, `.hidden`, `Challenge.hidden`, `LapPost.mine`, `Report.about`** (WEB-173): all
  additive but one: `Report.who` may be absent, for a club or a challenge whose maker is not known.
- **`exportPost`, `importPost`, `LapPost.source`** (WEB-115): a lap out to a file and in from one. How a file relates to what a server would accept: [BACKEND.md](BACKEND.md).
- **Pictures and clips to post** (WEB-128) ask for nothing new: `exportPost` gives the author their clip's bytes, `telemetry` and `track` the corners.
- **`ClipVideo.fps`**: the clip's frame rate, for the single-frame buttons; absent, 29.97.

Before any of that, two things need the owner: the ruling that nothing leaves the machine (WEB-1,
WEB-98.5 in `docs/DECISIONS.md`), and the page's Content-Security-Policy, which allows its own
origin only. Laps already kept in a browser would need an import step on the first real sign-in.
