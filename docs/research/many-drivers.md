# With 20,000 drivers

SRV-70, December 2026. What the server of the web app reads when many use it, and what was changed so
that a page costs what it shows and not what there is. D1 bills by rows read and answers one question
at a time, so rows are what counts here; the times are of one shared Mac and move by a factor of three.

**In short.** On 20,000 invented drivers, 200,000 laps and a million likes, comments, follows and
reactions, the clean-up read 2.1 million rows every 15 minutes, a shared lap up to 2.3 million, a closed
account 3.3 million, the record book 0.9 million. These are now 32,000, 3,500, 384,000 and 73,000. The
answers are the same. SRV-75 then took the long lists in pages: where a page was sent 2 to 9 MB in one
answer it is now at most half a one. SRV-81 did the same for head to head, stories, search, rivals, clubs,
challenges and collections: each of their answers is under 200 KB. SRV-85 did it for who the reader is, which
every page asks, and for a driver's own page. What is left is at the end.

## How it was measured

`node server/scripts/many.mjs --city --state <folder>` fills a store of 1.6 GB: a few drivers, tracks and
clubs have very much (14,000 followers, 9,000 likes on one lap, 4,000 comments under it), most have
next to nothing. `cost.mjs` asks every question the page asks, `writes.mjs` makes every change it makes,
`cost.mjs --sweep` runs the clean-up; `--plans` names the tables that are gone through whole. "Before" is
the store and the code before SRV-70, "after" the same store with migrations 0070 to 0073. The reader is a
driver who has been to sixty tracks and has more than most. `cost.mjs --keep` and `--same` compared
every answer before and after, for three readers, one of whom has blocked record holders.

## What is looked at

Rows read, the dearest first. What is not here read under 9,000 before.

| | before | after |
|---|---|---|
| Records: the whole record book | 916,623 | 72,877 |
| Challenges | 567,976 | 44,847 |
| Explore, signed out | 337,759 | 31,756 |
| Explore, signed in | 332,026 | 66,079 |
| Tracks | 134,967 | 74,971 |
| Home by pace | 103,977 | 9,308 |
| A leaderboard at the fullest track | 64,699 | 16,650 |
| Rivals | 59,643 | 35,302 |
| Regulars of the fullest track | 57,421 | 31,986 |
| Laps of the largest club | 53,783 | 54,269 |
| All records, as laps | 45,403 | 34,752 |
| Stories | 45,215 | 13,217 |
| Search for one letter | 33,711 | 32,720 |
| Search for what nobody is called | 66,115 | 14 |
| Two drivers side by side | 30,507 | 12,636 |
| The largest club | 29,322 | 28,221 |
| Comments under a lap with 4,000 | 29,689 | 29,690 |
| Duels | 23,309 | 1,350 |
| Who the reader is, asked by every page | 20,865 | 17,335 |
| The most followed driver | 17,248 | 3,001 |
| The record book of one track | 14,533 | 361 |
| Challenges of a club | 14,380 | 1,285 |
| Challenges a lap counts for | 7,233 | 8 |

The feed reads about 320 rows a page, and no more far down than at the top (a page begins where the last
one ended); Activity 263, a conversation 226.

## Long lists, a page at a time

SRV-75. What a page asked for before and what it asks for now, on the same store. Milliseconds are of the whole
answer on a shared Mac, one try, and say no more than which is the slower.

| | rows | KB | ms | rows now | KB now | ms now |
|---|---|---|---|---|---|---|
| Records | 72,896 | 6,767 | 1,883 | 1,285 | 122 | 90 |
| Tracks | 74,998 | 9,309 | 1,035 | 11,012 | 166 | 156 |
| Choosing a track to compare at | 74,998 | 9,309 | 1,035 | 21,122 | 40 | 206 |
| Comments under a lap with 4,000 | 29,688 | 448 | 137 | 1,345 | 14 | 164 |
| What the lap itself shows of them | 29,688 | 448 | 137 | 579 | 4 | 24 |
| The leaderboard of the fullest track | 16,650 | 2,578 | 259 | 6,312 | 30 | 20 |
| Of one class | 13,058 | 2,571 | 1,662 | 2,722 | 29 | 14 |
| Of a club | 12,655 | 763 | 188 | 10,578 | 29 | 18 |
| The places around a lap | 13,058 | 2,571 | 1,662 | 1,533 | 57 | 18 |
| Laps of the largest club | 51,946 | 697 | 231 | 28,861 | 224 | 128 |
| Who the reader is, asked by every page | 17,325 | 658 | | 17,291 | 261 | 221 |
| Tracks to choose from by name | 4,272 | 2,158 | 1,668 | 4,275 | 98 | 35 |
| Rivals | 35,303 | 5,000 | 1,473 | 35,303 | 488 | 312 |
| The row of stories on Home | 9,881 | 927 | | 9,535 | 6 | 80 |

- **What is short is sent whole, as before**: up to 200 comments and up to 100 places. With some 130 drivers
  nothing looks different.
- **What a comment is worth** in the order Top is kept with it by triggers (0076), and the first page is read off
  an index. A page has whole threads: 40, or fewer where they were answered a lot.
- **Search goes to the server** in Tracks, in the choice of a track and in the choice of a driver to compare with, as
  the page no longer has everybody.
- **Going back** finds as many pages as were looked at, for ten minutes, and the place among them.
- **Outlines and lines of laps** are left out where nobody sees them. Whoever measures corners asks for one.
- The whole answers are still there under their old names, for the contract and for pages opened before.

Migrations 0075 and 0076 add four indexes, one column and six triggers, and run on a store in use.

## What was still large

SRV-81, measured anew on the same kind of store and sent as far as it is shown. Milliseconds are of the whole
answer, the middle of three to five tries; only where they differ much do they mean something.

