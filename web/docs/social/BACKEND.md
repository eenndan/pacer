# What a backend must provide (WEB-110, WEB-111, WEB-117, WEB-126, WEB-146)

What it takes to put something real behind the social pages in place of `src/social/localApi.ts`: the
guarantees each method owes, what a post holds and does not, what the interface lacks, and what only
the owner can decide. Facts and gaps as of 2026-12-23. No vendor is chosen here, no server for anybody is designed,
and nothing may be deployed: "nothing leaves the machine" stands (WEB-1, WEB-98.5 in
[DECISIONS.md](../../../docs/DECISIONS.md)).

- The interface: `SocialApi` in [contracts.ts](../../src/social/contracts.ts). It is chosen in one line, in
  `src/social/api.ts`.
- The test: `npm run contract`. It asks every method through the interface alone, in a real browser. A new
  implementation is one line in `targets` of [targets.ts](../../scripts/contract/targets.ts), plus a few hooks for
  what an interface cannot do (other people acting, the files kept). A hook left out is a skip that
  says so. Every guarantee in bold below is one the suite checks. Who sees what needs `as(handle)`: the same
  content read by another of its people. Without it, the case "another reader" is a skip, and so are its lines in five others.
- A server to try it on, for developers alone: `npm run reference`, see "The reference server" below.
- Why each rule is as it is, sizes to store and what a query needs: [README.md](README.md), "The contract".

## Rules for every method

- **Plain JSON both ways**: no Date, typed array, NaN or Infinity. The one exception is the bytes given to
  `setMedia` and, with a lap as a file, to `importPost` and by `exportPost` (WEB-115). Metres, seconds, m/s, epoch milliseconds.
- **Every refusal is a `SocialError`**: one of six codes, and one line fit to be shown. `not-found`,
  `signed-out`, `invalid`, `taken`, `forbidden`, `unavailable`.
- **What was written is read back at once**, by the same client and by a second one of the same reader. The
  pages read again right after a write.
- **A refused write leaves nothing behind**, not a track of a lap that was refused either.
- **What a reader may see no more is told** (WEB-138): the pages show what they kept before they ask again, so an implementation calls `tellGone`
  (`gone.ts`) after its own change and when it hears of another client's. It is asked by a lap's id alone (WEB-142: a record or a goal has no more of it),
  so it remembers whose each lap it answered with is, and who may see it. Not in the contract's suite: it is no answer to a question.
- **Two clients at once** (WEB-134): what a change was decided from still stands when it is kept, in one transaction, or it is decided anew.
  So there are never more than `RIVALS_MAX` rivals or two things of one name, nothing is kept about a lap deleted meanwhile, and two halves of
  one record (`setPrivacy`, `updateMe`) are both kept. The cases "two clients: …" hold one client between its read and its write (`hold`).
- **Every count, record and rank is that of the laps there are now.** After a share or a delete, all of them
  agree: feed, track pages, leaderboards, record book, honours, profiles.
- **A page is cut at a place, not at a row number or a row.** Rows added between two pages repeat and hide
  nothing. When the row at the cursor has gone, the next page goes on from where it was. `next` is null
  at the end, and no page but the only one is empty.
- **A lap the reader may not see is not there** (WEB-111): in no list, count, search or activity, and `not-found` by id, for reading and
  for writing alike. Its author always sees it. Anyone else does when nobody of the two has blocked the other and it is `public`, or it is
  `followers` and they follow its author. A reader who is signed out is a stranger. A track somebody added is there for others once they see
  a lap on it; a home track they do not see is left out of the profile.
- **Only public laps are ranked** (WEB-111): records, history, honours, leaderboards, `offRecord`, `regulars`, `lapClocks`, `versus`, and the records, `near` and
  `studied` of `explore` are of public laps, for their author too. Whom the reader muted is not offered in `explore`, but a record of theirs is named.
- **A lap out of a file** (`source`) is there for the reader who opened it alone, and is not ranked, whatever its `visibility` says.
  `laps`, `drivers` and a profile's `laps` and `tracks` count the laps the reader sees.

## Method by method

"In" leaves out the cursor. A page's size is the implementation's own (8 laps and 20 items today).

