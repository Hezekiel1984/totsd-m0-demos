// TotSD M0 – Lauf L5: Three.js-Hybrid (HD-2D: Pixel-Art-Sprites in 3D-Szene) = L4-Szene plus HD-2D-Nachbearbeitung
// (Bloom, Tilt-Shift-Tiefenunschärfe, weiche Schatten, Farbabstufung). Schalter: ?post=0 aus, ?bloom=0, ?tilt=0, ?farbe=0.
// Basis L4: 3D-Geometrie mit Pixel-Art-Look (640 × 360 nativ, ganzzahlig hochskaliert).
// Boden, Quader und Bogen als 3D-Flächen, Figuren und Pflanzen als aufrechte Pixel-Art-Flächen (keine 3D-Modelle im Testmaterial).
// Orthografische Kamera wie L2 → gleiche 2:1-Projektion; Schattenkarte, Punktlichter. Wegwerf-Testcode, keine Festlegung für T22.
import * as THREE from '../vendor/three.module.js';
import { EffectComposer } from '../vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../vendor/addons/postprocessing/ShaderPass.js';
import { OutputPass } from '../vendor/addons/postprocessing/OutputPass.js';
import { HorizontalTiltShiftShader } from '../vendor/addons/shaders/HorizontalTiltShiftShader.js';
import { VerticalTiltShiftShader } from '../vendor/addons/shaders/VerticalTiltShiftShader.js';
import { ladeDaten, starte, NATIV, S, PS, VS, H, ZUR_KAMERA, VORZUG, welt3, versatz, plus, szenenListe, anker, BILDER, M0Spiel, browserSpeicher, tileToWorld, effektPunkte } from '../web/laufbasis.js';

const BUILD = 'm0-L5-three-hd2d-20261211-01';
const Q = new URLSearchParams(location.search), AN = k => Q.get('post') !== '0' && Q.get(k) !== '0';
const { szene, items } = await ladeDaten();
const sp = new M0Spiel(szene, items, browserSpeicher());
const canvas = document.createElement('canvas'); canvas.width = NATIV.w; canvas.height = NATIV.h;
const R = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, alpha: false });
R.setPixelRatio(1); R.setSize(NATIV.w, NATIV.h, false); R.outputColorSpace = THREE.SRGBColorSpace;
R.shadowMap.enabled = true; R.shadowMap.type = AN('weich') ? THREE.PCFShadowMap : THREE.BasicShadowMap;
const lader = new THREE.TextureLoader(), T = {};
await Promise.all(Object.entries(BILDER).map(([k, p]) => lader.loadAsync('paket/' + p).then(t => {
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; T[k] = t; })));
const szn = new THREE.Scene(); szn.background = new THREE.Color(0x262c1e).convertSRGBToLinear();
const V = a => new THREE.Vector3(a[0], a[1], a[2]);

// Material: vorschattierte Pixel-Art, kein Lambert-Winkel (dotNL = 1), Sonnenschatten optional
const mats = new Map();
function M(tex, sonnenschatten = true) {
  const key = tex.uuid + sonnenschatten; if (mats.has(key)) return mats.get(key);
  const m = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_lambert_pars_fragment>',
    THREE.ShaderChunk.lights_lambert_pars_fragment.replace('saturate( dot( geometryNormal, directLight.direction ) )', '1.0')); };
  mats.set(key, m); return m;
}
function flaeche(m, w, h, mitte, rotY = 0, rotX = 0, wirft = true, nimmt = true) {
  const me = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); me.position.copy(V(mitte)); me.rotation.set(rotX, rotY, 0, 'YXZ');
  me.castShadow = wirft; me.receiveShadow = nimmt; szn.add(me); return me;
}
// Aufrechte Fläche; Anker (px) auf Fußpunkt; region [x0, w] in px für Bildblätter
function aufrecht(tex, fuss2d, z, ank, wirft, m = null, groesse = null) {
  const g = groesse || { w: tex.image.width, h: tex.image.height };
  const geo = new THREE.PlaneGeometry(g.w * PS, g.h * PS * VS); geo.translate((g.w / 2 - ank.x) * PS, (ank.y - g.h / 2) * PS * VS, 0);
  const me = new THREE.Mesh(geo, m || M(tex)); me.position.copy(V(plus(welt3(fuss2d, z), ZUR_KAMERA, VORZUG))); me.rotation.y = Math.PI / 4;
  me.castShadow = wirft; me.receiveShadow = true; szn.add(me); return me;
}
const L = szenenListe(szene, items);
// Boden
flaeche(M(T.boden), 27, 27, [7.5, 0, 7.5], 0, -Math.PI / 2, false, true);
// Quader: Oberseite, Seite +v (links im Bild), Seite +u (rechts, ohne Sonnenschatten wie L2)
for (const q of L.quader) { const y0 = q.z * H;
  flaeche(M(T[`q${q.n}_oben`]), 1, 1, [q.u + 0.5, y0 + H, q.v + 0.5], 0, -Math.PI / 2);
  flaeche(M(T[`q${q.n}_links`]), 1, H, [q.u + 0.5, y0 + H / 2, q.v + 1]);
  flaeche(M(T[`q${q.n}_rechts`], false), 1, H, [q.u + 1, y0 + H / 2, q.v + 0.5], Math.PI / 2, 0, true, false); }
{ const b = L.bogen, h = b.hoehePx / (S * Math.cos(Math.PI / 6)); flaeche(M(T.bogen_front), b.u1 - b.u0, h, [(b.u0 + b.u1) / 2, h / 2, b.v]); }
for (const a of L.aufrecht) { const t = T[a.key]; aufrecht(t, a.fuss2d, 0, anker(a.anker, t.image.width, t.image.height), a.wirft); }
for (const f of L.flach) { const t = T[f.key], w = t.image.width, h = t.image.height;
  const me = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), M(t)); me.receiveShadow = true;
  me.matrixAutoUpdate = false; const p = plus(welt3(f.mitte2d), [0, 0.004, 0]);
  me.matrix.set(w / 64, 0, h / 32, p[0], 0, 1, 0, p[1], -w / 64, 0, h / 32, p[2], 0, 0, 0, 1); szn.add(me); }
