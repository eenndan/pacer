// Which of scripts/try/ go by themselves, and which on what machine (SRV-94): try.mjs runs them by it, web/scripts/what_check.mjs holds .github/workflows/web.yml to it.
// These hold the whole store against the page's own functions, or one reader's against another's, so nobody may add to it meanwhile, or (places) add to it all the time, or (level) take away laps that others found, or (short) make every lap there short, or (marked) need a figure nobody has worked out yet, or (day) say how long an answer took, which beside twenty others is how long those take, or (health) measure how large all of it is, where front lays in 6 MB beside it and 4 are let pass, or (settled) see that a board still waits for the clean-up, which others call, or (lines) go by the laps on Explore, where laps.mjs shares one whose numbers do not get shorter, or (strangers) clear what everybody was counted for codes, or (wellknown) lay in a thousand laps, 6 MB: by themselves, first.
const ALONE = /^(feeds|shut|boards|pages|lately|tracks|places|light|known|level|short|day|order|marked|strangers|sifted|wellknown|health|settled|lines)\.mjs$/
/** Part `part` of `parts`: of those that go alone and of the others each every so-manieth, so that each has some of both. Every file is in exactly one part. */
export function deal(files, part = 1, parts = 1) {
  const mine = (all) => all.filter((_, i) => i % parts === part - 1)
  return { alone: mine(files.filter((f) => ALONE.test(f))), beside: mine(files.filter((f) => !ALONE.test(f))) }
}