| method | in → out | order | what it owes |
|---|---|---|---|
| `feed` | `FeedQuery` → page of laps | newest first; by `pace`, nearest its class record first, then newest | **All filters apply together. `video` means ready, not preparing. `since` is inclusive. `offRecord` is there by pace only, measured from the record of all public laps, not of the filtered ones; below zero for a quicker lap that is not public, absent where the class has no record. `toRecordS` (WEB-114) is on every lap that ranks, here and wherever a lap is answered, and on any other while it is behind the public record. Without the laps of those I muted, in either scope. 'following' has the laps of those I follow, without mine; signed out it is empty** |
| `search` | text → drivers, tracks | a word that begins so, then inside a word; then by name | **Capitals, accents and outer spaces do not count. Name or handle; name or country. An empty text finds everyone. Each row equals `user()` or `track()`** |
| `activity` | → page of items, `seenAt` | newest first | **Per lap of mine: an item for each like and comment of others; a `reply` to a comment of mine and a `mention` of me on anybody's lap, as long as I may see that lap and the words, and not by somebody I muted (WEB-117; one comment is one item: `comment` on my lap, else `reply`, else `mention`; a mention is dated when it was written, also by an edit); one `beaten` for a record lost to someone else, naming the lap that took it. One `follow` per follower. A `goal` per goal of mine reached, about my lap that did it, and a `rival` per public lap with which one I pinned, and did not mute, first gets ahead of my best public lap since the pin, unless it is a `beaten` (WEB-119). But for `goal`, never my own doing. A deleted lap's items go. Signed out: none For a challenge one has a lap in: `ending` when its last day begins, `ended` at its end, `passed` when a driver first gets ahead of one's best there, but by nobody I muted (WEB-126).** |
| `unread` | → number | | **Items newer than `seenAt`; 0 signed out** |
| `seen` | time → | | **Only moves forward** |
| `records` | → laps | by track name | **The quickest lap of each track that has one** |
| `recordBook` | (track) → tracks, classes, history | track name; class order; newest step first | **Strictly quicker takes a record, so of equal laps the earlier holds. Margin to the next driver's best, 0 for a tie, null for nobody** |
| `tracks`, `trackPages`, `track` | (id) → track, record, counts | by name | **The three agree. An unknown id: `not-found`** |
| `trackLaps`, `userLaps` | id or handle (`userLaps`: and a track, or only with a video) → page of laps | newest first | **The feed's laps, narrowed. An unknown handle: `not-found`** |
| `userFront` | handle → best, cover, tracks, filmed | the last shared there first | **Of the laps `userLaps` has for this reader: the one nearest its record, the same among those with a video, and where they are. Nothing: null and empty** (SRV-85) |
| `leaderboard` | track, class, conditions, since → rows | quickest first, the earlier of equals | **Each driver's best in the filter. Equal times share a rank and the next is skipped. The gap is to the first row of this table** |
| `regulars` | track → drivers, laps, best | most laps, then quickest | **Counts and times are those of the public laps there** (WEB-112) |
| `lapClocks` | track, class → laps with their `t` | oldest first | **Every public lap of the class; `t` is the telemetry's** (WEB-112) |
| `versus` | two handles → both profiles, shared tracks | track name; class order | **Each one's best public lap per class both have driven there; none in common, their best of any and no class. The other way round, the same laps. The same driver twice: `invalid`. Nobody: `not-found`** (WEB-112) |
| `explore` | → records, near, studied, tracks, drivers | see `discover.ts` | **Records as `recordBook()` has them, last set first. `near` in the order of `pace`, one lap a driver, none that holds a record. No count of savers under three. Nobody I follow, and not me** (WEB-112) |
| `user` | handle → profile | | **Counts are those of the laps. Every author in a list has a page, also for a reader who is signed out** |
| `follow` | handle, on → profile | | **Sets a state: said twice, once. Oneself: `invalid`. Somebody I blocked: `forbidden`; somebody who blocked me: `not-found`** |
| `post` | id → lap | | **The lap as lists have it, `commentsFor` with it where the reader may not comment. Only here must `media.video` be filled in** |
| `telemetry` | id → 801 samples | | **Its time and speed at the trace's samples are the trace's own; its x / y agree to 0.2 m, each being about its own middle. Shared without: the trace** |
| `like` | id, on → state, count | | **Sets a state, also for three requests at once** |
| `comments` | id → all of them | oldest first | **As many as the lap's `commentCount`. The answers are in the same list (`replyTo`); one whose top the reader does not see is not there, nor counted** |
| `comment` | id, text, `atM`, `key`, `replyTo` → comment | | **`forbidden` for a reader the author's setting leaves out. The same `key` again: the first answer. Trimmed, 1 to 500 characters. `atM` from 0 to the lap's length, kept to 0.1 m; else `invalid`. `replyTo` (WEB-117): a comment of the same lap, or `invalid`; none the reader sees, `not-found`; with an `atM`, `invalid`; an answer to an answer goes under the same top** |
| `editComment` | id, text → comment | | **Its writer alone: else `forbidden`, and so where they may comment no more. `editedAt`, unless the words are the same. Place, date and answers stay** |
| `deleteComment`, `restoreComment` | id →; id → comment | | **By its writer or the author of the lap: else `forbidden`. Gone for everyone at once, its answers with it. For `UNDO_S` (60) seconds whoever deleted it, and nobody else, brings it back as it was; then `not-found`, and the words are nowhere in storage. `not-found` too, with nothing changed, while they may not see its lap or what it answers is deleted** (WEB-132) |
| `likeComment` | id, on → state, count | | **Sets a state, as `like`. Nobody is told in Activity** |
| `mentionable` | text → up to 5 drivers | whom I follow, then the best match, then by name | **By handle or name, as `search`. Not me, nobody blocked either way, nobody I muted. Signed out: none** |
| `save`, `saved` | id, on → state; → page of laps | last saved first | **Sets a state: said again, a lap keeps its place. Off and on again, it is the last. Changes no count others see but `explore()`'s, told from three savers up. Signed out: empty** |
| `lesson`, `tryCorner`, `lessons` | id → the corners tried; id, corner, of, on → the same; → page of laps with theirs | corners ascending; laps by their last new mark | **Sets a state, a row per reader, lap and corner: marks at once are all kept, one said again keeps its time. Whole corners 1 to `of`, `of` at most 200, else 'invalid'. The reader's alone: no count anywhere. Signed out: nothing marked, and 'signed-out' to mark** |
| `share` | `ShareDraft` → lap | | **First in the feed at once, with its `honour`. Time to the millisecond; caption cut at 280. A new track's name, given again in any capitals, is the same track. The same `key` again, at once or later, from this client or a second: the first answer and no second lap; `not-found` once that lap is deleted. Columns of unequal length, no time, a value not on offer, a lap time that is not the last of the trace and of the telemetry, a clock that does not start at 0 or goes back, a number that is none, a top or lowest speed the samples do not have, a line that is not about its own middle, or any field the contract does not name in the trace, the telemetry or its g: `invalid`. With a `session` (WEB-109): 2 to 500 laps ascending by number, times to the millisecond, thirds that sum to their lap, lap `bestN` having the post's own time; else `invalid`. Kept with nothing the contract does not name, and in every answer that has the lap** |
| `renameTrack` | id, name → track | | **Only for who added the track (`TrackPage.mine`): else `forbidden`. Another track's name in any capitals: `taken`. On its laps at once** |
| `setMedia` | id, `MediaUpdate` → lap | | **Each step may be said twice. `ready` keeps the bytes it is given, wherever they came from; another size than they have, no picture, no length, or times that are not one per sample and ascending: `invalid`, and what was there stays. The poster outlives a failure. The clip's address answers byte ranges with 206 and stays the same. Another's lap is refused. A lap deleted meanwhile stays deleted, and its files with it** |
| `exportPost` | id → `SharedLap`, clip, poster | | **Only one's own: else `forbidden`. All of the lap, its telemetry and its track, and nothing that is this reader's or this store's: no id, no counts** |
| `importPost` | `SharedLap`, files → lap, `added` | | **Everything is checked, and one thing wrong keeps nothing: `invalid`. The same lap twice is one, and brings the clip it lacked; one's own is one's own. `source` is 'file'. Its driver is never me nor anybody who was here. The date is kept, but never a later one than now. A clip is all there or refused. `remove` is the reader's, signed in or not By somebody the reader blocked: `forbidden`** |
| `myLaps` | track → laps | quickest first | **Empty signed out** |
| `remove` | id → | | **Gone from every list, record and shelf, with its comments, telemetry, clip and poster. Another's: `forbidden`. Twice: `not-found`** |
| `editPost` | id, `PostEdit` → lap | | **Caption, class, conditions and `setup` (WEB-283: each part left out to stay, null to go), each left out to stay; any other field, or a value not on offer: `invalid`, and nothing is changed. Every rank, record, honour and filter follows at once, as if the lap had been shared so; its date stays. `editedAt`, unless nothing changed. Another's: `forbidden`** |
| `setVisibility` | id, visibility → lap | | **At once, in every list, rank and record. The day it was shared stays, and a lap opened later ranks from that day. Another's: `forbidden`** |
| `removeAll` | → laps, comments | | **All my laps as `remove` does each, all I wrote, the tracks I added where nobody else has a lap. Profile, likes, follows and shelf stay. All or nothing** |
| `mute` | handle, on → profile | | **Sets a state. Their laps leave my feed and nothing else changes; nobody is told. Oneself: `invalid`** |
| `block` | handle, on → profile | | **Sets a state. Neither sees the other's laps, comments or likes, anywhere; nor does anyone else see what one did about the other's laps. Follows end, both ways, and do not come back with the unblock. I still find their bare page, to undo it; mine is `not-found` to them** |
| `hidden` | → muted, blocked | | **Empty signed out** |
| `progress` | handle → tracks, each with its laps | last shared at first; laps oldest first | **Every lap `userLaps` has, once, by track and class; `timed` is the laps of its session, or 1. Somebody I blocked: empty; who blocked me: `not-found`** (WEB-119) |
| `rival` | handle, on → profile | | **Sets a state, told to nobody. Oneself, or a sixth: `invalid`. Somebody I blocked: `forbidden`. A block ends the pins both ways, and they do not come back with the unblock** (WEB-119) |
| `rivals` | → `versus` of me and each | as pinned | **Empty signed out** (WEB-119) |
| `goals` | → goals | open ones, last set first; then the reached, last reached first | **Mine alone. `reached` is my first lap since it was set, whoever may see it, that is strictly quicker, of that class; deleted, the next one. A lap to beat that I may no longer see leaves its time and nothing else. `against` is never by somebody I muted, unless it is the very lap to beat. Empty signed out** (WEB-119) |
| `setGoal` | a lap, or track, class, time → goal | | **The same again is the same goal. To the millisecond. No time, or one my best has beaten: `invalid`** (WEB-119) |
| `dropGoal` | id → | | **Its entry in the activity goes with it. One that is not there is no error** (WEB-119) |
| `learnFrom` | id or none → track, class, my best, laps | nearest first | **At the track and in the class of the lap, or of my last one. One lap a driver, their slowest that is strictly quicker than my best (mine counts whoever may see it); public, not a copy from a file, not that lap itself, nobody I muted or blocked. The nearest of all, then up to two within 2 % of my time: a ready clip and a comment its driver pinned to a place count one each, then the nearer. No lap of mine there, or signed out: null** (WEB-131) |
| `standing` | id of my lap → place, drivers, my best before, record, goals | | **Place: 1 and the other drivers with a strictly quicker public lap; null if mine is not public. My best before: of the laps shared earlier. Another's lap: `forbidden`** (WEB-131) |
| `clubs`, `club` | (id) → clubs; people, boards | mine first, then most drivers; people as they joined | **Who the reader may not see is not in it, nor counted. A club with nobody left to see: `not-found`. `boards` are the tracks and classes with a ranked lap of its people** (WEB-126) |
| `makeClub` | name, about, home, key → club | | **Its maker is in it. A name some club has, whatever its capitals: `taken`. Safe to repeat with the key** (WEB-126) |
| `joinClub` | id, on → club or null | | **Sets a state. When the last one leaves, the club and its challenges are gone: null** (WEB-126) |
| `feed`, `leaderboard` with `clubId` | | as without | **The laps of who is in it now. The feed leaves out whom I muted, the leaderboard does not** (WEB-126) |
| `challenges`, `challenge` | (club) → challenges; id → with standings | running, first to end first; upcoming, first to start first; finished, last ended first | **Each driver's best ranked lap that the reader may see, of the track, the class and the condition, shared from `startsAt` on and before `endsAt`; ties and gaps as in `leaderboard`. Of a club's: by its people, now, or at the end once it has ended. Deleted, hidden, edited or blocked is out at once; after the end nothing comes in, by an edit, a visibility or a joining. A muted driver stays. A lap out of a file never counts** (WEB-126) |
| `makeChallenge`, `dropChallenge` | draft → challenge; id → | | **An hour to a year, not from the past: `invalid`. For a club one is not in: `forbidden`. Taken back by its maker alone, before its end, while nobody else has a lap in it: else `forbidden`** (WEB-126) |
| `editClub`, `closeClub`, `editChallenge`, `closeChallenge` | id, change → as it is now; id → | | **By its maker alone, in the club or not: else `forbidden`. A name another club has: `taken`. All of a challenge but its club may change until somebody else has a lap in it, then its title only, and nothing once it has ended. Closing one ends it now, after the last lap in it, and its result stays; closing a club deletes it with its challenges, for everyone. No lap goes** (WEB-173) |
| `hideGroup`, `hiddenGroups` | kind, id, on →; → clubs, challenges | last first | **Sets a state. Off the reader's own `clubs`, `challenges`, `challengesOf` and Activity, a club with its challenges; `club` and `challenge` still answer, with `hidden`. One's own: `invalid`. Signed out: empty** (WEB-173) |
| `challengesOf` | lap → where it counts | as `challenges` | **`rank` is null where a quicker lap of the same driver stands. A lap that counts nowhere: empty** (WEB-126) |
| `report`, `reports`, `unreport` | kind, id, reason → report; → all of mine; id → | last first | **A driver, a lap, a comment, a club or a challenge (WEB-173: with `about`, and `who` only where its maker is known), one of five reasons. The same thing again changes the reason. It outlives what it is about. One's own: `invalid`. Changes nothing anybody sees. No one else reads it here: see "Moderation"** |
| `privacy`, `setPrivacy` | (some of) visibility, comments → both | | **Who sees a new lap (the share sheet starts there; `share` takes what the draft says) and who may comment: `everyone`, `followers`, `nobody`, the author always. What was said before stays** |
| `me` | → user or null | | **Null signed out. A like, comment, follow, save, share or delete is then `signed-out`, and so is every other change; everything public can still be read** |
| `updateMe` | handle, name, bio, colour, home track, class, kart → user | | **Handle trimmed, `@` dropped, lower case, 2 to 20 of `a-z 0-9 _`; another's is `taken`. Whatever is left out, but handle and name, stays; `null` clears a home track or a class (WEB-109). An unknown home track: `not-found`. The new name is on old laps and comments at once. Signed out: `signed-out`; only `signIn` signs in (WEB-111)** |
| `signIn`, `signOut` | profile → user | | Stubs: see "Identity" |

