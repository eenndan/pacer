// What my lap of another recording is called beside one driven at `at` (WEB-315): the second session of a day is no other day. Pure.
const day = (ms: number): string => new Date(ms).toDateString()
export const otherSays = (then: number, at: number): { title: string; before: string } =>
  (day(then) === day(at) ? { title: 'Another session', before: 'An earlier session' } : { title: 'Another day', before: 'An earlier day' })
