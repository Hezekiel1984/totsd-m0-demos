// TotSD M0 – gemeinsame Laufbasis für Web-Läufe ohne eigenes Eingabesystem (L4 Three.js, L6 Babylon.js).
// Oberfläche, Tastatur/Maus (DOM, synchron), Testschnittstelle window.M0, Ausgabefilter und Spielschleife.
// Die Engine liefert nur die Welt: { canvas (640×360 WebGL), renderer, frame(dt, cam, sp, markiert) }.
import { M0Spiel, browserSpeicher, tileToWorld, pickTile, STANDARD_BELEGUNG, ABGEFANGENE_TASTEN } from '../kern/m0kern.js';
import { AusgabeFilter, M0_FILTER_SIGMA } from '../filter/ausgabefilter.js';

export const NATIV = { w: 640, h: 360 };
const J = async p => (await fetch(p, { cache: 'no-store' })).json();
export async function ladeDaten() { const [szene, items] = await Promise.all([J('daten/szene.json'), J('daten/items.json')]); return { szene, items }; }

export function starte({ lauf, build, szene, items, welt }) {
  document.body.insertAdjacentHTML('beforeend', `<div id="hud"></div><div id="inv"></div><div id="msg"></div>
<div id="dlg"><div>Gesamten Spielstand löschen? <button id="m0-bestaetigen">Ja (Enter)</button> <button id="m0-abbrechen">Nein (Esc)</button></div></div>`);
  const sp = welt.sp;
  const cv = document.getElementById('cv'), F = new AusgabeFilter(cv, NATIV.w, NATIV.h); F.setSigmaNativ(M0_FILTER_SIGMA);
  let k = 1, markiert = false;
  const layout = () => { const d = devicePixelRatio || 1; k = Math.max(1, Math.min(Math.floor(innerWidth * d / NATIV.w), Math.floor(innerHeight * d / NATIV.h)));
    F.setScale(k); cv.style.width = NATIV.w * k / d + 'px'; cv.style.height = NATIV.h * k / d + 'px'; };
  addEventListener('resize', layout); layout();
  const $ = id => document.getElementById(id), msg = $('msg'), dlg = $('dlg'), hud = $('hud'), inv = $('inv');
  const zeige = t => { msg.textContent = t || ''; msg.style.display = t ? 'block' : 'none'; };
  if (sp.versionsWarnung) zeige(sp.versionsWarnung);
  const ruecksetzen = ja => { dlg.style.display = 'none'; if (ja) { sp.zuruecksetzen(); zeige(''); } };
  $('m0-bestaetigen').onclick = () => ruecksetzen(true); $('m0-abbrechen').onclick = () => ruecksetzen(false);
  addEventListener('keydown', e => {
    if (ABGEFANGENE_TASTEN.includes(e.code)) e.preventDefault();
    if (dlg.style.display === 'flex') { if (e.code === 'Enter' || e.code === 'NumpadEnter') ruecksetzen(true); if (e.code === 'Escape') ruecksetzen(false); return; }
    const a = STANDARD_BELEGUNG[e.code]; if (!a || e.repeat) return; if (sp.aktion(a) === 'bestaetigen') dlg.style.display = 'flex';
  });
  cv.addEventListener('mousedown', e => { const b = cv.getBoundingClientRect(), cam = sp.kamera();
    const t = pickTile((e.clientX - b.left) / b.width * NATIV.w + cam.x, (e.clientY - b.top) / b.height * NATIV.h + cam.y); sp.klickZiel(t.u, t.v); });
  let fps = 0, ms = 0, n = 0, acc = 0, last = performance.now(), mt;
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.25); last = now; acc += dt; n++; if (acc > 0.5) { fps = n / acc; ms = 1000 * acc / n; acc = 0; n = 0; }
    sp.update(dt); const cam = sp.kamera();
    welt.frame(dt, cam, markiert);
    const st = szene.lichtstimmungen[sp.licht];
    F.setSigmaNativ(sp.filter && !markiert ? M0_FILTER_SIGMA : 0);
    F.setAbstufung({ an: !markiert, toenung: st.toenung, aufhellung: st.aufhellung, verlauf: sp.licht === 'A' ? 0.55 : 0.25, vignette: st.vignette ?? 0.35 });
    F.render(welt.canvas);
    if (sp.meldungen.length) { zeige(sp.meldungen.pop()); sp.meldungen.length = 0; clearTimeout(mt); mt = setTimeout(() => { if (!sp.versionsWarnung) zeige(''); }, 3000); }
    if (!sp.versionsWarnung && msg.textContent.startsWith('Spielstand-Version')) zeige('');
    inv.textContent = 'Inventar\n' + sp.inventarText();
    hud.style.display = sp.overlay ? 'block' : 'none';
    if (sp.overlay) hud.textContent = `${fps.toFixed(0)} FPS · ${ms.toFixed(1)} ms\nintern 640×360 · Faktor ×${k} · Ausgabe ${NATIV.w * k}×${NATIV.h * k}\nFilter ${sp.filter ? 'an' : 'aus'} (σ ${M0_FILTER_SIGMA.toFixed(2)} nativ)\nLicht ${sp.licht}\n${welt.renderer}\nBuild ${build}`;
    M0.bereit = true; requestAnimationFrame(frame);
  }
  window.M0 = {
    version: 1, buildId: build, lauf, renderer: welt.renderer, bereit: false, intern: [NATIV.w, NATIV.h],
    get skalierung() { return k; },
    zustand: () => ({ pos: { ...sp.pos }, blick: sp.blick, inventar: [...sp.inventar], licht: sp.licht, filter: sp.filter, overlay: sp.overlay,
      effekte: { feuer: sp.effekte.feuer, blitz: sp.effekte.blitz > 0 }, versionsWarnung: sp.versionsWarnung, bewegt: sp.inBewegung(),
      gegenstaendeInSzene: sp.gegenstaendeInSzene().map(i => i.id) }),
    gespeichert: () => localStorage.getItem('totsd_m0_save'),
    feldZuBildschirm: (u, v) => { const cam = sp.kamera(), w = tileToWorld(u + 0.5, v + 0.5, sp.raster.hoehe(u, v)), b = cv.getBoundingClientRect();
      return { x: b.left + (w.x - cam.x) / NATIV.w * b.width, y: b.top + (w.y - cam.y) / NATIV.h * b.height }; },
    debugSetze: (u, v, blick) => { sp.pos = { u, v }; sp.anzeige = { u, v }; sp.weg = []; if (blick) sp.blick = blick; },
    debugMarkiereFigur: an => { markiert = !!an; },
    figurRechteck: () => { const cam = sp.kamera(), w = tileToWorld(sp.anzeige.u + 0.5, sp.anzeige.v + 0.5, sp.anzeigeZ()), b = cv.getBoundingClientRect(), s = b.width / NATIV.w;
      return { x: b.left + (w.x - cam.x - 56) * s, y: b.top + (w.y - cam.y - 108) * s, w: 112 * s, h: 112 * s }; },
  };
  requestAnimationFrame(frame);
}

