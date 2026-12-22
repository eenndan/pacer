// The page social-contract.mjs drives (WEB-110): one case of suite.ts against one target, in a fresh browser profile.

import { METHODS, cases } from './suite'
import { targets } from './targets'

const contract = {
  targets: Object.keys(targets),
  cases: Object.keys(cases),
  methods: Object.keys(METHODS),
  async run(target: string, name: string): Promise<{ said: string; called: string[] }> {
    const called = new Set<string>()
    const said = await cases[name]!(targets[target]!, called)
    return { said, called: [...called] }
  },
}
declare global { interface Window { contract: typeof contract } }
window.contract = contract