## Names in a text (WEB-117)

`@handle` in a caption or a comment is found when the text is written, by the rule in `mention.ts`, and kept beside it as *whom it meant*
(`mentions`), at most ten to a text. The text stays plain text and is never HTML; a page makes the links.

- **A handle that changes, or changes hands, takes nobody along**: `user` is the one who was meant, under today's handle.
- **`mentions` is made for each reader.** Whoever a block keeps from the reader is left out of it, and the name is only words then. So it is
  for a writer who names somebody who blocked them: the same answer as for a handle nobody has.
- **Who is named is told only while they may see the lap and the words.** The item is derived, like every other: of a private lap there is none,
  and nothing says that there is one; it comes if the lap is opened, and goes when it is closed. A server that pushes or mails must ask at that
  moment, and must not carry the text of a lap that has been closed since.
- The writer is not told whether somebody will see it. A count or a warning would say who follows, or who blocked them.

## What a post contains

Shared, per lap: author; track (id, name, country, length); lap time and its three thirds; when it was
*shared*; class; conditions; the setup, if typed (WEB-283: `weightKg` only to a reader `weightFor` lets see it, and `weightFor` to the driver alone); caption; visibility; the trace (201 samples of time, speed and local x / y, about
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
- **`trace.openMs`** (SRV-34): how far the lap's time is known, whole ms, 1 to 2000; refused outside that, absent on older laps. The server cannot check it, so where laps have places it counts
  only against its own lap (`compare/level.ts` `placeLevel`); the lap and its refs carry it as `openMs` too.
- `localApi` refuses a trace or telemetry with a field the contract does not name, and leaves unnamed fields of a session out
  (WEB-111). The free texts (caption, track name, comments) are whatever was typed.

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

## What a server must check for itself (WEB-152)

Whatever the page checks, somebody can leave out by not using the page. These hold in this browser because `localApi` and `lapFile.ts` do them; a
server does them again, before anything is kept, and answers `invalid` with one line.

- **Who is asking** comes from the session: never an author, an owner or an id in the request. `?social-as=`, `?social-latency=` and
  `?social-scale=` are for looking at the local build. A build that talks to a server must not have them.
- **Text**: every name, caption, comment, bio, track, club and challenge through `plainText` (`outside.ts`) and then its limit, on the way in. In this
  browser only what comes from a file, comments and edited captions go through it: the reader's own names are theirs alone to see. With a server they
  are everybody's. A handle is ASCII (`HANDLE_RE`), so none looks like another by its script; `anna_0z` still looks like `anna_oz`, and names need
  not be unique: the handle stands beside the name.
- **Text goes out as text.** No answer holds HTML, and no page puts one in as HTML. The tag check in `checkLap` is a second lock, not the first.
- **Numbers**: `checkLap` as it is, on every lap: finite, in range, lists as long as one another, times that rise, a line about as long as its lap. And
  the size of the request before it is parsed: the file's text is at most 1 MiB, a line has at most 1001 samples and its telemetry 4001.
- **Pictures**: `jpegSize` before anything decodes one. A few hundred KB can ask for 256 MB, and 4 MB for gigabytes. Better, make the picture anew from the clip.
- **Clips**: `checkClip` is what a browser can do. A server looks at the tracks itself (a picture, at most a sound, nothing else: a GoPro's third track
  is where its owner lives), takes the duration and size from the file and not from the request, and makes a clip of its own from it.
- **Files are served** from an origin of their own, or with a `Content-Type` out of a fixed list, `X-Content-Type-Options: nosniff` and no name taken
  from who sent them. A missing file is a 404 and never the start page with a 200, which a cache keeps under a script's name.
- **Ids** are the server's. What a client names (`key`, a file's id) is looked up among that client's own things.
- **Rates and totals**: how many laps, comments, reports, follows and bytes one account may make in an hour and altogether. Nothing here has such a limit.
- **The policy** (`scripts/csp-plugin.mjs`) allows the page's own origin. An API elsewhere is one more `connect-src`, a store of clips one `media-src`; never
  a wildcard. With cookies, every change also needs its `Origin` checked.

