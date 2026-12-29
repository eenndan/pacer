# A phone of five years ago (SRV-99, 2026-12-28)

One person's way through the app, in one browser that was never here: `web/scripts/online/oldphone.mjs`. Chrome of a quick machine with the page's own threads six times slower, 390x844, behind a line of 4 or 1.6 Mbit/s with 150 ms there and back
that speaks HTTP/2 as Cloudflare does (`front.mjs`). NOT a phone: films are decoded at the machine's speed, and nothing here has only 3 GB.

## Before
The middle of three, in milliseconds; at 4 Mbit/s, and in brackets at 1.6. Measured before anything was built.

| | there | longest standing still | all of it past 50 ms | frames a second, longest gap | KB over the line | requests, of them questions |
|---|---|---|---|---|---|---|
| opened from a link to a lap, by a browser that was never here | first paint 1,083 (1,627), read 1,856 (2,622), a press answered 3,288 (5,993) | 127 (137) | 242 (270) | | 1,066 (1,003) | 178, 22 |
| its film runs | 3,515 (6,177) since the link | 50 (58) | 0 (11) | 57 (56), 83 ms (117); the film 30 (31) | 3,078 (1,232) | 18, 12 |
| Compare, two films | 1,704 (2,662) | 262 (277) | 303 (301) | 60 (58), 17 ms (50); the films run 5.0 and 5.4 s of 5 (3.9 and 4.1) | 4,293 (2,965) | 106, 18 |
| Home, scrolled a minute | 1,230 (1,972) | 262 (277) | 1,200 (1,580) | 48 (47), 483 ms (417) | 12,517 (8,107) | 982 (976), 132 |
| a comment | 711 (2,911), a letter 104 (96), sent 355 (406) | 86 (155) | 141 (208) | | 3,228 (1,748) | 38, 31 |
| Activity | 889 (1,180) | 181 (293) | 390 (742) | | 448 (336) | 39, 29 |
| back | 316 (330) | 95 (108) | 65 (87) | | 3 | 4, 4 |
| ten laps, one after another | 537 (870) each | 161 (164) | 577 (655) | | 16,751 (7,381) | 274, 261 |

What the page holds, swept: before ten laps 512 MB, 5,269 elements and 819 listeners, after them 543 MB, 4,646 and 830; in another run after twenty 514 MB and 4,532. What is closed is given back.

How the measuring was wrong first, for whoever measures next: Playwright holds an element that `waitForFunction` answers with, and with it the page that was closed (it looked like 13 MB lost with each lap); `wrangler dev` speaks HTTP/1.1, and a page of 150 small
files waited two seconds for them that Cloudflare does not take; and between two programs of one machine lie megabytes on the way, behind which each press waited twelve seconds.

## The three dearest
1. **A lap opened from a link answers no press for 1.4 s after it can be read, 3.4 on the slower line.** Like, Compare, comment, Send and Save waited for all that the lap is held to. The last of it, the lap that holds the record, is asked for in a third round and comes behind the film; none of
   them needs it. And the lap's own page and data were asked for only once the app around it had run, 0.3 to 0.4 s late. **Mended**, below.
2. **Compare, Home and Activity stand still for a quarter of a second** after the press that opens them, and Home as it is scrolled. Of the four causes named here first three were wrong. The heading that is looked for and the row of tabs do lay the page out early, but without them the next one that asks does,
   and nothing is won; whether two laps are level is worked out once for the two and not three times, only in the frame the card appears in. **Mended** in part, below.
3. **What goes over the line**: a minute of Home is 12.5 MB, 4.5 of them the app put by for later, and a lap that is opened asks 26 questions and brings 1.7 MB. **Mended**, below.

## The first mend
All of a lap's page but the lap that holds the record is drawn a round of questions sooner, with its sheets; what is held to the record comes when that is there, and where it does not come the lap is there all the same. The lap itself is asked for with the first files, and its page's code
right after the navigation. With the first files too the code took the line from the first thing one sees, 0.25 to 0.5 s; so it waits for the navigation.

Two builds in turn, the middle of five; a browser that was never here, at 4 Mbit/s and in brackets at 1.6:

| ms after the link | before | now |
|---|---|---|
| first paint | 1,130 (1,588) | 1,135 (1,569) |
| the lap can be read | 1,711 (2,416) | 1,583 (2,395) |
| Like, Compare, comment and the others are there | 3,190 (5,661) | 2,107 (2,867) |
| a press is answered | 3,502 (5,968) | 2,367 (3,121) |

