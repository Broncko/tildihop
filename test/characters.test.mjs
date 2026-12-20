import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME } from '../js/config.js';
import {
  POSES, POSES_3D, CHARACTERS, getCharacter, listCharacters, validateCharacter, drawCharacter,
} from '../js/characters/index.js';

// Fake-Canvas-Kontext: zeichnet nichts, merkt sich aber alle Koordinaten (Bounding-Box).
function recorder() {
  const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, calls: 0 };
  const pt = (x, y, r = 0) => {
    b.minX = Math.min(b.minX, x - r); b.maxX = Math.max(b.maxX, x + r);
    b.minY = Math.min(b.minY, y - r); b.maxY = Math.max(b.maxY, y + r);
  };
  const ctx = new Proxy({}, {
    set: () => true,
    get: (_, name) => {
      switch (name) {
        case 'arc': return (x, y, r) => { b.calls++; pt(x, y, r); };
        case 'fillRect': return (x, y, w, h) => { b.calls++; pt(x, y); pt(x + w, y + h); };
        case 'moveTo': case 'lineTo': return (x, y) => { b.calls++; pt(x, y); };
        case 'arcTo': return (x1, y1) => { b.calls++; pt(x1, y1); };
        default: return () => { b.calls++; };
      }
    },
  });
  return { ctx, b };
}

const STAND = { x: 180, y: GAME.groundY - 72, w: 56, h: 72, frame: 0, vy: 0 };
const DUCKED = { x: 180, y: GAME.groundY - GAME.duckHeight, w: 56, h: GAME.duckHeight, frame: 0, vy: 0 };

test('Standardfigur ist Tilda', () => {
  assert.equal(GAME.defaultCharacter, 'tilda');
  assert.equal(getCharacter().id, 'tilda');
  assert.equal(getCharacter('gibt-es-nicht').id, 'tilda');
});

test('mehrere Figuren sind registriert', () => {
  assert.ok(CHARACTERS.size >= 2);
  assert.ok(listCharacters().some((c) => c.id === 'block'));
});

test('Figur ohne unterstützte Bewegung wird abgelehnt', () => {
  assert.throws(() => validateCharacter({ id: 'x', poses: { run() {}, jump() {} } }), /duck/);
});

test('3D-Figuren: Validierung und Auswahl nach Darstellung', () => {
  const ok = { id: 'x3', render: '3d', build() {}, poses: { fly() {}, crash() {}, celebrate() {} } };
  assert.doesNotThrow(() => validateCharacter(ok));
  assert.throws(() => validateCharacter({ ...ok, build: undefined }), /build/);
  assert.throws(() => validateCharacter({ ...ok, poses: { fly() {}, crash() {} } }), /celebrate/);
  assert.throws(() => validateCharacter({ ...ok, render: 'vr' }), /Darstellung/);
  const plane = getCharacter('tilda-plane', { render: '3d' });
  assert.equal(plane.id, 'tilda-plane');
  for (const pose of POSES_3D) assert.equal(typeof plane.poses[pose], 'function');
  // unpassende oder unbekannte ID → Standardfigur der jeweiligen Darstellung
  assert.equal(getCharacter('tilda', { render: '3d' }).id, 'tilda-plane');
  assert.equal(getCharacter('tilda-plane').id, 'tilda');
  assert.equal(getCharacter('gibt-es-nicht', { render: '3d' }).id, 'tilda-plane');
  assert.equal(listCharacters().find((c) => c.id === 'tilda-plane').render, '3d');
});

for (const [id, character] of CHARACTERS) {
  if (character.render === '3d') continue; // 3D-Figuren zeichnen nicht ins Canvas
  for (const pose of POSES) {
    test(`${id}: Pose "${pose}" zeichnet innerhalb der Kollisionsbox`, () => {
      const box = pose === 'duck' ? DUCKED : STAND;
      for (const frame of [0, 7, 19, 41]) {
        for (const vy of [-14, 0, 14]) {
          const { ctx, b } = recorder();
          drawCharacter(character, ctx, pose, { ...box, frame, vy });
          assert.ok(b.calls > 5, 'zeichnet etwas');
          // Zopf und Arme dürfen seitlich überstehen, nach oben/unten nur wenig.
          assert.ok(b.minX >= box.x - 24 && b.maxX <= box.x + box.w + 24, `x: ${b.minX}..${b.maxX}`);
          assert.ok(b.minY >= box.y - 4, `oben: ${b.minY} < ${box.y - 4}`);
          assert.ok(b.maxY <= box.y + box.h + 2, `unten: ${b.maxY} > ${box.y + box.h + 2}`);
        }
      }
    });
  }
}