## What the interface does not have

**Identity**
- No session: no credential, token, expiry or "signed in elsewhere" in any call. An implementation has to carry it
  outside the interface, and `signed-out` is the only way to say it has ended.
- `signIn` takes a profile, not a proof of who is asking, and cannot tell a new account from an old one. There is
  no recovery and no closing of an account.
- A handle can be changed and is then free. Links are by handle (`#/u/:handle`), so old ones break, or lead to
  whoever takes it.

**Who may see what**
- Enforced since WEB-111, in one place (`localApi` `state()`, `sees`). What a server owes beyond it: the clip's and the
  poster's own address, which here is a `blob:` of the reader's page, must be refused to whoever may not see the lap, also after it was
  closed or its author blocked them.
- "Followers" protects little while anybody can follow: there is no request, no approval. Blocking is the only way to be rid of a follower.
- The page says that a lap was edited and when, not what it said before (WEB-117). Nothing keeps the earlier words.

**Moderation**
- A report goes nowhere: it is kept in the browser of whoever made it, and says so. There is no moderator, no queue and no answer.
- A single comment is deleted by its writer or the lap's author (WEB-117), but not by its writer once they may not see the lap any more: only
  "Delete everything I shared" reaches it then. A deleted lap cannot be brought back: its telemetry and video are erased at once. New tracks are made by typing a name; who added one can rename it (WEB-109), and nothing merges them.

