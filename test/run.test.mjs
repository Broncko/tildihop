import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, RUN } from '../js/run/state.js';
import { LEVELS, SPRUNG_AB } from '../docs/spikes/wiese/level.js';
import { gespieltesLevel, merkeLevel } from '../js/games/run.js';
import { getGame } from '../js/games/index.js';
import { createFeatureExtractor } from '../js/pose/features.js';
import { createGestureEngine } from '../js/gestures/index.js';
import { createJumpDetector } from '../js/gestures/jump.js';
import { createDuckDetector } from '../js/gestures/duck.js';
import { createLieDetector } from '../js/gestures/lie.js';
import { createArmsDetector } from '../js/gestures/arms.js';
import { createSteerDetector } from '../js/gestures/steer.js';
import { createLaneDetector } from '../js/gestures/lane.js';
import { createMoveDetector } from '../js/gestures/move.js';
import { pose } from './helpers.mjs';

const { HINDERNISSE, ABSTAND, DAUER } = LEVELS[0];
const level = { hindernisse: HINDERNISSE, dauer: DAUER };
// Läuft bis zum Ziel; tick(spiel) vor jedem Schritt.
function lauf(spiel, tick = () => {}) {
  const ev = [];
  for (let i = 0; i < 60 * 120 && spiel.phase !== 'fertig'; i++) { tick(spiel); ev.push(...spiel.advance(1 / 60)); }
  return ev;
}
const eins = (was, extra = {}) => createRun({ hindernisse: [{ t: 5, was, art: 'x', ...extra }], dauer: 10 });

test('Registry: „Bunte Wiese“ versteht Springen, Ducken und Seitschritt', () => {
  const g = getGame('run');
  assert.equal(g.id, 'run');
  assert.deepEqual(g.gestures, ['JUMP', 'DUCK', 'LANE', 'MOVE']);
});

test('Level: alle vier Bewegungen, 60 s, nach Zeit sortiert, letztes Hindernis vor dem Ziel', () => {
  assert.equal(DAUER, 60);
  assert.ok(ABSTAND >= 3);
  assert.equal(SPRUNG_AB, RUN.sprungFrueh); // Pfeil wird genau dann grün, wenn der Sprung zählt
  for (const w of ['springen', 'ducken', 'links', 'rechts']) assert.ok(HINDERNISSE.some((h) => h.was === w), w);
  HINDERNISSE.forEach((h, i) => { if (i) assert.ok(h.t - HINDERNISSE[i - 1].t >= ABSTAND); });
  assert.ok(HINDERNISSE.at(-1).t < DAUER - 3);
});

test('Ohne Bewegung: jedes Hindernis wird genau einmal getroffen, das Ziel wird trotzdem erreicht', () => {
  const s = createRun(level), ev = lauf(s);
  assert.equal(ev.filter((e) => e.type === 'treffer').length, HINDERNISSE.length);
  assert.equal(ev.filter((e) => e.type === 'geschafft').length, 0);
  assert.deepEqual(ev.at(-1), { type: 'ziel', geschafft: 0, gesamt: HINDERNISSE.length, sterne: 1 });
});

test('Countdown 3, 2, 1, Los; Sprünge davor zählen nicht', () => {
  const s = createRun(level), ev = [];
  s.bewegung({ type: 'JUMP' });
  for (let i = 0; i < 190; i++) ev.push(...s.advance(1 / 60));
  assert.deepEqual(ev.map((e) => e.n ?? e.type), [2, 1, 'los']);
  assert.equal(s.sprung, null);
});

for (const [vor, ok] of [[1.7, false], [1.45, true], [1.1, true], [0.8, true], [0.4, true], [0.05, true], [-0.02, true], [-0.3, false]]) {
  test(`Sprung ${vor} s vor dem Hindernis: ${ok ? 'geschafft' : 'getroffen'}`, () => {
    const s = eins('springen');
    let da = false;
    lauf(s, () => { if (!da && s.t >= 5 - vor) { da = true; s.bewegung({ type: 'JUMP' }); } });
    assert.equal(s.ergebnis[0], ok);
  });
}

