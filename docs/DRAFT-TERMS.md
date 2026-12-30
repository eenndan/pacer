# Rules of use for Pacer's online app: a draft

> **This is a draft. No lawyer has read it, and it is not in use.** It is on no page of the app and nobody has agreed to it. It was written from the program as it was on 2026-12-29 and read against it by somebody else (SRV-102); whether these rules hold by law is for somebody qualified in the country concerned.
> The figures in it are held against the code by `web/scripts/texts_check.mjs`.

**How it becomes a page**: `npm run release -- check` fills in the places from the owner's answers, takes away everything above the line, the note in brackets that begins with "Draft" and the hidden notes behind the figures (`<!--…-->`), and the app shows it at `/terms` ([DEPLOY.md](DEPLOY.md), step 6). Who publishes it elsewhere does the same by hand.

**What only the owner can fill in.** Each stands in the text in double brackets. None is filled in here: this repository is public. "The sheet" is the file of a release, `.release/<name>.json` ([DEPLOY.md](DEPLOY.md), step 6).

| in the text | what it is |
|---|---|
| [[NAME]] | who runs it: a person or a company |
| [[ADDRESS]] | where they can be reached by post |
| [[COUNTRY]] | the country whose law it is under |
| [[CONTACT]] | an address people can write to (the sheet's `contact`) |
| [[SITE]] | the address of the app |
| [[AGE]] | the least age (the sheet's `leastAge`) |
| [[HOURS]] | how soon a person looks at a report ([OWNER-CHOICES.md](OWNER-CHOICES.md), 6). **A promise, and nothing in the program sees to it**: name only what two people can keep |
| [[NOTICE]] | how long before the service ends people are told |
| [[DATE]] | the day this wording holds from, with the short name in the sheet's `textsVersion` |

**For somebody qualified, before it is used**: everything under "If something goes wrong"; the permission you give us for what you share; whom a complaint can go to outside of a court; what a host has to say by law about its rules, its decisions and its contact for authorities; people under age: from which age no parent has to agree, how one would, and whether a parent may post a child's laps; whether the text has to be there in other languages.

---

# Rules of use

In force from [[DATE]]. Pacer is run by [[NAME]], [[ADDRESS]], [[COUNTRY]]. Write to [[CONTACT]].

**In short.** **A new lap can be seen by everybody unless you choose otherwise.** Share what is yours, be decent, respect people who are in your film, and do not take the times for official ones. It costs nothing. You can leave whenever you like, and take what is yours with you.

## Your account

- You have to be at least [[AGE]].
- You sign in with your e-mail address or a passkey. Whoever can read your mail can get in: look after it.
- One person, one account. Do not pretend to be somebody else.
- What is done with your account counts as done by you. If somebody else was in it, sign their device out in Settings and tell us.

## What you share

- **It stays yours.** You allow us to keep it, to show it to those you chose, and to change its size or format for that. We may also look at it when it is reported, to mend something, or where the law asks. That ends when you delete it. Three things stay: safety copies have it up to <!--COPIES_DAYS-->30 days longer; a report about it keeps what was reported; and others keep what they saved.
- **A new lap is for everybody unless you choose otherwise.** Look at "Who can see it" before you post.
- Share only what you may share: a film you made, or whose maker agreed.
- **Other people are in your film.** Ask those who can be recognised, and their parents if they are children. Some tracks forbid filming, or publishing it.
- Whoever may see your lap can compare it with theirs and send others a link to it. Only those who may see it can open that link. Who may publish a comparison with it you choose in Settings.
- A film can have up to <!--CLIP_MAX-->100 MB, and all of yours together up to <!--ALL_MAX-->5 GB; a new account begins with <!--FIRST_MAX-->1 GB and has all of it after a week. There are also limits on how much can be sent in a day.
- Who types in the names for a club's race day asks those people first.

## What is not allowed

- Laps or times that you made up, or somebody else's as if they were yours.
- Insults, threats, hatred, and pressing somebody who does not want to hear from you.
- Showing somebody who did not agree to it.
- Telling where somebody will be who does not want that told, above all a child.
- Showing or naming a child whose parents did not agree, and pressing one with messages.
- Advertising in bulk, and anything the law forbids.
- Trying to get at what is not meant for you, or to overload the service. If you find a hole, tell us at [[CONTACT]], and nobody else first.

## Times, and driving

**The times come from GPS in a camera. They are no official timing**, and two that lie close together cannot always be told apart; where that is so, Pacer says so. What Pacer advises about a corner is worked out from laps, and does not know the state of the track, your kart or you. **You alone decide how you drive.** Do not touch your phone while driving, and keep to the track's rules.

## When somebody breaks the rules

- Anybody can report something: at the lap, comment or message itself, or without an account at [[SITE]]/#/notice.
- **A person decides, no program.** Somebody looks at it within [[HOURS]]. Until then what was reported stays where it is: reports hide nothing by themselves, however many there are.
- Staff can: leave it; take a lap, comment, message, comparison, story, review, club, challenge or club news out of sight; or shut an account. They can take this back. If an account is opened again, whom it followed and what it liked are gone. They cannot change what you wrote or write in your name.
- You are told: in Activity if something of yours was hidden, by mail, and where you sign in, if your account was shut. Whoever decided writes why, and you read it. We do not say who reported it; of a message in a small conversation you may guess it all the same.
- If you reported it with an address or an account, you hear what was decided.
- **You can object.** Where your account was shut: sign in, and write why it is wrong. Where something of yours was hidden: [[SITE]]/#/notice, with the reason. A person looks at it again. You can also go to a court.
- With an account that was shut you can still sign in to take everything out and to delete it.

## Leaving

In Settings, at any time, without a reason. From then on nobody sees your page, laps, films or words; for <!--LEAVES_DAYS-->14 days you can have it all back, then it is deleted. You can also have it deleted at once; so it is, always, with an account that we shut. What stays, a club you made for others for instance, stands in the privacy text.

## The service

It costs nothing. We try to keep it running and to lose nothing, and we promise neither. **Keep your own recordings**: Pacer is no place to store the only copy. We may change or end parts of it. Before we end all of it we tell you [[NOTICE]] ahead, so that you can take your things.

## If something goes wrong

*(Draft; to be written by somebody qualified.)* We are liable where the law does not let us exclude it: for harm to people, and for what we did on purpose or by gross carelessness. Beyond that we are not, in so far as the law of [[COUNTRY]] allows. The law of [[COUNTRY]] holds; if you live elsewhere as a consumer, you keep the protection of the law there.

## When these rules change

You are asked the next time you open Pacer, or come back to it after a while; if you are in the middle of something then, the time after. What is half written stays. You can say "Not now", and are asked again when you open it the next time, or come back to it another day. After <!--SESSION-->90 days at the latest you have to sign in anew, and that is not possible without agreeing. If you do not agree, you can take what is yours with you and close your account in Settings. If you do so only when signing in does not go on, it is deleted at once, without days to change your mind.
