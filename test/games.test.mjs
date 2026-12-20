import test from 'node:test';
import assert from 'node:assert/strict';
import { GESTURE_TYPES, isGestureType } from '../js/gestures/types.js';
import { GAMES, DEFAULT_GAME, getGame, listGames, validateGame } from '../js/games/index.js';
import { createJumpDetector } from '../js/gestures/jump.js';
import { createDuckDetector } from '../js/gestures/duck.js';

test('Bewegungs-Vokabular: nur bekannte Typen, Prototyp-Schlüssel zählen nicht', () => {
  assert.ok(isGestureType('JUMP') && isGestureType('DUCK'));
  for (const bad of ['constructor', 'toString', '__proto__', 'jump', '', null, 3]) {
    assert.equal(isGestureType(bad), false, String(bad));
  }
});

test('Detektoren liefern Typen aus dem gemeinsamen Vokabular', () => {
  for (const d of [createJumpDetector(), createDuckDetector()]) assert.ok(isGestureType(d.id), d.id);
});

test('Registry: Spiele sind gültig, Standardspiel existiert, Fallback bei unbekannter ID', () => {
  assert.ok(GAMES.has(DEFAULT_GAME));
  assert.ok(listGames().length >= 1);
  assert.equal(getGame('gibt-es-nicht').id, DEFAULT_GAME);
  for (const g of listGames()) {
    assert.ok(g.gestures.every((t) => Object.hasOwn(GESTURE_TYPES, t)));
    assert.equal(typeof g.create, 'function');
  }
});

test('Validierung lehnt unbekannte Bewegung, Figur und Musik ab', () => {
  const ok = { id: 'x', name: 'X', gestures: ['JUMP'], create() {} };
  assert.doesNotThrow(() => validateGame(ok));
  assert.throws(() => validateGame({ ...ok, gestures: ['TELEPORT'] }), /Bewegung/);
  assert.throws(() => validateGame({ ...ok, gestures: [] }), /Bewegungen/);
  assert.throws(() => validateGame({ ...ok, defaultCharacter: 'nobody' }), /Figur/);
  assert.throws(() => validateGame({ ...ok, music: 'nix' }), /Musik/);
});

// Instanz-Schnittstelle des Jump'n'Run gegen Fake-Canvas: Musik startet erst mit dem Spiel.
test("Jump'n'Run: Instanz-Schnittstelle, Musik startet/pausiert/stoppt mit dem Spiel", () => {
  const raf = []; let cancelled = 0;
  Object.assign(globalThis, {
    window: { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener() {}, removeEventListener() {} },
    requestAnimationFrame: (f) => (raf.push(f), raf.length),
    cancelAnimationFrame: () => { cancelled++; },
  });
  const ctx = new Proxy({}, { get: (_, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  const canvas = { getContext: () => ctx, style: {}, width: 0, height: 0 };
  const calls = [];
  const music = { play: (id) => calls.push(['play', id]), pause: () => calls.push(['pause']), resume: () => calls.push(['resume']), stop: () => calls.push(['stop']) };

  assert.equal(calls.length, 0, 'vor create() keine Musik');
  const inst = getGame('jumpnrun').create(canvas, { music });
  assert.deepEqual(calls, [['play', 'adventure']]);
  for (const fn of ['handleGesture', 'setPaused', 'destroy']) assert.equal(typeof inst[fn], 'function');
  inst.handleGesture({ type: 'JUMP' }, 'local');
  inst.handleGesture({ type: 'DUCK', active: true }, 'local');
  inst.handleGesture({ type: 'UNBEKANNT' }, 'local'); // wird still ignoriert
  inst.setPaused(true);
  inst.setPaused(false);
  inst.destroy();
  assert.deepEqual(calls.slice(1), [['pause'], ['resume'], ['stop']]);
  assert.ok(cancelled >= 1, 'Spielschleife beendet');
});

test('Tilda fliegt: Registry-Eintrag mit Lenken, Arme ausbreiten, 3D-Figur und eigener Musik', async () => {
  const g = getGame('flight');
  assert.equal(g.id, 'flight');
  assert.deepEqual(g.gestures, ['STEER', 'ARMS_OUT']);
  assert.equal(g.defaultCharacter, 'tilda-plane');
  assert.equal(g.music, 'skyflight');
  const { getCharacter } = await import('../js/characters/index.js');
  assert.equal(getCharacter(g.defaultCharacter, { render: '3d' }).render, '3d');
  assert.ok(listGames().map((x) => x.id).includes('jumpnrun'), "Jump'n'Run bleibt");
});
