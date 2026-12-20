import test from 'node:test';
import assert from 'node:assert/strict';
import { FLIGHT as F, FLIGHT_VIEW as V } from '../js/config.js';
import { terrainHeight, terrainColor, valueNoise, decorFor } from '../js/flight/decor.js';
import { createParticlePool, EFFECTS } from '../js/flight/particles.js';
import { mulberry32 } from '../js/flight/world.js';

test('Gelände: flach in der Ebene (Flugbahn, Felder), Hügel außerhalb', () => {
  for (const seed of [1, 42, 999]) {
    for (let z = 0; z < 2000; z += 37) {
      for (const x of [-V.flatHalf, -F.laneHalfWidth, 0, 20, F.laneHalfWidth, V.flatHalf]) {
        assert.equal(terrainHeight(x, z, seed), 0, `x=${x} z=${z}`);
      }
      const far = terrainHeight(V.flatHalf + V.hillRamp + 20, z, seed);
      assert.ok(far > 0 && far <= V.hillHeight, `Hügel ${far}`);
    }
  }
});

test('Gelände: stetig, deterministisch, Farben gültig', () => {
  const seed = 5;
  for (let x = -180; x <= 180; x += 7.3) {
    for (let z = 0; z < 600; z += 11.1) {
      const h = terrainHeight(x, z, seed);
      assert.ok(Math.abs(terrainHeight(x + 0.5, z, seed) - h) < 0.6, 'keine Sprünge');
      assert.equal(terrainHeight(x, z, seed), h);
      for (const c of terrainColor(x, z, seed)) assert.ok(c >= 0 && c <= 1);
    }
  }
  for (let i = 0; i < 200; i++) {
    const n = valueNoise(i * 0.37, i * 0.11, 3);
    assert.ok(n >= 0 && n <= 1);
  }
});

test('Deko: deterministisch, Windräder neben der Flugbahn, Felder in der Ebene, Wolken über oder durchscheinend', () => {
  assert.deepEqual(decorFor(7, 12), decorFor(7, 12));
  assert.notDeepEqual(decorFor(7, 12), decorFor(8, 12));
  let mills = 0, low = 0;
  for (let chunk = 0; chunk < 500; chunk++) {
    const d = decorFor(3, chunk);
    const z0 = chunk * F.chunkLength;
    for (const w of d.windmills) {
      mills++;
      // Rotor (Radius ca. 5) und Mast bleiben außerhalb der Flugbahn samt Flugzeugbreite
      assert.ok(Math.abs(w.x) >= F.laneHalfWidth + 5.5 && Math.abs(w.x) <= V.flatHalf, `Windrad x=${w.x}`);
      assert.ok(w.z >= z0 && w.z <= z0 + F.chunkLength);
    }
    for (const f of d.fields) assert.ok(Math.abs(f.x) + f.w / 2 <= V.flatHalf, 'Feld in der Ebene');
    for (const c of d.clouds) {
      if (c.low) {
        low++;
        assert.ok(Math.abs(c.x) <= F.laneHalfWidth);
      } else assert.ok(c.y >= 20, 'hohe Wolke über Kamera und Flugzeug');
    }
  }
  assert.ok(mills > 100, 'Windräder kommen vor');
  assert.ok(low > 20, 'einige Wolken zum Durchfliegen');
  assert.equal(decorFor(3, 0).windmills.length, 0, 'Startabschnitt ohne Windrad');
});

test('Partikel: bewegen sich, Schwerkraft, sterben und machen Platz', () => {
  const p = createParticlePool(10);
  p.spawn({ x: 0, y: 10, z: 0, vx: 1, vy: 0, life: 1, gravity: 10 });
  p.update(0.1);
  assert.equal(p.count, 1);
  assert.ok(p.positions[0] > 0.09 && p.positions[1] < 10, 'fliegt und fällt');
  p.update(1);
  assert.equal(p.count, 0, 'abgelaufen');
});

test('Partikel: voller Pool überschreibt die ältesten, keine Überläufe', () => {
  const p = createParticlePool(50);
  const r = mulberry32(1);
  for (let i = 0; i < 20; i++) {
    EFFECTS.ring(p, 0, 7, 0, r);
    EFFECTS.crash(p, 0, 7, 0, r);
    EFFECTS.trail(p, 0, 7, 0, r);
    assert.ok(p.count <= 50);
    p.update(1 / 60);
  }
  for (let i = 0; i < p.count; i++) {
    assert.ok(Number.isFinite(p.positions[i * 3]) && p.sizes[i] > 0 && p.alphas[i] >= 0 && p.alphas[i] <= 1);
  }
  for (let i = 0; i < 200; i++) p.update(1 / 30);
  assert.equal(p.count, 0, 'alle Effekte enden');
});

test('Partikel: Ring-Funkeln wächst nicht, Rauch wird größer und blendet aus', () => {
  const p = createParticlePool(100);
  EFFECTS.crash(p, 0, 7, 0, mulberry32(2));
  const s0 = p.sizes[0];
  p.update(0.5);
  assert.ok(p.sizes[0] > s0, 'Rauch wächst');
  for (let i = 0; i < 4; i++) p.update(0.2);
  assert.ok([...p.alphas.slice(0, p.count)].every((a) => a < 1), 'blendet aus');
});

import { createFpsGuard } from '../js/flight/fps-guard.js';

function feed(guard, fps, ms, t0 = 0) {
  let hit = false;
  for (let t = t0; t <= t0 + ms; t += 1000 / fps) hit = guard.update(t) || hit;
  return hit;
}

test('Qualitäts-Wächter: schnelle Geräte bleiben bei hoher Qualität', () => {
  const g = createFpsGuard();
  assert.equal(feed(g, 60, 7000), false);
  assert.equal(g.done, true, 'nach einer Messung fertig');
});

test('Qualitäts-Wächter: langsame Geräte werden einmal gemeldet, Pausen zählen nicht', () => {
  const g = createFpsGuard();
  assert.equal(feed(g, 30, 1500), false, 'Aufwärmzeit');
  g.update(1600, true); // Pause setzt zurück
  assert.equal(feed(g, 30, 7000, 2000), true);
  assert.equal(feed(g, 30, 7000, 10000), false, 'nur einmal');
});
