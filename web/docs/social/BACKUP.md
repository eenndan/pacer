# Everything in one file: `.pacerbackup` (WEB-157)

What a person keeps in Pacer is in one browser, and a browser may clear it. "Back up…" in the library writes all of it into one file, and
"Restore…" reads it, there or in another browser. No server takes part. The code: `backupFile.ts` (the container), `backupCheck.ts` (what may come
out of one), `backup.ts` (what goes in, what a restore does), `BackupSheets.tsx` (the two sheets). Version 1.3 (marks on videos without telemetry, SRV-23), 2026-12-25.

## The bytes

Little endian, no compression. 16 bytes: `PACERBAK`, the major version (2 bytes, 1; a reader refuses a greater one), the minor (2, 3; ignored), 4 unused.
Then parts, one after the other:

| at | bytes | |
|---|---|---|
| 0 | 4 | the kind, ASCII |
| 4 | 4 | N, the length of the name, at most 200 |
| 8 | 8 | M, the length of what is in it |
| 16 | N + M | the name, UTF-8; then what is in it |

- `RECS`: a JSON list of pairs. `["made", ms]` (the online app adds a third, whose account it is: `{ id, handle, brought }`; others read past it), `["setting", [name, value]]`, `["social", record]`, `["recording", record]`, `["best", record]`,
  `["sample", clock]` (WEB-331: how far the sample's days had come, so that what was liked or saved is there again; joined by `later.ts` `joinClock`),
  `["film", marks]` (1.3): the places marked by hand on a video without telemetry for one lap, with the file's name and size (`compare/plainKept.ts`); a file of 1.2 or older has none.
- `LAPS`: a JSON list of `{ post, telemetry? }`, 16 to a part. The post has its `trace` in it, whether the store keeps the two apart (since WEB-148) or not yet.
- `FILE`: a lap's video or picture; its name is `<lap id>.mp4` or `.jpg`, and no other name is taken.
- `TALK` (1.1): the sound of a talk over a comparison, at most 2 MB; its name is the id of what it belongs to: a comparison (`an-…`, `file-<lap id>`) or, since 1.2, a message (`ms-…`) or a review (`rv-…`). A restore writes its
  packets into a new file, and leaves out one that is no sound: the talk is then shown without, and both sheets say how many. No room for one, and nothing is restored. In a file of 1.0 there is none.
- `END `: empty, the last. Any other kind is passed over.

After it, 32 bytes: the seal of [LAPFILE.md](LAPFILE.md), over all before it. It finds damage, not deceit. At most 100,000 parts, a list at most 32 MiB.
Both ways the file goes through memory 1 MiB at a time; the lists are held, the videos never are.

## What is in it

The recordings' records (name, laps' times, the start/finish and sector lines, the marks you made on it, its session record), the tracks you saved, the best times, the shared laps and those from lap files with telemetry, picture and, unless left out,
video; tracks, comments, likes, follows, saved laps, marks, goals, rivals, clubs, challenges, reports, the profile, who sees what, the marks put on videos without telemetry (not the videos), and the settings.

The weights typed for laps are left out unless the box for them is ticked (WEB-283); it is there only where there is one. A restore takes no weight away that is here because the file has none.

A saved track and a recording's own start/finish and sector lines say where on Earth they are (latitude and longitude): nothing shared or put in a lap file is made from them.

**Not in it:** the camera recordings, the link to them (no file can hold one), the telemetry computed from them (a few MB each; opening the
recording computes it again), the sample's laps, drivers and videos, and what was done as a sample driver (`?social-as=`). It is not encrypted.

## Reading one

1. The head, the parts against the file's end, the seal. The first thing wrong is one line, and nothing is changed.
2. Every record is made anew by field name and range (`backupCheck.ts`): laps and tracks by `checkLap`, texts by `plainText`, videos by `checkClip`, pictures by
   `checkPoster`. One that does not hold is left out and counted, not a reason to refuse the rest: it may be the only copy there is.
3. What this build knows nothing of (a kind of part or record, a field, a setting) is counted and said on the sheet, with the advice to reload first: a newer
   version may have made the file. A record is restored without the field. `FIELDS` in `backupCheck.ts` has the names.
4. The sheet says what the file holds, what would be added, what is left out and what differs.
5. Traces, telemetry and videos are written first, where nothing shows them, and listed in the record `~restoring`. Then every record in one transaction, `LocalApi.commitAll`, which
   open pages and other tabs hear of, decided from what is there at that moment. If anything fails the first are deleted again; after a closed page, by the next restore or the clean-up (`inOut.ts`).

What becomes of it:

- **Missing here**: added. That holds for what was deleted since, too; the sheet says so.
- **Here and the same**: nothing. A second restore has nothing to do.
- **Here and another** (a caption, the profile, a comment, a track's or a recording's name, a recording's lines, a setting): what is here stays, unless the user picks the
  backup's. Which is newer is not known for most, so it is asked.
- **A mark on a recording** (WEB-161) is known by its id: one that is missing here is added, one that reads otherwise is asked about. One that does not hold is left
  out by itself, uncounted.
- **Marks on a video without telemetry** are one set for a lap and a file (name and size): the set here, or the backup's, never both. Twenty are kept; none that is
  here makes way for one out of a file.
- **A recording's moved start/finish line** brings the laps it makes. Where the computed Session is here and its files are not linked, both stay until
  the files are chosen again: a new scan is what times by the line.
- **A best time**: the quicker one, and every recording of both.
- **A track** the user added here under another id is found by its shape, as for a lap file. What was on it moves along.
- **A lap here without its video** gets it, if the file has it.
- A person blocked here is not followed again. There are no more than five rivals.

## Changing the format

A new kind of part or record: the minor version, and readers of 1.0 leave it out. What is there changes: the major one. The records are those of the store, so when one
changes there, `backupCheck.ts` has to go on reading the older shape.

Nothing new is left out in silence (WEB-164). A new field of a stored type fails `npm run typecheck` until it stands in `scripts/contract/backup.ts`; then `npm run
check` fails until `backupCheck.ts` takes it, or the list there says why not. A new kind of record fails `npm run contract`, which puts all that its cases
left in the store through the same. A new name in localStorage fails `npm run check`.

 `readBackup` and `pacerbackup` in `scripts/edge-cases.mjs` are a second
implementation, written from this page.

**The community's records** (WEB-235: messages, stories, comparisons, duels and the like) are made anew by `community/shape.ts`, field by field, as the others are by
`backupCheck.ts`: one of another shape is left out and counted. At most 100,000 of them, and 500,000 things of any kind in one file. A driver of a lap from a file
who is here already stays as they are, and a new one never takes the handle of a friend or of a sample driver.
They are in a database of their own, so they are put in before the one transaction and taken out again if it fails (WEB-261): a full browser changes nothing.
A duel at a track that is here under another id is at that one. A running duel comes back without the laps its sample opponent drove: they drive again.