// ---------- Gemeinsame Szenengeometrie für 3D-Läufe (gleiche Projektion wie L2) ----------
export const S = 32 * Math.SQRT2;                 // px je Welteinheit waagerecht
export const PS = 1 / S, VS = 1 / Math.cos(Math.PI / 6), H = 38 / (S * Math.cos(Math.PI / 6));
export const ZUR_KAMERA = [Math.cos(Math.PI / 6) / Math.SQRT2, 0.5, Math.cos(Math.PI / 6) / Math.SQRT2];
export const RECHTS = [Math.SQRT1_2, 0, -Math.SQRT1_2];
export const VORZUG = 0.2;
// 2D-Weltpixel (inkl. -38 px je Stufe) → 3D-Punkt [x=u, y=Höhe, z=v]
export function welt3(p, z = 0) { const y0 = p.y + 38 * z; return [(p.x / 32 + y0 / 16) / 2, z * H, (y0 / 16 - p.x / 32) / 2]; }
export function versatz(o) { return [RECHTS[0] * o.x * PS, -o.y / (S * Math.cos(Math.PI / 6)), RECHTS[2] * o.x * PS]; }
export const plus = (a, b, f = 1) => [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f];
const rnd = s => () => (s = (s * 16807) % 2147483647);

// Szene als engine-neutrale Liste: aufrechte Flächen, flache Bodendeko, Quader, Bogen, Gegenstände
export function szenenListe(szene, items) {
  const L = { aufrecht: [], flach: [], quader: [], bogen: null, items: [], rob: null };
  const qs = rnd(7);
  const auf = (key, fuss2d, anker, wirft, extra = {}) => L.aufrecht.push({ key, fuss2d, anker, wirft, ...extra });
  for (const o of szene.objekte) {
    if (o.art === 'quaderstapel') for (let z = 0; z < o.hoehe; z++) L.quader.push({ u: o.feld[0], v: o.feld[1], z, n: qs() % 6 });
    else if (o.art === 'bogen') L.bogen = { u0: 5, u1: 9, v: 2.5, hoehePx: 150 };
    else if (o.art === 'figur') { const w = tileToWorld(o.pos[0], o.pos[1]); L.rob = { x: w.x, y: w.y + 16 }; }
    else if (['baum', 'rundbauteil', 'fels'].includes(o.art)) {
      const pp = o.pos || [o.feld[0] + 0.5, o.feld[1] + 0.5], w = tileToWorld(pp[0], pp[1]);
      const key = o.art === 'baum' ? ((o.hoehe_px ?? 190) > 180 ? 'baum190' : 'baum170') : o.art === 'fels' ? 'fels' : o.id;
      auf(key, { x: w.x, y: w.y + 16 }, 'fuss', true);
    }
  }
  let n = 0;
  for (const d of szene.deko) for (const p of d.positionen) {
    const w0 = tileToWorld(p[0], p[1]), w = { x: w0.x, y: w0.y + 16 };
    if (d.sprite.startsWith('farn')) auf(n % 3 !== 2 ? 'farn' : 'busch', w, 'fuss2', false);
    else if (d.sprite.startsWith('wurzeln')) L.flach.push({ key: n % 3 === 0 ? 'moos' : 'wurzeln' + (n % 2), mitte2d: w });
    else auf('efeu', { x: w0.x - 10, y: w0.y + 30 }, 'fuss', false);
    n++;
  }
  for (const p of [[-2.5, 4], [-2, 8], [4, -2.5], [8, -2.2], [-1.5, -1.5], [15.5, 4], [5, 15.5], [15.5, 11], [11, 15.5]]) { const w = tileToWorld(p[0], p[1]); auf('baum190', { x: w.x, y: w.y + 16 }, 'fuss', true); }
  const r = rnd(5);
  for (let i = 0; i < 44; i++) { const a = (r() % 1000) / 1000 * 15 - 1, rs = r(), p2 = [[-0.6, a], [a, -0.6], [13.6, a], [a, 13.6]][rs % 4], w = tileToWorld(p2[0], p2[1]);
    auf(['farn', 'busch', 'busch_a02', 'farn'][rs % 4], { x: w.x, y: w.y + 16 }, 'fuss2', false); }
  for (const i of items.items) { const w = tileToWorld(i.platz[0] + 0.5, i.platz[1] + 0.5); L.items.push({ id: i.id, key: i.sprite, fuss2d: w }); }
  return L;
}
// Ankerregel: 'fuss' = Mitte unten, 'fuss2' = Mitte, 2 px über unten
export const anker = (art, w, h) => art === 'fuss' ? { x: w / 2, y: h } : art === 'fuss2' ? { x: w / 2, y: h - 2 } : art;
export const BILDER = {
  bogen_front: '3d/bogen_front_128x150.png', boden: '3d/boden_welt.png', baum190: 'vegetation/baum_190.png', baum170: 'vegetation/baum_170.png',
  fels: 'vegetation/fels_34.png', busch_a02: 'vegetation/busch_a02_60.png', farn: 'umgebung/farn.png', busch: 'umgebung/busch.png', moos: 'umgebung/moos_boden.png',
  wurzeln0: 'umgebung/wurzeln_0.png', wurzeln1: 'umgebung/wurzeln_1.png', efeu: 'umgebung/efeu_vorhang.png',
  saeule_hoch: 'umgebung/saeule_hoch.png', saeule_stumpf: 'umgebung/saeule_stumpf.png', saeulentrommel: 'umgebung/saeulentrommel_liegend.png', brunnen: 'umgebung/brunnen_rund.png',
  gegenstand_a: 'gegenstaende/gegenstand_a.png', gegenstand_b: 'gegenstaende/gegenstand_b.png',
  rob: 'figuren/roboter/idle_SE_SW.png', idle: 'figuren/spielfigur/idle_SE_SW_NE_NW.png',
  gSE: 'figuren/spielfigur/gehen_SE_8x.png', gSW: 'figuren/spielfigur/gehen_SW_8x.png', gNE: 'figuren/spielfigur/gehen_NE_8x.png', gNW: 'figuren/spielfigur/gehen_NW_8x.png',
};
for (let i = 0; i < 6; i++) for (const s of ['oben', 'links', 'rechts']) BILDER[`q${i}_${s}`] = `3d/quader_${i}_${s}.png`;
export { M0Spiel, browserSpeicher, tileToWorld };
// Gemeinsame Effektgeometrie (2D-Weltpixel), wie L1/L2
export function effektPunkte(sp, fuss, rob) {
  const seite = ['SW', 'NW'].includes(sp.blick) ? -1 : 1;
  return { hand: { x: fuss.x + 16 * seite, y: fuss.y - 46 }, schwert: { x: fuss.x - 14 * seite, y: fuss.y - 40 }, ziel: { x: rob.x + 112 * 0.10, y: rob.y - 112 * 0.64 } };
}
