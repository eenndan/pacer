# What a real release of the online app would take

**Nothing here is deployed, and nobody has carried out any of this.** There is no account, no domain, no cost and no real user: the server runs on one Mac
([server/README.md](../server/README.md)). Whether that ever changes, and when, is the owner's decision alone. This is a checklist to decide with.

Prices and limits were read on developers.cloudflare.com on **2026-12-25** and change; read them again before deciding. What is marked *estimate* is ours.
The legal points say what has to be settled, not how: that takes somebody who is qualified for the country concerned.

## 0. Conditions of a release

None of these may be missing. The last column is what the server itself does without it, read in the code on 2026-12-25: **it never refuses to start**, and it
refuses to answer only where that is said. Everything marked "nothing" is held by this list and by people alone.

| condition | what the server does without it |
|---|---|
| **The Worker is reached through Cloudflare only**: by its own domain, with `workers_dev` and preview addresses off, and never run on another host or behind another proxy. Limits by address (codes by mail, tries of a code, passkeys, everybody signed out) trust `CF-Connecting-IP`, which Cloudflare writes over whatever was sent | **Nothing.** A header somebody made up is believed, so each request may claim a new address and those limits are void. Without the header all are one address, `nobody`, and share one limit. Limits by e-mail address and by account hold all the same |
| **A real mail sender** in `server/src/mail.ts` | Refuses: `sendCode` answers "Mail can't be sent yet." and makes no code, so nobody new gets in. A passkey made before still signs in, and so does a session. The rest answers |
| **Terms, privacy text and a least age**: the owner's to write and decide, with somebody qualified (section 6) | **Nothing.** Nobody is asked for an age or shown a text, and sign-up works |
| **Secrets in the host's secret storage** (`wrangler secret put`), never in the repo, which is public, nor in `vars` | Nothing to refuse: it has no secret today. The code that brings the first one has to refuse by itself when it is missing |
| **The local shortcut cannot be on**: `more/account/local` (sign in as anybody by name) and `outbox` (the codes that were mailed) | Refuses, by two locks: `STAGE` must be `local` **and** the request's address localhost or 127.0.0.1. `wrangler.jsonc` says `shut`, `dev.mjs` alone says `local`. Otherwise both answer as if there were no such thing. With `STAGE` set to `local` by mistake only the second lock is left, and it goes by the host the request names |
| **No sample drivers**: `scripts/seed.ts` never run on the real database | **Nothing.** It has no way of its own to a remote database, but the server would show such rows as people and laps. Look: `SELECT COUNT(*) FROM users WHERE sample = 1` must be 0. Nobody can sign in as one, as they have no e-mail and no passkey |

Worth building before a release: a server that answers nothing but an error when `STAGE` is `production` and the sender, a secret or the texts are missing, a request
comes without `CF-Connecting-IP`, or a sample driver is in the database. That does not exist.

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
- [ ] The bucket: `wrangler r2 bucket create pacer-media --jurisdiction eu`, never public: files are handed out by `/media/`, which asks who may see them.
      The binding then needs `"jurisdiction": "eu"` too. Not changeable later either.
- [ ] The Durable Object `Live` needs the same thought: `idFromName` is called without a jurisdiction today (it holds connections, no contents).
- [ ] Mail: the domain taken up in Cloudflare Email Service (SPF, DKIM, DMARC), a `send_email` binding, and a sender in `server/src/mail.ts`. A new account has a
      low daily quota that Cloudflare does not publish: ask for more before opening, since without a code nobody gets in.
- [ ] Secrets: the server has none today (sessions and codes are random and stored as hashes). Turnstile would bring the first: `wrangler secret put`, never in the repo.
- [ ] A second, separate environment to try releases on, with its own database, bucket and name.
- [ ] A spending notification in the dashboard, and a token for releases that can do this Worker and nothing else.

## 3. What in the code still assumes this machine

