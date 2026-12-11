// TotSD M0 – engine-unabhängiger Spielkern (Anforderung D-01, D-03, D-05 des T22-Katalogs).
// Wegwerf-Testcode für M0 (T26-ENT-001 B2). Keine Festlegung für T22-ENT-002, T23 oder T25.
// Enthält: Projektion, Raster mit Kollision und Höhenstufen, Wegfindung, Spielzustand,
// Gegenstände aus Datendatei, Speichern/Laden/Zurücksetzen mit Versionskennung, Aktionsbelegung,
// feste Simulationsschrittweite. Darstellung, Eingabegeräte und Speicherort liefert der Lauf.

export const SAVE_VERSION = 'm0-0.1';           // TP-09
export const SAVE_KEY = 'totsd_m0_save';          // Schlüssel im Browser-Speicher
export const SIM_DT = 1 / 60;                     // feste Simulationsschrittweite (D-03)
export const TILE_W = 64, TILE_H = 32, STEP_PX = 38;

// ---------- Projektion (2:1-Dimetrie, TP-02) ----------
export const tileToWorld = (u, v, z = 0) => ({ x: 32 * (u - v), y: 16 * (u + v) - z * STEP_PX });
export function worldToTile(x, y) {           // Bodenebene z = 0, Ergebnis kontinuierlich
  const a = x / 32, b = y / 16;                 // a = u - v, b = u + v
  return { u: (a + b) / 2, v: (b - a) / 2 };
}
// Feldmitte liegt bei (u + 0.5, v + 0.5); Klick auf Bodenpunkt -> Feldindex
export const pickTile = (x, y) => { const t = worldToTile(x, y); return { u: Math.floor(t.u), v: Math.floor(t.v) }; };
export const depthKey = (u, v, z = 0) => (u + v) + z * 0.01;

// ---------- Richtungen ----------
// Bildschirmrichtungen der Sprites: SE = +u, NW = -u, SW = +v, NE = -v
export const DIRS = { SE: [1, 0], NW: [-1, 0], SW: [0, 1], NE: [0, -1] };
export function dirFromDelta(du, dv) {
  if (Math.abs(du) >= Math.abs(dv)) return du >= 0 ? 'SE' : 'NW';
  return dv >= 0 ? 'SW' : 'NE';
}

// ---------- Raster ----------
export class Raster {
  constructor(szene) {
    const r = szene.raster; this.u0 = r.u_min; this.v0 = r.v_min; this.w = r.breite; this.h = r.hoehe;
    this.block = new Uint8Array(this.w * this.h); this.z = new Uint8Array(this.w * this.h);
    for (let u = this.u0; u < this.u0 + this.w; u++) for (let v = this.v0; v < this.v0 + this.h; v++)
      if (u === this.u0 || v === this.v0 || u === this.u0 + this.w - 1 || v === this.v0 + this.h - 1) this.set(u, v, 1);
    for (const o of szene.objekte) {
      if (o.art === 'bogen') { for (const [u, v] of o.blockiert) this.set(u, v, 1); continue; }
      if (!o.feld) continue;
      const [u, v] = o.feld;
      if (o.begehbar) this.z[this.i(u, v)] = o.hoehe || 1; else this.set(u, v, 1);
    }
  }
  i(u, v) { return (v - this.v0) * this.w + (u - this.u0); }
  inside(u, v) { return u >= this.u0 && v >= this.v0 && u < this.u0 + this.w && v < this.v0 + this.h; }
  set(u, v, b) { if (this.inside(u, v)) this.block[this.i(u, v)] = b; }
  frei(u, v) { return this.inside(u, v) && !this.block[this.i(u, v)]; }
  hoehe(u, v) { return this.inside(u, v) ? this.z[this.i(u, v)] : 0; }
  // Übergang erlaubt bei Höhenunterschied höchstens 1 (Stufe)
  passierbar(u0, v0, u1, v1) { return this.frei(u1, v1) && Math.abs(this.hoehe(u1, v1) - this.hoehe(u0, v0)) <= 1; }
  // A* in vier Richtungen (C-04)
  weg(start, ziel) {
    if (!this.frei(ziel.u, ziel.v)) return null;
    const key = (u, v) => this.i(u, v), h = (u, v) => Math.abs(u - ziel.u) + Math.abs(v - ziel.v);
    const open = [[h(start.u, start.v), 0, start.u, start.v]], from = new Map(), g = new Map([[key(start.u, start.v), 0]]);
    while (open.length) {
      open.sort((a, b) => a[0] - b[0]); const [, gc, u, v] = open.shift();
      if (u === ziel.u && v === ziel.v) {
        const p = [{ u, v }]; let k = key(u, v);
        while (from.has(k)) { const q = from.get(k); p.unshift(q); k = key(q.u, q.v); }
        return p.slice(1);
      }
      for (const [du, dv] of Object.values(DIRS)) {
        const nu = u + du, nv = v + dv; if (!this.passierbar(u, v, nu, nv)) continue;
        const nk = key(nu, nv), ng = gc + 1;
        if (ng < (g.get(nk) ?? 1e9)) { g.set(nk, ng); from.set(nk, { u, v }); open.push([ng + h(nu, nv), ng, nu, nv]); }
      }
    }
    return null;
  }
}

