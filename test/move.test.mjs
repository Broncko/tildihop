import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeatureExtractor } from '../js/pose/features.js';
import { createGestureEngine } from '../js/gestures/index.js';
import { createJumpDetector } from '../js/gestures/jump.js';
import { createDuckDetector } from '../js/gestures/duck.js';
import { createLaneDetector } from '../js/gestures/lane.js';
import { createMoveDetector } from '../js/gestures/move.js';
import { createRun } from '../js/run/state.js';
import { pose } from './helpers.mjs';

const glatt = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
// Körperpunkte → Detektoren → Spiel; haltung(u): u = Sekunden seit Beginn der Bewegung (nach 3 s Stand)
function kette(haltung, { fps = 25, netz = 0.02, jitter = 0.04, dauer = 3, phase = 0 } = {}) {
  const spiel = createRun({ hindernisse: [], dauer: 100 });
  spiel.phase = 'lauf';
  let uhr = 0, bild = phase / fps, seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * jitter;
  const lane = createLaneDetector(), duck = createDuckDetector(), leitung = [], spur = [], events = [];
  const fx = createFeatureExtractor({ aspect: 3 / 4 });
  const engine = createGestureEngine([createJumpDetector(), duck, lane, createMoveDetector({ lane, duck })], (e) => leitung.push([uhr + netz, e]));
  while (uhr < 3 + dauer) {
    if (uhr >= bild) {
      bild += 1 / fps;
      const o = haltung(uhr - 3);
      engine.update(fx.update(pose({ aspect: 3 / 4, hipUp: (o.hipUp || 0) + rnd(), shift: (o.shift || 0) + rnd() }), uhr * 1000));
    }
    while (leitung.length && leitung[0][0] <= uhr) { const e = leitung.shift()[1]; events.push({ u: uhr - 3, ...e }); spiel.bewegung(e); }
    spiel.advance(1 / 60);
    uhr += 1 / 60;
    spur.push({ u: uhr - 3, d: spiel.d / 1.45, du: spiel.du });
  }
  return { spur, spruenge: events.filter((e) => e.type === 'JUMP').map((e) => e.u), events };
}
const ab = (spur, k, w) => spur.find((r) => r.u > 0 && Math.abs(r[k]) >= w)?.u ?? Infinity;

for (const fps of [15, 30]) {
  test(`Kamera folgt Seitschritt und Ducken mit höchstens 0,1 s Rückstand (${fps} fps)`, () => {
    for (const phase of [0, 0.5]) {
      assert.ok(ab(kette((u) => ({ shift: 0.9 * glatt(u / 0.35) }), { fps, phase }).spur, 'd', 0.5) < 0.275);
      assert.ok(ab(kette((u) => ({ hipUp: -0.55 * glatt(u / 0.35) }), { fps, phase }).spur, 'du', 0.5) < 0.275);
    }
  });

  test(`Ruhig stehen: Zittern bewegt die Kamera nicht (${fps} fps)`, () => {
    const r = kette(() => ({}), { fps, jitter: 0.08 });
    assert.ok(r.spur.every((q) => Math.abs(q.d) < 0.03 && q.du < 0.03));
  });

  test(`Schwungholen in der Hocke, dann Sprung: genau ein Sprung, sofort beim Abheben (${fps} fps)`, () => {
    for (const tief of [0.2, 0.35, 0.6]) for (const halt of [0.05, 0.4, 1.2]) for (const hoch of [0.2, 0.45]) {
      const t0 = 0.3 + halt + 0.18, v = Math.sqrt(50 * hoch), flug = (2 * v) / 25;
      const r = kette((u) => ({
        hipUp: u < 0 ? 0 : u < 0.3 + halt ? -tief * glatt(u / 0.3) : u < t0 ? -tief * (1 - ((u - 0.3 - halt) / 0.18) ** 2)
          : u < t0 + flug ? v * (u - t0) - 12.5 * (u - t0) ** 2 : -0.3 * glatt((u - t0 - flug) / 0.12) * (1 - glatt((u - t0 - flug - 0.15) / 0.3)), // Landung federt nach
      }), { fps, dauer: 4 });
      assert.equal(r.spruenge.length, 1, `tief ${tief}, gehalten ${halt} s, hoch ${hoch}: ${r.spruenge.map((x) => (x - t0).toFixed(2))}`);
      assert.ok(r.spruenge[0] - t0 > -0.08 && r.spruenge[0] - t0 < 0.16, `${r.spruenge[0] - t0}`);
    }
  });

  test(`Aufstehen aus der Hocke ist kein Sprung, auch schnell (${fps} fps)`, () => {
    for (const tief of [0.3, 0.55, 0.9]) for (const s of [0.22, 0.3, 0.5]) for (const phase of [0, 0.3, 0.6]) {
      const r = kette((u) => ({ hipUp: -tief * glatt(u / 0.35) * (1 - glatt((u - 1) / s)) }), { fps, phase });
      assert.deepEqual(r.spruenge, [], `tief ${tief}, in ${s} s`);
    }
  });
}

test('Etwas neben der Mitte stehen geblieben: Kamera kehrt nach und nach zur Mitte zurück', () => {
  const r = kette((u) => ({ shift: 0.9 * glatt(u / 0.35) - 0.62 * glatt((u - 1) / 0.35) }), { dauer: 7 });
  assert.ok(Math.abs(r.spur.at(-1).d) < 0.1, String(r.spur.at(-1).d));
});

test('Verbindung stockt: stufenlose Bewegung läuft aus; Taste geht vor', () => {
  const s = createRun({ hindernisse: [], dauer: 100 });
  s.phase = 'lauf';
  s.bewegung({ type: 'MOVE', x: 1, y: 0 });
  for (let i = 0; i < 20; i++) s.advance(1 / 60);
  assert.ok(s.d > 1.2);
  for (let i = 0; i < 90; i++) s.advance(1 / 60);
  assert.ok(Math.abs(s.d) < 0.05);
  s.bewegung({ type: 'MOVE', x: 0, y: 0 });
  s.bewegung({ type: 'LANE', lane: -1 }, true);
  for (let i = 0; i < 60; i++) s.advance(1 / 60);
  assert.ok(s.d < -1.3);
});
