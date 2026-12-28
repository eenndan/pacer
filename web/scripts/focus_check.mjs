// The focus comes with what is drawn, not a step after it (SRV-105): put there in useEffect, in an animation frame or a timer, a key pressed at once went nowhere. In useLayoutEffect it is there
// before the browser draws; after a state is set, queueMicrotask runs right behind the drawing of it. It reads a `.focus(` where it stands, not one in a function that is called there: walks/focus.mjs presses.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const web = new URL('..', import.meta.url).pathname
/** By file, the word in it, and why it waits. */
const WAITS = [
  ['src/app/App.tsx', 'heading.current', 'a recording opens: until then its page is hidden'],
  ['src/social/LapPage.tsx', '#lp-react button', 'the sheet it was pressed in is modal until it is gone', 'soon' /* with #1752 */],
  ['src/app/Debrief.tsx', '.map-ask button', 'another part of the page is drawn first, and it is scrolled to'],
  ['src/app/FilmAgain.tsx', '.slot-video .player-btn', 'the film is opened first, and brings its own buttons'],
  ['src/app/panels.ts', '.steadier .switch', 'another part of the page is drawn first, and it is scrolled to'],
  ['online/signin.tsx', 'focusBack(box.current', 'the field is off until the wrong code is dealt with'],
  ['src/compare/DrawLayer.tsx', 'e.focus()', 'the press that wants the field takes the focus away itself, after it'],
  // `useFirst` of online/signin.tsx has its .focus( in a function of its own: beside the effect it is a layout effect too.
]
/** These ask where the reader is themselves, or put it there in the same step. */
const GOES = [
  ['src/app/Race.tsx', 'if (held && '],
  ['src/pages/DayPage.tsx', "matches(':focus-visible')"],
  ['src/pages/DuelPage.tsx', "matches(':focus-visible')"],
  ['src/app/Menus.tsx', 'if (had) from.focus('],
]
/** From an open bracket to its end, strings and all: enough for what stands here. */
const body = (s, i) => { let n = 0; for (let k = i; k < s.length; k++) { if (s[k] === '(') n++; else if (s[k] === ')' && !--n) return s.slice(i, k + 1) } return null }
const wrong = [], used = new Set()
let files = 0
for (const f of ['src', 'online'].flatMap((d) => readdirSync(join(web, d), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => join(d, f)))) {
  files++
  const s = readFileSync(join(web, f), 'utf8')
  // Nor taken back from where the reader has gone on to: as something closes or after a wait, by kit/back.ts `focusBack`. (Moderate.tsx has a mend of its own.)
  if (!/kit\/back\.ts$|social\/Moderate\.tsx$/.test(f)) s.split('\n').forEach((l, i) => {
    if (!/isConnected\)[ {]*[\w.]+\.focus\(|(?:setTimeout|then)\(.*\.focus\(|\bawait .*\.focus\(|\bfrom\?*\.focus\(/.test(l) || [...GOES, ...WAITS].some(([file, word]) => file === f && l.includes(word))) return
    wrong.push(`${f}:${i + 1} gives the focus back wherever the reader is by then: focusBack of kit/back.ts`)
  })
  for (const m of s.matchAll(/(?<![\w])(useEffect|requestAnimationFrame|setTimeout)\(/g)) {
    // What an effect gives back is done as it goes. A listener in it that puts the focus somewhere is to stand in WAITS.
    const whole = body(s, m.index + m[1].length), line = s.slice(0, m.index).split('\n').length
    if (whole === null) { wrong.push(`${f}:${line} has a bracket in its words that this cannot read past`); continue }
    const b = whole.replace(/return \(\) => (?:\{[\s\S]*$|.*)/, '')
    if (!/\.focus\(|\bfocusBack\(/.test(b)) continue
    const w = WAITS.findIndex(([file, word]) => file === f && b.includes(word))
    if (w >= 0) used.add(w)
    else wrong.push(`${f}:${line} puts the focus in ${m[1]}: ${/[^\n]*(?:\.focus|focusBack)\([^\n]*/.exec(b)[0].trim().slice(0, 140)}`)
  }
}
WAITS.forEach(([f, w, , soon], i) => { if (!used.has(i) && !soon) wrong.push(`${f}: "${w}" is let wait, and is there no more`) })
if (wrong.length) { console.error(wrong.map((w) => `FAIL  ${w}`).join('\n')); process.exit(1) }
console.log(`ok    in ${files} files the focus comes with what is drawn; ${WAITS.length} wait, each for a reason`)
