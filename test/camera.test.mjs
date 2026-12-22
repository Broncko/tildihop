import test from 'node:test';
import assert from 'node:assert/strict';
import { hasCamera, cameraErrorText } from '../js/pose/camera.js';
import { createController } from '../js/pose/controller.js';

const media = (list) => ({ getUserMedia() {}, enumerateDevices: async () => list });

test('hasCamera: nur mit Videoeingang, ohne Zugriff auf Fehler oder fehlende Schnittstelle zu stolpern', async () => {
  assert.equal(await hasCamera(media([{ kind: 'audioinput' }, { kind: 'videoinput', label: '' }])), true);
  assert.equal(await hasCamera(media([{ kind: 'audioinput' }])), false);
  assert.equal(await hasCamera({ getUserMedia() {}, enumerateDevices: async () => { throw new Error('nein'); } }), false);
  assert.equal(await hasCamera(undefined), false); // Seite ohne HTTPS
  assert.equal(await hasCamera({}), false);
});

test('cameraErrorText nennt immer das Handy als Ausweg', () => {
  for (const name of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'Sonstwas']) assert.match(cameraErrorText({ name, message: 'x' }), /Handy/);
});

test('Controller: Stand der Einrichtung gedrosselt, nach Bestätigung still, begin() startet neu', () => {
  const msgs = [];
  let done = 0;
  const c = createController({ onSetup: (m) => msgs.push(m), onDone: () => done++ });
  c.begin();
  for (let t = 0; t < 1000; t += 33) c.update(null, t);
  assert.ok(msgs.length >= 7 && msgs.length <= 11, String(msgs.length));
  assert.equal(msgs[0].status, 'none');
  c.receive({ type: 'SETUP_DONE', run: -1 }); // fremde Einrichtung
  assert.equal(c.setupDone, false);
  c.receive({ type: 'SETUP_DONE', run: msgs[0].run });
  const n = msgs.length;
  c.update(null, 2000);
  assert.deepEqual([c.setupDone, done, msgs.length], [true, 1, n]);
  c.begin({ restart: true });
  c.update(null, 2100);
  assert.equal(msgs.at(-1).restart, true);
});
