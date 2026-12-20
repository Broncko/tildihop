import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME } from '../js/config.js';
import { playerBox, collides } from '../js/collision.js';
import { groundObstacle, overheadObstacle } from '../js/obstacles.js';

const stand = { x: 180, y: GAME.groundY - 72, w: 56, h: 72 };
const over = overheadObstacle(stand.x, 200); // direkt über der Figur
const ground = (h) => groundObstacle(stand.x, 40, h);

test('Luft-Hindernis trifft die stehende Figur', () => {
  assert.equal(collides(playerBox(stand, false), over), true);
});

test('Luft-Hindernis lässt die geduckte Figur durch', () => {
  assert.equal(collides(playerBox(stand, true), over), false);
});

test('Luft-Hindernis reicht über den Sprungscheitel (Drüberspringen unmöglich)', () => {
  let y = stand.y, vy = GAME.jumpVelocity, apex = y;
  for (let i = 0; i < 200; i++) {
    vy += GAME.gravity;
    y += vy;
    if (y >= stand.y) break;
    apex = Math.min(apex, y);
    assert.equal(collides(playerBox({ ...stand, y }, false), over), true, `y=${y}`);
  }
  assert.ok(stand.y - apex > 100, 'Sprung hat nennenswerte Höhe');
  assert.ok(over.y + over.h < GAME.groundY, 'Unterkante liegt über dem Boden');
  assert.ok(over.y <= apex, 'Oberkante liegt über dem Scheitel');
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
