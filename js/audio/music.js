// Musik-Player: spielt ein Stück aus tracks.js per WebAudio-Synthese in Dauerschleife.
// Der AudioContext wird erst bei play() erzeugt (nach einer Nutzeraktion, Autoplay-Regeln),
// vorher ist nichts zu hören. Scheduler mit Vorlauf: Noten werden kurz im Voraus eingeplant.
import { TRACKS } from './tracks.js';

const VOLUME = 0.16;
const LOOKAHEAD_S = 0.2;
const TICK_MS = 50;

// Steigerung je Level (#21): Tempo, Tonart und zusätzliche Schichten. Stufe 1 = Stück wie geschrieben.
//   2: + Hi-Hats in Sechzehnteln, Snare auf 2 und 4, eine Tonart höher, etwas schneller
//   3: + Arpeggio aus dem aktuellen Akkord (eine Oktave über der Fläche)
//   4: + treibender Achtel-Bass, Kick auf jedem Viertel
//   5+: + Becken zu jedem Takt, weiter schneller und höher (gedeckelt)
export const INTENSITY = {
  bpmStep: 0.05, // +5 % Tempo je Stufe …
  bpmMaxFactor: 1.3, // … höchstens +30 %
  transpose: [0, 0, 2, 3, 5, 7, 7], // Halbtöne je Stufe (Index = Stufe), danach letzter Wert
};
export const intensityBpm = (bpm, level) => bpm * Math.min(INTENSITY.bpmMaxFactor, 1 + INTENSITY.bpmStep * (level - 1));
export const intensityTranspose = (level) => INTENSITY.transpose[Math.min(level, INTENSITY.transpose.length - 1)];

export const midiToFreq = (m) => 440 * 2 ** ((m - 69) / 12);