const itemMesh = {}; for (const i of L.items) itemMesh[i.id] = aufrecht(T[i.key], i.fuss2d, 0, { x: 12, y: 20 }, false);
// Bildblätter: eigene Textur je Blatt mit Ausschnitt
const blatt = (key, n) => { const t = T[key].clone(); t.repeat.set(1 / n, 1); t.needsUpdate = true; return t; };
const robT = blatt('rob', 2); aufrecht(robT, L.rob, 0, { x: 56, y: 108 }, true, M(robT), { w: 112, h: 112 });
const heldT = { idle: blatt('idle', 4) }; for (const d of ['SE', 'SW', 'NE', 'NW']) heldT['g' + d] = blatt('g' + d, 8);
const heldM = {}; for (const [k2, t] of Object.entries(heldT)) heldM[k2] = M(t);
const markM = new THREE.MeshBasicMaterial({ alphaTest: 0.5, side: THREE.DoubleSide });
markM.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = vec3(1.0, 0.0, 1.0);'); };
const held = aufrecht(heldT.idle, { x: 0, y: 0 }, 0, { x: 56, y: 108 }, true, heldM.idle, { w: 112, h: 112 });
// Kontaktschatten (Deckung × 0,4: visuell an L2 abgeglichen, dort wirkt dieselbe Angabe schwächer; Befund Sitzung 4)
const ks = szene.kontaktschatten; let kontaktHeld = null;
if (ks) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const km = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: new THREE.CanvasTexture(c), transparent: true, opacity: ks.deckung * 0.4, depthWrite: false });
  const mk = f => { const me = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), km); me.matrixAutoUpdate = false; szn.add(me);
    me.userData.setze = (f2, z) => { const p = plus(welt3({ x: f2.x, y: f2.y + ks.versatz_y_px }, z), [0, 0.006, 0]);
      me.matrix.set(ks.breite_px / 64, 0, ks.hoehe_px / 32, p[0], 0, 1, 0, p[1], -ks.breite_px / 64, 0, ks.hoehe_px / 32, p[2], 0, 0, 0, 1); }; me.userData.setze(f, 0); return me; };
  if (ks.figuren.includes('roboter')) mk(L.rob); if (ks.figuren.includes('spieler')) kontaktHeld = mk({ x: 0, y: 0 }); }
// Licht: Umgebung = Schattenstärke (linear), Sonne = Rest; Richtung aus schatten_vektor wie L2
const PI = Math.PI, amb = new THREE.AmbientLight(0xffffff, PI); szn.add(amb);
const sonne = new THREE.DirectionalLight(0xffffff, PI); sonne.castShadow = true; szn.add(sonne); szn.add(sonne.target);
{ const sv = szene.lichtstimmungen.A.schatten_vektor, dx = sv[0] * S * Math.cos(Math.PI / 6) / 32, dy = sv[1] * S * Math.cos(Math.PI / 6) / 16;
  const du = (dx + dy) / 2, dv = (dy - dx) / 2; sonne.target.position.set(7, 0, 7); sonne.position.set(7 - du * 30, 30, 7 - dv * 30);
  const sc = sonne.shadow.camera; sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 90; sonne.shadow.mapSize.set(4096, 4096); sonne.shadow.bias = -0.0005; sonne.shadow.radius = AN('weich') ? 1.5 : 1; }
