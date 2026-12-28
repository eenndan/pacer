# What a real release of the online app would take

**Nothing here is deployed, and nobody has carried out any of this.** There is no account, no domain, no cost and no real user: the server runs on one Mac
([server/README.md](../server/README.md)). Whether that ever changes, and when, is the owner's decision alone. This is a checklist to decide with.

Prices and limits were read on developers.cloudflare.com on **2026-12-25** and change; read them again before deciding. What is marked *estimate* is ours.
The legal points say what has to be settled, not how: that takes somebody who is qualified for the country concerned.

## 0. Conditions of a release

These hold by themselves (`server/src/ready.ts`). Outside a developer's machine the Worker answers **503 to everything**, the page and its files too, with one plain
line, until all of them are there; its cron rests as well. Which one is missing stands in its log alone. `server/scripts/conditions.mjs` starts the server without each
and sees it refuse, then with all and sees it answer (in CI too).

| condition | what is looked at | what it cannot see |
|---|---|---|
| a mail sender | the binding `EMAIL` (`send_email`) and the address `MAIL_FROM` | whether the domain is taken up, and mails arrive |
| the secret | `CODE_KEY`, 32 characters or more, by `wrangler secret put CODE_KEY`. The six digits are hashed with it, so that a copy of the database alone does not give them away. So are the addresses of closed accounts that were shut out: with another key they are forgotten, and may sign up again | whether it is random, and whether somebody wrote it into `vars` or the repo, which is public |
| terms and privacy text | `TERMS_URL` and `PRIVACY_URL`, https addresses | what is written there |
| which wording that is | `TEXTS_VERSION`, any short name | that it was changed with the texts, or with the least age: that is what asks everybody again |
| Turnstile whole or not at all | `TURNSTILE_SITE_KEY` with the secret `TURNSTILE_SECRET`, and no `TURNSTILE_AT` | whether the two belong together |
| a least age | `LEAST_AGE`, 13 to 21 | what is right in a country, and whether somebody's tick is true |
| no sample drivers | no row with `sample = 1` among drivers, tracks, clubs and challenges | invented people somebody made by hand |
| no local shortcut | `STAGE` "local" at any address but localhost or 127.0.0.1 is a refusal too. `account/local` and `outbox` ask for both by themselves | |

**There is no way yet to let only invited people in**: whoever has the address can make an account ([OWNER-CHOICES.md](OWNER-CHOICES.md), 2).

**What it starts without**: Turnstile, the rate limits and an address to write to (`CONTACT_MAIL`). The server is open without them; its log says once what is missing for strangers, and `#/staff?health` goes on saying it.

A new account is made only after one tick for the terms, the privacy text and the age; a known one is asked again as it signs in, once, when the version is another. When, which
version and which age is kept with the account and is in "take everything out". Who is signed in already is not interrupted: a session lasts 90 days from its last use. Whoever does
not accept a new version ("Not now") is let in for ten minutes as somebody staff has shut out is: to take everything out or to close the account, and for all else as nobody.
Unless they close it, the account and what they shared stay as they are.

It is worked out once an isolate: settled for good when all is there, looked at again after a minute when not. **What it costs**: every file of the page now goes through the
Worker and counts as a request (section 5); before, only `/api/` and `/media/` did.

**Only over https.** Asked in the clear at any address but this machine's own, the Worker sends the page to https and answers nothing else (`ready.ts` `inTheClear`), and the page
tells the browser to ask so by itself from then on, for a year (`web/public/_headers`; for this one host, not for others under the domain: that, and a preload list, are the owner's to
decide). Over https the session cookie is called `__Host-pacer_session`, which no other address under the same domain can set. Cloudflare's own "Always Use HTTPS" does the first step earlier, and free.

**Addresses are no condition any more.** Limits by address go by `CF-Connecting-IP`. What Cloudflare's pages say (read 2026-12-25):

- Unless another Worker calls, the header "reflects the client's IP address" ([headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/)).
- A request that brings the header along is among the causes of [error 1000](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1000/): the edge refuses it. The page does not say that this is so every time, and we have not tried it.
- `request.cf` is filled in by Cloudflare's network and is no header ([request](https://developers.cloudflare.com/workers/runtime-apis/request/)). That a visitor cannot bring one is our conclusion, not a sentence of theirs.

