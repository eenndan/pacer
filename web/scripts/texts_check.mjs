// The drafts of the privacy text and of the rules of use (docs/DRAFT-PRIVACY.md, docs/DRAFT-TERMS.md; SRV-102) say what the program does: `node web/scripts/texts_check.mjs`. Nothing needs to be installed. `--known` after a new column was thought of.
// Every time and size in them stands behind the name of what it is in the code, `<!--COPIES_DAYS-->30 days`, and is read there anew. A figure without one, a name nobody uses, a table or a column of the database that nobody has held against the privacy text, and a place for the owner that is not on the list at the top (or is filled in already) are told.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url)), read = (f) => readFileSync(join(root, f), 'utf8'), S = 'server/src/', S1 = 1000, MIN = 6e4, HOUR = 36e5, DAY = 864e5
let bad = 0
const wrong = (what) => { bad++; console.log(`FAIL ${what}`) }
/** Where each stands in the code: the file, what is around it (its figure in the brackets, as `14`, `180 * 864e5` or `3e5`), and what one of it is there. */
const FACTS = {
  LEAVES_DAYS: [`${S}leaves.ts`, /LEAVES_DAYS = ([\d.e* ]+)/, DAY],
  COPIES_DAYS: [`${S}leaves.ts`, /COPIES_DAYS = ([\d.e* ]+)/, DAY],
  SESSION: [`${S}session.ts`, /export const DAYS = ([\d.e* ]+)/, DAY],
  KNOWN: [`${S}session.ts`, /export const KNOWN = ([\d.e* ]+)/],
  CODE: [`${S}domains/account/codes.ts`, /export const LASTS = ([\d.e* ]+)/],
  CODE_ROW: [`${S}cron.ts`, /DELETE FROM codes WHERE ends_at < \$\{at - ([\d.e* ]+)\}/],
  NEWS: [`${S}cron.ts`, /DELETE FROM news WHERE at < \$\{at - ([\d.e* ]+)\}/],
  HEALTH: [`${S}cron.ts`, /DELETE FROM health WHERE hour < \$\{at \/ 36e5 - ([\d.e* ]+)\}/, HOUR],
  KEPT: [`${S}domains/circle.ts`, /DELETE FROM kept WHERE v IS NULL AND got_at < \$\{c\.now - ([\d.e* ]+)\}/],
  SHUT_OUT: [`${S}domains/account/leave.ts`, /const OUT = ([\d.e* ]+)/],
  REPORT_NAMES: [`${S}domains/people/reports.ts`, /SET mail = NULL, name = NULL WHERE done_at < \$\{c\.now - ([\d.e* ]+?) \* DAY\}/, DAY],
  MESSAGE_UNDO: [[`${S}domains/talk/messages.ts`, `${S}domains/study/reviews.ts`], /UNDO_MS = ([\d.e* ]+)/],
  DAY_LINK: [`${S}domains/talk/days.ts`, /until = c\.now \+ ([\d.e* ]+?) \* DAY/, DAY],
  FILM_NOTICE: [`${S}domains/laps/films.ts`, /NOTICE_DAYS = ([\d.e* ]+)/, DAY],
  RACE_NO: [`${S}domains/groups/races.ts`, /'race-no', 1e6, ([\d.e* ]+?) \* DAY/, DAY],
  NOTED: [`${S}domains/account/leave.ts`, /const NOTED = \(COPIES_DAYS \+ ([\d.e* ]+?)\)/, DAY],   // and COPIES_DAYS: below
  ANSWERS: ['web/online/seen.ts', /OLD_MS = ([\d.e* ]+)/],
  FIRST_MAX: [`${S}media.ts`, /FIRST_MAX = ([\d.e* ]+)/],
  UNDO_S: ['web/src/social/contracts.ts', /export const UNDO_S = ([\d.e* ]+)/, S1],
  STORY: ['web/src/community/types.ts', /export const STORY_MS = ([\d.e* ]+)/],
  CLIP_MAX: [`${S}media.ts`, /CLIP_MAX = ([\d.e* ]+)/],
  ALL_MAX: [`${S}media.ts`, /ALL_MAX = ([\d.e* ]+)/],
}
const UNITS = { second: S1, minute: MIN, hour: HOUR, day: DAY, MB: 1e6, GB: 1e9 }, times = (s) => s.split('*').reduce((n, x) => n * Number(x), 1)
const is = Object.fromEntries(Object.entries(FACTS).map(([k, [files, at, one = 1]]) => {
  const all = [files].flat().map((f) => { const m = at.exec(read(f)); if (!m || !(times(m[1]) > 0)) { wrong(`${k}: not found any more in ${f}. Where is it now? Put it right here, and look whether the texts are still true`); return null } return times(m[1]) * one })
  if (new Set(all).size > 1) wrong(`${k}: ${[files].flat().join(' and ')} do not say the same any more, and the texts say one time for both`)
  return [k, all[0]]
}))
if (is.NOTED) is.NOTED += is.COPIES_DAYS ?? 0
/** Said without a figure, for it is a setting of the owner's: what must stay so for that to be true. */
if (!/FILMS_SMALL_AFTER/.test(read(`${S}domains/laps/films.ts`)) || /FILMS_(SMALL|COVER)_AFTER/.test(read('server/wrangler.jsonc'))) wrong('films nobody watches: that is no setting of its own any more, off unless it is set')
for (const [f, at, says] of [
  ['web/src/social/ShareSheet.tsx', /let last: Answers = \{[^}]*visibility: 'public'/, 'a new lap is for everybody unless its driver chooses otherwise'],
  ['server/migrations/0001_init.sql', /visibility_first TEXT NOT NULL DEFAULT 'public'/, 'a new lap is for everybody unless its driver chooses otherwise'],
  [`${S}domains/account/texts.ts`, /texts_version = \$\{texts\.version\}/, 'who has an account is asked again, as they sign in, when the texts change'],
  ['web/online/wire.ts', /x-texts[\s\S]{0,60}newWording\(\)/, 'who is signed in is asked again, as they open Pacer, when the texts change'],
  [`${S}domains/people/reports.ts`, /what === 'hide' \|\| what === 'ban' \|\| tells \? owed\(words\)/, 'whoever decides that something is hidden, or an account shut, writes why'],
  [`${S}domains/account/leave.ts`, /subject: 'Your Pacer account is deleted'/, 'a mail says that an account was deleted'],
  [`${S}domains/study/analyses.ts`, /unsayAnalysis:/, 'a comment under a comparison can be deleted by who wrote it'],
  [`${S}domains/talk/duels.ts`, /unsayInDuel:/, 'a word in a duel can be deleted by who said it'],
  [`${S}cron.ts`, /DELETE FROM reviews WHERE gone_at < \$\{at - 3e5\}/, 'a review is deleted soon after its five minutes'],
  [`${S}cron.ts`, /DELETE FROM sessions WHERE ends_at < \$\{at\}/, 'what is kept of being signed in goes when it ends'],
  [`${S}domains/account.ts`, /export const due[^\n]*\bgone\b[^\n]*shut_out[^\n]*forgetOld/, 'closed accounts, the codes of those shut out and old browsers are deleted when their days are over'],
]) if (!at.test(read(f))) wrong(`"${says}" stands in the texts, and ${f} has not what it was read from any more`)

