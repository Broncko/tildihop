import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeatureExtractor } from '../js/pose/features.js';
import { createJumpDetector } from '../js/gestures/jump.js';
import { createDuckDetector } from '../js/gestures/duck.js';
import { createLaneDetector } from '../js/gestures/lane.js';
import { createGestureEngine } from '../js/gestures/index.js';
import { isGestureType } from '../js/gestures/types.js';
import { pose } from './helpers.mjs';

// Wie in duck.test: 2 s Stand zur Kalibrierung, dann die Szene; leichtes Rauschen auf allen Werten.
function run(fps, build, { jitter = 0.02, aspect = 1 } = {}) {
  const fx = createFeatureExtractor({ aspect });
  const events = [];
  const engine = createGestureEngine([createJumpDetector(), createDuckDetector(), createLaneDetector()], (e) => events.push(e));
  const dt = 1000 / fps;
  let t = 0;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * jitter;
  const feed = (o = {}) => {
    const q = { aspect, ...o, shift: (o.shift || 0) + rnd() };
    if (q.hipUp != null) q.hipUp += rnd();
    engine.update(fx.update(pose(q), t));
    t += dt;
  };
  for (let i = 0; i < fps * 2; i++) feed();
  build(feed, fps);
  return events;
}
const ramp = (feed, fps, from, to, secs, mk) => {
  const n = Math.max(1, Math.round(secs * fps));
  for (let i = 1; i <= n; i++) feed(mk(from + ((to - from) * i) / n));
};
const hold = (feed, fps, secs, o) => { for (let i = 0; i < secs * fps; i++) feed(o); };
const lanes = (ev) => ev.filter((e) => e.type === 'LANE').map((e) => e.lane).filter((v, i, a) => i === 0 || v !== a[i - 1]);

test('Seitschritt: Vokabular und Detektor', () => {
  assert.ok(isGestureType('LANE'));
  assert.equal(createLaneDetector().id, 'LANE');
});

for (const fps of [15, 30]) {
  test(`Seitschritt rechts, zurück, links, zurück (${fps} FPS)`, () => {
    const ev = run(fps, (feed) => {
      ramp(feed, fps, 0, 0.9, 0.3, (s) => ({ shift: s }));
      hold(feed, fps, 1, { shift: 0.9 });
      ramp(feed, fps, 0.9, 0, 0.3, (s) => ({ shift: s }));
      hold(feed, fps, 1, {});
      ramp(feed, fps, 0, -0.9, 0.3, (s) => ({ shift: s }));
      hold(feed, fps, 1, { shift: -0.9 });
      ramp(feed, fps, -0.9, 0, 0.3, (s) => ({ shift: s }));
      hold(feed, fps, 1, {});
    });
    assert.deepEqual(lanes(ev), [1, 0, -1, 0]);
  });
}

test('Hochformat (aspect 3/4): Seitschritt wird gleich erkannt', () => {
  const ev = run(30, (feed) => {
    ramp(feed, 30, 0, 0.9, 0.3, (s) => ({ shift: s }));
    hold(feed, 30, 1, { shift: 0.9 });
  }, { aspect: 3 / 4 });
  assert.deepEqual(lanes(ev), [1]);
});

test('Wackeln und kurze Ausschläge lösen keinen Spurwechsel aus', () => {
  const ev = run(30, (feed) => {
    for (let i = 0; i < 90; i++) feed({ shift: Math.sin(i / 4) * 0.4 }); // Schwanken ±0,4
    feed({ shift: 0.8 }); feed({ shift: 0.8 }); // zwei Bilder (66 ms) weit draußen
    hold(feed, 30, 1, {});
  });
  assert.deepEqual(lanes(ev), []);
});

test('Springen und Ducken an Ort und Stelle wechseln die Spur nicht', () => {
  const ev = run(30, (feed) => {
    ramp(feed, 30, 0, 0.8, 0.25, (u) => ({ hipUp: u }));
    ramp(feed, 30, 0.8, 0, 0.3, (u) => ({ hipUp: u }));
    hold(feed, 30, 0.6, {});
    ramp(feed, 30, 0, -0.6, 0.3, (u) => ({ hipUp: u, shoulderUp: u }));
    hold(feed, 30, 0.6, { hipUp: -0.6, shoulderUp: -0.6 });
    ramp(feed, 30, -0.6, 0, 0.3, (u) => ({ hipUp: u, shoulderUp: u }));
    hold(feed, 30, 0.6, {});
  });
  assert.ok(ev.some((e) => e.type === 'JUMP'), 'Sprung erkannt');
  assert.ok(ev.some((e) => e.type === 'DUCK' && e.active), 'Ducken erkannt');
  assert.deepEqual(lanes(ev), []);
});

test('Spur ≠ 0 wird als Heartbeat wiederholt, Körper weg → zurück zur Mitte', () => {
  const d = createLaneDetector();
  const f = (t, hipShift) => ({ t, calibrated: true, hipShift });
  let out = [];
  for (let t = 0; t <= 1000; t += 33) { const e = d.update(f(t, 0.9)); if (e) out.push(e); }
  assert.ok(out.length >= 3 && out.every((e) => e.lane === 1), 'Heartbeat');
  out = [];
  for (let t = 1033; t <= 2000; t += 33) { const e = d.update({ t, calibrated: true, hipShift: null }); if (e) out.push(e); }
  assert.deepEqual(out.map((e) => e.lane), [0]);
});