A Worker on Cloudflare has no other door, so there is no origin to reach around the edge. The server believes the header only where `request.cf` is there; otherwise all are one
address with one limit. Two things of our own could still spoil it: another Worker in the same zone that calls this one (it may set the address), and the setting
"Remove visitor IP headers", which takes the header away. If that reaches Workers, which its page does not say, everybody shares one limit: leave it off.

## 1. Decide first

- [ ] Whether to do it at all, for whom (friends by invitation, or anybody), and in which countries.
- [ ] **Who answers for the data**: a named person or company, with an address, who is the controller of e-mails, videos and locations of real people.
- [ ] Who reads reports, how soon, and who stands in for them (section 6).
- [ ] What it may cost a month (section 5), who pays, and what happens when that is passed.

## 2. Cloudflare

- [ ] An account that belongs to whoever answers for the data, with two-factor sign-in and a second person who can get in.
- [ ] **Workers Paid** ($5 a month at least). The free plan does not do: 10 ms of CPU a request, a database of 500 MB, and mail only to addresses verified beforehand.
- [ ] A domain, on Cloudflare. **Choose it once**: passkeys belong to the host name, and on another one every passkey is void.
- [ ] The database: `wrangler d1 create pacer --jurisdiction eu` if the data is to stay in the EU. A jurisdiction **cannot be changed later**.
- [ ] The bucket: `wrangler r2 bucket create pacer-media --jurisdiction eu`, never public: files are handed out by `/media/`, which asks who may see them. If the owner says so (OWNER-CHOICES 14), its rule for films older than 30 days: [film-cost.md](research/film-cost.md).
      The binding then needs `"jurisdiction": "eu"` too. Not changeable later either.
- [ ] The Durable Object `Live` needs the same thought: `idFromName` is called without a jurisdiction today (it holds connections, no contents).
- [ ] Mail: the domain taken up in Cloudflare Email Service (SPF, DKIM, DMARC), a `send_email` binding named `EMAIL`, and `MAIL_FROM`. A new account has a
      low daily quota that Cloudflare does not publish: ask for more before opening, since without a code nobody gets in.
- [ ] Secrets: `CODE_KEY`, by `wrangler secret put`; with Turnstile `TURNSTILE_SECRET` too (section 8).
- [ ] A second, separate environment to try releases on, with its own database, bucket and name.
- [ ] A spending notification in the dashboard, and a token for releases that can do this Worker and nothing else.

## 3. What in the code still assumes this machine

| where | today | needed |
|---|---|---|
| `server/wrangler.jsonc` `database_id` | zeros, on purpose | the real id, best in an environment of its own (`env.production`) |
| `server/wrangler.jsonc` `r2_buckets`, `name`, no `routes` | local names | the bucket with its jurisdiction, the domain as a custom domain, `workers_dev` and preview addresses off |
| `vars.STAGE` | `"shut"`; `scripts/dev.mjs` alone says `local` | anything but `local` (section 0) |
| `server/src/mail.ts` | sends through the binding `EMAIL`, tried with wrangler's stand-in alone | a mail that arrives, tried on the second environment |
| `server/scripts/seed.ts` | 210 invented laps and their drivers | not to be run on a real database. Tracks then start empty; the sample's have `sample = 1` |
| `server/scripts/staff.mjs`, `keep.mjs` | write to a local file | the first staff by `wrangler d1 execute --remote`, by hand; backups as in section 7 |
| `server/migrations/` | applied at each start | `wrangler d1 migrations apply --remote` before the Worker that needs them; each one must also suit the Worker before it |
| `server/src/limit.ts` | every tenth question writes a row in D1 | something in front of it (sections 5 and 8) |
| clips up to 100 MB in one request | no limit locally | exactly the most that Cloudflare's Free and Pro plans take in one request: larger ones would need uploads in parts |
| cron, every quarter of an hour | by hand under `wrangler dev` | runs by itself; `#/staff?health` says when it has stopped or a step of it failed, but somebody has to look: nothing calls anybody |
| the page's words | "on this server", the account without mail | read all of it once as a stranger; links to the terms and the privacy text in settings (sign-in has them) |

