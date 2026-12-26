// What a mouse over it changes is for who has one (SRV-76). A finger leaves the browser's :hover on what it tapped until it taps elsewhere: a button
// stays lit, a row looks chosen. The sources say `.x:hover { }` as they always did; the build and the dev server put each such rule in
// `@media (hover: hover)`, unless it stands in one. A rule for a hover *or* something else (`:focus-visible`, `.on`) is cut in two, so
// the other half works everywhere. scripts/css_check.mjs holds it, and that nothing shows by a hover alone.

/** `text` cut at its commas, those in brackets left. */
export function commas(text) {
  const parts = ['']
  let deep = 0
  for (const c of text) {
    if (c === '(' || c === '[') deep++
    if (c === ')' || c === ']') deep--
    if (!deep && c === ',') parts.push('')
    else parts[parts.length - 1] += c
  }
  return parts.map((p) => p.trim()).filter(Boolean)
}
const IS = /:(?:is|where)\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g, NOT = /:not\((?:[^()]|\([^()]*\))*:hover/
/** `selector` for one that is under no mouse; '' if there is none. */
export function apart(selector) {
  if (NOT.test(selector)) throw new Error(`${selector}: say it the other way round, a finger has no :hover`)
  let none = false
  const s = selector.replace(IS, (all, of) => {
    if (!of.includes(':hover')) return all
    const left = commas(of).map(apart).filter(Boolean)
    if (!left.length) none = true
    return left.length ? `${all.slice(0, all.indexOf('('))}(${left.join(', ')})` : ''
  })
  return none || s.includes(':hover') ? '' : s
}
/** The parts of a sheet, or of an at-rule: [what stands before {, what is in it], or [a statement]. */
export function* parts(css) {
  let from = 0, open = -1, deep = 0, quote = ''
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = '' } else if (c === '"' || c === "'") quote = c
    else if (c === '{') { if (!deep++) open = i } else if (c === '}') { if (!--deep) { yield [css.slice(from, open).trim(), css.slice(open + 1, i)]; from = i + 1 } } else if (c === ';' && !deep) { yield [css.slice(from, i + 1).trim()]; from = i + 1 }
  }
}
const MOUSE = '@media (hover: hover)'
export function hoverCss(css) {
  if (!css.includes(':hover')) return css
  let held = ''
  const out = [], end = () => { if (held) out.push(`${MOUSE} { ${held}}`); held = '' }
  for (const [head, body] of parts(css.replace(/\/\*[\s\S]*?\*\//g, ''))) {
    const rule = head[0] !== '@', hover = rule && head.includes(':hover')
    if (hover) {
      const all = commas(head), rest = all.map(apart).filter(Boolean)
      if (rest.length) { end(); out.push(`${rest.join(', ')} {${body}}`) }
      held += `${all.filter((s) => s.includes(':hover')).join(', ')} {${body}} `
      continue
    }
    end()
    if (body === undefined) out.push(head)
    else if (rule && body.includes(':hover')) throw new Error(`${head}: a :hover inside a rule is not known here`)
    else out.push(`${head} {${rule || /hover|keyframes/.test(head) ? body : ` ${hoverCss(body)} `}}`)
  }
  end()
  return out.join('\n')
}

export const hoverPlugin = () => ({
  name: 'pacer-hover',
  enforce: 'pre',
  transform: (code, id) => (/\.css($|\?)/.test(id) && !id.includes('/node_modules/') && code.includes(':hover') ? { code: hoverCss(code), map: null } : undefined),
})
