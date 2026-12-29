# A word outside Pacer: that somebody wrote to you

SRV-101, 2026-12-29. For the owner to decide; **nothing of it is built**. All four who [came back after seven weeks](../../web/docs/walks/2026-12-29-seven-weeks.md) said it unasked: "I would have liked to hear of that message in November."
*Read how:* the pages named below could not be opened from here; what they say is from a search's extracts (2026-12-29). Before it is switched on, somebody reads the ones marked ▲ themselves. It is no lawyer's advice.

**Recommendation: one mail, only when a person wrote to you and you have not looked for a day, at most one a week, asked for once and off until you say yes; the phone's own notices later, for who has Pacer on the Home Screen.**

## What is told, and what never

| told | never |
|---|---|
| a message from a person whom you follow or have answered | a like, a follow, a comment, a record lost, a friend's new lap |
| an answer that waits by name: a review you asked for, a duel, a day you were asked to | what the app wants: "you have not driven for a while", news of Pacer, anything to buy |
| | a request of a stranger; what is muted or blocked; anything while "Away" is on |

The mail says who and since when, **not the words**: they are private, and a mail lies open on a locked phone. "Jon Beck wrote to you in Pacer on 10 November." Without a picture, a counter or a link that knows who pressed it. (A mail of a new device has no link at all, SRV-98.2, so that nobody learns to follow one to sign in. This one leads to the page and never signs in.)

**How seldom.** After a day unread; all that waits in one mail; then none for seven days, and none again of the same. After three that nobody came back for, it stops by itself. Ines and Karl would each have had one on 11 November, three days before Jon gave up.

## Switched off in one press

- In the mail: "Send me none of these" opens a page with one button, no sign-in. **The press switches it off, not the opening**: spam filters open links by themselves ([RFC 8058](https://www.rfc-editor.org/info/rfc8058/)). The link carries a sealed word that can do this one thing and nothing else.
- In the mail program's own "Unsubscribe": the headers `List-Unsubscribe` and `List-Unsubscribe-Post`, which do the same by a POST. Cloudflare's own types have `headers` in what is sent; whether these two are let through is to be tried ▲. Gmail wants them [of advertising from 5,000 a day on](https://support.google.com/mail/answer/81126?hl=en), not of mails like this one; they cost nothing.
- In Settings, beside "What shows in Activity".

## Mail against the phone's own notices

| | mail | notice on an iPhone | notice on an Android |
|---|---|---|---|
| what somebody must do who only uses the browser | nothing: the address is there | put Pacer on the Home Screen, open it there, press "Tell me", allow it. In Safari itself there are none ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), iOS 16.4 on) | press "Tell me" and allow it, in Chrome as it is |
| does it last | as long as the address | as long as the icon; a new phone begins anew | Chrome [takes the leave away](https://support.google.com/chrome/answer/3220216?hl=en&co=GENIE.Platform%3DAndroid) from sites not visited in a while, and not from an installed one: **just who drives ten times a year** |
| costs | see below | nothing, no account with Apple | nothing |
| to build | about a day | three to five days and a walk on two real phones, which nobody here has | the same work |

For who comes every day the bell does it. For who does not, a notice is most likely to be gone when it is needed. So mail first.

## What the law asks

**The question is whether it is advertising.** For that a person's yes is needed beforehand, in the EU ([Directive 2002/58, Art. 13](https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:32002L0058)) and in the UK (PECR).

- **UK:** a mail that is truly about the service and promotes nothing [is not direct marketing](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/direct-marketing-guidance/plan-direct-marketing/) ▲. "Jon wrote to you" is most likely that; "come back and see what is new" is not.
- **EU:** the Court reads "advertising" widely. In November 2025 ([C-654/23, Inteligo](https://www.taylorwessing.com/en/insights-and-events/insights/2025/11/european-court-of-justice-backs-the-advocate-general)) ▲ a newsletter to holders of free accounts was advertising; without a yes it was allowed only as mail to one's own customers, with a way out at sign-up and in each mail. Whether a bare "somebody wrote to you" falls under it, no source found here says.
- **To somebody without an account: never.** Facebook's invitation mails to such people were unlawful without their consent ([BGH, I ZR 65/14](https://www.lto.de/recht/hintergruende/h/bgh-urt-i-zr-65-14-facebook-freunde-finder-unlautere-werbung-spam)).

**With a yes that was asked for, the question need not be answered.** That is why the recommendation asks. One box, not ticked: "Mail me when somebody wrote and I have not looked for a day. At most once a week." What it needs besides: a line in the privacy text (that, why, by whom it is sent: Cloudflare), the day of the yes kept with the account, and gone with it.

## What it costs

[Cloudflare's mail](https://developers.cloudflare.com/email-service/platform/pricing/), the one [DEPLOY.md](../DEPLOY.md) names: 3,000 a month in the plan, then $0.35 a thousand. *Estimate*: two codes a month for each driver as there, and all of them have said yes.

| a month | 100 drivers | 1,000 | 20,000 |
|---|---|---|---|
| codes, as now | 200 mails | 2,000 | 40,000, $13 |
| one such mail each | 100, **$0** | 1,000, **$0** | 20,000, **$7 more** |
| the most there can be, one a week each | 430, **$0** | 4,300, **$1.20 more** | 87,000, **$30 more** |

**It is not the money but the day's number.** [A new account may send few a day](https://developers.cloudflare.com/email-service/platform/limits/) ▲, and nobody gets in without a code. So codes go first: this mail has a share of the day of its own, and waits till tomorrow when it is used up. A mail that comes back switches it off for that address.

## If the answer is yes: a day

1. The box, in Settings and once in Messages as the first message comes; the day of the yes with the account. 2. In the clean-up that runs every quarter of an hour: who has said yes, has something unread from a person for a day, was not here since, had none for seven days. 3. The mail, plain text, through `server/src/mail.ts`, which has one way out for all. 4. The page with the one button, and the POST. 5. Tries: never twice, never of a stranger, a muted or a blocked one, never while "Away", none after the press, none after three. 6. On `pacer-try`: one that arrives, and one press in Gmail and in Apple's Mail.

**For the owner:** yes or no; and if yes, whether it is asked (recommended) or on by itself with a way out, which a lawyer would have to look at first.
