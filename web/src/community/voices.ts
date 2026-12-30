// How the sample drivers talk of a comparison: its figures in four voices. A file of its own, brought where one of them speaks.
import { type Facts, s2, why } from './facts'
import { dice } from './scenes'

export type Voice = 'coach' | 'rival' | 'newcomer' | 'joker'
/** How a sample driver talks: always the same one. */
export const voiceOf = (userId: string): Voice => (({ 's-10': 'coach', 's-2': 'rival', 's-5': 'rival', 's-6': 'joker', 's-11': 'joker', 's-9': 'newcomer', 's-7': 'newcomer' }) as Record<string, Voice>)[userId] ?? dice(userId).pick(['coach', 'rival', 'newcomer', 'joker'] as const)
/** One remark about a comparison. `n`: another one of the same voice. */
export function say(voice: Voice, f: Facts, n = 0): string {
  const top = f.lost[0], c = top ? `C${top.n}` : '', y = top ? why(top).replace(/^(?!brakes)(?=.)/, 'is ') : '', t = top ? s2(top.dMs) : s2(f.dS * 1000), slow = f.a.author.name.split(' ')[0]!, quick = f.b.author.name.split(' ')[0]!
  if (f.level) return { coach: 'These two are level. Look at the line, not at the clock.', rival: 'Nothing between us. Again?', newcomer: 'They look the same to me. Which one would you copy?', joker: 'Call it a draw and get the kettle on.' }[voice]
  if (!top && f.dS > 0 && f.compared.run) return { coach: `Look at ${f.compared.run.name}: ${s2(f.compared.run.ms)} goes there.`, rival: `${s2(f.compared.run.ms)} in ${f.compared.run.name}. Nice.`, newcomer: `Is it one long thing, ${f.compared.run.name}?`, joker: `A little here, a little there: ${s2(f.compared.run.ms)} in ${f.compared.run.name}.` }[voice]
  if (!top) return { coach: `${f.compared.rest}: no one corner to start with.`, rival: `${t} and not one corner to blame. Nice.`, newcomer: 'Where would you start with this one?', joker: `${t}, and no corner owns up to it.` }[voice]
  const all: Record<Voice, string[]> = {
    coach: [`Start with ${c}: ${t} is there.${y ? ` ${slow} ${y}.` : ''}`, `I would leave the rest alone and only work on ${c}.`],
    rival: [`${t} in ${c} alone. I'll take that.`, `${quick} owns ${c}. For now.`],
    newcomer: [`How do you find ${t} in one corner?${y ? ` I see that ${slow} ${y}, but why?` : ''}`, `Is ${c} the one after the straight? I lose time there too.`],
    joker: [`${c}: where ${t} goes to retire.`, `I also brake for ${c}. Sometimes twice.`],
  }
  return all[voice][n % all[voice].length]!
}
