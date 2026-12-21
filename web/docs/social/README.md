# The social pages (WEB-98): what is here, and what a backend must do

A front end only. Laps shared by people, on tracks, with likes, comments, follows and leaderboards,
in the analysis app's design. Everything is answered inside the browser: the content is synthetic
(invented people, tracks and laps from a seed, `src/social/synthetic.ts`), and what you add is kept
in this browser's IndexedDB. No request leaves the page's origin; accounts are not connected.

| route | page | |
|---|---|---|
| none, `#/analyse` | the analysis app; the drop zone is still the first screen | [1280](drop-1280.png) · [390](drop-390.png) |
| `#/` | Home: laps newest first, the lap records | [1280](home-1280.png) · [390](home-390.png) |
| `#/lap/:id`, `#/lap/:id/vs/:mine` | a lap: map, speed and Δ to the record (or to a lap of mine), thirds, comments | [1280](lap-1280.png) · [390](lap-390.png) |
| `#/track/:id` | outline, facts, leaderboard by class, recent laps | [1280](track-1280.png) · [390](track-390.png) |
| `#/u/:handle` | a driver: follow, counts, laps | [1280](profile-1280.png) · [390](profile-390.png) |
| `#/me` | my own page, its edit form; signed out, the form alone | [1280](me-1280.png) · [390](me-390.png) |
| "Share lap…" in an open session | the share sheet | [1280](share-1280.png) · [390](share-390.png) |

`?social-latency=600` delays every answer, to see the loading states.

## The code

`boot.ts` fetches `social/nav.ts` on idle, once the drop screen is interactive. That adds the
navigation and follows the hash; the pages (`SocialApp`) and the sheet (`ShareSheet`) are fetched
when asked for. The analysis app is hidden under a social page, not unmounted. Views import `api`
from `api.ts` and types from `contracts.ts`, never an implementation.

## The contract, for the backend

`contracts.ts` is the boundary. Write a class that implements `SocialApi` over HTTP, and change the
one line in `api.ts`. What it must keep:

- **Plain JSON.** Metres, seconds, m/s; epoch milliseconds. Speeds become km/h only on screen.
- **Paging.** `Page<T>` with an opaque `next` (null: the end). Use a keyset, not an offset, so a lap
  shared meanwhile neither repeats nor hides one.
- **`LapTrace`.** Samples at equal steps of the lap's distance, five columns of one length (201
  today, ~5 KB of JSON). The last `t` is the lap time, and `sectorsS` are the thirds of it. Lists
  carry it whole, for the thumbnails; a server may thin it there and send it all from `post(id)`.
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
- **Video.** `LapPost.clip` is reserved; nothing sets or shows it.

Before any of that, two things need the owner: the ruling that nothing leaves the machine (WEB-1,
WEB-98.5 in `docs/DECISIONS.md`), and the page's Content-Security-Policy, which allows its own
origin only. Laps already kept in a browser would need an import step on the first real sign-in.