test('Früher Sprung bleibt bis über das Hindernis in der Luft', () => {
  const s = eins('springen');
  let hoch = 0;
  lauf(s, () => { if (!s.sprung && s.t >= 3.9 && s.t < 4) s.bewegung({ type: 'JUMP' }); if (Math.abs(s.t - 5) < 0.02) hoch = s.hoch; });
  assert.ok(hoch > 0.5, `Höhe am Hindernis ${hoch}`);
});

test('Ausweichen: nur die richtige Seite zählt; danach zurück zur Mitte', () => {
  for (const [was, lane, ok] of [['links', -1, true], ['links', 1, false], ['links', 0, false], ['rechts', 1, true], ['rechts', -1, false]]) {
    const s = eins(was);
    lauf(s, () => { if (s.t > 4 && s.t < 5.2) s.bewegung({ type: 'LANE', lane }); });
    assert.equal(s.ergebnis[0], ok, `${was} mit Spur ${lane}`);
    assert.ok(Math.abs(s.d) < 0.05);
  }
});

test('Ducken: gehalten zählt, zu früh wieder aufgestanden nicht', () => {
  const gut = eins('ducken'), frueh = eins('ducken');
  lauf(gut, () => { if (gut.t > 4.5 && gut.t < 5.2) gut.bewegung({ type: 'DUCK', active: true }); });
  lauf(frueh, () => { if (frueh.t > 3 && frueh.t < 4.2) frueh.bewegung({ type: 'DUCK', active: frueh.t < 4 }); });
  assert.equal(gut.ergebnis[0], true);
  assert.equal(frueh.ergebnis[0], false);
});

test('Verlorenes „aufgestanden“/„Mitte“: Zustand vom Handy läuft aus, gehaltene Taste nicht', () => {
  const s = createRun(level);
  s.bewegung({ type: 'DUCK', active: true }); s.bewegung({ type: 'LANE', lane: 1 });
  for (let i = 0; i < 80; i++) s.advance(1 / 60);
  assert.equal(s.duck, false); assert.equal(s.spur, 0);
  s.bewegung({ type: 'DUCK', active: true }, true); s.bewegung({ type: 'LANE', lane: 1 }, true);
  for (let i = 0; i < 80; i++) s.advance(1 / 60);
  assert.equal(s.duck, true); assert.equal(s.spur, 1);
});