Its film ran after 2,790 and not 3,888 (3,467 and not 5,360): the middle of three, before the code was put behind the navigation, and not measured again since. The page as it stands in the end is the same picture (three readers, two sizes, light and dark; what differs is how many minutes ago something was, and the edge of one helmet).
Held by `web/scripts/online/linked.mjs`, which holds answers back and counts: while the record's lap is on its way the row is there and Like, Compare, comment, React and More answer, no film begins anew when it comes and nothing opens by itself, and the lap is asked for beside the app, once.

## The second mend: what stands still
Two builds in turn, one machine six times slower from the first moment, the middle of five; the longest it stood still at once, ms:

| | before | now |
|---|---|---|
| Compare opens | 323 (228 to 354) | 237 (210 to 299) |
| Home is scrolled | 289 (274 to 356) | 183 (153 to 251) |
| Home opens | 187 (167 to 287) | 169 (132 to 285); all of it past 50 ms 356 and 218 |
| Activity opens | 183 (173 to 219) | 197 (171 to 199): the same |

- **Compare**: on a slow phone the laps and their films are one task, what is under them the next.
- **Home as it opens**: the first track in sight was drawn by the page, as nobody knew yet what one takes: 90 ms. On a slow machine it is the worker's, as all after it were.
- **Home as it scrolls**: whether two laps are level is worked out ahead, one card at a time, while nothing else is to do.
- "Slow" is a machine that has stood still for 0.1 s twice since the page was opened (`src/kit/slow.ts`). Nowhere else is anything in pieces, so a quick phone shows what it showed. Safari and Firefox do not say, and are taken for quick ones: there the first two do nothing.
- Tried, measured and left out: Activity in two pieces (240 and 229, 232 and 228: nothing), one card a frame on Home (176 to 263: worse), the heading and the tabs as above. **Activity still stands still as long as before**: its helmets are a document each, and that wants another way of drawing them.

## The third mend: what goes over the line
The whole way through, at 1.6 Mbit/s, the middle of three (web/main and this in turn):

| | before | now |
|---|---|---|
| a minute of Home | 7.7 MB, 1,006 requests | 3.8 MB, 136 requests |
| ten laps | 257 questions | 192 |
| a comment can be written, after the lap is opened (the middle of five) | 3,403 ms | 921 ms |

At 4 Mbit/s a minute of Home is what it was, 14.2 MB: that line carries it. Ten laps ask 193 there and not 263, and a comment can be written after 1,075 ms and not 1,856.

- What is put by for later (4.6 MB) waits for a good line where the browser says that data is saved, or "3g" or less, or where one file of it (84 KB), fetched once the page is quiet, comes at under 2 Mbit/s. That file is measured as 1.6 at 1.6, 1.9 at 1.9 and 2.5 at 2.5. One phone six times slower on a good line has it in 12 to 19 ms, where 340 would be slow. Found slow it is tried once more after 20 s, then not for four hours, or when Chrome tells of a better line. An app on the home screen has it at once. Until then the app does not open without a line in that browser: Settings, "Works offline", says so and has "Get it now". Where a recording is opened its reader comes on any line.
- The comments' files came with all of that, so without it a press on them took two seconds longer. They come now by themselves once the lap's page has settled, on every line.
- The parts of a lap's page asked for its reader three times and for its comments, faces and telemetry twice, a moment after each other: an answer is good for three seconds, or until something is written or the server says that something changed. The bell asked four questions after each page: while the line on which the server tells is open it is every twenty seconds.
- Held by `web/scripts/online/spared.mjs`, which counts.

**Not mended, not measured:** a browser that has the app already takes each new version whole on any line, as the browser itself begins it. The films are most of what is left. No real phone was in this.

How the measuring was wrong this time: the build called "before" was not web/main but one with the four tries in it, and so what helped looked useless and the other way round; and the two servers' stores had drifted apart. Look at what is served, and copy the store, before each round.

The line was taken first from what Chrome says of it (`navigator.connection.downlink`), and every walk gave it a made-up figure. A Chrome that has measured nothing yet says 1.3 to 1.6 Mbit/s on any line: everybody's first visit would have been a slow one, and nobody's app put by. The walks of the service worker on GitHub found it. The first measuring of its own was wrong too: it went by what the page had got, a hundred small files, and those measure the server and the processor. With the machine slowed and not the line it called a good line slow in 14 openings of 15: an old phone at home would never have had the app. With one file, four such phones at once, on two processor cores with the server beside them, had it 16 times of 16, two at the second try. Six and eight at once were still taken for slow there: each had a small part of one core, which no phone has.

## A place that was lost
A comparison opened from a message or a link stood at its place in the corner and, once in some twenty times on a slow machine, went to the corner's beginning a quarter of a second later: the player's way to a new stretch and the stage's putting back of the place are two effects, and there the second ran first. The player asks where to begin now: 40 openings of 40. (What was sent was the place at the press.)
