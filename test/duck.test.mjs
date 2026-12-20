import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeatureExtractor } from '../js/pose/features.js';
import { createJumpDetector } from '../js/gestures/jump.js';
import { createDuckDetector } from '../js/gestures/duck.js';
import { createGestureEngine } from '../js/gestures/index.js';
import { pose } from './helpers.mjs';

// Spielt Posen ab (erst 2 s Stand zur Kalibrierung) und sammelt alle Events beider Detektoren.
function run(fps, build, { jitter = 0.02 } = {}) {
  const fx = createFeatureExtractor({ aspect: 1 });
  const events = [];
  const engine = createGestureEngine([createJumpDetector(), createDuckDetector()], (e) => events.push(e));
  const dt = 1000 / fps;
  let t = 0;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * jitter;
  const feed = (opts = {}) => {
    const o = { ...opts };
    if (o.hipUp != null) o.hipUp += rnd();
    if (o.shoulderUp != null) o.shoulderUp += rnd();
    engine.update(fx.update(pose(o), t));
    events.at(-1) && (events.at(-1).t ??= t);
    t += dt;
  };
  for (let i = 0; i < fps * 2; i++) feed();
  build(feed, fps);
  return events.map((e) => ({ ...e }));
}

// Zustandswechsel der DUCK-Events (Heartbeats mit gleichem Zustand zusammengefasst).
const duckStates = (ev) =>
  ev.filter((e) => e.type === 'DUCK').map((e) => e.active).filter((v, i, a) => i === 0 || v !== a[i - 1]);
const jumps = (ev) => ev.filter((e) => e.type === 'JUMP').length;

const ramp = (feed, fps, from, to, secs, mk) => {
  const n = Math.max(1, Math.round(secs * fps));
  for (let i = 1; i <= n; i++) feed(mk(from + ((to - from) * i) / n));
};

for (const fps of [15, 30]) {
  test(`Hocke 5 s gehalten, schnell aufstehen: einmal DUCK an/aus, kein JUMP (${fps} fps)`, () => {
    const ev = run(fps, (feed) => {
      ramp(feed, fps, 0, -0.4, 0.4, (v) => ({ hipUp: v, shoulderUp: v * 1.75 }));
      for (let i = 0; i < fps * 5; i++) feed({ hipUp: -0.4, shoulderUp: -0.7 });
      ramp(feed, fps, -0.4, 0, 0.15, (v) => ({ hipUp: v, shoulderUp: v * 1.75 }));
      for (let i = 0; i < fps; i++) feed();
    });
    assert.deepEqual(duckStates(ev), [true, false]);
    assert.equal(jumps(ev), 0);
  });

  test(`Vorbeugen 5 s (Hüfte fest), schnell aufrichten: gleiches Verhalten (${fps} fps)`, () => {
    const ev = run(fps, (feed) => {
      ramp(feed, fps, 0, -0.6, 0.4, (v) => ({ hipUp: 0, shoulderUp: v }));
      for (let i = 0; i < fps * 5; i++) feed({ hipUp: 0, shoulderUp: -0.6 });
      ramp(feed, fps, -0.6, 0, 0.15, (v) => ({ hipUp: 0, shoulderUp: v }));
      for (let i = 0; i < fps; i++) feed();
    });
    assert.deepEqual(duckStates(ev), [true, false]);
    assert.equal(jumps(ev), 0);
  });

  test(`Sprung mit tiefem Einsinken (0,4 Torso, 0,12 s) und Landedelle: genau ein JUMP, kein DUCK (${fps} fps)`, () => {
    const ev = run(fps, (feed) => {
      const g = 25, height = 0.35, v = Math.sqrt(2 * g * height), flight = (2 * v) / g;
      ramp(feed, fps, 0, -0.4, 0.12, (x) => ({ hipUp: x, shoulderUp: x }));
      for (let i = 1; i <= Math.round(flight * fps); i++) {
        const tt = i / fps;
        const up = Math.max(0, v * tt - 0.5 * g * tt * tt);
        feed({ hipUp: up, shoulderUp: up });
      }
      for (let i = 0; i < Math.round(0.15 * fps); i++) feed({ hipUp: -0.2, shoulderUp: -0.2 }); // Landedelle
      for (let i = 0; i < fps; i++) feed();
    });
    assert.equal(jumps(ev), 1);
    assert.deepEqual(duckStates(ev), []);
  });

  test(`Armwedeln löst kein DUCK aus (${fps} fps)`, () => {
    const ev = run(fps, (feed) => {
      for (let i = 0; i < fps * 3; i++) feed({ wristUp: i % 2 ? 1.5 : -0.5 });
    });
    assert.deepEqual(duckStates(ev), []);
  });

  test(`Heartbeat: gehaltenes Ducken wird regelmäßig wiederholt (${fps} fps)`, () => {
    const ev = run(fps, (feed) => {
      for (let i = 0; i < fps * 2; i++) feed({ hipUp: -0.4, shoulderUp: -0.7 });
    });
    const beats = ev.filter((e) => e.type === 'DUCK' && e.active).length;
    assert.ok(beats >= 7, `nur ${beats} Heartbeats in ~2 s`);
  });

  test(`Hüfte verdeckt (tiefe Hocke) → Schultern genügen, Zustand bleibt (${fps} fps)`, () => {
    const ev = run(fps, (feed) => {
      for (let i = 0; i < fps * 2; i++) feed({ hipUp: -0.4, shoulderUp: -0.7, vis: i > fps * 0.5 ? 0 : 1, shVis: 1 });
    });
    assert.deepEqual(duckStates(ev), [true]);
  });

  test(`Körper kurz weg (0,3 s) hält Ducken, längerer Verlust (1 s) gibt frei (${fps} fps)`, () => {
    const short = run(fps, (feed) => {
      for (let i = 0; i < fps; i++) feed({ hipUp: -0.4, shoulderUp: -0.7 });
      for (let i = 0; i < Math.round(0.3 * fps); i++) feed({ vis: 0, shVis: 0 });
      for (let i = 0; i < fps; i++) feed({ hipUp: -0.4, shoulderUp: -0.7 });
    });
    assert.deepEqual(duckStates(short), [true]);
    const long = run(fps, (feed) => {
      for (let i = 0; i < fps; i++) feed({ hipUp: -0.4, shoulderUp: -0.7 });
      for (let i = 0; i < fps; i++) feed({ vis: 0, shVis: 0 });
    });
    assert.deepEqual(duckStates(long), [true, false]);
  });

  test(`langsamer Schritt Richtung Kamera (0,3 Torso, gesamte Pose sinkt) löst kein DUCK aus (${fps} fps)`, () => {
    const ev = run(fps, (feed) => {
      ramp(feed, fps, 0, -0.3, 1, (v) => ({ hipUp: v, shoulderUp: v }));
      for (let i = 0; i < fps * 6; i++) feed({ hipUp: -0.3, shoulderUp: -0.3 });
    });
    assert.deepEqual(duckStates(ev), []);
    assert.equal(jumps(ev), 0);
  });
}

test('reset() meldet beendetes Ducken', () => {
  const d = createDuckDetector();
  const f = (t) => ({ t, calibrated: true, valid: true, hipLift: -0.5, shoulderLift: -0.7 });
  d.update(f(0)); d.update(f(200));
  assert.equal(d.active, true);
  assert.deepEqual(d.reset(), { type: 'DUCK', active: false });
  assert.equal(d.reset(), undefined);
});
