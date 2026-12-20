import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME } from '../js/config.js';
import {
  POSES, POSES_2D, POSES_3D, CHARACTERS, getCharacter, animateCharacter, listCharacters, validateCharacter, drawCharacter,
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

// Minimales Fake-THREE: Gruppen und Meshes mit Position/Drehung, Geometrien und Materialien als Daten.
function fakeThree() {
  const vec = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); return this; } });
  class Object3D {
    constructor() { this.children = []; this.position = vec(); this.rotation = vec(); this.scale = vec().set(1, 1, 1); this.userData = {}; }
    add(...o) { this.children.push(...o); return this; }
  }
  class Group extends Object3D { get isGroup() { return true; } }
  class Mesh extends Object3D {
    constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; this.isMesh = true; }
  }
  const geo = (type) => class { constructor(...args) { this.type = type; this.args = args; } };
  return {
    Group, Mesh,
    BoxGeometry: geo('box'), CylinderGeometry: geo('cylinder'), ConeGeometry: geo('cone'), SphereGeometry: geo('sphere'),
    MeshLambertMaterial: class { constructor(p) { this.color = p.color; } },
  };
}

function allNodes(o, out = []) {
  out.push(o);
  for (const c of o.children) allNodes(c, out);
  return out;
}

test('Tilda im Flugzeug: build liefert eine Gruppe mit höchstens 15 Meshes (Draw-Calls)', () => {
  const THREE = fakeThree();
  const plane = getCharacter('tilda-plane', { render: '3d' });
  const g = plane.build(THREE);
  assert.ok(g instanceof THREE.Group);
  const meshes = allNodes(g).filter((n) => n.isMesh);
  assert.ok(meshes.length >= 8 && meshes.length <= 15, `${meshes.length} Meshes`);
  const colors = new Set(meshes.map((m) => m.material.color));
  for (const c of [0xffd9b8, 0xf6cf57, 0xff7eb6]) assert.ok(colors.has(c), `Farbe ${c.toString(16)} (Haut, Haare, T-Shirt)`);
});

test('Tilda im Flugzeug: alle Posen laufen ohne Fehler, Querneigung folgt roll, Propeller dreht', () => {
  const THREE = fakeThree();
  const plane = getCharacter('tilda-plane', { render: '3d' });
  const g = plane.build(THREE);
  const { prop } = g.userData.parts;
  for (const pose of POSES_3D) {
    for (const s of [{ roll: 0, t: 0, p: 0 }, { roll: 0.6, t: 1.3, p: 0.5 }, { roll: -0.6, t: 7, p: 1 }, { roll: 0.2, t: 2 }]) {
      assert.doesNotThrow(() => animateCharacter(plane, g, pose, { steer: 0, ...s }), pose);
      for (const v of [g.rotation.x, g.rotation.z, g.position.y]) assert.ok(Number.isFinite(v), `${pose}: ${v}`);
    }
  }
  animateCharacter(plane, g, 'fly', { roll: 0.5, steer: 1, t: 1 });
  assert.ok(g.rotation.z < 0, 'rechter Flügel unten = negative Drehung um z');
  const a = prop.rotation.z;
  animateCharacter(plane, g, 'fly', { roll: 0.5, steer: 1, t: 1.01 });
  assert.notEqual(prop.rotation.z, a);
});

test('3D-Figur ohne Pose "crash" wird abgelehnt, 2D-Figuren bleiben gültig', () => {
  assert.throws(() => validateCharacter({ id: 'y', render: '3d', build() {}, poses: { fly() {}, celebrate() {} } }), /crash/);
  for (const c of CHARACTERS.values()) assert.doesNotThrow(() => validateCharacter(c));
  assert.deepEqual(POSES_2D, ['run', 'jump', 'duck']);
});