| | rows | KB | ms | rows now | KB now | ms now |
|---|---|---|---|---|---|---|
| Two drivers side by side, 12 tracks a page | 15,270 | 1,223 | 77 | 10,013 | 125 | 26 |
| Opening a story | 14,029 | 927 | 52 | 14,340 | 59 | 38 |
| Search for one letter: drivers, tracks | 32,720 | 712 | 53 | 22,187 | 15 | 26 |
| Search: clubs | 3,869 | 25 | 11 | 3,869 | 3 | 7 |
| Search and Explore: collections, 8 a page | 26,740 | 641 | 202 | 22,110 | 166 | 99 |
| Rivals | 42,891 | 488 | 177 | 15,350 | 96 | 23 |
| Rivals on Home | 42,891 | 488 | 177 | 11,647 | 2 | 17 |
| Regulars of the fullest track | 31,986 | 385 | 41 | 19,181 | 1 | 9 |
| Clubs, 24 a page | 3,869 | 25 | 11 | 3,869 | 3 | 9 |
| Their faces, and the lines of their tracks | 12,185 | 781 | 52 | 1,719 | 91 | |
| The largest club | 27,585 | 221 | 94 | 16,127 | 81 | 36 |
| Laps of the largest club | 32,642 | 224 | | 32,642 | 193 | |
| Challenges, 24 a page | 44,826 | 98 | 27 | 8,652 | 10 | 11 |
| Challenges on Explore and on Home | 44,826 | 98 | 27 | 1,955 | 1 | 11 |
| Who the reader is, asked by every page | 21,921 | 260 | | 21,921 | 239 | |

- **A story opens with those about it**, and the others come by twenty before they are reached.
- **A blocked driver, a private lap and one for followers** are in no page, no count and no search, for whoever
  may not see them: `server/scripts/try/light.mjs` compares each part with the whole answer it is of, for six readers.
- **A collection says how many laps it has**. In Explore and Search it said 25 at most.
- All 979 people of the largest club are 111 KB, asked for when somebody presses Show all.

## Who the reader is, and their own page

SRV-85. The same store on one shared Linux machine, as a driver who knows many and has shared 332 laps. "Before" is
the page after SRV-81. The middle of 15 tries, the servers asked in turn (`timed.mjs`); of the last two rows, of nine.
KB are before any compression.

| | rows | KB | ms |
|---|---|---|---|
| Who the reader is, asked by every page, before | 22,605 | 239 | 64 |
| Now, nothing but who, their rules and whom they do not see | 26 | 0.4 | 10 |
| With their ties and own laps, none there yet | 14,737 | 95 | 42 |
| All of it, none there yet | 28,630 | 222 | 68 |
| Their laps, 100 a page and page after page to the end, before | 2,322 | 513 | 47 |
| Now, a page of 30 | 759 | 42 | 18 |
| Best lap, cover and tracks | 6,641 | 14 | 22 |

- **Each part has a mark**, and is sent only to a page that looks into it and has another one. It is worked out all
  the same: the rows are read, the sending is spared. All parts at once read more rows than the one answer did.
- **A lap's line is a quarter of its size** (`server/src/lines.ts`), and still a third once both are compressed (173 and
  52 KB for 100 laps): each number is kept as its step from the last. Nothing is rounded; a line that would not
  come out the very same goes as it is. Only a page that says it reads them (`x-lines`) is sent them.
- **A driver's page** no longer brings all their laps to find the best and the tracks: that is a question of its own.
  A track, or the laps with a film, are looked for on the server.

A visit of ten pages by somebody who was here before (`web/scripts/online/visit.mjs`, three times each on both builds,
both at the same time):

| | before | the reader in parts | and the driver's page |
|---|---|---|---|
| Questions | 190 to 192 | 163 to 169 | 155 to 162 |
| KB | 10,546 | 9,191 to 9,198 | 2,339 to 2,346 |
| of it who the reader is | 478 | 90 | 89 |
| laps of two drivers' pages | 4,835 | 4,835 | 105, and 33 for the best |

The middle column was taken on another run, beside a "before" of 10,462 to 10,550 KB. What a visit brings most of now
are the measured lines of the laps on Home, 522 KB of `more/circle/telemetries`: those are not in the short form.

## What is done

| | before | after |
|---|---|---|
| Close the account of the most followed driver | 3,274,814 | 384,170 |
| Share a lap at the fullest track | about 2,270,000 | 3,487 |
| Follow somebody with 14,000 followers | 17,261 | 4,080 |
| Mute them | 17,251 | 3,618 |
| Like a lap with 9,000 likes | 9,241 | 22 |
| Comment under a lap with 4,000 comments | 5,531 | 49 |
| Delete that comment | 5,493 | 21 |
| Join the largest club | 1,250 | 19 |
| The clean-up, every 15 minutes | 2,122,013 | 31,995 |

The clean-up alone was 204 million rows a day, and is 3 million. The first row's "before" is after
migration 0072, which did not touch it.

**At the same moment.** 150 people reading, liking, commenting, following and sharing laps at once, half of
them twice (`crowd.mjs 150`): no answer failed, nothing was lost or counted twice.

**A popular driver's lap** is not carried to followers: Following looks up who is followed when it is
opened, so the driver pays nothing for having many. At most 200 are told at once that there is something new.

## What was changed

- **Counts move by one** instead of being counted again: followers, likes, saves, comments, members (0070).
- **The record book is kept** (`held`, 0071): of each class at each track every lap that ever held the
  record and the runner-up. A lap that may matter marks its board as not known, in the same statement;
  until it is worked out again nobody is answered from it. A reader who does not see one of its people
  has it worked out for themselves.
- **What is new at each track is counted** as it comes (`lately`), and names are kept by their beginnings and
  middles (0072), so that Explore and search do not go through all laps, comments and names.
- **Indexes begin with whom** (0073): the database looks for everything that names a driver who leaves.
- **Leaderboards are walked from the quickest** and stop when the page is full.
- **Pages ask for what they show**: Home had all records (7 MB) for five of them and all rivals (5 MB) for
  four. Tracks now comes without the lines of its records, 3.0 MB instead of 9.3, and a card asks for its own as it comes near.

The four migrations take about 10 s on the full store. They run on a store in use: they add tables, triggers
and indexes, and the code before them does not mind.

## The database does not fill up

SRV-99. D1 holds 10 GB and no more. Two of a lap's long columns had been left out of the figure for a lap (7 KB, SRV-17): the clock of its telemetry and, with a film, that of the film. With them
(`many.mjs` lays them down now, a film for every fifth lap) the store of 200,000 laps takes 2,661 MB, 13.3 KB a lap.

