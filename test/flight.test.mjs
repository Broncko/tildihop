import test from 'node:test';
import assert from 'node:assert/strict';
import { FLIGHT as F } from '../js/config.js';
import { createWorld } from '../js/flight/world.js';
import { hitsObstacle, passesRing } from '../js/flight/collision.js';
import { createFlightState, setSteer, step, advance, restart, resetClock, levelTopSpeed } from '../js/flight/state.js';

// Zustand mit eigenem Objekt-Satz (statt Welt) für gezielte Szenarien.
function stateWith(objs, seed = 1) {
  return createFlightState({ seed, objects: objs });
}
const tree = (x, z) => ({ id: 1, kind: 'tree', solid: true, shape: 'circle', x, z, r: F.treeRadius });
const ring = (x, z) => ({ id: 2, kind: 'ring', solid: false, x, z, r: F.ringRadius, collected: false });

function run(s, seconds) {
  const ev = [];
  for (let i = 0; i < seconds * 60; i++) ev.push(...step(s));
  return ev;
}

test('Welt: gleicher Seed = gleiche Welt, anderer Seed = andere', () => {
  const a = JSON.stringify(createWorld(7).getChunk(5).objects);
  assert.equal(a, JSON.stringify(createWorld(7).getChunk(5).objects));
  assert.notEqual(a, JSON.stringify(createWorld(8).getChunk(5).objects));
});

test('Welt: 1000 Seeds, jeder Abschnitt hat einen freien Korridor (geometrisch)', () => {
  for (let seed = 0; seed < 1000; seed++) {
    const w = createWorld(seed);
    for (let i = 0; i < 40; i++) {
      const ch = w.getChunk(i);
      assert.ok(Math.abs(ch.corridorX) + F.corridorHalf <= F.laneHalfWidth, `Korridor in Bahn (${seed}/${i})`);
      if (i > 0) assert.ok(Math.abs(ch.corridorX - w.corridorCenter(i - 1)) <= F.corridorMaxShift + 1e-9);
      for (const o of ch.objects.filter((o) => o.solid)) {
        const e = o.r || o.hw;
        assert.ok(Math.abs(o.x - ch.corridorX) >= F.corridorHalf + e, `Hindernis im Korridor (${seed}/${i})`);
      }
    }
  }
});

test('Welt: Ringe sind erreichbar und teils neben der Ideallinie', () => {
  let beside = 0, total = 0;
  for (let seed = 0; seed < 100; seed++) {
    const w = createWorld(seed);
    for (let i = 1; i < 30; i++) {
      const ch = w.getChunk(i);
      for (const r of ch.objects.filter((o) => o.kind === 'ring')) {
        total++;
        assert.ok(Math.abs(r.x) <= F.laneHalfWidth);
        if (Math.abs(r.x - ch.corridorX) > F.ringRadius) beside++;
      }
    }
  }
  assert.ok(total > 100 && beside > 0.1 * total && beside < total);
});

