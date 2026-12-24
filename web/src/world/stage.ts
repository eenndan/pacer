// Draws the sample world with WebGL2, in a page or in a worker: shadows from the sun, the wet road's mirror, the lit picture in linear
// light, then what a lens and a shutter make of it. It holds one place and one kart at a time.

import { STRIDE, add, cross, dot, sub, unit, type Mesh, type V3 } from './geo'
import { FRONT, HEAD, REAR, SHOULDER, WHEEL, WHEEL_OUT, WHEEL_UP, WRIST, kartOf, type KartParts } from './kart'
import type { Livery } from './livery'
import type { Look } from './looks'
import { boardsOf, plateOf, type Scene } from './scene'
import { BLUR_FRAG, DEPTH_FRAG, FRAG, POST_FRAG, SKY_FRAG, SKY_VERT, VERT } from './shaders'

export type M4 = Float32Array
const mul = (a: M4, b: M4): M4 => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!; return o }
/** Columns: where x, y and z go, and the origin. */
const frame = (x: V3, y: V3, z: V3, o: V3): M4 => new Float32Array([...x, 0, ...y, 0, ...z, 0, ...o, 1])
const ID = frame([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0])
const lens = (fovY: number, asp: number, near: number, far: number): M4 => { const f = 1 / Math.tan(fovY / 2); return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]) }
function inverse(m: M4): M4 {
  const o = new Float32Array(16), a = Array.from({ length: 4 }, (_, r) => Array.from({ length: 8 }, (_, c) => (c < 4 ? m[c * 4 + r]! : c - 4 === r ? 1 : 0)))
  for (let i = 0; i < 4; i++) {
    let p = i
    for (let r = i + 1; r < 4; r++) if (Math.abs(a[r]![i]!) > Math.abs(a[p]![i]!)) p = r
    ;[a[i], a[p]] = [a[p]!, a[i]!]
    const d = a[i]![i]! || 1e-9
    for (let c = 0; c < 8; c++) a[i]![c]! /= d
    for (let r = 0; r < 4; r++) if (r !== i) { const f = a[r]![i]!; for (let c = 0; c < 8; c++) a[r]![c]! -= f * a[i]![c]! }
  }
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r]![c + 4]!
  return o
}
export const place = (m: M4, p: V3): V3 => [m[0]! * p[0] + m[4]! * p[1] + m[8]! * p[2] + m[12]!, m[1]! * p[0] + m[5]! * p[1] + m[9]! * p[2] + m[13]!, m[2]! * p[0] + m[6]! * p[1] + m[10]! * p[2] + m[14]!]
const by = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k]

/** Where the eye is and what it sees: `x` right, `y` up, `z` back. */
export interface Eye { p: V3; x: V3; y: V3; z: V3; fov: number }
export function eyeAt(p: V3, target: V3, fov: number, roll = 0): Eye {
  const z = unit(sub(p, target)), x = unit(cross([0, 1, 0], z)), y = cross(z, x), c = Math.cos(roll), s = Math.sin(roll)
  return { p, x: add(by(x, c), y, s), y: add(by(y, c), x, -s), z, fov }
}
const viewOf = (e: Eye, asp: number): M4 => mul(lens(e.fov, asp, 0.09, 2600), new Float32Array([e.x[0], e.y[0], e.z[0], 0, e.x[1], e.y[1], e.z[1], 0, e.x[2], e.y[2], e.z[2], 0, -dot(e.x, e.p), -dot(e.y, e.p), -dot(e.z, e.p), 1]))

export interface KartPose { at: V3; /** Rad, + to the left. */ yaw: number; roll: number; pitch: number; /** The front wheels, rad, + to the left; the steering wheel's own. */ steer: number; hand: number; /** Rolled so far, m. */ run: number; lean: number; headYaw: number }
export interface Shot { w: number; h: number; eye: Eye; before: Eye; kart: KartPose; /** Seen from the driver's own head: no head, no chest. */ inside: boolean; time: number; blur: number; /** How much of the place's haze. */ haze: number }

interface Vao { vao: WebGLVertexArrayObject; n: number; count: number }
interface Target { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }
type Program = { p: WebGLProgram; u: Map<string, WebGLUniformLocation> }
const SUN_PX = 2048

