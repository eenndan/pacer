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
2. **Compare, Home and Activity stand still for a quarter of a second** after the press that opens them. No one cause: a heading that is looked for lays the page out that is about to go (47 ms), the row of tabs measures itself in the middle of being built (60), whether two laps are level is worked out
   again for the same two (20 to 35, three times over in Compare), each drawn helmet is a document of its own (13 of them in Activity, some 100). Next.
3. **What goes over the line**: a minute of Home is 12.5 MB, 4.5 of them the app put by for later, and a lap that is opened asks 26 questions and brings 1.7 MB. Next.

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
