// A synthetic telemetry channel and an overlay whose drawing cost is comparable to the desktop
// export (studio/export_video.py: readout text, lap strip/delta, track map with a moving dot,
// g-meter dial). Values are looked up by frame time from typed arrays, never computed per frame.
const HZ = 25;

export function makeTelemetry(seconds) {
  const n = Math.ceil(seconds * HZ) + 2;
  const x = new Float32Array(n), y = new Float32Array(n), v = new Float32Array(n);
  const d = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n);
  const lap = 52.3; // seconds per synthetic lap
  for (let i = 0; i < n; i++) {
    const t = i / HZ, a = (t / lap) * 2 * Math.PI;
    const r = 1 + 0.25 * Math.sin(3 * a) + 0.1 * Math.cos(5 * a);
    x[i] = r * Math.cos(a); y[i] = 0.6 * r * Math.sin(a);
    v[i] = 18 + 9 * Math.sin(3 * a + 1) + 2 * Math.sin(11 * a);
    d[i] = 0.8 * Math.sin(t / 9);
    gx[i] = 1.2 * Math.sin(3 * a); gy[i] = 0.8 * Math.cos(3 * a + 0.3);
  }
  // one lap of the polyline for the mini-map
  const m = Math.ceil(lap * HZ);
  const path = new Float32Array(m * 2);
  for (let i = 0; i < m; i++) { path[2 * i] = x[i]; path[2 * i + 1] = y[i]; }
  return { x, y, v, d, gx, gy, lap, path };
}

const at = (arr, t) => {
  const f = t * HZ, i = Math.max(0, Math.min(arr.length - 2, Math.floor(f))), u = f - i;
  return arr[i] * (1 - u) + arr[i + 1] * u;
};
const fmtLap = (s) => {
  const m = Math.floor(s / 60), r = s - 60 * m;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(3)}`;
};

export function makeOverlay(ctx, W, H, T) {
  const u = H / 1080;
  const mapS = 360 * u, mapX = W - mapS - 40 * u, mapY = 40 * u;
  const toMap = (px, py) => [mapX + mapS / 2 + px * mapS * 0.38, mapY + mapS / 2 - py * mapS * 0.6];
  const track = new Path2D();
  for (let i = 0; i < T.path.length / 2; i++) {
    const [a, b] = toMap(T.path[2 * i], T.path[2 * i + 1]);
    if (i === 0) track.moveTo(a, b); else track.lineTo(a, b);
  }
  track.closePath();
  const font = (px, w = 700) => `${w} ${Math.round(px * u)}px -apple-system, Helvetica, Arial, sans-serif`;
  return (lapT, srcT) => {
    const tt = srcT;
    ctx.save();
    // lap timer (top-left)
    ctx.fillStyle = 'rgba(10,12,16,0.62)';
    ctx.fillRect(40 * u, 40 * u, 420 * u, 150 * u);
    ctx.fillStyle = '#9aa4b2'; ctx.font = font(26, 600); ctx.textBaseline = 'top';
    ctx.fillText('LAP 3   BEST 0:51.874', 60 * u, 56 * u);
    ctx.fillStyle = '#ffffff'; ctx.font = font(76);
    ctx.fillText(fmtLap(lapT % T.lap), 60 * u, 92 * u);
    // speed (bottom-left)
    const v = at(T.v, tt) * 3.6;
    ctx.fillStyle = 'rgba(10,12,16,0.62)';
    ctx.fillRect(40 * u, H - 210 * u, 330 * u, 170 * u);
    ctx.fillStyle = '#ffffff'; ctx.font = font(110); ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(Math.round(v)), 60 * u, H - 80 * u);
    ctx.fillStyle = '#9aa4b2'; ctx.font = font(30, 600);
    ctx.fillText('km/h', 250 * u, H - 80 * u);
    // mini-map (top-right): track polyline with outline + moving dot
    ctx.fillStyle = 'rgba(10,12,16,0.5)';
    ctx.fillRect(mapX, mapY, mapS, mapS);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 9 * u; ctx.stroke(track);
    ctx.strokeStyle = '#e8eef6'; ctx.lineWidth = 4 * u; ctx.stroke(track);
    const [dx, dy] = toMap(at(T.x, tt), at(T.y, tt));
    ctx.beginPath(); ctx.arc(dx, dy, 11 * u, 0, 2 * Math.PI);
    ctx.fillStyle = '#ff3b30'; ctx.fill();
    ctx.lineWidth = 3 * u; ctx.strokeStyle = '#fff'; ctx.stroke();
    // delta bar (bottom-centre)
    const d = at(T.d, tt), bw = 640 * u, bx = (W - bw) / 2, by = H - 110 * u, bh = 46 * u;
    ctx.fillStyle = 'rgba(10,12,16,0.62)'; ctx.fillRect(bx - 10 * u, by - 50 * u, bw + 20 * u, bh + 60 * u);
    const frac = Math.max(-1, Math.min(1, d / 1.0));
    ctx.fillStyle = d > 0 ? '#ff453a' : '#30d158';
    ctx.fillRect(bx + bw / 2, by, frac * bw / 2, bh);
    ctx.fillStyle = '#fff'; ctx.fillRect(bx + bw / 2 - 1.5 * u, by - 6 * u, 3 * u, bh + 12 * u);
    ctx.font = font(40); ctx.textAlign = 'center';
    ctx.fillText(`${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}`, W / 2, by - 8 * u);
    ctx.textAlign = 'left';
    // g-meter (bottom-right)
    const gc = [W - 140 * u, H - 140 * u], gr = 100 * u;
    ctx.fillStyle = 'rgba(10,12,16,0.55)';
    ctx.beginPath(); ctx.arc(gc[0], gc[1], gr, 0, 2 * Math.PI); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2 * u;
    for (const k of [0.33, 0.66, 1]) { ctx.beginPath(); ctx.arc(gc[0], gc[1], gr * k, 0, 2 * Math.PI); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(gc[0] + at(T.gx, tt) / 1.5 * gr, gc[1] - at(T.gy, tt) / 1.5 * gr, 9 * u, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffd60a'; ctx.fill();
    ctx.restore();
  };
}
