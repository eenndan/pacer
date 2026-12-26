# The backend: the plan (SRV, 2026-12-25)

The user asked for a real backend, built locally, by the CTO's decisions. **Local only**: no deploy, no account, no cost, until the owner says so.
What a server owes the pages, method by method, is [web/docs/social/BACKEND.md](../web/docs/social/BACKEND.md); this says how it is built and by whom.

## What it is

- `server/`: one Cloudflare Worker in TypeScript. D1 (SQLite) has the records, R2 the clips, first frames and voices, a Durable Object a person tells open
  pages what changed, a cron cleans up and settles what falls due. All four run on this Mac inside `wrangler dev`, without an account.
- One origin: the Worker hands out the page and answers `/api/*` and `/media/*`, so the page's strict policy (own origin only) stands.
- `web/online/`: what the page puts in place of its local store. `node online/build.mjs` makes `dist-online/`. **`npm run build` is untouched**: the app that
  keeps everything on the machine stays the default, and the two are built from one source.
- Not `cf`, which Cloudflare now recommends for new projects: it needs a bundler plugin for a Worker beside a page that is already built, and its docs do not
  say how. Wrangler does both; `cf migrate` stays open.

Start it: `cd server && npm install && npm run dev`, then http://localhost:8787. `npm run dev -- --fresh` starts over. Mail is not sent: the code is on the screen.

## Rules of the code

1. SQL only through `sql` (`src/sql.ts`), every value bound. What belongs together is one `c.batch`.
2. Who may see a lap or a person is decided in `src/see.ts` and nowhere else; laps and people are answered through `src/dress.ts`.
3. An argument is a stranger's: checked by shape, length and range before anything is written, with the page's own rules (`web/src/social/checks.ts`, ...).
4. Facts are recomputed here, never believed: thirds, clock grade, times, counts, honours.
5. What happens to somebody is `say()` in the batch that does it (`src/news.ts`); open pages hear by `tell()` (`src/live.ts`): names and ids, never contents.
6. A refusal is a `SocialError` with one line fit to be shown. A thing the reader may not see is `not-found`, never `forbidden`.
7. Secrets are random and stored as hashes. Logs name the question, never what was in it.

## The parts

| part | files | what |
|---|---|---|
| SRV-1 | the core | schema, wire, session, visibility, laps and people, media, live, cron, client, build, seed |
| SRV-2 | `domains/account.ts`, `web/online/signin*` | e-mail code, passkeys, sign-in screens, sessions, privacy, taking everything out, closing the account |
| SRV-3 | `domains/laps.ts`, `domains/sounds.ts` | sharing, video, editing, visibility, lap files, deleting |
| SRV-4 | `domains/feeds.ts` | Home, search, Explore, likes, the shelf |
| SRV-5 | `domains/tracks.ts` | tracks, records, leaderboards, goals, progress, learning |
| SRV-6 | `domains/people.ts` | follow, block, mute, rivals, reports, comments, lessons, staff |
| SRV-7 | `domains/groups.ts` | clubs, challenges |
| SRV-8 | `domains/study.ts` | comparisons, collections, reviews, the puzzle |
| SRV-9 | `domains/talk.ts` | messages, places and reactions, stories, duels |
| SRV-10 | `domains/activity.ts`, `domains/circle.ts`, `web/online/{reader,store}.ts` | Activity, unread, the page's reader, its records on every device |
| SRV-11 | `web/online/`, wording in `web/src` | what the online app says and hides, bringing local laps along, being offline |
| SRV-14 | `server/scripts/{staff,keep}.mjs`, `web/online/staff*`, CI | staff's page, copies of the state, the job `server`, [DEPLOY.md](DEPLOY.md) |
| SRV-17 | `server/scripts/{many,cost,crowd}.mjs`, `web/online/gather.ts` | what a full store costs, below |
| SRV-12 | everything | two people in two browsers, the contract suite, security review, what a deploy would take |
| SRV-18 | `web/online/{home,swap,mine,whose}.ts`, `src/follows.ts` | what only a browser has: each person's own, backed up as a file; settings and drafts that follow the account |
| SRV-44 | `src/{health,sweep}.ts`, `domains/laps/films.ts`, `server/scripts/{recover,films}.mjs`, `web/online/{small,fit,less}.*` | how the server is, lost files, a restore proved, films in two sizes and those nobody looks at: [DEPLOY.md](DEPLOY.md), sections 5 and 7 |
| SRV-46 | `domains/talk/days.ts`, `web/src/days/`, `web/src/community/api/days.ts` | a day: everybody's laps of one track on one date, below |

