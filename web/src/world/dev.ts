// A page for looking at the sample world (dev-world.html, under `vite`): pictures by track, camera and shape, and faces.
import { middleOf, makeWorld } from '../social/synthetic'
import { faceFor } from './face'
import { Film, type Cam, type Lap } from './film'
import { Stage } from './stage'

const w = makeWorld(), c = new OffscreenCanvas(16, 16)
let stage: Stage | null = null
Object.assign(window, {
  world: w,
  async shot(postId: string, cam: Cam, W: number, H: number, corner = 0, dice = 5, before = 0): Promise<string> {
    const p = w.posts.find((q) => q.id === postId)!, t0 = performance.now()
    stage ??= new Stage(c)
    const t1 = performance.now(), f = new Film(stage, { ...p.trace, trackId: p.track.id, trackName: p.track.name, conditions: p.conditions, seed: p.author.avatarSeed, middle: middleOf(p.track.id)! }), t2 = performance.now()
    const at = corner < 0 ? 0.012 : f.corners()[corner % f.corners().length]!
    f.draw(f.timeAt(at) - before, W, H, cam, { dice })
    const b = await c.convertToBlob({ type: 'image/jpeg', quality: 0.84 })
    console.log(postId, p.track.id, p.conditions, cam, `stage ${(t1 - t0).toFixed()} film ${(t2 - t1).toFixed()} draw ${(performance.now() - t2).toFixed()} ms, ${(b.size / 1024).toFixed()} KB`, stage.plain)
    return URL.createObjectURL(b)
  },
  faceFor,
})

// The demo's film (scripts/make_demo_video.py asks, through demo_frames.mjs): one lap, drawn frame by frame.
let demo: Film | null = null
Object.assign(window, {
  demoLap(lap: Lap): void { stage ??= new Stage(c); demo = new Film(stage, lap) },
  async demoFrame(t: number, W: number, H: number, still: boolean): Promise<string> {
    demo!.draw(t, W, H, 'onboard', still ? { shutter: 0 } : {})
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())
    let s = ''
    for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768))
    return btoa(s)
  },
})