| bytes a lap, with what its pages leave empty | long | short |
|---|---|---|
| trace, and the film's clock of every fifth | 5,538 | 1,143 |
| clock of the telemetry | 4,106 | 1,027 |
| news, which go after 180 days | 1,411 | 1,411 |
| the lap itself and its indexes | 689 | 689 |
| **all there is** | **13,291** | **5,797** |

**Which way.** In the bucket (R2) each lap of a list is a question of its own: 8 for a page of Home, 100 for a search, 170 for the stories before SRV-81. On this machine, the middle of nine tries:

| laps | 1 | 8 | 30 | 100 | 600 |
|---|---|---|---|---|---|
| out of the bucket, ms | 13 | 56 | 213 | 541 | 3,437 |
| out of the database, long, ms | 19 | 12 | 19 | 23 | 48 |
| out of the database, short, ms | 20 | 15 | 11 | 14 | 21 |

That is the simulator beside other work, not Cloudflare, where they go side by side but no more than six at once. The bucket would have taken 2.1 KB a lap more off the database than the short form does; it would
also have been a second place to delete from, to save and to bring back, and to ask who may see. So a lap stays one thing in one place, **written short** (`server/src/short.ts`, the form of
`lines.ts`): a trace 940 signs instead of 4,774, the telemetry's clock 807 instead of 2,404, the film's 298 instead of 1,538. Compressed besides it would be 840 for 940. A row that would not come out letter for letter as it
went in stays long.

**How old rows go over.** A lap is written long, as ever, and the clean-up makes it short: some 4,000 laps every quarter of an hour, 8 s of work with rests in between, in which Home answers in 25 to 40 ms (0.8 s without the
rests). 200,000 laps take half a day, 1.2 million three. Both forms are read, so any mixture is right. **Until this clean-up has come for a week without a gap nothing is made short**, for a Worker from before reads no
short lap; after a way back and a second deploy the week begins anew. Two versions served beside each other for longer than that would do harm. What becomes free stays in the file and is filled again: the file itself does not
shrink, and staff are told its size.

**When 10,000 drivers with ten laps a month each fill it** (*estimate*): before, in the 8th month (the 14 that were written here had no clocks in them); now in the 17th, or the 21st when it is counted that news go
after half a year. The indexes and counts of the sections below are in it (5,940 bytes a lap with them); ids as long as real ones make each lap somewhat larger, before as after.

## Rows, the largest first

SRV-99. The same store, old and new server asked in turn, as a driver who knows many (`timed.mjs`, the middle of 15 tries on a machine with other work: the rows are what counts). The answers are the same.

| | rows | ms | rows now | ms now |
|---|---|---|---|---|
| Laps of the largest club | 28,861 | 96 | 19,500 | 88 |
| The largest club | 16,127 | 56 | 4,090 | 29 |
| All its people | 11,647 | 41 | 5,608 | 33 |
| Rivals | 15,350 | 44 | 4,023 | 36 |
| Rivals on Home | 11,647 | 35 | 2,016 | 24 |
| Regulars of the fullest track | 19,181 | 21 | 4,200 | 24 |
| The first thirty drivers of a board, asked for four times by Explore, by a driver's page and by one's own | 4,849 | | 1,004 | |

- **What each club's people drove is kept** (`club_drove`, 0087; 39 bytes a lap of this store, *estimate* 100 with real ids): which boards a club has, and how many of it are on each, was counted from all their laps.
- **A board is walked from the quickest on** until there are enough drivers (`server/src/quickest.ts`).
- **What is counted and what is taken off it are read in one statement.** In two, a change between them showed for one answer who had blocked the reader.
- **A club's laps are 600**, and 13,000 of the rows are what is said of those. Only a shorter list would read fewer.

## A visit again, and its lines

SRV-99. Who the reader is, their laps and their ties, asked by every visit; a driver's page; and the measured lines and clocks a page draws with.

| | rows | KB | ms | rows now | KB now | ms now |
|---|---|---|---|---|---|---|
| Ties and own laps, nothing changed | 10,169 | 0.4 | 51 | 812 | 0.4 | 26 |
| The same, of a driver with very many laps | 16,378 | | 103 | 1,343 | | 55 |
| The same, none there yet (once a day and browser) | 10,169 | 95 | 51 | 8,688 | 95 | **77** |
| Badges | 13,938 | 0.2 | 52 | 2,914 | 0.2 | 40 |
| A driver's page, best lap of 4,000 on 12 boards | 18,675 | | 68 | 99 to 203 | | 38 |
| The same, of one with nearly a board a lap | 5,210 | 14 | 90 | 4,621 | 14 | 70 |
| Measured lines of 20 laps | | 93 | | | 19 | |
| The clocks of a board with 300 laps, on every lap's page | | 2,152 | 312 | | 391 | 89 |

- **A mark is asked before the work**, not after it: made of figures the store draws anew by chance when something a part is made of changes (0086, `server/src/marked.ts`), it says whether there is anything to work out. All
  marks are read before any part and once more after it. *Known limit*: a block, a ban or a hidden record that comes and goes again within one question, some 40 ms, can leave an answer standing until midnight.
- **The lines go as `lines.ts` writes them**, to a page that says it reads them, and the g of a telemetry too; the clocks as the store has them (`short.ts`), so nobody takes them apart on the way.
- **Indexes for it**: 88 bytes a lap of this store, perhaps 200 with real ids (*estimate*). A share writes 26 rows instead of 23.

## Lists that grow with how much there is

SRV-99. Rows, for a driver who follows 412 (left) and for one who follows few (right); the answers and their sizes are the same.

| | rows | rows now | rows | rows now |
|---|---|---|---|---|
| Collections, 8 a page | 21,452 | 1,548 | 21,169 | 1,265 |
| Search for one letter | 22,179 | 14,399 | 21,359 | 12,680 |
| Where to pick a lap | 21,118 | 15,377 | 14,700 | 5,574 |
| Tracks, the first page | 11,008 | 9,312 | 10,413 | 4,960 |
| The row of stories | 9,722 | 5,180 | 3,877 | 2,951 |
| Opening a story | 10,050 | 3,984 | 4,097 | 2,146 |
| Explore | 66,180 | 51,129 | 31,804 | 13,393 |
| The figures of a driver with 2,000 laps on 4 boards | 10,372 | 759 | 10,197 | 526 |

