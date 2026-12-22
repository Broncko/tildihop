import test from 'node:test';
import assert from 'node:assert/strict';
import { assessPosition, createOutline, createSetupTracker, STATUS, HINTS } from '../js/pose/position.js';
import { SETUP } from '../js/config.js';

// Stehende Person: Nase bei top, Knöchel bei top + h, Hüftmitte bei x = cx (Bildkoordinaten).
function person({ top = 0.15, h = 0.65, cx = 0.5, vis = 1, ankleVis = vis, noseVis = vis } = {}) {
  const lm = new Array(33).fill(null).map(() => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const at = (i, dx, f, v = vis) => (lm[i] = { x: cx + dx, y: top + f * h, visibility: v });
  at(0, 0, 0, noseVis);
  at(11, 0.06, 0.18); at(12, -0.06, 0.18);
  at(23, 0.04, 0.52); at(24, -0.04, 0.52);
  at(27, 0.04, 1, ankleVis); at(28, -0.04, 1, ankleVis);
  return lm;
}

test('Position: gute Haltung in der Mitte', () => {
  const r = assessPosition(person());
  assert.equal(r.status, STATUS.OK);
  assert.ok(Math.abs(r.body - 0.65) < 1e-9);
});

test('Position: niemand, zu weit, zu nah, Kopf/Füße abgeschnitten', () => {
  assert.equal(assessPosition(null).status, STATUS.NONE);
  assert.equal(assessPosition(person({ vis: 0 })).status, STATUS.NONE);
  assert.equal(assessPosition(person({ h: 0.3, top: 0.4 })).status, STATUS.FAR);
  assert.equal(assessPosition(person({ h: 0.9, top: 0.05 })).status, STATUS.NEAR);
  assert.equal(assessPosition(person({ ankleVis: 0 })).status, STATUS.NEAR, 'Füße fehlen');
  assert.equal(assessPosition(person({ noseVis: 0 })).status, STATUS.NEAR, 'Kopf fehlt');
  assert.equal(assessPosition(person({ top: 0.01, h: 0.6 })).status, STATUS.NEAR, 'Kopf am Rand');
  assert.equal(assessPosition(person({ top: 0.35, h: 0.66 })).status, STATUS.NEAR, 'Füße am Rand');
});

test('Position: links/rechts aus Sicht des Kindes (Bild ungespiegelt, TV zeigt Spiegelbild)', () => {
  // Kind steht im Kamerabild links = auf seiner rechten Seite → soll nach links gehen
  assert.equal(assessPosition(person({ cx: 0.25 })).status, STATUS.LEFT);
  assert.equal(assessPosition(person({ cx: 0.75 })).status, STATUS.RIGHT);
  assert.equal(assessPosition(person({ cx: SETUP.centerMin + 0.01 })).status, STATUS.OK);
});

test('Hinweistexte für alle Zustände', () => {
  for (const s of Object.values(STATUS)) assert.ok(HINTS[s], s);
});

// Bilder im 50-ms-Takt von from bis to (einschließlich), liefert das letzte Ergebnis.
function run(t, status, calibrated, from, to) {
  let r;
  for (let ms = from; ms <= to; ms += 50) r = t.update(status, calibrated, ms);
  return r;
}

test('Halte-Logik: Freigabe erst nach holdMs guter Position und Kalibrierung', () => {
  const t = createSetupTracker();
  let r = t.update(STATUS.OK, false, 0);
  assert.equal(r.started, true);
  assert.equal(r.progress, 0);
  r = run(t, STATUS.OK, false, 50, 750);
  assert.equal(r.started, false);
  assert.ok(Math.abs(r.progress - 750 / SETUP.holdMs) < 1e-9);
  r = run(t, STATUS.OK, false, 800, SETUP.holdMs + 100);
  assert.equal(r.ready, false, 'ohne Kalibrierung keine Freigabe');
  assert.ok(r.progress < 1);
  r = t.update(STATUS.OK, true, SETUP.holdMs + 150);
  assert.equal(r.ready, true);
  assert.equal(r.progress, 1);
  assert.equal(t.update(STATUS.NONE, true, SETUP.holdMs + 5000).ready, true, 'Freigabe bleibt');
});

test('Halte-Logik: falsche Position setzt zurück, kurze Aussetzer nicht', () => {
  const t = createSetupTracker();
  run(t, STATUS.OK, true, 0, 500);
  let r = run(t, STATUS.NONE, true, 550, 550 + SETUP.graceMs - 100); // kurzer Aussetzer
  assert.equal(r.status, STATUS.OK);
  r = t.update(STATUS.OK, true, 600 + SETUP.graceMs - 100);
  assert.equal(r.started, false);
  const weg = 1150 + SETUP.graceMs;
  run(t, STATUS.FAR, true, weg, weg + SETUP.graceMs + 100);
  r = t.update(STATUS.FAR, true, weg + 50 + SETUP.graceMs + 100);
  assert.equal(r.status, STATUS.FAR);
  assert.equal(r.progress, 0);
  r = t.update(STATUS.OK, true, 5000);
  assert.equal(r.started, true, 'neue gute Phase beginnt von vorn');
  assert.equal(run(t, STATUS.OK, true, 5050, 5000 + SETUP.holdMs - 50).ready, false);
  t.reset();
  assert.equal(t.ready, false);
});

test('Position: Knöchel nicht erkannt, Knie schon → gut (Spiel braucht nur Schultern und Hüfte)', () => {
  const lm = person({ ankleVis: 0.1 });
  lm[25] = { x: 0.54, y: 0.15 + 0.75 * 0.65, visibility: 0.5 };
  assert.equal(assessPosition(lm).status, STATUS.OK);
});

test('Umriss passt sich großen und kleinen Personen an und umschließt sie', () => {
  for (const [h, top] of [[0.35, 0.5], [0.5, 0.3], [0.65, 0.2], [0.8, 0.1]]) {
    const o = createOutline(3 / 4), lm = person({ h, top, cx: 0.45 }), pos = assessPosition(lm);
    assert.equal(pos.status, STATUS.OK, `Größe ${h}`);
    const r = o.update(pos, lm, 0);
    assert.ok(Math.abs(r.x - 0.45) < 1e-9);
    assert.ok(r.top < top && r.top > top - 0.12 * h, `Scheitel knapp über der Nase (${h})`);
    assert.ok(Math.abs(r.top + r.height - (top + h)) < 0.05, `Sohle an den Füßen (${h})`);
  }
});

test('Umriss bleibt an der Grenze stehen, wenn die Person zu weit weg oder zu weit außen ist', () => {
  const o = createOutline(3 / 4);
  const fern = person({ h: 0.2, top: 0.5, cx: 0.1 });
  const r = o.update(assessPosition(fern), fern, 0);
  assert.equal(r.x, SETUP.centerMin);
  assert.ok(r.height > 0.2 / 0.895 + 0.05, 'größer als die Person');
});