// Ganze Kette: Körperpunkte → Messwerte → alle Detektoren wie am Handy → Verzögerung → Spiel.
// Das simulierte Kind reagiert auf jedes Hindernis mit einer realistischen Bewegung.
function kind({ fps = 25, latenz = 0.15, vorlauf = 0.55, sprungVor = vorlauf, verlust = 0, aspect = 3 / 4, nr = 1, liegeVor = 2.0 }) {
  const L = LEVELS[nr - 1], HINDERNISSE = L.HINDERNISSE;
  const hoch = new Map(); // Hinlegen: Hindernis → Beginn des Aufstehens
  const ab = new Map(); // Hindernis → Absprung (echte Zeit; der Körper wird nicht langsamer, wenn das Spiel bremst)
  const s = createRun({ hindernisse: HINDERNISSE, dauer: L.DAUER }, L.REGELN), leitung = [];
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const fx = createFeatureExtractor({ aspect }), arms = createArmsDetector();
  const lane = createLaneDetector(), duck = createDuckDetector();
  const engine = createGestureEngine([createJumpDetector(), duck, createLieDetector(), arms, createSteerDetector({ arms }), lane, createMoveDetector({ lane, duck })],
    (e) => { if (e.type === 'JUMP' || rnd() >= verlust) leitung.push([uhr + latenz, e]); });
  let uhr = 0, naechstesBild = 0;
  const glatt = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
  const haltung = () => {
    const o = { aspect, shift: (rnd() - 0.5) * 0.04, hipUp: (rnd() - 0.5) * 0.03 };
    if (s.phase !== 'lauf') return o;
    for (const h of HINDERNISSE) {
      const u = s.t - (h.t - vorlauf);
      if (h.was === 'springen') {
        if (!ab.has(h) && s.t >= h.t - sprungVor) ab.set(h, uhr);
        const w = (uhr - ab.get(h)) / 0.5;
        if (w > 0 && w < 1) o.hipUp += 0.7 * 4 * w * (1 - w);
      }
      else {
        const k = glatt((u + 0.35) / 0.35) * (1 - glatt((s.t - h.t - (h.bis ?? h.halt ?? 0.25)) / 0.35));
        if (h.was === 'hinlegen') { // Kinder brauchen etwa 1,2 s bis zum Boden und wieder hoch (echte Zeit)
          if (!ab.has(h) && s.t >= h.t - liegeVor) ab.set(h, uhr);
          if (ab.has(h) && s.t > h.t + 0.5 && !hoch.has(h)) hoch.set(h, uhr);
          const l = !ab.has(h) ? 0 : glatt((uhr - ab.get(h)) / 1.2) * (1 - (hoch.has(h) ? glatt((uhr - hoch.get(h)) / 1.2) : 0));
          if (l) { o.shoulderUp = o.hipUp - 2.4 * l; o.hipUp -= 1.35 * l; o.lie = l; }
        } else if (h.was === 'ducken') { o.hipUp -= 0.55 * k; } else o.shift += (h.was === 'rechts' ? 0.9 : -0.9) * k;
      }
    }
    return o;
  };
  while (s.phase !== 'fertig' && uhr < 200) {
    if (uhr >= naechstesBild) { naechstesBild += 1 / fps; engine.update(fx.update(pose(haltung()), uhr * 1000)); }
    while (leitung.length && leitung[0][0] <= uhr) s.bewegung(leitung.shift()[1]);
    s.advance(1 / 60);
    uhr += 1 / 60;
  }
  return s;
}
for (const o of [{}, { fps: 15, latenz: 0.25, vorlauf: 0.75 }, { verlust: 0.1 }]) {
  test(`Kette Körperpunkte → Spiel: Kind schafft alle Hindernisse ${JSON.stringify(o)}`, () => {
    const s = kind(o);
    assert.deepEqual(HINDERNISSE.filter((_, i) => !s.ergebnis[i]).map((h) => `${h.t} ${h.was}`), []);
  });
}

// Echte Verzögerung (Kamera + Erkennung + Funk + Bildschirm) und verschiedene Absprungpunkte des Körpers
for (const latenz of [0.1, 0.2, 0.35]) {
  test(`Sprung mit ${latenz} s Verzögerung zählt, egal ob 1,4 s oder erst 0,1 s vor dem Hindernis`, () => {
    for (const sprungVor of [1.4, 1.0, 0.6, 0.3, 0.2, 0.1]) {
      const s = kind({ latenz, sprungVor });
      assert.deepEqual(HINDERNISSE.filter((h, i) => h.was === 'springen' && !s.ergebnis[i]).map((h) => h.t), [], `Absprung ${sprungVor} s vorher`);
    }
  });
}

test('Verpasster Sprung: zu früh, zu spät und gar kein Sprung werden unterschieden', () => {
  const spiel = (tun) => { const s = eins('springen'); return lauf(s, () => tun(s)); };
  let da = false;
  const frueh = spiel((s) => { if (!da && s.t >= 3) { da = true; s.bewegung({ type: 'JUMP' }); } });
  assert.equal(frueh.find((e) => e.type === 'treffer').grund, 'frueh');
  const keiner = spiel(() => {});
  assert.equal(keiner.find((e) => e.type === 'treffer').grund, 'keiner');
  assert.equal(keiner.filter((e) => e.type === 'spring').length, 1);
  da = false;
  const spaet = spiel((s) => { if (!da && s.t >= 5.2) { da = true; s.bewegung({ type: 'JUMP' }); } });
  assert.equal(spaet.filter((e) => e.type === 'spaet').length, 1);
});

