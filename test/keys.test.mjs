import test from 'node:test';
import assert from 'node:assert/strict';
import { actionOf, createLongPress } from '../js/input/keys.js';

test('Tastatur: Pfeile, Leertaste, Enter, Esc, M', () => {
  const cases = [
    [{ code: 'ArrowUp', key: 'ArrowUp', keyCode: 38 }, 'up'],
    [{ code: 'Space', key: ' ', keyCode: 32 }, 'up'],
    [{ code: 'ArrowDown', key: 'ArrowDown', keyCode: 40 }, 'down'],
    [{ code: 'KeyS', key: 's', keyCode: 83 }, 'down'],
    [{ code: 'ArrowLeft', key: 'ArrowLeft', keyCode: 37 }, 'left'],
    [{ code: 'KeyD', key: 'd', keyCode: 68 }, 'right'],
    [{ code: 'Enter', key: 'Enter', keyCode: 13 }, 'ok'],
    [{ code: 'Escape', key: 'Escape', keyCode: 27 }, 'back'],
    [{ code: 'Backspace', key: 'Backspace', keyCode: 8 }, 'back'],
    [{ code: 'KeyM', key: 'm', keyCode: 77 }, 'mute'],
  ];
  for (const [e, a] of cases) assert.equal(actionOf(e), a, JSON.stringify(e));
});

test('Fernbedienung: nur key oder nur keyCode geliefert', () => {
  const cases = [
    [{ key: 'ArrowUp' }, 'up'],
    [{ key: 'Up' }, 'up'],
    [{ key: 'Select' }, 'ok'],
    [{ key: 'GoBack' }, 'back'],
    [{ key: 'MediaPlayPause' }, 'mute'],
    [{ key: 'ContextMenu' }, 'mute'],
    [{ code: '', key: 'Unidentified', keyCode: 4 }, 'back'],
    [{ code: '', key: 'Unidentified', keyCode: 23 }, 'ok'],
    [{ code: '', key: 'Unidentified', keyCode: 179 }, 'mute'],
    [{ keyCode: 38 }, 'up'],
    [{ keyCode: 13 }, 'ok'],
  ];
  for (const [e, a] of cases) assert.equal(actionOf(e), a, JSON.stringify(e));
});

test('keine Verwechslung: Buchstaben mit Fernbedienungs-keyCodes bleiben ohne Aktion', () => {
  assert.equal(actionOf({ code: 'KeyR', key: 'r', keyCode: 82 }), null, 'R ist nicht Menü');
  assert.equal(actionOf({ code: 'KeyU', key: 'u', keyCode: 85 }), null);
  assert.equal(actionOf({ code: '', key: 'r', keyCode: 82 }), null, 'auch ohne code');
  assert.equal(actionOf({ code: 'KeyQ', key: 'q', keyCode: 81 }), null);
  assert.equal(actionOf(null), null);
});

test('Langes Drücken: mit Wiederholungen genau einmal, kurz = nie', () => {
  const lp = createLongPress(800);
  assert.equal(lp.press(0), false);
  assert.equal(lp.press(500), false);
  assert.equal(lp.press(820), true);
  assert.equal(lp.press(900), false, 'nur einmal');
  assert.equal(lp.release(1000), false, 'schon ausgelöst');
  assert.equal(lp.press(2000), false);
  assert.equal(lp.release(2300), false, 'kurzer Druck');
  assert.equal(lp.held, false);
});

test('Langes Drücken: ohne Wiederholungen entscheidet das Loslassen', () => {
  const lp = createLongPress(800);
  lp.press(0);
  assert.equal(lp.held, true);
  assert.equal(lp.release(1200), true);
});
