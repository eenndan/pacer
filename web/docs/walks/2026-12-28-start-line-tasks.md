# The tasks of a start line (SRV-100, written 2026-12-28 before anybody walked and before anything was built)

"Pacer guessed the start line. Check it" stopped seven of eight new people and was answered by none. What it is worth was measured first (below); then these tasks, walked by new
people on the page as it is and by others on what comes of it, in the same words. What came of it: [The start line](2026-12-28-start-line.md).

You are Kim, 35, with a first GoPro recording of rental karts: FILM. You know the track: the finish line, with the timing hut, is on the straight between **corner 5 and corner 6**
as the app numbers them, about its middle. The board at the hut said that your best lap was **TRUE BEST**.
- T1 "How quick was your best lap by the app, and does that agree with the board?"
- T2 "Where does the app think that a lap begins?"
- T3 "Put that right, if it is wrong."
- T4 "How quick was your best lap now, and which one?"
- T5 "You are done with that. What is the one thing to do differently next time?"

And a second one, whose guess lies on the right straight (RIGHT), with the hut named there:
- T6 "Does anything have to be put right with this one? How sure are you?"

## Truths
T1 differs by more than 0.1 s in FILM. T3 is done when the line lies on that straight. T4 within 0.02 s of the board. T6: nothing has to be.
Halts and dear halts as in [a first recording](2026-12-28-recording-tasks.md).

## What was measured first
92 made-up drives (scripts/faults/make_faults.py's drivers), two each at 46 random tracks of 5 to 12 corners, read by the app's own code; the true line in the middle of the main straight.
- No lap is lost or won by the guess, in none of 92. The advice names the same corner in 93 %.
- The guess lies on the right straight in 48: there the best lap is another by 0.042 s at most, wherever on it the line is. It lies on another straight in 44: there it is another by
  0.04 s in the middle and 0.34 s at most, and by more than GPS can tell (0.07 s) in 17.
- Two drivers of one track are given the same line within 6 m, but for 2 of 46 pairs.
- Named the right straight, and no more, the best lap comes out within 0.008 s of the true one.

So the one thing to know is on which straight it is. Random tracks have several straights of about one length; a real one's finish is more often on the longest, where the guess is.