const PRIVACY = 'docs/DRAFT-PRIVACY.md', TEXTS = [PRIVACY, 'docs/DRAFT-TERMS.md'], used = new Set()
for (const f of TEXTS) {
  const text = read(f), cut = text.indexOf('\n---\n'), head = text.slice(0, cut), body = text.slice(cut)
  if (cut < 0) { wrong(`${f}: the line that parts what is about the draft from the draft is gone`); continue }
  if (!/This is a draft\. No lawyer has read it, and it is not in use\./.test(head)) wrong(`${f}: its head does not say any more that it is a draft, that no lawyer has read it, and that it is not in use`)
  // ---- the owner's places
  const listed = new Set([...head.matchAll(/^\| \[\[([A-Z]+)\]\] \|/gm)].map((m) => m[1])), there = new Set([...body.matchAll(/\[\[([^\]]*)\]\]/g)].map((m) => m[1]))
  for (const x of there) if (!listed.has(x)) wrong(`${f}: [[${x}]] is not on the list at the top`)
  for (const x of listed) if (!there.has(x)) wrong(`${f}: [[${x}]] is on the list at the top and nowhere in the text. Filled in? Not here: this repository is public`)
  for (const m of text.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+|https?:\/\/\S+/g)) wrong(`${f}: ${m[0]} is an address: none belongs in a public draft`)
  // ---- the figures
  body.split('\n').forEach((line, i) => {
    const at = `${f}:${head.split('\n').length + i}`
    for (const m of line.matchAll(/<!--(\w+)-->((\d[\d,.]*) (second|minute|hour|day|MB|GB)s?\b)?/g)) {
      if (m[1] === 'FILMS') continue   // a setting: see above
      used.add(m[1])
      if (!(m[1] in FACTS)) wrong(`${at}: nobody knows ${m[1]}`)
      else if (!m[2]) wrong(`${at}: no figure with its unit stands behind ${m[1]}`)
      else if (is[m[1]] && Number(m[3].replace(',', '')) * UNITS[m[4]] !== is[m[1]]) wrong(`${at}: "${m[2]}", and in the code ${m[1]} is ${is[m[1]] / UNITS[m[4]]} ${m[4]}s (${[FACTS[m[1]][0]].flat().join(', ')})`)
    }
    for (const m of line.replace(/<!--\w+-->\d[\d,.]*/g, '').replace(/<!--.*?-->/g, '').matchAll(/\d+/g)) wrong(`${at}: "${m[0]}" stands there without the name of what it is in the code`)
  })
}
for (const k of Object.keys(FACTS)) if (!used.has(k)) wrong(`${k}: neither text says it any more. Take it out here, or is something missing there?`)