// ---------- Aktionen (C-03): Tasten sind austauschbar, die Logik kennt nur Aktionen ----------
export const STANDARD_BELEGUNG = {
  KeyW: 'hoch', KeyS: 'runter', KeyA: 'links', KeyD: 'rechts', KeyE: 'aufnehmen',
  KeyL: 'licht', Digit1: 'feuer', Digit2: 'blitz', F3: 'overlay', F4: 'filter', F9: 'zuruecksetzen',
};
// Bildschirmrichtung -> Rasterschritt: hoch = NE (-v), runter = SW (+v), links = NW (-u), rechts = SE (+u)
// (W/S/A/D folgen den Bildschirmdiagonalen der 2:1-Ansicht; Vorschlag für M0, TP-06)
export const AKTION_SCHRITT = { hoch: [0, -1], runter: [0, 1], links: [-1, 0], rechts: [1, 0] };
export const ABGEFANGENE_TASTEN = ['F3', 'F4', 'F9', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyL', 'Digit1', 'Digit2'];

// ---------- Spielzustand ----------
export class M0Spiel {
  /**
   * @param {object} szene  Inhalt von szene.json
   * @param {object} items  Inhalt von items.json
   * @param {{lesen:()=>string|null, schreiben:(s:string)=>void, loeschen:()=>void}} speicher  Adapter des Laufs
   */
  constructor(szene, items, speicher) {
    this.szene = szene; this.raster = new Raster(szene); this.speicher = speicher;
    this.itemDefs = new Map(items.items.map(i => [i.id, i]));
    this.meldungen = []; this.versionsWarnung = null; this.effekte = { feuer: false, blitz: 0 };
    this.filter = true; this.overlay = false; this.akku = 0; this.weg = [];
    this.neu();
    this.laden();                                   // automatisches Laden beim Start (TP-09)
  }
  neu() {
    const s = this.szene.spieler;
    this.pos = { u: s.start[0], v: s.start[1] }; this.anzeige = { u: s.start[0], v: s.start[1] };
    this.blick = s.blick; this.inventar = []; this.licht = 'A'; this.bewegt = false; this.weg = [];
  }
  // Gegenstände in der Szene = Datendatei minus Inventar (F10: neue Einträge erscheinen ohne Codeänderung)
  gegenstaendeInSzene() { return [...this.itemDefs.values()].filter(i => !this.inventar.includes(i.id)); }
  hoehe() { return this.raster.hoehe(this.pos.u, this.pos.v); }
  // true, solange die Figur noch läuft oder ein Klickweg offen ist (für Tests und Animation)
  inBewegung() { return this.weg.length > 0 || Math.hypot(this.pos.u - this.anzeige.u, this.pos.v - this.anzeige.v) > 1e-6; }

  // --- Eingabe ---
  aktion(a) {
    if (AKTION_SCHRITT[a]) { this.weg = []; return this.schritt(...AKTION_SCHRITT[a]); }
    switch (a) {
      case 'aufnehmen': return this.aufnehmen();
      case 'licht': this.licht = this.licht === 'A' ? 'B' : 'A'; this.speichern(); return true;
      case 'feuer': this.effekte.feuer = !this.effekte.feuer; return true;
      case 'blitz': this.effekte.blitz = this.szene.effekte.blitz.dauer_s; return true;
      case 'overlay': this.overlay = !this.overlay; return true;
      case 'filter': this.filter = !this.filter; return true;
      case 'zuruecksetzen': return 'bestaetigen';   // Lauf zeigt Bestätigung, dann zuruecksetzen()
    }
    return false;
  }
  schritt(du, dv) {
    this.blick = dirFromDelta(du, dv);
    const nu = this.pos.u + du, nv = this.pos.v + dv;
    if (!this.raster.passierbar(this.pos.u, this.pos.v, nu, nv)) return false;   // Kollision (F3)
    this.pos = { u: nu, v: nv }; return true;
  }
  klickZiel(u, v) {                                 // Mausklick auf Zielkachel (TP-06)
    const p = this.raster.weg(this.pos, { u, v }); if (!p) return false; this.weg = p; return true;
  }
  aufnehmen() {                                     // Taste E: Gegenstand auf eigenem oder Nachbarfeld
    const hier = this.gegenstaendeInSzene().find(i => Math.abs(i.platz[0] - this.pos.u) + Math.abs(i.platz[1] - this.pos.v) <= 1);
    if (!hier) return false;
    this.inventar.push(hier.id); this.meldungen.push(`Aufgenommen: ${hier.name}`); this.speichern(); return true;
  }

  // --- Simulation mit fester Schrittweite (D-03) ---
  update(dt) {
    this.akku += Math.min(dt, 0.25);
    while (this.akku >= SIM_DT) { this.tick(SIM_DT); this.akku -= SIM_DT; }
  }
  tick(dt) {
    if (this.effekte.blitz > 0) this.effekte.blitz = Math.max(0, this.effekte.blitz - dt);
    const sp = this.szene.spieler.geschwindigkeit_felder_pro_s;
    const du = this.pos.u - this.anzeige.u, dv = this.pos.v - this.anzeige.v, d = Math.hypot(du, dv);
    if (d > 1e-6) {
      const s = Math.min(d, sp * dt); this.anzeige.u += du / d * s; this.anzeige.v += dv / d * s; this.bewegt = true;
    } else {
      this.anzeige = { ...this.pos }; this.bewegt = false;
      if (this.weg.length) { const n = this.weg.shift(); this.schritt(n.u - this.pos.u, n.v - this.pos.v); }
    }
  }
  // Anzeigehöhe interpoliert zwischen den Feldern (für Stufe)
  anzeigeZ() {
    const a = this.raster.hoehe(Math.floor(this.anzeige.u + 0.5), Math.floor(this.anzeige.v + 0.5));
    return a;
  }

  // --- Speichern / Laden / Zurücksetzen (TP-09, TP-11, E-02, E-03) ---
  stand() {
    return { saveVersion: SAVE_VERSION, position: { ...this.pos }, blick: this.blick, inventar: [...this.inventar], licht: this.licht,
             gespeichert: new Date().toISOString() };
  }
  speichern() { this.speicher.schreiben(JSON.stringify(this.stand(), null, 1)); }
  laden() {
    const roh = this.speicher.lesen(); if (!roh) return 'leer';
    let s; try { s = JSON.parse(roh); } catch { this.versionsWarnung = 'Spielstand unlesbar'; return 'fehler'; }
    if (s.saveVersion !== SAVE_VERSION) {           // F8: erkannt und gemeldet, nicht stillschweigend geladen
      this.versionsWarnung = `Spielstand-Version ${s.saveVersion ?? '(fehlt)'} passt nicht zu ${SAVE_VERSION}. F9 setzt zurück.`;
      return 'version';
    }
    if (!this.raster.frei(s.position.u, s.position.v)) { this.versionsWarnung = 'Position im Spielstand ungültig'; return 'fehler'; }
    this.pos = { ...s.position }; this.anzeige = { ...s.position }; this.blick = s.blick;
    this.inventar = s.inventar.filter(id => this.itemDefs.has(id)); this.licht = s.licht === 'B' ? 'B' : 'A';
    return 'geladen';
  }
  zuruecksetzen() { this.speicher.loeschen(); this.versionsWarnung = null; this.effekte = { feuer: false, blitz: 0 }; this.neu(); }

  // --- Anzeige-Hilfen ---
  inventarText() { return this.inventar.length ? this.inventar.map(id => '• ' + this.itemDefs.get(id).name).join('\n') : '(leer)'; }
  // Kamera folgt der Figur (TP-05): Weltpunkt der Figur liegt in der Bildmitte, auf ganze Pixel gerundet
  kamera(intern = [640, 360]) {
    const w = tileToWorld(this.anzeige.u + 0.5, this.anzeige.v + 0.5, this.anzeigeZ());
    return { x: Math.round(w.x - intern[0] / 2), y: Math.round(w.y - intern[1] / 2 - 30) };
  }
}

// Speicher-Adapter für den Browser (localStorage). Liegt hier, damit alle JS-Läufe ihn gleich nutzen.
export const browserSpeicher = (key = SAVE_KEY) => ({
  lesen: () => globalThis.localStorage.getItem(key),
  schreiben: s => globalThis.localStorage.setItem(key, s),
  loeschen: () => globalThis.localStorage.removeItem(key),
});
export const speicherImRam = () => { let d = null; return { lesen: () => d, schreiben: s => { d = s; }, loeschen: () => { d = null; } }; };
