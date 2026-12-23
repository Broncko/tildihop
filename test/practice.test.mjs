import test from 'node:test';
import assert from 'node:assert/strict';
import { createPractice, practiceText, STEPS } from '../js/pose/practice.js';
import { createFeatureExtractor } from '../js/pose/features.js';
import { createGestureEngine } from '../js/gestures/index.js';
import { createJumpDetector } from '../js/gestures/jump.js';
import { createDuckDetector } from '../js/gestures/duck.js';
import { createLieDetector } from '../js/gestures/lie.js';
import { createArmsDetector } from '../js/gestures/arms.js';
import { createSteerDetector } from '../js/gestures/steer.js';
import { createLaneDetector } from '../js/gestures/lane.js';
import { GESTURES, PRACTICE } from '../js/config.js';
import { pose } from './helpers.mjs';

const glatt = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
// Bewegung u Sekunden nach dem Beginn; gr = Größe der Bewegung (1 = normal)
const MOVES = {
  jump: (u, gr) => ({ hipUp: u < 0.5 ? gr * 0.7 * 4 * (u / 0.5) * (1 - u / 0.5) : 0 }),
  duck: (u, gr) => ({ hipUp: -gr * 0.55 * glatt(u / 0.35) * (1 - glatt((u - 1) / 0.35)) }),
  left: (u, gr) => ({ shift: -gr * 0.9 * glatt(u / 0.35) * (1 - glatt((u - 1) / 0.35)) }),
  right: (u, gr) => ({ shift: gr * 0.9 * glatt(u / 0.35) * (1 - glatt((u - 1) / 0.35)) }),
  arms: (u) => (u > 0 ? { armUp: 0 } : {}),
  tilt: (u) => ({ armUp: 0, tilt: 25 * glatt(u / 0.4) }),
  lie: (u, gr) => { const k = glatt(u / 1.2) * (1 - glatt((u - 2.4) / 1.2)); return { hipUp: -1.35 * gr * k, shoulderUp: -2.4 * gr * k, lie: k, shift: 0.8 * glatt(u / 1.2) }; },
};

// Person, die auf jede Aufgabe nach 0,6 s reagiert. plan(step, versuch) → { move, size } | null (nichts tun)
function person(plan, { fps = 25, sek = 200, jitter = 0.03 } = {}) {
  const jump = createJumpDetector(), duck = createDuckDetector(), lie = createLieDetector(), arms = createArmsDetector(), lane = createLaneDetector();
  const steer = createSteerDetector({ arms });
  const det = { jump, duck, lie, lane, arms, steer }, practice = createPractice(det);
  let events = [], seed = 3, t = 0, p = null, move = null, versuch = {}, notes = new Set(), texte = new Set(), armsUp = false;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * jitter;
  const engine = createGestureEngine([jump, duck, lie, arms, steer, lane], (e) => events.push(e));
  const fx = createFeatureExtractor({ aspect: 3 / 4 });
  for (; t < sek * 1000; t += 1000 / fps) {
    const id = p && STEPS[p.step].id;
    if (p && p.phase === 'active' && !move) {
      const k = (versuch[id] = (versuch[id] ?? 0) + 1), m = plan(id, k);
      move = { m, t: t + 600, bis: t + 600 + (id === 'tilt' || id === 'arms' ? 3000 : id === 'lie' ? 5200 : 2600) };
    }
    if (move && t > move.bis) move = null;
    if (p && p.phase !== 'active' && id !== 'tilt' && id !== 'arms' && move && p.phase === 'ready') move = null;
    const o = { aspect: 3 / 4, hipUp: 0, shift: 0 };
    if (move && move.m && t >= move.t) Object.assign(o, MOVES[move.m.move]((t - move.t) / 1000, move.m.size ?? 1));
    armsUp = armsUp || o.armUp === 0;
    if (id === 'tilt' && armsUp) o.armUp = 0;
    if (o.shoulderUp == null) o.shoulderUp = o.hipUp || 0;
    const z = rnd();
    o.shoulderUp += z;
    o.hipUp = (o.hipUp || 0) + z;
    o.shift = (o.shift || 0) + rnd();
    events = [];
    const f = fx.update(pose(o), t);
    engine.update(f);
    if (!f.calibrated && !p) continue;
    p = practice.update(f, events);
    if (p.note) notes.add(p.note);
    texte.add(practiceText(p));
    if (p.ready) break;
  }
  return { p, det, notes, texte, t, versuch, practice };
}

