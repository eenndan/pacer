# The social pages (WEB-98, WEB-100, WEB-102): what is here, and what a backend must do

A front end only. Laps shared by people, on tracks, with likes, comments, follows and leaderboards,
in the analysis app's design. Everything is answered inside the browser: the content is synthetic
(invented people, tracks and laps from a seed, `src/social/synthetic.ts`), and what you add is kept
in this browser's IndexedDB. No request leaves the page's origin; accounts are not connected.

| route | page | |
|---|---|---|
| none, `#/`, `#/following` | Home, the first screen: the drop screen as a band, below it laps newest first, everyone's or those of the drivers I follow, and the lap records | [1280](home-1280.png) · [390](home-390.png); nobody followed: [1280](following-1280.png) · [390](following-390.png) |
| `#/analyse` | the analysis app: the bare drop screen, or the open session | [1280](drop-1280.png) · [390](drop-390.png) |
| `#/lap/:id`, `#/lap/:id/vs/:mine` | a lap: its video, map, speed and Δ to the record (or to a lap of mine; `open-3` is lap 3 of the open recording), thirds, comments | [1280](lap-1280.png) · [390](lap-390.png); with its video: [1280](video-1280.png) · [390](video-390.png) |
| `#/lap/:id/analysis`, `…/analysis/vs/:mine` | the lap in the analysis app's own map, speed chart, Δ and g-meter, read only | [1280](analysis-1280.png) · [390](analysis-390.png); with its video: [1280](analysis-video-1280.png) · [390](analysis-video-390.png) |
| `#/records` | the best lap of each class at every track: holder, date, margin, who held it before | [1280](records-1280.png) · [390](records-390.png) |
| `#/track/:id` | outline, facts, leaderboard by class, recent laps | [1280](track-1280.png) · [390](track-390.png) |
| `#/tracks` | every track: outline, record, counts, a search by name | [1280](tracks-1280.png) · [390](tracks-390.png) |
| `#/u/:handle` | a driver: follow, counts, laps | [1280](profile-1280.png) · [390](profile-390.png) |
| `#/me` | my own page, its edit form; signed out, the form alone | [1280](me-1280.png) · [390](me-390.png) |
| "Share lap…" in an open session | the share sheet | [1280](share-1280.png) · [390](share-390.png) |

`?social-latency=600` delays every answer, to see the loading states.

## The code

`boot.ts` fetches `social/nav.ts` on idle, once the drop screen is interactive. That adds the
navigation and follows the hash; the pages (`SocialApp`) and the sheet (`ShareSheet`) are fetched
when asked for. The analysis app is hidden under a social page, not unmounted. Views import `api`
from `api.ts` and types from `contracts.ts`, never an implementation.

**Home is the first screen, and costs the first paint nothing** (WEB-102). `index.html` paints the drop screen as a
band (`body.home`); the laps come below it once `nav.ts` is in, after first paint, and move nothing above them. A
recording dropped at any moment moves the address to `#/analyse` (`main.ts`): Home's pages come down, or are never
fetched, and the sample world, which is built 5 ms at a time, waits until the first lap is up (`localApi.ts`
`inSlices`). Back leads to Home again, with a line that leads back to the session.

A social address opened cold: a line in `index.html` hides the drop screen before it is painted, and
the page stays blank until its code is in; `boot.ts` brings the drop screen back if it does not come.

**The clip of a lap** (`clips.ts`, its own chunk). The share answers first; then the export worker makes
the clip in `clip` mode: 1280×720 at most, ~30 fps, 4 Mb/s (32 MB a minute measured, with sound), no
overlay, about ten times real time on the dev Mac. It is written straight to `clips/<post id>.mp4` in OPFS, its first
frame to `.jpg` beside it. The page making it holds the Web Lock `pacer-clip:<post id>`: a post that is
'preparing' with nobody holding the lock was cut short, and is shown as failed. Try again finds the lap through
`mine.ts`, which keeps a hash of the recording beside the post, never in it.

**A shared lap in the analysis views** (`Study.tsx`, its own chunk). `toSession.ts` makes a `Session` of the lap (lap 1)
and the one it is compared with (lap 2), and the app's own `TrackMap`, `SpeedChart` and `GMeter` draw it, with
markers of their own: the open session behind the page is not touched. What a shared lap cannot say (corners, the
ideal lap, coaching, statistics) is left out of that `Session`, and off the page. With no corners the Δ pairs equal
fractions of the two laps, as the lap's page does; `check.mjs` holds the two equal at every sample of every sample lap.

**The cursor and the picture** (`clipSync.ts`). A place on the lap is a time in the clip by `ClipVideo.t`, one time
per sample of the trace, taken from the camera's clock. The cursor seeks the clip; a playing clip moves the
cursor by each presented frame's `mediaTime`. The edge case `social-video` reads the frame number painted
in a synthetic recording off the page: within one frame, by hand and playing.

## The contract, for the backend

`contracts.ts` is the boundary. Write a class that implements `SocialApi` over HTTP, and change the
one line in `api.ts`. What it must keep:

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
  every delete. A server must also leave out what the reader may not see.
- **Privacy.** A post has no latitude, longitude, file name or recording time; `x`/`y` are metres
  about the lap's own middle. Reject a post that carries more. A new track is only a name and a
  shape: deciding that two people mean the same circuit is the server's to solve.
- **Leaderboards.** Each driver's best lap in the filter; equal times share a rank and the next is
  skipped; `gapS` is to the first of the filtered table (`maths.ts` `rankLaps` is the reference).
  The server must validate a lap; today a time is whatever the browser says.
- **Visibility** (`public`, `followers`, `private`) is only stored and shown as a tag here. The
  server has to enforce it in every list, record, leaderboard and count.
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
- **`feed(cursor, scope)`**: 'following' is the laps of the people I follow, without mine.

Before any of that, two things need the owner: the ruling that nothing leaves the machine (WEB-1,
WEB-98.5 in `docs/DECISIONS.md`), and the page's Content-Security-Policy, which allows its own
origin only. Laps already kept in a browser would need an import step on the first real sign-in.