export function createMusicPlayer({
  createContext = () => new (window.AudioContext || window.webkitAudioContext)(),
  tracks = TRACKS,
  autoTick = true, // false: Tests rufen tick() selbst auf
} = {}) {
  let ctx = null;
  let master = null;
  let noise = null;
  let track = null;
  let step = 0;
  let nextTime = 0;
  let timer = null;
  let playing = false;
  let muted = false;
  let level = 1; // wirksame Stufe
  let pendingLevel = 1; // wird zum nächsten Taktanfang wirksam
  let tension = false; // Trommelwirbel (Zeit abgelaufen, Ziel kommt)

  function ensureContext() {
    if (!ctx) ctx = createContext();
    return ctx;
  }

  function newMaster() {
    master = ctx.createGain();
    master.gain.value = muted ? 0 : VOLUME;
    master.connect(ctx.destination);
  }

  function noiseBuffer() {
    if (!noise) {
      const len = Math.floor(ctx.sampleRate * 0.5) || 22050;
      noise = ctx.createBuffer(1, len, ctx.sampleRate || 44100);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return noise;
  }

  function tone(type, freq, t, dur, vol, slideTo) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noiseHit(t, dur, vol, highpass) {
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = noiseBuffer();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    let node = src;
    if (highpass) {
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = highpass;
      src.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  // Optionale Klangangaben je Stück (Standard = bisheriger Klang):
  //   leadWave, leadLen (Notenlänge in Schritten), leadVol, drumVol,
  //   pad: je Schritt ein Akkord (Array von MIDI-Nummern) oder null, klingt padLen Schritte (Fläche).
  // letzter gesetzter Wert vor/auf Schritt i (zyklisch), z. B. aktueller Akkord oder Basston
  function lastOf(arr, i) {
    if (!arr) return null;
    for (let k = 0; k < arr.length; k++) {
      const v = arr[(i - k + arr.length) % arr.length];
      if (v != null) return v;
    }
    return null;
  }

  const stepDurOf = () => 60 / intensityBpm(track.bpm, level) / 4;

  function scheduleStep(i, t) {
    const stepDur = stepDurOf();
    const tr = intensityTranspose(level);
    const f = (m) => midiToFreq(m + tr);
    const lead = track.lead[i];
    if (lead != null) tone(track.leadWave || 'square', f(lead), t, stepDur * (track.leadLen || 1.6), track.leadVol ?? 0.5);
    const bass = track.bass[i];
    if (bass != null) tone('triangle', f(bass), t, stepDur * 1.8, 0.9);
    const chord = track.pad && track.pad[i];
    if (chord) for (const n of chord) tone('sine', f(n), t, stepDur * (track.padLen || 16), track.padVol ?? 0.12);
    const dv = track.drumVol ?? 1;
    const s = i % 16;
    let d = track.drums[i] || '';
    if (level >= 2) {
      if (s % 2 === 1) d += 'h';
      if (s === 4 || s === 12) d += 's';
    }
    if (level >= 4 && s % 4 === 0) d += 'k';
    if (d.includes('k')) tone('sine', 160, t, 0.12, 1.0 * dv, 45);
    if (d.includes('s')) noiseHit(t, 0.12, 0.45 * dv, 1200);
    if (d.includes('h')) noiseHit(t, 0.04, 0.18 * dv, 7000);
    if (level >= 3) { // Arpeggio: Akkordtöne aufsteigend in Achteln
      const c = lastOf(track.pad, i);
      if (c && s % 2 === 0) tone('square', f(c[(s / 2) % c.length] + 12), t, stepDur * 1.2, 0.1);
    }
    if (level >= 4 && bass == null && s % 2 === 0) { // Achtel-Bass auf dem aktuellen Grundton
      const b = lastOf(track.bass, i);
      if (b != null) tone('triangle', f(b), t, stepDur * 1.4, 0.55);
    }
    if (level >= 5 && s === 0) noiseHit(t, 0.6, 0.3 * dv, 4000); // Becken
    if (tension) noiseHit(t, 0.07, (0.12 + 0.25 * (s / 15)) * dv, 1500); // Wirbel, schwillt je Takt an
  }

  function tick() {
    if (!playing || !ctx) return;
    while (nextTime < ctx.currentTime + LOOKAHEAD_S) {
      if (step % 16 === 0) level = pendingLevel; // Stufenwechsel nur am Taktanfang
      const stepDur = stepDurOf();
      scheduleStep(step, nextTime);
      nextTime += stepDur;
      step = (step + 1) % track.steps;
    }
  }

  function startTimer() {
    stopTimer();
    if (autoTick) timer = setInterval(tick, TICK_MS);
  }
  function stopTimer() {
    if (timer != null) clearInterval(timer);
    timer = null;
  }

  return {
    // Startet ein Stück von vorn. Muss aus einer Nutzeraktion heraus aufgerufen werden.
    play(id) {
      track = tracks[id];
      if (!track) throw new Error(`Unbekannter Musiktitel "${id}"`);
      ensureContext();
      if (master) master.disconnect();
      newMaster();
      if (ctx.resume) ctx.resume();
      step = 0;
      level = pendingLevel = 1;
      tension = false;
      nextTime = ctx.currentTime + 0.08;
      playing = true;
      tick();
      startTimer();
    },
    pause() {
      if (!playing) return;
      playing = false;
      stopTimer();
      if (ctx && ctx.suspend) ctx.suspend();
    },
    resume() {
      if (playing || !track || !ctx) return;
      if (ctx.resume) ctx.resume();
      playing = true;
      nextTime = ctx.currentTime + 0.08;
      startTimer();
    },
    stop() {
      playing = false;
      stopTimer();
      track = null;
      if (master) {
        master.disconnect(); // bereits eingeplante Noten verstummen sofort
        master = null;
      }
      if (ctx && ctx.suspend) ctx.suspend();
    },
    // Steigerung (Level ab 1); wirkt ab dem nächsten Takt. play() setzt sie auf 1 zurück.
    setIntensity(n) {
      pendingLevel = Math.max(1, Math.floor(Number(n)) || 1);
    },
    get intensity() {
      return pendingLevel;
    },
    // Trommelwirbel an/aus (sofort)
    setTension(on) {
      tension = !!on;
    },
    get tension() {
      return tension;
    },
    setMuted(m) {
      muted = !!m;
      if (master) master.gain.value = muted ? 0 : VOLUME;
    },
    toggleMuted() {
      this.setMuted(!muted);
      return muted;
    },
    get muted() {
      return muted;
    },
    get playing() {
      return playing;
    },
    get hasContext() {
      return !!ctx;
    },
    // Gemeinsamer AudioContext für Soundeffekte (js/audio/sfx.js); erst nach einer Nutzeraktion aufrufen.
    audioContext() {
      return ensureContext();
    },
    tick,
  };
}