test('Level 2: etwas schwerer als Level 1, neue Hindernisse, Endgegner mit vier Angriffen', () => {
  const [a, b] = LEVELS, arten = (l) => new Set(l.HINDERNISSE.map((h) => h.art));
  assert.ok(b.ABSTAND < a.ABSTAND && b.ABSTAND >= 2.5);
  assert.equal(b.HINDERNISSE.length, a.HINDERNISSE.length + 1);
  for (const art of ['pendel', 'bienen']) assert.ok(arten(b).has(art) && !arten(a).has(art), art);
  assert.deepEqual(b.HINDERNISSE.slice(-4).map((h) => [h.art, h.was]), [['schlag', 'links'], ['feger', 'springen'], ['schnapper', 'ducken'], ['koenig', 'springen']]);
  assert.ok(b.HINDERNISSE.at(-1).t < DAUER - 3);
});

for (const o of [{}, { fps: 15, latenz: 0.25, vorlauf: 0.75 }, { latenz: 0.2, sprungVor: 0.2 }, { sprungVor: 1.4 }]) {
  test(`Level 2: Kind schafft alle Hindernisse ${JSON.stringify(o)}`, () => {
    const s = kind({ ...o, nr: 2 });
    assert.deepEqual(LEVELS[1].HINDERNISSE.filter((_, i) => !s.ergebnis[i]).map((h) => `${h.t} ${h.was}`), []);
  });
}

test('Level 2 ist gesperrt, bis Level 1 gespielt wurde', () => {
  assert.equal(gespieltesLevel(), 0);
  assert.equal(getGame('run').gesperrt(), null);
  assert.match(getGame('run2').gesperrt(), /Level 1/);
  merkeLevel(1);
  assert.equal(getGame('run2').gesperrt(), null);
  assert.match(getGame('run3').gesperrt(), /Level 2/);
  merkeLevel(2);
  merkeLevel(1); // Level 1 nochmal: Fortschritt bleibt
  assert.equal(gespieltesLevel(), 2);
});

test('Level 2: ein Treffer führt nach kurzer Pause zum Neustart, das Ziel kommt erst ohne Fehler', () => {
  const L = LEVELS[1], s = createRun({ hindernisse: L.HINDERNISSE, dauer: DAUER }, L.REGELN), ev = [];
  let pauseS = 0, maxT = 0;
  for (let i = 0; i < 60 * 60 && !ev.some((e) => e.type === 'neustart'); i++) {
    ev.push(...s.advance(1 / 60));
    if (s.phase === 'pause') { pauseS += 1 / 60; maxT = s.t; }
  }
  assert.deepEqual(ev.filter((e) => ['treffer', 'pause', 'neustart', 'ziel', 'geschafft'].includes(e.type)).map((e) => e.type), ['treffer', 'pause', 'neustart']);
  assert.ok(Math.abs(pauseS - RUN.pause) < 0.1, `Pause ${pauseS}`);
  assert.ok(maxT < L.HINDERNISSE[1].t - 1, 'rollt vor dem nächsten Hindernis aus');
  assert.deepEqual([s.phase, s.t, s.geschafft, s.trefferZeit.size, s.ergebnis.some((x) => x !== null)], ['countdown', RUN.startT, 0, 0, false]);
});

test('Level 2: Treffer beim allerletzten Hindernis zählt auch, danach ist ein fehlerfreier Lauf im Ziel', () => {
  const regeln = LEVELS[1].REGELN, s = createRun({ hindernisse: [{ t: 3, was: 'springen', art: 'x' }, { t: 6, was: 'links', art: 'x' }], dauer: 9 }, regeln);
  let runde = 0;
  const ev = lauf(s, () => {
    if (!s.sprung && s.t > 2.5 && s.t < 2.6) s.bewegung({ type: 'JUMP' });
    if (runde && s.t > 5.5 && s.t < 6.2) s.bewegung({ type: 'LANE', lane: -1 });
    if (s.phase === 'pause') runde = 1;
  });
  assert.equal(ev.filter((e) => e.type === 'neustart').length, 1);
  assert.deepEqual(ev.at(-1), { type: 'ziel', geschafft: 2, gesamt: 2, sterne: 3 });
});

