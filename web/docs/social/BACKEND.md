# What a backend must provide (WEB-110)

What it takes to put something real behind the social pages in place of `src/social/localApi.ts`: the
guarantees each method owes, what a post holds and does not, what the interface lacks, and what only
the owner can decide. Facts and gaps as of 2026-12-22. No vendor is chosen here, no server is designed,
and nothing may be built yet: "nothing leaves the machine" stands (WEB-1, WEB-98.5 in
[DECISIONS.md](../../../docs/DECISIONS.md)).

- The interface: `SocialApi` in [contracts.ts](../../src/social/contracts.ts). It is chosen in one line, in
  `src/social/api.ts`.
- The test: `npm run contract`. It asks every method through the interface alone, in a real browser. A new
  implementation is one line in `targets` of [targets.ts](../../scripts/contract/targets.ts), plus a few hooks for
  what an interface cannot do (other people acting, the files kept). A hook left out is a skip that
  says so. Every guarantee in bold below is one the suite checks.
- Why each rule is as it is, sizes to store and what a query needs: [README.md](README.md), "The contract".

## Rules for every method

- **Plain JSON both ways**: no Date, typed array, NaN or Infinity. The one exception is the bytes given to
  `setMedia` and, with a lap as a file, to `importPost` and by `exportPost` (WEB-115). Metres, seconds, m/s, epoch milliseconds.
- **Every refusal is a `SocialError`**: one of six codes, and one line fit to be shown. `not-found`,
  `signed-out`, `invalid`, `taken`, `forbidden`, `unavailable`.
- **What was written is read back at once**, by the same client and by a second one of the same reader. The
  pages read again right after a write.
- **A refused write leaves nothing behind**, not a track of a lap that was refused either.
- **Every count, record and rank is that of the laps there are now.** After a share or a delete, all of them
  agree: feed, track pages, leaderboards, record book, honours, profiles.
- **A page is cut at a place, not at a row number or a row.** Rows added between two pages repeat and hide
  nothing. When the row at the cursor has gone, the next page goes on from where it was. `next` is null
  at the end, and no page but the only one is empty.

## Method by method

"In" leaves out the cursor. A page's size is the implementation's own (8 laps and 20 items today).

