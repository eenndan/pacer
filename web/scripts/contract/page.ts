// The page social-contract.mjs drives (WEB-110): one case of suite.ts against one target, in a fresh browser profile.

import { lostOf } from './backup'
import { METHODS, bestIs, cases } from './suite'
import { targets } from './targets'

const contract = {
  targets: Object.keys(targets),
  cases: Object.keys(cases),
  methods: Object.keys(METHODS),
  async run(target: string, name: string): Promise<{ said: string; called: string[] }> {
    const called = new Set<string>()
    bestIs(!!targets[target]!.bestBySight)
    const t = targets[target]!, said = await cases[name]!(t, called)
    // Whatever the case left in this browser's store, a backup keeps, or backup.ts says why not (WEB-164).
    const lost = t.own && t.records && !/^SKIP/.test(said) ? lostOf(await t.records()) : []
    if (lost.length) throw new Error(`a restore would lose ${lost.slice(0, 5).join('; ')}`)
    return { said, called: [...called] }
  },
}
declare global { interface Window { contract: typeof contract } }
window.contract = contract
