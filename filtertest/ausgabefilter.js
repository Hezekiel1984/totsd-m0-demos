// TotSD M0 – gemeinsamer Ausgabefilter (TP-01a). Testmaterial, keine Festlegung für T19/T22.
// Logik (für alle Läufe gleich):
//   1. Natives Bild 640 x 360 ganzzahlig mit Nearest auf Faktor k hochskalieren.
//   2. Danach separierbare Gaußglättung im Ausgaberaster, sigma_aus = sigma_nativ * k.
//      Die Stärke wird in nativen Pixeln angegeben, damit FHD (x3) und WQHD (x4) gleich wirken.
//   3. sigma_nativ = 0 bedeutet Filter aus (F4).
// Kernradius: ceil(3 * sigma_aus), höchstens 8 Ausgabepixel.

export const FILTER_STUFEN = {
  aus:          { sigma: 0.0,  name: 'Aus' },
  sehr_schwach: { sigma: 0.10, name: 'Sehr schwach' },
  schwach:      { sigma: 0.18, name: 'Schwach (Startwert)' },
  mittel:       { sigma: 0.30, name: 'Mittel (Platzhalter Musterszene)' },
};

const VS = `#version 300 es
in vec2 p; out vec2 uv;
void main(){ uv = p*0.5+0.5; gl_Position = vec4(p,0.,1.); }`;

// Nearest-Hochskalierung: liest das native Bild texelgenau.
const FS_UP = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D src; uniform vec2 nativ;
void main(){ vec2 t = (floor(uv*nativ)+0.5)/nativ; o = texture(src, vec2(t.x, 1.0-t.y)); }`;

// Eine Richtung der separierbaren Gaußglättung.
const FS_BLUR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D src; uniform vec2 px; uniform vec2 dir; uniform float sigma; uniform int rad;
void main(){
  if (sigma <= 0.0) { o = texture(src, uv); return; }
  vec4 s = vec4(0.); float w = 0.;
  for (int i = -8; i <= 8; i++) {
    if (i < -rad || i > rad) continue;
    float f = float(i); float g = exp(-0.5*f*f/(sigma*sigma));
    s += texture(src, uv + dir*px*f) * g; w += g;
  }
  o = s / w;
}`;

function prog(gl, fs) {
  const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

export class AusgabeFilter {
  constructor(canvas, nativW = 640, nativH = 360) {
    const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL 2 nicht verfügbar');
    this.gl = gl; this.canvas = canvas; this.nw = nativW; this.nh = nativH; this.k = 1; this.sigma = 0;
    this.pUp = prog(gl, FS_UP); this.pBlur = prog(gl, FS_BLUR);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.src = this.tex(nativW, nativH);
    this.fb = [0, 1].map(() => ({ t: null, f: gl.createFramebuffer() }));
  }
  tex(w, h) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    return t; }
  setScale(k) {
    k = Math.max(1, Math.floor(k)); if (k === this.k && this.fb[0].t) return; this.k = k;
    const gl = this.gl, W = this.nw * k, H = this.nh * k; this.canvas.width = W; this.canvas.height = H;
    for (const b of this.fb) { if (b.t) gl.deleteTexture(b.t); b.t = this.tex(W, H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, b.t, 0); }
  }
  setSigmaNativ(s) { this.sigma = Math.max(0, s); }
  // quelle: Canvas/Bild in nativer Auflösung
  render(quelle) {
    const gl = this.gl, W = this.nw * this.k, H = this.nh * this.k, so = this.sigma * this.k;
    const rad = Math.min(8, Math.ceil(3 * so));
    gl.bindTexture(gl.TEXTURE_2D, this.src);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, quelle);
    gl.viewport(0, 0, W, H);
    // 1) Nearest-Hochskalierung
    gl.useProgram(this.pUp); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[0].f);
    gl.uniform2f(gl.getUniformLocation(this.pUp, 'nativ'), this.nw, this.nh);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // 2) horizontal, 3) vertikal
    gl.useProgram(this.pBlur);
    const u = n => gl.getUniformLocation(this.pBlur, n);
    gl.uniform2f(u('px'), 1 / W, 1 / H); gl.uniform1f(u('sigma'), so); gl.uniform1i(u('rad'), rad);
    gl.bindTexture(gl.TEXTURE_2D, this.fb[0].t); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[1].f);
    gl.uniform2f(u('dir'), 1, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindTexture(gl.TEXTURE_2D, this.fb[1].t); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.uniform2f(u('dir'), 0, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return { k: this.k, sigmaAus: so, radius: rad };
  }
}