**Trust**
- A time is whatever the browser says. `share` holds it to the samples it came with (WEB-111), not to what a kart could drive.

**Clubs and challenges** (WEB-126)
- A club has a maker, who may change what it says and close it (WEB-173), and no other roles, no invitations and no private side: whoever wants to is in, and its
  maker can put nobody out. A maker who leaves is its maker still; nobody can take it over.
- A challenge goes by the time of sharing. A lap driven long before it counts once it is shared in it, and nothing in a post can tell.

**The network**
- `share` and `comment` are safe to repeat with a `key`, 8 to 64 of `A-Z a-z 0-9 - _` made by the client for each thing said (WEB-111). It is
  optional: without one, a retry still makes a second. `localApi` keeps the keys for good; for how long a server does is its own to say.
- `setMedia` takes the clip whole: no progress, no resuming, no cancelling.
- A clip whose author closed the page is found out by a lock in the same browser. A server needs its own rule for when
  'preparing' has become 'failed'.
- No code says "too many requests" or "too large".
- `comments`, `leaderboard`, `search`, `trackPages`, `recordBook` and `myLaps` answer whole. They are not paged.
- The page's Content-Security-Policy allows its own origin only.

**Moving over**
- Laps already kept in a browser have ids, dates and tracks of that browser's own. A lap file (below) carries one of them whole, by hand.
- The sample drivers, their laps, reactions and `sample` tags belong to the local build.