test('Alle Bewegungen richtig gemacht: alles erkannt, in unter 45 s', () => {
  for (const fps of [15, 30]) {
    const r = person((id) => ({ move: id }), { fps });
    assert.deepEqual(r.p.results, STEPS.map(() => 'ok'), `${fps} fps`);
    assert.ok(r.p.ready && r.t < 45000, `${r.t} ms`);
    assert.ok(r.texte.has('Erkannt! Super!') && r.texte.has('Alles erkannt. Super gemacht!'));
  }
});

test('Kleine Bewegungen: erst „Fast!“, dann stellt sich die Erkennung auf die Person ein', () => {
  const r = person((id) => ({ move: id, size: id === 'jump' ? 0.2 : id === 'duck' ? 0.6 : id === 'left' || id === 'right' ? 0.55 : 1 }));
  assert.deepEqual(r.p.results, STEPS.map(() => 'ok'));
  assert.ok(r.notes.has('almost'));
  assert.ok(r.det.lane.cfg.enterShift < GESTURES.LANE.enterShift && r.det.lane.cfg.enterShift >= PRACTICE.minLane);
  assert.ok(r.det.lane.cfg.exitShift < r.det.lane.cfg.enterShift);
  assert.ok(r.det.duck.cfg.enterDepth >= PRACTICE.minDuck && r.det.jump.cfg.minLift >= PRACTICE.minJump);
});

test('Große Bewegungen machen die Erkennung nie strenger', () => {
  const r = person((id) => ({ move: id, size: 1.6 }));
  assert.equal(r.det.jump.cfg.minLift, GESTURES.JUMP.minLift);
  assert.equal(r.det.lane.cfg.enterShift, GESTURES.LANE.enterShift);
});

test('Falsche Bewegung wird benannt, danach zählt die richtige', () => {
  const falsch = { jump: 'duck', duck: 'left', left: 'right', right: 'left', lie: 'duck' };
  const r = person((id, k) => ({ move: k === 1 && falsch[id] ? falsch[id] : id }));
  assert.deepEqual(r.p.results, STEPS.map(() => 'ok'));
  for (const t of ['Das war Ducken. Spring einmal hoch!', 'Das war ein Schritt nach rechts. Mach einen großen Schritt nach links!', 'Das war Ducken. Leg dich flach auf den Boden, quer zur Kamera!']) assert.ok(r.texte.has(t), t);
});

test('Nichts getan: „Nichts erkannt“, nach Zeitlimit rot, zweite Runde, dann trotzdem fertig', () => {
  const r = person((id) => (id === 'duck' ? null : { move: id }));
  assert.equal(r.p.results[1], 'no');
  assert.equal(r.p.results.filter((x) => x === 'ok').length, STEPS.length - 1);
  assert.equal(r.p.round, 2);
  assert.ok(r.p.ready && r.notes.has('nothing'));
});

test('In der zweiten Runde wird aus rot noch grün', () => {
  const r = person((id, k) => (id === 'left' && k < 9 ? null : { move: id }));
  assert.deepEqual(r.p.results, STEPS.map(() => 'ok'));
  assert.equal(r.p.round, 2);
});

test('Ruhig stehen mit zitternder Erkennung kalibriert trotzdem (kleine Person im Bild)', () => {
  for (const jitter of [0.05, 0.1, 0.15]) {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * jitter;
    const fx = createFeatureExtractor({ aspect: 3 / 4 });
    let am = null;
    for (let t = 0; t < 4000 && am === null; t += 33) if (fx.update(pose({ hipUp: rnd(), shoulderUp: rnd() }), t).calibrated) am = t;
    assert.ok(am !== null && am < 2000, `Zittern ${jitter}: ${am}`);
  }
});

test('Hüpfen während der Messung kalibriert nicht', () => {
  const fx = createFeatureExtractor({ aspect: 3 / 4 });
  let ok = false;
  for (let t = 0; t < 4000; t += 33) ok ||= fx.update(pose({ hipUp: 0.5 * Math.abs(Math.sin(t / 250)) }), t).calibrated;
  assert.equal(ok, false);
});
