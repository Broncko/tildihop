// Musik-Player: spielt ein Stück aus tracks.js per WebAudio-Synthese in Dauerschleife.
// Der AudioContext wird erst bei play() erzeugt (nach einer Nutzeraktion, Autoplay-Regeln),
// vorher ist nichts zu hören. Scheduler mit Vorlauf: Noten werden kurz im Voraus eingeplant.
import { TRACKS } from './tracks.js';

const VOLUME = 0.16;
const LOOKAHEAD_S = 0.2;
const TICK_MS = 50;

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
  function scheduleStep(i, t) {
    const stepDur = 60 / track.bpm / 4;
    const lead = track.lead[i];
    if (lead != null) tone(track.leadWave || 'square', midiToFreq(lead), t, stepDur * (track.leadLen || 1.6), track.leadVol ?? 0.5);
    const bass = track.bass[i];
    if (bass != null) tone('triangle', midiToFreq(bass), t, stepDur * 1.8, 0.9);
    const chord = track.pad && track.pad[i];
    if (chord) for (const n of chord) tone('sine', midiToFreq(n), t, stepDur * (track.padLen || 16), track.padVol ?? 0.12);
    const dv = track.drumVol ?? 1;
    const d = track.drums[i] || '';
    if (d.includes('k')) tone('sine', 160, t, 0.12, 1.0 * dv, 45);
    if (d.includes('s')) noiseHit(t, 0.12, 0.45 * dv, 1200);
    if (d.includes('h')) noiseHit(t, 0.04, 0.18 * dv, 7000);
  }

  function tick() {
    if (!playing || !ctx) return;
    const stepDur = 60 / track.bpm / 4;
    while (nextTime < ctx.currentTime + LOOKAHEAD_S) {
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
