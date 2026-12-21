import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME } from '../js/config.js';
import { playerBox, collides } from '../js/collision.js';
import { KINDS, BOSS_KINDS, kindsOfType, makeObstacle } from '../js/obstacles.js';
import { BOSSES } from '../js/bosses.js';
import { TRACKS } from '../js/audio/tracks.js';
import {
  LEVELS, isBossLevel, bossIndex, levelSpeed, levelSpawnRange, unlockedCount,
  pickKind, createProgress, passObstacle, hitObstacle,
} from '../js/levels.js';

test('Level: nach genug Hindernissen das nächste, Treffer kostet nur Fortschritt', () => {
  const p = createProgress();
  for (let i = 1; i < LEVELS.obstaclesPerLevel; i++) assert.equal(passObstacle(p), false);
  hitObstacle(p);
  assert.equal(p.level, 1);
  assert.equal(p.done, LEVELS.obstaclesPerLevel - 1 - LEVELS.hitPenalty);
  while (!passObstacle(p));
  assert.deepEqual(p, { level: 2, done: 0 });
  hitObstacle(p);
  assert.equal(p.done, 0);
});

test('Level: Schwierigkeit steigt und ist gedeckelt', () => {
  for (let l = 2; l <= 30; l++) {
    assert.ok(levelSpeed(l) >= levelSpeed(l - 1));
    assert.ok(levelSpawnRange(l)[0] <= levelSpawnRange(l - 1)[0]);
  }
  assert.ok(levelSpeed(4) > levelSpeed(1));
  assert.equal(levelSpeed(99), LEVELS.speedMax);
  assert.deepEqual(levelSpawnRange(99), [LEVELS.spawnMinFloor, LEVELS.spawnMaxFloor]);
});

test('Level: jedes normale Level bringt ein neues Hindernis je Typ', () => {
  for (const type of ['jump', 'duck']) {
    const kinds = kindsOfType(type);
    assert.deepEqual([1, 2, 3, 4, 6, 7, 8, 9].map((l) => unlockedCount(l, kinds.length)), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(pickKind(kinds, 1, () => 0.99), kinds[0]);
    assert.equal(pickKind(kinds, 3, () => 0), kinds[2]);
    assert.equal(unlockedCount(30, kinds.length), kinds.length);
  }
});

test('Endgegner: alle 5 Level, 5 verschiedene mit eigener Musik', () => {
  assert.deepEqual([1, 4, 5, 6, 10].map(isBossLevel), [false, false, true, false, true]);
  assert.deepEqual([5, 10, 15, 20, 25, 30].map((l) => bossIndex(l, BOSSES.length)), [0, 1, 2, 3, 4, 0]);
  assert.equal(new Set(BOSSES.map((b) => b.id)).size, 5);
  assert.equal(new Set(BOSSES.map((b) => b.name)).size, 5);
  assert.equal(new Set(BOSSES.map((b) => b.music)).size, 5);
  const leads = BOSSES.map((b) => JSON.stringify(TRACKS[b.music].lead));
  assert.equal(new Set(leads).size, 5);
  assert.equal(BOSS_KINDS.length, 10);
});

// Sprung bei Leveltempo: erst Physik, dann Hindernis bewegen, dann Kollision (wie game.js).
function clears(o0, x0, speed, player) {
  const o = { ...o0, x: x0 };
  let y = player.y;
  let vy = GAME.jumpVelocity;
  let air = true;
  while (o.x + o.w > player.x - 100) {
    if (air) {
      vy += GAME.gravity;
      y += vy;
      if (y >= player.y) { y = player.y; vy = 0; air = false; }
    }
    o.x -= speed + o.speedBonus;
    if (collides(playerBox({ ...player, y }, false), o)) return false;
  }
  return true;
}

test('Höchsttempo: Boden-Hindernisse bleiben überspringbar, Luft-Hindernisse nicht', () => {
  const player = { x: 180, y: GAME.groundY - 72, w: 56, h: 72 };
  for (const speed of [GAME.speed, 8, LEVELS.speedMax]) {
    for (const k of [...KINDS, ...BOSS_KINDS]) {
      for (const wi of k.w) {
        const w = k.type === 'duck' ? Math.round((wi * speed) / GAME.speed) : wi;
        for (const h of k.h) {
          const o = makeObstacle(k, 0, w, h);
          let ok = 0;
          for (let x0 = player.x + 40; x0 < player.x + 900; x0++) if (clears(o, x0, speed, player)) ok++;
          if (k.type === 'jump') assert.ok(ok > speed * 15, `${k.id} bei ${speed}: zu eng (${ok})`);
          else assert.equal(ok, 0, `${k.id} bei ${speed}: überspringbar`);
        }
      }
    }
  }
});
