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

## With many people (SRV-17)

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
