// The levels of an exported clip (WEB-133). A canvas is full-range RGB, and what the browser's encoder makes of it is the browser's
// choice: Chrome on a Mac writes the limited range every camera and phone writes; WebKit, and Chrome where it encodes in software,
// write the full one. Theirs says so in the file, but not every player or app that takes a video looks, and one that does not shows
// it with crushed blacks and burnt whites. So where the encoder would write the full range the frames are converted here, on the GPU,
// and handed over as limited BT.709: the same levels from every browser.

const CS = { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'bt709', fullRange: false } as const   // what Chrome on a Mac says of its own

/** Whether this encoder, given a canvas as it is, writes the full range. Asked with one blank frame. */
export async function writesFullRange(conf: VideoEncoderConfig): Promise<boolean> {
  let full = false
  const enc = new VideoEncoder({ output: (_, m) => { full ||= !!m?.decoderConfig?.colorSpace?.fullRange }, error: () => {} })
  try {
    enc.configure(conf)
    const c = new OffscreenCanvas(conf.width, conf.height)
    c.getContext('2d', { alpha: false })!.fillRect(0, 0, 1, 1)
    const f = new VideoFrame(c, { timestamp: 0 })
    enc.encode(f, { keyFrame: true })
    f.close()
    await enc.flush()
  } catch { /* the real one says what is wrong */ }
  if (enc.state !== 'closed') enc.close()
  return full
}

// NV12 packed four bytes to a texel: the rows of Y, then those of UV, each the mean of its four pixels.
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D src;
uniform int H;
out vec4 o;
const vec3 L = vec3(.2126, .7152, .0722);
vec3 at(int x, int y) { return texelFetch(src, min(ivec2(x, y), textureSize(src, 0) - 1), 0).rgb; }
float luma(int x, int y) { return (16. + 219. * dot(L, at(x, y))) / 255.; }
vec2 chroma(int x, int y) {
  vec3 c = (at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1)) / 4.;
  float l = dot(L, c);
  return (128. + 224. * vec2((c.b - l) / 1.8556, (c.r - l) / 1.5748)) / 255.;
}
void main() {
  int x = int(gl_FragCoord.x) * 4, y = int(gl_FragCoord.y);
  if (y < H) o = vec4(luma(x, y), luma(x + 1, y), luma(x + 2, y), luma(x + 3, y));
  else { y = (y - H) * 2; o = vec4(chroma(x, y), chroma(x + 2, y)); }
}`

/** Frames of `canvas` in the limited range; null where there is no WebGL (the encoder's own range then, which the file states). */
export function limitedFrames(canvas: OffscreenCanvas): ((init: VideoFrameInit & { timestamp: number }) => VideoFrame) | null {
  const { width: W, height: H } = canvas, w = Math.ceil(W / 4), h = H + H / 2
  const gl = new OffscreenCanvas(w, h).getContext('webgl2', { alpha: true, antialias: false, depth: false, preserveDrawingBuffer: true })
  if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < Math.max(W, h)) return null
  const p = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }'], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    gl.attachShader(p, s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null
  // Not the canvas's own buffer: that one is taken for premultiplied colour, and drawn to a size the browser picks.
  const to = gl.createTexture(), from = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, to)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h)
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer())
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to, 0)
  gl.bindTexture(gl.TEXTURE_2D, from)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.useProgram(p)
  gl.uniform1i(gl.getUniformLocation(p, 'H'), H)
  gl.viewport(0, 0, w, h)
  const px = new Uint8Array(w * h * 4), stride = w * 4
  return ({ timestamp, duration }) => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
    if (gl.isContextLost()) throw new Error('the graphics card was taken away')
    return new VideoFrame(px, { format: 'NV12', codedWidth: W, codedHeight: H, timestamp, duration, colorSpace: CS, layout: [{ offset: 0, stride }, { offset: stride * H, stride }] })
  }
}
