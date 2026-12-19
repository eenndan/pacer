// Static server with COOP/COEP (for measureUserAgentSpecificMemory) and a write-once upload sink
// used only to pull the OPFS output out for ffprobe. OUTDIR must be a fresh mktemp -d dir.
import http from 'node:http';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
const root = new URL('./dist/', import.meta.url).pathname;
const outdir = process.env.OUTDIR;
const types = { '.html': 'text/html', '.js': 'text/javascript' };
export function serve(port = 0) {
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    if (req.method === 'POST' && u.pathname === '/upload') {
      const name = basename(u.searchParams.get('name') || '');
      const p = join(outdir, name);
      if (!outdir || !name.endsWith('.mp4') || existsSync(p)) { res.writeHead(409); return res.end(); }
      req.pipe(createWriteStream(p, { flags: 'wx' })).on('finish', () => { res.writeHead(201); res.end(); });
      return;
    }
    const f = join(root, u.pathname === '/' ? 'index.html' : basename(u.pathname));
    if (!existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[extname(f)] || 'application/octet-stream' });
    createReadStream(f).pipe(res);
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r(srv)));
}
