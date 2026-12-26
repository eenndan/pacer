# Safety of the online app: a review before it is opened to the public

SRV-91, 2026-12-26. Looked at as somebody would who wants what is not theirs: the server (`server/src`, all of it), the page as it is built for it (`web/online`, and what of `web/src` shows
other people's words), and the repository with its history. By scripts against servers on 127.0.0.1, with made-up people. **Nothing was tried on Cloudflare's own network**, and no
person from outside has looked: both are still to do before strangers come in (below).

In short: no way was found into somebody else's account, and none to a private or followers-only lap, film, message or note. Seven smaller things were found and mended. What is left is mostly about
many accounts and much noise, which needs a decision and Cloudflare's own tools, not code alone.

## Who may see what

Everything is asked by a list of questions (`server/src/methods.ts`, 240 of them, 131 that read) and files under `/media/`. Who may see is decided in one place (`server/src/see.ts`) and never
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

- **Signing in.** A code has six digits, lives ten minutes, is good once, dies after five tries, and works only in the browser that asked for it. Whether an address has an account is told to nobody before the
  code is right. Passkeys are checked by a library of known standing (`@simplewebauthn/server`), against a question that is good once.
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
- **Closing an account** leaves nothing of the person in any table (`gone.mjs`). Of an account staff shut, a code made from its address for 180 days.
- **Deleting a lap** takes its film, its telemetry and all that was said about it at once, the file with the next clean-up. What names it stays with an id that leads nowhere: a message or story it was sent in, somebody's
  goal, a settled duel with its times, and a report with what was reported.
- **Packages.** `npm audit` on 2026-12-26: none known in `web/`, none in `server/`.
- **The repository and its history**: 22,597 versions of files, from every branch and tag (some 6,600 commits), looked through for keys, tokens, passwords, addresses and places. **No secret.** What is there of private things: names of home folders of two people in old
  versions of `apps/timeline.cpp`, `apps/datparser.c`, `AGENTS.md`, `build-motion.log`, `ctest-motion-a.log` and some thirty more, and today in `studio/docs/upstream-20ms-investigation.md`; the e-mail address of
  an earlier author in the three `pyproject.toml`; and the addresses that every git commit carries. The history was not changed. Large and binary files (over 1.5 MB, films, pictures) were not looked into.

## Open before it may be public, the worst first

1. **Many accounts cost nothing to make.** One address on the net can ask for 60 codes an hour, and each new account may keep 5 GB and ask 1,200 questions a minute. The dearest questions read some 75,000 rows
   ([many-drivers.md](research/many-drivers.md)): one person asking nothing else all day would cost in the order of $100 of database a day, at the prices in [DEPLOY.md](DEPLOY.md). Needed: Cloudflare's rate limiting in front of
   `/api/` and `/media/`, Turnstile before a code is sent, a spending alert, and less room for new accounts (DEPLOY.md, section 8).
2. **Codes to somebody who did not ask.** Mended in SRV-98 as far as code goes: one network has 8 mails a day sent to an address, all together 60, and the owner is not locked out by that. A browser that was in the account before
   has a share of its own; after the first 20 of strangers a code has twelve digits, so no more guesses are open than before (100 a day in a million). What is left: the nuisance, and whoever has eight networks or more can still
   use up the 60, and then a device that is new gets none until the next day. Turnstile is the remedy for most of it.
3. **Nobody from outside has looked**, and nothing was tried on Cloudflare's network: that the address of a visitor cannot be made up there is concluded from its pages, not seen.
4. **Reports need people.** A lap or a comment stays until staff act on a report. There is no rota, no hour by which it is done, and no address for somebody without an account.
5. **What a film shows is not looked at**: faces, number plates, voices, and a place in the picture itself. Nor is text inside the coded picture, which some encoders write there. The page should go on saying so where a film is shared.
6. **A voice is kept as the browser made it.** Browsers write no place into one. Somebody who sends a file of their own past the page could leave one in, of themselves.
7. **Times and places.** A lap says when it was shared, and its line is in metres without a place on earth. The track's name says where it is, though, and a day says who was there on which date. It is for those who may see it, but it is there.

## For a person to decide

What holds until then is what is there now.

| question | now | what speaks for another |
|---|---|---|
| May anybody follow, and so see followers' laps? | yes, at once; one can be blocked afterwards | "Followers" sounds like a circle one has chosen. To ask first is the usual way where people expect that |
| Are clubs open to be read by all? | yes: people, days, notes and laps, signed out too | a planned day says where people will be |
| Is a new lap public? | yes, and it can be set otherwise beforehand | private first is safer for whoever does not look, and emptier for the rest |
| What may one person send in a day? | 3,000 messages, 600 comments, 100 new conversations, 1,000 follows (default applied 2026-12-26) | lower for accounts of the first days |
| How long is a session good? | 90 days from its last use; a mail goes out when a new device signs in (default applied 2026-12-26) | 30 days |
| Does "take everything out" ask for proof first, as closing does? | yes (default applied 2026-12-26) | one step more for its owner |
| How long are settled reports kept, with what was reported? | without end, but for closed accounts | a period has to be named in the privacy text |
| May other hosts under the domain be reached by http? | not decided: https is asked of this one host, for a year | all of the domain, and the browsers' own list, once nothing else on it needs http |
| Who is told, and how fast, if something does go wrong? | nothing is written down | the law sets short times for this in many countries |

What the privacy text has to say, from what is kept: the address, name of the browser and times of each session; the address on the net for as long as a limit counts it (a day at most, then up to a quarter of an hour); what one
shares, writes and reads as seen; and that copies people have saved stay with them.
