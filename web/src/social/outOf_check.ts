// Why a lap is not in a challenge (outOf.ts): npm run check -- outof
import { layoutOf, missed, whyNot, whyText, type Own } from './outOf'

let bad = 0
const same = (what: string, is: unknown, want: unknown) => { const [a, b] = [JSON.stringify(is), JSON.stringify(want)]; if (a !== b) { bad++; console.log(`FAIL ${what}: ${a}, not ${b}`) } else console.log(`ok   ${what}`) }
const c = { track: { id: 't', name: 'Cinder Loop' }, vehicleClass: 'Rental', startsAt: 100, endsAt: 200 } as Parameters<typeof whyNot>[0]
const lap = (o: Partial<Own> = {}): Own => ({ id: 'l', lapTimeS: 43, trackId: 't', track: 'Cinder Loop', vehicleClass: 'Rental', conditions: 'Dry', visibility: 'public', createdAt: 150, openAt: 150, ...o })
same('one that counts', whyNot(c, lap()), [])
same('another layout', whyNot(c, lap({ trackId: 'u', track: 'Cinder Loop long' })), ['track'])
same('another place altogether is no news', whyNot(c, lap({ trackId: 'u', track: 'Quillmere' })), [])
same('a name that only begins alike is another place', layoutOf('Cinder Looping', 'Cinder Loop'), false)
same('for followers alone', whyNot(c, lap({ visibility: 'followers', openAt: null })), ['seen'])
same('two things at once', whyNot(c, lap({ visibility: 'private', vehicleClass: 'Senior' })), ['class', 'seen'])
same('before it began; on its first moment', [whyNot(c, lap({ createdAt: 99, openAt: 99 })), whyNot(c, lap({ createdAt: 100, openAt: 100 }))], [['early'], []])
same('at its end; opened after it', [whyNot(c, lap({ createdAt: 200, openAt: 200 })), whyNot(c, lap({ openAt: 200 }))], [['late'], ['late']])
same('dry or wet, where it asks', [whyNot({ ...c, conditions: 'Wet' }, lap()), whyNot(c, lap({ conditions: 'Wet' }))], [['conditions'], []])
same('put into its class after the end; changed since, and never of it', [whyNot(c, lap({ classThen: 'Senior' })), whyNot(c, lap({ vehicleClass: 'Senior', classThen: 'Junior' }))], [['changed'], ['class']])
same('a slower one than what counts says nothing', missed(c, [lap({ visibility: 'private' })], 42.9), [])
same('the quickest of each kind', missed(c, [lap({ id: 'a', lapTimeS: 42, visibility: 'private' }), lap({ id: 'b', lapTimeS: 41, visibility: 'private' }), lap({ id: 'c', createdAt: 1, openAt: 1 })]).map((m) => m.id), ['b', 'c'])
const m = missed(c, [lap({ visibility: 'followers', openAt: null })])[0]!
same('what is to be done, while it can be', [whyText(m, true), whyText(m, false)], ['only your followers see it. Let everybody see it before the end, and it counts.', 'only your followers see it.'])
process.exit(bad ? 1 : 0)