## 4. Limits of the plan

Workers Paid: 128 MB of memory, 30 s of CPU a request by default. D1: **10 GB a database, which cannot be raised**, one query at a time a database, 100 bound
values, 2 MB a row, 50 MB an answer. R2: no limit that matters here. Durable Objects: one a person who has a page open, asleep while nothing is said.

## 5. What it would cost

Prices (USD, a month): Workers Paid $5 with 10 M requests (then $0.30 a million) and 30 M ms of CPU (then $0.02 a million). D1 25 billion rows read ($0.001 a
million), 50 M written ($1.00 a million), 5 GB ($0.75 a GB). R2 $0.0185 a GB after 10 GB, 1 M writes ($4.50 a million), 10 M reads ($0.36 a million), nothing for
what goes out. Durable Objects 1 M requests ($0.15 a million). Mail 3,000 ($0.35 a thousand). Turnstile (free plan): nothing. Logs have had
prices of their own since 2026-12-01, not read here. The domain and VAT come on top.

*Estimate*, supposing that each driver, every month, comes 20 times with 150 questions or files a visit, shares 10 laps with a minute's clip (4 Mb/s, about 30 MB),
signs in twice by mail, that nothing is deleted, and that a new version comes out four times (each brings a browser about 580 files). Nobody has measured any of these: real drivers may be ten times off either way.

| *estimate*, a month | 1,000 drivers | 10,000 drivers |
|---|---|---|
| plan, requests (5 M / 53 M), CPU at 5 ms a question | $5 | about $20 |
| D1: rows read (260 to 440 a question, before 400 to 840), written (one or two for ten questions, before one for each), stored: SRV-99, 2026-12-28 | within the plan | about $0 to $5 |
| Durable Objects, R2 operations, mail | within the plan | about $10 |
| clips and their small ones, with their sound, first month (0.4 TB / 4 TB) | about $7 | about $75 |
| the same after a year (4.8 TB / 47.5 TB) | about $90 | about $880 |
| **in all, first month → after a year** | **about $12 → $95** | **about $110 → $915** |

**A day of 20,000 drivers** (SRV-99, 2026-12-28): each spends one long evening (`web/scripts/online/spent.mjs`: 18 pages, some 380 questions and 390 files, on a store of 20,000 drivers), by D1's prices without what the plan has of it. *Estimate*: such a day is
more than a race day would be, and at 20 visits a month of 150 questions or files each of them does a tenth to a fifth of it.

| all of them together | on web/main that morning | now |
|---|---|---|
| rows read | 2.9 to 6.4 thousand million, $2.90 to $6.40 | 1.9 to 3.4 thousand million, $1.90 to $3.40 |
| rows written, but for what they post | 7.6 to 8.6 million, $7.60 to $8.60 | 0.9 to 1.5 million, $0.90 to $1.50 |
| **in all** | **$10 to $15** | **$3 to $5** |
| the one database busy, by the simulator's time | 11 to 16 % of the day | 11 to 14 % |

The last figure hardly moved: what was read in vain was quickly read. It is what ends first (docs/research/many-drivers.md, "What gives way next"), not the money.

