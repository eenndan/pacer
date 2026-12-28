# What only you can decide before strangers may come in

SRV-98, 2026-12-27. What protects against abuse is built, but for one small thing ([SAFETY.md](SAFETY.md), 6). What is left are choices about people and money. **None of them is made**: each line says how it is today, and
that stays so until you say otherwise. "To build" means: your answer is needed first, then it is a piece of work.

**A server for friends alone** needs choice 1, a text of terms and one on privacy, and a domain that can send mail. But beware: **nothing keeps others out.** Whoever has the address of the page can make an account (choice 2).

## Choices

| | today | what would change | what I recommend | |
|---|---|---|---|---|
| **1. How old must somebody be?** | not set, and without it the server stays shut | Karting has junior classes, and a lap says where a child was and when. 16 is the highest age EU data law sets for agreeing by oneself; some countries take 13 to 15 | **16**, by a tick at sign-up. Juniors can come later, with their parents | a setting |
| **2. Who may make an account?** | anybody with an e-mail address | Only invited people: a word or a link of yours lets somebody in. Slower to grow. Floods of made-up accounts are gone, and most trouble from strangers. What is public can still be read by anybody, and what invited people share still needs somebody who reads reports | **Invited people first**, for some weeks, then anybody | to build |
| **3. Is a new lap public?** | yes, unless its driver chose otherwise beforehand | Private first: nothing gets out by accident. The pages look emptier, for many never change it | **Ask once, at the first lap**: "Everybody" or "Only who follows me", nothing chosen beforehand. (Pacer does not know who is under 18; to treat them otherwise it would have to ask for a year of birth) | to build |
| **4. Ask before somebody follows?** | no: whoever follows sees followers' laps at once, and can be blocked afterwards | "Followers" would be a circle one has chosen. A question to answer for each follower | **Yes for whoever chose "Only who follows me"**, no for the rest: else that word promises more than it keeps | to build |
| **5. Can anybody read a club?** | yes: its people, days, notes and laps, without an account too | Closed clubs: only members see who will be at which track on which day. New clubs are harder to find | **Name and laps open, planned days and notes for members.** Where somebody will be next Saturday is what a stranger could misuse most | to build |
| **6. Who reads reports, and how fast?** | nobody is named. Staff get a mail within a quarter of an hour, or an hour and a quarter if one has just gone out. It does not say what it is about | – | **Two people by name, within 24 hours**, and each new one opened soon, for it may be about a child or a threat | two names |
| **7. An address people can write to** | none | It stands on "Report a problem". EU law probably asks for one | A mailbox that both of the two read | a setting |
| **8. What may it cost a month?** | no limit is set | One internet connection can now cost $2 to $6 a day in database, where it was some $90; somebody patient with many accounts, or many connections, more | **An alert at $30 and one at $100.** An alert only tells you, it stops nothing, and ordinary growth gets there too: decide now what happens at the second. A switch that lets no new accounts in is to build | alerts: a setting |
| **9. Turnstile** (Cloudflare's check that a person is asking) **and the rate limit** (its brake on too many requests from one connection) | built, off | A small window asks "are you a person?" before a code is sent, or a report without an account. Cloudflare sees those visitors. Both are free. If the check breaks, nobody can sign in by mail until it is mended; it was not tried on an iPhone's Home Screen | **On, before strangers come**, after trying both of these on a second copy. Not needed once only invited people can come in (choice 2); until then better for friends too | a setting |
| **10. How long is somebody signed in?** | 90 days from the last visit; a mail tells of a new device | 30 days: a lost phone is shut out sooner, everybody types a code more often | **Leave it at 90** | – |
| **11. How long are settled reports kept?** | for good. The name and e-mail typed into the form go after 180 days; which account reported, what was written and what staff did stay | Your privacy text has to name a time | **One year**, then only what was decided and when | to build |
| **12. Films nobody watches** | kept for good | About $880 a month after a year with 10,000 drivers. If unwatched ones shrink after 30 days, and only their picture stays after a year, about $240, if nobody watches old ones. The lap stays, and so do records and films a driver keeps ([DEPLOY.md](DEPLOY.md), section 5) | **Set it before the first driver comes**: to say so in the terms is easy now, and hard later | a setting |
| **13. A child's laps, put in by a parent** | Pacer knows nothing of children. A mother made an account in her daughter's name, 12, and nobody asked | *A child's account*: closed from the start, no stranger can write, follow or find it, a parent's address behind it. It is what parents look for, and it means parents' consent, under EU law, and a year of birth that has to be kept. *No children*: the least age stands on the first page, and a parent posts in their own name, as "my daughter's lap". Little to build, fewer juniors | **No children at first**, said before somebody signs in and not after; then a child's account together with choice 1 | to build |
| **14. Old films in a cheaper store** | all films in the usual one | About $880 a month after a year with 10,000 drivers becomes about $510. No film goes, none looks different. A film older than 30 days costs a cent for each GB that is watched. Where choice 12 is made as well most of it is saved already: then $240 becomes about $170. The prices come from a search and are to be read at Cloudflare first; the usual store was cheaper there, and the saving about $220 instead of $370 ([film-cost.md](research/film-cost.md)) | **Yes, from the first day**, once the prices are read | a rule of the store, no code |
| **15. Films a little smaller** | 4 Mb/s | 3 Mb/s: about $165 less a month then ($880 becomes $715), and a fifth less to send up from the track. Beside each other on a large screen asphalt and grass are softer. On a phone we saw no difference in one picture of a film that was small already ([pictures](research/film-cost.md)), and in lists a phone plays the small film anyway. Films already shared stay as they are | **Leave it at 4**, and think of it again when films cost more than $100 a month | one figure |
| **16. Does whoever sent something see that it was read?** | no: "Sent" is said, and nothing of whether it was opened | With it people stop asking, as in WhatsApp; but everybody then tells everybody when they looked, a coach their pupils and a parent a stranger. Eight of twelve who sent something looked for it (SRV-101) | **No**, or by one's own choice and for both sides alike, off at first | to build |
| **17. May a lap for followers be opened by one person it is sent to?** | no: they are told that it isn't available, and the sender that they can't open it | A lap goes to a grandmother or a coach who does not follow, and to nobody else. But whoever has it by the message keeps it until it is taken back, and "Followers" is no longer followers alone. All four who tried it (SRV-101) expected it to open | **Yes**, for that one person, said at Send, and ended by taking the message back | to build |

**What four people who knew nothing of Pacer ran into** (SRV-101, fourth round, [the walk](../web/docs/walks/2026-12-26-fresh-eyes.md)); it decides nothing, it is what speaks for a side:
- *Choice 1*: a mother looked for an age in five places before signing in and found none. Where the terms are set, the age is asked with them, after the mail address: she would still have looked in vain on the first page.
- *Choices 3 and 4*: for "Followers" she could not say who that is. The page says it now: whoever presses Follow. **That is the truth, and it is not what she wanted**: she looked for one switch "Private account", with followers to be let in one by one, and stopped there.
- *Choice 5*, the other way: a young man who came by a friend's link judged a club blind, for what is on is told to members alone (what a club's head writes). Planned days he saw. Closing those too makes a club emptier still for whoever thinks of joining.
- *Choice 5*, for it (SRV-98, [2026-12-28](../web/docs/walks/2026-12-28-club-outside.md)): of four people who ran a club with their own eleven-year-old in it, **all four wanted to keep the child's name off** what a stranger sees, or to be asked before somebody joins. They are told now that every name is seen, a child's too, and that anybody can join; neither can be changed. What would answer it: a club whose people are named to its members alone, or one that lets people in by a yes.
- *Choice 5* once more, the other way (SRV-101, [2026-12-28](../web/docs/walks/2026-12-28-causes.md)): of four new people whom a friend had sent a club's link with "come with us some time", **all four looked for the next date, and gave up**: it is shown to members alone, and all four found it only once they had made an account and joined. None could tell whether a beginner may come. The page says now that dates are for its drivers; whether strangers see them is yours. What speaks against it stays: where somebody will be next Saturday.

