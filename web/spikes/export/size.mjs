// gz size each library adds, tree-shaken to the imports the export path uses
import * as esbuild from 'esbuild';
import { gzipSync } from 'node:zlib';
const entries = {
  'mediabunny mux only': `import {Output,Mp4OutputFormat,StreamTarget,EncodedVideoPacketSource,EncodedAudioPacketSource,EncodedPacket} from 'mediabunny'; globalThis.x=[Output,Mp4OutputFormat,StreamTarget,EncodedVideoPacketSource,EncodedAudioPacketSource,EncodedPacket];`,
  'mediabunny demux (MP4/MOV) only': `import {Input,BlobSource,MP4,QTFF,EncodedPacketSink} from 'mediabunny'; globalThis.x=[Input,BlobSource,MP4,QTFF,EncodedPacketSink];`,
  'mediabunny demux+mux': `import {Input,BlobSource,MP4,QTFF,EncodedPacketSink,Output,Mp4OutputFormat,StreamTarget,EncodedVideoPacketSource,EncodedAudioPacketSource,EncodedPacket} from 'mediabunny'; globalThis.x=[Input,BlobSource,MP4,QTFF,EncodedPacketSink,Output,Mp4OutputFormat,StreamTarget,EncodedVideoPacketSource,EncodedAudioPacketSource,EncodedPacket];`,
  'mp4-muxer': `import {Muxer,StreamTarget} from 'mp4-muxer'; globalThis.x=[Muxer,StreamTarget];`,
  'mp4box (demux, for mp4-muxer path)': `import {createFile} from 'mp4box'; globalThis.x=createFile;`,
};
for (const [name, contents] of Object.entries(entries)) {
  const r = await esbuild.build({ stdin: { contents, resolveDir: '.' }, bundle: true, minify: true, format: 'esm', write: false, target: 'chrome120' });
  const b = r.outputFiles[0].contents;
  console.log(`${name}: ${(b.length / 1024).toFixed(1)} KiB min, ${(gzipSync(b, { level: 9 }).length / 1024).toFixed(1)} KiB gz`);
}
