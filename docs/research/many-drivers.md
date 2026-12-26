# With 20,000 drivers

SRV-70, December 2026. What the server of the web app reads when many use it, and what was changed so
that a page costs what it shows and not what there is. D1 bills by rows read and answers one question
at a time, so rows are what counts here; the times are of one shared Mac and move by a factor of three.

**In short.** On 20,000 invented drivers, 200,000 laps and a million likes, comments, follows and
reactions, the clean-up read 2.1 million rows every 15 minutes, a shared lap up to 2.3 million, a closed
account 3.3 million, the record book 0.9 million. These are now 32,000, 3,500, 384,000 and 73,000. The
answers are the same. SRV-75 then took the long lists in pages: where a page was sent 2 to 9 MB in one
answer it is now at most half a one. What is left is at the end.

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

## What gives way next

1. **Rows, no longer sizes.** A club's laps (29,000) and the club itself (27,600) grow with the club; Challenges
   (45,000) with all who take part; Rivals (35,000) with the tracks one has in common with them.
2. **Everybody in one list**: the regulars of a track (32,000 rows, 385 KB) and the drivers of a search for one
   letter (33,000 rows, 712 KB) want pages as the leaderboard has them.
3. **Who the reader is** (17,300 rows, 261 KB) comes with every page, about ten rows a person known. It grows
   with whom one follows and has met.
4. **A story that is opened** still brings all of them, 0.9 MB, and one's own profile all of one's laps, 0.5 MB a page.
5. **Closing an account** goes through all laps once, for those kept out of a file: an index would lead other
   questions astray. Taking everything out turns a long list over from its start for each 200 rows.
