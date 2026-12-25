# Pacer on the web

`npm ci`, then `npm run dev`, `npm run check`, `npm run smoke`. The plan and the page's rules are in `../docs/WEB-PLAN.md`.

## What loads when

`npm run size` counts the first load and each later step (`budgets.json`). Keep the first load under 205 KB and a step under 80 KB, so the next
change has room. To decide where a module goes, ask what a person sees without touching anything:

1. **In the first picture on every screen**: a plain `import`.
2. **In sight, but not first** (beside or under the films, behind a tab on a phone): `Later` with a `hold` exactly as tall as the part. Ask for it
   along with the page's data where it is in sight (`inSight`, `src/compare/parts.tsx`).
3. **Behind a press** (a sheet, a menu, a tool, a player in a list): `soon(() => import(…))` from `src/kit/soon.ts`, once, at the top of the module,
   and its `.near` on the button. It comes in idle time, or as the finger comes near, so the press does not wait.
4. **Only for some** (an empty place, an error, one's own, a review being written): `Later`, asked for once it is known to be the case.

Import a small helper from a small file: a name taken from a page or a player brings all of it (`names.ts`, `attachOf.ts`, `chartSize.ts` are apart
for that). Where a module moves out of the first load, look at the steps that share it: they carry it now. The service worker keeps every emitted
file, so a new part works offline by itself. Styles go with the part, unless they hold its place.