Collections are walked newest first; a name is shown without reading its other words; laps that do not rank are looked for at the tracks asked for; a driver's figures and who holds how many records come from what the store
counts (0088, 2 MB in all; the second is counted anew once a day). **Search for one letter** goes on reading 12,000 rows: it takes the first thousand names and puts them in order, and fewer would be another answer.

## Many at once

SRV-99, `server/scripts/mix.mjs`: people on a visit of twelve pages, each asking what a browser was seen to ask there, six questions side by side, one page after another with hardly a rest. Old and new server one after the
other on equal stores, one machine of four cores.

| | 10 people | | 60 people | |
|---|---|---|---|---|
| | before | now | before | now |
| rows an answer | 1,588 | 899 | 1,604 | 758 |
| ms of the database an answer | 2.2 | 1.9 | 2.2 | 1.6 |
| answers a second | 65 | 64 | 76 | 77 |
| half of them within, ms | 265 | 273 | 2,942 | 2,635 |
| failed | 0 | 0 | 0 | 0 |

- **What gives way first here is this machine**, at some 77 answers a second: the simulator is one process, and the database had something to do for 13 to 17 % of the time. On Cloudflare there are as many Workers as are needed,
  and **one database, one question at a time**: by its own time it would be full at some 450 answers a second before and 600 now (*estimate* from the simulator's times, which are not Cloudflare's).
- 20,000 drivers who come twenty times a month and ask 150 things ask 23 a second on average. Were a race day's evening ten times that, the database would be busy for four tenths of it (*estimate*).
- **What takes most of the database's time now**: boards (21 %), Explore (16 %), the dot on Activity that every page asks for (7 %), the row of stories (6 %).
- 150 people who like, comment, follow and share at the same moment, half of them twice (`crowd.mjs 150`): every answer is one, nothing lost, nothing counted twice.
- **Again with all of that night in it**, the limits of SRV-98 too, both stores in use as in the section below, 60 people:

  | | before | now |
  |---|---|---|
  | rows an answer | 1,514 | 731 |
  | ms of the database an answer | 2.15 | 1.56 |
  | answers a second | 77 | 82 |
  | half of them within, ms | 2,923 | 2,459 |
  | failed, or refused by a limit | 0 | 0 |

  What 150 people write at once is slower than it was: a lap 23 ms where it was 19, a like or a comment 13 where it was 11 (three runs each). A shared lap writes 46 rows, not 31: four are limits of a day and of
  the store, one statement after another, the others indexes that make reading cheap.
- A visit of ten pages in a browser (`visit.mjs`) brings 1,843 KB where it was 3,138.

## A store just filled, and one in use

SRV-99. SRV-98 read 938,550 rows for the record book where the table above says 80,000. Both are right: `many.mjs` lays its laps in by hand, so every board waits to be worked out and every name to be folded. A clean-up does 200 boards
and 10,000 names; until then each question works out all boards that wait, for itself, and folds 500 names. The fill now ends with the book worked out (names take `cost.mjs --sweep` a few times). A server in use has a board or two waiting at most.

| rows, for the reader with most and for one with blocks | just filled | in use, before | now |
|---|---|---|---|
| the whole record book | 938,550 | 82,874 and 79,362 | 68,855 and 65,343 |
| Explore | 190,674 | 50,142 and 13,204 | 36,017 and 12,431 |
| the feed by pace | 130,133 | 9,312 and 695 | the same |
| what is found by one letter, in Tracks | 100,966 | 14,428 and 12,695 | the same |

- **The whole record book** is asked for by no page any more, only by one opened before SRV-75 and by the contract: all of it is 6.7 MB, and what is left are its laps, tracks and drivers themselves.
- **Explore** fetched the figures of up to sixty drivers who are level to show six; the handle that decides between them is now asked first. Should one of the six turn out to have nothing to show, all are asked as before.
- What was not done: the thousand names looked at for one letter (fewer would be another answer), and the profiles of drivers with 300 leaderboards each, whom only this store has.

## A year on

SRV-99. `node server/scripts/year.mjs --state <folder>` adds a year to the store of 20,000 drivers: a million laps (four a month each, *an assumption*, as are all amounts here), and by the lap 2.5 likes and saves, 0.6 comments,
2 messages, stories, days, duels, challenges, reviews. What a clean-up takes away is left out, so it is what a year leaves. With the 200,000 laps from before: 1.2 million laps, **6,552 MB**, 5.5 KB a lap with all that hangs on it.

**When it is full** (10 GB, *estimate*): at some 1.8 million laps. That is month 22 with four laps a month each, month 9 with ten. Nothing below puts that off by much: two thirds are laps, their lines and what was said of them.

