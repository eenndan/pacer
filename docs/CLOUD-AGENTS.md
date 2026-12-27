# Working on the web app from a cloud session

For a Claude session on a Linux machine, with this repository and nothing else. The web app (`web/`) and its server (`server/`) are built and
checked there; the desktop app (`studio/`, `pacer/`, `bindings/`) is not: its build is for macOS on Apple silicon alone, and GitHub's Macs check it.

## Set up
Node 22. `cd web && npm ci && npm run build`; `cd ../server && npm install`. The browser: the machine's Chrome, or `npx playwright install --with-deps chrome`.
Films and reference figures: `pip install 'numpy==2.*' imageio-ffmpeg==0.6.0`, then `PACER_FFMPEG` and `PACER_PYTHON` name the two programs.
`.github/workflows/web.yml` is the set-up that is known to work: where this page and it differ, it is right.
Smoke walks: `npm run smoke -- --plain --shard 1/2`, then `2/2`; `--jobs 2` on a small machine. With too many browsers at once pages draw no frame for
half a minute and clicks fail (WEB-323): run a failed walk again alone before you believe it, and say that you did.
A new walk goes into a file of its area in `web/scripts/walks/`, or a new one there: it is found by itself (`npm run smoke -- --list`).
Walks of the app with a server: `cd web && node online/build.mjs && npm run build`, then `npm run online -- <names>` (`--quick`, `--list`; without names all). It starts and stops
a fresh server for each. GitHub runs the quick ones on a pull request and all on a push to `web/main`: look there after a merge. A new one gets a line in `web/scripts/online.mjs`.
A server to look at: `cd server && node scripts/dev.mjs --no-build --port 8800 --state .state-try` in the background (`--no-seed`: empty).

## Branches and merges
- A branch `srv/<number>-<word>` from `origin/web/main`. Pull requests go into `web/main`, never into `main`: batches are cut, tried and taken there by the main session.
- Before each merge: `origin/web/main` merged into the branch, then the whole `npm run check` in `web/`, and what touches the change: `npm run typecheck`,
  `npm run try` and `npm run sweep` in `server/`, `npm run contract -- --target local`, the walks. The merge depends on them passing.
- `gh pr merge <n> --merge --match-head-commit <full sha>`. No rebase, no force-push, no `[skip ci]`, no auto-merge, no way around a required check.
- One change a pull request, with its test. What a user would notice gets `changes/<branch-slug>.md` (at most 2 lines of 100 characters a bullet). `CHANGELOG.md` is never edited.
- A migration takes the next free number after a look at the open pull requests; a merged one is never changed. `web/budgets.json` is not raised.
- Several sessions work at once: look at the open pull requests first, and stay out of the files of others.

## Limits
- Nothing goes public: no deploy, no Cloudflare login, no account, no spending. Servers listen on 127.0.0.1.
- Recordings here are made up (`web/scripts/make_*.py`). No real recording, telemetry or place goes into the repository, a pull request or a picture.
- No check of origin, session or who may see what is weakened, not even to test. No real credential in code, log or field.
- Measured GPS times stay the default and the only posted and ranked ones (SRV-48.1). What was refused stays refused (`studio/docs/refused-2026-09.md`,
  `docs/DECISIONS.md`) without new evidence. A choice is written there as "default applied <date>", never as the owner's.
- A refused command is not tried in another form: say so in the report.

## At the end
The report goes into the pull request itself, for the main session reads it there: what changed, figures before and after, what was not run, what is left.
Work that is not finished is pushed all the same, as a draft pull request that says where it stands.