// Autopilot: steuert auf die Korridormitte des nächsten Hindernisfeldes zu (begrenzte Seitengeschwindigkeit).
function autopilot(s) {
  const L = F.chunkLength;
  const local = s.z - s.chunk * L;
  const target = s.world.corridorCenter(local > L - F.safeMargin ? s.chunk + 1 : s.chunk);
  return clamp((target - s.x) / 3, -1, 1);
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

test('Simulation: 1000 Seeds sind im schwersten Level bei Höchsttempo mit Autopilot ohne Crash passierbar', () => {
  for (let seed = 0; seed < 1000; seed++) {
    const s = createFlightState({ seed, level: 8 });
    s.speed = F.speedMax;
    s.speedAccel = 0;
    let steps = 0;
    while (s.chunk < 14 && steps++ < 4000) {
      setSteer(s, autopilot(s));
      const ev = step(s);
      assert.ok(!ev.some((e) => e.type === 'crash'), `Crash bei Seed ${seed}, z=${s.z.toFixed(1)}`);
    }
    assert.ok(s.chunk >= 14, `Seed ${seed} nicht durchgekommen`);
    assert.equal(s.lives, F.lives);
  }
});

test('Geradeausflug in einen Baum: genau ein Crash, in der Unverwundbarkeit kein zweiter', () => {
  const s = stateWith([tree(0, 30), tree(0, 34)]);
  const ev = run(s, 3);
  assert.equal(ev.filter((e) => e.type === 'crash').length, 1);
  assert.equal(s.lives, F.lives - 1);
  assert.ok(s.invulnerableMs >= 0);
  // nach Ablauf der Unverwundbarkeit ist wieder ein Crash möglich
  const t = stateWith([tree(0, 30), tree(0, 80)]);
  assert.equal(run(t, 4).filter((e) => e.type === 'crash').length, 2);
});

test('Baum knapp daneben (Toleranz): kein Crash', () => {
  const s = stateWith([tree(F.treeRadius + F.planeRadius - F.tolerance + 0.1, 30)]);
  assert.equal(run(s, 3).filter((e) => e.type === 'crash').length, 0);
});

test('Ring: Durchflug gibt genau +5 und ein ring-Ereignis, Vorbeiflug nicht', () => {
  const s = stateWith([ring(0, 30)]);
  const ev = run(s, 2);
  assert.equal(ev.filter((e) => e.type === 'ring').length, 1);
  assert.equal(s.score, F.ringScore);
  const t = stateWith([ring(F.ringRadius + 3, 30)]);
  const ev2 = run(t, 2);
  assert.equal(ev2.filter((e) => e.type === 'ring').length, 0);
  assert.equal(t.score, 0);
  assert.equal(passesRing(0, 29, 31, { ...ring(0, 30), collected: true }), false);
});

test('Brücke: Fahrbahn kollidiert nicht, Pfeiler schon', () => {
  const deck = { id: 3, kind: 'bridge', solid: false, x: 0, z: 30, w: 80, d: 6 };
  const pillar = { id: 4, kind: 'pillar', solid: true, shape: 'rect', x: 10, z: 30, hw: F.pillarHalf, hd: F.pillarHalf };
  assert.equal(hitsObstacle(0, 30, deck), false);
  assert.equal(hitsObstacle(10, 30, pillar), true);
  assert.equal(hitsObstacle(0, 30, pillar), false);
  // Flug unter der Brücke zwischen den Pfeilern: kein Crash; in den Pfeiler: Crash
  const s = stateWith([deck, pillar, { ...pillar, id: 5, x: -10 }]);
  assert.equal(run(s, 3).length > 0, true); // Chunk-Ereignis o. ä. nicht erforderlich, nur Lauf
  assert.equal(s.lives, F.lives);
  const t = stateWith([deck, pillar]);
  t.x = 10;
  assert.equal(run(t, 3).filter((e) => e.type === 'crash').length, 1);
});

test('3 Crashs: Phase over, Punkte bleiben, danach Stillstand; restart setzt zurück', () => {
  const s = stateWith([tree(0, 30), tree(0, 80), tree(0, 130)]);
  s.score = 12;
  const ev = run(s, 8);
  assert.equal(ev.filter((e) => e.type === 'crash').length, 3);
  assert.equal(ev.filter((e) => e.type === 'gameover').length, 1);
  assert.equal(s.phase, 'over');
  assert.equal(s.lives, 0);
  assert.ok(s.score >= 12);
  const z = s.z, sc = s.score;
  run(s, 1);
  assert.equal(s.z, z);
  assert.equal(s.score, sc);
  restart(s);
  assert.equal(s.phase, 'playing');
  assert.equal(s.lives, F.lives);
  assert.equal(s.score, 0);
  assert.equal(s.z, 0);
});

test('Steuerwert: wirkt, läuft nach 500 ms ohne Nachricht auf 0 aus', () => {
  const s = createFlightState({ seed: 1 });
  setSteer(s, 1, 0);
  step(s);
  assert.equal(s.steer, 1);
  const x1 = s.x;
  assert.ok(x1 > 0, 'positiv = rechts');
  for (let i = 0; i < 25; i++) step(s); // ~ 430 ms
  assert.equal(s.steer, 1);
  for (let i = 0; i < 10; i++) step(s); // > 500 ms
  assert.equal(s.steer, 0);
  const x2 = s.x;
  step(s);
  assert.equal(s.x, x2);
  setSteer(s, -5);
  step(s);
  assert.equal(s.steer, -1, 'Wert wird auf −1…+1 begrenzt');
});

test('Bewegung: Bahnbegrenzung, Rollwinkel, Tempo steigt bis Maximum, Punkte je Abschnitt', () => {
  const s = createFlightState({ seed: 3 });
  for (let i = 0; i < 600; i++) { setSteer(s, 1); step(s); }
  assert.equal(s.x, F.laneHalfWidth);
  assert.ok(s.roll > 0 && s.roll <= F.maxRoll + 1e-9);
  const v0 = s.speed;
  s.world.getChunk(0); // Welt ohne Hindernisse im Weg testen: Leben ignorieren
  s.lives = 1e9;
  for (let i = 0; i < 60 * 120; i++) { setSteer(s, 0); step(s); }
  assert.ok(s.level > 1, 'nach 2 Minuten mindestens Level 2');
  assert.ok(s.speed > v0 && s.speed <= levelTopSpeed(s.level));
  assert.ok(s.score >= s.chunk, '1 Punkt je Abschnitt');
});

test('Level: Tempo steigt bis zum Höchsttempo des Levels, je Level höher, gedeckelt', () => {
  const s = stateWith([]);
  run(s, 40);
  assert.equal(s.level, 1);
  assert.equal(s.speed, F.speedLevel);
  for (let l = 1; l < 20; l++) assert.ok(levelTopSpeed(l + 1) >= levelTopSpeed(l));
  assert.ok(levelTopSpeed(2) > levelTopSpeed(1));
  assert.equal(levelTopSpeed(50), F.speedMax);
});

test('Level: Uhr läuft ab, Zielring erst danach erreicht, dann nächstes Level mit voller Zeit', () => {
  for (const seed of [1, 2, 3, 42]) {
    const s = createFlightState({ seed });
    s.lives = 1e9;
    const ev = [];
    let timeupAt = null, finishSeenAt = null;
    for (let i = 0; i < 60 * 70 && s.level === 1; i++) {
      setSteer(s, autopilot(s));
      const e = step(s);
      ev.push(...e);
      if (e.some((x) => x.type === 'timeup')) timeupAt = s.z;
      if (finishSeenAt === null && s.objects.some((o) => o.kind === 'finish')) finishSeenAt = s.levelMs;
    }
    assert.equal(s.level, 2, `Seed ${seed}: Level 2 erreicht`);
    assert.equal(ev.filter((e) => e.type === 'timeup').length, 1);
    const lv = ev.find((e) => e.type === 'level');
    assert.ok(timeupAt !== null && ev.indexOf(lv) > ev.findIndex((e) => e.type === 'timeup'), 'erst Zeit ab, dann Ziel');
    assert.ok(finishSeenAt > 0, 'Zielring taucht vor Ablauf der Zeit am Horizont auf');
    assert.ok(lv.hit, 'Autopilot fliegt durch den Zielring (Korridormitte)');
    assert.ok(lv.bonus >= F.levelScore + F.finishScore);
    assert.equal(s.levelMs, F.levelMs);
    assert.equal(s.finish, null);
    // nicht zu lange auf das Ziel warten: höchstens ~12 s nach Zeitablauf
    assert.ok(s.z - timeupAt < F.speedMax * 12);
  }
});

test('Level: Zielabschnitt ohne Hindernisse, danach schwerere Abschnitte', () => {
  const w = createWorld(5);
  const f = w.addFinish(10, 2);
  assert.equal(f.z, 10 * F.chunkLength + F.chunkLength / 2);
  const ch = w.getChunk(10);
  assert.ok(ch.finish && ch.objects.filter((o) => o.solid).length === 0);
  assert.equal(ch.objects.filter((o) => o.kind === 'finish').length, 1);
  assert.equal(w.getChunk(9).level, 1);
  assert.equal(w.getChunk(11).level, 2);
  assert.throws(() => w.addFinish(10, 3), 'schon erzeugte Abschnitte bleiben unverändert');
  // Dichte: Level 5 hat im Mittel mehr Hindernisse als Level 1
  const solids = (lvl) => {
    let n = 0;
    for (let seed = 0; seed < 50; seed++) {
      const ww = createWorld(seed, { level: lvl });
      for (let i = 1; i < 10; i++) n += ww.getChunk(i).objects.filter((o) => o.solid).length;
    }
    return n;
  };
  assert.ok(solids(5) > solids(1) * 1.4);
});

test('Level: Zielring verfehlt → Level trotzdem geschafft, ohne Ring-Bonus', () => {
  const s = createFlightState({ seed: 9 });
  s.lives = 1e9;
  let lv = null;
  for (let i = 0; i < 60 * 70 && !lv; i++) {
    const fin = s.objects.find((o) => o.kind === 'finish');
    // seitlich am Zielring vorbei: an den Bahnrand gegenüber
    setSteer(s, fin ? (fin.x > 0 ? -1 : 1) : autopilot(s));
    lv = step(s).find((e) => e.type === 'level') || null;
  }
  assert.ok(lv && !lv.hit);
  assert.equal(lv.bonus, F.levelScore);
  assert.equal(s.level, 2);
});

test('Level: restart beginnt wieder bei Level 1', () => {
  const s = createFlightState({ seed: 2, level: 4 });
  assert.equal(s.level, 4);
  assert.equal(s.world.getChunk(3).level, 4);
  restart(s);
  assert.equal(s.level, 1);
  assert.equal(s.levelMs, F.levelMs);
});

test('advance: Fixed-Timestep, Ereignisse, lange Pausen werden gekappt', () => {
  const s = createFlightState({ seed: 4 });
  advance(s, 1000);
  advance(s, 1000 + 1000 / 60 * 6 + 1);
  assert.ok(Math.abs(s.z - s.speed * 6 / 60) < 0.5);
  const z = s.z;
  advance(s, 1000 + 60000);
  assert.ok(s.z - z < F.speedMax * 0.3);
  setSteer(s, 1, s.clockMs);
  advance(s, s.clockMs + 100);
  assert.ok(s.x > 0);
});

test('resetClock: nach einer Pause wird keine Zeit nachgeholt, alte Steuerwerte verfallen', () => {
  const s = createFlightState({ seed: 6 });
  advance(s, 1000);
  advance(s, 1100);
  setSteer(s, 1);
  const z = s.z;
  resetClock(s);
  advance(s, 1100 + 10000); // erstes advance nach der Pause: kein Schritt
  assert.equal(s.z, z);
  advance(s, 1100 + 10000 + 1000 / 60 + 1);
  assert.ok(s.z > z && s.z - z < 1);
  assert.equal(s.steer, 0, 'Steuerwert von vor der Pause ist abgelaufen');
});

test('Objekte: stabile ids, Fenster folgt dem Flugzeug', () => {
  const s = createFlightState({ seed: 5 });
  const ids0 = new Set(s.objects.map((o) => o.id));
  assert.equal(ids0.size, s.objects.length);
  const v0 = s.objectsVersion;
  s.lives = 1e9;
  run(s, 6);
  assert.ok(s.objectsVersion > v0);
  assert.ok(s.objects.every((o) => o.z > (s.chunk - F.behindChunks) * F.chunkLength - 40));
});

test('Keine Abhängigkeit von DOM, window oder three.js', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const f of ['world', 'collision', 'state']) {
    const src = await readFile(new URL(`../js/flight/${f}.js`, import.meta.url), 'utf8');
    assert.ok(!/\b(window|document|navigator|localStorage|requestAnimationFrame)\b/.test(src), f);
    assert.ok(!/from\s+['"](?!\.)/.test(src) && !/three/i.test(src.replace(/^\/\/.*$/gm, '')), f);
  }
  assert.equal(typeof globalThis.window, 'undefined');
});
