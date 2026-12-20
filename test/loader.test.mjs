import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameLoader } from '../js/games/loader.js';

// Wartet, bis alle ausstehenden Promise-Ketten durchlaufen sind.
const flush = () => new Promise((r) => setTimeout(r, 0));

function fakeInstance() {
  return { destroyed: 0, destroy() { this.destroyed++; } };
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

test('Lader: synchrone Instanz wird übergeben, danach nicht mehr „lädt“', async () => {
  const loader = createGameLoader();
  const inst = fakeInstance();
  let ready = null;
  loader.load(() => inst, { onReady: (i) => (ready = i), onError: () => assert.fail('kein Fehler erwartet') });
  assert.equal(loader.loading, true);
  await flush();
  assert.equal(ready, inst);
  assert.equal(loader.loading, false);
});

test('Lader: asynchrone Instanz wird nach dem Promise übergeben', async () => {
  const loader = createGameLoader();
  const d = deferred();
  const inst = fakeInstance();
  let ready = null;
  loader.load(() => d.promise, { onReady: (i) => (ready = i), onError: () => assert.fail() });
  await flush();
  assert.equal(ready, null, 'vor dem Laden nichts starten');
  assert.equal(loader.loading, true);
  d.resolve(inst);
  await flush();
  assert.equal(ready, inst);
  assert.equal(loader.loading, false);
});

test('Lader: Fehler (Promise oder Exception) geht an onError, Ladezustand endet', async () => {
  const loader = createGameLoader();
  const errors = [];
  loader.load(() => Promise.reject(new Error('netz')), { onReady: () => assert.fail(), onError: (e) => errors.push(e.message) });
  await flush();
  loader.load(() => { throw new Error('webgl'); }, { onReady: () => assert.fail(), onError: (e) => errors.push(e.message) });
  await flush();
  assert.deepEqual(errors, ['netz', 'webgl']);
  assert.equal(loader.loading, false);
});

test('Lader: Esc während des Ladens – später fertige Instanz startet nicht und wird zerstört', async () => {
  const loader = createGameLoader();
  const d = deferred();
  const inst = fakeInstance();
  let readyCalls = 0;
  loader.load(() => d.promise, { onReady: () => readyCalls++, onError: () => readyCalls++ });
  loader.cancel();
  assert.equal(loader.loading, false);
  d.resolve(inst);
  await flush();
  assert.equal(readyCalls, 0);
  assert.equal(inst.destroyed, 1, 'verworfene Instanz wird aufgeräumt');
});

test('Lader: Esc während des Ladens – späterer Fehler wird verschluckt', async () => {
  const loader = createGameLoader();
  const d = deferred();
  let errorCalls = 0;
  loader.load(() => d.promise, { onReady: () => assert.fail(), onError: () => errorCalls++ });
  loader.cancel();
  d.reject(new Error('zu spät'));
  await flush();
  assert.equal(errorCalls, 0);
});

test('Lader: neuer Start verdrängt einen noch ladenden Start', async () => {
  const loader = createGameLoader();
  const first = deferred();
  const second = fakeInstance();
  const firstInst = fakeInstance();
  const got = [];
  loader.load(() => first.promise, { onReady: (i) => got.push(i), onError: () => assert.fail() });
  loader.load(() => second, { onReady: (i) => got.push(i), onError: () => assert.fail() });
  await flush();
  first.resolve(firstInst);
  await flush();
  assert.deepEqual(got, [second]);
  assert.equal(firstInst.destroyed, 1);
  assert.equal(second.destroyed, 0);
});

test('Lader: Abbruch ohne laufenden Start ist harmlos', () => {
  const loader = createGameLoader();
  assert.doesNotThrow(() => loader.cancel());
  assert.equal(loader.loading, false);
});
