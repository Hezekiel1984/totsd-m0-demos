// TotSD M0 – Lauf L3: Phaser 4, 2D-Sprites isometrisch (2:1-Dimetrie) mit Phaser-Licht und -Filtern.
// Gemeinsamer Spielkern (kern/m0kern.js) und gemeinsamer Ausgabefilter (filter/ausgabefilter.js) unverändert.
// Phaser rendert nativ 640 × 360; der Ausgabefilter skaliert ganzzahlig ×k und glättet (TP-01a, σ 0,18 nativ).
// Wegwerf-Testcode für M0, keine Festlegung für T22.
import Phaser from '../vendor/phaser.esm.min.js';
import { M0Spiel, browserSpeicher, tileToWorld, pickTile, STANDARD_BELEGUNG, ABGEFANGENE_TASTEN } from '../kern/m0kern.js';
import { AusgabeFilter, M0_FILTER_SIGMA } from '../filter/ausgabefilter.js';

const BUILD = 'm0-L3-phaser-20261211-01';
const NATIV = { w: 640, h: 360 };
const KX = 1.05, KY = 0.30;                       // Schattenrichtung wie compose2.py / L1
// Feuerlicht: Phaser-Lichter wirken breiter als Godot-2D-Licht; Faktor auf den Helligkeitsanstieg von L1 in F12 abgeglichen
const FEUER = 0.3;
const SCHATTEN = { farbe: 0x1a1433, staerke: 0.62 }; // wie L1 (schatten.gdshader)
const J = async p => (await fetch(p, { cache: 'no-store' })).json();
const [szene, items] = await Promise.all([J('daten/szene.json'), J('daten/items.json')]);
const sp = new M0Spiel(szene, items, browserSpeicher());

// ---------- Ausgabe ----------
const cv = document.getElementById('cv'), F = new AusgabeFilter(cv, NATIV.w, NATIV.h); F.setSigmaNativ(M0_FILTER_SIGMA);
let k = 1, markiert = false;
function layout() { const d = devicePixelRatio || 1; k = Math.max(1, Math.min(Math.floor(innerWidth * d / NATIV.w), Math.floor(innerHeight * d / NATIV.h)));
  F.setScale(k); cv.style.width = NATIV.w * k / d + 'px'; cv.style.height = NATIV.h * k / d + 'px'; }
addEventListener('resize', layout); layout();

// ---------- Hilfen ----------
const rnd = s => () => (s = (s * 16807) % 2147483647);
const P = 'paket/';
const BILDER = {
  bogen: 'umgebung/bogen_2zu1.png', bogen_front: '3d/bogen_front_128x150.png', baum190: 'vegetation/baum_190.png', baum170: 'vegetation/baum_170.png',
  fels: 'vegetation/fels_34.png', busch_a02: 'vegetation/busch_a02_60.png', farn: 'umgebung/farn.png', busch: 'umgebung/busch.png', moos: 'umgebung/moos_boden.png',
  wurzeln0: 'umgebung/wurzeln_0.png', wurzeln1: 'umgebung/wurzeln_1.png', efeu: 'umgebung/efeu_vorhang.png',
  saeule_hoch: 'umgebung/saeule_hoch.png', saeule_stumpf: 'umgebung/saeule_stumpf.png', saeulentrommel: 'umgebung/saeulentrommel_liegend.png', brunnen: 'umgebung/brunnen_rund.png',
  gegenstand_a: 'gegenstaende/gegenstand_a.png', gegenstand_b: 'gegenstaende/gegenstand_b.png',
};
for (let i = 0; i < 6; i++) BILDER['q' + i] = `umgebung/quader_${i}.png`;
for (const b of ['stone_aged', 'stone_cracked', 'stone_stained', 'grass_aged', 'grass_clean', 'earth_aged']) BILDER['f_' + b] = `boden/floor_${b}.png`;
const BLAETTER = { rob: 'figuren/roboter/idle_SE_SW.png', idle: 'figuren/spielfigur/idle_SE_SW_NE_NW.png' };
for (const d of ['SE', 'SW', 'NE', 'NW']) BLAETTER['g' + d] = `figuren/spielfigur/gehen_${d}_8x.png`;
const IDLE = { SE: 0, SW: 1, NE: 2, NW: 3 };

