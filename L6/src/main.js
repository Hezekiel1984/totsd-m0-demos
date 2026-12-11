// TotSD M0 – Lauf L6: Babylon.js, 3D-Geometrie mit Pixel-Art-Look, analog zu L4 (gleiche Szene, Projektion und Laufbasis).
// Wegwerf-Testcode für M0, keine Festlegung für T22.
import { ladeDaten, starte, NATIV, S, PS, VS, H, ZUR_KAMERA, VORZUG, welt3, versatz, plus, szenenListe, anker, BILDER, M0Spiel, browserSpeicher, tileToWorld, effektPunkte } from '../web/laufbasis.js';
const B = window.BABYLON;
const BUILD = 'm0-L6-babylon-20261211-01';
const { szene, items } = await ladeDaten();
const sp = new M0Spiel(szene, items, browserSpeicher());
// Vorschattierte Pixel-Art: Lambert-Winkel global abschalten (ndl = 1), wie L2/L4
const inc = B.ShaderStore.IncludesShadersStore;
inc.lightsFragmentFunctions = inc.lightsFragmentFunctions.replaceAll('float ndl=max(0.,dot(vNormal,lightVectorW));', 'float ndl=1.0;');
const canvas = document.createElement('canvas'); canvas.width = NATIV.w; canvas.height = NATIV.h;
const eng = new B.Engine(canvas, false, { preserveDrawingBuffer: true, stencil: false, antialias: false, adaptToDeviceRatio: false });
const szn = new B.Scene(eng); szn.useRightHandedSystem = true; szn.clearColor = B.Color4.FromHexString('#262c1eff'); szn.skipPointerMovePicking = true;
const T = {};
await Promise.all(Object.entries(BILDER).map(([k, p]) => new Promise(r => { const t = new B.Texture('paket/' + p, szn, true, true, B.Texture.NEAREST_SAMPLINGMODE, () => r(), () => r());
  t.hasAlpha = true; t.wrapU = t.wrapV = B.Texture.CLAMP_ADDRESSMODE; T[k] = t; })));
const V = a => new B.Vector3(a[0], a[1], a[2]);
const gr = t => t.getSize();
const mats = new Map();
function M(tex, sonnenschatten = true) {
  const key = tex.uniqueId + '/' + sonnenschatten; if (mats.has(key)) return mats.get(key);
  const m = new B.StandardMaterial('m' + key, szn); m.diffuseTexture = tex; m.specularColor = B.Color3.Black(); m.backFaceCulling = false;
  m.useAlphaFromDiffuseTexture = true; m.transparencyMode = B.Material.MATERIAL_ALPHATEST; m.alphaCutOff = 0.5; m.ambientColor = B.Color3.White(); m.maxSimultaneousLights = 8;
  m.userData = { sonnenschatten }; mats.set(key, m); return m;
}
const schattenWerfer = [];
function ebene(m, w, h, wirft, nimmt) { const me = B.MeshBuilder.CreatePlane('e', { width: w, height: h, sideOrientation: B.Mesh.FRONTSIDE }, szn); me.material = m;
  me.receiveShadows = nimmt; if (wirft) schattenWerfer.push(me); return me; }
// Babylon-Ebene zeigt in -Z; Drehung so, dass die Vorderseite zur Kamera bzw. nach außen zeigt
function flaeche(m, w, h, mitte, rotY = 0, rotX = 0, wirft = true, nimmt = true) { const me = ebene(m, w, h, wirft, nimmt); me.position = V(mitte); me.rotation = new B.Vector3(rotX, rotY, 0); return me; }
function aufrecht(tex, fuss2d, z, ank, wirft, m = null, g = null) {
  const s = g || gr(tex); const me = ebene(m || M(tex), s.width * PS, s.height * PS * VS, wirft, true);
  me.setPivotPoint(B.Vector3.Zero()); me.bakeTransformIntoVertices(B.Matrix.Translation((s.width / 2 - ank.x) * PS, (ank.y - s.height / 2) * PS * VS, 0));
  me.position = V(plus(welt3(fuss2d, z), ZUR_KAMERA, VORZUG)); me.rotation.y = Math.PI / 4; return me;
}
function flach(m, w, h, p) { const me = B.MeshBuilder.CreateGround('f', { width: 1, height: 1 }, szn); me.material = m; me.receiveShadows = true;
  const M4 = B.Matrix.FromValues(w / 64, 0, -w / 64, 0, 0, 1, 0, 0, -h / 32, 0, -h / 32, 0, p[0], p[1], p[2], 1); me.freezeWorldMatrix(M4); return me; }
