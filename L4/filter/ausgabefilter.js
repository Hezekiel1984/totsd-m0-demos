// TotSD M0 – gemeinsamer Ausgabefilter (TP-01a). Testmaterial, keine Festlegung für T19/T22.
// Logik (für alle Läufe gleich):
//   1. Natives Bild 640 x 360 ganzzahlig mit Nearest auf Faktor k hochskalieren.
//   2. Danach separierbare Gaußglättung im Ausgaberaster, sigma_aus = sigma_nativ * k.
//      Die Stärke wird in nativen Pixeln angegeben, damit FHD (x3) und WQHD (x4) gleich wirken.
//   3. sigma_nativ = 0 bedeutet Filter aus (F4).
// Kernradius: ceil(3 * sigma_aus), höchstens 8 Ausgabepixel.

// Festgeschrieben für alle M0-Läufe (Testparameter TP-01a, Kalibrierung Sitzung 1,
// bestätigt vom Projektverantwortlichen am 4. Dezember 2026: Stufe „2 Schwach“).
// Wirkung: x3 (FHD) sigma 0,54 px, x4 (WQHD) 0,72 px, x6 (4K) 1,08 px.
export const M0_FILTER_SIGMA = 0.18;

// Kalibrierstufen aus Sitzung 1 (nur noch zum Vergleich)
export const FILTER_STUFEN = {
  aus:          { sigma: 0.0,  name: 'Aus' },
  sehr_schwach: { sigma: 0.10, name: 'Sehr schwach' },
  schwach:      { sigma: 0.18, name: 'Schwach (Startwert)' },
  mittel:       { sigma: 0.30, name: 'Mittel (Platzhalter Musterszene)' },
};

const VS = `#version 300 es
in vec2 p; out vec2 uv;
void main(){ uv = p*0.5+0.5; gl_Position = vec4(p,0.,1.); }`;

// Nearest-Hochskalierung: liest das native Bild texelgenau. Optional (ab Sitzung 3, für Läufe ohne eigene
// Abstufung): Lichtstimmungs-Abstufung wie compose2.py und Godot-Fassung abstufung.gdshader, je nativem Texel.
const FS_UP = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D src; uniform vec2 nativ;
uniform bool abst; uniform vec3 toenung; uniform vec3 aufhellung; uniform float verlauf; uniform float vignette;
void main(){ vec2 t = (floor(uv*nativ)+0.5)/nativ; o = texture(src, vec2(t.x, 1.0-t.y));
  if (abst) { vec2 q = vec2(t.x, 1.0-t.y); float g = 1.18 - verlauf*(q.x*0.55 + q.y*0.45);
    vec2 d = (q-0.5)*vec2(1.6,1.4); float vg = clamp(1.0 - vignette*dot(d,d), 0.55, 1.0);
    o.rgb = clamp((o.rgb*g*toenung + aufhellung)*vg, 0.0, 1.0); } }`;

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
  // Optional: Abstufung der Lichtstimmung ({an, toenung:[r,g,b], aufhellung:[r,g,b], verlauf, vignette}); Standard aus
  setAbstufung(a) { this.abst = a && a.an ? a : null; }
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
    const a = this.abst, uu = n => gl.getUniformLocation(this.pUp, n);
    gl.uniform1i(uu('abst'), a ? 1 : 0);
    if (a) { gl.uniform3fv(uu('toenung'), a.toenung); gl.uniform3fv(uu('aufhellung'), a.aufhellung); gl.uniform1f(uu('verlauf'), a.verlauf); gl.uniform1f(uu('vignette'), a.vignette); }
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
