# Privacy text for Pacer's online app: a draft

> **This is a draft. No lawyer has read it, and it is not in use.** It is on no page of the app and nobody has agreed to it. It was written from the program as it was on 2026-12-29 and read against it by somebody else (SRV-102), so what it says of the program is meant to be true; whether it is enough by law is for somebody qualified in the country concerned.
> `web/scripts/texts_check.mjs` holds the figures against the code, and that every table and column of the database was thought of. It cannot know whether a sentence is true: whoever changes what is kept, shown or deleted reads it again.

**How it becomes a page**: `npm run release -- check` fills in the places from the owner's answers, takes away everything above the line, the notes in brackets that begin with "Draft", the hidden notes behind the figures (`<!--…-->`) and what belongs to a setting that is off (◇), and the app shows it at `/privacy` ([DEPLOY.md](DEPLOY.md), step 6). Who publishes it elsewhere does the same by hand.

**What only the owner can fill in.** Each stands in the text in double brackets. None is filled in here: this repository is public. "The sheet" is the file of a release, `.release/<name>.json` ([DEPLOY.md](DEPLOY.md), step 6).

| in the text | what it is | kind |
|---|---|---|
| [[NAME]] | who answers for the data: a person or a company | to write down |
| [[ADDRESS]] | where they can be reached by post. **It becomes public** | to write down |
| [[COUNTRY]] | the country they are in | to write down |
| [[CONTACT]] | an e-mail address people can write to (the sheet's `contact`) | to write down |
| [[SITE]] | the address of the app | to write down |
| [[WHERE]] | where the data lies: "in the European Union" with `jurisdiction` "eu", else where Cloudflare puts it | to look up |
| [[AUTHORITY]] | the authority for data protection there | to look up |
| [[LOGS]] | how long Cloudflare keeps the log of requests on the plan that was taken; it is not in our code | to look up |
| [[AGE]] | the least age (the sheet's `leastAge`) | to decide |
| [[STAFF]] | who reads reports: how many people, and who they are to the owner. If that is the owner alone, say so there: then the two lines about staff and about whoever runs the server are about one person | to decide |
| [[REPORTS]] | how long settled reports, objections and staff's log are kept. **The program keeps them without end today** ([OWNER-CHOICES.md](OWNER-CHOICES.md), 11): a time has to be chosen and built, or the text says "without end" | to decide |
| [[DATE]] | the day this wording holds from, with the short name in the sheet's `textsVersion` | to decide |

**True only if the owner does it**: that our own safety copy lies on an encrypted disk and is deleted after 30 days. No program does either.

**Goes with a setting**: what is marked ◇ is true only where that is on, and is taken out where it is off: Turnstile (the sheet's `turnstileSiteKey`), the films nobody watches (its `filmsSmallAfter`, `filmsCoverAfter`), and notices on a closed device (its `notices`, with the secret `PUSH_KEY`). `server/scripts/sheet.mjs` knows them by their words, and stops at one it does not know.

**For somebody qualified**: the reasons in law under "Why we may"; the contract with Cloudflare, a company in the United States, and what has to be said of that; whether a private person's postal address has to be public, or what may stand there instead; films and voices of people who did not agree, and names typed in on race days of people without an account; children: from which age no parent has to agree, how one would, whether a parent may post for a child, and whether a new lap may be public by default for the young; what stays after an account is closed; whether an assessment of the risks and a record of processing are needed; other languages.

---

# Privacy

In force from [[DATE]].

Pacer lets you share laps you drove, look at other people's, compare them and talk about them. This page says what we keep about you, why, for how long, who sees it, and how you get rid of it.

**In short.** **A new lap can be seen by everybody, without an account too, unless you choose otherwise**: your followers or only you, for each lap, and for all new ones in Settings. We sell nothing, show no advertising and follow nobody across the net. You can take what is yours with you, and close your account yourself.

## Who we are

[[NAME]], [[ADDRESS]], [[COUNTRY]], answers for this. Write to [[CONTACT]] about anything on this page.

## What we keep

**Your account.** Your e-mail address, the username and name you choose and when you last changed the name, and what you add to your page: a few words about you, your home track, class and kart. Your picture is drawn by the program; we ask for no photograph. That you accepted these texts, when, which wording, and that you said you are at least [[AGE]]. Your settings: who may see new laps, comment, publish comparisons with yours, and write to you.

**How you sign in.** There is no password. We send a code to your e-mail address, or you use a passkey; of a passkey we have the public half and its name, never your fingerprint or face. For each device you are signed in on: when you signed in, when it was last used, and what your browser says of itself (its name and version, and the kind of device). Whoever asks for a code leaves an e-mail address with us, also without an account. ◇ Where you switched on notices on a device: the address its browser's maker gave for them, and when it was called and looked at last.

**Your laps.** For each lap you share: its times, its line, speed and g-forces, how sure GPS is of it, the track's name and shape, the class, the weather, your words, and kart settings and weight if you type them in. If you post a whole session, the times of all its laps. The weight is seen by you alone unless you choose otherwise. **Your recording stays in your browser, and we do not send GPS coordinates**: the line is in metres from its own beginning. But the name and shape of the track, the film, and the day can tell people where you were and when. The day you drove is sent only if you switch it on; it is not shown on the lap, but whoever drove there that day finds the lap under that day.

**Films and pictures.** If you share the video of a lap, it goes up with its sound, and faces, voices and number plates in it are there for whoever may see the lap. What a camera writes into the file besides, such as a place or a serial number, is wiped before anybody gets it; the same goes for voice messages. We do not look films through before they are shown. We keep when a film was last watched, and not by whom. *You are in one and did not agree? See "If you are in somebody else's film".*

**Your clock.** With each question your browser says how many hours your clock is from the world's, so that a day ends for you at your own midnight. We do not keep it.

**What you write and say.** Comments, messages, reviews, comparisons, stories, words on a track day, in a duel or in a club, and voice messages.

**Whom you know here.** Whom you follow, muted, blocked, chose as a rival or look after, the clubs, days, challenges and duels you are in, whom you invited, what you liked, saved and reacted to.

**Race days.** Whoever runs a club's race day types in names, kart numbers and times, also of people who have no account. A name that is the same as a member's is joined to that member by the program, and a member can say that a name is theirs; you can say that it is not you. All members of the club see it, also what is changed later, when, and whether a time is under protest and why; and anybody can join a club. Where you stand by the name of your account you can take that name out yourself: your times stay, under the number of the kart, and only who runs the club still sees whose account it is. Who runs the club can take out anybody's name in the same way. What was sent on or written elsewhere before keeps it. If you are named and nobody in the club helps you, write to [[CONTACT]].

**Laps out of a file.** You can save your own lap as a file and give it to somebody. Whoever opens it here keeps a copy with your name on it, which they alone see, and which stays when you delete the lap.

**What the app remembers for you.** Goals, collections, what you tried in a corner, guesses in the daily puzzle, what you have read, which stories and collections you looked at, words you have not sent yet, and your settings, so that they are the same on each of your devices.

**News for you.** That somebody liked, followed, commented or passed you.

**Reports.** If you report something: what it was, as it stood then, your reason and words, and, where you give them, your name and e-mail address. If you are reported, the same about you, and what was decided. If your account was shut and you object: your words and our answer.

**So that it runs.** How often something was asked for from a network address or by an account, to stop floods; how many requests, errors and bytes there were, without names. Our own log has the name of a question and the program's message about an error; it is made so that neither your e-mail address nor what you wrote gets into it.

## Why we may

*(Draft; to be checked by somebody qualified.)* Most of it because you asked us to: we cannot show your lap without keeping it. The limits, reports and logs because we have to protect people and the service. We ask you for nothing that we would need another permission for: no advertising, no tracking, no passing on.

## Who sees it

- **Everybody, without an account too**: your username, name and what is on your page, how many follow you, your places in records and challenges; every lap, comparison and collection you share for "Everybody", with its film and comments; your stories, but for those who may not see the lap in them; duels you took on, and what is said in them; a review you asked of anyone.
- **Where you will be**: everybody can see which clubs you are in, with the names of all their drivers, and the days planned in them. Do not take part there if you do not want that known.
- **Your followers**: what you share for "Followers". **Anybody can follow you without asking, so this is no closed circle**; you can block people.
- **Those in it**: a conversation; the words of a track day; a review you asked somebody or a club for; a club's news, who comes, and its race days. Anybody can join a club. A link you give to a track day shows it to whoever has the link.
- **You alone**: what you share for "Only me", your e-mail address, devices, drafts, goals, saved laps, and whom you muted, blocked or look after.
- We do not tell others that you read their message. That you are writing is shown to them at that moment. Whoever made a story sees how many looked, and not who. Whoever made a collection sees that you looked only if you say so.
- **Our staff** ([[STAFF]]): in the app they see what everybody sees, and what was reported, with who reported it. Beside a report they see since when both accounts are there, what was decided about that person before, whether most who report somebody are in the same club, and whether somebody else has the very same lap time or wrote the very same words. Of a conversation they see the one message that was reported. They cannot open your private laps or your other messages in the app.
- **Whoever runs the server**, [[NAME]], can technically read everything in the database and the store of files, messages and private laps too: they are not locked against us. We do so only to mend something, or where the law asks for it.
- **Cloudflare**, the company whose computers this runs on. It holds the data for us, [[WHERE]], sends our mails, and sees each request: the network address it comes from, the browser, and what was asked for. ◇ Before a code is sent, and before a report without an account, it checks that a person is asking (Turnstile); for that your browser loads something from Cloudflare.
- ◇ **Whoever made your browser** (Google, Apple, Mozilla or Microsoft), only if you switch on notices on that device. We send them an empty message for it, so they learn that this device was called and when, not by whom or about what. We keep the address they gave your browser for that until you switch it off or sign out there.
- **Authorities and courts**, where the law obliges us.

Nobody else gets it from us. Apart from Cloudflare, the page loads nothing from other companies. What others have saved, copied or filmed from their screen we cannot fetch back.

## How long we keep it

| what | how long |
|---|---|
| Your account, laps, films, words and all that hangs on them | until you delete them or close your account. **We do not delete your account or your laps because you have been away for a long time** |
| A lap you delete | gone for others at once, with its film and with what others wrote or compared about it; the files within hours. Its time stays in a duel that has ended, and in a report about it |
| A comment under a lap that you delete | gone for others at once. For <!--UNDO_S-->60 seconds you can bring it back; soon after that it is deleted, with the answers to it |
| A message or a review that you delete | gone for others at once. For <!--MESSAGE_UNDO-->5 minutes you can bring it back; soon after that it is deleted. Of a message there stays that one was taken back |
| What was reported | the report keeps it as it stood, also when you delete it |
| A story | <!--STORY-->24 hours, longer only if you keep it in a highlight |
| A link to a track day | <!--DAY_LINK-->30 days |
| News for you | <!--NEWS-->180 days |
| Being signed in | <!--SESSION-->90 days after you signed in; then you sign in again. What we keep of it goes <!--SESSION-->90 days after your last visit |
| ◇ That a device is told of news while Pacer is closed on it: the address its browser's maker gave for that, since when, and when it was called and looked at last | until you switch it off or sign out there, or that session ends |
| That a browser was once signed in to your account, so that a new one can be told to you | <!--KNOWN-->400 days |
| A code sent to an e-mail address | good for <!--CODE-->10 minutes, deleted <!--CODE_ROW-->1 day later |
| Counts by network address | a day at the most |
| Counts by account | a day; that a name on a race day is not you, <!--RACE_NO-->30 days |
| Counts of errors and requests, without names | <!--HEALTH-->14 days |
| That you deleted something of your settings and notes, so that your other devices hear of it | <!--KEPT-->365 days, without what it said |
| Your name and e-mail address typed into a report | <!--REPORT_NAMES-->180 days after it was settled |
| The rest of a settled report, objections, and what staff did | [[REPORTS]] |
| Cloudflare's log of requests | [[LOGS]] |
| Safety copies | <!--COPIES_DAYS-->30 days. There are two: Cloudflare's, and one on an encrypted disk of ours. What was deleted is in them for so long, also what stands above with a shorter time |

◇ Films nobody has watched for <!--FILMS-->a long time are made smaller or replaced by their picture. We tell you <!--FILM_NOTICE-->14 days before, and you can keep them.

## If you close your account

You do it yourself, in Settings. From that moment nobody sees your page, laps, films, comments or messages. For <!--LEAVES_DAYS-->14 days you can sign in and have it all back; then it is deleted. You can also have it deleted at once, and then there is no way back. An account that we shut has no such days either: closing it deletes it at once. Deleted are your laps, films, comments and messages, also those in other people's conversations, and what hangs on them: your duels, and what others wrote under your laps or compared with them. Safety copies have it up to <!--COPIES_DAYS-->30 days longer.

**What stays:**

- a track you named, and a club or challenge you made for others, with its name and words, and its race days;
- a place in a race. Your name is taken out where it was joined to your account and is like the one on it; a name typed otherwise stays;
- where somebody else named you in their own words: your username stays in them, and nothing beside it says who that was;
- a lap of yours that somebody has opened out of a file;
- that something was reported and that something was decided, without your name.

Write to [[CONTACT]] if you want one of these gone too.

For <!--NOTED-->31 days after you closed it we keep the number of your account and until when it could be had back, apart from the rest, so that a safety copy put back does not open it again. If staff had shut your account, a code made from your e-mail address is kept for <!--SHUT_OUT-->180 days, so that it does not open a new one.

## What you can ask for

- **See and take along what we have**: Settings, "Take everything out". You get a zip file, or several if it is a lot, with your laps, films and words, what others wrote under your laps, and a page to read it. What others wrote to you in messages, or reported about you, is not in it.
- **Put right** what is wrong: on your page and at each lap.
- **Delete**: a lap, a comment, a message, a review, a story, a word in a duel or on a track day; everything you shared at once (laps, comments, comparisons, stories, collections, messages, duels), while your page, likes, clubs, challenges and what you wrote into a club's days and race days stay; or your account.
- **Object**, or ask us to stop using something: write to [[CONTACT]].
- **Complain** to [[AUTHORITY]], or to the authority where you live.

If you block somebody, what you two wrote under each other's laps is deleted for good. Whoever posted a lap can delete what others wrote under it.

## If you are in somebody else's film

You, your child or your number plate can be seen, or somebody is named, and you do not want that? Report it at that lap, or at [[SITE]]/#/notice; you need no account. Say which lap it is, a link is best, and where in it. A person looks at it and decides; how soon stands in the rules of use. Until then it can still be seen. Whoever posted it is not told who reported it. Copies that others have made we cannot fetch back.

## In your browser

Two cookies: one keeps you signed in (<!--SESSION-->90 days), one lets us see that this browser was there before (<!--KNOWN-->400 days). Nobody else gets them.

Beside them the app keeps in your browser: the list and the data of recordings you opened, **with where on earth they were driven**, and sometimes the film, your marks and settings, what you read last (shown for up to <!--ANSWERS-->7 days), what is not sent yet, and parts of itself, so that it works offline. **After you sign out, your recordings and settings are still on that device.** Clearing the site's data in the browser deletes them.

## Mails

A code to sign in or to change your e-mail address; that a new device signed in; that your e-mail address was changed; that you closed your account, or that it was deleted; that it was shut, and the answer if you object; that we have your report, and what became of it. Our staff also get mails that reports wait or that the server needs somebody. No advertising, no newsletter.

## Children

You have to be at least [[AGE]] to have an account. We ask you to say so and cannot check it. If you think that a child has an account who should not, write to [[CONTACT]]. For a child in somebody else's film see above.

## When this page changes

You are asked the next time you open Pacer, or come back to it after a while; if you are in the middle of something then, the time after. What is half written stays. You can say "Not now", and are asked again when you open it the next time, or come back to it another day. After <!--SESSION-->90 days at the latest you have to sign in anew, and that is not possible without agreeing. If you do not agree, you can take what is yours with you and close your account in Settings. If you do so only when signing in does not go on, it is deleted at once, without days to change your mind.
