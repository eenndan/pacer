# After a choice: where the keys are (SRV-105, 2026-12-30)

A recording's first sheet was shut, and the keyboard was back on "Create" in the menu. The same was asked of every sheet and menu there is, by program: opened by a key, each thing in it chosen by a key, and looked at 0.1, 0.5 and 2 s later on a processor a quarter as quick. `node scripts/after_choice.mjs`, by hand, 15 to 20 minutes; it goes by the pages there are, so it takes in new ones.

Of lists with a hundred alike (drivers, laps) three are chosen. What opens a window of the system's own is left out.

## Before

386 choices in 49 sheets. The keys on nothing for good after ten, for more than 2 s after five. Nobody was sent to a wrong place for good.

| Where | What had the keys |
|---|---|
| Compare: a lap's sheet, "Take it out" | went; the address is another, so it was taken for another page that sees to itself |
| Compare: "Replace it", then Escape or x | the button that opened the second sheet had gone with the first |
| Compare: "Chart rows", any row on or off | the same button, put elsewhere in its list: a browser lets go of what is moved |
| "Edit profile" Save, a day's picture Copy | off for less than a picture and on again |

All four were holes in the one place that sees to this for the whole app, `src/social/keepPlace.ts`, and are closed there. A second mechanism in the sheets themselves was written first and thrown away: a second reader showed that it got in the way of the first, and made Space press the first button of a list under a mouse.

What it cannot tell: what a real screen reader says, and what Safari and Firefox do. "Late" are pages that take more than 2 s to come at a quarter of the speed: their heading gets the keys as it is drawn.

## Left

- From one sheet to the next ("Send", then "Save a clip") the keys are on what opened the first for up to half a second, and a screen reader may begin to say it.
- Held by the walk `the-keys-after-a-choice` are the first three and Save; Copy only by the program.