| table | rows | MB | tidied | what limits it |
|---|---|---|---|---|
| `lap_data`, `lap_clocks` | 1.2 million each | 2,658 | with the lap | 100 laps a day on an account's first day, 1,000 from the second week; written short a week on |
| `laps` | 1.2 million | 1,048, of it 848 indexes | with the lap | the same. 25 indexes, many of a few laps only |
| `news` | 2.4 million | 722 | **after 180 days** | stands still at half a year's worth |
| `messages` | 2.2 million | 415 | never; one taken back keeps an empty row | 300 to 3,000 a day |
| `marks` (likes, saves) | 3.8 million | 387 | with the lap | one a person and lap |
| `blobs` (which files there are) | 1.6 million | 304 | with the next clean-up once nothing names it; one that broke off on its way after two and a half hours | the files themselves are in the bucket |
| `comments` | 0.8 million | 270 | with the lap | 80 to 600 a day |
| `kept` (one's notes on every device) | 0.8 million | 197 | what was deleted, after a year | 5 MB a person. 40 notes each is what was laid in. **Nothing holds all of them together**: 20,000 full ones would be 100 GB, and staff see it only as the database fills |
| `lap_keys` | 1 million | 73 | with the account | one a lap. Not tidied: laps brought along a second time are known by it, however late |
| `drove`, `club_drove` | 1.7 million | 88 | with the last lap | drivers times their tracks and classes |
| `laps_between`, `corner_scores` | 0.9 million | 59 | with the lap | worked out again in 2 ms a pair, 60 to a question. Not to be emptied: a long leaderboard is worked out ahead only after a lap comes there |
| `reactions`, `story_seen` | 0.9 million | 73 | with what they are on | one a person |
| stories, days, duels, challenges, reviews, comparisons | 0.6 million | 130 | stories an hour after they end, unless in a highlight | the rest stay: they are what people did |
| `guesses` | 0.4 million | 20 | with the puzzle's laps | one a person and day |
| `ties`, `threads`, `users`, `parts`, `finds` and all others | | 100 | | grow with people, but for `puzzles`, `reports` and `staff_log`, which grow slowly with time |
| `limits`, `sessions`, `codes`, `health`, `outbox` | | 12 | an hour to 90 days | stand still |

**Pages.** Every question the pages ask, before the year and after, as an ordinary driver (`cost.mjs --as many_3000`): half have not grown by a tenth, and none that a page of today asks takes the database more than 70 ms. What grows is what a
full track has: its leaderboard over all classes 11,400 to 46,800 rows (15 ms) for the reader's own place, Explore 12,300 to 58,700 (66 ms) for the figures of the six drivers with most laps, finished challenges 8,000 to
50,000 (23 ms). For somebody with 2,000 laps at a hundred tracks the badges read 84,500 rows, for an ordinary driver 750. The whole answers for pages opened before SRV-75 are 7 to 35 MB by then and should go one day.

**The clean-up keeps pace**, in 3 s of its quarter of an hour. What it can do in a day, and what comes in:

| | a day it can | a day there are |
|---|---|---|
| leaderboards whose records are worked out | 19,200 | 2,740 at most, one a lap |
| leaderboards whose pairs are worked out ahead | 11,520, or 57,600 pairs | 5,480 at most, two a lap, fewer where laps meet or a board has under 30 drivers; some 9,300 pairs. It was 3,840 and could have fallen behind. **The nearest to its end** still: at nine laps a month each |
| stories over, files let go | 48,000 each | some hundred |
| duels that ended | 4,800 | 165 |
| names folded | 960,000 | those who are new |
| files held against their rows | 480,000 | 1.6 million in all: once round in three and a half days |

Two things in it grew with everything there ever was, and do so no more: every story kept in a highlight was looked at 96 times a day (223,000 rows each; now what ended in the last two days, and all once a day), and the files were counted four
times a day (4.4 million rows and half a second in which nothing else is answered; now once). A clean-up reads 99,000 rows then, where it was 319,000.

**Saved and restored.** `keep.mjs` could make **no copy of more than 2 GB at all**, some 400,000 laps: it read each file whole to compare it, and Node refuses that. It reads piece by piece now, looks at the database once and not twice, in the copy, and with
room to look. 6.6 GB on this machine: saved in 122 to 148 s, restored in 121 s, every row and byte compared (328 s before it came to the point where it gave up). `npm run recover` makes a small store of its own, so a year does not touch it:
two and a half minutes. Not tried: Cloudflare's Time Travel and `wrangler d1 export`, which has no way to be shown a folder here.

## A visit, and a Saturday evening

SRV-99, 2026-12-27, with reports, club news and who comes in the store. A visit of 16 pages in a browser, about 280 questions, by the rows they read:

| who | before | after |
|---|---|---|
| typical | 248,808 | 195,939 |
| knows many | 330,378 | 242,500 |
| follows hundreds | 492,493 | 298,886 |

So about 700 rows a question, and 1,070 for one who follows hundreds. At 150 questions a visit and 20 visits a month, 10,000 drivers read 21 to 32 thousand million rows: the plan has 25, the rest is $0 to $7
(at 2,000 a question it was $35). *An estimate*: nobody has counted the visits of real drivers, and a visit here has its files among the 150.

A Saturday evening (`server/scripts/evening.mjs 60 200 60`): a club of 975 is told who comes, 60 have its page open, 200 answer within a minute, six visit and three films go up beside it. What gave way first was the club's news:
each answer was told to all whose page was open, and each of them read all of it again.

| | before | after |
|---|---|---|
| rows read | 9.8 million | 3.9 million |
| of the database's time, club news | 74 % | 18 % |
| an answer: half within, 19 of 20 within | 4.0 s, 8.3 s | 0.4 s, 4.1 s |

Now an answer is told to who gave it and who asked; the others look when they come back to the page. `npm run most` (server/) holds what each question may read, on a town of 3,100 drivers, and is red where one comes to read more.

## An ordinary evening, counted again

SRV-99, 2026-12-28, after conversations with what is between two people (#1708), laps' clocks in progress (#1705), and a club's day that can be changed (#1712). `web/scripts/online/spent.mjs`: Home scrolled down, laps, their drivers, a track, a comparison,
Watch, Explore, records, challenges, clubs, Activity, a conversation, one's own page: some 380 questions. Two servers on equal stores of 20,000 drivers, web/main of that morning and this one.

| who | rows read, before | after | a question | written, before | after |
|---|---|---|---|---|---|
| typical | 144,472 | 94,299 | 401 → 259 | 363 | 28 |
| knows many | 213,783 | 107,734 | 543 → 272 | 397 | 46 |
| follows hundreds | 319,377 | 167,614 | 836 → 443 | 385 | 45 |

(Written as each answer says it, without what is counted after it, `charge` in limit.ts: some 15 to 30 rows more an evening, before and after.)

**No question that was there before reads more than on 2026-12-27**, to the row. What is new reads little: `community/beside` 8 to 1,382 rows, a driver's progress 3,089. What stood out was in nearly all of them, and in none of the lists, for it was a little each time:

- **Whoever was ever shut out was read by every question**, all of them, some twice a question, and as often again with whom one blocked. With 19 of 20,000 it did not show; they only become more. With 1,000 a question list as `cost.mjs` asks it read 2.56, 2.07 and
  1.56 million rows, now 1.08, 0.81 and 0.73. They are looked up in an index that has them alone (`inSight` in see.ts): who is not in it is no row read. `npm run most` adds 1,000 and counts how often all of them are read by all its questions together: 782 times before, 197 now, 230 at most.
- **"Neither has blocked the other"** as one condition with OR read two rows at each lap it was asked of, and `NOT IN` a list one. As two conditions: none.
- **One's own best at a track** was looked for from the top of its leaderboard: 4,031 rows for whoever never drove at the largest. Now 1.
- **The count of comments beside a lap**, for whoever has a block, went through all that is said there: 5,590 rows for a lap with 4,130. Of 50 and more they are found by who said them (0106).
- **Laps and drivers at a track**: whom the reader does not see was counted off by all they ever drove anywhere, 816 rows each time; of three tracks and fewer now by those tracks, 152 at the largest.
- **Each question wrote a row** to be counted, which costs as much as a thousand read: more than all that the questions read. Every tenth is written, for all ten (SRV-99.23).

Asked most: laps' lines (`circle/telemetries`) and who one is (`social/me`), 26 to 33 times each; a lap, a track, its records and one's own best there, about 25 each, most of them in Watch, four or five for each lap that is swiped to. Read most now: a club's laps,
11,000 to 14,000 rows once an evening, for 600 of them are sent.

## A Sunday evening, a race day, and what a month costs

SRV-99, 2026-12-29, after two weeks of new questions. Twelve drivers picked from all of the 20,000, two of them well known, each with an evening in a browser written down (`web/scripts/online/spent.mjs`: 334 questions, 94,000 rows read), and then 200 of them at once
from what was written down, at the pace of twenty minutes an evening, while they shared laps, liked, commented and followed (`server/scripts/sunday.mjs`; how often they do is supposed, not counted). A row written is counted as a thousand
read, by its price. One Linux machine of four cores, where browsers, people and server share them: the waiting times are of that machine, the rows and the database's own time are not.

**What stood out first was a fault.** A lap shared by somebody with followers, at a track where much was driven, read **up to 140 million rows** and held up the one database for seconds, up to 9 at a stretch; one was answered after 56 s, others failed, and nothing was shared.
Ten laps shared in four minutes were 99 % of all the evening read; half of all answers took 2 s, one in twenty more than 25, 146 failed and 1,012 were refused. In a condition of 28 December ("not where it took their record, which is told already", `told.ts`) the index on what the news says was not used, for a column
has a type and an expression has none: all news there ever was were gone through once for each follower. One `+` puts it right: 5,900 rows, 55 ms. `npm run most` was green all the while, as it held what is *looked at* alone. It now does what people do as
well (`does.mjs`), and is red with that line as it was: 125 million rows in a town of 3,100.

**The five that cost the most, how many there are times what one takes** (without that fault, before anything else was changed; sign-ins and this machine's "that was slow" left out):

| | of all it costs | of the database's time | each |
|---|---|---|---|
| **counting the questions themselves** (`limits`: so many a minute, so much a day) | 29 % | 2 % | a row for every tenth question that looks, two or three after each that writes |
| a like, with its line in Activity | 29 % | 1 % | 11 rows written, 9 of them the line's, for `news` has seven indexes |
| the laps of boards, clubs and drivers (`circle/lapsAt`) | 10 % | 15 % | 2,900 rows; a club's 12,300, for 600 laps are sent |
| sharing a lap (14 in four minutes) | 9 % | 1 % | 85 rows written on average: whom it passed, who is told |
| a comment | 6 % | 0 % | 20 written |

(What those that write are counted with is in the first line and in theirs. The duels come next with 6 %, for those of one driver were settled in it; then the record book, 5 %, and the stories on Home, 3 %.)

By rows read alone: `circle/lapsAt` 25 %, stories 9 %, the page of challenges 6 %, whom one knows 6 %, records near a lap 5 %. **By the database's time it is one statement, in nearly all of these**: the one that dresses laps to be shown (`lapsBy` in dress.ts), 42 % of it.
It reads some ten rows a lap, but for a single lap it takes 1.05 ms and half of that goes on its own 7,300 letters: without the driver's best there and the comments one does not see it is 0.45 ms. Not touched in this round, for who may see which lap is said in it; in the next it was (below).

**Two were made cheaper**, both without a migration: sharing, above; and the counting. What a question cost is now written down by chance, the dearer the likelier, in steps of a quarter of a million rows at the most, and of a minute's questions every twentieth and not every tenth.
Counting wrote 0.27 rows a question and writes 0.11. The limits are what they were; how exactly they are met is a little less (DECISIONS SRV-99.32).

| 200 at once, four minutes on the same store each | with the fault | without it | now |
|---|---|---|---|
| answers; of these failed; refused | 13,971; 146; 1,012 | 14,667; 0; 52 | 14,349; 0; 43 |
| rows read in all, a question | 31,800 | 280 | 294 |
| rows written, a question | 0.60 | 0.65 | 0.53 |
| of these by counting | 0.25 | 0.27 | 0.11 |
| what it costs, a question, shared laps left out | 752 | 842 | 652 |
| the database busy | at least 19 %: what failed is not in it | 8 % | 8 % |
| half of the answers within; 19 of 20 | 1,958 ms; 25,800 | 724; 3,434 | 785; 3,099 |

Shared laps are left out of one line because they fall as they fall: 15 wrote 158 rows each, where 14 had written 85, by whom they passed. Between the second and the third column the times are the same within what one such run differs from the next: the counting saves money, not time.

**A race day** (`server/scripts/raceday.mjs`): a club of 200, forty drivers, sixty at the track with the race open, two who type a time every four seconds. Each time is told to the club, and each open page asks for the race again: 60 questions of 150 rows.
The database is 1 % busy, the others see a time after half a second, and an hour costs **$0.11**: half of it for telling 200 people of whom 60 look, a third for the questions, a fifth for the rows. Nothing here needs mending.

**A live line** costs nothing while nothing is said: the object behind it sleeps (hibernation), and "ping" is answered without waking it. To open one is a request of each kind, $0.45 a million; each telling is $0.15 a million *people told*. By the hour: a page that is open and
hears nothing, $0; 200 people on a Sunday evening, some 7,000 tellings, $0.001; the race day, 360,000, $0.054. Were they held open without that sleep it would be $0.006 an hour each, $1.15 for the 200.

**What grows with the years**, rather than with who is here:

| | now, with 200,000 laps | grows with |
|---|---|---|
| the database itself | 2.6 GB on disk | 5.9 KB a lap: 10 GB, which cannot be raised, with 20,000 drivers after some eight months at ten laps a month each |
| how far apart two laps are, worked out once and kept (`laps_between`) | some 110 pairs an evening until the usual ones are there | each pair somebody ever looked at; it goes only with a lap |
| the clean-up, each quarter of an hour | 56,000 rows, 22,000 of them for the 12,000 duels of the store, all of which run | duels that run, not those that are over |
| what is kept, counted once a day | 220,000 rows | laps, drivers, files |
| Activity's lines | 1.05 million | not beyond 180 days |

A page reads no more for there being older laps: none of the questions of an evening goes through all of them.

**A month at Cloudflare's prices**, *an estimate* (`node server/scripts/month.mjs`, where every supposed figure stands once: 20 visits a month of half such an evening, 10 laps with a clip, 60 likes, 10 comments, 110 rows written for a lap (88 measured, the mean of 60, and its clip), four new versions, two hours of a race day for a hundred drivers.
Nobody has counted a real driver; the prices are of docs/DEPLOY.md, section 5, those of D1, Workers and Durable Objects looked up again this day). "-" is within the plan.

| the first month | 100 drivers | 1,000 drivers | 20,000 drivers |
|---|---|---|---|
| plan | $5.0 | $5.0 | $5.0 |
| requests | - | - | $46 |
| CPU | - | - | $11 |
| rows read | - | - | - |
| rows written | - | - | - |
| database | - | - | - |
| live lines | - | $1.0 | $22 |
| mail | - | - | $13 |
| clips | $0.5 | $7.0 | $147 |
| **in all** | **$5.5** | **$13** | **$244** |
| (requests) | 0.8 M | 8.2 M | 164 M |
| (read) | 79 M | 812 M | 24643 M |
| (wrote) | 0.2 M | 2.4 M | 49 M |
| (told) | 0.7 M | 7.4 M | 148 M |
| (database, clips) | 0.0 GB; 0.04 TB | 0.1 GB; 0.39 TB | 1.2 GB; 7.80 TB |

| the 12th month | 100 drivers | 1,000 drivers | 20,000 drivers |
|---|---|---|---|
| plan | $5.0 | $5.0 | $5.0 |
| requests | - | - | $46 |
| CPU | - | - | $11 |
| rows read | - | - | - |
| rows written | - | - | - |
| database | - | - | $6.9 |
| live lines | - | $1.0 | $22 |
| mail | - | - | $13 |
| clips | $8.5 | $86 | $1734 |
| **in all** | **$13** | **$92** | **$1838** |
| (database, clips) | 0.1 GB; 0.47 TB | 0.7 GB; 4.68 TB | 14.2 GB, more than one holds; 93.60 TB |

So with 100 drivers everything but the clips is in the plan's $5, and with 1,000 all but $1 for live lines. With 20,000 it is some $97 a month beside the clips; those are more than half of it in the first month and nearly all in the twelfth.
With 20,000 rows read and rows written are both within two in a hundred of what the plan has: a little more of either and they begin to cost, though little ($1 for a billion read or a million written). Before the counting was made cheaper, 11 million more were written: some $10 a month.
What gives way first is still not money: it is the database's 10 GB.

## One statement in nearly every page

SRV-99, 2026-12-29. The one that dresses laps to be shown (`lapsBy` in dress.ts) had three questions for "their best here" (one's own, somebody's one follows, a stranger's), twice, each with who has blocked whom in it. The database spent more on *reading* it than on looking: 0.7 of 0.8 ms for one lap. Now there are two, one for who is not signed in, and the index each is to
take is named, so that thirty others are not weighed. Comments that somebody does not find, for they have blocked who wrote them, are asked for only by who has a block, by the ids and counts at hand (read off the laps once more it was 370 rows a leaderboard, and `most` was red once SRV-98's question of who is alone there had come in). And whom a reader has a block with is read once for all who ever held a record, where each of them was looked up twice. (The same for the laps themselves was tried and taken out: for who has many blocks it read a quarter more rows, and `npm run most` was red.)

| median ms (SQLite alone, on the store of 20,000 drivers) | one lap | thirty |
|---|---|---|
| signed out | 0.89 → 0.36 | 3.31 → 1.67 |
| signed in | 0.87 → 0.48 | 1.97 → 1.27 |

**An evening with 200 at once** (`sunday.mjs` on the same store, 240 s, the old code and the new by turns, twice each): 1.79 and 1.89 ms a time became 1.31 and 1.25, **31 % less**, its second question counted in. It was 42 % of the database's time and is 35 %; all of that came to 1.36 ms an answer and comes to 1.14, a sixth less. Rows read stay about the same. Whether D1 keeps a statement it has read once is not known: then less is won there. One case got a little dearer: thirty laps of somebody with 5,000 quicker private ones at that track, seen by a follower, 42 ms where it was 37, for
those private ones are passed over as before; a stranger's question does not meet them.

**The same answers, to the letter** (`server/scripts/same.mjs`): the old code and the new, each on its own copy of the store, in which laps had been hidden, deleted, made private, for followers, of the demo and out of files, 50 drivers shut out, one given 2,000 private laps, and blocks laid both ways, also with those who had said the most. Eight readers: nobody signed in, one with 14,000 followers, two with some hundreds, three with few or none,
of whom one blocks and is blocked, and one of staff; each once more as a follower and as anybody would see them. 10,302 questions to each, 6,851 with an answer and the rest refused alike, 60,264 laps seen: none was answered otherwise. (The records' history is worked out in the background, and was the same once both had done so.) It was worth asking: the first version answered otherwise "as anybody" for who has blocks, with comments counted that are not to be found. `try/look.mjs` holds that now.

## The five dearest now

SRV-99, 2026-12-29: one more evening with 200 at once on 20,000 drivers, 240 s, after that. In shares of the database's time:

| | share | asked | ms a time | what could be had |
|---|---|---|---|---|
| dressing laps, in its three forms | 36 % | 4,421 | 1.7 | done above |
| who somebody is, by id (`peopleOf`) | 10.8 % | 14,526 | 0.14 | 5 % at the most, if it cost half: SQLite alone takes 0.027 ms, of which 0.015 are for whether their home track may be told |
| who asks (`whoAsks`) | 4.4 % | 14,461 | 0.06 | nothing: one row |
| a driver's profile | 2.8 % | 614 | 0.84 | 1 or 2 % |
| challenges | 2.7 % | 521 | 0.96 | 1 or 2 % |

None has a tenth in it, so none was touched. A half of what is left would come from asking less often, not from asking cheaper.

## What a phone is sent and waits for

SRV-99, 2026-12-29 (`web/scripts/online/sent.mjs`, same store): 1.6 Mb/s down, 300 ms there and back, the page's own files there or not as its browser had them. Bytes of answers as Cloudflare would send them (*worked out*: brotli on this machine). Signed in it is a phone that was here before.

| | questions | KB | was | one after another | last answer |
|---|---|---|---|---|---|
| a lap | 25 | 21 | 32 questions, 68 KB | 6 | 4.7 s, was 5.8 |
| Home | 33 | 67 | 37 questions, 136 KB | 8, the last four in the background | 10.3 s; what is in sight by 4.6 |
| Explore | 16 | 52 | 25 questions, 107 KB | 4 | 4.5 s, was 5.3 |
| a lap, signed out | 22 | 19 | 48 KB | 6 | 11.6 s, 3 of them until the page asks at all |
| Home, signed out | 30 | 60 | 66 KB | 8 | 12.5 s |
| Explore, signed out | 16 | 53 | 90 KB | 5 | 10.1 s |

The ten asked most or largest on the three together, a time, and how deep:

| question | KB | where, and after how many others |
|---|---|---|
| `community/collections/shelf` | 19.8 | Explore, 1 |
| `community/analyses/analyses` | 10.0 | Home, 1 |
| `community/duels/duels` | 9.2 | Home, 1 |
| `more/circle/lapsAt` | 9.0, and 2 each | Home, 1; the small ones late, for corners one lost |
| `social/feed` | 5.5 | Home and Explore, none |
| `social/userLaps` | 5.5 | a lap, 2 |
| `more/boards/near` | 2.5 to 3.2, was 24 to 32 | a lap, 1; Home, 2 |
| `more/circle/lapsOf` | 1 to 4 | Home, 2 |
| `social/recordBook` of one track, `social/track` | 1.8 | all three, 1 |
| `social/post` | 1.0 | a lap, none |

**Taken out, for nothing of it was drawn**: the lines of thirty laps in `near` (three quarters of it); seven questions and 18 KB about badges at each opening, on every page, for the bell; two more pages of collections. *Left*: Home's duels and comparisons are whole lists of which it shows a few; the collections' little pictures are whole lines. A phone that never was here is slow for the page's own files (300 KB), not for its questions.

## One lap of a well-known driver

SRV-99, 2026-12-27. Since SRV-101 a lap looks at everybody who follows its driver: whoever has a best there that it is the first to beat is told. A driver's first lap at the largest track, two thousandths behind the second (`x-cost`):

| followers | who drive there | rows read | written | the database | |
|---|---|---|---|---|---|
| 10 | 10 or so | 755 | 167 | 14 ms and less | $0.0002 |
| 1,000 | 880 told | 12,342 | 7,087 | 33 to 480 ms | $0.007 |
| 20,000 | 1,131, 990 told | 70,467 | 7,983 | 80 to 150 ms | $0.008 |
| 20,000, all of whom drive there (made so) | 19,500 told | 257,216 | 156,343 | 0.3 to 1.9 s | $0.16 |
| the same, 1,000 told at most (SRV-99.17) | | 165,521 | 8,031 | 0.15 to 0.7 s | $0.008 |

The first figure of the time is with the rows in memory already. Each one told is eight rows, for `news` has seven indexes. A later lap that goes past nobody new writes nothing. Nobody is told late: it is in the statement that saves the lap.

**A club after a race**: 40 drivers, each followed by a thousand, share 200 laps within 50 s, on a board of 20,000, six others look on. None was refused; a lap took 19 ms of the database and half were answered within 130 ms, 19 of 20 within 3 s; $0.32 in all.

**Activity with kinds switched off**: the list reads the same, some 260 to 490 rows a page. The count of unread, asked on every page, looked through all that is unread and switched off: 31,426 rows for a driver with 15,711 unread likes, now 6,017 (SRV-99.18).

## What gives way next

0. **The statement that dresses laps** is still the first by time, a third shorter on an evening (see "One statement in nearly every page"). What is left of it is the laps' own traces and the boards' histories.
1. **The one database's time.** Explore is the same for most who open it, and could be worked out once for many; Watch asks some 25 questions a lap.
2. **A club's laps** (19,500 rows) are many because 600 are sent.
3. **News** are a quarter of what a lap takes in the database, 1.4 of 5.8 KB, most of it in their seven indexes.
4. **Closing an account** goes through all laps once, for those kept out of a file: an index would lead other
   questions astray. Taking everything out turns a long list over from its start for each 200 rows.

## The other end: one owner's copy

SRV-99. `many.mjs --laps 250 --people 130 --tracks 12` beside the sample: 154 drivers, 460 laps, no films; `npm run dev`, one Linux machine of four cores, one try of each. A laptop was not measured.

| | before | now |
|---|---|---|
| from `npm run dev` to an answer, nothing changed | 24 s | 2 s |
| the same, something of the page changed | 24 s | 22 s |
| the first question, and the next | 46 ms, 26 ms | the same |
| Home, a first visit in a browser, until nothing is on its way in it | 1.7 s | 1.2 s |
| Explore, Records, Tracks, a driver | 0.4 to 1.7 s | 0.4 to 2.1 s |
| memory when it is up, and after six pages | 455 MB, 625 MB | 467 MB, 648 MB |
| a processor, at rest | 1 % | 1 % |
| the database on disk | 19 MB | 20 MB |

- **What was slow was the start**: the page was built anew each time (20 s), and wrangler took 2 s to find that no migration was waiting. Both are now told from the files.
- **The clean-up never came**: `wrangler dev` knows no timetable, so files nobody had any more stayed for good and a challenge's end was told to nobody. `npm run dev` now asks for it, on the owner's own state alone.
- **Memory** is wrangler (300 MB of it) and the database's simulator. Nothing of ours is in that that could go.
- **Laps stay long on a laptop**: they are made short after a week in which the clean-up came at least every two hours, and a laptop sleeps. It would win 2.7 of 20 MB, which the file keeps for what comes next.
  With films, those are what fills the disk.
