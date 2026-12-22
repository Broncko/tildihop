// Soundeffekte (WebAudio-Synthese, keine Dateien). Nutzt den AudioContext des Musik-Players
// (ein Kontext für alles, entsteht erst nach einer Nutzeraktion), eigener Lautstärkeregler,
// respektiert die Stummschaltung (M) des Players. Mehrere Effekte dürfen sich überlagern:
// jeder Aufruf erzeugt eigene, kurzlebige Knoten.

const VOLUME = 0.35;
const midi = (m) => 440 * 2 ** ((m - 69) / 12);

export function createSfx(music, { volume = VOLUME } = {}) {
  let ctx = null;
  let out = null;
  let noise = null;

  // Kontext holen, Ausgang anlegen und Lautstärke (stumm = 0) für diesen Effekt setzen.
  function begin() {
    const c = music.audioContext();
    if (c !== ctx) {
      ctx = c;
      out = ctx.createGain();
      out.connect(ctx.destination);
      noise = null;
    }
    out.gain.value = music.muted ? 0 : volume;
    return ctx.currentTime + 0.01;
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
    g.connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function burst(t, dur, vol) {
    if (!noise) {
      const len = Math.floor((ctx.sampleRate || 44100) * 0.6);
      noise = ctx.createBuffer(1, len, ctx.sampleRate || 44100);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    src.buffer = noise;
    f.type = 'lowpass';
    f.frequency.value = 1800;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  return {
    // Rauschstoß + fallender Ton, ca. 0,6 s
    crash() {
      const t = begin();
      burst(t, 0.35, 0.9);
      tone('sawtooth', 420, t, 0.6, 0.35, 55);
      tone('sine', 120, t, 0.25, 0.8, 40);
    },
    // aufsteigendes Arpeggio „Pling“, ca. 0,4 s
    ring() {
      const t = begin();
      [84, 88, 91, 96].forEach((n, i) => tone('triangle', midi(n), t + i * 0.06, 0.22, 0.45));
      tone('sine', midi(108), t + 0.18, 0.2, 0.12);
    },
    // dumpfer Knall (Kanone, Feuerwerk), ca. 0,4 s
    knall() {
      const t = begin();
      burst(t, 0.4, 0.55);
      tone('sine', 150, t, 0.3, 0.6, 38);
    },
    // absteigende Töne zum Spielende, ca. 1 s
    gameOver() {
      const t = begin();
      [79, 76, 72, 67].forEach((n, i) => tone('triangle', midi(n), t + i * 0.18, 0.35, 0.4));
    },
    // kleine Fanfare „Level geschafft“, ca. 0,9 s
    levelUp() {
      const t = begin();
      [72, 76, 79].forEach((n, i) => tone('square', midi(n), t + i * 0.12, 0.14, 0.18));
      tone('triangle', midi(84), t + 0.36, 0.55, 0.45);
      tone('triangle', midi(88), t + 0.36, 0.55, 0.3);
    },
    // kurzer Doppelton „Zeit um, Ziel kommt“
    timeUp() {
      const t = begin();
      tone('triangle', midi(81), t, 0.15, 0.35);
      tone('triangle', midi(81), t + 0.2, 0.25, 0.35);
    },
    get gain() {
      return out ? out.gain.value : null;
    },
  };
}
