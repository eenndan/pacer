// What of the film library (mediabunny) nothing here can reach is not in the page (SRV-100): Rollup leaves out what nobody names, but not a case of a switch, nor a method nobody calls. Each is named here by what it is
// called there, and found in the parsed file, not by its text: one that a later version has not stops the build, and somebody looks again.
//   Tags and covers: a film's title, artist and picture are asked for by nobody, and none is written.
//   Encrypted films: opening one needs a key, which nothing here has. It is refused as it was, in fewer words.
//   Subtitles: none is written.
const LEFT_OUT = 'left out of this build (scripts/trim-plugin.mjs)', NO = `{ throw new Error('${LEFT_OUT}') }`, LOCKED = `{ throw new Error('This film is encrypted.') }`
const CASES = { 'isobmff/isobmff-demuxer.js': ['ilst', 'udta', 'meta', 'keys', 'senc', 'saiz', 'saio', 'tenc', 'pssh'] }
const BODIES = {
  'isobmff/isobmff-demuxer.js': { decryptSample: LOCKED, getDefaultSampleEncryption: LOCKED, resolveEncryptionAuxInfo: LOCKED, 'IsobmffDemuxer.copyMetadataFromInitInput': NO },
  'isobmff/isobmff-boxes.js': { udta: '{ return null }', subtitleSampleDescription: NO },
  'isobmff/isobmff-muxer.js': { 'IsobmffMuxer.getSubtitleTrackData': NO, 'IsobmffMuxer.addSubtitleCue': NO, 'IsobmffMuxer.processWebVTTCues': NO },
  'input-track.js': { 'InputVideoTrack.computeFrameRateMetrics': NO },
  'output.js': { 'Output.addSubtitleTrack': NO, 'Output.setMetadataTags': NO },
  'input.js': { 'Input.getMetadataTags': NO },
}
/** `code` without them. `parse` gives its tree. */
export function trim(code, file, parse, cases = CASES[file] ?? [], bodies = BODIES[file] ?? {}) {
  const open = new Set([...cases, ...Object.keys(bodies)]), cuts = []
  if (!open.size) return code
  const walk = (n, cls) => {
    if (Array.isArray(n)) { for (const x of n) walk(x, cls); return }
    if (!n || typeof n !== 'object') return
    if (n.gone) return
    if (n.type === 'ClassDeclaration') cls = n.id.name
    if (n.type === 'SwitchStatement') n.cases.forEach((c, i) => {
      const of = c.test?.value
      if (!cases.includes(of) || !c.consequent.length) return
      // One that shares its lines with the case before it, or runs on into the next, is not cut out by itself.
      if (i && !n.cases[i - 1].consequent.length || c.consequent.at(-1).type !== 'BreakStatement') throw new Error(`trim-plugin: ${file}: the case "${of}" does not stand by itself`)
      cuts.push([c.start, c.end, '']); open.delete(of); c.gone = true   // and with it what is in it
    })
    const name = n.type === 'MethodDefinition' ? `${cls}.${n.key.name}` : n.type === 'VariableDeclarator' && /Function/.test(n.init?.type) ? n.id.name : ''
    if (Object.hasOwn(bodies, name)) { const b = (n.value ?? n.init).body; cuts.push([b.start, b.end, bodies[name]]); open.delete(name); return }
    for (const k in n) walk(n[k], cls)
  }
  walk(parse(code).body, '')
  if (open.size) throw new Error(`trim-plugin: ${file} has no longer: ${[...open].join(', ')}`)
  return cuts.sort((a, b) => b[0] - a[0]).reduce((c, [from, to, put]) => c.slice(0, from) + put + c.slice(to), code)
}
export const trimPlugin = () => ({ name: 'pacer-trim', apply: 'build', transform(code, id) {
  const file = /\/mediabunny\/dist\/modules\/src\/(.+\.js)$/.exec(id)?.[1]
  return file && (CASES[file] || BODIES[file]) ? { code: trim(code, file, (c) => this.parse(c)), map: null } : undefined
} })