## What stays in the browser, and what follows the account (SRV-18)

**This device only, by rule.** It says where somebody drove or what their files are called, or it is too large. It is never sent; the file of "Back up" takes the first four.

| what | where |
|---|---|
| Recordings: names, laps, timing lines, marks, session records (setup, tyres, notes); their computed telemetry (not in a backup: opening the file reads it again) | IndexedDB `pacer@<id>` |
| Best times, saved tracks, corners in focus | the same |
| Laps of the app before the server that are not brought yet, with telemetry and clips | the same, or `pacer` while they are nobody's; OPFS `clips/` |
| Settings, also those below | localStorage |
| Marks on videos without telemetry, line-ups of two pictures, Compare's recent ones, panel sizes | localStorage; the marks, line-ups and panel sizes are in the file |
| A talk or a video not sent yet, the last answers for when there is no line, recent searches | IndexedDB; for a day, or until it is sent |
| Finished exports | the disk, where the person put them; nothing is kept of them |

**Follows the account** (`server/src/follows.ts` names every field and its shape; anything else is refused): a collection a kind in `kept`, a record a field `{ id, ver, v }`,
so the later word wins for each field by itself. It is live to open pages, in "Take everything out" (`records`), and gone with the account.
A page says whose records it sends or asks for, and the server refuses once another person has signed in at that browser: what was on its way waits for its owner.

| kind | fields |
|---|---|
| `my-look` | units, colours, theme, where a debrief lands, columns, chart and player choices, export choices. Units, colours and theme change on an open page; the rest when it is next opened |
| `my-marks` | since when Home is new, the greeting seen. What was read in messages, stories and Activity was the server's already |
| `my-drafts`, `my-reviews` | a message, a comparison's words and notes, a review not sent yet; 60 KB each, no field that is not known |

**Two people at one browser.** The database goes by the person's id; localStorage is turned over when somebody else signs in (`swap.js`, also the first script of the page).
What was opened while nobody was signed in goes to the first who signs in; laps from before the server to whoever first brings one. Signing out deletes nothing.
Closing the account deletes what that browser has of it, and says so before; another device keeps its copy, which nobody can open there any more.

A backup says whose it is. Somebody else's is asked about, a restore posts nothing, and laps in it that were brought already are not offered again.

## With many people (SRV-17)

SRV-70 went on from here with 20,000 people and 200,000 laps: [what it found, and what gives way next](research/many-drivers.md). What follows is as it was before that.

Measured on one Mac, on 5,000 invented people, 50,000 laps, 510 tracks and 200,000 follows, likes and comments, as a driver who has been to sixty tracks: more than most. The answers are the same as before.

| a question, rows read | before | after | | a page, requests / rows read | before | after |
|---|---|---|---|---|---|---|
| all records | 544,980 | 273,562 | | Home | 427 / 630,000 | 52 / 254,000 |
| all tracks | 164,418 | 42,210 | | Tracks | 672 | 16 / 62,000 |
| Explore | 98,056 | 83,557 | | Records | 704 / 900,000 | 18 / 334,000 |
| Following, first page | 28,397 | 876 | | Clubs | 306 | 17 / 74,000 |
| clubs | 33,440 | 3,848 | | Profile, Me, Compare | refused at 1,200 | 35, 24, 39 |

300 requests at once (`crowd.mjs`): none failed, none lost, none counted twice; half were answered within 1.6 to 5.9 s, sharing laps being the slowest.

Against Cloudflare's limits (read 2026-12-25): the most statements a question makes is 28, of 1,000 (free) or 10,000 (paid). The free plan's 5 million rows a day are about 20 openings of
Home by such a driver, so it is a plan for trying. On the paid one a million rows are $0.001.

What gives way next, in this order:

