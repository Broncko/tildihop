import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME } from '../js/config.js';
import { playerBox, collides, jumpCue } from '../js/collision.js';
import { KINDS, BOSS_KINDS, kindsOfType, makeObstacle } from '../js/obstacles.js';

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

const every = (type) => [...KINDS, ...BOSS_KINDS].filter((k) => k.type === type);

for (const k of every('jump')) {
  test(`Springen-Hindernis "${k.id}": stehend/geduckt Treffer, in allen Maßen überspringbar`, () => {
    for (const o of extremes(k)) {
      const mid = { ...o, x: stand.x + (stand.w - o.w) / 2 }; // mittig unter der Figur
      assert.equal(collides(playerBox(stand, false), mid), true, 'stehend trifft');
      assert.equal(collides(playerBox(stand, true), mid), true, 'Ducken hilft nicht');
      assert.ok(jumpable(o), `nicht überspringbar: w=${o.w} h=${o.h}`);
    }
  });
}

for (const k of every('duck')) {
  test(`Ducken-Hindernis "${k.id}": stehend Treffer, geduckt frei, nicht überspringbar`, () => {
    for (const o of extremes(k)) {
      assert.equal(collides(playerBox(stand, false), o), true, 'stehend trifft');
      assert.equal(collides(playerBox(stand, true), o), false, 'geduckt kommt durch');
      assert.ok(o.y + o.h <= GAME.groundY - GAME.overheadClearance, 'Unterkante über der Duck-Höhe');
      assert.ok(unjumpable(o), `Drüberspringen möglich: w=${o.w} h=${o.h}`);
    }
  });
}

// Zeitfenster für den Absprung (#23): vom ersten bis zum letzten Bild, in dem er noch rettet.
const windowMs = (o) => {
  const contact = stand.x + stand.w - 2 * GAME.hitboxShrink - GAME.jumpForgivenessX;
  let frames = 0;
  for (let x0 = contact; x0 < stand.x + 900; x0++) if (jumpClears(o, x0)) frames++;
  return (frames / (GAME.speed + o.speedBonus) / 60) * 1000;
};

test('Sprung-Toleranz: jedes Boden-Hindernis lässt mindestens 370 ms Spielraum (#23)', () => {
  for (const k of kindsOfType('jump')) {
    for (const o of extremes(k)) assert.ok(windowMs(o) >= 370, `${k.id} w=${o.w} h=${o.h}: ${windowMs(o)} ms`);
  }
});

test('Sprung-Toleranz: stehenbleiben trifft jedes Boden-Hindernis, egal in welcher Lage (#23)', () => {
  for (const k of kindsOfType('jump')) {
    for (const o of extremes(k)) {
      for (let phase = 0; phase < GAME.speed; phase++) {
        let hit = false;
        for (let x = 600 + phase; x > 0; x -= GAME.speed) hit ||= collides(stand, { ...o, x });
        assert.ok(hit, `${k.id} w=${o.w} h=${o.h} rutscht durch (Phase ${phase})`);
      }
    }
  }
});

test('Spring-Hinweis: nur für Boden-Hindernisse kurz vor der Figur', () => {
  const front = stand.x + stand.w;
  const at = (type, x) => ({ type, x, w: 50 });
  const near = at('jump', front + 100);
  assert.equal(jumpCue(stand, [near]), near);
  assert.equal(jumpCue(stand, [at('jump', front + 500)]), null);
  assert.equal(jumpCue(stand, [at('jump', stand.x - 60)]), null);
  assert.equal(jumpCue(stand, [at('duck', front + 100)]), null);
});