- **The clips are nearly all of it**, and what they cost is the owner's choice. Nothing is changed here. What they are made of, and what a cheaper store for old ones would save (about $370 of $880 a month, and nobody sees it):
  [film-cost.md](research/film-cost.md). *Estimates* for 10,000 drivers after a year, the large clips alone, here and below without their sound, which adds some 5 %:

  | setting | today | instead | a month |
  |---|---|---|---|
  | none | 4 Mb/s, kept for good | | about $665 |
  | **bitrate** (`CLIP_BITS_PER_PIXEL` in `web/src/export/export.worker.ts`) | 0.145, 4 Mb/s at 720p30 | 3 Mb/s, or half | about $505, or $350. Looked at below |
  | **how long an unseen clip is kept** | for good | see "Films nobody looks at" below | about $210 to $340 at the least, more by what is still watched |

  **How a lower bitrate looks** (SRV-31: 12 s of a real kart film, 4K60 made 720p30, by Chrome's own H.264 on a Mac; the figure is XPSNR, brightness):

  | Mb/s | 4 | 3 | 2.5 | 2 | 1.5 |
  |---|---|---|---|---|---|
  | dB | 29.0 | 28.1 | 27.4 | 26.5 | 25.3 |

  Asphalt and grass are already a little soft at 4. At 3 they are softer beside it, and hard to tell alone; at 2.5 the asphalt gets patches, at 2 anybody sees them. Nothing gave the
  same look for less: HEVC at 2 is no better (26.3), software H.264 worse (24.1), a key frame every 2 s gains 0.1, and 1024 or 960 wide is level at the same rate. So it stays at 4;
  3 would be the one to take if money decides. A lap of 47 s is 26 MB now.

  **A film in two sizes** (SRV-44). Beside the large one goes a small one, 640x360 at 0.9 Mb/s with the same sound: about a quarter more to keep, so about $175 more a month in that year than the large ones alone
  ($840 instead of $665 with nothing else set, both without sound; the first table of this section has both). Only a browser can make it: the page that sends a film makes it of the finished clip, frame for frame, before both go up; where
  that fails the large one goes alone. Laps shared before have none. A phone plays the small one in lists, in Watch and in stories, and so does any screen whose line would not carry the
  large one; a lap's own page has the large one (`web/online/fit.ts`). How it looks (12 s of a real kart film, XPSNR brightness against 720p30, small ones drawn up to it; 4 Mb/s gives 26.6 here):

  | Mb/s | 0.5 | 0.7 | 0.9 | 1.2 | 1.5 |
  |---|---|---|---|---|---|
  | 640x360, dB | 21.4 | 22.2 | 22.6 | 23.1 | 23.4 |
  | 854x480, dB | 21.4 | 22.0 | 22.6 | 23.2 | 23.6 |

  Below 1 Mb/s more points give nothing. At 0.9 a dashboard's figures can no longer be read when it is drawn large; the kart, the line and the kerbs can.

  What it does for a phone (390x844, films of 40 s, 21.3 MB and 5.6 MB; Chrome on a busy Mac against the local server, once each for Watch; MB are of films alone):

  | Watch | large alone: first picture | a minute | with a small one: first picture | a minute |
  |---|---|---|---|---|
  | one lap | 1.5 s, 4.5 MB by then | 21.3 MB | 0.9 s, 0.2 MB by then | 5.6 MB |
  | the next every 10 s, three films | 0.7 s, 1.4 MB | 40.2 MB | 0.8 s, 1.1 MB | 11.2 MB |
  | the same on a line of 5 Mb/s | 2.2 s, 0.3 MB | 25.1 MB | 1.9 s, 0.2 MB | 10.5 MB |

  Home, scrolled to three films in a minute: 38.7 MB, the first picture after 2.5 s and 8.1 MB; with small ones 16.7 MB, after 3.0 s and 3.7 MB (a second pair was alike for the large, and
  met two films with the small: 9.3 MB). So on a phone a minute takes a quarter to less than a half of the bytes; the first picture comes no sooner that these few runs could tell.

  **Films nobody looks at** (SRV-44, `server/src/domains/laps/films.ts`): **the owner decides; it is off.** Two settings beside the others in `wrangler.jsonc`, in days without a view, 30 at the least:
  `FILMS_SMALL_AFTER`, after which only the small film stays, and `FILMS_COVER_AFTER`, after which only the cover does. Its driver is told in Activity and on the lap two weeks before; one
  view by anybody, or "Keep the video", and it stays. Afterwards the lap says to its driver alone what happened, and "Make the video again" makes it from the recording, if they still have it.
  Records, laps in a highlight, laps their driver keeps, and laps that came in with a file are never touched, nor is a lap itself. *Estimates*, 10,000 drivers after a year, films alone, if
  nothing old is ever watched (what is watched comes on top):

  | `FILMS_SMALL_AFTER` | `FILMS_COVER_AFTER` | kept | a month | and after that year |
  |---|---|---|---|---|
  | not set | not set | 45 TB | about $840 | $70 more every month |
  | 90 | not set | 18 TB | about $340 | $15 more every month |
  | 30 | not set | 12 TB | about $230 | $15 more every month |
  | 30 | 365 | 12 TB | about $230 | stays there |
  | not set | 90 | 11 TB | about $210 | stays there |

  The fourth is the one to take if money decides: nobody loses a film they still look at, and the cost stops growing. To say so in the terms before the first driver is easier than after. When a film
  was last seen is written once a day at most, per lap and without by whom, also while nothing is set, so the rule can start with what is known. `npm run films` in server/ proves the rules.

  Length saves as much as bitrate, but a clip is one lap, and half a lap is little use. What a driver may keep (`ALL_MAX` in `server/src/media.ts`, 5 GB) is the ceiling: full, $925;
  with 1 GB, about 30 laps, at most $185.
- **D1's 10 GB would be reached** by 10,000 drivers after some 17 to 21 months (*estimate*; a lap is about 5.9 KB with its indexes, news and comments, 13.3 before its long columns were written short: SRV-99,
  [many-drivers.md](research/many-drivers.md)). After that the laps have to go to several databases.