// Gescherte Schattensilhouette (weiß) eines Bildausschnitts; Rückgabe Canvas und Ursprung (Fußpunkt im Canvas)
function silhouette(src, sx, sy, w, h, ax, ay) {
  const ox = Math.ceil(ax + KX * (h - ay)) + 2, oy = Math.ceil(KY * (h - ay)) + 2;
  const c = document.createElement('canvas'); c.width = Math.ceil(w + KX * h) + 4; c.height = Math.ceil(KY * h) + 4;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
  x.setTransform(1, 0, -KX, -KY, ox - ax + KX * ay, oy + KY * ay); x.drawImage(src, sx, sy, w, h, 0, 0, w, h);
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  return { c, ox, oy };
}

class Welt extends Phaser.Scene {
  constructor() { super('welt'); }
  preload() {
    for (const [k2, p] of Object.entries(BILDER)) this.load.image(k2, P + p);
    for (const [k2, p] of Object.entries(BLAETTER)) this.load.spritesheet(k2, P + p, { frameWidth: 112, frameHeight: 112 });
  }
  create() {
    const S = this; this.lights.enable(); this.lights.setAmbientColor(0xffffff);
    this.statisch = [];                                   // Schattenquellen: [Silhouette, Fußpunkt]
    this.schattenCache = {};
    // Boden einmal in eine DynamicTexture (27 × 27 Felder, gleiche Zufallsfolge wie alle Läufe)
    const r = rnd(11), B0 = { x: -32 * 26 - 33, y: 16 * -12 - 65 };
    const boden = this.textures.addDynamicTexture('boden', 32 * 52 + 70, 16 * 52 + 100);
    for (let u = -6; u < 21; u++) for (let v = -6; v < 21; v++) {
      const d = Math.max(Math.abs(u - 6.5), Math.abs(v - 7)), g = ['grass_aged', 'grass_clean', 'earth_aged'], st = ['stone_aged', 'stone_cracked', 'stone_stained'];
      const kd = (d > 4.3 ? g : st)[Math.floor(r() / 2147483647 * 3)], w = tileToWorld(u, v);
      boden.stamp('f_' + kd, undefined, w.x - 33 - B0.x, w.y - 65 - B0.y, { originX: 0, originY: 0 });
    }
    boden.render();
    this.add.image(B0.x, B0.y, 'boden').setOrigin(0, 0).setDepth(-5000).setLighting(true);
    // Schattenebene (Vereinigung aller Silhouetten, weichgezeichnet mit Phaser-Blur)
    // nur der sichtbare Ausschnitt (+ Rand für den Weichzeichner), folgt der Kamera
    this.schatten = this.textures.addDynamicTexture('schatten', NATIV.w + 16, NATIV.h + 16); this.S0 = { x: 0, y: 0 };
    this.schattenBild = this.add.image(0, 0, 'schatten').setOrigin(0, 0).setDepth(-3500).setTint(SCHATTEN.farbe).setAlpha(SCHATTEN.staerke);
    this.schattenBild.enableFilters(); this.schattenBild.filters.internal.addBlur(0, 1, 1, 1.0);
    // Objekte
    const qs = rnd(7);
    const spr = (key, frame, fuss, anker, tiefe, wirft) => {
      const im = this.add.image(Math.round(fuss.x), Math.round(fuss.y), key, frame).setOrigin(anker.x / (frame !== undefined ? 112 : this.textures.get(key).source[0].width),
        anker.y / (frame !== undefined ? 112 : this.textures.get(key).source[0].height)).setDepth(tiefe).setLighting(true);
      if (wirft) this.statisch.push([this.sil(key, frame, anker), fuss]);
      return im;
    };
    this.spr = spr;
    for (const o of szene.objekte) {
      if (o.art === 'quaderstapel') for (let z = 0; z < o.hoehe; z++) {
        const n = qs() % 6, fu = o.feld[0], fv = o.feld[1];
        spr('q' + n, undefined, tileToWorld(fu + 0.5, fv + 0.5, z), { x: 32, y: 55 }, fu + fv + 1.0 + z * 0.01, true);
      } else if (o.art === 'bogen') this.bogen();
      else if (o.art === 'figur') { this.robFuss = { x: tileToWorld(o.pos[0], o.pos[1]).x, y: tileToWorld(o.pos[0], o.pos[1]).y + 16 };
        spr('rob', 0, this.robFuss, { x: 56, y: 108 }, o.pos[0] + o.pos[1] + 0.4, true); }
      else if (['baum', 'rundbauteil', 'fels'].includes(o.art)) {
        const pp = o.pos || [o.feld[0] + 0.5, o.feld[1] + 0.5];
        const key = o.art === 'baum' ? ((o.hoehe_px ?? 190) > 180 ? 'baum190' : 'baum170') : o.art === 'fels' ? 'fels' : o.id;
        const t = this.textures.get(key).source[0], w = tileToWorld(pp[0], pp[1]);
        spr(key, undefined, { x: w.x, y: w.y + 16 }, { x: t.width / 2, y: t.height }, pp[0] + pp[1] + 0.45, true);
      }
    }
    this.deko();
    this.itemBilder = {};
    for (const i of items.items) { const w = tileToWorld(i.platz[0] + 0.5, i.platz[1] + 0.5);
      this.itemBilder[i.id] = spr(i.sprite, undefined, w, { x: 12, y: 20 }, i.platz[0] + i.platz[1] + 1.2, false); }
    // Kontaktschatten (szene.kontaktschatten, für alle Läufe gleich)
    const ks = szene.kontaktschatten;
    if (ks) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
      this.textures.addCanvas('kontakt', c);
      const mk = (fuss, tiefe) => this.add.image(fuss.x, fuss.y + ks.versatz_y_px, 'kontakt').setScale(ks.breite_px / 64, ks.hoehe_px / 64).setAlpha(ks.deckung).setDepth(tiefe);
      if (ks.figuren.includes('roboter')) mk(this.robFuss, 4.0 + 6.4 + 0.4 - 0.001);
      if (ks.figuren.includes('spieler')) this.kontaktHeld = mk({ x: 0, y: 0 }, 0); }
    // Spielfigur
    this.held = this.add.image(0, 0, 'idle', 0).setOrigin(56 / 112, 108 / 112).setLighting(true);
    // Licht: Roboterauge (TP-07), Feuer (Taste 1), Blitz (Taste 2) als Phaser-Lichter
    this.auge = this.lights.addLight(this.robFuss.x + 12, this.robFuss.y - 80, 128, 0x80d9ff, 0.35);
    this.feuerLicht = this.lights.addLight(0, 0, 192, 0xff8c2e, 0); this.feuerGlut = this.lights.addLight(0, 0, 45, 0xffbf59, 0);
    this.blitzLichter = [0, 1, 2, 3].map(() => this.lights.addLight(0, 0, 115, 0x73a6ff, 0));
    for (const l of [this.auge, this.feuerLicht, this.feuerGlut, ...this.blitzLichter]) l.z = l.radius * 0.6;
    const fc = document.createElement('canvas'); fc.width = fc.height = 2; const fx = fc.getContext('2d'); fx.fillStyle = '#fff'; fx.fillRect(0, 0, 2, 2); this.textures.addCanvas('funke', fc);
    this.funken = this.add.particles(0, 0, 'funke', { lifespan: 700, speed: { min: 14, max: 32 }, angle: { min: -90 - 35, max: -90 + 35 }, gravityY: -10,
      scale: { min: 0.5, max: 1.0 }, color: [0xffd973, 0xff590d], alpha: { start: 1, end: 0 }, frequency: 1000 / 34, emitZone: { type: 'random', source: new Phaser.Geom.Circle(0, 0, 4) },
      blendMode: 'ADD', emitting: false });
    // Blitz: Linie mit Phaser-Glow-Filter
    // Befund Sitzung 3: Phaser-Glow-Filter auf Graphics bleibt unter SwiftShader unsichtbar (auch mit filtersFocusContext);
    // daher wie L1 Glanzlinie + Kernlinie. Mit ?glow lässt sich der Filter auf echter GPU prüfen.
    this.blitz = this.add.graphics(); if (location.search.includes('glow')) { this.blitz.enableFilters(); this.blitz.filters.internal.addGlow(0x8cb8ff, 3, 0, 1, false, 8, 6); }
    this.blitzT = 0; this.animT = 0; this.licht_alt = '';
    // Eingabe über Phaser (Tastatur); Maus über die Ausgabefläche (DOM), da Phaser-Canvas verborgen ist
    const KC = Phaser.Input.Keyboard.KeyCodes, CODE = { KeyW: KC.W, KeyA: KC.A, KeyS: KC.S, KeyD: KC.D, KeyE: KC.E, KeyL: KC.L, Digit1: KC.ONE, Digit2: KC.TWO, F3: KC.F3, F4: KC.F4, F9: KC.F9 };
    this.input.keyboard.addCapture(ABGEFANGENE_TASTEN.map(c => CODE[c]).filter(Boolean));
    this.input.keyboard.on('keydown', e => taste(e.code));
    this.game.events.on('postrender', () => nachBild());
  }
  sil(key, frame, anker) {
    const id = key + '/' + (frame ?? '-');
    if (!this.schattenCache[id]) { const src = this.textures.get(key).getSourceImage();
      const fw = frame !== undefined ? 112 : src.width, fh = frame !== undefined ? 112 : src.height, sx = frame !== undefined ? frame * 112 : 0;
      const s = silhouette(src, sx, 0, fw, fh, anker.x, anker.y); s.key = 'sil:' + id; this.textures.addCanvas(s.key, s.c); this.schattenCache[id] = s; }
    return this.schattenCache[id];
  }
  bogen() {
    const t = this.textures.get('bogen').source[0], links = tileToWorld(5.0, 2.5);
    for (let i = 0; i < t.width; i += 8)
      this.add.image(links.x, links.y - 160, 'bogen').setOrigin(0, 0).setCrop(i, 0, 8, t.height).setDepth(5.0 + (i + 4) / 32 + 2.5 + 0.5).setLighting(true);
    const front = this.textures.get('bogen_front').getSourceImage();
    for (let i = 0; i < 128; i += 8) {
      const s = silhouette(front, i, 0, 8, 150, 4, 150); s.key = 'sil:bogen' + i; this.textures.addCanvas(s.key, s.c);
      this.statisch.push([s, { x: links.x + i + 4, y: links.y + 0.5 * (i + 4) }]);
    }
  }
  deko() {
    let n = 0;
    for (const d of szene.deko) for (const p of d.positionen) {
      const w0 = tileToWorld(p[0], p[1]), w = { x: w0.x, y: w0.y + 16 };
      if (d.sprite.startsWith('farn')) { const key = n % 3 !== 2 ? 'farn' : 'busch', t = this.textures.get(key).source[0];
        this.spr(key, undefined, w, { x: t.width / 2, y: t.height - 2 }, p[0] + p[1] + 0.3, false); }
      else if (d.sprite.startsWith('wurzeln')) { const key = n % 3 === 0 ? 'moos' : 'wurzeln' + (n % 2), t = this.textures.get(key).source[0];
        this.spr(key, undefined, w, { x: t.width / 2, y: t.height / 2 }, -3400, false); }
      else { const t = this.textures.get('efeu').source[0]; this.spr('efeu', undefined, { x: w0.x - 10, y: w0.y + 30 }, { x: t.width / 2, y: t.height }, p[0] + p[1] + 1.55, false); }
      n++;
    }
    for (const p of [[-2.5, 4], [-2, 8], [4, -2.5], [8, -2.2], [-1.5, -1.5], [15.5, 4], [5, 15.5], [15.5, 11], [11, 15.5]]) {
      const t = this.textures.get('baum190').source[0], w = tileToWorld(p[0], p[1]);
      this.spr('baum190', undefined, { x: w.x, y: w.y + 16 }, { x: t.width / 2, y: t.height }, p[0] + p[1] + 0.45, true);
    }
    const r = rnd(5);
    for (let i = 0; i < 44; i++) {
      const a = (r() % 1000) / 1000 * 15 - 1, rs = r(), seite = rs % 4;
      const p2 = [[-0.6, a], [a, -0.6], [13.6, a], [a, 13.6]][seite], key = ['farn', 'busch', 'busch_a02', 'farn'][rs % 4], t = this.textures.get(key).source[0], w = tileToWorld(p2[0], p2[1]);
      this.spr(key, undefined, { x: w.x, y: w.y + 16 }, { x: t.width / 2, y: t.height - 2 }, p2[0] + p2[1] + 0.3, false);
    }
  }
  update(time, delta) {
    // echte verstrichene Zeit statt Phaser-delta (Phaser glättet und begrenzt delta bei niedriger Bildrate); Obergrenze 0,25 s wie L1/L2
    const jetzt = performance.now(), dt = Math.min((jetzt - (this.tAlt ?? jetzt)) / 1000, 0.25); this.tAlt = jetzt; sp.update(dt); this.animT += dt;
    const cam = sp.kamera(); this.cameras.main.setScroll(cam.x, cam.y);
    // Spielfigur
    const z = sp.anzeigeZ(), f0 = tileToWorld(sp.anzeige.u + 0.5, sp.anzeige.v + 0.5, z), fuss = { x: Math.round(f0.x), y: Math.round(f0.y) };
    const key = sp.bewegt ? 'g' + sp.blick : 'idle', frame = sp.bewegt ? Math.floor(this.animT * 10) % 8 : IDLE[sp.blick];
    this.held.setTexture(key, frame).setPosition(fuss.x, fuss.y).setDepth(sp.anzeige.u + sp.anzeige.v + 1.3 + z * 0.01);
    if (this.kontaktHeld) this.kontaktHeld.setPosition(fuss.x, fuss.y + szene.kontaktschatten.versatz_y_px).setDepth(this.held.depth - 0.001);
    if (markiert) this.held.setLighting(false).setTint(0xff00ff).setTintMode(Phaser.TintModes.FILL);
    else this.held.setLighting(true).clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    for (const [id, im] of Object.entries(this.itemBilder)) im.setVisible(!sp.inventar.includes(id));
    // Schatten: statisch + Figur (Vereinigung)
    const s = this.sil(key, frame, { x: 56, y: 108 });
    this.S0 = { x: cam.x - 8, y: cam.y - 8 }; this.schattenBild.setPosition(this.S0.x, this.S0.y); this.schatten.clear();
    for (const [ss, f] of this.statisch) if (f.x - ss.ox < this.S0.x + NATIV.w + 16 && f.x - ss.ox + ss.c.width > this.S0.x && f.y - ss.oy < this.S0.y + NATIV.h + 16 && f.y - ss.oy + ss.c.height > this.S0.y) this.schatten.stamp(ss.key, undefined, Math.round(f.x) - ss.ox - this.S0.x, Math.round(f.y) - ss.oy - this.S0.y, { originX: 0, originY: 0 });
    this.schatten.draw(s.key, fuss.x - s.ox - this.S0.x, fuss.y - s.oy - this.S0.y); this.schatten.render();
    // Effekte (TP-13); in Stimmung B wirken Effektlicht und Lichtquelle stärker
    const fb = sp.licht === 'A' ? 1 : (szene.lichtstimmungen.B.effektlicht_faktor ?? 1.8);
    const seite = ['SW', 'NW'].includes(sp.blick) ? -1 : 1;
    const hand = { x: fuss.x + 16 * seite, y: fuss.y - 46 }, schwert = { x: fuss.x - 14 * seite, y: fuss.y - 40 };
    const feuer = sp.effekte.feuer && !markiert;
    if (feuer) { const fl = 1 + 0.12 * Math.sin(this.animT * 23) + 0.08 * Math.sin(this.animT * 37);
      this.feuerLicht.setPosition(schwert.x, schwert.y).setIntensity(1.25 * FEUER * fl * fb); this.feuerGlut.setPosition(schwert.x, schwert.y).setIntensity(0.9 * FEUER * fl * fb);
      this.funken.setPosition(schwert.x, schwert.y).setDepth(this.held.depth + 0.01); if (!this.funken.emitting) this.funken.start(); }
    else { this.feuerLicht.setIntensity(0); this.feuerGlut.setIntensity(0); if (this.funken.emitting) this.funken.stop(); }
    this.auge.setIntensity(markiert ? 0 : (sp.licht === 'A' ? 0.35 : 0.9));
    const blitz = sp.effekte.blitz > 0 && !markiert, ziel = { x: this.robFuss.x + 112 * 0.10, y: this.robFuss.y - 112 * 0.64 };
    this.blitz.setVisible(blitz);
    if (blitz) { this.blitzT -= dt;
      if (this.blitzT <= 0) { this.blitzT = 0.05; const pts = [hand];
        for (let i = 1; i < 12; i++) { const t = i / 12; pts.push({ x: hand.x + (ziel.x - hand.x) * t + Phaser.Math.FloatBetween(-3, 3), y: hand.y + (ziel.y - hand.y) * t + Phaser.Math.FloatBetween(-7, 7) }); }
        pts.push(ziel); const vp = pts.map(p => new Phaser.Math.Vector2(p.x, p.y));
        this.blitz.clear().lineStyle(5, 0x8cb8ff, 0.55).strokePoints(vp).lineStyle(1.6, 0xebf5ff, 1).strokePoints(vp);
        this.blitz.setDepth(Math.max(this.held.depth, 10.8) + 0.02); } }
    this.blitzLichter.forEach((bl, i) => { if (blitz) { const t = (i + 0.5) / 4; bl.setPosition(hand.x + (ziel.x - hand.x) * t, hand.y + (ziel.y - hand.y) * t).setIntensity((i < 3 ? 0.55 : 1.0) * fb * Phaser.Math.FloatBetween(0.8, 1.2)); } else bl.setIntensity(0); });
    // Ausgabe: Filter und Abstufung der Lichtstimmung
    const st = szene.lichtstimmungen[sp.licht];
    F.setSigmaNativ(sp.filter && !markiert ? M0_FILTER_SIGMA : 0);
    F.setAbstufung({ an: !markiert, toenung: st.toenung, aufhellung: st.aufhellung, verlauf: sp.licht === 'A' ? 0.55 : 0.25, vignette: st.vignette ?? 0.35 });
    oberflaeche();
  }
}