1. **One database answers one question at a time.** All records take it about 90 ms, so about ten of them a second and nothing else. Keep that answer for a minute, or its laps in a table.
2. **Size of answers.** Tracks, records and a whole leaderboard are 2.6 to 3.5 MB, nearly all of it traces, and a Worker of the free plan has 10 ms of CPU. Send ids and fetch lines as cards come near.
3. **10 GB a database**: about 7 KB a lap with everything around it, two thirds of it `lap_data`, so about 1.4 million laps. Traces in R2 would make it about three times as many.
4. Challenges rank every lap of each running challenge (87,212 rows).

## A day (SRV-46)

Five people drove one track on one day and everybody has a film. A **day** puts their laps on one page. It is made of what is there: laps, corner times, Compare, the lesson, Activity.
It stands beside clubs (people who stay together) and challenges (a race with rules): nobody joins anything first, and it has no winner.

**Found** (`#/day/<track>~<midnight, ms>`, and `~<minutes>` for a day of 23 or 25 hours). The reader has a lap there, and so has somebody they follow who follows them back. It is worked out when asked, by the reader's own calendar, from laps that
the reader may see anyway. Nothing is kept and nobody is told. The date is that of sharing, or of driving where the lap's driver said so (SRV-64).

**Made** (`#/day/dy-…`). One press on a found day, or on a day with the reader's own lap alone. Only the maker is in it. Others come in by **their own yes** and no other way:

- *Asked* by somebody in it, who follows them and is followed back. They hear of it once in Activity; after a no they are not asked again.
- *By a link* (`?k=`, 144 random bits, kept as a hash, 30 days). It is worth nothing once whoever made it leaves, is blocked by the reader or closes the account.

| who asks for the page | what they get |
|---|---|
| in it | everybody in it but whom a block parts; of the laps, those they may see anyway |
| asked, or with the link | track, date, who asked, and of the people in it those whose laps there they may see anyway; whether there are more is said, not how many |
| anybody else | not found |

- **Which laps**: of the people in it, at the track, with the day's date where their driver gave one (`laps.drove_on`, a date without a time, by a switch in the share sheet that is off at first; told to nobody but that driver, who can take it back), else shared from midnight to midnight by the maker's clock: 25 hours, or 23, where the clocks are changed, which the page says, as the server knows no calendar. A lap shared later is put in by its driver, up to 30 days after, and any of one's own can be taken out.
  Being in a day opens no lap: a private one stays its driver's, one for followers its followers'. Before the yes the page says that the others will see that you were there.
- **What is kept**: who said yes, laps put in or taken out, words, links. No time, place or corner: a lap deleted, closed or hidden and an account closed are out of the day at once, also on the open pages of who is in it. A day nobody is in is gone.
- **The page**: who was there; the best of each in a class and weather, *level* where the clocks cannot tell (SRV-34); the quickest four in one film; the best of each corner and who has it;
  "Ben gains 0.30 s on you in C3", which opens the lesson there; what was said. With more than 12 drivers the corners are those of the quickest 12 and the reader, and it says so until all are asked for.
- **The end**: 48 hours after midnight the day is over. Everybody in it hears that once, and the page begins with the recap: a picture to keep or share, with public laps and the reader's own only.
  Facts, no scores, no forecast, no praise (refused §16, §30, §31).
- **The way there** (SRV-49, `dayNear`, `days/Line.tsx`): one quiet line, of the reader's own days alone, asked when a page opens and never sent. On **Home** the one that is running: asked to, in it, or
  found with others; it can be put aside, which only that browser keeps. On **a lap** the day that has it, for its driver and for whoever is in the day or found it; at **a track** the last one there;
  **under a lap just posted** who drove there that day too, and Home does not say it twice. A lap shared after a day its driver is in without one says that it could be put in: it goes in by their hand (SRV-46.3).
  Whoever opens a link without an account sees who asks, where and when, the public laps, and one button.
- **Alone** the page asks for others: whom to ask, and the link. **With two** it is a duel's table without a winner's cup: both laps, corner by corner. **With 50 people and 500 laps** it is a fixed number of
  questions, and traces go out for the best laps alone.
- **In the app that stays on this machine** the days of the sample drivers are found and made the same way. They answer when asked; there is no link, as nobody else could open it.