## 6. People: terms, privacy, moderation

- [ ] **Terms**: what may be shared, that who shares a film may do so, what is taken away, how an account is shut and how to object.
- [ ] **Privacy text**: e-mail, videos (faces, number plates, voices), GPS traces and times, messages, whom one follows, addresses and devices in the logs; why, how
      long, who else handles it (Cloudflare, with its data processing agreement), where it lies, and whom to ask. A record of processing; whether an impact
      assessment is needed.
- [ ] **A least age.** Karting is full of children, there are junior classes, and a trace says where a child was and when. Sign-in asks for a tick, once an age is set (section 0); nobody has chosen one.
      Settle the age and the parents' consent (in the EU 13 to 16, by country), and private by default for the young. **Do not open without this.**
- [ ] Other people in the film: "Shows someone who did not agree to it" is a reason to report; decide how fast that is acted on.
- [ ] What people may ask for: "Take everything out" and "Close the account" are built. A closed account is kept for its person 14 days, then deleted (SRV-102.13); backups keep the deleted up to 30 days more (section 7). The page says both (`server/src/leaves.ts`): the privacy text has to say the same, and with other days of backup the number there changes too.
- [ ] **Moderation**: `#/staff` shows reports and objections, hides, shuts accounts and takes it back, with a reason that whoever it is about reads, and a log of all of it. Staff are told of new ones by mail, so each of them needs an
      address. Missing: the people, and by when.
- [ ] Duties of a host in the countries concerned (in the EU the Digital Services Act). Built: notices from outside (`#/notice`), a number and an answer, reasons given, an objection. **For somebody qualified**: whether that is enough,
      a representative, a contact for authorities, crimes against life and safety ([OWNER-CHOICES.md](OWNER-CHOICES.md)). `CONTACT_MAIL`, a public address for complaints, among the vars: it stands on that page.
- [ ] Unlawful content: what is kept, who is told, and by whom.

## 7. Backups

- [ ] D1 can be taken back to any minute of the last 30 days (Time Travel, Workers Paid). It overwrites the database in place: try it on the second environment first.
- [ ] Time Travel lies in the same account. A `wrangler d1 export` on a schedule to somewhere else, encrypted, deleted after a set time.
- [ ] **R2 has no such thing**: a clip deleted by a mistake of ours is gone. Decide on a second bucket or bucket locks, or accept it in writing.
- [ ] After a restore the two may not match. A look through all files once a day puts that right (`server/src/sweep.ts`; 5,000 files a quarter of an hour, so 4.8 million take ten days):
      a lap whose film is gone says so, and its driver can make it again; a file without a row is kept for 30 days, as long as the database can still be taken to a day on which it had one,
      and then deleted. Where most of a stretch does not match, it is the wrong bucket or database: nothing is touched, and staff are told.
- [ ] What saves must say so, or `#/staff?health` says that there is no copy of the data: after each export
      `INSERT INTO upkeep (k, v, at) VALUES ('backup', '{}', unixepoch() * 1000) ON CONFLICT (k) DO UPDATE SET at = excluded.at` (`keep.mjs` does it here).
