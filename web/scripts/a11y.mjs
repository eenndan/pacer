// What of a page cannot be read or cannot be told (WEB-124), for the edge case `social-a11y`: each text against what
// is behind it (WCAG 1.4.3: 4.5:1, 3:1 when large), and each control with no name in the browser's own tree.

/** Runs in the page. A text over a photograph is held to the worse of a black and a white one under its own ground. */
function faint() {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), seen = new Map(), out = new Set()
  c.canvas.width = c.canvas.height = 1
  const rgba = (s) => {
    if (!seen.has(s)) {
      c.clearRect(0, 0, 1, 1); c.fillStyle = s; c.fillRect(0, 0, 1, 1)
      const d = c.getImageData(0, 0, 1, 1).data
      seen.set(s, [d[0], d[1], d[2], d[3] / 255])
    }
    return seen.get(s)
  }
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3]))
  const lum = (p) => p.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
  const photos = [...document.querySelectorAll('img, video')].map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width > 1)
  const look = (e, color, what) => {
    const at = e.getBoundingClientRect(), under_ = photos.filter(([, r]) => r.left < at.right && r.right > at.left && r.top < at.bottom && r.bottom > at.top)
    const grounds = []
    let shown = 1, solid = false, picture = false
    for (let p = e; p; p = p.parentElement) {
      const s = getComputedStyle(p), b = rgba(s.backgroundColor)
      shown *= Number(s.opacity)
      if (solid || picture) continue
      picture = under_.some(([x]) => p.contains(x))   // what holds the photograph too is behind it
      if (picture || !b[3]) continue
      grounds.unshift(b)
      solid = b[3] === 1
    }
    const s = getComputedStyle(e), px = parseFloat(s.fontSize), need = px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5
    for (const under of picture ? [[0, 0, 0], [255, 255, 255]] : [[21, 24, 30]]) {
      const ground = grounds.reduce((b, g) => over(g, b), under), f = rgba(color)
      const r = ratio(over([f[0], f[1], f[2], f[3] * shown], ground), ground)
      if (r < need) out.add(`${r.toFixed(2)}:1 <${e.tagName.toLowerCase()} class="${e.getAttribute('class') ?? ''}"> "${what.trim().slice(0, 30)}"`)
    }
  }
  const visible = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getBoundingClientRect().width > 1
  const w = document.createTreeWalker(document.querySelector('dialog[open]') ?? document.body, NodeFilter.SHOW_TEXT)
  while (w.nextNode()) {
    const e = w.currentNode.parentElement
    if (w.currentNode.data.trim() && !/SCRIPT|STYLE|OPTION/.test(e.tagName) && visible(e) && !e.closest(':disabled, [aria-disabled=true], .soc-sr')) look(e, getComputedStyle(e).color, w.currentNode.data)
  }
  for (const e of document.querySelectorAll('input[placeholder]')) if (visible(e) && !e.value && !e.closest('[inert]')) look(e, getComputedStyle(e, '::placeholder').color, e.placeholder)
  return [...out]
}

const NAMED = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'slider', 'dialog', 'img', 'progressbar', 'navigation', 'heading', 'switch', 'spinbutton'])
/** Chrome's own accessibility tree: a role that needs a name and has none. */
async function unnamed(page) {
  const cdp = await page.context().newCDPSession(page)
  try {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree')
    return nodes.filter((n) => !n.ignored && NAMED.has(n.role?.value) && !n.name?.value?.trim()).map((n) => `a ${n.role.value} with no name`)
  } finally {
    await cdp.detach()
  }
}
/** `tree` false: a browser that does not show its accessibility tree (all but Chrome), so contrast alone. */
export const complaints = async (page, tree = true) => [...await page.evaluate(faint), ...tree ? await unnamed(page) : []]
