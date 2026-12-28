# A phone of five years ago (SRV-99, 2026-12-28)

One person's way through the app, in one browser that was never here: `web/scripts/online/oldphone.mjs`. Chrome of a quick machine with the page's own threads six times slower, 390x780, behind a line of 4 or 1.6 Mbit/s with 150 ms there and back.
NOT a phone: films are decoded at the machine's speed, and nothing here has only 3 GB. The middle of three; milliseconds. Written down before anything was built.

## Before
(Being taken again: this is with a test server that speaks HTTP/1.1, six files at a time. Cloudflare speaks HTTP/2, and so a lap opened from a link is read in half the time told here.)

At 4 Mbit/s, and in brackets at 1.6:

| | there | longest standing still | all of it past 50 ms | frames a second, longest gap | KB over the line | requests, of them questions |
|---|---|---|---|---|---|---|
| opened from a link to a lap, by somebody new | first paint 1,002 (1,195), read 3,607 (4,217), a press answered 4,487 (5,255) | 127 (123) | 187 (209) | | 906 (666) | 181, 25 |
| its film runs | 5,074 (5,559) since the link | 0 (50) | 0 (0) | 56, 67 ms; the film 30 (29) | 3,154 (1,262) | 21, 15 |
| Compare, two films | 1,814 (2,059) | 251 (256) | 274 (267) | 60, 17 ms; the films 30 and 30 or less (23 and 14) | 3,602 (2,041) | 106, 17 |
| Home, scrolled a minute | 873 (933) | 255 (277) | 1,302 (1,300) | 49 (48), 433 ms (317) | 10,765 (4,952) | 979 (969), 130 |
| a comment | 938 (883), a letter 64 (88), sent 368 (370) | 104 (88) | 142 (131) | | 3,270 (1,280) | 39, 32 |
| Activity | 1,006 (1,026) | 237 (232) | 473 (528) | | 234 (126) | 38, 29 |
| back | 256 (217) | 73 (85) | 28 (43) | | 4 | 4, 4 |
| twenty laps, one after another | 294 each | 189 | 2,281 | | 15,766 | 541, 529 |

What the page holds, swept, at the start and after each five of those laps:

| laps | 0 | 5 | 10 | 15 | 20 |
|---|---|---|---|---|---|
| memory of its process, MB | 496 | 494 | 522 | 518 | 514 |
| elements | 5,151 | 4,463 | 4,651 | 4,598 | 4,532 |
| listeners | 808 | 836 | 830 | 830 | 828 |

(First this said 516 to 770 MB and 13 MB lost with every lap. That was the measuring: Playwright holds an element it is answered with, and with it the page that was closed. The app gives back what it closes.)

## The three dearest
To be written once each is traced to its cause.