- [ ] A restore carried out once on the second environment, timed, and written down, before the first real user.

**Proved on this machine** (`npm run recover` in server/, 2026-12-25): 428 people, 4,228 laps and 156,618 rows saved in about 2 s, deleted, back in about 1 s, with every row, 87 answers and
every film as before and everybody still signed in. The server struck down (SIGKILL) in the middle of an upload, after a deletion before its files went, at six moments of closing an account, and in the
middle of a migration: nothing was half done, and what was left over went with the next clean-up. A copy from before a migration comes back under the newer server. This is the simulator's
SQLite and files: it proves our order of writing and our clean-up, not Cloudflare's Time Travel, which only a second environment can.

A year of 20,000 drivers, 6.6 GB, takes `keep.mjs` two minutes each way (SRV-99, [many-drivers.md](research/many-drivers.md), "A year on"). On Cloudflare that is not measured.

**From an older version** (`node scripts/older.mjs dc1ce3e` in server/, 2026-12-27; `dc1ce3e` is batch 49). The server of batch 49, taken out of git, filled a folder of its own by its own trials (181 people, 247 laps with films, voices, messages, duels,
days, reviews, 231 files), was stopped, and its folder was saved by its `keep.mjs`, put back by today's and opened by today's server. The migrations then due (0078 to 0092) took 6 s. Every row and every value of every table was there, and 24 people, still signed
in, had 404 answers and files as before, also after three rounds of the clean-up. With 157,592 rows it took as long. Run again by SRV-102 up to 0102, eleven migrations in 10 s: the same result. A migration that loses three comments and changes two messages is found by it. Run it again with the commit the running server is at, before each step to a newer one.

**The steps for a folder that is in use**, typed in `server/` unless it says otherwise. The server is off from step 2 to step 6, some ten minutes with the look at the copy: tell those who use it. Followed to the letter on 2026-12-27 by somebody who had nothing but this text, on a
made-up folder of batch 49, way back included: nothing was lost, and where they had to guess the text says more now (SRV-102).

1. Which version runs now: `git log -1 --format=%h` in the checkout the server was started from, and its branch: `git branch --show-current`. Write both down: they are the way back. Note a few things you can see, to look for afterwards: your laps, a film, your last message.
2. Stop the server (Ctrl+C where it runs). `keep.mjs` refuses while one is on the folder.
3. Save it, with the version that wrote it: `node scripts/keep.mjs save <copy>`, a folder that is not there yet and lies outside the checkout. It must end with "Checked." The copy holds everybody's address and messages: keep it as you keep those.
   **Where the state is not in `server/.state`, every command of steps 3, 6 and 7 needs `--state <that folder>`**: without it `npm run dev` opens an empty one, and `restore --over` replaces the wrong one for good.
4. Take the newer version: `git pull`, then `npm install` in `web/` and in `server/`.
5. Try it on the copy first: `node scripts/keep.mjs restore <copy> --state <another new folder>`, then `npm run dev -- --port 8791 --state <that folder>`. It takes a minute or so, until it says "Ready on"; the migrations run by themselves. Look at http://localhost:8791, on this very
   machine, for no other one reaches it. Whoever is signed in on this machine still is. Else sign in with the address you always use: the code stands on the page, no mail goes out. Another address makes a new, empty account, and that is not lost data. Look for what you noted. Then stop it, and delete that folder.
   **If the copy is not right, go no further**: `git checkout <the commit of step 1>`, `npm install` in both, `npm run dev`. The real folder has not been touched, so there is nothing to restore.
6. Start the real one as always: `npm run dev` (`-- --state <folder>` as above). The migrations run on it. **Then reload the page twice, in every browser and on every phone**: the first time it still shows the old page, which it keeps. In `#/staff?health` it says when the last copy was made and whether
   anything failed; who may see that is made by `node scripts/staff.mjs <handle>`. Whoever counts rows finds a few less after a while: the clean-up takes away what people had deleted before.
