// node summarize.mjs results/*.json → markdown tables
import fs from 'node:fs';
const rows = process.argv.slice(2).flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const hist = (h) => (h ? Object.entries(h).map(([k, v]) => `${k}:${v}`).join(' ') : '–');
const sk = (s) => (!s ? '–' : s.unsupported ? 'n/a' : s.error ? 'ERR' : s.n ? `${s.medianMs}/${s.p95Ms} (land ${s.firstFramePixelOffset.min}..${s.firstFramePixelOffset.max})` : `fail ${s.fails?.length}`);
console.log('| browser | clip | canPlay / decodingInfo(sup,smooth,pe) / VideoDecoder | loaded | plain seek ms med/p95 | key-snapped ms | fastSeek ms | sync err frames (mediaTime) | currentTime err | dropped/total | rAF Hz |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  const p = r.probe || {}, d = p.decodingInfo || {};
  const cpt = p.canPlayType ? Object.values(p.canPlayType)[0] : '?';
  const di = typeof d === 'string' ? d : `${d.supported ? 'Y' : 'N'},${d.smooth ? 'Y' : 'N'},${d.powerEfficient ? 'Y' : 'N'}`;
  const vd = typeof p.isConfigSupported === 'object' ? Object.values(p.isConfigSupported).map((x) => (x === true ? 'Y' : 'N')).join('') : p.isConfigSupported;
  const s = r.sync || {};
  console.log(`| ${r.browser} | ${r.clip} | ${cpt || '""'} / ${di} / ${vd} | ${r.info?.videoLoaded ?? r.info?.error ?? r.error} | ${sk(r.seekPlain)} | ${sk(r.seekKey)} | ${sk(r.seekFast)} | ${s.error ? 'ERR' : hist(s.errMediaTimeFrames)} | ${hist(s.errCurrentTimeFrames)} | ${s.quality ? `${s.quality.dropped}/${s.quality.total}` : '–'} | ${s.rafHz ?? '–'} |`);
}
console.log('\n| browser | clip | step | x real-time | wall s | first chunk ms | peak JS heap MB | out MB | error |');
console.log('|---|---|---|---|---|---|---|---|---|');
for (const r of rows) for (const [k, v] of Object.entries(r)) if (/^(proxy|convert)/.test(k) && k !== 'proxyPlayback')
  console.log(`| ${r.browser} | ${r.clip} | ${k}${v.scale ? ` (${v.scale}, ${v.encHw})` : ''} | ${v.xRealtime ?? '–'} | ${v.wallS ?? '–'} | ${v.firstChunkMs ?? '–'} | ${v.peakHeapMB ?? '–'} | ${v.outMB ?? '–'} | ${v.error ?? (v.invalid ? JSON.stringify(v.invalid) : '')} |`);
for (const r of rows) if (r.proxyPlayback) console.log(`\nproxy playback (${r.clip}): ${JSON.stringify(r.proxyPlayback)}`);
