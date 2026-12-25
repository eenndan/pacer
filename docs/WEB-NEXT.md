# Pacer on the web: the next level (plan, 2026-12-24)

The owner asked on 2026-12-24 for research and then a build: it "looks very simple", it must feel like a modern social
platform, have the Mac app's functions, and make comparing video and telemetry between people its main strength.
Speed of delivery wins over tests. Everything stays local: no backend, no upload, no deploy.

The research, one file a subject, is the spec: [design](../web/docs/next/design.md) ·
[compare](../web/docs/next/compare.md) · [video](../web/docs/next/video.md) ·
[community](../web/docs/next/community.md) · [desktop parity](../web/docs/next/parity.md).

## What changes for a person

1. Home opens on pictures: hot-lap stories, then large posts with video or glowing track art. The drop band moves into Create.
2. Navigation is Home, Watch, **Compare**, Explore, Me, with icons: a rail on a computer, a bar on a phone.
3. Every lap has Compare. One studio takes up to four laps from anybody: videos locked by place, one cursor and one zoom over
   video, map and charts, and a list of where the time goes that loops both videos at that corner.
4. Laps are paired by corner, not by share of distance, so one wide line no longer shows as time lost elsewhere.
5. A comparison can be posted, sent, discussed at a place, reviewed and won: analysis posts, messages, reviews, duels, corner kings.
6. The Mac app's coaching page, focus corners, export dialog and looks, readouts and panels come to the web, and what is hidden
   behind "More" or a key gets a visible control.

## Packages

| wave | id | package | owns |
|---|---|---|---|
| 1 | 203 | tokens, icons, shell, shared components | `index.html`, `main.ts`, `social/nav.*`, `social/ui.*`, `social/social.css`, `src/kit/` |
| 1 | 204 | seams: types, routes, store records, sample scenes | `social/{contracts,localApi,routes,SocialApp,backup*}`, `src/community/` |
| 1 | 205 | alignment, parts, sentences | `compare/{align,work,say}.ts`, `compare/compare.worker.ts`, `social/cornerWork.ts` |
| 1 | 206 | the comparison player | `compare/{ComparePlayer,elementEngine,...}`, `social/pairSync.ts` |
| 1 | 207 | the sample world: onboard video, faces, posters | `social/{synthetic,sampleClip}.ts`, `demo/` |
| 1 | 208 | export studio | `export/` |
| 1 | 209 | analysis layout and player | `app/{App,VideoPanel,ComparePane,fullscreen,...}` |
| 1 | 210 | coach: debrief, focus corners | `app/{Debrief,WhereBody,WhereTime}`, `analysis/focus.ts` |
| 1 | 211 | chart and map | `app/{SpeedChart,chartInk,MapLine,TrackMap,...}` |
| 2 | 212 | compare studio page | `compare/{Compare,Tray,Picker,Losses,CornerCards,Charts,QuickMap,...}` |
| 2 | 213+ | home and stories; Watch; profile and explore; tracks, records and corner kings; create and send; analysis posts; messages; duels; reviews; comments at a place and activity; tables, library and sharing | one folder or page each |
| 3 | | walk every screen, fix, light theme, motion | |

## Rules for the build

A package runs type checking, the build and the calculation check, and looks at its own screens. The 242 browser cases
describe the old pages; a small smoke set replaces them after wave 2. Budgets are measured by the merger, not by packages.

## Where it stands (2026-12-25, after WEB-346)

Waves 1 to 3 are built. A review of the app as a racer, a friend and a coach then found that comparing with the sample drivers worked and
the path between two real people broke; WEB-281 to 323 are about that path and about what drivers of other tools ask for.
Two more reviews, of the app beside today's social apps and of Compare beside other telemetry tools, led to WEB-329 to 346: content before
the pitch, films that start at the action, a posted lap as a win, the usual loss first, and where inside a corner the time goes. Sample laps that
go on from day to day (WEB-331) are being built.

Open, in order of worth:

1. **Real people and devices**: a friend's real recording, a real phone, Safari, a microphone, a logger's own export.
2. **Accounts and sending without files.** Needs the owner to lift "nothing leaves the machine" first: `web/docs/social/BACKEND.md`.
3. Similar corners at other tracks; two recordings of one race on GPS time; a joint live review (needs 2). Evidence for each is thin.
4. A separate video for a logger's laps. Posts by two drivers together: consent cannot be asked for without 2.
5. Room in the first load and in Compare: both sizes are at their limit, so the next feature there has to load later.

Measured and not taken: stepping both films frame by frame through WebCodecs (WEB-271): worth another look only for paused stepping.