const punkt = (farbe, weite) => { const l = new THREE.PointLight(farbe, 0, weite, 1); szn.add(l); return l; };
const auge = punkt(0x80d9ff, 1.4); auge.position.copy(V(plus(plus(welt3(L.rob), versatz({ x: 12, y: -80 })), ZUR_KAMERA, 0.6)));
const feuerL = punkt(0xff8c2e, 4.2), feuerG = punkt(0xffbf59, 1.0), blitzL = [0, 1, 2, 3].map(() => punkt(0x73a6ff, 2.6));
// Funken (CPU), Blitz (Linienzüge wie L2: Kern + zwei versetzte Glanzlinien)
const NF = 24, fpos = new Float32Array(NF * 3), fdat = [...Array(NF)].map(() => ({ t: 1, v: [0, 0, 0], p: [0, 0, 0] }));
const fgeo = new THREE.BufferGeometry(); fgeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
const funken = new THREE.Points(fgeo, new THREE.PointsMaterial({ color: 0xffc060, size: 2, sizeAttenuation: false, transparent: true, blending: THREE.AdditiveBlending, depthTest: false }));
funken.frustumCulled = false; szn.add(funken);
const blitzG = [0, 1, 2].map(i => { const l = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: i ? 0x8cb8ff : 0xebf5ff, transparent: !!i, opacity: i ? 0.55 : 1, depthTest: false }));
  l.renderOrder = i ? 1 : 2; l.frustumCulled = false; szn.add(l); return l; });