test('Pause: Sprung in der Luft wird beendet, später Sprung meldet „zu spät“ und startet nichts', () => {
  const regeln = LEVELS[1].REGELN;
  const a = createRun({ hindernisse: [{ t: 3, was: 'links', art: 'x' }], dauer: 9 }, regeln);
  for (let i = 0; i < 600 && a.phase !== 'pause'; i++) { if (a.t > 2.6 && !a.sprung) a.bewegung({ type: 'JUMP' }); a.advance(1 / 60); }
  a.advance(0.25); for (let i = 0; i < 60; i++) a.advance(1 / 60);
  assert.deepEqual([a.phase, a.sprung, a.hoch], ['pause', null, 0]);
  const b = createRun({ hindernisse: [{ t: 3, was: 'springen', art: 'x' }], dauer: 9 }, regeln), ev = [];
  while (b.phase !== 'pause') b.advance(1 / 60);
  b.advance(0.2); b.bewegung({ type: 'JUMP' }); ev.push(...b.advance(0.1));
  assert.deepEqual([ev.map((e) => e.type), b.sprung], [['spaet'], null]);
});

const L3 = LEVELS[2], neu3 = () => createRun({ hindernisse: L3.HINDERNISSE, dauer: L3.DAUER }, L3.REGELN);
// Spielt fehlerfrei mit gehaltenen Zuständen; auslassen(h, versuch) = true: dieses Hindernis verpassen
function spieler3(auslassen = () => false) {
  const s = neu3(), ev = [];
  let versuch = 0;
  for (let i = 0; i < 60 * 400 && s.phase !== 'fertig'; i++) {
    const h = L3.HINDERNISSE[s.naechstes], nah = h && s.phase === 'lauf' && h.t - s.t < 1 && !auslassen(h, versuch);
    if (nah && h.was === 'springen' && !s.sprung) s.bewegung({ type: 'JUMP' });
    s.bewegung({ type: 'LANE', lane: nah && h.was === 'links' ? -1 : nah && h.was === 'rechts' ? 1 : 0 });
    s.bewegung({ type: 'DUCK', active: !!nah && h.was === 'ducken' });
    s.bewegung({ type: 'LIE', active: !!nah && h.was === 'hinlegen' });
    for (const e of s.advance(1 / 60)) { ev.push({ ...e, bei: s.t, stand: s.geschafft }); if (e.type === 'neustart') versuch++; }
  }
  return { s, ev };
}

test('Level 3: 90 s, 20 Hindernisse, dreimal Hinlegen mit 3 s Luft davor und danach', () => {
  const alt = new Set([...LEVELS[0].HINDERNISSE, ...LEVELS[1].HINDERNISSE].map((h) => h.art)), anzahl = {};
  for (const h of L3.HINDERNISSE) anzahl[h.was] = (anzahl[h.was] || 0) + 1;
  assert.equal(L3.DAUER, 90);
  assert.deepEqual(anzahl, { springen: 7, links: 4, ducken: 3, rechts: 3, hinlegen: 3 });
  for (const art of ['geysir', 'blume', 'tunnel', 'walze']) assert.ok(L3.HINDERNISSE.some((h) => h.art === art) && !alt.has(art), art);
  assert.ok(L3.HINDERNISSE.some((h) => h.t > L3.REGELN.speicher + 5) && !L3.HINDERNISSE.some((h) => Math.abs(h.t - L3.REGELN.speicher) < 3));
});

test('Level 3: fehlerfreier Lauf ist im Ziel', () => {
  const { ev } = spieler3();
  assert.equal(ev.filter((e) => e.type === 'treffer').length, 0);
  assert.deepEqual(ev.filter((e) => ['leg', 'auf'].includes(e.type)).length >= 6, true);
  assert.equal(ev.at(-1).type, 'ziel');
  assert.equal(ev.at(-1).geschafft, 20);
});

