# The server

What it is and why: [docs/BACKEND-PLAN.md](../docs/BACKEND-PLAN.md). It runs on this machine alone.

- `npm install`, `npm run dev` → http://localhost:8787 (the page, its API, its files). `-- --fresh` starts over, `-- --no-build` keeps the page as built, `-- --port 8791 --state <folder>` a second one beside it.
- `npm run typecheck`. `npm run try` asks a running server (`PACER_SERVER=http://127.0.0.1:8791`): each part's `scripts/try/<part>.mjs`, and which questions nobody answers yet.
  Staff's checks need somebody who is staff, which is made on the disk alone: `try` finds the state by the server's port (`PACER_STATE=<folder>` where it cannot). The same store takes a handful of runs an hour, then the limits answer: `--fresh`.
- Staff: `node scripts/staff.mjs <handle> [--off] [--state <folder>]`, never over the network.
- A copy of the state, database and files, while the server is stopped: `node scripts/keep.mjs save <folder>`, `restore <folder> [--over]`. It has everybody's e-mails and messages in it.
- What a real release would take, which nobody has decided on: [docs/DEPLOY.md](../docs/DEPLOY.md).
- As somebody, without a mail: `POST /api/more/account/local` with a handle, on localhost and with `STAGE` "local" only. `scripts/client.mjs` does it.
- One secret, `ADDRESS_KEY` (32 random characters or more): what the addresses of shut accounts are hashed with (SRV-10 in docs/DECISIONS.md). `npm run dev` makes one and keeps it in `<state>/v3/address-key`; a server without it makes no new account. Changed, it forgets who was shut out.
- A method: write it in its domain's file under its name in `src/methods.ts`; `(c, ...args)` with the page's arguments. A table more: a new file in `migrations/`, never a change to an old one.
- What a full store costs: `node scripts/many.mjs` (20,000 laps in `.many`), then the server on it and `node scripts/many.mjs --time`.
