# Community: how to add things without touching a shared file (WEB-204)

Shapes: `types.ts` (spec: `docs/next/community.md`). Functions: `api/<feature>.ts`, one file a feature; its signatures are frozen, its body is its owner's.

- **A page**: `src/pages/<name>.route.ts` (`path`, `args`, `load`, `same`) and its component, which gets `{ args, q }`. Links: `to.*` in `social/routes.ts`.
- **A record**: `const kept = collection<T>('name')` from `store.ts`: `get list put change remove`. Keep ids, not copies; keep `by: r.id`. A name that begins with `~` is this browser's note, in no backup.
- **Who may see it**: `const r = await reader()`, then `visible(r, { by, visibility, with, laps })` before showing, `mayReach` and `signedIn(r)` before writing. Nowhere else.
- **A page's data**: `useLive(load, deps, ['name'])` from `use.ts`: asked again when the collection changes, here or in another tab.
- **An action** in the send sheet: `actions/<name>.action.ts` (`id label icon order when run`). Open it with `openSend(attach, button)`.
- **A lap or comparison drawn small**: `<CompareCard of={await resolve(attach)} />`.
- **Comments** (WEB-219): `<Comments post place onPlace corners? vs? ask? show? drawing? />` in a page, `<CommentsSheet open onClose …the same />` over it, `openComments(post)` from a card (`social/Comments.tsx`, import it lazily). `place()` is the playhead 0..1, `onPlace(f, to?)` moves video, map and chart. `place/use.ts` `useThread`, `useCorners`; `place/player.ts` `pinsOf`, `drawingsOf`, `saveDrawing` for ComparePlayer.