## Choices that can hardly be changed later

- **The domain.** Every passkey belongs to it: on another one all of them are void.
- **Whether the data stays in the EU.** It is set when the database and the store of films are made, and never after. I recommend yes.
- **Who answers for the data**, by name and address. It stands in the privacy text, and all else hangs on it.
- Whether films get a second copy. The database can be taken back to any minute of the last 30 days, films cannot. Without one, say so in the terms.
- Whether the whole domain is asked over https alone, not only this page. Easy to begin, slow to take back.

## What needs somebody qualified

I am no lawyer, and code cannot settle these.

- **The Digital Services Act** (EU). Built, after what I know it asks of a small host: a report without an account, with the place, the reason and that it is said in good faith, and name and address for those who give them (without one nobody can be
  answered); a number at once; an answer; a reason to whoever's things were hidden or whose account was shut, where staff write one; an objection for whose account was shut, and for something hidden by the same form as a report; a log. *To check*:
  whether that and its words are enough, whether you count as a small enterprise (then most of the heavier duties should not hold), whether you need a representative in the EU, and a contact for authorities.
- **Crimes that threaten somebody's life or safety, and pictures of abused children**: whom to call, what must be kept, and what must not even be looked at or copied. It must be written down before the first report comes, not after.
- **The privacy text, the terms, the record of processing**, and whether an impact assessment is needed: films of faces and number plates, places and times, children. Also whether 16 is enough for the terms, and outside the EU.
- **Parents' consent**, if you ever go under 16.
- **If data gets out**: in the EU the authority has to know, as a rule, within 72 hours. Who does that, and who tells the people?

## What needs somebody else's eyes

- A person from outside who tries to break in, for a day or two, on a second copy of the server on Cloudflare's network. Everything so far was tried on one machine, by those who built it.
- Turnstile, the rate limit and mail there: I had only stand-ins for them.