| method | in → out | order | what it owes |
|---|---|---|---|
| `feed` | `FeedQuery` → page of laps | newest first; by `pace`, nearest its class record first, then newest | **All filters apply together. `video` means ready, not preparing. `since` is inclusive. `offRecord` is there by pace only, measured from the record of all laps, not of the filtered ones. `toRecordS` (WEB-114) is on every lap, here and wherever a lap is answered. 'following' has the laps of those I follow, without mine; signed out it is empty** |
| `search` | text → drivers, tracks | a word that begins so, then inside a word; then by name | **Capitals, accents and outer spaces do not count. Name or handle; name or country. An empty text finds everyone. Each row equals `user()` or `track()`** |
| `activity` | → page of items, `seenAt` | newest first | **Per lap of mine: an item for each like and comment of others; one `beaten` for a record lost to someone else, naming the lap that took it. One `follow` per follower. Never my own doing. A deleted lap's items go. Signed out: none** |
| `unread` | → number | | **Items newer than `seenAt`; 0 signed out** |
| `seen` | time → | | **Only moves forward** |
| `records` | → laps | by track name | **The quickest lap of each track that has one** |
| `recordBook` | (track) → tracks, classes, history | track name; class order; newest step first | **Strictly quicker takes a record, so of equal laps the earlier holds. Margin to the next driver's best, 0 for a tie, null for nobody** |
| `tracks`, `trackPages`, `track` | (id) → track, record, counts | by name | **The three agree. An unknown id: `not-found`** |
| `trackLaps`, `userLaps` | id or handle → page of laps | newest first | **The feed's laps, narrowed. An unknown handle: `not-found`** |
| `leaderboard` | track, class, conditions, since → rows | quickest first, the earlier of equals | **Each driver's best in the filter. Equal times share a rank and the next is skipped. The gap is to the first row of this table** |
| `regulars` | track → drivers, laps, best | most laps, then quickest | **Counts and times are those of the laps there** (WEB-112) |
| `lapClocks` | track, class → laps with their `t` | oldest first | **Every lap of the class; `t` is the telemetry's** (WEB-112) |
| `versus` | two handles → both profiles, shared tracks | track name; class order | **Each one's best lap per class both have driven there; none in common, their best of any and no class. The other way round, the same laps. The same driver twice: `invalid`. Nobody: `not-found`** (WEB-112) |
| `explore` | → records, near, studied, tracks, drivers | see `discover.ts` | **Records as `recordBook()` has them, last set first. `near` in the order of `pace`, one lap a driver, none that holds a record. No count of savers under three. Nobody I follow, and not me** (WEB-112) |
| `user` | handle → profile | | **Counts are those of the laps. Every author in a list has a page, also for a reader who is signed out** |
| `follow` | handle, on → profile | | **Sets a state: said twice, once. Oneself: `invalid`** |
| `post` | id → lap | | **The lap as lists have it. Only here must `media.video` be filled in** |
| `telemetry` | id → 801 samples | | **Its time and speed at the trace's samples are the trace's own; its x / y agree to 0.2 m, each being about its own middle. Shared without: the trace** |
| `like` | id, on → state, count | | **Sets a state, also for three requests at once** |
| `comments` | id → all of them | oldest first | **As many as the lap's `commentCount`** |
| `comment` | id, text, `atM` → comment | | **Trimmed, 1 to 500 characters. `atM` from 0 to the lap's length, kept to 0.1 m; else `invalid`** |
| `save`, `saved` | id, on → state; → page of laps | last saved first | **Sets a state: said again, a lap keeps its place. Off and on again, it is the last. Changes no count others see but `explore()`'s, told from three savers up. Signed out: empty** |
| `share` | `ShareDraft` → lap | | **First in the feed at once, with its `honour`. Time to the millisecond; caption cut at 280. A new track's name, given again in any capitals, is the same track. Columns of unequal length, no time, or a value not on offer: `invalid`. With a `session` (WEB-109): 2 to 500 laps ascending by number, times to the millisecond, thirds that sum to their lap, lap `bestN` having the post's own time; else `invalid`. Kept with nothing the contract does not name, and in every answer that has the lap** |
| `renameTrack` | id, name → track | | **Only for who added the track (`TrackPage.mine`): else `forbidden`. Another track's name in any capitals: `taken`. On its laps at once** |
| `setMedia` | id, `MediaUpdate` → lap | | **Each step may be said twice. The poster outlives a failure. The clip's address answers byte ranges with 206 and stays the same. Another's lap is refused. A lap deleted meanwhile stays deleted, and its files with it** |
| `exportPost` | id → `SharedLap`, clip, poster | | **Only one's own: else `forbidden`. All of the lap, its telemetry and its track, and nothing that is this reader's or this store's: no id, no counts** |
| `importPost` | `SharedLap`, files → lap, `added` | | **Everything is checked, and one thing wrong keeps nothing: `invalid`. The same lap twice is one, and brings the clip it lacked; one's own is one's own. `source` is 'file'. Its driver is never me nor anybody who was here. The date is kept, but never a later one than now. A clip is all there or refused. `remove` is the reader's, signed in or not** |
| `myLaps` | track → laps | quickest first | **Empty signed out** |
| `remove` | id → | | **Gone from every list, record and shelf, with its comments, telemetry, clip and poster. Another's: `forbidden`. Twice: `not-found`** |
| `me` | → user or null | | **Null signed out. A like, comment, follow, save, share or delete is then `signed-out`; everything can still be read** |
| `updateMe` | handle, name, bio, colour, home track, class, kart → user | | **Handle trimmed, `@` dropped, lower case, 2 to 20 of `a-z 0-9 _`; another's is `taken`. Whatever is left out, but handle and name, stays; `null` clears a home track or a class (WEB-109). An unknown home track: `not-found`. The new name is on old laps and comments at once** |
| `signIn`, `signOut` | profile → user | | Stubs: see "Identity" |

## What a post contains

Shared, per lap: author; track (id, name, country, length); lap time and its three thirds; when it was
*shared*; class; conditions; caption; visibility; the trace (201 samples of time, speed and local x / y, about
5 KB of JSON); counts. Beside it, asked for on its own: the telemetry (801 samples of the same, and
two g channels where the recording has them; 26.7 KB of JSON, 7.9 KB gzipped, medians of the sample laps).
A shared session (WEB-109) is its best lap's post and, beside it, each lap's number, time, thirds and whether it counts.

**Not in it** (WEB-98.8, WEB-100.4, WEB-102.4): no latitude or longitude, no file name, no recording or clock
time, no camera. The link from a post to the user's own recording is a hash kept in this browser (`mine.ts`) and is
not part of the contract; it must not be sent.

What that does **not** promise:

- The outline is true to scale and not turned, and the user types the track's name. Whoever knows the
  circuit can recognise it.
- The clip shows what the camera saw, with its sound: places, faces, voices.
- Nothing checks a post for more than it should carry. `localApi` keeps the trace as it is given, extra fields
  included. The types and the one caller prevent it today; a server has to refuse it.

## The clip