| where | today | needed |
|---|---|---|
| `server/wrangler.jsonc` `database_id` | zeros, on purpose | the real id, best in an environment of its own (`env.production`) |
| `server/wrangler.jsonc` `r2_buckets`, `name`, no `routes` | local names | the bucket with its jurisdiction, the domain as a custom domain, `workers_dev` and preview addresses off |
| `vars.STAGE` | `"shut"`; `scripts/dev.mjs` alone says `local` | it must **never** be `local` outside: that opens sign-in by name and the outbox. `isLocal` also asks for a localhost address |
| `server/src/mail.ts` | outside of `local` it refuses: "Mail can't be sent yet." | a sender; without one nobody can sign in |
| `server/scripts/seed.ts` | 210 invented laps and their drivers | not to be run on a real database. Tracks then start empty; the sample's have `sample = 1` |
| `server/scripts/staff.mjs`, `keep.mjs` | write to a local file | the first staff by `wrangler d1 execute --remote`, by hand; backups as in section 7 |
| `server/migrations/` | applied at each start | `wrangler d1 migrations apply --remote` before the Worker that needs them; each one must also suit the Worker before it |
| `server/src/limit.ts` | the address is `cf-connecting-ip` | true behind Cloudflare alone (section 0). Each question writes a row in D1 (sections 5 and 8) |
| clips up to 100 MB in one request | no limit locally | exactly the most that Cloudflare's Free and Pro plans take in one request: larger ones would need uploads in parts |
| cron, every quarter of an hour | by hand under `wrangler dev` | runs by itself; somebody has to see when it fails |
| the page's words | "on this server", the account without mail | read all of it once as a stranger; links to the terms and the privacy text in sign-in and settings |

## 4. Limits of the plan

Workers Paid: 128 MB of memory, 30 s of CPU a request by default. D1: **10 GB a database, which cannot be raised**, one query at a time a database, 100 bound
values, 2 MB a row, 50 MB an answer. R2: no limit that matters here. Durable Objects: one a person who has a page open, asleep while nothing is said.

## 5. What it would cost

Prices (USD, a month): Workers Paid $5 with 10 M requests (then $0.30 a million) and 30 M ms of CPU (then $0.02 a million). D1 25 billion rows read ($0.001 a
million), 50 M written ($1.00 a million), 5 GB ($0.75 a GB). R2 $0.0185 a GB after 10 GB, 1 M writes ($4.50 a million), 10 M reads ($0.36 a million), nothing for
what goes out. Durable Objects 1 M requests ($0.15 a million). Mail 3,000 ($0.35 a thousand). Files of the page and Turnstile (free plan): nothing. Logs have had
prices of their own since 2026-12-01, not read here. The domain and VAT come on top.

*Estimate*, supposing that each driver, every month, comes 20 times with 150 questions or files a visit, shares 10 laps with a minute's clip (4 Mb/s, about 30 MB),
signs in twice by mail, and that nothing is deleted. Nobody has measured any of these: real drivers may be ten times off either way.

| *estimate*, a month | 1,000 drivers | 10,000 drivers |
|---|---|---|
| plan, requests (3 M / 30 M), CPU at 5 ms each | $5 | about $13 |
| D1: rows read (2,000 a question), written, stored | within the plan | about $35 to $70 |
| Durable Objects, R2 operations, mail | within the plan | about $10 |
| clips, first month (0.3 TB / 3 TB) | about $5 | about $55 |
| clips after a year (3.6 TB / 36 TB) | about $65 | about $665 |
| **in all, first month → after a year** | **about $10 → $70** | **about $115 → $760** |

- **The clips are nearly all of it.** A driver may keep 5 GB (`ALL_MAX` in `server/src/media.ts`): full, that is $0.09 a month each, $925 for 10,000. A smaller
  allowance, a shorter clip or fewer bits is the one lever that counts.
