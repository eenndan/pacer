// The one worker file of all that reads and writes video and sound (WEB-267). Which work it is for says its name. As a worker each, every one of
// them brought a copy of mediabunny, some 75 KB.

const held: MessageEvent[] = []
self.onmessage = (e) => void held.push(e)   // what is asked before the work's own code is there
void (self.name === 'proxy' ? import('../video/proxy.worker') : self.name === 'sound' ? import('../talk/sound.worker') : self.name === 'film' ? import('../video/film.worker') : self.name === 'place' ? import('../compare/filmPlace.worker') : import('./export.worker')).then(
  () => { for (const e of held) self.onmessage!(e) },
  (e) => setTimeout(() => { throw e }))   // out of the promise, or the page is told of no error