// Kamera
const kam = new THREE.OrthographicCamera(-NATIV.w * PS / 2, NATIV.w * PS / 2, NATIV.h * PS / 2, -NATIV.h * PS / 2, 0.5, 80);
let animT = 0, blitzT = 0, lichtAlt = '';
const welt = { sp, canvas, renderer: 'Three.js r' + THREE.REVISION + ' · WebGL 2', frame(dt, cam, markiert) {
  animT += dt;
  const mitte = V(welt3({ x: cam.x + 320, y: cam.y + 180 })); kam.position.copy(mitte).add(V(ZUR_KAMERA).multiplyScalar(25)); kam.lookAt(mitte);
  if (lichtAlt !== sp.licht) { lichtAlt = sp.licht; const ss = szene.lichtstimmungen[sp.licht].schatten_staerke;
    const a = new THREE.Color(ss[0], ss[1], ss[2]).convertSRGBToLinear(); amb.color.copy(a); sonne.color.setRGB(1 - a.r, 1 - a.g, 1 - a.b); }
  // Three.js: Lambert-BRDF teilt durch π → alle Lichtstärken × π, damit beleuchtet = Texturfarbe
  const z = sp.anzeigeZ(), f0 = tileToWorld(sp.anzeige.u + 0.5, sp.anzeige.v + 0.5, z), fuss = { x: Math.round(f0.x), y: Math.round(f0.y) };
  held.position.copy(V(plus(welt3(fuss, z), ZUR_KAMERA, VORZUG)));
  if (kontaktHeld) kontaktHeld.userData.setze(fuss, z);
  const key = sp.bewegt ? 'g' + sp.blick : 'idle', n = sp.bewegt ? 8 : 4, fr = sp.bewegt ? Math.floor(animT * 10) % 8 : ['SE', 'SW', 'NE', 'NW'].indexOf(sp.blick);
  heldT[key].offset.x = fr / n; held.material = markiert ? markM : heldM[key];
  if (markiert) { markM.map = heldT[key]; markM.needsUpdate = markM.userData.k !== key; markM.userData.k = key; }
  for (const [id, m] of Object.entries(itemMesh)) m.visible = !sp.inventar.includes(id);
  const fb = sp.licht === 'A' ? 1 : (szene.lichtstimmungen.B.effektlicht_faktor ?? 1.8), E = effektPunkte(sp, fuss, L.rob);
  const vorne = p => plus(plus(welt3(fuss, z), versatz({ x: p.x - fuss.x, y: p.y - fuss.y })), ZUR_KAMERA, VORZUG + 0.3);
  const feuer = sp.effekte.feuer && !markiert, fl = 1 + 0.12 * Math.sin(animT * 23) + 0.08 * Math.sin(animT * 37), sw = vorne(E.schwert);
  feuerL.intensity = feuer ? PI * 1.25 * fl * fb : 0; feuerG.intensity = feuer ? PI * 0.9 * fl * fb : 0; feuerL.position.copy(V(sw)); feuerG.position.copy(V(sw));
  for (let i = 0; i < NF; i++) { const d = fdat[i]; d.t += dt / 0.7;
    if (d.t >= 1 && feuer) { d.t = Math.random() * 0.2; const a = (Math.random() - 0.5) * 1.2, s = (14 + Math.random() * 18) / 39;
      d.p = plus(sw, versatz({ x: (Math.random() - 0.5) * 8, y: (Math.random() - 0.5) * 8 })); d.v = plus(versatz({ x: Math.sin(a) * s * 39, y: 0 }), [0, Math.cos(a) * s, 0]); }
    const on = d.t < 1; fpos.set(on ? plus(d.p, d.v, d.t * 0.7) : [0, -99, 0], i * 3); }
  fgeo.attributes.position.needsUpdate = true;
  auge.intensity = markiert ? 0 : PI * (sp.licht === 'A' ? 0.35 : 0.9);
  const blitz = sp.effekte.blitz > 0 && !markiert, hand = vorne(E.hand), ziel = plus(plus(welt3(L.rob), versatz({ x: 112 * 0.10, y: -112 * 0.64 })), ZUR_KAMERA, VORZUG + 0.3);
  blitzG.forEach(l => l.visible = blitz);
  if (blitz) { blitzT -= dt; if (blitzT <= 0) { blitzT = 0.05; const pts = [hand];
      for (let i = 1; i < 12; i++) { const t = i / 12; pts.push(plus([hand[0] + (ziel[0] - hand[0]) * t, hand[1] + (ziel[1] - hand[1]) * t, hand[2] + (ziel[2] - hand[2]) * t], versatz({ x: (Math.random() - 0.5) * 6, y: (Math.random() - 0.5) * 14 }))); }
      pts.push(ziel); [[0, 0], [1, 0], [0, 1]].forEach((o, i) => blitzG[i].geometry.setFromPoints(pts.map(p => V(plus(p, versatz({ x: o[0], y: o[1] })))))); } }
  blitzL.forEach((l, i) => { const t = (i + 0.5) / 4; l.position.copy(V([hand[0] + (ziel[0] - hand[0]) * t, hand[1] + (ziel[1] - hand[1]) * t, hand[2] + (ziel[2] - hand[2]) * t]));
    l.intensity = blitz ? PI * (i < 3 ? 0.55 : 1.0) * fb * (0.8 + Math.random() * 0.4) : 0; });
  if (markiert || !post) R.render(szn, kam); else post.render(dt);
} };
// HD-2D-Nachbearbeitung in nativer Auflösung (640 × 360), danach ganzzahlige Hochskalierung durch die Laufbasis
let post = null;
if (Q.get('post') !== '0') { post = new EffectComposer(R, new THREE.WebGLRenderTarget(NATIV.w, NATIV.h, { type: THREE.HalfFloatType }));
  post.setPixelRatio(1); post.setSize(NATIV.w, NATIV.h); post.addPass(new RenderPass(szn, kam));
  if (AN('bloom')) post.addPass(new UnrealBloomPass(new THREE.Vector2(NATIV.w, NATIV.h), 0.35, 0.25, 0.93));
  if (AN('tilt')) { const th = new ShaderPass(HorizontalTiltShiftShader), tv = new ShaderPass(VerticalTiltShiftShader);
    th.uniforms.h.value = 0.7 / NATIV.w; tv.uniforms.v.value = 0.7 / NATIV.h; th.uniforms.r.value = tv.uniforms.r.value = 0.5; post.addPass(th); post.addPass(tv); }
  post.addPass(new OutputPass());
  if (AN('farbe')) post.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null }, sat: { value: 1.15 }, kon: { value: 1.06 }, hell: { value: 1.1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D tDiffuse; uniform float sat, kon, hell; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); float l = dot(c.rgb, vec3(0.299, 0.587, 0.114)); vec3 r = mix(vec3(l), c.rgb, sat) * hell; r = (r - 0.5) * kon + 0.5; gl_FragColor = vec4(clamp(r, 0.0, 1.0), c.a); }' })); }
starte({ lauf: 'L5 Three.js HD-2D', build: BUILD, szene, items, welt });
