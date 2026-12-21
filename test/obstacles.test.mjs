import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME } from '../js/config.js';
import { playerBox, collides } from '../js/collision.js';
import { KINDS, kindsOfType, makeObstacle } from '../js/obstacles.js';

const stand = { x: 180, y: GAME.groundY - 72, w: 56, h: 72 };

// Simuliert einen Sprung (Frame 0 = Absprung) gegen ein Hindernis, das mit Startabstand x0
// anrollt, wie in game.js (erst Physik, dann Hindernis bewegen, dann Kollision).
// Liefert true, wenn es bis zum Vorbeiziehen keine Kollision gibt.
function jumpClears(o0, x0) {
  const o = { ...o0, x: x0 };
  let y = stand.y;
  let vy = GAME.jumpVelocity;
  let air = true;
  for (let f = 0; f < 400; f++) {
    if (air) {
      vy += GAME.gravity;
      y += vy;
      if (y >= stand.y) { y = stand.y; vy = 0; air = false; }
    }
    o.x -= GAME.speed + o.speedBonus;
    if (collides(playerBox({ ...stand, y }, false), o)) return false;
    if (o.x + o.w < stand.x - 100) return true;
  }
  return true;
}

// Startabstand: Hindernis beginnt vor der Figur (x0 ≥ Figurenende), nicht schon hinter ihr.
// Es gibt einen Abstand, bei dem der Sprung klappt.
const jumpable = (o) => {
  for (let x0 = stand.x + stand.w; x0 < stand.x + 700; x0++) if (jumpClears(o, x0)) return true;
  return false;
};
// Egal wann man springt: Kollision.
const unjumpable = (o) => {
  for (let x0 = stand.x + stand.w; x0 < stand.x + 700; x0++) if (jumpClears(o, x0)) return false;
  return true;
};

const extremes = (k) =>
  [[k.w[0], k.h[0]], [k.w[1], k.h[0]], [k.w[0], k.h[1]], [k.w[1], k.h[1]]].map(([w, h]) =>
    makeObstacle(k, stand.x, w, h),
  );

test('mindestens 4 Springen- und 3 Ducken-Arten', () => {
  assert.ok(kindsOfType('jump').length >= 4);
  assert.ok(kindsOfType('duck').length >= 3);
  assert.equal(new Set(KINDS.map((k) => k.id)).size, KINDS.length, 'IDs eindeutig');
});

test('der Balken mit Warnleiste ist entfernt (#24)', () => {
  assert.equal(KINDS.some((k) => k.id === 'beam'), false);
});

for (const k of kindsOfType('jump')) {
  test(`Springen-Hindernis "${k.id}": stehend/geduckt Treffer, in allen Maßen überspringbar`, () => {
    for (const o of extremes(k)) {
      assert.equal(collides(playerBox(stand, false), o), true, 'stehend trifft');
      assert.equal(collides(playerBox(stand, true), o), true, 'Ducken hilft nicht');
      assert.ok(jumpable(o), `nicht überspringbar: w=${o.w} h=${o.h}`);
    }
  });
}

for (const k of kindsOfType('duck')) {
  test(`Ducken-Hindernis "${k.id}": stehend Treffer, geduckt frei, nicht überspringbar`, () => {
    for (const o of extremes(k)) {
      assert.equal(collides(playerBox(stand, false), o), true, 'stehend trifft');
      assert.equal(collides(playerBox(stand, true), o), false, 'geduckt kommt durch');
      assert.ok(o.y + o.h <= GAME.groundY - GAME.overheadClearance, 'Unterkante über der Duck-Höhe');
      assert.ok(unjumpable(o), `Drüberspringen möglich: w=${o.w} h=${o.h}`);
    }
  });
}