## The reference server (WEB-146)

`web/scripts/reference/`: `SocialApi` over HTTP on 127.0.0.1, one SQLite file (`node:sqlite`) and the clips in a temporary directory, no dependency.
It is there to try the seam, not to grow into a service: no password, no encryption, no limits, and everything is deleted when it ends.

    npm run reference                 the app over the server; each browser profile that opens the address is another driver; Ctrl-C ends it
    npm run reference -- --check      two profiles: one shares a lap, the other sees it, likes it and answers, and loses it when it is closed
    npm run contract -- --target reference

- **The rules are not written twice.** The server runs `localApi.ts` itself, over a store of its own (`store.ts`, `files.ts`) and for the reader who asks
  (`reader.ts`). So it shows what lies *between* a page and a server; it is no second opinion on the rules, and a defect of `localApi.ts` is one here too.
- **The client** (`httpApi.ts`) is put in place of `src/social/api.ts` by the build of `run.mjs` alone. Nothing under `src/` names it, and `npm run size`
  fails when any of it is in `dist/`. It asks its page's own origin and has no address to set.
- **The wire** (`wire.ts`) is the one the target `local-over-json` sends every call through without a network.
- **What it refuses**: every Host but `127.0.0.1:<port>`, every Origin but its own, every request a browser marks as another site's. It listens on no other
  address, and has no option to.