- **D1's 10 GB would be reached**: a lap is about 5 KB of trace, *estimate* 8 to 10 KB with its indexes, so 1.2 million laps a year at 10,000 drivers is
  about 10 to 12 GB. Before that the traces have to move to R2, or the laps to several databases.

## 6. People: terms, privacy, moderation

- [ ] **Terms**: what may be shared, that who shares a film may do so, what is taken away, how an account is shut and how to object.
- [ ] **Privacy text**: e-mail, videos (faces, number plates, voices), GPS traces and times, messages, whom one follows, addresses and devices in the logs; why, how
      long, who else handles it (Cloudflare, with its data processing agreement), where it lies, and whom to ask. A record of processing; whether an impact
      assessment is needed.
- [ ] **A least age.** Karting is full of children, there are junior classes, and a trace says where a child was and when. Nobody is asked for an age today.
      Settle the age and the parents' consent (in the EU 13 to 16, by country), and private by default for the young. **Do not open without this.**
- [ ] Other people in the film: "Shows someone who did not agree to it" is a reason to report; decide how fast that is acted on.
- [ ] What people may ask for: "Take everything out" and "Close the account" are built. Backups keep the deleted up to 30 days (section 7): say so.
- [ ] **Moderation**: `#/staff` shows reports, hides, shuts accounts and takes it back; the author is told that something was hidden. Missing: a way to object for
      somebody whose account is shut, reports about messages, stories and comparisons, a log of what staff did outside of a report, and a note of new reports.
- [ ] Duties of a host in the countries concerned (in the EU the Digital Services Act: a contact, reasons given, notices from outside): a public address for complaints.
- [ ] Unlawful content: what is kept, who is told, and by whom.

## 7. Backups

- [ ] D1 can be taken back to any minute of the last 30 days (Time Travel, Workers Paid). It overwrites the database in place: try it on the second environment first.
- [ ] Time Travel lies in the same account. A `wrangler d1 export` on a schedule to somewhere else, encrypted, deleted after a set time.
- [ ] **R2 has no such thing**: a clip deleted by a mistake of ours is gone. Decide on a second bucket or bucket locks, or accept it in writing.
- [ ] After a restore the two may not match: rows of files that are gone, and files without a row. The clean-up takes the latter away for good, so stop the cron first.
- [ ] A restore carried out once, timed, and written down, before the first real user.

## 8. Abuse

- [ ] Limits by person and by address are in D1 (`limit`). They hold, but each costs a row written, also for an attack: put Cloudflare's rate limiting rules or its
      rate limiting binding in front of `/api/`, for the coarse part.
- [ ] Turnstile in front of `sendCode` (each code is a mail that somebody pays for and somebody else may not want) and of new accounts, checked on the server.
      The page's policy (`Content-Security-Policy`, own origin only) must then let `challenges.cloudflare.com` in: that is a change to a promise.
- [ ] New accounts: fewer messages, reports and uploads in the first days.
- [ ] An outside look at sign-in, visibility and files before opening to strangers.

## 9. On the day

- [ ] All of `npm run try` on a fresh state, and a second time against the second environment with accounts made by mail (sign-in by name must be refused there).
- [ ] `STAGE`, `POST /api/more/account/local` and `outbox` asked from outside: all must answer that there is no such thing.
- [ ] Migrations, then the Worker, then one lap shared, seen, reported, hidden and deleted by two people.
- [ ] Somebody watches errors, mail that bounces, cost and reports in the first week; how to go back (`wrangler rollback` takes back the Worker, not the database).

Sources: Cloudflare's pages on pricing and limits of [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/)
([limits](https://developers.cloudflare.com/d1/platform/limits/), [location](https://developers.cloudflare.com/d1/configuration/data-location/)), [R2](https://developers.cloudflare.com/r2/pricing/),
[Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Email Service](https://developers.cloudflare.com/email-service/platform/pricing/) and [Turnstile](https://developers.cloudflare.com/turnstile/plans/).
