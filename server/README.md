# The server

What it is and why: [docs/BACKEND-PLAN.md](../docs/BACKEND-PLAN.md). It runs on this machine alone.

- `npm install`, `npm run dev` → http://localhost:8787 (the page, its API, its files). Two seconds where nothing changed since the last time; else the page is built first, some twenty. `-- --fresh` starts over, `-- --no-build` keeps the page as built, `-- --port 8791 --state <folder>` a second one beside it, `-- --no-seed` nobody and nothing there: what the first person sees (`web/scripts/online/first.mjs` walks it).
- What `web/online/instead.mjs` puts into the pages is in no type check but `node online/typecheck.mjs`, in web/.
- The clean-up (`src/cron.ts`) comes a minute after `npm run dev` and then every quarter of an hour, as long as it runs; not on a state named by `--state`, which is for trying things.
- `npm run typecheck`. `npm run try` asks a running server (`PACER_SERVER=http://127.0.0.1:8791`): each part's `scripts/try/<part>.mjs`, and which questions nobody answers yet. `npm run try -- --part 1/2` is the first of two halves, as GitHub runs them.
  Staff's checks need somebody who is staff, which is made on the disk alone: `try` finds the state by the server's port (`PACER_STATE=<folder>` where it cannot). The same store takes a handful of runs an hour, then the limits answer: `--fresh`.
- Staff: `node scripts/staff.mjs <handle> [--off] [--state <folder>]`, never over the network.
- A copy of the state, database and files, while the server is stopped: `node scripts/keep.mjs save <folder>`, `restore <folder> [--over]`. It has everybody's e-mails and messages in it.
- `npm run recover` proves that such a copy comes back (three minutes, a store and a server of its own): many people and films lost and restored, the server struck down in the
  middle of an upload, a deletion and a migration, and a database and files of two different days.
- `npm run older -- <commit>` proves that a folder of an older version goes through every migration since with nothing lost (a minute and a half): run it with the commit the running server is at.
- `npm run update` after a `git pull`: a folder in use brought to this version. A copy first, the update on a second copy, which is held against the first and opened, and only then the folder itself; `npm run update -- back` undoes it, version
  and all ([DEPLOY.md](../docs/DEPLOY.md), section 7). `node scripts/update_try.mjs <older commit>` proves both, with updates that go wrong (six minutes); `node ../web/scripts/online/updates.mjs <older commit>` with a browser that had the old app open, `updates-lap.mjs` with four drivers in the middle of posting a lap.
- `node scripts/first_try.mjs <folder>` (six minutes): the first run as DEPLOY.md has it, in a folder with a space and an umlaut in its name, an update and the way back. On a real Mac, with Node by Homebrew and by its installer: `.github/workflows/mac.yml`.
- `npm run new -- [<days> | --since <commit>] [--all]`: what is new in the app, by day, a line each, out of `changes/`; `npm run update` prints ten of what came since. The first line under "Added" of a fragment is the one that is shown.
- `npm run release -- new <name> | form <name> | check <name> | ready <name> | look <https://address>`: the settings of a release out of a sheet in `.release/`, tried here as they would be sent; and a server that is out there, looked at as a stranger would. It deploys nothing. `form` is the sheet as a page to fill in, on this machine alone; `ready` says of all that is the owner's "ready", or "not, for ...". What is asked, and every number of OWNER-CHOICES.md, is in `scripts/sheet.mjs`.
- `node scripts/opening.mjs [--no-build] [--keep] [--shots <folder>]`: the day the owner opens, by the commands of docs/DEPLOY.md as they stand there, to a stranger's first lap; `npx wrangler` and `rclone` are a stand-in (`scripts/cloudflare.mjs`), and Chrome reaches no other address. It wants everything in a commit.
- `npm run away -- <export.sql> [--files <folder>] --state <new folder>`: a backup taken off Cloudflare, read back here and held against itself.
- `npm run trouble` (four to five minutes): what goes wrong after opening, made to happen: a backup read back with what people did since, no clean-up for three days, a store nearly full and full, half of the migrations.
- `npm run sweep`: a small server whose database and files are not of one another: nothing is deleted (`src/sweep.ts`); a server of its own too.
- `npm run films`: what becomes of films nobody looks at (`src/domains/laps/films.ts`), on a server of its own where it is set; it is off otherwise (docs/DEPLOY.md, section 5).
- How it is doing: `#/staff?health`, for staff alone: errors by kind and question, slow questions, storage, videos on their way, the clean-up, the last backup. The figures are
  counts in our own tables (`src/health.ts`), kept 14 days; neither they nor the log have a person, an address or a file's name in them (`src/log.ts`).
- Outside this machine it answers 503 to everything until the conditions of a release are there (`src/ready.ts`); `npm run conditions` tries each, with a server of its own; `npm run texts` tries signing in where the terms, the privacy text and a least age are set.
- What a real release would take, which nobody has decided on: [docs/DEPLOY.md](../docs/DEPLOY.md).
- As somebody, without a mail: `POST /api/more/account/local` with a handle, on localhost and with `STAGE` "local" only. `scripts/client.mjs` does it.
- A method: write it in its domain's file under its name in `src/methods.ts`; `(c, ...args)` with the page's arguments. A table more: a new file in `migrations/`, never a change to an old one.
- What a full store costs: `node scripts/many.mjs` (20,000 laps in `.many`), then the server on it and `node scripts/many.mjs --time`.
  `--town` makes 5,000 people and 50,000 laps (700 MB); `PACER_SERVER=... node scripts/cost.mjs` says what each question reads, `crowd.mjs 250` asks many at once. Not on a state you want to keep.
  `--city` makes 20,000 people and 200,000 laps (1.5 GB); `writes.mjs` says what each change costs, `cost.mjs --sweep` what the clean-up reads, and with `--plans` either one names the tables gone through whole.
  `sunday.mjs` lets 200 people have the evenings that browsers had (`web/scripts/online/spent.mjs`), `raceday.mjs` has sixty at a track and two who type, `month.mjs` says what a month comes to at Cloudflare's prices (`--clips`: what each way of keeping films would save).
  `same.mjs` asks two servers, the old code and the new on copies of one store, some thousand laps and what the pages ask, as each kind of reader, and says where an answer differs by a letter.