export class Stage {
  private gl: WebGL2RenderingContext
  private hdr: boolean
  private lit: Program
  private depth: Program
  private sky: Program
  private soft: Program
  private post: Program
  private none: WebGLVertexArrayObject
  private shadow: { fb: WebGLFramebuffer; tex: WebGLTexture }
  private sizes: { w: number; h: number; ms: WebGLFramebuffer; full: Target & { depth: WebGLTexture }; mirror: Target; bloom: Target[]; drop: () => void } | null = null
  private world: { scene: Scene; look: Look; solid: Vao; wire: Vao; many: Vao[]; atlas: WebGLTexture; drop: () => void } | null = null
  private kart: ({ [K in keyof KartParts]: Vao } & { plate: WebGLTexture; drop: () => void }) | null = null
  /** Less of everything, on a machine that draws without a graphics chip. */
  readonly plain: boolean

  constructor(readonly canvas: OffscreenCanvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }) as WebGL2RenderingContext | null
    if (!gl) throw new Error('no WebGL2')
    this.gl = gl
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    this.plain = /swiftshader|llvmpipe|software/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))
    // All handed over before any is asked after: the driver compiles them side by side.
    const [lit, depth, sky, soft, post] = [[VERT, FRAG], [VERT, DEPTH_FRAG], [SKY_VERT, SKY_FRAG], [SKY_VERT, BLUR_FRAG], [SKY_VERT, POST_FRAG]].map(([v, f]) => {
      const p = gl.createProgram()
      for (const [t, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const s = gl.createShader(t)!; gl.shaderSource(s, src!); gl.compileShader(s); gl.attachShader(p, s) }
      gl.linkProgram(p)
      return p
    }).map((p): Program => {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`world: ${gl.getProgramInfoLog(p)} ${gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s)).join(' ')}`)
      const u = new Map<string, WebGLUniformLocation>(), n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number
      for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i)!.name.replace('[0]', ''); u.set(name, gl.getUniformLocation(p, name)!) }
      return { p, u }
    })
    this.lit = lit!; this.depth = depth!; this.sky = sky!; this.soft = soft!; this.post = post!
    this.none = gl.createVertexArray()
    const tex = gl.createTexture(), fb = gl.createFramebuffer()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SUN_PX, SUN_PX)
    for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0)
    gl.drawBuffers([gl.NONE])
    this.shadow = { fb, tex }
  }

  private upload(m: Mesh, at?: Float32Array): Vao {
    const gl = this.gl, vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, m.v.subarray(0, m.nv * STRIDE), gl.STATIC_DRAW)
    ;([[0, 3, 0], [1, 3, 3], [2, 2, 6], [3, 3, 8], [4, 1, 11]] as const).forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, o * 4) })
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i.subarray(0, m.ni), gl.STATIC_DRAW)
    if (at) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW)
      for (const i of [0, 1]) { gl.enableVertexAttribArray(5 + i); gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, 32, 16 * i); gl.vertexAttribDivisor(5 + i, 1) }
    }
    gl.bindVertexArray(null)
    return { vao, n: m.ni, count: at ? at.length / 8 : 0 }
  }
  private picture(c: OffscreenCanvas): WebGLTexture {
    const gl = this.gl, t = gl.createTexture(), any = gl.getExtension('EXT_texture_filter_anisotropic')
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    if (any) gl.texParameteri(gl.TEXTURE_2D, any.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    return t
  }
  /** Frees all of what was handed over with these. */
  private dropper(vaos: Vao[], tex: WebGLTexture): () => void {
    const gl = this.gl
    return () => {
      for (const v of vaos) {
        gl.bindVertexArray(v.vao)
        const bufs = [...(v.count ? [0, 5] : [0]).map((i) => gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING)), gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING)] as (WebGLBuffer | null)[]
        gl.bindVertexArray(null)
        gl.deleteVertexArray(v.vao)
        for (const b of bufs) gl.deleteBuffer(b)
      }
      gl.deleteTexture(tex)
    }
  }
  setWorld(scene: Scene, look: Look, name: string): void {
    if (this.world?.scene === scene) return
    this.world?.drop()
    const solid = this.upload(scene.solid), wire = this.upload(scene.wire), many = scene.many.map((m) => this.upload(m.mesh, m.at)), atlas = this.picture(boardsOf(name, look))
    this.world = { scene, look, solid, wire, many, atlas, drop: this.dropper([solid, wire, ...many], atlas) }
  }
  setKart(l: Livery): void {
    this.kart?.drop()
    const up = Object.fromEntries(Object.entries(kartOf(l)).map(([k, m]) => [k, this.upload(m as Mesh)])) as { [K in keyof KartParts]: Vao }, plate = this.picture(plateOf(l.number, '#f7f7f4', '#101217'))
    this.kart = { ...up, plate, drop: this.dropper(Object.values(up), plate) }
  }

  private target(w: number, h: number): Target {
    const gl = this.gl, tex = gl.createTexture(), fb = gl.createFramebuffer()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.hdr ? gl.RGBA16F : gl.RGBA8, w, h)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    return { fb, tex, w, h }
  }
  private resize(w: number, h: number) {
    if (this.sizes?.w === w && this.sizes.h === h) return this.sizes
    const gl = this.gl
    this.sizes?.drop()
    this.canvas.width = w
    this.canvas.height = h
    const ms = gl.createFramebuffer(), col = gl.createRenderbuffer(), dep = gl.createRenderbuffer(), samples = this.plain ? 0 : 4
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms)
    for (const [b, as, kind] of [[col, gl.COLOR_ATTACHMENT0, this.hdr ? gl.RGBA16F : gl.RGBA8], [dep, gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24]] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, b)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, kind, w, h)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, as, gl.RENDERBUFFER, b)
    }
    const withDepth = (t: Target) => {
      const depth = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, depth)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, t.w, t.h)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0)
      return { ...t, depth }
    }
    const part = (k: number) => [Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k))] as const
    const full = withDepth(this.target(w, h)), mirror = withDepth(this.target(...part(2))), bloom = [4, 8, 16, 32].map((k) => this.target(...part(k)))
    return (this.sizes = { w, h, ms, full, mirror, bloom, drop: () => { for (const t of [full, mirror, ...bloom]) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex) } gl.deleteTexture(full.depth); gl.deleteTexture(mirror.depth); gl.deleteFramebuffer(ms); gl.deleteRenderbuffer(col); gl.deleteRenderbuffer(dep) } })
  }

  private use(p: Program, v: Record<string, number | readonly number[] | M4>): void {
    const gl = this.gl
    gl.useProgram(p.p)
    for (const [k, x] of Object.entries(v)) {
      const u = p.u.get(k)
      if (!u) continue
      if (typeof x === 'number') gl.uniform1f(u, x)
      else if (x.length === 16) gl.uniformMatrix4fv(u, false, x as M4)
      else if (x.length === 2) gl.uniform2fv(u, x)
      else if (x.length === 3) gl.uniform3fv(u, x)
      else gl.uniform4fv(u, x)
    }
  }
  private tex(p: Program, name: string, slot: number, t: WebGLTexture): void {
    const gl = this.gl, u = p.u.get(name)
    gl.activeTexture(gl.TEXTURE0 + slot)
    gl.bindTexture(gl.TEXTURE_2D, t)
    if (u) gl.uniform1i(u, slot)
  }
  private put(p: Program, v: Vao, m: M4): void {
    const gl = this.gl
    gl.uniformMatrix4fv(p.u.get('uModel')!, false, m)
    gl.bindVertexArray(v.vao)
    if (v.count) return void gl.drawElementsInstanced(gl.TRIANGLES, v.n, gl.UNSIGNED_INT, 0, v.count)
    gl.vertexAttrib4f(5, 0, 0, 0, 0)
    gl.vertexAttrib4f(6, 1, 1, 1, 1)
    gl.drawElements(gl.TRIANGLES, v.n, gl.UNSIGNED_INT, 0)
  }
  private drawWorld(p: Program): void {
    for (const v of [this.world!.solid, ...this.world!.many]) this.put(p, v, ID)
  }
  private drawKart(p: Program, k: KartPose, inside: boolean): void {
    const v = this.kart!, base = kartFrame(k), on = (part: Vao, m: M4) => this.put(p, part, mul(base, m))
    on(v.body, ID)
    const c = Math.cos(k.steer), q = Math.sin(k.steer), turn = (d: V3): V3 => [c * d[0] + q * d[2], d[1], -q * d[0] + c * d[2]]
    const roll = (r: number): [V3, V3] => { const a = k.run / r; return [[0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]] }, [y, z] = roll(FRONT[1]), [y2, z2] = roll(REAR[1])
    for (const s of [-1, 1]) {
      on(v.front, frame(turn([1, 0, 0]), turn(y), turn(z), [s * FRONT[0], FRONT[1], FRONT[2]]))
      on(v.rear, frame([1, 0, 0], y2, z2, [s * REAR[0], REAR[1], REAR[2]]))
    }
    // The wheel turns the hands with it; the arms follow.
    const g = k.hand, wheel = frame(add([Math.cos(g), 0, 0], WHEEL_UP, Math.sin(g)), add([-Math.sin(g), 0, 0], WHEEL_UP, Math.cos(g)), WHEEL_OUT, WHEEL)
    on(v.steer, wheel)
    for (const s of [-1, 1]) {
      const from: V3 = [s * SHOULDER[0] + k.lean * 0.5, SHOULDER[1], SHOULDER[2]], to = place(wheel, [s * WRIST.r, WRIST.up, WRIST.out]), d = sub(to, from), A = 0.275, B = 0.262, l = Math.min(Math.hypot(...d), A + B - 0.004)
      const e = unit(d), a = (A * A - B * B + l * l) / (2 * l), h = Math.sqrt(Math.max(0, A * A - a * a)), off = (w: V3, n: V3): V3 => unit(add(w, n, -dot(w, n))), elbow = add(add(from, e, a), off([s * 0.8, -0.75, 0.1], e), h)
      const bone = (p0: V3, p1: V3, r: number) => { const w = sub(p1, p0), n = unit(w), side = off([-s * 0.75, -1, 0], n); on(v.limb, frame(by(side, r), w, by(cross(side, n), r), p0)) }
      bone(from, elbow, 0.058)
      on(v.joint, frame([0.047, 0, 0], [0, 0.047, 0], [0, 0, 0.047], elbow))
      bone(elbow, to, 0.048)
    }
    if (inside) return
    on(v.torso, frame([1, 0, 0], [k.lean * 0.9, 1, 0], [0, 0, 1], [0, 0, 0]))
    const hc = Math.cos(k.headYaw), hs = Math.sin(k.headYaw), tip = k.lean * 0.6
    on(v.helmet, frame([hc, -tip, -hs], [tip, 1, 0], [hs, 0, hc], [k.lean * HEAD[1] * 0.9, HEAD[1], HEAD[2]]))
  }

  render(s: Shot): void {
    const gl = this.gl, { scene, look, atlas } = this.world!, z = this.resize(s.w, s.h), eye = s.eye.p, asp = s.w / s.h, vp = viewOf(s.eye, asp), inv = inverse(vp)
    const h0 = Math.atan2(scene.path.tz[0]!, scene.path.tx[0]!) + look.az, sun: V3 = unit([Math.cos(h0) * Math.cos(look.el), Math.sin(look.el), Math.sin(h0) * Math.cos(look.el)])
    const ahead = add(eye, s.eye.z, -16)
    gl.disable(gl.BLEND)
    gl.disable(gl.CULL_FACE)
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.depthFunc(gl.LEQUAL)
    // ---- the sun's view ----
    const casts = !look.indoor && Math.max(...look.sun) > 0.9 && !this.plain, R = s.inside ? 34 : 26
    let shadowM = ID
    if (casts) {
      const c = s.inside ? add(eye, s.eye.z, -20) : add(s.kart.at, s.eye.z, -8)
      c[1] = 0
      const e = eyeAt(add(c, sun, 160), c, 1), step = (2 * R) / SUN_PX, u = Math.round(dot(e.x, c) / step) * step, v = Math.round(dot(e.y, c) / step) * step   // whole texels: the shadows' edges stand still
      shadowM = mul(new Float32Array([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -2 / 320, 0, 0, 0, -1, 1]), new Float32Array([e.x[0], e.y[0], e.z[0], 0, e.x[1], e.y[1], e.z[1], 0, e.x[2], e.y[2], e.z[2], 0, -u, -v, -dot(e.z, c) - 160, 1]))
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fb)
      gl.viewport(0, 0, SUN_PX, SUN_PX)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(1.5, 3)
      this.use(this.depth, { uVP: shadowM, uShadowM: ID, uFlipY: 1 })
      this.drawWorld(this.depth)
      this.drawKart(this.depth, s.kart, false)
      gl.disable(gl.POLYGON_OFFSET_FILL)
    }
    // ---- lit ----
    const near = scene.lamps.map((l) => ({ l, d: Math.hypot(l.p[0] - ahead[0], l.p[2] - ahead[2]) - l.r * 0.5 })).sort((a, b) => a.d - b.d).slice(0, 10), lp = new Float32Array(40), lc = new Float32Array(30)
    near.forEach(({ l }, i) => { lp.set([...l.p, l.r], i * 4); lc.set(l.c, i * 3) })
    const air = { uZen: look.zen, uHor: look.hor, uSunD: sun, uSunC: look.sun, uCloudL: look.cloudL, uCloudD: look.cloudD, uHillA: look.hillA, uHillB: look.hillB, uFog: look.fog, uSkyK: [look.cloud, look.stars, look.sunSize, look.glow], uHillK: [look.hillH, look.hill, look.windows], uIndoor: look.indoor ? 1 : 0 }
    const up = s.haze < 1 && look.lamp && !look.indoor ? 3 : 1   // from the air most of the lamps are out of the ten: their light is lent
    const wantsMirror = !this.plain && (look.wet > 0 || look.water)
    const pass = (flip: boolean, w: number, h: number) => {
      gl.viewport(0, 0, w, h)
      gl.clearColor(0, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.depthMask(false)
      this.use(this.sky, { ...air, uInv: inv, uEye: eye, uFlip: flip ? 1 : 0 })
      gl.bindVertexArray(this.none)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.depthMask(true)
      const p = this.lit
      this.use(p, { ...air, uVP: vp, uShadowM: shadowM, uFlipY: flip ? -1 : 1, uEye: flip ? [eye[0], -eye[1], eye[2]] : eye, uAmbS: by(look.ambS, up), uAmbG: by(look.ambG, up), uG0: look.g0, uG1: look.g1, uG2: look.g2, uRoad: look.road, uFogD: look.fogD * s.haze, uWet: look.wet, uGround: look.ground, uTime: s.time, uNight: look.night,
        uShadowK: casts ? 1.7 / SUN_PX : 0, uRes: [w, h], uMirrorK: !flip && wantsMirror ? 1 : 0, uWorldA: 1, uKartP: [s.kart.at[0], s.kart.at[2], Math.cos(s.kart.yaw), Math.sin(s.kart.yaw)] })
      gl.uniform4fv(p.u.get('uLP')!, lp)
      gl.uniform3fv(p.u.get('uLC')!, lc)
      this.tex(p, 'uShadow', 0, this.shadow.tex)
      this.tex(p, 'uAtlas', 1, atlas)
      this.tex(p, 'uPlate', 2, this.kart!.plate)
      this.tex(p, 'uMirror', 3, flip ? atlas : z.mirror.tex)
      this.drawWorld(p)
      const mask = p.u.get('uWorldA')!   // the kart keeps still in the picture: the shutter blurs the world alone
      gl.uniform1f(mask, 0)
      this.drawKart(p, s.kart, s.inside)
      gl.uniform1f(mask, 1)
      gl.enable(gl.BLEND)
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
      gl.depthMask(false)
      this.put(p, this.world!.wire, ID)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    }
    if (wantsMirror) { gl.bindFramebuffer(gl.FRAMEBUFFER, z.mirror.fb); pass(true, z.mirror.w, z.mirror.h) }
    gl.bindFramebuffer(gl.FRAMEBUFFER, z.ms)
    pass(false, s.w, s.h)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, z.ms)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, z.full.fb)
    gl.blitFramebuffer(0, 0, s.w, s.h, 0, 0, s.w, s.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST)
    // ---- the lens ----
    gl.disable(gl.DEPTH_TEST)
    gl.bindVertexArray(this.none)
    let from: Target = z.full
    z.bloom.forEach((t, k) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb)
      gl.viewport(0, 0, t.w, t.h)
      this.use(this.soft, { uPx: [1 / from.w, 1 / from.h], uK: [1, k ? 0 : 1.05 / look.expo] })
      this.tex(this.soft, 'uT', 0, from.tex)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      from = t
    })
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, s.w, s.h)
    this.use(this.post, { uInv: inv, uPrev: viewOf(s.before, asp), uRes: [s.w, s.h], uExpo: look.expo, uSat: look.sat, uVig: 0.62, uGrain: 0.022, uDrops: look.drops * (s.inside ? 1 : 0.35), uTime: s.time, uBloom: look.bloom * 2.2, uContrast: look.contrast, uTintL: look.lo, uTintH: look.hi })
    gl.uniform1i(this.post.u.get('uTaps')!, this.plain ? 4 : s.blur)
    this.tex(this.post, 'uT', 0, z.full.tex)
    this.tex(this.post, 'uD', 1, z.full.depth)
    z.bloom.slice(1).forEach((t, k) => this.tex(this.post, `uB${k}`, 2 + k, t.tex))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    // No target of a frame stays bound where the next one draws into it.
    for (let k = 0; k < 5; k++) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, null) }
    gl.bindVertexArray(null)
  }
  close(): void { this.gl.getExtension('WEBGL_lose_context')?.loseContext() }
}

/** A kart's own metres to the scene's. */
export function kartFrame(k: KartPose): M4 {
  const c = Math.cos(k.yaw), s = Math.sin(k.yaw), x = unit([c, k.roll, -s]), z = unit([s, -k.pitch, c]), y = cross(z, x)
  return frame(x, y, z, k.at)
}
