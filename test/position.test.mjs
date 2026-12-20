import test from 'node:test';
import assert from 'node:assert/strict';
import { assessPosition, createSetupTracker, STATUS, HINTS } from '../js/pose/position.js';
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
  assert.equal(assessPosition(person({ top: 0.35, h: 0.64 })).status, STATUS.NEAR, 'Füße am Rand');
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
  run(t, STATUS.OK, true, 0, 1000);
  let r = run(t, STATUS.NONE, true, 1050, 1050 + SETUP.graceMs - 100); // kurzer Aussetzer
  assert.equal(r.status, STATUS.OK);
  r = t.update(STATUS.OK, true, 1100 + SETUP.graceMs - 100);
  assert.equal(r.started, false);
  run(t, STATUS.FAR, true, 1400, 1400 + SETUP.graceMs + 100);
  r = t.update(STATUS.FAR, true, 1450 + SETUP.graceMs + 100);
  assert.equal(r.status, STATUS.FAR);
  assert.equal(r.progress, 0);
  r = t.update(STATUS.OK, true, 3000);
  assert.equal(r.started, true, 'neue gute Phase beginnt von vorn');
  assert.equal(run(t, STATUS.OK, true, 3050, 3000 + SETUP.holdMs - 50).ready, false);
  t.reset();
  assert.equal(t.ready, false);
});
