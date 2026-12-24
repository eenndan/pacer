// The page's dynamic imports (WEB-133): Vite wraps each one in a helper that fetches the chunk's style sheets first. This is
// that helper, smaller, and it tries once more. A chunk can fail to come for a moment (a lost connection, a 503), and WebKit
// refuses every import still under way when the page is left: asked again half a second later the first is there, and the
// second is never asked, nor said to have failed, because the page is gone. What fails twice is the caller's to say.
// Vite's own remembers a style sheet as fetched even when it did not come; here it is forgotten, or the page would open bare.
const ID = '\0vite/preload-helper.js'

const HELPER = `
const held = {}
const fetched = (href) => held[href] ??= [...document.getElementsByTagName('link')].some((l) => l.href === href) || new Promise((ok, no) => {
  const l = document.createElement('link')
  if (href.endsWith('.css')) {
    l.rel = 'stylesheet'
    l.onload = ok
  } else ok(l.rel = 'modulepreload')
  l.onerror = () => {
    l.remove()
    delete held[href]
    no(Error('No ' + href))
  }
  l.crossOrigin = ''
  l.href = href
  document.head.append(l)
})
export const __vitePreload = (load, deps, from) => {
  const go = () => Promise.all((deps || []).map((d) => fetched(new URL(d, from).href))).then(load)
  return go().catch(() => new Promise((ok) => setTimeout(ok, 500)).then(go))
}
`

export const chunkPlugin = () => ({
  name: 'pacer-chunks',
  apply: 'build',
  enforce: 'pre',
  load: (id) => (id === ID ? { code: HELPER, moduleSideEffects: false } : undefined),
  // What every page of the app is made of is asked for beside the entry and not after it has run (WEB-267). The scripts alone: a style sheet
  // named here would count as one that is there (`fetched`).
  transformIndexHtml: { order: 'post', handler(html, { bundle }) {
    const all = new Set(), take = (c) => { if (c?.type === 'chunk' && !all.has(c.fileName)) { all.add(c.fileName); for (const f of c.imports) take(bundle[f]) } }
    for (const c of Object.values(bundle ?? {})) if (c.moduleIds?.some((id) => /\/social\/(SocialApp\.tsx|nav\.ts)$/.test(id))) take(c)
    return [...all].filter((f) => !html.includes(f)).map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: '', href: `./${f}` }, injectTo: 'head' }))
  } },
})