Made in the author's browser after the share, by the export worker (WEB-100.2): from line to line; MP4 with
its index first; H.264, at most 1280×720, every second frame of a 60 fps source (about 30 fps), 4 Mb/s, a
key frame a second; the camera's sound; no overlay. 32 MB a minute, measured on the synthetic 1080p
recording. The poster is a JPEG 640 px wide, about 40 KB. The file has a video and a sound track and
nothing else; a GoPro original also carries its GPS track, so a server should check. The 201 times that tie the
picture to the trace (`ClipVideo.t`) travel with the state, not in the file.

## A lap as a file, and what a backend would accept (WEB-115)

[LAPFILE.md](LAPFILE.md) has the format. The text in a `.pacerlap` is the lap as a backend would receive it: `ShareDraft` with its track by name and
outline, beside the figures of `setMedia`; its two parts are the bytes `setMedia` takes. So the checks a server owes are written down once,
in `lapFile.ts` `checkLap` and `checkClip`, and a server can start from them. Three things differ, and matter:

- **A file is not a login.** The author in it is a claim. A server takes the author from the session and ignores the file's; if it accepts
  another person's lap at all, it has to say whose word that is, as "From a file" does here.
- **A file has a date**, that of the share. `share` does not take one: a server that lets people bring their old laps in must decide what they
  do to records, where of two equal laps the earlier holds.
- **Whom it was for** (`visibility`) goes with it and binds nobody: whoever has the file has the lap. Deleting the original does not reach the copies.

An implementation over HTTP can do both methods in the page: `exportPost` from `post`, `telemetry`, `track` and the clip's address, `importPost`
into the browser alone, as today, or into an upload.

## What the interface does not have

**Identity**
- No session: no credential, token, expiry or "signed in elsewhere" in any call. An implementation has to carry it
  outside the interface, and `signed-out` is the only way to say it has ended.
- `signIn` takes a profile, not a proof of who is asking, and cannot tell a new account from an old one. There is
  no recovery and no closing of an account.
- `updateMe` while signed out signs in, in `localApi`. The suite does not ask for that.
- A handle can be changed and is then free. Links are by handle (`#/u/:handle`), so old ones break, or lead to
  whoever takes it.

**Who may see what**
- Visibility is stored and shown as a tag; nothing enforces it (WEB-98.4). It is owed in every list, count, record,
  leaderboard, search, comment list, activity item, clip and poster address. The suite has one reader and does not
  test it: a target with two readers, and cases for it, have to be added first.
- "Followers" protects little while anybody can follow: there is no request, no approval, no removing a follower.
- Visibility and caption cannot be changed after the share: delete and share again is the only way.

**Moderation**
- No report, block, mute or hide; no moderator; nobody can delete a comment, neither its writer nor the lap's
  author. New tracks are made by typing a name; who added one can rename it (WEB-109), and nothing merges or removes them.

**Trust**
- A time is whatever the browser says. `share` in `localApi` does not refuse a lap time that is not the trace's last, nor
  samples that no kart could drive.

**The network**
- `share` and `comment` are not safe to repeat: a retry after a lost answer makes a second one. There is no request
  id to tell them by.
- `setMedia` takes the clip whole: no progress, no resuming, no cancelling. `localApi` does not even store the bytes it is
  handed; it relies on the worker having written that file already.
- A clip whose author closed the page is found out by a lock in the same browser. A server needs its own rule for when
  'preparing' has become 'failed'.
- No code says "too many requests" or "too large".
- `comments`, `leaderboard`, `search`, `trackPages`, `recordBook` and `myLaps` answer whole. They are not paged.
- The page's Content-Security-Policy allows its own origin only.

**Moving over**
- Laps already kept in a browser have ids, dates and tracks of that browser's own. A lap file (below) carries one of them whole, by hand.
- The sample drivers, their laps, reactions and `sample` tags belong to the local build.

## What only the owner can decide

None of these is answered here, and no default is applied. An agent may not take them.

1. Whether "nothing leaves the machine" (WEB-1) is lifted for the laps a user chooses to share, and for what of them:
   the telemetry, the video, both.
2. Who may have an account, how they prove who they are, and whether reading needs one.
3. What a lap is by default: everyone's, followers', or one's own. Whether followers are approved.
4. How long things are kept: deleted laps and clips, closed accounts, copies.
5. The rules of a record: whether dry and wet are told apart, whether a first lap is a record, what makes a time
   believable, who settles a dispute. Today's are defaults (WEB-102.6, WEB-102.7).
6. Whether clips carry sound. Today they do, by default (WEB-100.2), in this browser only.
7. Who looks at reports, and what may be taken down.
8. Who owns a track's name and outline, and whether real circuits are named.
9. What becomes of the sample content once there are real people.
10. Who answers for the personal data this would hold, and what it may cost.