// ---------- Oberfläche ----------
const msg = document.getElementById('msg'), dlg = document.getElementById('dlg'), hud = document.getElementById('hud'), inv = document.getElementById('inv');
const zeige = t => { msg.textContent = t || ''; msg.style.display = t ? 'block' : 'none'; };
if (sp.versionsWarnung) zeige(sp.versionsWarnung);
const ruecksetzen = ja => { dlg.style.display = 'none'; if (ja) { sp.zuruecksetzen(); zeige(''); } };
document.getElementById('m0-bestaetigen').onclick = () => ruecksetzen(true); document.getElementById('m0-abbrechen').onclick = () => ruecksetzen(false);
// Zählen ohne preventDefault: Phaser verwirft Ereignisse mit defaultPrevented; das Abfangen übernimmt Phaser (addCapture)
addEventListener('keydown', () => { M0._ein++; }, true);
function taste(code) {
  if (dlg.style.display === 'flex') { if (code === 'Enter' || code === 'NumpadEnter') ruecksetzen(true); if (code === 'Escape') ruecksetzen(false); return; }
  const a = STANDARD_BELEGUNG[code]; if (!a) return; const r = sp.aktion(a); if (r === 'bestaetigen') dlg.style.display = 'flex';
}
cv.addEventListener('mousedown', e => { M0._ein++; const b = cv.getBoundingClientRect(), cam = sp.kamera();
  const t = pickTile((e.clientX - b.left) / b.width * NATIV.w + cam.x, (e.clientY - b.top) / b.height * NATIV.h + cam.y); sp.klickZiel(t.u, t.v); });
