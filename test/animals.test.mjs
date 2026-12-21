import test from 'node:test';
import assert from 'node:assert/strict';
import { FLIGHT as F, FLIGHT_VIEW as V } from '../js/config.js';
import { createWorld } from '../js/flight/world.js';
import { animalsFor, catsFor, animalPose, houseWallHeight, ROOF_HEIGHT } from '../js/flight/animals.js';

function chunkObjects(world, i) {
  const z0 = i * F.chunkLength;
  const objs = [];
  for (const j of [i - 1, i, i + 1]) if (j >= 0) objs.push(...world.getChunk(j).objects);
  return objs.filter((o) => o.z > z0 - 8 && o.z < z0 + F.chunkLength + 8 && (o.solid || o.kind === 'bridge'));
}

test('Tiere: alle Arten kommen vor, Platzierung ist fest', () => {
  const world = createWorld(11);
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const near = chunkObjects(world, i);
    const a = animalsFor(11, i, near);
    assert.deepEqual(a, animalsFor(11, i, near), 'deterministisch');
    for (const x of a) seen.add(x.kind);
    for (const x of catsFor(world.getChunk(i).objects.filter((o) => o.kind === 'house'))) seen.add(x.kind);
  }
  for (const k of ['cow', 'horse', 'chicken', 'dog', 'cat']) assert.ok(seen.has(k), k);
});

test('Tiere stehen und laufen nie in Hindernissen und bleiben in der Ebene', () => {
  for (const seed of [1, 2, 3]) {
    const world = createWorld(seed);
    for (let i = 0; i < 150; i++) {
      const near = chunkObjects(world, i);
      for (const a of animalsFor(seed, i, near)) {
        for (let t = 0; t < 30; t += 0.37) {
          const p = animalPose(a, t);
          assert.ok(Math.abs(p.x) <= V.flatHalf, `${a.kind} x=${p.x}`);
          for (const o of near.filter((o) => o.solid)) {
            const r = (o.r || o.hw) + 0.4;
            assert.ok(Math.hypot(p.x - o.x, p.z - o.z) > r, `${a.kind} in ${o.kind} (Abschnitt ${i}, t=${t.toFixed(1)})`);
          }
        }
      }
    }
  }
});

test('Ein Teil der Tiere bewegt sich, die anderen stehen', () => {
  const world = createWorld(5);
  let moving = 0, total = 0;
  for (let i = 0; i < 100; i++) {
    for (const a of animalsFor(5, i, chunkObjects(world, i))) {
      total++;
      const p0 = animalPose(a, 0), p1 = animalPose(a, 1.3);
      if (Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.05) moving++;
    }
  }
  assert.ok(total > 300, `genug Tiere (${total})`);
  assert.ok(moving > total * 0.25 && moving < total * 0.8, `vereinzelt in Bewegung (${moving}/${total})`);
});

test('Laufen: Blick in Laufrichtung, bleibt im Bereich; Rennen im Kreis', () => {
  const a = { kind: 'cow', x: 0, z: 100, y: 0, yaw: 0, move: 'walk', range: 3, speed: 0.6, phase: 0 };
  for (let t = 0; t < 40; t += 0.1) {
    const p = animalPose(a, t), q = animalPose(a, t + 0.05);
    assert.ok(Math.abs(p.x) <= 3.0001 && p.z === 100);
    const dx = q.x - p.x;
    if (Math.abs(dx) > 1e-3) assert.ok(Math.cos(p.yaw) * dx > 0, `Blick in Laufrichtung bei t=${t.toFixed(1)}`);
  }
  const d = { kind: 'dog', x: 5, z: 50, y: 0, yaw: 0, move: 'run', range: 3, speed: 3, phase: 0 };
  for (let t = 0; t < 10; t += 0.3) {
    const p = animalPose(d, t);
    assert.ok(Math.abs(Math.hypot(p.x - 5, p.z - 50) - 3) < 1e-9);
  }
});

test('Katzen sitzen auf dem First jedes dritten Hauses, die laufenden bleiben auf dem Dach', () => {
  const houses = Array.from({ length: 12 }, (_, i) => ({ id: 100 + i, kind: 'house', x: i * 10, z: 40, hw: F.houseHalf, hd: F.houseHalf }));
  const cats = catsFor(houses);
  assert.equal(cats.length, houses.filter((h) => h.id % 3 === 0).length);
  for (const c of cats) {
    const h = houses.find((h) => h.x === c.x);
    assert.equal(c.y, houseWallHeight(h) + ROOF_HEIGHT, 'auf dem First');
    for (let t = 0; t < 30; t += 0.4) {
      const p = animalPose(c, t);
      assert.ok(Math.abs(p.z - h.z) <= h.hd, 'nicht über den Giebel hinaus');
      assert.equal(p.x, h.x);
    }
  }
  assert.ok(cats.some((c) => c.move === 'ridge') && cats.some((c) => c.move === 'stand'));
});
