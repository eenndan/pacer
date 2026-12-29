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

## What each way saves, with 20,000 drivers

SRV-99, 2026-12-29. *Reckoned* (`node server/scripts/month.mjs --clips`, where every supposed figure stands), from the sizes at the top of this page. It is some $25 more than in the table of a whole month, which goes by 39 MB a lap and not 39.6.

| 20,000 drivers, clips alone, a month | after a year | saved | where a fifth of the old are watched | after three years | and with that fifth |
|---|---|---|---|---|---|
| as it is | $1,758 |  | $1,758 | $5,275 | $5,275 |
| old ones in the cheaper store, after a month | $1,018 | $741 | $1,192 | $2,919 | $3,473 |
| 3 Mb/s in place of 4 | $1,425 | $333 | $1,425 | $4,276 | $4,276 |
| AV1, the large one alone | $1,265 | $493 | $1,265 | $3,796 | $3,796 |
| AV1, both | $1,160 | $599 | $1,160 | $3,479 | $3,479 |
| sound at 96 kb/s | $1,697 | $61 | $1,697 | $5,092 | $5,092 |
| unwatched: the small one alone after a month | $480 | $1,278 | $736 | $1,208 | $2,022 |
| the same, and the cover alone after a year | $480 | $1,278 | $736 | $480 | $1,439 |
| unwatched: the cover alone after three months | $440 | $1,319 | $703 | $440 | $1,407 |
| small after a month, cover after a year, what is left in the cheaper store after two | $341 | $1,417 | $648 | $341 | $1,408 |

- **"Where a fifth of the old are watched"**: once a month each, all of them. Such a film is not made smaller, and from the cheaper store it costs a cent for each GB read. Only the ways that touch old films depend on it. Such films pile up: with that fifth it grows by some $350 each year still, and the cheaper store adds next to nothing by the third, for a film read once a month costs two cents a GB there and 1.85 in the usual one. Films that are never touched (a record, a highlight, "Keep the video") are not reckoned with, and add to it. When a film was last seen is written down already, so the true share can be read once there are drivers.
- **The price of the usual store.** $0.0185 a GB is, by two pages found in a search, what Cloudflare takes of plans that begin in 2027; until then, and by its own page as the search has it, it is $0.015. At that all that stays in the usual store is a fifth less ($1,425 in place of $1,758), and the cheaper store saves $435 and not $740. Beside small films after a month (choice 12: $389, or $597 with a fifth watched) it makes $307, or $610: a saving of $82 a month, or $13 more. To be read there before anything is set.
- **Not sending again what was sent** saves next to nothing *in money*: what goes out of R2 is free. 200 parts of films a driver and month are 4 million requests, within what the plan has of reads there and $1.20 as requests to the server. A film is kept by the browser already, and asked for with "has it changed" (304). And nothing is stored twice: a film
  made anew lets the old one go. For whoever watches at the track on a phone's line it would be worth more than for the bill.

**Smaller at the same look: AV1.** 12 s of the kart film in `docs/media` (720p, itself only 1.4 Mb/s), made again by Chrome's own encoders on Linux with the app's settings, a key frame a second; then the same with grain laid over it, as a camera's own picture has it. VMAF against what went in, 100 is the same:

| asked for, Mb/s | the film | with grain |
|---|---|---|
| **H.264, 4** (today) | **89.7** | **87.6** |
| H.264, 3 | 83.1 | 80.6 |
| VP9, 3 | 90.6 | 88.8 |
| AV1, 3 | 92.0 | 90.2 |
| **AV1, 2.5** | **89.2** | **87.1** |
| AV1, 2 | 85.4 | 83.1 |

So AV1 needs some 2.5 where H.264 needs 4: 37 % less. The small film at 640x360: H.264 at 0.9 has 76.3, AV1 at 0.53 has 75.9 (41 % less; reckoned with 35). VP9 lies between, some 28 % less. Making AV1 took 2 to 2.5 times as long as H.264 here (7 to 8 s for 12 s of film, with other work beside it). **What speaks against it:** Safari plays AV1 only where the chip does,
from the iPhone 15 Pro (not the 15), the 16 and the M3 on; others would need the small film in H.264, and see no better one. Whether a phone's browser can make it at all, how warm it gets and how long it takes was not tried: there is none here. **One film, one browser's encoders, no recording of a GoPro as it comes from the camera**: before it is built, that is to be looked at first.
H.264 made with more patience would save less, and no browser offers it.

## Tried, and left

No more bits than the recording itself has: a film of 1.4 Mb/s comes out at 4, nearly three times its size. But made at its own rate it measures softer (SSIM 0.89, at one and a half times 0.93, at 4 Mb/s 0.96), for it is coded a second time.
Recordings of a GoPro have ten times the bits, so it would save next to nothing.