let fps = 0, ms = 0, n = 0, acc = 0, last = performance.now();
function oberflaeche() {
  const now = performance.now(), dt = (now - last) / 1000; last = now; acc += dt; n++; if (acc > 0.5) { fps = n / acc; ms = 1000 * acc / n; acc = 0; n = 0; }
  if (sp.meldungen.length) { zeige(sp.meldungen.pop()); sp.meldungen.length = 0; setTimeout(() => { if (!sp.versionsWarnung) zeige(''); }, 3000); }
  if (!sp.versionsWarnung && msg.textContent.startsWith('Spielstand-Version')) zeige('');
  inv.textContent = 'Inventar\n' + sp.inventarText();
  hud.style.display = sp.overlay ? 'block' : 'none';
  if (sp.overlay) hud.textContent = `${fps.toFixed(0)} FPS · ${ms.toFixed(1)} ms\nintern 640×360 · Faktor ×${k} · Ausgabe ${NATIV.w * k}×${NATIV.h * k}\nFilter ${sp.filter ? 'an' : 'aus'} (σ ${M0_FILTER_SIGMA.toFixed(2)} nativ)\nLicht ${sp.licht}\n${M0.renderer}\nPhaser ${Phaser.VERSION}\nBuild ${BUILD}`;
}
function nachBild() { F.render(game.canvas); M0._verarbeitet = M0._ein; M0.bereit = true; }