test('Level 3: Treffer vor dem Drachen → ganz von vorn, Treffer am Drachen → Speicherpunkt', () => {
  const vorher = spieler3((h, v) => v === 0 && h.t === 54.8).ev, amDrachen = spieler3((h, v) => v < 2 && h.t === [64.0, 82.0][v]).ev;
  assert.deepEqual(vorher.filter((e) => e.type === 'pause').map((e) => e.speicher), [false]);
  assert.deepEqual(vorher.filter((e) => e.type === 'neustart').map((e) => [e.bei, e.stand]), [[RUN.startT, 0]]);
  assert.deepEqual(amDrachen.filter((e) => e.type === 'pause').map((e) => e.speicher), [true, true]);
  assert.deepEqual(amDrachen.filter((e) => e.type === 'neustart').map((e) => [e.bei, e.stand]), [[58, 14], [58, 14]]);
  for (const ev of [vorher, amDrachen]) { assert.equal(ev.at(-1).type, 'ziel'); assert.equal(ev.at(-1).geschafft, 20); }
});

test('Level 3: Nach dem Ziel beginnt eine neue Runde ganz vorn, auch nach einem Start am Speicherpunkt', () => {
  const { s } = spieler3((h, v) => v === 0 && h.t === 64.0);
  s.restart();
  assert.deepEqual([s.t, s.geschafft, s.naechstes], [RUN.startT, 0, 0]);
});

test('Hinlegen: Ducken reicht nicht, Hinlegen zählt auch beim Ducken, Sprung im Liegen zählt nicht', () => {
  const duckt = eins('hinlegen'), ev = lauf(duckt, () => duckt.bewegung({ type: 'DUCK', active: true }));
  assert.equal(duckt.ergebnis[0], false);
  assert.equal(ev.find((e) => e.type === 'treffer').grund, 'tiefer');
  const liegt = createRun({ hindernisse: [{ t: 5, was: 'ducken', art: 'x' }, { t: 9, was: 'hinlegen', art: 'x' }], dauer: 14 });
  lauf(liegt, () => { liegt.bewegung({ type: 'LIE', active: true }); if (liegt.t > 8) liegt.bewegung({ type: 'JUMP' }); assert.equal(liegt.sprung, null); });
  assert.deepEqual(liegt.ergebnis, [true, true]);
});

test('Hinlegen: Zustand läuft ohne Wiederholung aus; Taste ▼ gehalten legt hin, kurz gedrückt duckt', () => {
  const s = eins('hinlegen');
  for (let i = 0; i < 200; i++) s.advance(1 / 60);
  s.bewegung({ type: 'LIE', active: true });
  s.advance(0.2); assert.equal(s.liegt, true);
  for (let i = 0; i < 60; i++) s.advance(1 / 60);
  assert.equal(s.liegt, false);
  s.bewegung({ type: 'DUCK', active: true }, true);
  s.advance(0.2); assert.deepEqual([s.duck, s.liegt], [true, false]);
  s.advance(0.25); s.bewegung({ type: 'DUCK', active: true }, true); s.advance(0.1); assert.equal(s.liegt, true);
  s.bewegung({ type: 'DUCK', active: false }, true);
  assert.deepEqual([s.duck, s.liegt], [false, false]);
  const ohne = eins('ducken');
  ohne.bewegung({ type: 'DUCK', active: true }, true);
  for (let i = 0; i < 60; i++) ohne.advance(1 / 60);
  assert.equal(ohne.liegt, false); // Level ohne Hinlegen
});

for (const o of [{}, { fps: 15, latenz: 0.25, vorlauf: 0.75 }, { latenz: 0.2, sprungVor: 0.2, liegeVor: 1.3 }, { sprungVor: 1.4, verlust: 0.1 }]) {
  test(`Level 3: Kind schafft alle Hindernisse ohne Neustart ${JSON.stringify(o)}`, () => {
    const s = kind({ ...o, nr: 3 });
    assert.deepEqual([s.phase, L3.HINDERNISSE.filter((_, i) => !s.ergebnis[i]).map((h) => `${h.t} ${h.was}`)], ['fertig', []]);
    assert.equal(s.startT, RUN.startT);
  });
}

test('Level 3 ist gesperrt, bis Level 2 gespielt wurde, und versteht Hinlegen', () => {
  assert.ok(getGame('run3').gestures.includes('LIE'));
  assert.equal(getGame('run3').gesperrt(), null); // Fortschritt 2 aus dem Test oben
  assert.equal(getGame('run2').id, 'run2');
});
