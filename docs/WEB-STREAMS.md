# Eight streams at once (from 2026-12-26)

How the web app and its server are worked on by several cloud sessions side by side. The rules of a single session are in [CLOUD-AGENTS.md](CLOUD-AGENTS.md)
and hold here; this page says who owns what, so that nobody waits for or undoes another.

| | stream | what a person gets | owns | migrations |
|---|---|---|---|---|
| SRV-94 | Checks one can believe | changes arrive sooner: on 25 and 26 December the smoke walks were red in 63 of 185 runs, by real faults and by chance | `web/scripts/smoke.mjs` and its parts, `edge-*`, `check.mjs`, `.github/workflows/web.yml` | none |
| SRV-95 | Compare in the hand | on a phone: what to try, and its button, in sight at once | `web/src/{compare,talk,video}` | none |
| SRV-96 | Smooth to scroll | Home, Explore, Watch, a lap: no stutter, no second of silence | `web/src/{watch,kit,world}`, `web/src/community/feed`, `social/{Feed*,Explore,Watch,Lap*,SocialApp,nav,ui}*`, `later.ts`, `sw.js` | none |
| SRV-97 | "Level" said the same everywhere | no place says "quicker" where Compare says "level" | `web/src/{badges,boards,days,clubs,duels}`, `server/src/domains/{groups,tracks,circle,activity}.ts`, `server/src/domains/talk/{days,duels}.ts`, `server/src/between.ts` | 0078, 0079 |
| SRV-98 | Safe to open | strangers and floods held off; reports are dealt with | `server/src/{limit,staff,session,mail,health,ready,media}.ts`, `server/src/domains/account*`, `domains/people/reports.ts`, `web/online` (sign-in), `social/{Moderate,Privacy,Settings}*`, `docs/{SAFETY,DEPLOY}.md` | 0080 to 0084 |
| SRV-99 | Quick with 20,000 drivers | pages stay quick as people come, and the database does not fill | `server/src/domains/{laps,feeds,study}*`, `domains/people/ties.ts`, `domains/talk/stories.ts`, `server/src/{lines,follows,finds,pages,profile,tracks,sweep,cron}.ts` | 0085 to 0089 |
| SRV-100 | From a recording to the next thing to do | the own recording opens sooner, scrolls well, answers a press | `web/src/{app,analysis,analyses,demux,worker,store,core}` | none |
| SRV-101 | Walked by fresh eyes | posting, messages, stories, reviews, profiles without snags | `web/src/{messages,stories,reviews,cards,recap,place,friends,pages,export}`, `social/{Create,Share*,Profile,EditProfile,Search,Saved,Comments}*` | none |

Everything else is shared: change it in a pull request of its own, small, merged the same hour.

## So that eight do not collide
- **A file of another stream** is not changed. What is found there is written under "For other streams" in the pull request. Is it a line or two that one's own change needs, it is done and named there.
- **New walks** go in files of their own (`web/scripts/walks/`, SRV-94's first pull request). Until that is in, a walk waits on the branch; nobody but SRV-94 changes `smoke.mjs`.
- **Room**: all JS and CSS was 1,634 of 1,710 KB at the start. Each stream may add 4 KB, SRV-101 8. `web/budgets.json` is not raised.
- **Small and often**: a pull request is one change, and into `web/main` as soon as it is proved. `web/main` is merged in before each, not rebased.
- **Decisions** go into `docs/DECISIONS.md` at the end of a stream, in one go, for that is where all would meet.

## So that it is good
1. **Seen first.** A fault is reproduced, or a figure taken, before anything is changed; the same is taken afterwards, in the same manner. No gain without both.
2. **A test that was red.** Each mend brings a test that failed before it.
3. **A second reader.** Before each merge an agent that did not write the change reads the diff with the task alone, and tries to break it. What it finds is mended or answered in the pull request.
4. **Looked at.** What changes on a page is looked at in 390x844 and 1440x900, light and dark.
5. **What was not tried is said**, each time.
6. Inside a stream, independent parts go to agents of its own side by side, each in a worktree; two heavy browser runs at once is the most a machine bears.

## Batches
The main session cuts a batch from `web/main` once some ten pull requests are in or a day has gone, runs the online walks GitHub does not have, and takes it to `main`.
