// Spiel "Bunte Wiese": Lauf aus der Ego-Perspektive, 60 Sekunden, Springen, Ducken, Seitschritt.
// Regeln: js/run/state.js (rein), Anzeige: js/run/hud.js, Szene und Level: docs/spikes/wiese/ (Spike #19).
// Die Szene (three.js, Modelle) wird erst in create() geladen; tv.html braucht dafür die Import-Map.
import { createRun } from '../run/state.js';
import { actionOf } from '../input/keys.js';

const LOB = ['Super!', 'Toll!', 'Klasse!', 'Ja!', 'Prima!'];
const TEMPO = { bilder: 90, ms: 20.3, faktor: 0.83, stufen: 3 }; // im Mittel langsamer als ms (≈ 49 FPS): Auflösung senken
const NOCHMAL_NACH = 3; // s Ergebnis zeigen, bevor ein Sprung neu startet

export const run = {
  id: 'run',
  name: 'Bunte Wiese',
  description: 'Lauf über die Wiese! Spring über Hindernisse, duck dich und mach einen Schritt nach links oder rechts. Die Pfeile zeigen dir, was kommt.',
  gestures: ['JUMP', 'DUCK', 'LANE', 'MOVE'],
  music: 'adventure',

  async create(canvas, { music, sfx } = {}) {
    const [{ erstelleSzene }, LEVEL, { createRunHud }] = await Promise.all([
      import('../../docs/spikes/wiese/szene.js'),
      import('../../docs/spikes/wiese/level.js'),
      import('../run/hud.js'),
    ]);
    const params = new URLSearchParams(location.search);
    const szene = await erstelleSzene(canvas, { breite: parseInt(params.get('res'), 10) || 1920 });
    Object.assign(canvas.style, { width: '100vw', height: '100vh' }); // füllt den Schirm bei jeder inneren Auflösung
    const hud = createRunHud(canvas);
    const spiel = createRun({ hindernisse: LEVEL.HINDERNISSE, dauer: LEVEL.DAUER });
    const debug = params.get('debug') === '1';
    let paused = false, destroyed = false, rafId = null, letzte = null, fertigSeit = 0, bilder = 0, seit = 0, fps = 0, messN = 0, messMs = 0, stufe = 0;
    const ton = (name) => sfx?.[name]?.();

    function neu() {
      spiel.restart();
      hud.hideResult();
      hud.setScore(0);
      hud.pop('3', 'zahl');
      if (music) music.play(run.music);
    }

    function melde(events) {
      for (const e of events) {
        if (e.type === 'zahl') hud.pop(String(e.n), 'zahl');
        else if (e.type === 'los') hud.pop('Los!', 'zahl');
        else if (e.type === 'geschafft') {
          hud.setScore(spiel.geschafft);
          hud.pop(LOB[e.i % LOB.length], 'gut');
          ton('ring');
        } else if (e.type === 'treffer') {
          hud.pop(e.grund === 'frueh' ? 'Zu früh!' : e.grund === 'keiner' ? 'Kein Sprung!' : 'Hoppla!', 'hoppla');
          ton('crash');
        } else if (e.type === 'spring') hud.pop('Spring!', 'zahl');
        else if (e.type === 'spaet') hud.pop('Zu spät!', 'hoppla');
        else if (e.type === 'ziel') {
          fertigSeit = spiel.uhr;
          hud.showResult(e);
        }
      }
    }

    function frame(now) {
      if (destroyed) return;
      rafId = requestAnimationFrame(frame);
      const dt = letzte === null ? 0 : (now - letzte) / 1000, vorher = spiel.t;
      letzte = now;
      if (paused) return;
      melde(spiel.advance(dt));
      if (dt > 0 && dt < 0.1) { messN++; messMs += dt * 1000; } // Aussetzer (Tab im Hintergrund) zählen nicht
      if (messN >= TEMPO.bilder) {
        if (messMs / messN > TEMPO.ms && stufe < TEMPO.stufen) { stufe++; szene.verkleinere(TEMPO.faktor); }
        messN = messMs = 0;
      }
      if (spiel.phase === 'lauf') for (const k of szene.klaenge) if (k.t > vorher && k.t <= spiel.t) ton(k.k);
      szene.zeige(spiel.phase === 'countdown' ? 1.2 - spiel.countdown * 0.4 : spiel.t, spiel);
      if (debug) {
        bilder++;
        if (now - seit > 500) { fps = (bilder * 1000) / (now - seit); bilder = 0; seit = now; }
        hud.setDebug(`${fps.toFixed(0)} FPS · ${canvas.width}×${canvas.height} · ${spiel.t.toFixed(1)} s · Spur ${spiel.spur} · Seite ${spiel.d.toFixed(2)} · ${spiel.duck ? 'geduckt' : spiel.sprung ? 'Sprung' : 'läuft'}`);
      }
    }

    function onKey(e) {
      if (actionOf(e) === 'ok' && spiel.phase === 'fertig' && !paused && !e.repeat) {
        e.preventDefault();
        neu();
      }
    }
    window.addEventListener('keydown', onKey);
    neu();
    rafId = requestAnimationFrame(frame);

    return {
      spiel, // für Werkzeuge (tools/wiese-smoke.mjs)
      handleGesture(evt, source = 'remote') {
        if (paused) return;
        if (evt.type === 'JUMP' && spiel.phase === 'fertig') {
          if (spiel.uhr - fertigSeit > NOCHMAL_NACH) neu();
          return;
        }
        spiel.bewegung(evt, source === 'local');
      },
      setPaused(p) {
        paused = !!p;
        letzte = null; // Pause nicht nachholen
        if (paused) {
          spiel.bewegung({ type: 'DUCK', active: false });
          spiel.bewegung({ type: 'LANE', lane: 0 });
          spiel.bewegung({ type: 'MOVE', x: 0, y: 0 });
        }
        if (music) paused ? music.pause() : music.resume();
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        cancelAnimationFrame(rafId);
        window.removeEventListener('keydown', onKey);
        if (music) music.stop();
        hud.destroy();
        szene.dispose();
      },
    };
  },
};
