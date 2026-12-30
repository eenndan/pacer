# What a real release of the online app would take

**Nothing here is deployed.** What needs no account was walked from an empty folder; what needs one nobody has tried. There is no account, no domain, no cost and no real user: the server runs on one Mac
([server/README.md](../server/README.md)). Whether that ever changes, and when, is the owner's decision alone. This is a checklist to decide with.

Prices and limits were read on developers.cloudflare.com on **2026-12-25** and change; read them again before deciding. What is marked *estimate* is ours.
The legal points say what has to be settled, not how: that takes somebody who is qualified for the country concerned.

## The way through

Every step in its order, for somebody who never ran a server; the sections after it say why, and what else there is to know. Walked on **2026-12-28** from an empty folder, and on **2026-12-29** once more by somebody who had only this text, through an update and back, as far as that goes without an account (SRV-102): what is marked **here** was
typed and answered as it says. What is marked **theirs** needs the account, and nobody has tried it: the commands are those of wrangler 4.177, the program from Cloudflare that comes along in step 1. Where one of them answers something else than it says here, stop and read it; none of them has to be hurried.

What the words mean: the *Worker* is our program on their machines. The *database* (D1) has everything but the films and pictures; those are in the *bucket* (R2). A *migration* is one step in which the database gets its tables, in the order of their numbers. The *terminal* is the window commands are typed into. A *passkey* is signing in by fingerprint, face or the lock of one's phone, in place of a code.
What you need: a Mac or Linux with `git` and Node 22.19 or later (`node --version` says which), an evening (not counting what others are waited for: the address, more mails, somebody who reads the texts), and for the real thing what no program can decide: above all who answers for the data, and the least age ("The day you decide to open", below).
**On a Mac**: macOS 13.5 or later. Node comes from nodejs.org (the file that ends in `.pkg`, "LTS") or, if you have Homebrew, by `brew install node`: one of the two, not both. Where the Mac asks at the first `git` whether to install the command line developer tools: yes, and when that is done the last three lines of step 1 again.

