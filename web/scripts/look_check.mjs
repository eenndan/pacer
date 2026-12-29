// One look after a fixed time is a wager on how fast the machine is (SRV-94): `waitForTimeout(700)` and then `expect(` was red nine times of ten where the page took 900 ms, with nothing wrong. What is to come is
// waited for (`until`, a locator's waitFor, answers of wait-guard.mjs). That something does NOT come takes a fixed time: the line then says so, `// nothing is to come: <what>`.
// What stood here on 29 December is counted by file and not looked through: most of it asks that nothing comes. A file may have fewer, not more.
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
/** One such look: the wait, and what is asked right after it, on the same line or the next that is no comment. A wait in a loop that asks again is no such wager, nor is one of less than a tenth of a second. */
const LOOKS = /^(?:expect\(|ok\(|if \(!?\(?await |return !?\(?await |(?:(?:const|let) )?[^=(]*= .*\b(?:evaluate|evaluateAll|count|boundingBox|innerText|allInnerTexts|inputValue|isVisible|getAttribute|textContent)\()/
const WAIT = /(?:\bwaitForTimeout|(?<![.\w])wait)\((?!\d{1,2}\))(?:[\d_]+(?: \* [\w.]+)?|[A-Z][A-Z_\d]+)\)\s*;?\s*/g, LOOP = /\b(?:for|while) \(.*?\)\s*\{|\bdo \{/g
const FUNCTION = /^(?:const|let) \w+ = (?:async )?(?:\([^)]*\)|\w+) =>(?!.*, \w+ = await )/
/** Whether the wait at `at` of line `i` is a turn of a loop that asks again: the loop's only statement, or in the braces of one that asks in its head or has a way out. One that goes through a list asks each thing once. */
function turn(lines, i, at) {
  const l = lines[i], before = l.slice(0, at).replace(/await (?:[\w.]+\.)?$/, ''), again = (head, body) => !/ (?:of|in) /.test(head) && (/await /.test(head) || /\b(?:break|return)\b|^\s*\} while \(/m.test(body))
  if (/\b(?:for|while) \([^{}]*\)\s*$/.test(before)) return again(before.slice(before.search(/\b(?:for|while) \([^{}]*$/)), 'break')
  for (const m of [...before.matchAll(LOOP)].reverse()) {
    let deep = 1
    for (const c of before.slice(m.index + m[0].length)) deep += c === '{' ? 1 : c === '}' ? -1 : 0
    if (deep > 0) return again(m[0], l.slice(at))
  }
  const deep = (x) => x.search(/\S/)
  let up = i - 1
  while (up >= 0 && (deep(lines[up]) < 0 || deep(lines[up]) >= deep(l))) up--
  const head = lines[up] ?? ''
  if (!/(?:\b(?:for|while) \(.*\)|\bdo) \{\s*(?:\/\/.*)?$/.test(head)) return false
  let end = i + 1
  while (end < lines.length && (deep(lines[end]) < 0 || deep(lines[end]) > deep(head))) end++
  return end - up < 7 && again(head, lines.slice(up + 1, end + 1).join('\n'))   // a long one does more than ask again, and its way out is for something else
}
export function looks(text) {
  const lines = text.split('\n'), out = []
  lines.forEach((l, i) => {
    for (const m of l.matchAll(WAIT)) {
      if (turn(lines, i, m.index)) continue
      let next = l.slice(m.index + m[0].length).trim(), k = i
      while ((/^(\/\/.*)?$/.test(next) || FUNCTION.test(next)) && k + 1 < lines.length) next = lines[++k].trim()
      if (LOOKS.test(next) && !lines.slice(Math.max(0, i - 1), k + 1).some((x) => /\/\/ nothing is to come: \S/.test(x))) out.push(i + 1)
    }
  })
  return out
}
const HAD = JSON.parse(readFileSync(`${here}looks.json`, 'utf8')), files = ['walks', 'online'].flatMap((d) => readdirSync(here + d).filter((f) => f.endsWith('.mjs')).map((f) => `${d}/${f}`)), wrong = []
// It sees what it is to see, and lets be what waits.
const sees = (t, n) => { if (looks(t).length !== n) wrong.push(`this check reads ${JSON.stringify(t)} as ${looks(t).length}, not ${n}`) }
sees("await page.waitForTimeout(700)\n    expect(await up() > y, 'it stayed')", 1)
sees("await page.keyboard.press('Space'); await page.waitForTimeout(700); const y = await page.evaluate(() => scrollY)", 1)
sees('await page.waitForTimeout(1_500)\n// so long\n\nok("there", await b.count() === 1)', 1)
sees("await page.waitForTimeout(700)   // nothing is to come: a second toast\nexpect(!(await toast.count()), 'two')", 0)
sees("await page.waitForTimeout(700)\nawait until(page, () => scrollY > 0, 'it stayed')", 0)
sees('for (let i = 0; i < 20 && !await b.count(); i++) await page.waitForTimeout(50)\nawait b.click()', 0)
sees('for (let i = 0; i < 20 && !await b.count(); i++) await page.waitForTimeout(150)\nexpect(await b.count(), "none")', 0)
sees('for (;;) { await page.waitForTimeout(250); if (await a.count()) break }', 0)
sees('await wait(800)\nok("there", await b.count() === 1)', 1)
sees('await page.waitForTimeout(700 * SLOW)\nreturn !(await x.count())', 1)
sees("// nothing is to come: a second toast\nawait page.waitForTimeout(700)\nexpect(!(await toast.count()), 'two')", 0)
sees('for (const k of ks) { await key(k); await page.waitForTimeout(700); expect(await b.count(), k) }', 1)
sees('for (const k of ks) { await key(k) } if (x) { await page.waitForTimeout(700); expect(await b.count(), k) }', 1)
sees('for (let i = 0; i < 20; i++) {\n  await page.waitForTimeout(250)\n  if (await a.count()) break\n}', 0)
sees('do {\n  await page.waitForTimeout(250)\n  n = await a.count()\n} while (!n)', 0)
sees('for (const w of [390, 1440]) {\n  await page.waitForTimeout(250)\n  if (await a.count()) throw new Error(w)\n}', 1)
sees('await page.waitForTimeout(700)\nconst up = () => page.evaluate(() => scrollY)\nawait until(up)', 0)
sees('await page.waitForTimeout(700)\nconst up = () => page.evaluate(() => scrollY), was = await up()', 1)
sees(`for (let i = 0; i < 9; i++) {\n  if (!a[i]) break\n${'  await b.click()\n'.repeat(6)}  await page.waitForTimeout(250)\n  expect(await b.count(), i)\n}`, 1)
let n = 0
const fewer = []
for (const f of files) {
  const at = looks(readFileSync(here + f, 'utf8')), had = HAD[f] ?? 0
  n += at.length
  if (at.length < had) fewer.push(`${f} ${at.length}`)
  if (at.length > had) wrong.push(`scripts/${f} looks once after a fixed time ${at.length} times (lines ${at.join(', ')}), and had ${had}. Wait for the thing itself (until), or say on the line of the wait "// nothing is to come: <what>". Of a walk that was moved or split the number in looks.json goes along`)
}
for (const w of wrong) console.log(w)
if (fewer.length) console.log(`looks.json may be lower: ${fewer.join(', ')}`)   // said and not asked: two who each mend one would be red together
if (!wrong.length) console.log(`look: ${n} looks after a fixed time in ${files.length} walks, none more than there were`)
process.exit(wrong.length ? 1 : 0)
