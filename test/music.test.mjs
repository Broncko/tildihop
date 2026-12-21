import test from 'node:test';
import assert from 'node:assert/strict';
import { createMusicPlayer, midiToFreq, intensityBpm, intensityTranspose } from '../js/audio/music.js';
import { TRACKS } from '../js/audio/tracks.js';
import { createSfx } from '../js/audio/sfx.js';

// Fake-AudioContext: zählt erzeugte Knoten und gestartete Töne, Zeit wird von Hand vorgestellt.
function fakeAudio() {
  const log = { contexts: 0, started: [], masters: [], suspended: 0, resumed: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    destination: {},
    createGain() {
      const g = { gain: param(), connected: true, connect() {}, disconnect() { this.connected = false; } };
      log.masters.push(g);
      return g;
    },
    createOscillator() {
      const frequency = { ...param(), setValueAtTime(v) { o.f = o.f ?? v; } };
      const o = { type: '', frequency, connect() {}, start(t) { log.started.push({ kind: 'osc', type: o.type, t, f: o.f }); }, stop() {} };
      return o;
    },
    createBufferSource() { return { connect() {}, start(t) { log.started.push({ kind: 'noise', t }); }, stop() {} }; },
    createBiquadFilter() { return { type: '', frequency: { value: 0 }, connect() {} }; },
    createBuffer(_, len) { return { getChannelData: () => new Float32Array(len) }; },
    suspend() { log.suspended++; },
    resume() { log.resumed++; },
  };
  return { ctx, log, createContext: () => { log.contexts++; return ctx; } };
}

test('Stücke: Raster, Tonhöhen und Tempo sind gültig', () => {
  for (const [id, t] of Object.entries(TRACKS)) {
    assert.equal(t.lead.length, t.steps, `${id} lead`);
    assert.equal(t.bass.length, t.steps, `${id} bass`);
    assert.equal(t.drums.length, t.steps, `${id} drums`);
    for (const n of [...t.lead, ...t.bass].filter((n) => n != null)) {
      assert.ok(Number.isInteger(n) && n >= 24 && n <= 96, `${id}: MIDI ${n}`);
    }
    assert.ok(t.bpm >= 120 && t.bpm <= 180, `${id}: bpm ${t.bpm} nicht flott genug`);
    assert.ok(t.lead.filter((n) => n != null).length >= t.steps / 3, 'Melodie nicht zu dünn');
  }
  assert.ok(Math.abs(midiToFreq(69) - 440) < 1e-9);
});

test('vor play() ist nichts zu hören: kein AudioContext, keine Töne', () => {
  const a = fakeAudio();
  const m = createMusicPlayer({ createContext: a.createContext, autoTick: false });
  m.tick();
  assert.equal(a.log.contexts, 0);
  assert.equal(a.log.started.length, 0);
  assert.equal(m.playing, false);
});

test('play() plant Töne voraus, die Schleife läuft nahtlos weiter', () => {
  const a = fakeAudio();
  const m = createMusicPlayer({ createContext: a.createContext, autoTick: false });
  m.play('adventure');
  assert.equal(a.log.contexts, 1);
  assert.ok(a.log.started.length > 0, 'direkt nach play() sind Töne eingeplant');
  const first = a.log.started.length;
  // 20 Sekunden vorspulen: ca. 20 s / (60/152/4 s) ≈ 200 Schritte → mehr als ein Durchlauf (64)
  for (let t = 0; t < 20; t += 0.05) { a.ctx.currentTime = t; m.tick(); }
  assert.ok(a.log.started.length > first * 20, `nur ${a.log.started.length} Töne`);
  const times = a.log.started.map((s) => s.t);
  assert.ok(times.every((t) => t >= 0), 'keine Töne in der Vergangenheit eingeplant');
  assert.ok(a.log.started.some((s) => s.type === 'square') && a.log.started.some((s) => s.type === 'triangle'));
  assert.ok(a.log.started.some((s) => s.kind === 'noise'), 'Schlagzeug vorhanden');
});

test('pause() hält Planung an und suspendiert, resume() setzt fort, stop() trennt', () => {
  const a = fakeAudio();
  const m = createMusicPlayer({ createContext: a.createContext, autoTick: false });
  m.play('adventure');
  m.pause();
  assert.equal(a.log.suspended, 1);
  const n = a.log.started.length;
  a.ctx.currentTime = 5; m.tick();
  assert.equal(a.log.started.length, n, 'pausiert: nichts Neues');
  m.resume();
  a.ctx.currentTime = 5.1; m.tick();
  assert.ok(a.log.started.length > n, 'läuft weiter');
  const master = a.log.masters[0];
  m.stop();
  assert.equal(master.connected, false, 'bereits eingeplante Töne verstummen');
  assert.equal(m.playing, false);
  const n2 = a.log.started.length;
  a.ctx.currentTime = 9; m.tick();
  assert.equal(a.log.started.length, n2);
});

