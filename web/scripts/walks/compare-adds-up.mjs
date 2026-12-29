// What Compare lists adds up (SRV-104): no time in two rows, a trade is no loss, one figure for one part, and the title a post is given says no more than the gap. Loaded by ../smoke.mjs.

import { expect, PHONE } from '../smoke-kit.mjs'

const S = /([+−]?\d+\.\d{2,3})/
const of = (t) => Number(S.exec(t)[1].replace('−', '-'))

export default Object.fromEntries([['compare-adds-up'], ['compare-adds-up-phone', PHONE]].map(([name, as]) => [name, { as, walk: async ({ page, go, on, step }) => {
  await go('?social-as=apex_otter#/compare/s156/s1?p=c2')
  const list = page.locator('.cs-loss')
  await list.locator('li').first().waitFor()
  if (!as) await page.getByRole('img', { name: /^By thirds of the corner/ }).waitFor()   // the thirds of the corner are there, whose style once took these rows
  step('a trade')
  const titles = await list.locator('h2').allInnerTexts(), groups = await list.evaluate((e) => { const out = {}; let at = ''; for (const x of e.querySelectorAll('h2, li')) { if (x.tagName === 'H2') at = x.textContent; else (out[at] ??= []).push(x.querySelector('.what b').textContent) } return out })
  const lost = groups['Where you lose time'], traded = groups[titles.find((t) => /^Traded/.test(t))]
  expect(!lost.some((t) => /C8/.test(t)) && traded?.join() === 'C8 with the way out', `lost: ${lost}; traded: ${traded}`)
  const top = await list.locator('ol:not(li ol) > li > .cs-row .ls-ms').allInnerTexts(), left = of(await list.locator('.cs-more').last().innerText().then((t) => t.split(':')[1])), all = top.reduce((s, t) => s + of(t), left), gap_ = of(/[\d.]+(?=\s+s\b)/.exec(await page.locator('.cs-first b').innerText())[0])
  expect(Math.abs(all - gap_) < 0.0015, `the rows ${top.map(of)} and ${left} come to ${all.toFixed(3)}, the gap is ${gap_}`)
  step('the rows of a corner that is chosen')
  const row = await list.locator('li li').first().evaluate((e) => ({ is: e.querySelector('.cs-row').getBoundingClientRect().width / e.parentElement.getBoundingClientRect().width, words: getComputedStyle(e).display }))
  expect(row.is > 0.95, `a row of C2 has ${Math.round(100 * row.is)} % of the list`)
  step('one figure for one part')
  await go('?social-as=apex_otter#/compare/s156/s1?p=c8')
  await list.getByRole('button', { name: /^C8 – line|^C8 to line/ }).waitFor()
  const inList = of(await list.getByRole('button', { name: /^C8 to line/ }).locator('.ls-ms').innerText())
  await page.goto('about:blank')
  await go('?social-as=apex_otter#/compare/s156/s1')
  await list.locator('li').first().waitFor()
  if (as) await on('radio', 'Corners').click()
  const then = page.locator('.cs-card', { hasText: 'C8' }).locator('.cs-then')
  await then.waitFor()
  expect(of(await then.innerText()) === inList, `C8 to the line is ${await then.innerText()} on its card and ${inList} in the list`)
  step('the title')
  const gap = Math.abs(of(/[\d.]+(?=\s+s\b)/.exec(await page.locator('.cs-first b').innerText())[0]))
  await on('button', 'Post comparison').click()
  const title = await page.getByLabel('Title').inputValue()
  expect(!S.test(title) || of(title) <= gap + 0.005, `"${title}" over a gap of ${gap}`)
  const chips = await page.getByRole('group', { name: 'Where the time goes' }).getByRole('button').allInnerTexts()
  expect(!chips.some((t) => /C8/.test(t)) && new Set(chips.map((t) => /C\d/.exec(t)[0])).size === chips.length, `places to write about: ${chips}`)
  return title
} }]))