7. **The way back**, where something is wrong after step 6: stop it, `git checkout <the commit of step 1>`, `npm install` in both, `node scripts/keep.mjs restore <copy> --over` (with `--state <folder>` as above), and `npm run dev`. What was done since the copy is gone then. **Reload twice here too**: until
   then a browser has the newer page, which says "There is no such question" where messages and laps should be. That is no lost data; do not restore again for it. Before the next `git pull`: `git switch <the branch of step 1>`, for after this the checkout is on none. An older server is never started on a folder
   that a newer one has opened: there is no migration backwards.

Keep the copy until the new version has run for some days. A voice sent before 0092 keeps what its file said; everything new is cleaned.

## 8. Abuse

What was looked at, found and left open: [SAFETY.md](SAFETY.md) (SRV-91).

Done in code (SRV-98): what one person and one line may cost, by rows read, bytes written and films sent; less of all of it in an account's first week; codes that nobody can use up for somebody else. What an attack costs in spite of
it is in SAFETY.md. Now Cloudflare's part, which is **built and off** until it is set up. Its pages were read through a search on 2026-12-26, and it was tried against a stand-in alone: read them again, and try it on the second environment.

- [ ] **Turnstile** (free). First a second custom domain for the same Worker, `check.` before the page's own (`check.pacer.example`), which answers the check and nothing else; then a widget **for that host** in the dashboard, mode
      "managed"; `TURNSTILE_SITE_KEY` among the vars, `wrangler secret put TURNSTILE_SECRET`. From then on whoever asks for a code and is not signed in, or reports something without an account, shows first that a person asks, in a small window.
      The page lets no other host in, as before. Why a host of its own: the page is cut off from others by `Cross-Origin-Embedder-Policy`, and Turnstile was reported not to load so; and a script of somebody else's at the page's own address
      could write into what it keeps in the browser, and be the page at the next visit (a second reader did just that to the first form of this). If Cloudflare does not answer, or the secret is not right, nobody gets a code who is not signed
      in, and staff see `check` among the errors; passkeys go on. If the window itself fails in the browser (a wrong site key, a script that is held up), nobody is told. **Nothing here notices when the second domain is missing**: the small window then shows the browser's own error, so look at it first. It needs its own
      route and certificate, and does not go with a `workers.dev` address. *To try there*: an iPhone, and above all the app put on its Home Screen, where the small window may open beside the app and its answer never come; a browser that keeps
      new windows shut.
- [ ] **The rate limiting binding**, in front of the database: in `wrangler.jsonc` `"ratelimits": [{ "name": "RATE", "namespace_id": "1001", "simple": { "limit": 3000, "period": 60 } }, { "name": "RATE_MEDIA", "namespace_id": "1002", "simple":
      { "limit": 6000, "period": 60 } }]`. By address and minute, counted at each of Cloudflare's places by itself; a request it stops costs no row, but still a request.
- [ ] **A rate limiting rule or WAF rule in the zone** (dashboard) for `/api/` and `/media/`, a little above that: only what is stopped there is no request of ours, and costs nothing.
- [ ] A spending notification (section 2), and who gets it.
- [ ] An outside look at sign-in, visibility and files before opening to strangers.

## 9. On the day

- [ ] All of `npm run try` on a fresh state, and a second time against the second environment with accounts made by mail (sign-in by name must be refused there).
- [ ] The log line `ready` looked for, and `POST /api/more/account/local` and `outbox` asked from outside: all must answer that there is no such thing.
- [ ] Migrations, then the Worker, then one lap shared, seen, reported, hidden and deleted by two people.
- [ ] Somebody watches errors, mail that bounces, cost and reports in the first week; how to go back (`wrangler rollback` takes back the Worker, not the database; no further back than SRV-99 once that has been out for a week, as laps are written short from then on).

Sources: Cloudflare's pages on pricing and limits of [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/)
([limits](https://developers.cloudflare.com/d1/platform/limits/), [location](https://developers.cloudflare.com/d1/configuration/data-location/)), [R2](https://developers.cloudflare.com/r2/pricing/),
[Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Email Service](https://developers.cloudflare.com/email-service/platform/pricing/) and [Turnstile](https://developers.cloudflare.com/turnstile/plans/).
