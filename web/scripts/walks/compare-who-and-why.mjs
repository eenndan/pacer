// Whose figure it is, and what to do about it (SRV-104): two drivers at one corner are told apart, what was done with the brakes comes before the speed it cost, a lap whose bar in the chart is no brake
// point says what it is, and the track has its name. Loaded by ../smoke.mjs.

import { expect, PHONE } from '../smoke-kit.mjs'

export default Object.fromEntries([['compare-who-and-why'], ['compare-who-and-why-phone', PHONE]].map(([name, as]) => [name, { as, walk: async ({ page, go, on, step }) => {
  const tip = page.locator('.ti'), one = (s) => s.replace(/\s+/g, ' ')
  step('what to do comes first')
  await go('?social-as=apex_otter#/compare/s156/s1?p=c2')
  await page.locator('.cs-loss li').first().waitFor()
  const says = one(await tip.locator('p').first().innerText()), row = page.getByRole('button', { name: /^C2: 0\.35 s lost/ })
  expect(/^Be done with the brakes ~11 m sooner/.test(says), `to try: "${says}"`)
  expect(/On the brakes ~11 m longer/.test(await row.innerText()), `the row says ${one(await row.innerText())}`)
  expect(/Mika Marrow is done with the brakes ~11 m sooner/.test(one(await page.locator('.cs-say').innerText())), 'the headline has the speed alone')
  if (!as) expect(/Done with the brakes\s*~17 m\s*~\d m/.test(one(await page.getByRole('region', { name: 'C2 in figures' }).innerText())), 'the table has nothing of what is to be tried')
  step('where')
  await page.locator('.cs-head').getByRole('link', { name: 'Quillmere Park' }).waitFor()
  step('a bar that is no brake point')
  await page.goto('about:blank')
  await go('?social-as=apex_otter#/compare/s156/s1?p=c8')
  await page.locator('.cs-loss li').first().waitFor()
  if (as) {
    const line = one(await page.locator('.wy').innerText())
    expect(/Brakes ~35/.test(line), `under the films: ${line}`)
    await on('radio', 'Corners').click()
  }
  const brakes = one(await page.getByRole('region', { name: as ? 'C8 in full' : 'C8 in figures' }).getByRole('row', { name: /^Brakes before the apex/ }).innerText())
  expect(/brief, ~3\d m/.test(brakes) && /~35 m/.test(brakes), `the card says ${brakes}`)
  step('two drivers at one corner')
  await page.goto('about:blank')
  await go('?social-as=apex_otter#/compare/s156/s50/s1?p=c2&f=1')
  await page.locator('.cs-loss li').first().waitFor()
  expect(/^3 You, as Mika Marrow does/.test(one(await tip.locator('header > span').first().innerText())), `whose advice: ${one(await tip.locator('header').innerText())}`)
  if (as) expect(one(await page.locator('.wy-n').innerText()) === 'C2' && await page.locator('.wy > .cs-dot').innerText() === '2', `whose loss: ${one(await page.locator('.wy').innerText())}`)
  return says
} }]))
