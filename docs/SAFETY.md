# Safety of the online app: a review before it is opened to the public

SRV-91, 2026-12-26. Looked at as somebody would who wants what is not theirs: the server (`server/src`, all of it), the page as it is built for it (`web/online`, and what of `web/src` shows
other people's words), and the repository with its history. By scripts against servers on 127.0.0.1, with made-up people. **Nothing was tried on Cloudflare's own network**, and no
person from outside has looked: both are still to do before strangers come in (below).

In short: no way was found into somebody else's account, and none to a private or followers-only lap, film, message or note. Seven smaller things were found and mended. What is left is mostly about
many accounts and much noise, which needs a decision and Cloudflare's own tools, not code alone. SRV-98 did what code alone can (below).

## Who may see what

Everything is asked by a list of questions (`server/src/methods.ts`, some 245 of them) and files under `/media/`. Who may see is decided in one place (`server/src/see.ts`) and never
by the page. Whatever is not theirs is answered as what never was, in the same words.

| | signed out | signed in | follows | blocked | left the club, group or day | account closed |
|---|---|---|---|---|---|---|
| public lap; its film, first picture, telemetry | yes | yes | yes | no | yes | as signed out |
| followers' lap; its film, first picture, telemetry | no | no | yes | no | only if following | no |
| private lap, or one staff hid, or a deleted one | no | no | no | no | no | no |
| a track nobody but its driver has a lap on: name, line | no | no | no | no | no | no |
| comparison, collection, story | as it says, and never wider than its laps | | | no | as it says | as signed out |
| the voice in a comparison or a message | with what it was said in | | | no | no | no |
| conversation and its messages | no | those in it | those in it | not from whoever blocked | no, the earlier ones neither | no |
| a day: who, which laps | by its link: public laps only | those asked or in it | those asked | no | may come back while whoever asked is in it | by its link |
| what is said in a day | no | those in it | those in it | no | no | no |
| review asked of somebody, or of a club | no | those asked | those asked | no | no | no |
| review asked of anybody | yes | yes | yes | no | yes | as signed out |
| duel | once accepted | once accepted | once accepted | no | – | as signed out |
| club: people, days, notes, laps it has | yes | yes | yes | not of who blocked | yes | as signed out |
| a review nobody asked for: its words, and that there is one | no | its driver and who wrote it | its driver and who wrote it | no | – | no |
| a race day of a club | no | those in the club | those in the club | without who runs or typed it, where that is who blocked | no | no |
| who said that they looked at a collection | no | its maker; oneself of oneself | as before | no | – | no |
| a report, with why in ten words | no | staff; whoever made it, their own. Never whose it is about | as before | no | as before | its words go |
| goals, drafts, saved laps, whom one muted or blocked, address, devices | no | own | no | no | no | no |
| take everything out | no | own | own | own | own | no |
| counts, ranks, gaps, search | of what this reader may see, and of nothing else | | | | | |

**How it is held.** `server/scripts/try/rights.mjs`: laps of ten kinds against every question that reads, for five readers, and files whole, by their head, in part and by their tag. New:
`rights_things.mjs`: all that is not a lap, for seven readers, among them one who left the club, the group and the day, one who followed and was then blocked, and the browser of a closed account; 3,367
answers looked through, and every way in by an id. `shut.mjs`: somebody staff shut out. `gone.mjs`: a closed account is in no table. All of it runs in CI, and a new question is taken in by itself.

**A blocked driver who signs out sees what everybody sees.** Public is public. That is so everywhere, and blocking can only mean that the two do not meet.

## Found and mended

Each with a test that failed before. None was used by anybody: the app has never been public.

| # | what | since |
|---|---|---|
| 1 | The name of a track only its driver knows could be told to somebody who had its id, by asking for a duel there; and the id of a driver's hidden home track was given where people are found by name | `rights.mjs` |
| 2 | Outside of a developer's machine the server answered plain http as well as https, and a session begun so could be read on the way. Now the page is sent to https and nothing else is answered, and browsers are told to ask so by themselves | `conditions.mjs` |
| 3 | The session cookie could be set by any other address under the same domain, so that somebody would go on in an account that is not theirs. Over https it has a name now that browsers let only this very address set | `conditions.mjs` |
| 4 | What a camera or an editor writes into the description of a film's sound, or into a film packed as `avc3`, was kept, a place too. It is blanked as everywhere else in the file. Films by ffmpeg play to the same bytes as before | `laps.mjs` |
| 5 | To react to a message in somebody else's conversation gave away that there is such a message (not what it says) | `rights_things.mjs` |
| 6 | Messages, comments, new conversations and follows had a limit for a minute or an hour and none for the day; the live line had none at all | `hostile.mjs` |
| 7 | One line of the log carried an error's text as it came. It goes through the same filter as all others | – |

## What was looked at and holds

- **Signing in.** A code has six digits, or twelve after the first 20 of a day, lives ten minutes, is good once, dies after five tries, and works only with the number that the browser that asked for it was given. Whether an address has an account is told to nobody before the
  code is right (but see 2 below, of a shared computer). Passkeys are checked by a library of known standing (`@simplewebauthn/server`), against a question that is good once.
- **Sessions.** A random secret that scripts on the page cannot read; the database has its hash alone. 90 days from its last use. A new sign-in is a new session, the old one ends. "Sign out everywhere else" and shutting an
  account end them at once, open pages too. Changing the address, passkeys, taking everything out and closing the account ask for proof that is under ten minutes old. After signing out nothing of the last answers is left in the browser (looked at in
  Chromium, six times of six).
- **Another site asking in somebody's name.** Every question, upload and live line must come from the page's own address. Links that invite only open a page: whoever follows one says yes themselves.
  There is no link that recovers an account or signs in.
- **What people write.** Names and texts are cleaned of what cannot be seen or turns the text around, and are put on the page as text everywhere. No page writes other people's words as HTML; every link is built from an id. The
  page's policy lets no foreign or written-in script run, no frame around it, and nothing be sent elsewhere.
- **Files.** Known by their content, not by their name; at most 100 MB, 5 GB a person. A picture keeps nothing a camera wrote, a film neither, and a film with a third track (a camera's own file has GPS there) is refused.
  A `.pacerlap` or a backup is read as a stranger's (`web/src/social/hostile.ts`, `web/src/demux/hostile.ts`): broken, cut and very large ones are refused with a line. Files are handed out as
  the type they were found to be, and browsers may not guess another.
- **The database.** Every value goes beside the statement, never into it (`server/src/sql.ts`).
- **The log** has the name of the question and the kind of the error. No address, no handle, no text, nothing of what was asked.
- **Closing an account** takes all of the person out of everybody's sight at once; for 14 days they alone can bring it back (SRV-102.13), then nothing of them is in any table (`gone.mjs`, `left.mjs`: five other readers, every question that is read, at each step). Of an account staff shut, a code made from its address for 180 days.
- **Deleting a lap** takes its film, its telemetry and all that was said about it at once, the file with the next clean-up. What names it stays with an id that leads nowhere: a message or story it was sent in, somebody's
  goal, a settled duel with its times, and a report with what was reported.
- **Packages.** `npm audit` on 2026-12-26: none known in `web/`, none in `server/`.
- **The repository and its history**: 22,597 versions of files, from every branch and tag (some 6,600 commits), looked through for keys, tokens, passwords, addresses and places. **No secret.** What is there of private things: names of home folders of two people in old
  versions of `apps/timeline.cpp`, `apps/datparser.c`, `AGENTS.md`, `build-motion.log`, `ctest-motion-a.log` and some thirty more, and today in `studio/docs/upstream-20ms-investigation.md`; the e-mail address of
  an earlier author in the three `pyproject.toml`; and the addresses that every git commit carries. The history was not changed. Large and binary files (over 1.5 MB, films, pictures) were not looked into.

### Attacked once more, by two who had seen none of it (SRV-98, 2026-12-27)

Two agents that wrote none of it went at the five changes of SRV-98 on servers of their own on 127.0.0.1, with made-up accounts, twice each: one for what is not theirs and with reports as a weapon, one with floods and cost.

- **Held**: other people's files, by their key, by a thing that was deleted, hidden or made private since, and named as one's own; the live line, which is one's own and says no content; private comparisons, clubs, collections and duels, read and
  changed; staff's pages, also of somebody who was staff a moment ago; who reported, which nobody but staff learns. Five accounts that report one person are one line for staff and hide nothing by themselves: a person decides. Closing, shutting out and
  taking back at once end in one whole state. Nobody can use up what a named person has for the day. No loop in the page after a refusal.
- **Mended**, each with a test that failed: new reports pushed older ones off staff's first page (now those that wait the longest come first); a name and an address typed into a report looked checked (now it says that they are not); what a line had no room
  for still took from its new accounts' share; of thousands of files that belong to nothing only 500 went in a quarter of an hour (now 6,000). And by a second reader, in the cleaning of voices itself: a made-up file of 2 MB took 164 s to read (now 0.2 s).
- **Read and attacked a third time** (SRV-102, on #1638), and mended there: what somebody had taken back stayed in a report after they closed their account; what was said by voice stood in no report in words; words of somebody shut out could be had by reporting
  their id; a review by voice looked changed though nobody had; an Ogg of no sound was taken. What it found of older things ("Report a problem" by network and not by line, twenty junk reports that hide an earlier one's words, and more) is #1640's.
- **Left as it is**: codes mailed to somebody who did not ask (below, 2), which Turnstile ends. Files have no limit a minute of their own without Cloudflare's: one person can ask for some 100,000 a day, about four cents, and to count them each minute would
  cost more than they do. What a question costs is counted by chance, the dearer the likelier (one in two hundred at the least, SRV-99.32), so a day's end can come a little early or late.
- **Not tried**: Cloudflare's own network, many thousands of followers, days on end.

### What was given and is taken back (SRV-98, 2026-12-29)

One person had it on their page; then the lap is made private, they are blocked, follow no more, leave the club, or sign out. Asked anew over all that came since the last round (reviews nobody asked for, and changed ones; a word to
each lap of a collection; "I looked"; race days; what a coach's word came to; the news a lap makes; answers asked ahead and shared; films kept in the browser), by scripts and with two browsers, on 127.0.0.1.

| the door | what came of it |
|---|---|
| every question that is read, 810 answers for each of the five ways of losing it, after everything a friend can do about a lap was done: likes, comments, goals, a shelf, reviews, a race | **holds** (`server/scripts/try/taken.mjs`) |
| a review, a request, a private collection, a race day, a club's news, by an id one was not given | one was open: to delete a review by its id said "that isn't yours" of one that is there, and so did a story of a lap that was taken back. **Mended**: neither is there |
| figures and marks: a driver who blocked somebody, on a track where only one other drove | the mark "the only one here" was missing, though the leaderboard had one name: so there was somebody. **Mended** |
| a film's or picture's old address, whole, in part, by its head, with the tag the browser has | **holds**: not there |
| the live line of a session that was ended here or elsewhere | **holds**: it is cut, and hears nothing more |
| the lap on the screen as it is taken back; pressed, and taken back before it opens | **holds** while the live line is there. Without that, one that was asked for at the press may be shown once, up to half a minute later |
| what the browser keeps for when there is no line, of a lap that was taken back while the page was closed | open: parts of it and what was said under it stayed for up to a week, in five answers, though the page had been told that it is gone. **Mended**: as the server says so, all of it goes; a comparison too. A second reader found that one search with a space in it, kept as well, had stopped all forgetting, also what the live line says: mended before it came in |
| a race day looked at, with everybody's names, after leaving the club, and after signing out | open: it stayed in the browser. **Mended** (`web/scripts/online/taken.mjs`) |
| half a message, after signing out | open to whoever reads the browser's store by hand, not on any page. **Mended** |
| the second person at one browser | no page shows them anything of the first. But **a film the first had kept there was deleted** after two minutes, for it belonged to no recording of the second. **Mended**; and it goes now with its driver's account |
| a day of recordings that is being put into the library as somebody else signs in | read, not tried: the rest of it would go into the library of the second. Since #1829 it is a matter of moments, after one press; left |
| advice kept from a comment (#1819) | read: it is a review as any other, and no question of the server is new |
| "Use another address" (#1842): an account of today without a name goes at once | open: it went at once too where somebody had written a review with it, reacted, asked for a duel, opened a challenge or reported something, and whoever that was for lost it with no day to have it back. **Mended**: only one that has done nothing goes (`server/scripts/try/account.mjs`); any other is signed out of. An account with a name, or of yesterday, was never taken |
| "Since you last looked" (#1842), of a message taken back, a comment deleted, a lap made private, a writer who has blocked one | what the server answers **holds**: none is told of. On a Home left open the words stayed until it was opened anew, though the feed under it asks again. **Mended**: it asks as one comes back to it (`web/scripts/online/weeks.mjs`) |
| a comment one is changing, kept for the tab (#1844) | read: it stands where the other half-written words of the tab do, and goes with them as somebody signs out or another signs in (`web/scripts/online/late.mjs`) |
| a track that others call otherwise (#1847) | **holds**: the name of one known from a private lap alone stood in none of ten answers to others. It is told once somebody else shares a lap under that very name |
| a name that is to go from a race's results | there was no way but to take the driver out. Now it goes from the race, from what another time says of it, and from every list that is pasted later; who runs the club still sees whose account it is, nobody else. A driver takes out their own alone: a second reader took out that of somebody who shared a word with theirs, **mended**. What was sent on as text, or written into club news, keeps it, and it says so |
| two who share one computer, one after the other: thirty pages opened and every field on them typed in by the first, who signs out, or whose session is ended; then the second on the same pages | **holds** on every page: what the second sees is what everybody may. In the browser's store lay half a notice to a club, half a review, and what was said over two laps and not sent (**mended**: they go as half a message does), and after an account was closed the ids of what had been compared (**mended**). What stays by its owner's word is as before ([OWNER-CHOICES.md](OWNER-CHOICES.md), 25): own recordings and films with their marks, and the ids of laps compared, which no page shows to anybody else (`web/scripts/online/taken.mjs`) |
| notices while Pacer is closed (#1859, before it goes in; off without a key) | **holds**: a session ended here or elsewhere, a closed account, one that was shut out, are not rung; a lap made private, a comment deleted, a block between the ring and the look are not told; no other host is asked by any of 17 spellings. **Open there**: a notice that was shown stays on the screen for the next person after signing out; a ring that comes late shows the news of somebody who never switched it on; one browser counts as ten by what stands after `#` in its address; any stranger's name stands on a locked screen |

*Left as it is*: a browser that was not on line since, or where nobody opened that lap since, shows without a line what was read last, for a week at most ([OWNER-CHOICES.md](OWNER-CHOICES.md), 26). One's own recordings, with the places they were made, stay in the browser after signing out; no page
shows them to anybody else, but whoever knows how to read a browser's store finds them (25). On a race day the name that was typed stays with its times, also where the two have blocked each other: the results are the club's. Who says "That is me" where somebody stands already whom they may not see is told that somebody does, not who: else two would stand in one place. How many liked a lap and how
many follow a driver counts those too who blocked the reader; no name is told. *Not tried*: Firefox, Safari, a real
phone, Cloudflare's network.

## Open before it may be public, the worst first

As it stands after SRV-98 (2026-12-26). What only the owner can choose is in [OWNER-CHOICES.md](OWNER-CHOICES.md).

| # | what | stands | waits for |
|---|---|---|---|
| 1 | Many accounts cost nothing to make | **half**: what one line can cost is bounded; requests themselves, and many lines together, are not | the owner: Turnstile, the rate limit, a spending alert (DEPLOY.md, section 8) |
| 2 | Codes to somebody who did not ask | **closed** against one stranger, **half** against somebody with eight networks or more | the owner: Turnstile |
| 3 | Nobody from outside has looked | **open** | somebody from outside, and a second copy on Cloudflare |
| 4 | Reports need people | **half**: all that code can do is there | the owner: two people, hours, an address; somebody qualified for the law |
| 5 | What a film shows is not looked at | **open**; the page does not say so yet where a film is shared | the owner, with the terms |
| 6 | A voice is kept as the browser made it | **open**, small: of whoever sends a file of their own past the page | nobody; to be done |
| 7 | Times and places | **as it is meant**, and it is there | the privacy text |

1. **Many accounts.** The dearest question reads 938,550 rows with 20,000 drivers in the store, and holds the database for half a second, which answers one at a time: more than the 75,000 this page said. One visitor without an
   account kept it busy for half of every second. What one line (an IPv4 address, or a /48 of IPv6) can cost now, at the prices in DEPLOY.md (`server/scripts/flood.mjs`; a day is reckoned from a minute, as fast as this machine goes):

   | one line, a day | before | now |
   |---|---|---|
   | rows read | some 90,000 million, about $90 | 600 million for guests and new accounts together, $0.60; 2,000 million for all, $2 |
   | the database busy, while eight new accounts flood it for a minute | 32.8 of 60 s | 11.8 s |
   | somebody else's shortest question meanwhile | 155 ms | 44 ms |
   | the same two where nothing is asked but searches, which count for less since SRV-99.35 | | 14.2 s, 66 ms |
   | bytes laid into the database (it holds 10 GB) | no end: full within days | 60 MB for new accounts, 300 MB for all |
   | films sent in a day | 5 GB an account, at once | 1 GB an account on its first day, all 5 after a week; 10 GB a line by new accounts, 30 GB by all, and 250 MB for each person beside |
   | accounts made | 1,440 | 200 |
   | codes sent | 1,440 | 300 |

   This is for IPv4. A /48 of IPv6 has three times as much of each. And each account keeps 5 million rows a day (20 million after a week) beyond what the line has, so many patient accounts cost more: 200 new ones another $1.

   A person has 60 million rows on their first day and 150 million after a week; every page there is, once each, reads 2.6 million. Where others used up what a line has, whoever is signed in keeps a part. In the first days there are fewer
   messages (300 a day, then 3,000), comments (80, 600), conversations (15, 100), follows (100, 1,000), reports (10, 100), laps (100, 1,000) and clubs (3, 20); it grows by itself. Five laps with films on the first day are far below all of it
   (`server/scripts/try/costs.mjs`). *Left*: a request that is refused still costs what Cloudflare asks for a request, $0.30 a million, and only its own rules in front of the server stop that; and an attacker with a hundred lines has a hundred times as much.
2. **Codes to somebody who did not ask.** One network has 8 mails a day sent to an address, all together 60, and the owner is not locked out by that. A browser that was in the account before has a share of its own; after the first 20 of strangers a code
   has twelve digits, so no more guesses are open than before (100 a day in a million). Whoever has eight networks or more can still use up the 60, and then a device that is new gets none until the next day. With Turnstile, whoever
   does not show that they are a person uses up nothing. Whoever sits at a computer somebody signed in at can find out, for three or four mails to it, whether an address was in there: a share is told apart from a stranger's. Accepted; else the page could not say that three codes are on their way. (Its script, at `check.` before the page's host, could set cookies for the whole domain: none that is read as a session, but so many that a browser drops ours. Accepted; only
   another domain would end it.)
3. **Nobody from outside has looked**, and nothing was tried on Cloudflare's network: that the address of a visitor cannot be made up there is concluded from its pages, not seen. Turnstile and the rate limit were tried against stand-ins alone.
4. **Reports.** They can be made about messages, stories, comparisons, comments under one, words in a duel or a day, and reviews, each by itself, and at `#/notice` by somebody without an account, with a link, a reason and that it is said in good faith, and a name and an address for those who give them. A number comes at once, and an answer once
   staff decided. Staff get a mail within a quarter of an hour (once an hour at most, and it does not say what it is about), may write why, and all they do is in a log. Whose account is shut gets the reason by mail and can object once signed in. What was told in words is settled as "something was done", and what is gone meanwhile, or closed, or shut to who reported it, is said to be gone. SRV-102 had it attacked: one line tells a hundred problems a day, so that a paddock behind one address can (three times that of IPv6, by the /48; it was ten for each of its 65,536 networks, up to 13 KB
   each, enough to fill the database within days), and somebody with an account ten, who after a week shares with nobody on the line; of each thing staff see the first and the last words written and can read all of it, so nobody buries another's; they see how many came without an account, and
   what was decided before; the same person cannot open again what was settled, for 30 days, unless it is another thing by now, or was out of sight as it was settled, or they say why; who reports something keeps nothing of it once it is hidden, closed or taken back; and
   staff neither decide about themselves nor take back what another decided, where there is somebody else. *Left*: people; and what somebody without an account, or staff, wrote in words of a person stays with the report when that person closes their account.
   Since SRV-98 (2026-12-29): what is said to be a threat, about a child or about somebody who did not agree, and all that is told in words, stands first; beside each report stands what is known (ages of the accounts, what was decided before, the same words, the same lap time, one club), as facts; staff can write to somebody and let the thing stand; and what was done is taken back as one, with a mail to whoever was shut out. *Left*: whoever picks "Threatens somebody" stands first with anything they like; a message that was reported by nobody is not seen, so a man said to have come back is judged by the words of whoever tells of it.
5. **What a film shows is not looked at**: faces, number plates, voices, and a place in the picture itself. Nor is text inside the coded picture, which some encoders write there. The page should say so where a film is shared: to be done.
6. **What a voice carries** beside the sound goes on the server, before anybody else can hear it: title, tags, pictures, dates, the names of the browser and of what packed it, and whatever stands where no player looks (`server/src/sound.ts`; WebM, Ogg
   and MP4, as browsers record them; anything else is refused). *Left*: what is said and heard in it, what an encoder writes into the coded sound itself, and in a film a second way of packing that no player reads, or a table of groups: no camera or editor known writes words there. Voices sent before that stay as they came: browsers write no place into one.
7. **Times and places.** A lap says when it was shared, and its line is in metres without a place on earth. The track's name says where it is, though, and a day says who was there on which date. It is for those who may see it, but it is there.

## For a person to decide

What holds until then is what is there now.

| question | now | what speaks for another |
|---|---|---|
| May anybody follow, and so see followers' laps? | yes, at once; one can be blocked afterwards | "Followers" sounds like a circle one has chosen. To ask first is the usual way where people expect that |
| Are clubs open to be read by all? | yes: people, days, notes and laps, signed out too | a planned day says where people will be |
| Is a new lap public? | yes, and it can be set otherwise beforehand | private first is safer for whoever does not look, and emptier for the rest |
| What may one person send in a day? | 3,000 messages, 600 comments, 100 new conversations, 1,000 follows (default applied 2026-12-26) | in the first days it is less already |
| How long is a session good? | 90 days from its last use; a mail goes out when a new device signs in (default applied 2026-12-26) | 30 days |
| Does "take everything out" ask for proof first, as closing does? | yes (default applied 2026-12-26) | one step more for its owner |
| How long are settled reports kept, with what was reported? | without end, but for closed accounts; the name and address typed into the form for 180 days after (default applied 2026-12-26), which account reported without end; what staff did without end | a period has to be named in the privacy text |
| May other hosts under the domain be reached by http? | not decided: https is asked of this one host, for a year | all of the domain, and the browsers' own list, once nothing else on it needs http |
| Who is told, and how fast, if something does go wrong? | nothing is written down | the law sets short times for this in many countries |

What the privacy text has to say, from what is kept: the address, name of the browser and times of each session; the address on the net for as long as a limit counts it (a day at most, then up to a quarter of an hour); a mark in a browser that was signed in, for 400 days, by which it is known again; name, address and words of whoever reports something; what one
shares, writes and reads as seen; and that copies people have saved stay with them.
