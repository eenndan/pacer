# kit: what every page is made of (WEB-203)

Design: `docs/next/design.md`. Tokens are in `index.html`. Import each piece from its own file, there is no barrel. Look at all of it: `npx vite dev`, `/dev-kit.html`.

| piece | from | props |
|---|---|---|
| `Icon` | `Icon` | `name fill? size=24 label?`; plain DOM: `iconEl(name, size, both?)`. More names: `icons.ts` says how. Compare is `square-split-horizontal` (`columns` looks like a pause) |
| `Avatar` | `Avatar` | `user{name,avatarSeed} size=36 ring?='new'\|'record'\|'seen' plus?` |
| `LapTime` | `marks` | `s size?='xl'\|'l'\|'m'`: small thousandths |
| `RankChip` | `marks` | `rank='record'\|'pb'\|'off' children?`: only for a lap's or a sector's standing |
| `DeltaPill` | `marks` | `s size?='s'\|'m'\|'l' level? bare?`: minus is quicker, green ▲. Between two people pass `level={0.07}` |
| `TrackArt` | `TrackArt` | `line{x,y,speed?,t?} run? at? width? turn? zoom? foot? bare? label?`: fills its box; a `LapTrace` is a `line` |
| `Media` | `Media` | `label poster? art? src? ratio? fit? auto? onOpen? onLike? scrim? sound? children? onVideo? onTime?`; `burst(box, x, y)` |
| `Sheet` | `Sheet` | `open onClose title kind?='dialog'\|'wide'\|'panel' tall? end? bare?`; `openSheet({title}, (close) => …)`; `SheetRow{icon,title,line?,onClick?,href?,on?}` |
| `Segmented` | `controls` | `options[{value,label,icon?,href?}] value onChange label look?='pill'\|'tabs'` |
| `Chip` | `controls` | `children icon? on? onClick? href?`; put several in `<div class="k-chips">` |
| `Skeleton` | `controls` | `w? h? ratio? radius?` |
| `Empty` | `controls` | `title line? icon? art? action?{label,href?,onClick?} children?` |
| `modal` | `modal` | `modal(dialog)`: `showModal()` for a dialog that is no `Sheet`: the page under it stays, a phone's keyboard leaves it in sight. `keyboard(el)`: `[data-kb]`, `--kb`, `--vh`, `--vt` while one is up |
| `toast` | `toast` | `toast(text, { action?{label,run}, bad?, ms? })` |
| canvas colours | `theme` | `colours()`, `colours('dark')` on media, `heat(0…1)`, `FONT`, `onTheme(fn)`, `setTheme()`, `reducedMotion()` |

Classes (`kit.css`): `.k-title .k-head .k-body .k-meta .k-tag`, `.k-btn` (`primary big small wide`), `.k-icon-btn` (`on-media`), `.k-page`. `.k-top` is the first line of every page: what leads back, `h1` (alone or in a `div` with a `.k-meta`), what is done there. A page that opens on a picture gives its name `font-size: var(--t-name)`.

## Inside the shell

`--rail` the rail's width (244, 72, 0 on a phone), `--bar-b` the phone's bottom bar with its safe area (0 elsewhere), `--bar-t` a bar at the top
(48 on a phone's Home, else 0), `--gutter` 16 on a phone, 24 elsewhere. The body already keeps the room of the rail and of the bottom bar:
a page starts at 0 and does not add them. Something `position: fixed` or sticky does: `left: var(--rail)`, `bottom: var(--bar-b)`, `top: var(--bar-t)`.
Widths: feed 560 + 48 + 320, a profile 935, wide pages 1440. Full bleed on a phone: `margin-inline: calc(-1 * var(--gutter))`.
Phone < 768, tablet 768 to 1263, desktop from 1264. Media parts keep `data-theme="dark"`.