const L = szenenListe(szene, items);
flaeche(M(T.boden), 27, 27, [7.5, 0, 7.5], 0, -Math.PI / 2, false, true);
for (const q of L.quader) { const y0 = q.z * H;
  flaeche(M(T[`q${q.n}_oben`]), 1, 1, [q.u + 0.5, y0 + H, q.v + 0.5], 0, -Math.PI / 2);
  flaeche(M(T[`q${q.n}_links`]), 1, H, [q.u + 0.5, y0 + H / 2, q.v + 1], 0);
  flaeche(M(T[`q${q.n}_rechts`], false), 1, H, [q.u + 1, y0 + H / 2, q.v + 0.5], Math.PI / 2, 0, true, false); }
{ const b = L.bogen, h = b.hoehePx / (S * Math.cos(Math.PI / 6)); flaeche(M(T.bogen_front), b.u1 - b.u0, h, [(b.u0 + b.u1) / 2, h / 2, b.v], 0); }
for (const a of L.aufrecht) { const t = T[a.key], s = gr(t); aufrecht(t, a.fuss2d, 0, anker(a.anker, s.width, s.height), a.wirft); }
for (const f of L.flach) { const t = T[f.key], s = gr(t); flach(M(t), s.width, s.height, plus(welt3(f.mitte2d), [0, 0.004, 0])); }
const itemMesh = {}; for (const i of L.items) itemMesh[i.id] = aufrecht(T[i.key], i.fuss2d, 0, { x: 12, y: 20 }, false);
const blatt = (key, n) => { const t = T[key].clone(); t.uScale = 1 / n; return t; };
const robT = blatt('rob', 2); aufrecht(robT, L.rob, 0, { x: 56, y: 108 }, true, M(robT), { width: 112, height: 112 });
const heldT = { idle: blatt('idle', 4) }; for (const d of ['SE', 'SW', 'NE', 'NW']) heldT['g' + d] = blatt('g' + d, 8);
const heldM = {}; for (const [k2, t] of Object.entries(heldT)) heldM[k2] = M(t);
const markM = {}; for (const [k2, t] of Object.entries(heldT)) { const m = new B.StandardMaterial('mark' + k2, szn); m.disableLighting = true; m.emissiveColor = new B.Color3(1, 0, 1);
  m.opacityTexture = t; m.transparencyMode = B.Material.MATERIAL_ALPHATEST; m.alphaCutOff = 0.5; m.backFaceCulling = false; markM[k2] = m; }
const held = aufrecht(heldT.idle, { x: 0, y: 0 }, 0, { x: 56, y: 108 }, true, heldM.idle, { width: 112, height: 112 });
// Kontaktschatten (Deckung × 0,4 wie L4: visuell an L2 abgeglichen)
const ks = szene.kontaktschatten; let kontaktHeld = null;
if (ks) { const dt = new B.DynamicTexture('kontakt', 64, szn, false); const x = dt.getContext(), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.clearRect(0, 0, 64, 64); x.fillStyle = g; x.fillRect(0, 0, 64, 64); dt.hasAlpha = true; dt.update();
  const km = new B.StandardMaterial('kontakt', szn); km.diffuseTexture = dt; km.useAlphaFromDiffuseTexture = true; km.disableLighting = true; km.emissiveColor = B.Color3.Black(); km.alpha = ks.deckung * 0.4; km.disableDepthWrite = true;
  const mk = f => { const me = B.MeshBuilder.CreateGround('k', { width: 1, height: 1 }, szn); me.material = km;
    me.userData = { setze: (f2, z) => { const p = plus(welt3({ x: f2.x, y: f2.y + ks.versatz_y_px }, z), [0, 0.006, 0]);
      me.freezeWorldMatrix(B.Matrix.FromValues(ks.breite_px / 64, 0, -ks.breite_px / 64, 0, 0, 1, 0, 0, -ks.hoehe_px / 32, 0, -ks.hoehe_px / 32, 0, p[0], p[1], p[2], 1)); } };
    me.userData.setze(f, 0); return me; };
  if (ks.figuren.includes('roboter')) mk(L.rob); if (ks.figuren.includes('spieler')) kontaktHeld = mk({ x: 0, y: 0 }); }
