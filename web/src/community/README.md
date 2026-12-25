# Community: how to add things without touching a shared file (WEB-204)

Shapes: `types.ts` (spec: `docs/next/community.md`). Functions: `api/<feature>.ts`, one file a feature; its signatures are frozen, its body is its owner's.

- **A page**: `src/pages/<name>.route.ts` (`path`, `args`, `load`, `same`) and its component, which gets `{ args, q }`. Links: `to.*` in `social/routes.ts`.
- **A record**: `const kept = collection<T>('name')` from `store.ts`: `get list put change remove`. Keep ids, not copies; keep `by: r.id`. It is then in the backup file and in "delete everything". A name that begins with `~` is this browser's note, in no backup.
- **Who may see it**: `const r = await reader()`, then `visible(r, { by, visibility, with, laps })` before showing, `mayReach` and `signedIn(r)` before writing. Nowhere else.
- **A page's data**: `useLive(load, deps, ['name'])` from `use.ts`: asked again when the collection changes, here or in another tab.
- **Comments** (WEB-219): `<Comments post place onPlace corners? vs? ask? show? drawing? />` in a page, `<CommentsSheet open onClose …the same />` over it, `openComments(post)` from a card (`social/Comments.tsx`, import it lazily). `place()` is the playhead 0..1, `onPlace(f, to?)` moves video, map and chart. `place/use.ts` `useThread`, `useCorners`; `place/player.ts` `pinsOf`, `drawingsOf`, `saveDrawing` for ComparePlayer.
- **Over a playing lap** (WEB-219, `place/`): `<PlaceLayer post place playing onOpen? />` in the box a video fills, `<PlaceStrip post onPick window? x? at? />` on or under its time bar, `<ReactionBar post place onComment? look="row|media" />`. All read the same thread and reactions; nothing to pass on.
- **A feed card**: `feed/<kind>.feed.ts` (`kind`, `load(q, cursor)` newest first, `card`) and the card's component beside it; the kind's shape goes in `FeedItem` (`types.ts`). `fits(q)` applies Home's filters. Show it: `<Timeline q={…} />` or `<Item />` from `FeedItems.tsx`.
- **A scene** (what sample people did): `scenes/<name>.scene.ts`, pure, from `worldOf(r)` and `dice(seed)`. `w.laps` are those there from the start and never change; held laps come out day by day (WEB-331, `social/later.ts`), so take them as of a moment, `lapsBy(w, at)`, or what was shown changes. Figures come from `factsOf(a, b)` (`facts.ts`), words from `say`; never type a number.
- **An action** in the send sheet: `actions/<name>.action.ts` (`id label icon order when run`). Open the sheet with `openSend(attach, button)`.
- **An Activity item**: `news/<name>.news.ts`; `news()` gives them all; Activity merges and counts them. Its words, badge and button are a row of `LOOKS` in `social/activityRows.tsx`; a kind without one is not shown.
- **A lap or comparison drawn small**: `<CompareCard of={await resolve(attach)} look="tile|row" />`.

Forms the actions lead to, for the pages to read from `q`: `#/compare/<b>/<a>?post`, `#/duels?with=&track=&class=`, `#/reviews?ask=&vs=`.
