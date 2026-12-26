# What only you can decide before strangers may come in

SRV-98, 2026-12-26. What code alone can do is done, as far as I see ([SAFETY.md](SAFETY.md) has the list, and what is still open in it). What is left here are choices about people and money. **None of them is made**: each line says how it is today, and that stays so
until you say otherwise. If you only want to let friends in, the first four are enough.

## Choices

| | today | what would change | what I recommend |
|---|---|---|---|
| **1. How old must somebody be?** | not set, and without it the server stays shut | Karting has junior classes, and a lap says where a child was and when. In the EU the age at which somebody can agree by themselves is 13 to 16, by country | **16**, by a tick at sign-up. It is right in every EU country, and juniors can come later, with their parents. Do not open without this |
| **2. Is a new lap public?** | yes, unless its driver chose otherwise beforehand | Private first: nothing gets out by accident. The pages would look emptier, for many never change it | **Ask once, at the first lap**: "Everybody" or "Only who follows me", nothing chosen beforehand. For anybody under 18, followers first |
| **3. Ask before somebody follows?** | no: whoever follows sees followers' laps at once, and can be blocked afterwards | "Followers" would be a circle one has chosen. One more question to answer for each follower | **A switch, off for a public profile, on for whoever chose "followers"** in choice 2: else that word promises more than it keeps |
| **4. Can anybody read a club?** | yes: its people, days, notes and laps, without an account too | Closed clubs: only members see who will be at which track on which day. New clubs would be harder to find | **Names and laps open, planned days and notes for members alone.** Where somebody will be next Saturday is the only part of it a stranger could misuse |
| **5. Who reads reports, and how fast?** | nobody is named. Staff get a mail within a quarter of an hour, once an hour at most | – | **Two people by name, within 24 hours**, and at once where a child or a threat is in it. I would not open before there are two |
| **6. An address people can write to** | none | It stands on "Report a problem". The law asks for one | A mailbox of its own that both of the two read |
| **7. What may it cost a month?** | no limit is set | One person on one line can now cost about $2 a day in database, where it was some $90; many lines together can still cost more | **An alert at $30, and one at $100**, and decide now what happens at the second: shut the door to new accounts, or pay |
| **8. Turnstile and Cloudflare's rate limit** | built, off | A small window asks "are you a person?" before a code is sent to whoever is not signed in. Cloudflare sees those visitors. Both cost nothing | **On, before strangers come.** For friends alone not needed |
| **9. How long is somebody signed in?** | 90 days from the last visit; a mail tells of a new device | 30 days: a lost phone is shut out sooner, everybody types a code more often | **Leave it at 90** |
| **10. How long are settled reports kept?** | for good; the name and address of whoever reported go after 180 days, what staff did stays | Your privacy text has to name a time | **One year**, then only what was decided and when |
| **11. Films nobody watches** | kept for good | About $840 a month after a year with 10,000 drivers, $230 if unwatched ones shrink after 30 days and go after a year ([DEPLOY.md](DEPLOY.md), section 5) | **Set it before the first driver comes** (30 and 365 days): to say so in the terms is easy now, and hard later |

## What needs somebody qualified

I am no lawyer, and code cannot settle these. They are marked because I built something that touches them.

- **The Digital Services Act** (EU). Built, after what it asks of a small host: a way to report without an account, with place, reason, name and address and good faith; a number at once; an answer with the reason and what
  else one can do; a reason to whoever's things were hidden or whose account was shut; an objection a person looks at; a log. *To check*: whether the words are enough, whether you count as a small enterprise (then the
  heavier duties do not hold), whether you need a representative in the EU, and what a contact for authorities has to say.
- **Crimes that threaten somebody's life or safety, and pictures of abused children**: whom to call, what must be kept, and what must not even be looked at or copied. It must be written down before the first report comes, not after.
- **The privacy text, the terms, the record of processing**, and whether an impact assessment is needed: films of faces and number plates, places and times, children.
- **Parents' consent**, if you ever go under 16.
- **If data gets out**: in the EU the authority has to know within 72 hours. Who does that, and with what list of whom to tell?

## What needs somebody else's eyes

- A person from outside who tries to break in, for a day or two, on a second copy of the server on Cloudflare's network. Everything so far was tried on one machine, by those who built it.
- Turnstile, mail and the visitors' addresses there: I had only stand-ins for the first two.
