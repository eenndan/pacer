// Four public collections of the sample drivers, each picked out of the laps by a rule its title says, so that it is true.
import { boards, dice, lapsBy, type Moment, type Scene } from '../scenes'

export interface SampleSet { title: string; about: string; items: string[] }
export const collectionsScene: Scene<SampleSet> = (w) => {
  // The quickest are whoever is the quickest now: a record that fell is out.
  const quickest = [...boards(lapsBy(w, Infinity)).values()], tracks = [...new Map(w.laps.map((p) => [p.track.id, p.track])).values()].slice(0, 2), wet = w.laps.filter((p) => p.conditions !== 'Dry')
  const sets: SampleSet[] = [
    ...tracks.map((t) => ({ title: `${t.name}: one of each class`, about: 'The quickest in every class. Watch them in a row.', items: quickest.flatMap((row) => (row[0]?.track.id === t.id ? [row[0].id] : [])) })),
    { title: 'Not dry', about: 'Damp and wet laps, to look for the other line.', items: wet.slice(0, 8).map((p) => p.id) },
    { title: 'Junior records', about: 'Who holds what, track by track.', items: quickest.flatMap((row) => (row[0]?.vehicleClass === 'Junior' ? [row[0].id] : [])) },
  ]
  return sets.filter((s) => s.items.length > 1).map((it, i): Moment<SampleSet> => ({ id: `co-${i + 1}`, by: dice(`set ${i}`).pick(w.people).id, at: w.laps[0]!.createdAt - i * 864e5, it }))
}