// ---------- Testschnittstelle (gemeinsam/TESTSCHNITTSTELLE.md) ----------
window.M0 = {
  version: 1, buildId: BUILD, lauf: 'L3 Phaser 4', renderer: 'WebGL2', bereit: false, intern: [NATIV.w, NATIV.h], _ein: 0, _verarbeitet: 0,
  get skalierung() { return k; },
  eingabeOffen: () => M0._ein > M0._verarbeitet,
  zustand: () => ({ pos: { ...sp.pos }, blick: sp.blick, inventar: [...sp.inventar], licht: sp.licht, filter: sp.filter, overlay: sp.overlay,
    effekte: { feuer: sp.effekte.feuer, blitz: sp.effekte.blitz > 0 }, versionsWarnung: sp.versionsWarnung, bewegt: sp.inBewegung() || M0._ein > M0._verarbeitet,
    gegenstaendeInSzene: sp.gegenstaendeInSzene().map(i => i.id) }),
  gespeichert: () => localStorage.getItem('totsd_m0_save'),
  feldZuBildschirm: (u, v) => { const cam = sp.kamera(), w = tileToWorld(u + 0.5, v + 0.5, sp.raster.hoehe(u, v)), b = cv.getBoundingClientRect();
    return { x: b.left + (w.x - cam.x) / NATIV.w * b.width, y: b.top + (w.y - cam.y) / NATIV.h * b.height }; },
  debugSetze: (u, v, blick) => { M0._ein++; sp.pos = { u, v }; sp.anzeige = { u, v }; sp.weg = []; if (blick) sp.blick = blick; },
  debugMarkiereFigur: an => { M0._ein++; markiert = !!an; },
  figurRechteck: () => { const cam = sp.kamera(), w = tileToWorld(sp.anzeige.u + 0.5, sp.anzeige.v + 0.5, sp.anzeigeZ()), b = cv.getBoundingClientRect(), s = b.width / NATIV.w;
    return { x: b.left + (w.x - cam.x - 56) * s, y: b.top + (w.y - cam.y - 108) * s, w: 112 * s, h: 112 * s }; },
};

const game = new Phaser.Game({
  type: Phaser.WEBGL, width: NATIV.w, height: NATIV.h, parent: 'phaser', pixelArt: true, roundPixels: true, antialias: false,
  backgroundColor: '#262c1e', banner: false, audio: { noAudio: true }, scene: Welt,
  render: { preserveDrawingBuffer: true },
  callbacks: { postBoot: g => { const gl = g.renderer.gl, d = gl.getExtension('WEBGL_debug_renderer_info');
    M0.renderer = (d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'WebGL2') + ' · Phaser ' + Phaser.VERSION; } },
});