// ---- what is kept: every table there is, and by which words the privacy text speaks of it. A new one is somebody's to think about.
const NOBODYS = 'parts finds unfolded boards lately lately_from laps_between lines_due corner_scores puzzles upkeep club_drove holders held drove lap_clocks'.split(' ')   // worked out of what else is there, for all alike, or the server's own
const SPOKEN = {
  'Your e-mail address': 'users', 'How you sign in': 'sessions passkeys codes known pushes', 'For each lap you share': 'laps lap_data lap_keys', 'Films and pictures': 'films blobs', 'voice messages': 'comments messages reviews review_asks review_people analyses analysis_comments stories highlights day_words duel_words club_posts club_answers club_things',
  'Whom you know here': 'ties marks reactions clubs club_members club_was hidden_groups challenges duels threads thread_people days day_people day_laps', 'A link to a track day': 'day_links', 'Race days': 'races race_drivers race_times race_hands race_karts race_sent',
  'What the app remembers for you': 'tried goals collections collection_items collection_looked story_seen guesses kept laid', 'News for you': 'news rung', 'If you report something': 'reports objections', 'and what staff did': 'staff_log',
  'How often something was asked for': 'limits', 'without names': 'health', 'you can sign in and have it all back': 'set_aside', 'a code made from your e-mail address': 'shut_out', 'A code to sign in or to change your e-mail address': 'outbox', 'a track you named': 'tracks',
}
const whole = read(PRIVACY), text = whole.slice(whole.indexOf('\n---\n')), of = new Map([...NOBODYS.map((t) => [t, null]), ...Object.entries(SPOKEN).flatMap(([w, ts]) => ts.split(' ').map((t) => [t, w]))]), made = new Set()
const cols = {}, SQL = readdirSync(join(root, 'server/migrations')).filter((x) => x.endsWith('.sql')).sort().map((f) => read(`server/migrations/${f}`).replace(/--.*$/gm, '')).join('\n')
/** What stands between the bracket at `from` and the one that closes it, by its commas. */
const inside = (from) => { let deep = 0, last = from + 1; const out = []; for (let i = from; i < SQL.length; i++) { const c = SQL[i]; if (c === '(') deep++; if (c === ')') deep--; if ((c === ',' && deep === 1) || !deep) { out.push(SQL.slice(last, i).trim()); last = i + 1 } if (!deep) break } return out }
for (const m of SQL.matchAll(/\b(?:CREATE\s+(?:VIRTUAL\s+)?TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+"?(\w+)"?|DROP\s+TABLE(?:\s+IF\s+EXISTS)?\s+"?(\w+)"?|ALTER\s+TABLE\s+"?(\w+)"?\s+(?:RENAME\s+TO\s+"?(\w+)"?|ADD(?:\s+COLUMN)?\s+"?(\w+)"?|DROP(?:\s+COLUMN)?\s+"?(\w+)"?))/gi)) {
  const [all, made_, gone, of_, to, add, less] = m
  if (made_) { made.add(made_); cols[made_] = inside(SQL.indexOf('(', m.index + all.length)).map((c) => /^"?(\w+)/.exec(c)?.[1]).filter((c) => c && !/^(PRIMARY|UNIQUE|FOREIGN|CHECK|CONSTRAINT)$/i.test(c)) }
  if (gone) { made.delete(gone); delete cols[gone] }
  if (to) { made.delete(of_); made.add(to); cols[to] = cols[of_]; delete cols[of_] }
  if (add) cols[of_]?.push(add)
  if (less) cols[of_] = cols[of_]?.filter((c) => c !== less)
}
// Most of what is kept came as a column of a table that was there: each is known here, or it is asked about.
const KNOWN = join(root, 'web/scripts/texts_known.json'), now = Object.fromEntries([...made].filter((t) => of.get(t)).sort().map((t) => [t, cols[t]]))
if (process.argv.includes('--known')) writeFileSync(KNOWN, `{\n${Object.entries(now).map(([t, c]) => `  ${JSON.stringify(t)}: ${JSON.stringify(c.join(' '))}`).join(',\n')}\n}\n`)
const known = JSON.parse(readFileSync(KNOWN, 'utf8'))
for (const [t, c] of Object.entries(now)) for (const x of c) if (!(known[t] ?? '').split(' ').includes(x)) wrong(`the column ${t}.${x} is new (each by itself, --known takes them all): does ${PRIVACY} say what of a person is kept in it, who sees it and how long? Then: node web/scripts/texts_check.mjs --known`)
for (const t of made) if (!of.has(t)) wrong(`the table ${t} is new: does ${PRIVACY} say what of a person is kept in it, and how long? Then name it in texts_check.mjs, with the words that speak of it`)
for (const [t, w] of of) if (!made.has(t)) wrong(`the table ${t} is not there any more: is what ${PRIVACY} says of it still true?`); else if (w && !text.includes(w)) wrong(`${PRIVACY} says "${w}" no more, and spoke with it of the table ${t}`)
console.log(bad ? `texts: ${bad} to put right` : `texts: ${used.size} figures as in the code, ${made.size} tables spoken of or nobody's, and what is the owner's stands open`)
process.exit(bad ? 1 : 0)