// Licht (StandardMaterial rechnet im Gammaraum wie Godot Compatibility): Umgebung = Schattenstärke, Sonne = Rest
let du, dv; { const sv = szene.lichtstimmungen.A.schatten_vektor, dx = sv[0] * S * Math.cos(Math.PI / 6) / 32, dy = sv[1] * S * Math.cos(Math.PI / 6) / 16; du = (dx + dy) / 2; dv = (dy - dx) / 2; }
const sonne = new B.DirectionalLight('sonne', new B.Vector3(du, -1, dv).normalize(), szn); sonne.position = new B.Vector3(7 - du * 30, 30, 7 - dv * 30); sonne.specular = B.Color3.Black();
sonne.shadowMinZ = 1; sonne.shadowMaxZ = 90; sonne.autoUpdateExtends = true; sonne.autoCalcShadowZBounds = true; sonne.orthoLeft = -22; sonne.orthoRight = 22; sonne.orthoTop = 22; sonne.orthoBottom = -22;
const sg = new B.ShadowGenerator(4096, sonne); sg.bias = 0.002; sg.usePoissonSampling = false; sg.filter = B.ShadowGenerator.FILTER_NONE;
for (const me of schattenWerfer) sg.addShadowCaster(me, false);
// Abgewandte Quaderseiten nehmen keinen Sonnenschatten (wie L2/L4): receiveShadows = false bereits gesetzt
const punkt = (farbe, weite) => { const l = new B.PointLight('p', B.Vector3.Zero(), szn); l.diffuse = B.Color3.FromHexString(farbe); l.specular = B.Color3.Black(); l.range = weite; l.intensity = 0; return l; };
const auge = punkt('#80d9ff', 1.4); auge.position = V(plus(plus(welt3(L.rob), versatz({ x: 12, y: -80 })), ZUR_KAMERA, 0.6));
const feuerL = punkt('#ff8c2e', 4.2), feuerG = punkt('#ffbf59', 1.0), blitzL = [0, 1, 2, 3].map(() => punkt('#73a6ff', 2.6));
// Funken: Babylon-Partikelsystem
const fx = new B.DynamicTexture('funke', 4, szn, false); { const c = fx.getContext(); c.fillStyle = '#fff'; c.fillRect(0, 0, 4, 4); fx.update(); }
const funken = new B.ParticleSystem('funken', 64, szn); funken.particleTexture = fx; funken.emitter = B.Vector3.Zero();
funken.minSize = funken.maxSize = PS * 1.5; funken.minLifeTime = funken.maxLifeTime = 0.7; funken.emitRate = 34; funken.blendMode = B.ParticleSystem.BLENDMODE_ADD;
funken.color1 = new B.Color4(1, 0.85, 0.45, 1); funken.color2 = new B.Color4(1, 0.6, 0.2, 1); funken.colorDead = new B.Color4(1, 0.35, 0.05, 0);
funken.createSphereEmitter(0.1); funken.minEmitPower = 0.36; funken.maxEmitPower = 0.82; funken.gravity = new B.Vector3(0, 0.25, 0); funken.direction1 = new B.Vector3(-0.3, 1, -0.3); funken.direction2 = new B.Vector3(0.3, 1, 0.3);
funken.renderingGroupId = 1;
// Blitz: drei dauerhafte, aktualisierbare Linien (Neuerzeugung je Frame wäre wegen asynchroner Shader-Kompilierung nie sichtbar)
const blitzLinien = [[0, 0, '#ebf5ff', 1], [1, 0, '#8cb8ff', 0.55], [0, 1, '#8cb8ff', 0.55]].map(([ox, oy, c, a]) => { const l = B.MeshBuilder.CreateLines('b', { points: Array.from({ length: 13 }, () => B.Vector3.Zero()), updatable: true }, szn);
  l.color = B.Color3.FromHexString(c); l.alpha = a; l.renderingGroupId = 1; l.alwaysSelectAsActiveMesh = true; l.userData = { ox, oy }; return l; });