What the contract's suite says of it: of 62 cases 48 run and hold, 14 are skips. Twelve of these are of this browser's own stores (what older builds wrote, the
best times, the recordings), one of the laps the first version wrote, and one is of the sample alone (6 below).

### What the exercise showed

**Missing in the contract**

1. *Who a newcomer is.* The suite and the pages begin with somebody signed in: `me()` is a user, who may like and share before giving a name. A server has to make an
   account for whoever asks first, also for one who only looks. The reference does. The pages know a driver without a name by the handle `you`
   (`ShareSheet`, `SaveFile`, `cards/facts.ts`), which only one can have: the second is `you_2`, and is never asked for a name.
2. *The same driver in a second browser.* There is no call for it. `signIn` with the handle one has is `taken`.
3. *What goes, told to others.* `tellGone` is a page's function, not a part of `SocialApi`, so nothing says how a server's word reaches it. The reference keeps for each open
   page which laps it could see, looks again after every change, and sends the ids that are missing, with no word of whose doing it was. A write's own answer carries them too, or
   the page would show the lap until the stream came. That is one more look per open page and change. The stream takes one of the six connections a browser has to
   a server over HTTP/1.1: with six tabs open nothing else gets through.
4. *When a clip's page is gone.* Here: 15 minutes without a word, or a restart of the server. The contract has no sign of life while a clip is being made, so a longer one would fail.
5. *A server's check of a file.* `checkClip` and `checkPoster` play the video and decode the picture. The reference reads the index of the MP4 and the ends of the JPEG: a file
   whose pictures are damaged passes. `share` and `setMedia` do not ask even that much, here or in `localApi`; only `importPost` does.

**Ambiguous**

6. *A lap that answers mine goes with mine* (case "a lap answered and deleted") holds for the invented drivers alone. Another person's lap is theirs and stays, so it is a skip where
   nobody is invented (`Target.answersGo`).
