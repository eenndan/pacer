// WEB-172: "Save as track…" (StudioWindow._save_as_track): the start/finish line and the sector lines of the open recording under a name, by which
// later recordings at that place are timed. This recording is of that track from then on. Fetched at the press.

import type { Session } from '../contracts'
import { NAME_MAX, NoTrack, saveCircuit, tidyName } from '../store/tracks'
import { homeOf, refsOf, saveEarth, saveTrack } from '../store/sessions'
import { form } from './dialog'
import { adopt, placeOf, say } from './Sectors'
import { store } from './store'

export async function saveAsTrack(s: Session, from: HTMLElement, /** WEB-289: asked by itself, once the start line is said to be right. */ asked = false): Promise<void> {
  const { files } = store.get(), where = placeOf(s)
  where.catch(() => {})
  await form(from, asked ? 'What is this track called?' : 'Save as track', `${s.track.provisional ? '<p class="note">This recording\'s start/finish line was auto-fitted, not confirmed by you. Saving it makes it the trusted line for every future recording at this location — check it on the map first if you\'re unsure.</p>' : ''}` +
    `<label class="full">Track name<input name="name" maxlength="${NAME_MAX}" autocomplete="off" required></label><p class="note">${asked ? 'Next time here Pacer knows the line. ' : ''}Kept in this browser only.</p>`, 'Save', (d) => {
    const i = d.querySelector('input')!
    i.value = s.track.name ?? ''
    i.select()
  }, async (d) => {
    const name = tidyName(d.querySelector('input')!.value)
    if (!name) return 'A track name cannot be blank.'
    if (store.get().session !== s) return 'Another recording was opened meanwhile.'
    let did: string
    try {
      did = await saveCircuit({ name, ...await where }, (all) => homeOf(all, s.key, refsOf(files)))
    } catch (e) {
      if (e instanceof NoTrack) return e.message
      console.error(e)
      return "That wasn't kept: this browser's store refused it. Try again."
    }
    const was = await import('./keepNext').then((m) => m.nameOf(s)).catch(() => '')
    adopt(s, name, () => {
      if (was) void import('./keepNext').then((m) => m.renamed(s, was)).catch((e) => console.warn('[track] what was kept for the next session has its old name:', e))
      say(`${did === 'replaced' ? 'Replaced' : 'Saved'} track “${name}” — future recordings here are timed by it.`)
      void saveTrack(s, files).then(async (rec) => {
        await where.then(({ start, sectors = [] }) => saveEarth(s, files, { start, sure: 1, sectors })).catch((e) => console.warn('[track] not kept for the whole recording:', e))
        if (!rec) return
        const pb = await (await import('../store/pbs')).updatePb(s, rec.id, rec.date)
        if (store.get().session === s) store.set({ pb })
      }).catch((e) => console.warn('[track] the recording was not kept:', e))
    })
    return ''
  }, asked ? 'Not now' : undefined)
}
