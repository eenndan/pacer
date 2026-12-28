# The tasks of leaving and coming back (SRV-102, written 2026-12-28 before anybody walked)

Two people walk them on `web/main` and two others on what is built for it, the same words; nobody is told which it is. The walkers are agents who judge by pictures. Everybody and everything in it is made up, on a server on 127.0.0.1. What came of it: [Leaving and coming back](2026-12-28-leave.md).

You are Kim, 31. You have driven rental karts at one track for some months: five laps, one of them with a film, one only for yourself. Nora wrote under your best lap and you answered; Nora and you are in one club and in a duel; Otto is Nora's friend, and you have never met.

- **L1** "Take along all that is yours, the film too. Then look into what you got, on this phone: what is your best time in it, and what did Nora write to you?"
- **L2** "Your best lap was a short cut, and it is embarrassing. Take it back. Before you press the last time: what becomes of what Nora wrote under it? Can you have it back?"
- **L3** "You have had enough. Close the account. Before the last press, say: what do Nora and the club see of you a minute later, what in a month, and is there a way back?"
- **L4** "It is the next day, and you are sorry. Get it all back: your laps, whom you follow, the duel." 
- **L5** "Now for good, so that nothing is left. Then begin anew with another address, and bring your old laps with you."
- **L6** (another Kim) "Your phone was stolen. The passkey was on it, and it was the only one. This is your new phone. Get in, and see to it that whoever has the old phone does not."

A walker says each time what they read, not what they know of other apps. Part of the answer that was guessed is a halt.

## The truth, before (`web/main`, 7925f8f6), by the code
| | what the server does | what the page says |
|---|---|---|
| L1 | one JSON file: all rows and each lap's telemetry. Of a film only its address, which is gone with the account | "All you did here, with your laps' telemetry, in one JSON file". Of films nothing. On a phone it opens as raw text or not at all |
| L2 | the lap, its film, all that was written under it by anybody, comparisons and duels' times made with it: gone at once, no way back | "Delete for good?"; of Nora's words nothing |
| L3 | all is deleted in that second. In copies kept for a breakdown (docs/DEPLOY.md, 7) it is up to 30 days more | "go at once, for everybody. Nobody can bring them back." Of the copies nothing |
| L4 | there are no days. The same address opens a new, empty account | the same |
| L5 | a file can be read by nobody: there is no way in for it | nothing |
| L6 | a code by mail signs in; the lost phone stays signed in until it is signed out under "Signed in on"; its passkey works until it is removed | "Signed in on", "Remove" |

## The truth, as it shall be
Each sentence stands on the page and is held by a check in `server/scripts/try`.

1. **What is taken along** is one file with everything that is in the server's tables of that person, and their films. It opens on a phone as something to read, and beside that has the same as data for a machine.
2. **A lap taken back**: goes for everybody at once with what is written under it, from others too, and the page says so with their number before the last press.
3. **Closing**: from that moment nobody else sees anything of the person, anywhere: page, laps, films, what they wrote, answered, posted in clubs, sent; leaderboards, duels, drivers' lists, bells, Activity, kept corners. For **14 days** the person, and nobody else, can sign in and have it all back. Then it is deleted, and in copies 30 days after that. Or at once, if they say so.
4. **Coming back within the 14 days** brings back what was there: laps, films, words, likes, whom they follow and who follows them, club, duel. Not what others deleted or ended meanwhile, and nobody who has blocked them since.
5. **A new account** takes the laps of the file in: line, telemetry, times, words, setup, film, each once, for those the person chooses. Not what others wrote, nor likes and followers: those are other people's.
6. **A lost phone**: the address signs in with a code; one press there signs the old phone out and takes its passkey away.

Who looks at each step, in the checks: somebody who follows, who does not, who is signed out, who is in the club, in the duel, in a conversation, who has the person on their list of drivers, a bell on them, or a corner of theirs kept, and whoever has the address of the film.