test('Stumm schalten setzt die Lautstärke auf 0 und wieder zurück', () => {
  const a = fakeAudio();
  const m = createMusicPlayer({ createContext: a.createContext, autoTick: false });
  m.play('adventure');
  const master = a.log.masters[0];
  assert.ok(master.gain.value > 0);
  assert.equal(m.toggleMuted(), true);
  assert.equal(master.gain.value, 0);
  m.toggleMuted();
  assert.ok(master.gain.value > 0);
});

test('unbekannter Titel wirft', () => {
  const m = createMusicPlayer({ createContext: fakeAudio().createContext, autoTick: false });
  assert.throws(() => m.play('gibt-es-nicht'), /Unbekannter/);
});

test('Himmelsflug: Dur, 120–130 BPM, Flächen-Akkorde gültig, Raster passt', () => {
  const t = TRACKS.skyflight;
  assert.ok(t, 'Stück vorhanden');
  assert.ok(t.bpm >= 120 && t.bpm <= 130, `bpm ${t.bpm}`);
  assert.ok(t.steps >= 64 && t.steps <= 128 && t.steps % 16 === 0, '4–8 Takte');
  assert.equal(t.pad.length, t.steps);
  for (const chord of t.pad.filter(Boolean)) {
    assert.ok(Array.isArray(chord) && chord.length >= 2);
    for (const n of chord) assert.ok(Number.isInteger(n) && n >= 36 && n <= 84, `Akkord-Ton ${n}`);
  }
  // C-Dur: Melodie ohne Vorzeichen (Stammtöne)
  const white = new Set([0, 2, 4, 5, 7, 9, 11]);
  for (const n of t.lead.filter((n) => n != null)) assert.ok(white.has(n % 12), `Ton ${n} nicht in C-Dur`);
  assert.equal(t.drums.filter((d) => d.includes('s')).length, 0, 'leichtes Schlagzeug ohne Snare');
});

test('Himmelsflug: play() plant Lead, Bass und Flächen ein', () => {
  const a = fakeAudio();
  const m = createMusicPlayer({ createContext: a.createContext, autoTick: false });
  m.play('skyflight');
  a.ctx.currentTime = 2;
  m.tick();
  const waves = new Set(a.log.started.filter((e) => e.kind === 'osc').map((e) => e.type));
  for (const w of ['triangle', 'sine']) assert.ok(waves.has(w), w);
  m.stop();
});

function sfxSetup() {
  const a = fakeAudio();
  const music = createMusicPlayer({ createContext: a.createContext, autoTick: false });
  return { a, music, sfx: createSfx(music) };
}

test('Soundeffekte: vor dem ersten Effekt kein AudioContext; danach derselbe wie die Musik', () => {
  const { a, music, sfx } = sfxSetup();
  assert.equal(a.log.contexts, 0);
  music.play('skyflight');
  const before = a.log.started.length;
  sfx.crash();
  assert.equal(a.log.contexts, 1, 'ein gemeinsamer Kontext');
  assert.ok(a.log.started.length - before >= 2, 'Crash plant Rauschen und Ton');
  assert.ok(a.log.started.slice(before).some((e) => e.kind === 'noise'));
});

test('Soundeffekte: Ring plant ein Arpeggio, stumm geschaltet ist die Lautstärke 0', () => {
  const { a, music, sfx } = sfxSetup();
  sfx.ring();
  const ring = a.log.started.filter((e) => e.kind === 'osc');
  assert.ok(ring.length >= 4, 'mehrere Töne');
  assert.ok(ring[3].t > ring[0].t, 'aufsteigend nacheinander');
  assert.ok(sfx.gain > 0);
  music.setMuted(true);
  sfx.ring();
  assert.equal(sfx.gain, 0);
  music.setMuted(false);
  sfx.crash();
  assert.ok(sfx.gain > 0);
});

test('Soundeffekte: viele Ringe kurz hintereinander überlagern sich ohne Fehler', () => {
  const { a, sfx } = sfxSetup();
  assert.doesNotThrow(() => {
    for (let i = 0; i < 20; i++) { sfx.ring(); a.ctx.currentTime += 0.01; }
    sfx.crash();
    sfx.gameOver();
  });
  assert.ok(a.log.started.length >= 20 * 4);
});

