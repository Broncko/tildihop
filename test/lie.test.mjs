import test from 'node:test';
import assert from 'node:assert/strict';
import { createController } from '../js/pose/controller.js';
import { pose } from './helpers.mjs';

const glatt = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
// Haltungen: Hüfte und Schultern gegenüber dem Stehen (Torso-Längen)
const LIEGEN = { hipUp: -1.35, shoulderUp: -2.4, lie: 1 };
const HALTUNG = { hocke: { hipUp: -1.1, shoulderUp: -1.4 }, sitzen: { hipUp: -1.4, shoulderUp: -1.55 }, vierfuessler: { hipUp: -0.7, shoulderUp: -1.75, lie: 1 }, buecken: { hipUp: 0, shoulderUp: -0.9 } };

// Steht 2 s, geht in dauer s in die Haltung, bleibt halten s, steht wieder auf (danach um versatz verschoben), steht noch 3 s.
function ablauf(ziel, { fps = 25, runter = 1, halten = 2, hoch = 1, versatz = 0, weg = null, nachher = {} } = {}) {
  const ev = [], c = createController({ onEvent: (e) => ev.push({ ...e, t }) });
  let t = 0, seed = 5, f;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.03;
  const ende = 2 + runter + halten + hoch;
  for (let s = 0; s < ende + 3; s += 1 / fps) {
    t = s * 1000;
    const k = glatt((s - 2) / runter) * (1 - glatt((s - 2 - runter - halten) / hoch)), z = rnd();
    const o = { aspect: 3 / 4, hipUp: (ziel.hipUp || 0) * k + z, shoulderUp: (ziel.shoulderUp || 0) * k + z, lie: (ziel.lie || 0) * k, shift: versatz * glatt((s - 2) / runter) };
    if (s > ende) Object.assign(o, nachher);
    f = c.update(weg && weg(k) ? null : pose(o), t);
  }
  const an = (typ) => ev.filter((e) => e.type === typ).map((e) => e.active).filter((v, i, a) => i === 0 || v !== a[i - 1]);
  return { ev, an, f };
}

for (const fps of [15, 30]) {
  test(`Hinlegen und aufstehen: einmal LIE an/aus, kein Sprung, kein Seitschritt (${fps} fps)`, () => {
    for (const tempo of [0.6, 1, 1.8]) for (const versatz of [0, 1, -1]) {
      const r = ablauf(LIEGEN, { fps, runter: tempo, hoch: tempo, versatz });
      assert.deepEqual(r.an('LIE'), [true, false], `Tempo ${tempo}, Versatz ${versatz}`);
      assert.equal(r.ev.filter((e) => e.type === 'JUMP').length, 0, `Sprung bei Tempo ${tempo}`);
      assert.ok(!r.ev.some((e) => e.type === 'LANE' && e.lane !== 0 && e.t > 4000), `Spur nach dem Aufstehen (Tempo ${tempo}, Versatz ${versatz})`);
    }
  });
  test(`Hocken, Sitzen, Vierfüßler und Bücken sind kein Hinlegen, aber Ducken (${fps} fps)`, () => {
    for (const [name, h] of Object.entries(HALTUNG)) {
      const r = ablauf(h, { fps });
      assert.deepEqual(r.an('LIE'), [], name);
      assert.deepEqual(r.an('DUCK'), [true, false], name);
    }
  });
  test(`Unterwegs aus dem Bild gerutscht: gilt als liegend, Stehhöhe bleibt erhalten (${fps} fps)`, () => {
    const r = ablauf(LIEGEN, { fps, halten: 3, weg: (k) => k > 0.75 });
    assert.deepEqual(r.an('LIE'), [true, false]);
    assert.ok(r.f.calibrated && Math.abs(r.f.hipLift) < 0.15, `Hüfte ${r.f.hipLift}`);
    assert.equal(r.ev.filter((e) => e.type === 'JUMP').length, 0);
  });
}

test('Aus dem Stand aus dem Bild gegangen: kein Hinlegen', () => {
  const r = ablauf({ hipUp: 0, shoulderUp: 0 }, { weg: () => false });
  assert.deepEqual(r.an('LIE'), []);
  const ev = [], c = createController({ onEvent: (e) => ev.push(e) });
  for (let t = 0; t < 8000; t += 40) c.update(t < 3000 ? pose() : null, t);
  assert.ok(!ev.some((e) => e.type === 'LIE'));
});

test('Liegend verschwunden und nie wieder da: Zustand endet nach einigen Sekunden', () => {
  const ev = [], c = createController({ onEvent: (e) => ev.push(e) });
  for (let t = 0; t < 14000; t += 40) c.update(t < 2500 ? pose() : t < 4000 ? pose({ hipUp: -1.35, shoulderUp: -2.4, lie: 1 }) : null, t);
  assert.equal(ev.filter((e) => e.type === 'LIE').at(-1).active, false);
});

test('Nach dem Aufstehen an neuer Stelle zählt ein Schritt wieder von dort', () => {
  const r = ablauf(LIEGEN, { versatz: 0.9 });
  assert.ok(Math.abs(r.f.hipShift) < 0.2, `Versatz ${r.f.hipShift}`);
});