// Kamera
const kam = new B.TargetCamera('kam', B.Vector3.Zero(), szn); kam.mode = B.Camera.ORTHOGRAPHIC_CAMERA;
kam.orthoLeft = -NATIV.w * PS / 2; kam.orthoRight = NATIV.w * PS / 2; kam.orthoTop = NATIV.h * PS / 2; kam.orthoBottom = -NATIV.h * PS / 2; kam.minZ = 0.5; kam.maxZ = 80;
// Babylon dämpft Punktlichter linear (1 − d/Reichweite), Three.js mit 1/d → Stärke visuell an L4 angeglichen
const EFF = 2.2;
let blitzAn = false, animT = 0, blitzT = 0, lichtAlt = '';
const welt = { sp, canvas, renderer: 'Babylon.js ' + B.Engine.Version + ' · WebGL ' + eng.webGLVersion, frame(dt, cam, markiert) {
  animT += dt;
  const mitte = V(welt3({ x: cam.x + 320, y: cam.y + 180 })); kam.position = mitte.add(V(ZUR_KAMERA).scale(25)); kam.setTarget(mitte);
  if (lichtAlt !== sp.licht) { lichtAlt = sp.licht; const ss = szene.lichtstimmungen[sp.licht].schatten_staerke;
    szn.ambientColor = new B.Color3(ss[0], ss[1], ss[2]); sonne.diffuse = new B.Color3(1 - ss[0], 1 - ss[1], 1 - ss[2]); }
  const z = sp.anzeigeZ(), f0 = tileToWorld(sp.anzeige.u + 0.5, sp.anzeige.v + 0.5, z), fuss = { x: Math.round(f0.x), y: Math.round(f0.y) };
  held.position = V(plus(welt3(fuss, z), ZUR_KAMERA, VORZUG)); if (kontaktHeld) kontaktHeld.userData.setze(fuss, z);
  const key = sp.bewegt ? 'g' + sp.blick : 'idle', n = sp.bewegt ? 8 : 4, fr = sp.bewegt ? Math.floor(animT * 10) % 8 : ['SE', 'SW', 'NE', 'NW'].indexOf(sp.blick);
  heldT[key].uOffset = fr / n; held.material = markiert ? markM[key] : heldM[key];
  for (const [id, m] of Object.entries(itemMesh)) m.isVisible = !sp.inventar.includes(id);
  const fb = sp.licht === 'A' ? 1 : (szene.lichtstimmungen.B.effektlicht_faktor ?? 1.8), E = effektPunkte(sp, fuss, L.rob);
  const vorne = p => plus(plus(welt3(fuss, z), versatz({ x: p.x - fuss.x, y: p.y - fuss.y })), ZUR_KAMERA, VORZUG + 0.3);
  const feuer = sp.effekte.feuer && !markiert, fl = 1 + 0.12 * Math.sin(animT * 23) + 0.08 * Math.sin(animT * 37), sw = V(vorne(E.schwert));
  feuerL.intensity = feuer ? EFF * 1.25 * fl * fb : 0; feuerG.intensity = feuer ? EFF * 0.9 * fl * fb : 0; feuerL.position = sw; feuerG.position = sw.clone(); funken.emitter = sw.clone();
  if (feuer && !funken.isStarted()) funken.start(); if (!feuer && funken.isStarted()) funken.stop();
  auge.intensity = markiert ? 0 : EFF * (sp.licht === 'A' ? 0.35 : 0.9);
  const blitz = sp.effekte.blitz > 0 && !markiert, hand = vorne(E.hand), ziel = plus(plus(welt3(L.rob), versatz({ x: 112 * 0.10, y: -112 * 0.64 })), ZUR_KAMERA, VORZUG + 0.3);
  if (!blitz && blitzAn) { blitzLinien.forEach(l => B.MeshBuilder.CreateLines('b', { points: Array.from({ length: 13 }, () => B.Vector3.Zero()), instance: l })); } blitzAn = blitz;
  if (blitz) { blitzT -= dt; if (blitzT <= 0) { blitzT = 0.05; const pts = [hand];
      for (let i = 1; i < 12; i++) { const t = i / 12; pts.push(plus([hand[0] + (ziel[0] - hand[0]) * t, hand[1] + (ziel[1] - hand[1]) * t, hand[2] + (ziel[2] - hand[2]) * t], versatz({ x: (Math.random() - 0.5) * 6, y: (Math.random() - 0.5) * 14 }))); }
      pts.push(ziel); blitzLinien.forEach(l => B.MeshBuilder.CreateLines('b', { points: pts.map(p => V(plus(p, versatz({ x: l.userData.ox, y: l.userData.oy })))), instance: l })); } }
  blitzL.forEach((l, i) => { const t = (i + 0.5) / 4; l.position = V([hand[0] + (ziel[0] - hand[0]) * t, hand[1] + (ziel[1] - hand[1]) * t, hand[2] + (ziel[2] - hand[2]) * t]);
    l.intensity = blitz ? EFF * (i < 3 ? 0.55 : 1.0) * fb * (0.8 + Math.random() * 0.4) : 0; });
  eng.beginFrame(); szn.render(); eng.endFrame();
} };
starte({ lauf: 'L6 Babylon.js', build: BUILD, szene, items, welt });
