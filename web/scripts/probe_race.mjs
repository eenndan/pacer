// Temporary (SRV-94): a page of nothing but near and far layers that change, for the lost wake-up in Chrome's painting. node scripts/probe_race.mjs <seconds> <executable|channel:chrome> [flags...]
import { chromium } from 'playwright'
const [, , SEC = '60', exe = 'channel:chrome', ...flags] = process.argv, wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const HTML = `<style>body{margin:0;height:100vh;overflow:hidden}#s{height:800px;overflow:auto}.a{height:800px;position:relative;will-change:transform;background:repeating-linear-gradient(33deg,#abc 0 7px,#fed 7px 19px)}.a i{position:absolute;width:300px;height:90px;background:radial-gradient(red,blue);border-radius:20px;box-shadow:0 0 20px #000}</style><div id=s></div><script>
const s=document.getElementById('s');for(let i=0;i<6;i++){const d=document.createElement('div');d.className='a';d.innerHTML='<i></i>'.repeat(9);s.append(d)}
const A=[...s.children],r=(n)=>Math.floor(Math.random()*n);window.N=0;window.L=performance.now()
const f=()=>{N++;L=performance.now();for(let k=r(4);k--;){const x=A[r(3)].children[r(9)];x.style.left=r(200)+'px';x.style.top=r(700)+'px'}if(!r(40))s.scrollTop=r(3)*800;const t=performance.now()+Math.random()*2;while(performance.now()<t);requestAnimationFrame(f)}
requestAnimationFrame(f)</script>`
const b = await chromium.launch({ ...(exe.startsWith('channel:') ? { channel: exe.slice(8) } : { executablePath: exe }), args: [...(flags.includes('gl') ? ['--enable-unsafe-swiftshader', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--use-angle=swiftshader'] : ['--disable-gpu', '--disable-software-rasterizer']), ...flags.filter((f) => f.startsWith('--'))] })
let stalls = 0, frames = 0; const end = Date.now() + SEC * 1000
await Promise.all(Array.from({ length: 4 }, async () => { while (Date.now() < end) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), p = await c.newPage(); await p.setContent(HTML); let last = 0
  while (Date.now() < end) { await wait(1000); const a = await Promise.race([p.evaluate(() => [performance.now() - window.L, window.N]), wait(3000).then(() => null)]); if (a) last = a[1]; if (!a || a[0] > 3000) { stalls++; break } }
  frames += last; await Promise.race([c.close(), wait(3000)]) } }))
console.log(JSON.stringify({ browser: b.version(), exe, flags, seconds: +SEC, frames, stalls })); process.exit(0)
