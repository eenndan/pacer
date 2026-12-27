# A lap as a file: `.pacerlap` (WEB-115)

One shared lap, or one shared session, in one file: a person saves it from the lap's page and sends it however they
like, and a friend drops it on their own Pacer. No server takes part. The code: `lapFile.ts` (its own lazy
chunk) reads and writes, `friends/SendFriend.tsx` is the sheet that makes one, `openFile.ts` (in the navigation's chunk) takes the drop.
Version 1.5 (a sender who is no driver of it, WEB-287; 1.4: what the lap was driven with, WEB-283; 1.3: a talk and its sound, WEB-252), 2026-12-24.

## The bytes

Little endian. No compression: the text is some 50 KB beside a clip that is compressed already.

| at | bytes | |
|---|---|---|
| 0 | 8 | `PACERLAP`, ASCII |
| 8 | 2 | major version, 1. A reader refuses a greater one |
| 10 | 2 | minor version, 4. A reader ignores it: what it adds can be passed over |
| 12 | 4 | N, the length of the text; at most 1 MiB |
| 16 | N | the text: one JSON object, UTF-8 |
| 16 + N | | the parts, one after the other in the order the text lists them, nothing between or after |
| end − 32 | 32 | the seal |

**The seal** is the SHA-256 of a list: the SHA-256 of each 1 MiB block of everything before the seal, 32 bytes each, in order; the
last block is what is left. So a file of any size is checked with 1 MiB of it in memory (WebCrypto has no running hash).
It finds damage, a cut or a flipped bit. It is **not a signature**: anybody can write a file with a right seal and
anybody's name in it, and nothing here says otherwise.

**The text**: `{ "format": "pacerlap", "lap": { … }, "letter"?: { … }, "parts": [{ "name", "type", "bytes" }] }`. At most 16 parts; a name is 1 to 32
of `a-z 0-9 -` and is only ever compared, never used as a path. Five names are known: `poster` (JPEG, at most 4 MB) and `clip`
(MP4) of the lap, `poster-1` and `clip-1` of the first of the letter's `others` (1.2), `talk` (1.3: MP4, WebM or Ogg, at most 2 MB). A part of another name is passed over, and so is any field not listed here. Whole file: at most 512 MB.

**Why not a ZIP**: a browser can neither read nor write one without a library, and a ZIP brings names that are paths, sizes said twice and
compression bombs. Here a `Blob` of the parts on disk is the file: written and hashed without holding a clip in memory.

## The lap

`SharedLap` in [contracts.ts](../../src/social/contracts.ts): what `exportPost` answers and `importPost` takes. Metres, seconds, m/s, epoch
milliseconds.

| field | | held to |
|---|---|---|
| `author` | `handle`, `name`, `avatarSeed` | handle: 2 to 20 of `a-z 0-9 _`; name: 1 to 60 characters (40 until 2026-12-27: a page from before refuses a longer one) |
| `track` | `name`, `country`, `lengthM`, `outline` | name: 1 to 60; outline: 2 to 1001 points, metres about its own middle |
| `lapTimeS`, `sharedAt` | the lap time; when it was *shared* | whole milliseconds, under a day; after 2020 |
| `vehicleClass`, `conditions`, `visibility` | | one of the contract's own |
| `caption` | | at most 280 characters |
| `trace` | `t`, `speed`, `x`, `y`, `lengthM`, `minSpeed`, `maxSpeed` | 2 to 1001 samples, columns of one length, `t` from 0 up to the lap time |
| `telemetry`? | the same columns in full, and `g`? (`across`, `along`, `source`) | at most 4001 samples; at the trace's samples it is the trace |
| `sectorsS` | the thirds | for other readers: worked out again from `trace` here |
| `session`? | `bestN`, `laps` of `n`, `timeS`, `sectorsS`?, `off`? | at most 500 laps; lap `bestN` has the lap's own time |
| `setup`? (1.4) | `kartType`?, `tyres`? (`n`, `of`), `weightKg`? | `kartType`: Four-stroke, Two-stroke, Gearbox or Electric; `n`: whole, 0 to 9999, `of`: sessions or laps; the weight of kart and driver: 40 to 3000. Another word for a kart or a unit is a newer version's, and that part is passed over; any other wrong thing refuses the file |
| `clip`? | `bytes`, `width`, `height`, `durationS`, `fps`?, `t` | there exactly when the part is; `t` has one time per sample of `trace` |

**Not in it**, as in any shared lap (WEB-98.8, WEB-100.4): latitude or longitude, the recording's file name, when it was recorded,
the camera, the post's id, its likes and comments. The edge case `lapfile-privacy` looks for them in the bytes. What
that does not promise is in [BACKEND.md](BACKEND.md), "What a post contains": the outline can be recognised, the track's name says what
the user typed, and the video shows what the camera saw. A session's lap order is in it, no time of day. The clip's own
clock, which says when the clip was made, is set to 0 in the file (WEB-235). The corners are not in it either: they come from the outline on every reader. Nor is where the sender's browser had two laps
by their films (SRV-62, SRV-64): it is that browser's word on one pair of films, a file may hold two laps and one film, and whoever gets both films has their own browser read them.
The weight is in it only when its switch on the sheet was turned on, which it never is by itself; whom its driver shows it to is never in it, and a friend's weight is not handed on (WEB-283).

## The letter (1.1 to 1.5)

What one friend tells another beside the lap. All of it is optional; a reader of 1.0 passes over it. Code: `friends/letter.ts`.

| field | | held to |
|---|---|---|
| `note` | | at most 500 characters |
| `drivenOn`? | `2026-12-20` | a real day; written only when its box is ticked |
| `answers`? | the id of the lap this one answers | the form of an id out of a file |
| `from`? (1.5) | `handle`, `name`, `avatarSeed` of who sends it, written only where that is not the lap's driver: a coach, with two friends' laps | held as a lap's `author`. The page says it is from them. With it every lap of `others` is taken in as in a file of its own: a file that claims a driver's lap could do so before, one lap at a time. An older reader passes over it and shows the first lap as sent by its driver |
| `others` | further `SharedLap`s: the lap it was compared with, its sender's own; or a lap the reader sent, going back. Anybody else's is passed over, unless that lap is here already (WEB-235) | at most 3, each checked as the lap is; no `clip` in them |
| `clip`? (1.2) | the figures of `clip-1`, the video of the first of `others`, as the lap's own `clip` | there exactly when the part is; checked as the lap's own, before anything is kept. Written for the sender's own second lap alone, and kept only for that: another driver's lap never takes a video from somebody else |
| `analysis`? | `title`, `text`, `a`, `b` (which laps of the file), `notes` with drawings | title 80, text 280; places on the lap; drawings as `analyses` checks them |
| `analysis.talk`? (1.3) | what was done with the player during a talk, `ms` long: `first`, `events`, `ink`, `words`, `sound`? (`talk/clock.ts`) | at most a minute and 900 events; every field in its range or the file is refused (`readTalk`). `sound` is there exactly when the part is |
| `exchange`? (1.5) | what was said before: "The exchange" below | `friends/exchange.ts` |

`sharedAt` is the day of sending (UTC midnight), not the minute. A sample driver's lap is never put in a file; a lap another friend sent only where
the user turns that on.

### The exchange (1.5)

There is no server: the conversation is the file. A reply carries what was said so far, and the one it goes to answers with one more file.

| field | | held to |
|---|---|---|
| `id` | `x-` and 32 hex digits: the talk. It stays from file to file | the form |
| `turn` | `t-` and 32 hex digits: what this file itself says, in the letter's own `note` and `analysis`, so that an older reader shows it | the form; not one of `turns` |
| `people` | who is in it, as `from`: who sends the file, whoever spoke in `turns`, whom the file is for, and the driver of the other lap where that lap is in it. Nobody else (WEB-298) | at most 8 |
| `turns` | what was said before, the oldest first: `id`, `by` (a place in `people`), `at` (the day), `note`, `lap`? (a place in the file), `analysis`? (as the letter's), `voice`? (1 to 3: its sound is the part `talk-1` to `talk-3`), `more`? | at most 12; a sound exactly where its part is |

- **Bounded.** The turns take at most 240 kB of the text, less where the laps take more: the oldest talks and drawings go first, then the oldest turns. The newest three
  voices go along. At most four laps in all: a turn whose laps have no room is there in words.
- **A newer app's fields** of a turn are kept as text in `more` (at most 2000 characters), never shown or run, and handed on with it.
- **Nobody rewrites.** A turn that is here already is never said anew by a file. One in the reader's own name that this browser did not send is shown under that name, not as "You".
- **Whose words travel.** The turns go along by themselves only when everybody the file is for is in the talk already. Otherwise the sheet lists them and
  the sender turns them on; the file then begins a talk of its own, under a new `id`.
- **Blocked.** What somebody the reader blocked said is neither shown nor handed on, and they are not among `people` (WEB-298). It is kept, and is there again once
  they are unblocked.
- A file with no `exchange` is a first turn; its names are made of the lap's id and what is said with it.

Opened, a file with turns, with `from`, or with an `analysis` (WEB-345), lands on `#/talk/<id>`: turn by turn, then "Your turn". Kept in `friend-talks` (`friends/talks.ts`).

**Opened**, any other file lands in the Compare studio: the lap against the reader's own best there, shared or not. Files of several friends of one track
opened together land on that track's board (`#/friends/<track>`). The letter is kept beside the lap and goes with it.

## Reading one

A file is a stranger's word. In this order, and the first thing wrong is one line on the page, with nothing kept:

1. Its first 16 bytes, its version, its size; the text's length against the limit and the file; the parts against the file's end; the seal.
2. Every field, held to the table above and copied **by name**: what is not named is not kept. Text goes through `plainText`
   (`outside.ts`, WEB-152): it loses what cannot be seen (zero-width characters, tags, soft hyphens; not the joiners of an emoji or of a Persian
   or Hindi word), what turns the direction of the text around it, half characters, and every mark after the fourth on one letter; a line break
   is a space. A name of which nothing is left is refused. A line, or a track's outline, may be at most three times as long as its lap, and 1 km. A field with an HTML tag in it is refused; text is only ever shown
   as text, so this is a second lock. (`a < b` and `<3` are fine. A caption with a tag is refused on saving, too.)
   The lap's line has to run on its track, its way round, and its speeds have to be of its times, in every eighth of the lap (WEB-235). `writeLapFile` holds
   a lap to the same, so that no file is made that its reader refuses.
3. The clip: an MP4 with a picture, at most a sound, and no other track (a GoPro original has its GPS in one); of the size and length
   it says; and its first frame has to decode. The poster has to be a JPEG that says it is at most 2048 points
   each way, which is read before it is decoded, and then has to decode.
   The sound of a talk: its first bytes say its kind, and it is one track of AAC or Opus no longer than 62 s. Its packets are written into a new file,
   so nothing else that came in the old one is kept.
4. Only then the files, and last the records, in one transaction. If that fails, the files are deleted.

What becomes of it:

- **The lap** has an id made of its own time, date and line. The same file twice is one lap, and so is the same lap sent on two days (same friend, time and line); a file with the clip adds it to a lap that came
  without. One's own lap, sent back, is the one that is here. The very lap under another driver's name is refused:
  neither a note nor a video goes to a driver who did not send it (WEB-235). `source: 'file'` marks it, and its page says "From a file".
- **The driver** is somebody here from then on: with a page, in search, to follow, for as long as one of their laps is here. The same handle and
  name are the same friend. Another person's handle gets a number (`anna_2`), so a file can never speak for, or change, who is here. Whoever is called "You", the
  name of a profile nobody has filled in and of the reader on every page, becomes "A friend".
- **The track** is found by shape: length within 3 %, and outlines from the same line within 10 m + 0.3 % of the length (root mean square). The name
  only decides between two alike. No such track: a new one, with a number if its name is taken by another circuit.
- **Who may see it**: the reader who opened it, alone. A file always says `private`: the author's own choice stays with the author.
- **It ranks nowhere** (WEB-111.14): no leaderboard, record or honour, not the best of everyone, regulars or head to head. It can be compared with any lap.
- Deleting it takes the clip, the poster, the telemetry and, with the last lap, the driver. A track that came with it stays, as one does after one's own lap.

## Changing the format

Add a field or a part: the minor version goes up, and readers of 1.0 pass over it. Change what is there: the major version, and they say "a newer
version of Pacer made it". `readPacerlap` and `pacerlap` in `scripts/edge-cases.mjs` are a second implementation, written from
this page; keep the three in step. `npm run check -- friends` writes hostile letters and containers and holds the reader to this page.
