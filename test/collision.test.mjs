import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME } from '../js/config.js';
import { playerBox, collides } from '../js/collision.js';
import { groundObstacle, overheadObstacle } from '../js/obstacles.js';

const stand = { x: 180, y: GAME.groundY - 72, w: 56, h: 72 };
const over = overheadObstacle(stand.x, 240); // direkt über der Figur
// Dass Luft-Hindernisse nicht überspringbar sind, prüft test/obstacles.test.mjs je Art.
const ground = (h) => groundObstacle(stand.x, 40, h);

test('Luft-Hindernis trifft die stehende Figur', () => {
  assert.equal(collides(playerBox(stand, false), over), true);
});

test('Luft-Hindernis lässt die geduckte Figur durch', () => {
  assert.equal(collides(playerBox(stand, true), over), false);
});

test('Luft-Hindernis liegt über der Duck-Höhe', () => {
  assert.ok(over.y + over.h < GAME.groundY, 'Unterkante liegt über dem Boden');
});

test('Boden-Hindernisse: stehend und geduckt kollidiert man, Springen rettet (höchstes Hindernis)', () => {
  for (const h of [40, 90]) {
    assert.equal(collides(playerBox(stand, false), ground(h)), true);
    assert.equal(collides(playerBox(stand, true), ground(h)), true);
  }
  let y = stand.y, vy = GAME.jumpVelocity, apex = y;
  for (let i = 0; i < 200; i++) {
    vy += GAME.gravity;
    y += vy;
    if (y >= stand.y) break;
    apex = Math.min(apex, y);
  }
  assert.equal(collides(playerBox({ ...stand, y: apex }, false), ground(90)), false);
});

test('Duck-Abstand ist größer als die Hitbox-Toleranz', () => {
  const ducked = playerBox(stand, true);
  const overBottom = over.y + over.h;
  assert.ok(ducked.y + GAME.hitboxShrink - overBottom >= 10, 'mindestens 10 px Luft nach der Toleranz');
});
