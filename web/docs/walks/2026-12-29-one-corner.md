# One corner, said in every place (SRV-97, 2026-12-29)

What does a driver read of one and the same corner in Compare, in a review, on the lap's page, in the coach's list, in a recording's overview and in the message somebody sends them? Collected by a program and not by people:
nobody new walked for it.

**How.** Two ways, each with five laps whose answer was known beforehand.

1. **The pages.** Five made-up recordings with the time through each corner written down (5.770, 6.134, 5.966, 5.847 and 5.784 s through the part at C4), read in and shared as three drivers do it. Then some 28 places were opened as
   Robin (0:44.970) and as Mia (0:45.377), on a phone and on a computer, and every text that names the corner with a figure was kept: C4, where Mia clearly loses, and C5 and C6, where GPS can't tell.
2. **The words.** Every function that makes such words, asked for five laps on the edges where rounding turns (345 ms; brake points of 31.81 and 39.36 m; 57.4 and 60.6 km/h), and for five laps on each of the sample's tracks: each pair, both
   orders, km/h and mph; 3,600 corners. This is now the check `npm run check -- corner`.

The pages alone would not have been enough: of C4 all agreed on 0.24 s. Most rows were found by the second way, or by reading the source for it; the ninth by a second reader.

## Where two places differed, the dearest first

| | What | One place | Another | Now |
|---|---|---|---|---|
| 1 | How much earlier somebody brakes | Compare, the lap's page: 7 m | a review, a card, an analysis: 8 m | 7 m everywhere: the difference of the two figures as shown |
| 2 | Which reason is given for a loss | Compare: "on the brakes ~13 m longer", "4 km/h slower on the way in" | a card, a message, a review: "4 km/h slower at the slowest point", or nothing | one function says it for all of them; the review lists it too |
| 3 | Seconds that end in 5 ms: 0.345 | Compare, an analysis: 0.35 | 23 files that rounded by themselves (the lap's page, the coach's question, Recap, duels, days, clubs, boards, Activity, Watch): 0.34 | 0.35 everywhere |
| 4 | The same, of a lap that is ahead, in the line under the corner table | 0.35 | "Kim is 0.34 s quicker" | 0.35 |
| 5 | What to aim for in Learn | the table: "level" | "leaves at 71 km/h. See how near you get", from another limit than the table's | only what the table calls a difference |
| 6 | "early" or "earlier" | the cell over the corners: "Brakes early 7 m" | everywhere else "earlier" | "Brakes earlier" |
| 7 | A speed is "faster" or "quicker" | what is read aloud in Compare, "every lap through this corner", a recording's overview: "5 km/h faster" | everywhere else "5 km/h quicker" | "quicker" |
| 8 | Whether the metres are rough | Compare: "~9 m" | Learn, the lap's page, what is read aloud in Compare: "9 m" | "~9 m" |
| 9 | The figure at the end of a corner on a duel's page, and "quicker there than your best lap" after a recording | 0.35 in Compare | 0.34 | 0.35 |
| 10 | The way out | Compare: "4 km/h slower on the way out" | a card, the line under the table: "leaves 4 km/h slower" | "on the way out" |

## What still differs, and why

| What | Why it stays |
|---|---|
| 0.24 s, and 0.242 s over the films and in the list of the whole lap | A column and "0.242 + 0.093 s" add up only so (SRV-104.29, .37). It rounds to the other |
| 0.24 s, and 0.34 s "with the way out" | Two things, and each says which it is (SRV-104.18) |
| A level corner is "Level", "too close to tell", "Too close for GPS to tell", and on the lap's page "As quick as you" | All go by the same limit: none calls a corner lost that another calls level. "As quick as" was chosen, with the limit under the list (SRV-103.18); tables keep "level" (SRV-104.20) |
| "Lap 4 was 0.4 s quicker in C1", in tenths | There all laps lie on one line, and the comparison it opens lays the two on each other: 0.36 and 0.38 s. In hundredths they would contradict each other: tried, and taken back |
| A board: 2.65, 2.87, +0.22, where Compare may say 0.23 | A board's gaps are those of its printed times, so that the column adds up |
| A recording's overview: "C4 +0.04 s, level with your best" | It is held against one's own best pass and not against another driver |
| A lap that is quicker in a corner says only by how much | A reason is given for a loss; the other's page has it |
| Learn says "arrives at 84 km/h. See how near you get", Compare "brake ~9 m later: at 84 km/h" | Learn gives no braking point as advice, on purpose (refused-2026-09.md §16). Whether Compare and Learn should differ in that is SRV-104's and the owner's to say |

## What holds it

`npm run check -- corner`, 5 s. It asks twelve places for the 3,600 corners and holds each figure, whose loss it is, earlier and later, longer and shorter, the "~", the limit and the reason against the truth, worked out there by itself. Then it
reads the sources: whoever rounds a corner's milliseconds by hand, says "faster", or has a corner's differences and words for them in one file without being asked or having a reason written down, turns it red.

A second reader put nine faults into it that its first form did not see (the wrong driver loses, "longer" for "shorter", Learn off by 3 km/h, ...). It sees them now: of sixteen faults put in one after another, all are found.

It asks the functions and not the pages: a page that puts a right figure beside a wrong name is not seen by it, nor a new place that gets its figure as a plain number of seconds under another name. What the pages show was read by the program of
point 1 and is not part of a check.