7. *An argument left out.* JSON has no `undefined`; as `null` it is another question (`comment(id, text, undefined, key)` is refused for its place). The wire sends arguments by their place.
8. *Signing in again.* What stays of the profile is not said: `localApi` starts from an empty one, the reference keeps what was not given.
9. *A copy out of a file* is the reader's alone, but over HTTP it is uploaded, with somebody else's video. "In the page" and "in an upload" (above) are different promises.
10. *Nowhere in storage.* A database leaves deleted words in its file until the place is used again; the reference has SQLite overwrite them (`secure_delete`). Copies and logs are not thought of.
11. *Whose clock.* "The last 30 days", the state of a challenge and an Undo's minute are counted by the page's clock in one place and by the answering one's in another.

**Costly**

12. *Every answer reads the whole store.* That is `localApi`'s way (`state()`), not the contract's, but the contract invites it: honours, `toRecordS` and the counts are on every lap of every list,
    and each depends on all other laps. Median of 15 on a busy Mac: `me()` 2.3 ms and a page of the feed 3.6 ms on the sample; with 300 laps shared, 14 and 17 ms. A real server has to
    keep these figures, and change them with each write.
13. *Bytes and trips.* Home: 4 requests, 65 KB of JSON, not compressed. A lap's page: 13 requests, 76 KB (one more since WEB-178: its driver, for Follow), `post` and `telemetry` asked for twice each. The first request of a page has to end before any
    other begins, or each would be a newcomer of its own.
14. *A clip is kept twice*: `clips.ts` writes it into the author's browser and then sends it. The copy goes with the clean-up an hour later at the earliest. It is sent whole and held in the server's memory.
15. *The words.* "Shared on this browser", "sharing is local" and about twenty other lines in the pages are untrue over a server. They are not behind the interface.

Not tried: a slow or lost connection in the pages, many readers at once, two servers over one store, the installed app without a network, Safari.

## The backend (SRV-13)

`server/` (what it is: [BACKEND-PLAN.md](../../../docs/BACKEND-PLAN.md)) is held to the same suite: `npm run contract -- --target server`, after `npm install` in `server/`. Each case has a server of its own on 127.0.0.1,
over a store seeded with the sample's drivers, their laps and comments, two clubs and four challenges (`server/scripts/seed.ts`), asked by the online build's own client (`web/online/api.ts`). The hooks are in `server/scripts/contract.ts`, which
no deploy takes. Without `--target` it is not run.

Where it differs on purpose:

- *Nobody is invented*: no driver answers, likes or shares by themselves, and nothing it says is marked `sample`.
- *A lap out of a file needs somebody signed in* (`importPost`: `signed-out`), as the copy is kept on the server and has to be someone's. Signed out it is `not-found`.
- *Whom a file names is not a person here*: the name stands on the copy, for its keeper alone, and has no page, cannot be found, followed, muted, blocked or reported, and its handle is not kept from anybody. Every answer marks them (SRV-20, `filedOf` in `server/src/dress.ts`): `byFile`, an id that begins with `f:` and a handle with `~`, which no account's can. Whoever signs up under the handle in the file is somebody else, and the copy and all that is about it stay as they were, its keeper's. The pages show the name without a link, with "From a file" beside it (`web/online/instead.mjs`).
- *A video is looked into*: `setMedia` takes an MP4 in H.264 with the size and length it says, and a real JPEG, and nothing else. What such a file says of where, when or on what it was made is blanked in place: it is as long as it was, not the same byte for byte.
- *The page sends a video behind itself* (`web/online/send.ts`): its `setMedia` is settled once the file is written down in the browser. The suite asks the server's.
- *A clock ends with its lap*: the last sample of `trace` and `telemetry` is the lap time, to the millisecond.
- *A report of a lap has its caption* (`text`), as it was then: staff read it.
- *Deleted words* cannot be brought back after `UNDO_S`, and leave the store with the next clean-up, which is every quarter of an hour.
- *Lists have an end*: leaderboards, `clubs`, the members of a club and finished challenges are cut at a number where the page asks for all.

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
11. Who may run or moderate a club: who may name it, close it, let people in or put them out; who may make a challenge, who settles one, and
    whether there may be anything to win. Today its maker names it and closes it (WEB-173.1), and in everything else is a member like any other (WEB-126.1).
