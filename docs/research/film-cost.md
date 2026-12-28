# What the films cost, and what they are made of

SRV-99, 2026-12-27. *Estimates* for 10,000 drivers after a year, by the assumptions of [DEPLOY.md](../DEPLOY.md), section 5: 10 laps of a minute each a month, nothing deleted, $0.0185 a GB. Nobody has counted real
drivers. **The figures before this left out the small films and the sound: a month after a year is about $955, not $740 (about $915 since the database costs less, 2026-12-28).**

| a minute of a lap | size | after a year | a month |
|---|---|---|---|
| the large film, 720p at 4 Mb/s, with its sound | 31.4 MB | 37.7 TB | $700 |
| the small one for phones, 360p at 0.9 Mb/s with the same sound | 8.2 MB | 9.8 TB | $180 |
| **both** | 39.6 MB | 47.5 TB | **$880** |
| of these, sound (a GoPro's is about 0.19 Mb/s; not measured on a recording here) | 1.4 MB in each | 3.4 TB | $65 |
| cover, telemetry | small | | |

Films of 40 s measured before (SRV-44) were 21.3 and 5.6 MB: 32 and 8.4 a minute.

- **Made to size.** Chrome on Linux made 3.99 Mb/s where 4 were asked for, and 0.90 for the small one (20 s of a kart film with next to no sound). A phone's own encoder was not tried: none is here.
- **Copies kept: one of each**, and one more for each who opens somebody's lap from a file and keeps it. A lap's film made anew lets the old one go.
- **Of deleted laps nothing is kept.** Their files are let go with the lap and taken away by the next clean-up, within 15 minutes; one that was sent up and never belonged to a lap goes after an hour.
- **A view is one request** for the film (30 s watched to the end, on a lap's page and in Watch, in Chrome): $0.36 a million, so nothing beside the store.
- **Films nobody looks at** are most of it by then, but nobody knows how many. When a film was last seen is written down already.

## What brings it down

| | a month, after a year | who sees a difference |
|---|---|---|
| today | $880 | |
| **after 30 days in the cheaper store** (R2 Infrequent Access) | about $510, and $10 for each TB of old films watched | nobody: the same bytes, no film goes |
| 3 Mb/s in place of 4 | $715 | side by side a careful eye on a large screen; on a phone nobody in the one picture below |
| both | about $410 | as above |
| unwatched ones small after 30 days, only the cover after a year (choice 12) | $240 | who opens an old film |
| that, and the cheaper store after 60 days | about $170 | as above |
| sound at 96 kb/s | about $30 less | not tried |

**The cheaper store.** $0.01 a GB a month in place of $0.0185, $0.01 for each GB read, two to two and a half times the price for each request, and at least 30 days are paid for. A film watched whole once a month costs about the same in either; most old ones are
watched less. It is a rule of the bucket, no code, and it takes all that is in there, covers, telemetry and voices too, which are small but read more often: `wrangler r2 bucket lifecycle add pacer-media old-films --ia-transition-days 30 --jurisdiction eu`. It cannot be tried on a developer's machine. *These prices come from a search,
not from Cloudflare's page, which could not be reached; the same search had $0.015 for the usual store, by which today is $715 and the rule makes it $495. To be read there before it is set.* With choice 12 on, let the rule wait 60 days: what is deleted before its 30 days are over is paid for all the same.

**3 Mb/s.** SRV-31 looked at 12 s of a real 4K film: at 3 asphalt and grass are softer beside 4, and hard to tell alone. Here the same moment at 4, 3 and 2, made by the app's own export in Chrome, first as wide as a phone shows it, then a part of
it at full size on a desktop. The film it was made of was itself small (1.4 Mb/s), so it flatters the lower ones: SRV-31's figures are the ones to go by. Likeness to it (SSIM): 0.964, 0.951, 0.927.

![A phone](clip-rates-phone.jpg)
![A desktop](clip-rates-desktop.jpg)

## Tried, and left

No more bits than the recording itself has: a film of 1.4 Mb/s comes out at 4, nearly three times its size. But made at its own rate it measures softer (SSIM 0.89, at one and a half times 0.93, at 4 Mb/s 0.96), for it is coded a second time.
Recordings of a GoPro have ten times the bits, so it would save next to nothing.