**Only want it on your own machine?** Steps 1 and 2 are all of it. A newer version later: [A server of your own, brought up to date](#a-server-of-your-own-brought-up-to-date).

### The day you decide to open

Nothing of it needs deciding before. What is yours is asked for on **one page**, and one command says of all of it whether you may go on; neither sends anything anywhere, and both can be tried today:

```
npm run release -- new pacer
npm run release -- form pacer
npm run release -- ready pacer
```

The second prints an address on your own machine to open in the browser. `pacer` is only a name for the sheet. The page has four parts: what is needed on the first day; before you let somebody in; before strangers come; what may wait. Under each question stands what it costs to leave it empty, and what you type is kept as you type it. Ctrl+C in the terminal ends it; it can be opened again as often as you like.
The third answers "FOR PEOPLE YOU KNOW: READY" or "NOT READY, for: ...", line by line, then the same for anybody, and at the end what comes next. It sees what is answered and whether this very version was tried on your machine; **it does not see whether a mail arrives or a backup is there**. After that: what holds as long as you say nothing, each by its number in [OWNER-CHOICES.md](OWNER-CHOICES.md); what may wait; what it costs; and what it has from your word alone, for no program sees whether somebody reads the reports. 

**The day itself, in five lines:**

1. Steps 1 to 3: the program, a look at it, the account.
2. `npm run release -- new pacer-try pacer` makes a second sheet out of the first: only its address (`try.` before yours) and the id of its database are to be typed, and after step 9 who made its backup.
3. Steps 5 to 9 with `pacer-try`, and step 10 with one person you trust.
4. Steps 5 to 9 with `pacer`.
5. `npm run release -- ready pacer`, and only then the address goes to somebody.

That day is played from the first line of step 3 to a stranger's first lap (SRV-102; steps 1 and 2 have a trial of their own, on a real Mac): with a stand-in for Cloudflare on this machine, invented people, and the commands taken out of this page as they stand here. It is `node scripts/opening.mjs` in `server`, three minutes, and needs Google Chrome; `--shots <folder>` keeps pictures of each step.
What a stand-in cannot show: whether a mail arrives, the real certificate, Turnstile, an iPhone, and what Cloudflare's own pages look like on that day.

### All that you decide, type and pay

Everything that comes up in steps 1 to 11, in one place, before you begin; the number is the step where it comes. Steps 1 and 2 cost nothing and need no account (the program and its parts are fetched from GitHub and npm): they can be done today, and so can step 6 as an exercise (it says how). **With step 3 the paying begins, with step 7 the page is out.** Times are ours, waiting for others not counted.

| what | when | what it takes | what it costs |
|---|---|---|---|
| **Decide who answers for the data**: a person or a company. **Name and address stand in the privacy text, where everybody can read them** | before 3 | yours alone; hard to change later | nothing |
| **Decide the least age**, 13 to 21 ([OWNER-CHOICES.md](OWNER-CHOICES.md), 1, where 16 is recommended; nothing is decided) | before 6 | a number in the sheet | nothing |
| **The terms and the privacy text.** Step 6 makes both out of our drafts ([privacy](DRAFT-PRIVACY.md), [rules](DRAFT-TERMS.md)) and your answers, and the app shows them itself, at `/terms` and `/privacy`: no other website is needed. **No lawyer has read the drafts.** Texts of your own at another address go as well. What it asks you: name and address, country, the authority for data protection there, how long Cloudflare keeps its log, who reads reports and how soon, how long before the end you tell people | before 6; read by somebody qualified before strangers come | an hour to answer and to read both through | what the one who is qualified asks |
| **Choose the address**: a domain of yours, and what stands before it (`pacer.` for the real one, `try.` for trying). Passkeys belong to it: on another address all of them are void | 3 | half an hour, and up to a day until a new one works | about $10 to $15 a year for a `.com` (*estimate*: read it before you pay) |
| **Decide whether the data stays in the EU**: `eu` or nothing. Cannot be changed later | 5 | one word | nothing |
| **The account at Cloudflare**: a mail address and a password; two-factor sign-in; a card; the plan Workers Paid; a second person who can get in | 3 | half an hour | **$5 a month**, for both copies together |
| **An alert on what is spent** ([OWNER-CHOICES.md](OWNER-CHOICES.md), 8, recommends one at $30 and one at $100). It tells you, and stops nothing | 3 | five minutes | nothing |
| Let `wrangler` act for you (a page in the browser asks) | 3 | a minute | nothing |
| The database's id, which step 5 prints, into the sheet | 6 | a minute | nothing |
| The day from which this wording of the texts holds (`textsVersion`), as `2027-02-01`: it is its name too | 6 | a minute | nothing |
| **More mails a day**: ask Cloudflare, for a new account may send few | 5, before you invite people | five minutes, then days until they answer | nothing |
| **An address strangers can write to** (`contact`). It is shown on the page: not your private one | 6 | one that you have, or a new one | nothing |
| The address the codes come from (`mailFrom`), of your domain. It need not be a mailbox | 6 | a word before `@your.domain` | 3,000 mails a month are in the plan, then $0.35 a thousand |
| **The secret** `CODE_KEY`, once for each copy, and a safe place for it | 7 | five minutes | nothing |
| Your own account in Pacer, and the line that makes you staff | 8 | ten minutes | nothing |
| **A backup, every day**: an encrypted disk; the program *rclone* with a key of its own that may read the films (another that may write, only to bring them back) | 9, for `pacer` from the first guest on; for `pacer-try` once, to have done it | an hour the first time, then **ten minutes a day, for good** | the disk |
| A copy of the sheet, kept where the backups are | 6 | a minute | nothing |
| **Who reads the reports**, two people by name, and how soon ([OWNER-CHOICES.md](OWNER-CHOICES.md), 6): both texts say it | 6 | yours | their time |
| Whether old films shrink or go to a cheaper store ([OWNER-CHOICES.md](OWNER-CHOICES.md), 12 and 14) | before 11: easy to say in the terms then, hard later | yours | of what films cost with 10,000 drivers after a year: shrinking them saves up to three quarters, if nobody watches the old ones; the cheaper store a quarter to two fifths |
| **Turnstile**, the small window that asks whether a person is there ([OWNER-CHOICES.md](OWNER-CHOICES.md), 9, recommends it before strangers come): a key for the sheet, a second secret, a second address `check.` (section 8) | before 11 | half an hour | nothing |
| Whom to call when a report is about a crime against somebody's life or safety, or a child; and what happens at the second alert ([OWNER-CHOICES.md](OWNER-CHOICES.md)) | before 11 | yours, with somebody qualified | nothing |
| Somebody to try it with: two mail addresses, two phones, one an iPhone | 10 | an evening | nothing |

**A month in all**: $5 for the two copies and some friends; about $12 with 1,000 drivers in the first month and $95 after a year, nearly all of it films (section 5). VAT and the domain come on top, and the ten minutes a day. **Nothing caps this**: one person who means harm can cost $2 to $6 a day from one connection ([OWNER-CHOICES.md](OWNER-CHOICES.md), 8), and what logs cost has not been read. **An evening** for steps 1 to 9 with `pacer-try`, half of one for `pacer`.

**What becomes public**, and when. With step 3 that the domain is taken (Cloudflare keeps your name and address out of the public register where the ending allows it: look at it before you pay). With step 7 the texts, **with that name and address in them**, and the address of each copy, `try.` too, in the public lists of certificates: whoever finds it can open the page and make an account. From then on the `contact` address, and what
is put in: **a new lap, its film and its place are for everybody unless its driver chooses otherwise** (your own first one too), and a club, with its people and planned days, can be read without an account ([OWNER-CHOICES.md](OWNER-CHOICES.md), 3 and 5). Not public: the sheet, the secret, the database, films that are not shared for everybody.

**1. The program on your machine** (here; five minutes). The first two lines make a folder of your own and go into it; it may be another, but not on the Desktop, nor in Documents, iCloud Drive, Google Drive or another that a program carries to the cloud: later everybody's messages lie in it, and what such a program does to a database that is open nobody has tried. A space or an umlaut in its name does no harm:

```
mkdir ~/pacer-home
cd ~/pacer-home
git clone --branch web/main https://github.com/eenndan/pacer.git pacer-release
cd pacer-release/web && npm install
cd ../server && npm install
```

`npm install` may say in yellow that install scripts were blocked or are not covered: none is needed.

From now on **every command is typed in this folder, `pacer-release/server`**. In a new terminal, tomorrow too, first: `cd ~/pacer-home/pacer-release/server`. wrangler may recommend another program, `cf`: it is not needed.

**2. See it run** (here; two minutes, free): `npm run dev`. For a minute and a half there is nothing or yellow warnings, which do no harm, here and later; when it says "Ready on" open http://localhost:8787. Invented drivers, nobody else can reach it. To sign in, any invented mail address will do: no mail is sent, the page shows the code itself. What you make there is still there after the next start. Ctrl+C ends it. Then what may go wrong later, made to happen: `npm run trouble`, four to five minutes. Its own lines begin with `ok`.
The last one says that it was all of it. If one begins with `FAIL` here, or in step 8, go no further with this version (in step 6 it is only a question that wants another answer): show that line to whoever makes the versions, which is Claude in this repository.

**3. The account** (theirs). At dash.cloudflare.com: an account that belongs to whoever answers for the data, two-factor sign-in, a second person who can get in; the plan **Workers Paid, $5 a month**; a **domain** (Domains, Register; what it costs depends on its ending, a year at a time; one you have already is moved there by "Add a domain", **with the website and the mail that are on it**: they go on only if every entry of the old place is taken along. A new domain, used for nothing else, spares you that). It asks for a card.
Under Notifications one for what is spent, to your own mail. Then `npx wrangler login`, which opens the browser and asks whether this program may act for you; `npx wrangler whoami` says who you are to it, and your **account id**, which section 7 wants.

**4. The one for trying first, then the real one.** Steps 5 to 9 are done **twice**: once with the name `pacer-try` and an address of its own (`try.` before yours), and when all of it was good there, with `pacer`. The second one costs nothing more than what is asked of it. Below it says `pacer`: type `pacer-try` the first time, in every place, so that the bucket is `pacer-try-media` and the sheet `.release/pacer-try.json`. Mail alone is taken up once, for the domain; both send from it.

**5. A place for the data** (theirs; free as long as there is little in it). `--jurisdiction eu` keeps it in the European Union; leave it out where it may lie anywhere. **It cannot be changed later**, nor can the name.

```
npx wrangler d1 create pacer --jurisdiction eu
npx wrangler r2 bucket create pacer-media --jurisdiction eu
npx wrangler email sending enable your.domain
```

If the second says that R2 is not enabled: in the dashboard, R2, enable it (it may ask for the card once more), then the second line again, and it alone. If the first two ask whether to write into `wrangler.jsonc`: no. The first prints a `database_id`: the next step wants it. The third takes the domain up for mail and puts what is needed for it into the domain; `npx wrangler email sending dns get your.domain` shows it. 3,000 mails a month are in the plan, then $0.35 a thousand.
A new account may send few a day: ask Cloudflare for more before you invite people (in the dashboard, under Email or by a support ticket), for without its code nobody gets in.

**6. The sheet** (here; an hour the first time, for it is what you decide). `npm run release -- new pacer` makes `.release/pacer.json`, and `npm run release -- form pacer` shows it as a page to fill in: open the address it prints. For now the first part is enough. The `database_id` of step 5 goes there too. (It is a file like any other: who prefers a text editor finds each line in it by the same name; the folder's name begins with a dot, so the Finder hides it.)
Then `npm run release -- check pacer`. It names each question that is open and each answer that will not do. Where all will, it makes the settings for Cloudflare, the page, and the two texts out of our drafts and your answers; packs all of it as it would be sent, starts it **on your machine** with an empty database, looks at it as a stranger would, and prints the commands of step 7. It sends nothing, and there is no secret in any of these files. **Read the two texts now**, `terms.html` and `privacy.html` in `.release/pacer.page`, by a double click: they go out in your name.
With new answers, or a newer version, `check` once more; `ready` says so too. **Is it out already, then the second command of step 7 as well**: until it is sent again people read the old answers. A text that says something else needs another day in "From which day the two texts hold": then everybody is asked again. The folder `.release` is not in git: keep a copy of the sheet.
**As an exercise, before there is an account**: `npm run release -- new exercise`, `npm run release -- form exercise`, with any address you might take and any name, and a `database_id` that `node -p "crypto.randomUUID()"` makes up. At the end `check` says that this was the exercise, and prints no commands; `ready` is not for it. Afterwards: `rm -r .release/exercise.*`.

**7. Out** (theirs). The commands it printed, one after another:

```
npx wrangler d1 migrations apply pacer --remote --config .release/pacer.wrangler.json
npx wrangler deploy --config .release/pacer.wrangler.json
npx wrangler secret put CODE_KEY --config .release/pacer.wrangler.json
```

The first makes the tables, more than fifty steps; it lists them and asks whether to go on: yes. If one fails, that one is undone and those before it stay: see "What goes wrong". The second sends the program; until everything it needs is there it answers "Pacer is not open yet." to everybody. The third asks for a secret: make one with `openssl rand -hex 32` in a second terminal, another for each of the two copies, paste it (it shows as stars, or not at all), and **keep it where your passwords are**:
it is typed once, and never again with later versions.

**8. Look** (theirs). `npm run release -- look https://your.address`: every line has to begin with `ok`. A new address takes some minutes. Where it says that something is missing, `npx wrangler tail --config .release/pacer.wrangler.json` in a second terminal, open the page once more, and read what stands after "missing".
Then sign in with your own mail address, and choose your name. No code after five minutes: "What goes wrong", at "No codes arrive". **You are staff** by one line, with your **Username** in it, not your name: as it stands behind the @, without the @ (it is the only way, and the first thing to do, for staff is who is told when something is wrong):

```
npx wrangler d1 execute pacer --remote --config .release/pacer.wrangler.json --command "UPDATE users SET staff = 1 WHERE handle = 'yourusername'"
```

Reload, open Settings. **There has to be "Reports" now**; if there is not, the username was another one, and the line changed nobody without saying so. There, under Server: "The clean-up has never run" goes within half an hour, the line about the backup after step 9.

**9. The first backup, read back** (theirs, and here): section 7, "Once, before the first", then "Every day". Do it before the first guest, not after. Then two answers more on the page of step 6: the alerts of step 3, and who makes the backup. `npm run release -- ready pacer` has to say "FOR PEOPLE YOU KNOW: READY" now.

**10. Try it with two people** (theirs), on `pacer-try`, with two mail addresses and two phones. `npm run try` cannot do this for you: it signs in by name and writes into the database by itself, and out there neither is possible, on purpose. By hand, then:

- [ ] Both sign in by a code that came by mail, and add a passkey. One signs out, and in again with it.
- [ ] One shares a lap with its video; the other finds it, watches it, likes it, writes something under it.
- [ ] The other reports it: a mail comes to staff within a quarter of an hour, staff hides it, and it is gone for the other.
- [ ] One sets a lap to private: the other cannot open its address any more. One deletes one.
- [ ] One closes the account: the other finds nothing of them. They sign in again and have it all back. Then for good.
- [ ] All of it once on an iPhone, with the page put on its Home Screen.

**The one for trying stays open to whoever finds it.** Where you do not want that between two versions: `npx wrangler delete --config .release/pacer-try.wrangler.json` takes the program and its address away, and the database and the films stay. To have it back: the last two commands of step 7, with a new secret (not tried).

**11. Open it.** Steps 5 to 9 with `pacer`. Whoever has the address can make an account: there is no way yet to let in only who is invited ([OWNER-CHOICES.md](OWNER-CHOICES.md), 2). For friends that will do, once `npm run release -- ready pacer` says that it is ready for people you know. Before you give it to strangers: what it still names for anybody, and sections 6 and 8. What the page of step 6 has under "Films nobody watches" is easy to say now, and hard once there are films. In the first week look once a day at Settings, Reports, Server (your address with `/#/staff?health` behind it).

**12. Every newer version**. Does it run on your own machine alone (step 2)? Then not this, but [A server of your own, brought up to date](#a-server-of-your-own-brought-up-to-date). For the copies at Cloudflare: a backup (section 7). Then `git pull`, `npm install` in `web` and in `server`, `npm run release -- check pacer-try`, and the first two commands of step 7 for `pacer-try`, look at it, and the same for `pacer`. **The migrations always before the deploy**: a program that is there before its tables answers "not open yet" until they are.

### What goes wrong

The server tells staff itself, by a mail with the subject "Pacer: the server needs somebody": as it begins, and once a week as long as it lasts. All of it was made to happen by `npm run trouble`, on this machine; how Cloudflare itself behaves then is from its pages.

| the mail, or what you see | what it is | what to do |
|---|---|---|
| "The clean-up has stopped" | What comes every quarter of an hour did not come for an hour. What is over is over for everybody all the same, and who closed the account stays hidden; but nothing is deleted, not even who left more than 14 days ago, and staff hears of no reports | The dashboard, Workers, `pacer`, Settings, Triggers: there has to be `*/15 * * * *`. Is it there, "View events" beside it lists the last runs, and an error is marked as one. Then `npx wrangler deploy --config .release/pacer.wrangler.json` once more, **only if you have not done `git pull` since you sent it last**; else do step 12, or a newer program is out before its tables. It takes up to a quarter of an hour. Does it still not come: `npx wrangler tail`, and show what it says as in step 2. The first one does all that waited, three days of it in less than a second here; nobody is told anything twice |
| "The clean-up ran, but not all of it: ..." | One step failed; the others went on. It is tried again each time | `npx wrangler tail`, wait for the next quarter of an hour, read what stands after its name. Gone in the next hour: nothing |
| "The database is 80% full" | 10 GB is all it can hold, and nobody can buy more. From 90 % on new accounts can save nothing, from 95 % on nobody can share a lap: they are told why, and signing in, words, taking everything along and leaving go on | Nothing to type. Settings, Reports, Server says how full it is and what there is. At 80 % there are months left (section 5): that is the time to ask for the laps to be put into several databases, which is work on the program, for Claude in this repository. Deleting makes room at once |
| Nothing can be saved at all, "There is no room on this server" | It is full to the brim. All can be read still, and an account be deleted at once; closing it for 14 days, and new codes, need room | Whoever looks after it deletes what can be spared, then as above |
| The line about the backup: that there is none, or none for more than a day | Nobody noted one (section 7) | Make one |
| "... files do not go with the rows there are" | Files and database are not of one another. Nothing was touched | Is `bucket_name` in `.release/pacer.wrangler.json` the right one? After reading back a backup: were the files put back too? |
| A migration failed | That one is undone, those before it stay, and the program that is out goes on as it was, for it does not know the new tables | Type `d1 migrations apply` again: it goes on where it stopped. The same failure again: deploy nothing, and show its text as in step 2. Where the newer program was sent already, everybody reads "not open yet": `npx wrangler rollback --config .release/pacer.wrangler.json` takes the one of before |
| "Pacer is not open yet." | Something it needs is missing (section 0), or its tables | `npx wrangler tail`, open the page, read "missing". It opens by itself within a minute once it is there |
| No codes arrive | The mail | The dashboard, Email: what was sent, what came back, and whether the day's number is used up. Passkeys go on |
| Something is deleted that should not be | A mistake, ours or yours | Section 7, "Back": the sooner the less is lost |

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

**What it starts without**: Turnstile, the rate limits and an address to write to (`CONTACT_MAIL`; the sheet of step 6 asks for one all the same). The server is open without them; its log says once what is missing for strangers, and `#/staff?health` goes on saying it.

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
- [ ] The database: `npx wrangler d1 create pacer --jurisdiction eu` if the data is to stay in the EU. A jurisdiction **cannot be changed later**.
- [ ] The bucket: `npx wrangler r2 bucket create pacer-media --jurisdiction eu`, never public: files are handed out by `/media/`, which asks who may see them. **No bucket lock on it**: a locked file cannot be deleted, not by us either, and who closes the account is promised that theirs is. If the owner says so (OWNER-CHOICES 14), its rule for films older than 30 days: [film-cost.md](research/film-cost.md).
      The binding then needs `"jurisdiction": "eu"` too: `release.mjs` writes it. Not changeable later either.
- [ ] The Durable Object `Live` needs the same thought: `idFromName` is called without a jurisdiction today (it holds connections, no contents).
- [ ] Mail: the domain taken up in Cloudflare Email Service (SPF, DKIM, DMARC), a `send_email` binding named `EMAIL`, and `MAIL_FROM`. A new account has a
      low daily quota that Cloudflare does not publish: ask for more before opening, since without a code nobody gets in.
- [ ] Secrets: `CODE_KEY`, by `wrangler secret put`; with Turnstile `TURNSTILE_SECRET` too (section 8).
- [ ] For notices on a phone while Pacer is closed (OWNER-CHOICES 29), and only then: "on" in the page of step 6, for the privacy text has to say it, `check`, the deploy, and `node scripts/push_key.mjs | npx wrangler secret put PUSH_KEY --config .release/pacer.wrangler.json`, which `check` prints too. Without it there are none. With another key every device has to be switched on again.
  Taken away again (`npx wrangler secret delete PUSH_KEY --config .release/pacer.wrangler.json`) nothing is sent any more.
- [ ] A second, separate environment to try releases on, with its own database, bucket and name.
- [ ] A spending notification in the dashboard, and a token for releases that can do this Worker and nothing else.

## 3. What in the code still assumes this machine

`npm run release -- check` writes all of the first three lines out of the sheet (step 6): `wrangler.jsonc` itself stays as it is.

| where | today | needed |
|---|---|---|
| `server/wrangler.jsonc` `database_id` | zeros, on purpose | the real id, best in an environment of its own (`env.production`) |
| `server/wrangler.jsonc` `r2_buckets`, `name`, no `routes` | local names | the bucket with its jurisdiction, the domain as a custom domain, `workers_dev` and preview addresses off |
| `vars.STAGE` | `"shut"`; `scripts/dev.mjs` alone says `local` | anything but `local` (section 0) |
| `server/src/mail.ts` | sends through the binding `EMAIL`, tried with wrangler's stand-in alone | a mail that arrives, tried on the second environment |
| `server/scripts/seed.ts` | 210 invented laps and their drivers | not to be run on a real database. Tracks then start empty; the sample's have `sample = 1` |
| `server/scripts/staff.mjs`, `keep.mjs` | write to a local file | the first staff by step 8; backups as in section 7 |
| `server/migrations/` | applied at each start | `wrangler d1 migrations apply --remote` before the Worker that needs them; each one must also suit the Worker before it. A Worker made by `release.mjs` knows the names of its own (`NEEDS`), and answers 503 until all are there |
| `server/src/limit.ts` | every twentieth question writes a row in D1 | something in front of it (sections 5 and 8) |
| clips up to 100 MB in one request | no limit locally | exactly the most that Cloudflare's Free and Pro plans take in one request: larger ones would need uploads in parts |
| cron, every quarter of an hour | by hand under `wrangler dev` | runs by itself; when it has stopped or a step of it failed, staff is told by mail, also by whoever asks something next ("What goes wrong") |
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

**For 100, 1,000 and 20,000 drivers** (SRV-99, 2026-12-29, measured anew, *an estimate* all the same): **$5.5, $13 and $244 in the first month; $13, $92 and $1,838 in the twelfth**, as clips are kept: from 1,000 drivers on they are half of it in the first month and nearly all in the twelfth. Line by line, with what is supposed:
[many-drivers.md](research/many-drivers.md), "A Sunday evening, a race day, and what a month costs"; to suppose something else: `node server/scripts/month.mjs`.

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

There are drafts of both, in plain words and held against the program ([DRAFT-PRIVACY.md](DRAFT-PRIVACY.md), [DRAFT-TERMS.md](DRAFT-TERMS.md); SRV-102): no lawyer has read them, and what is the owner's stands open in them, listed at the top of each.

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

There are two, and both are needed. **Time Travel** is theirs and there by itself: the database as it was at any minute of the last 30 days (Workers Paid), but in the same account, and without a single film. **A copy of your own** is somewhere else, and has the films.

The copy has everybody's address and messages in it: on an encrypted disk (FileVault does), in no cloud folder, and none older than 30 days, for that is what is promised to whoever leaves (`COPIES_DAYS`, `server/src/leaves.ts`).

**`pacer` and `pacer-try` have a folder each**, `~/pacer-copies/pacer` and `~/pacer-copies/pacer-try`. Never the one's films into the other's folder: what the second does not have would be taken for deleted, and moved away. `pacer-copies` itself is called so for both.

**Once, before the first** (theirs):

1. The folder: `mkdir -p ~/pacer-copies/pacer/files`.
2. *rclone* (rclone.org, free): wrangler cannot copy a bucket, and this can. On a Mac with Homebrew `brew install rclone`; else as it says there.
3. A key for it: in the dashboard, R2, "Manage API tokens", a new one, **object read only**, for these two buckets alone, `pacer-media` and `pacer-try-media` (these two names stay as they are. The first time round `pacer-media` is not there yet: make it now, by the second line of step 5 with that name, and leave that line out later: one key does for both, and numbers 2 to 4 are done once). It shows an *access key id* and a *secret access key*, the second only once.
4. In one line, with your account id (step 3) in place of `<account id>`, the `<` and `>` too, and the key in place of each `...`; without `.eu` for a bucket that is not in the EU:
   `rclone config create r2 s3 provider=Cloudflare no_check_bucket=true access_key_id=... secret_access_key=... endpoint=https://<account id>.eu.r2.cloudflarestorage.com`
   It keeps them in a file of its own on your machine.
5. Whether it works: `rclone lsf r2:pacer-media --max-depth 1` lists some names, or nothing where there is no film yet, and no error.

**Not tried here**: rclone is not on this machine, and the lines are from what is known of it and of Cloudflare.

**Every day** (theirs, but for the third command). Put your own date in place of the one here, in the first three lines. **One after another, never all four at once**: the first asks whether to go on (yes), and would take the next lines for the answer. The fourth only when the third has ended with "It is good.":

```
npx wrangler d1 export pacer --remote --config .release/pacer.wrangler.json --output ~/pacer-copies/pacer/2027-01-31.sql
rclone sync r2:pacer-media ~/pacer-copies/pacer/files --backup-dir ~/pacer-copies/pacer/files-gone/2027-01-31
npm run away -- ~/pacer-copies/pacer/2027-01-31.sql --files ~/pacer-copies/pacer/files --state ~/pacer-copies/look
npx wrangler d1 execute pacer --remote --config .release/pacer.wrangler.json --command "INSERT INTO upkeep (k, v, at) VALUES ('backup', '{}', unixepoch() * 1000) ON CONFLICT (k) DO UPDATE SET at = excluded.at"
```

- The first takes everything out of the database as text. **While it runs nobody else can ask the database anything**: at night, therefore. How long that is with much in it nobody has measured.
- The second copies what is new among the films; what is no longer there goes into a folder of its own by that day, in case it was a mistake of ours. What goes out costs nothing.
- The third is what makes a backup of it: it reads the copy back **on your machine**, holds it against itself (whole, every row with what it hangs on, every film as long as it was, no row larger than Cloudflare takes back) and says how many drivers, laps, comments and clubs there are. Do they look right? `npm run dev -- --no-seed --port 8791 --state ~/pacer-copies/look` shows them, at http://localhost:8791. **Then delete that folder**, or the next day's stops at it: `rm -r ~/pacer-copies/look`;
  and in `~/pacer-copies/pacer` each `.sql`, and each folder in `files-gone`, whose day is more than 30 days ago. **Never `files` itself**: those are the films of today.
- The fourth notes that there is one. Without it staff is told after 26 hours that there is none, by a mail "Pacer: the server needs somebody", and once a week from then on. From `pacer-try`, where one backup is enough, that mail means nothing.

**Kept with the copies**: `.release/pacer.json`, and the version that is out (`git log -1 --format=%h`). **Kept apart from them**, where your passwords are: `CODE_KEY`.

By hand that is ten minutes a day, and will be forgotten: the mail says so when it is. A program that does it each night needs a machine that is always on, and a token that can read everything: **not built**.

**Back, a wrong step of today** (theirs): the database to a minute before it. It overwrites the one there is, and what was done since is gone. Where that minute is before the last migration, the first two commands of step 7 come after it. First note where you are, for that is the way forward again:

```
npx wrangler d1 time-travel info pacer --config .release/pacer.wrangler.json
npx wrangler d1 time-travel restore pacer --timestamp 2027-01-31T14:05:00Z --config .release/pacer.wrangler.json
```

The time is that of the world's clock (UTC, the `Z` at its end): in central Europe an hour behind the clock on the wall in winter, two in summer.

**Back, all of it is lost** (theirs, tried here with the same two files): a new database and, where the files are gone too, a new bucket (step 5; where the old ones are still there, under other names, which go into the lines `database` and `bucket` of the sheet, and into the commands below), its `databaseId` in the sheet, `npm run release -- check`, and then, **in place of the first command it prints**, for the tables are in the copy already. The second line here brings in only what is newer than the copy, and says so if that is nothing:

```
npx wrangler d1 execute pacer --remote --config .release/pacer.wrangler.json --file ~/pacer-copies/pacer/2027-01-31.sql
npx wrangler d1 migrations apply pacer --remote --config .release/pacer.wrangler.json
rclone copy ~/pacer-copies/pacer/files r2:pacer-media
npx wrangler deploy --config .release/pacer.wrangler.json
npx wrangler secret put CODE_KEY --config .release/pacer.wrangler.json
```

`rclone copy` wants a key that may write, made as the other and deleted afterwards. `CODE_KEY` is **the same as before**; where the program itself was not lost it is still there. Is it lost: a new one will do, and codes that are on their way are void.

**After either of the two** say so to the server, with the time the data is of, by the world's clock too. Staff see it then under Server, and the files are held against the rows at once, not some time that day:

```
npx wrangler d1 execute pacer --remote --config .release/pacer.wrangler.json --command "INSERT INTO upkeep (k, v, at) VALUES ('restored', json_object('of', unixepoch('2027-01-31 14:05:00') * 1000), unixepoch() * 1000) ON CONFLICT (k) DO UPDATE SET v = excluded.v, at = excluded.at; DELETE FROM upkeep WHERE k = 'sweep'"
```

- **Who closed the account after the copy was made is open again in it.** Closing leaves a note beside the films, `left/`, with an id and a day and nothing else, for 31 days; the first clean-up closes them again until the same day as before, and deletes who did not want to wait. **Until it has run, a quarter of an hour at most, everybody sees them.** Without the files of today (the bucket lost too, and an older copy of it) nobody knows who they were.
- **The rest that was taken back since is there again too**, and no program knows of it: a lap that was deleted or made private, a comment, somebody blocked, what staff hid and whom they shut out. A lap whose film was deleted says that the film is missing. Write to everybody: what the day was, and that they look at what of theirs is to be seen. Staff goes through its mails since that day.
- What was over between that day and now is done by the first clean-up. Who had the account closed then, and came back since, is closed again: they sign in and have it back; where their days would be over by now they get fourteen new ones.
- The two may not match otherwise. A look through all files once a day puts that right (`server/src/sweep.ts`; 5,000 files a quarter of an hour, so 4.8 million take ten days):
  a lap whose film is gone says so, and its driver can make it again; a file without a row is kept for 30 days, as long as the database can still be taken to a day on which it had one,
  and then deleted. Where most of a stretch does not match, it is the wrong bucket or database: nothing is touched, and staff are told.
- **R2 itself has nothing like Time Travel**: a film deleted by a mistake of ours is gone but for your own copy. A lock on the bucket would keep it, and would keep everything of who has left as well: not that (section 2).

- [ ] The whole of "Back, all of it is lost" carried out once with `pacer-try`, timed, and written down, before the first real user.

**A backup read back, here** (`npm run trouble`, 2026-12-28): 151 drivers, 916 laps, 40,174 comments, 106,944 rows in 70 tables, 27 MB, exported by wrangler, read into an empty server in seconds: every count as it was, and 61 answers and files as before to people still signed in: their club, its members, comments, messages, pictures, films. Who had closed
the account before stayed hidden; who closed it afterwards was open again, and closed by the first clean-up.

**Proved on this machine** (`npm run recover` in server/, 2026-12-25): 428 people, 4,228 laps and 156,618 rows saved in about 2 s, deleted, back in about 1 s, with every row, 87 answers and
every film as before and everybody still signed in. The server struck down (SIGKILL) in the middle of an upload, after a deletion before its files went, at six moments of closing an account, and in the
middle of a migration: nothing was half done, and what was left over went with the next clean-up. A copy from before a migration comes back under the newer server. This is the simulator's
SQLite and files: it proves our order of writing and our clean-up, not Cloudflare's Time Travel, which only a second environment can.

A year of 20,000 drivers, 6.6 GB, takes `keep.mjs` two minutes each way (SRV-99, [many-drivers.md](research/many-drivers.md), "A year on"). On Cloudflare that is not measured.

**From an older version** (`node scripts/older.mjs dc1ce3e` in server/, 2026-12-27; `dc1ce3e` is batch 49). The server of batch 49, taken out of git, filled a folder of its own by its own trials (181 people, 247 laps with films, voices, messages, duels,
days, reviews, 231 files), was stopped, and its folder was saved by its `keep.mjs`, put back by today's and opened by today's server. The migrations then due (0078 to 0092) took 6 s. Every row and every value of every table was there, and 24 people, still signed
in, had 404 answers and files as before, also after three rounds of the clean-up. With 157,592 rows it took as long. Run again by SRV-102 up to 0102, eleven migrations in 10 s: the same result. A migration that loses three comments and changes two messages is found by it. Run it again with the commit the running server is at, before each step to a newer one.

### A server of your own, brought up to date

For a server on your own machine that is in use (SRV-102); it needs no account. In short: stop it, `git pull`, `npm run update`, start it. **Not tried: your own folder.** Rehearsed on made-up folders of batches 37 (the first with a server, 2026-12-25), 48, 58, 60, 63, 64 and 68, there and back, the last and the 60th on a real Mac too (one of GitHub's, macOS 15), and on Linux with a browser that had the old app open, and walked by somebody who had only this text: nothing that was sent was lost. What is half written in an open page may go as it is loaded anew: send it
first. **Who is posting a lap just then** loses nothing: the page says "The server doesn't answer", keeps the words, and "Post" again puts it there, once; a film that is being cut goes up by itself. Only a page that is closed meanwhile has no film for its lap, says so, and how to make it. The server is off for some minutes.

1. Stop the server: Ctrl+C where it runs. Then, in the same folder: `git pull`. It takes what is new on the branch you are on (`git branch --show-current` names it: `web/main` if you began by step 1 above, `main` if you cloned without naming one). Where git says that your own changes would be overwritten: `git stash`, and again.
2. In the same folder, `server/`: `npm run update`. It takes a copy, updates a second copy, opens that and looks at it, and only then touches yours. One to three minutes, longer with many films; after some weeks away no longer than after a day. Yellow warnings in between mean nothing: the last lines count. Where you changed files of the checkout, or are on no branch, it says so and stops before it begins. "Missing script: update": the branch you are on has it not yet: `git switch web/main`, `git pull`.
3. **UP TO DATE**: go on with 4. **NOT UPDATED**: yours is as it was, and above it stands why; type the line it ends with, start the server, and the old version runs again.
4. Start the server as you always do (`npm run dev`, with your `--port` if you use one). Then in every browser and on every phone: load the page anew, wait a minute, load it anew once more. The first time still shows the old app, which works meanwhile.
5. Look for what you know: your laps, a film, your last message. Some things look different or stand elsewhere: above UP TO DATE stand ten things that are new since your version, and the line that shows all of them. Those of the last seven days, at any time: `npm run new`.
6. **The way back**, for as long as the copy is there: stop the server, `npm run update -- back`, start it, and load the page anew twice as above. That first start takes up to two minutes, and until then the page says that the server doesn't answer. Your folder is then as it was before step 2. **What was done since is not in it**: it is saved
   beside the copy, in a folder `since-…` whose name it says, but nothing brings the two together. So go back on the first days, or not at all.
   To read in it, **once you are on the newer version again**: `node scripts/keep.mjs restore <that folder> --state ~/pacer-copies/look`, then `npm run dev -- --no-seed --port 8791 --state ~/pacer-copies/look` and http://localhost:8791; afterwards `rm -r ~/pacer-copies/look`.
7. After a way back, before the next `git pull`: the `git switch …` it told you. Forgotten, git says "You are not currently on a branch". Back in the very first version with a server (2026-12-25) the library is empty: it does not find the recordings that were opened in the browser. They are there again with the newer one; do not clear the browser's data.
8. Each update makes a copy, `~/pacer-copies/update-<day>-<time>`, with everybody's address and messages: an encrypted disk, no cloud folder. Delete it, and older ones, once the new version has run for some days, 30 at most. A `since-…` in it goes with it: read it before.
9. Where the server was started with `--state <folder>`, both commands need it too: `npm run update -- --state <folder>`, `npm run update -- back --state <folder>`. Another disk for the copy: `--copies <folder>`.
10. Never start the older version on a folder that the newer one has opened, but by the way back: there is no other.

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

"The way through", steps 5 to 11, is the day. Besides:

- [ ] All of `npm run try` on a fresh state **here** (`npm run dev -- --fresh`, then `npm run try` in a second terminal), with the version that goes out. Not against the server out there: step 10 says why.
- [ ] The log line `ready` looked for (`npx wrangler tail`): it names what is missing for strangers.
- [ ] Somebody watches errors, mail that bounces, cost and reports in the first week; how to go back (`npx wrangler rollback` takes back the Worker, not the database; no further back than SRV-99 once that has been out for a week, as laps are written short from then on).

Sources: Cloudflare's pages on pricing and limits of [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/)
([limits](https://developers.cloudflare.com/d1/platform/limits/), [location](https://developers.cloudflare.com/d1/configuration/data-location/)), [R2](https://developers.cloudflare.com/r2/pricing/),
[Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Email Service](https://developers.cloudflare.com/email-service/platform/pricing/) and [Turnstile](https://developers.cloudflare.com/turnstile/plans/).
