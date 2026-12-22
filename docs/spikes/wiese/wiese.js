// Spike #19: Vorschau von „Bunte Wiese“, selbstlaufend (das Spiel mit Bewegungserkennung startet über tv.html).
// Alles ist eine Funktion der Zeit: zeige(t) ergibt immer dasselbe Bild (für Standbilder und Video).
import { actionOf } from '../../../js/input/keys.js';
import { createMusicPlayer } from '../../../js/audio/music.js';
import { createSfx } from '../../../js/audio/sfx.js';
import * as K from './strecke.js';
import { LEVELS } from './level.js';
import { erstelleSzene } from './szene.js';

const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const canvas = document.createElement('canvas');
document.body.prepend(canvas);
const szene = await erstelleSzene(canvas, { breite: parseInt(params.get('res'), 10) || 1920, ao: params.get('ao') !== '0', bloom: params.get('bloom') !== '0', level: LEVELS[(parseInt(params.get('level'), 10) || 1) - 1] });
const { zeige, bild, scene, renderer, klaenge } = szene;

// ---------------------------------------------------------------- Ablauf
const musik = createMusicPlayer(), sfx = createSfx(musik);
let start = null, letzte = 0, ton = false;
const fest = params.get('t');
function starte(mitTon) {
  start = performance.now();
  letzte = 0;
  ton = mitTon;
  $('start').hidden = true;
  if (ton) musik.play('adventure');
}
const werte = [];
let vorher = performance.now(), hudT = 0;
function schleife(jetzt) {
  requestAnimationFrame(schleife);
  werte.push(jetzt - vorher);
  if (werte.length > 90) werte.shift();
  vorher = jetzt;
  let t = start === null ? 0.35 + 0.0001 * Math.sin(jetzt) : (jetzt - start) / 1000;
  if (start === null) t = (jetzt / 1000) % 0.9; // wartend: die Monster am Rand hüpfen
  zeige(t);
  if (start !== null) {
    if (ton) for (const e of klaenge) if (e.t > letzte && e.t <= t) sfx[e.k]();
    letzte = t;
    if (t > K.DAUER + 4 && $('start').hidden) {
      $('label').textContent = 'Nochmal? OK drücken';
      $('start').hidden = false;
      if (params.get('auto') === '1') starte(false);
    }
  }
  if (params.get('debug') === '1' && jetzt - hudT > 400) {
    hudT = jetzt;
    const m = werte.reduce((a, b) => a + b, 0) / werte.length;
    $('debug').textContent = `${(1000 / m).toFixed(0)} FPS · ${renderer.domElement.width}×${renderer.domElement.height} · ${t.toFixed(1)} s\n${bild.info.calls} Draw-Calls · ${(bild.info.tris / 1e6).toFixed(2)} Mio. Dreiecke`;
  }
}
const los = () => { if (start === null || !$('start').hidden) starte(true); };
addEventListener('pointerdown', los);
addEventListener('keydown', (e) => {
  const a = actionOf(e);
  if (a === 'ok' || a === 'up') { e.preventDefault(); if (!e.repeat) los(); }
  if (a === 'mute') musik.toggleMuted();
});

// Für Werkzeuge (Standbilder, Video, Messung): tools/wiese-shot.mjs
window.wiese = {
  zeige, dauer: K.DAUER, bild, scene, renderer, ladeMs: szene.ladeMs,
  gpu: () => { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : '?'; },
  // Durchsatz: viele Bilder hintereinander, erst am Ende auf die GPU warten (entspricht dem laufenden Spiel)
  durchsatz(von = 0, bis = K.DAUER, n = 120) {
    const gl = renderer.getContext(), px = new Uint8Array(4), warte = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    warte();
    const a = performance.now();
    for (let i = 0; i < n; i++) zeige(von + ((bis - von) * i) / n);
    const cpu = performance.now() - a;
    warte();
    return { ms: (performance.now() - a) / n, cpu: cpu / n };
  },
  // Bildzeit einschließlich GPU (readPixels wartet, bis das Bild fertig ist)
  messe(von = 0, bis = K.DAUER, schritt = 0.1) {
    const gl = renderer.getContext(), px = new Uint8Array(4), ms = [];
    let calls = 0, tris = 0;
    for (let t = von; t < bis; t += schritt) {
      const a = performance.now();
      zeige(t);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      ms.push([performance.now() - a, t]);
      calls = Math.max(calls, bild.info.calls);
      tris = Math.max(tris, bild.info.tris);
    }
    const sortiert = ms.map((m) => m[0]).sort((a, b) => a - b);
    return { mittel: sortiert.reduce((a, b) => a + b, 0) / ms.length, p95: sortiert[Math.floor(ms.length * 0.95)], max: ms.reduce((a, b) => (b[0] > a[0] ? b : a)), calls, tris };
  },
};
if (fest !== null) {
  $('start').hidden = true;
  zeige(parseFloat(fest));
} else {
  $('label').textContent = 'Los geht’s! OK drücken';
  if (params.get('auto') === '1') starte(false);
  requestAnimationFrame(schleife);
}
document.body.dataset.ready = '1';