test('Soundeffekte: Level-Fanfare und Zeit-um-Signal planen mehrere Töne', () => {
  const { a, sfx } = sfxSetup();
  sfx.levelUp();
  const n = a.log.started.length;
  assert.ok(n >= 4);
  sfx.timeUp();
  assert.ok(a.log.started.length - n >= 2);
});

// Eine Schleife des Stücks auf Stufe n abspielen (Zeit von Hand vorstellen), Ereignisse zählen.
function loopAt(n, { tension = false } = {}) {
  const a = fakeAudio();
  const m = createMusicPlayer({ createContext: a.createContext, autoTick: false });
  m.play('skyflight');
  m.setIntensity(n);
  m.setTension(tension);
  const t = TRACKS.skyflight;
  const loopS = (t.steps * 60) / intensityBpm(t.bpm, n) / 4;
  // erster Takt kann noch auf Stufe 1 laufen: einen Takt vorlaufen, dann eine Schleife messen
  for (let x = 0; x < 2 * loopS + 1; x += 0.05) { a.ctx.currentTime = x; m.tick(); }
  const t0 = loopS / 2, t1 = t0 + loopS;
  const ev = a.log.started.filter((e) => e.t >= t0 && e.t < t1);
  return { m, ev, osc: ev.filter((e) => e.kind === 'osc'), noise: ev.filter((e) => e.kind === 'noise') };
}

test('Musik-Steigerung: je Level schneller und höher, gedeckelt', () => {
  assert.equal(intensityBpm(124, 1), 124);
  for (let l = 1; l < 12; l++) {
    assert.ok(intensityBpm(124, l + 1) >= intensityBpm(124, l));
    assert.ok(intensityTranspose(l + 1) >= intensityTranspose(l));
  }
  assert.ok(intensityBpm(124, 2) > 124);
  assert.ok(intensityBpm(124, 99) <= 124 * 1.3 + 1e-9);
  assert.ok(intensityTranspose(2) > 0);
  // höchster Ton bleibt im hörbaren, angenehmen Bereich
  const top = Math.max(...TRACKS.skyflight.lead.filter((n) => n != null)) + intensityTranspose(99);
  assert.ok(top <= 96);
});

test('Musik-Steigerung: höhere Stufe = mehr Schichten pro Schleife, transponiert', () => {
  const counts = [1, 2, 3, 4, 5].map((n) => loopAt(n));
  for (let i = 1; i < counts.length; i++) {
    assert.ok(counts[i].ev.length > counts[i - 1].ev.length, `Stufe ${i + 1} dichter als ${i}`);
  }
  assert.ok(counts[2].osc.some((e) => e.type === 'square'), 'Stufe 3: Arpeggio');
  // Stufe 1: Melodie-Grundton der Partitur; Stufe 2: eine Tonart höher
  const lead1 = counts[0].osc.filter((e) => e.type === 'triangle').map((e) => e.f);
  const lead2 = counts[1].osc.filter((e) => e.type === 'triangle').map((e) => e.f);
  assert.ok(lead1.some((f) => Math.abs(f - midiToFreq(76)) < 1e-6));
  assert.ok(lead2.some((f) => Math.abs(f - midiToFreq(76 + intensityTranspose(2))) < 1e-6));
  const score = [...TRACKS.skyflight.lead, ...TRACKS.skyflight.bass].filter((n) => n != null);
  const isScore = (f, tr) => score.some((n) => Math.abs(f - midiToFreq(n + tr)) < 1e-6);
  assert.ok(lead2.every((f) => isScore(f, intensityTranspose(2))), 'alle Töne transponiert');
  assert.ok(!lead2.every((f) => isScore(f, 0)), 'nicht mehr in der Ausgangstonart');
});

test('Musik-Steigerung: Wechsel erst am Taktanfang, play() setzt zurück; Wirbel', () => {
  const a = fakeAudio();
  const m = createMusicPlayer({ createContext: a.createContext, autoTick: false });
  m.play('skyflight');
  m.setIntensity(3);
  assert.equal(m.intensity, 3);
  m.play('skyflight');
  assert.equal(m.intensity, 1);
  assert.equal(m.tension, false);
  const plain = loopAt(2).noise.length;
  const roll = loopAt(2, { tension: true }).noise.length;
  assert.ok(roll - plain >= TRACKS.skyflight.steps * 0.9, 'Wirbel: Schlag auf jedem Schritt');
});
