// Spiel "Bunte Wiese": Lauf aus der Ego-Perspektive, Springen, Ducken, Seitschritt, ab Level 3 Hinlegen.
// Jedes Level öffnet sich erst, wenn das vorige bis ins Ziel gespielt wurde (egal mit wie vielen Sternen).
// Regeln: js/run/state.js (rein), Anzeige: js/run/hud.js, Szene und Level: docs/spikes/wiese/ (Spike #19).
// Die Szene (three.js, Modelle) wird erst in create() geladen; tv.html braucht dafür die Import-Map.
import { createRun } from '../run/state.js';
import { actionOf } from '../input/keys.js';

const LOB = ['Super!', 'Toll!', 'Klasse!', 'Ja!', 'Prima!'];
const TEMPO = { bilder: 90, ms: 20.3, faktor: 0.83, stufen: 3 }; // im Mittel langsamer als ms (≈ 49 FPS): Auflösung senken
const NOCHMAL_NACH = 3; // s Ergebnis zeigen, bevor ein Sprung neu startet

const MUSIK = 'adventure';
const KEY = 'tildihop.run.level'; // höchstes bis ins Ziel gespieltes Level
let gespielt = 0; // falls localStorage fehlt: gilt für diese Sitzung
export function gespieltesLevel() {
  try { return Math.max(gespielt, Number(localStorage.getItem(KEY)) || 0); } catch { return gespielt; }
}
export function merkeLevel(nr) {
  gespielt = Math.max(gespieltesLevel(), nr);
  try { localStorage.setItem(KEY, String(gespielt)); } catch { /* privater Modus o. Ä. */ }
}

const lauf = ({ nr, naechstes = null, gestures = ['JUMP', 'DUCK', 'LANE', 'MOVE'], ...meta }) => ({
  ...meta,
  /** Hinweis, warum das Spiel noch nicht wählbar ist, sonst null */
  gesperrt: () => (gespieltesLevel() >= nr - 1 ? null : `Spiele zuerst Level ${nr - 1} bis ins Ziel!`),
  gestures,
  music: MUSIK,

  async create(canvas, { music, sfx, starte } = {}) {
    const [{ erstelleSzene }, LEVEL, { createRunHud }] = await Promise.all([
      import('../../docs/spikes/wiese/szene.js'),
      import('../../docs/spikes/wiese/level.js'),
      import('../run/hud.js'),
    ]);
    const params = new URLSearchParams(location.search);
    const level = LEVEL.LEVELS[nr - 1];
    const szene = await erstelleSzene(canvas, { breite: parseInt(params.get('res'), 10) || 1920, level });
    Object.assign(canvas.style, { width: '100vw', height: '100vh' }); // füllt den Schirm bei jeder inneren Auflösung
    const hud = createRunHud(canvas);
    const spiel = createRun({ hindernisse: level.HINDERNISSE, dauer: level.DAUER }, level.REGELN);
    const weiter = starte && naechstes; // nach dem Ziel geht es mit dem nächsten Level weiter
    const debug = params.get('debug') === '1';
    let paused = false, destroyed = false, rafId = null, letzte = null, fertigSeit = 0, bilder = 0, seit = 0, fps = 0, messN = 0, messMs = 0, stufe = 0;
    const ton = (name) => sfx?.[name]?.();

    function anfang() {
      hud.hideResult();
      hud.hideNochmal();
      hud.setScore(spiel.geschafft); // am Speicherpunkt zählen die Hindernisse davor schon
      hud.pop('3', 'zahl');
    }
    function neu() {
      spiel.restart();
      anfang();
      if (music) music.play(MUSIK);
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
          hud.pop(e.grund === 'frueh' ? 'Zu früh!' : e.grund === 'keiner' ? 'Kein Sprung!' : e.grund === 'tiefer' ? 'Ganz flach hinlegen!' : 'Hoppla!', 'hoppla');
          ton('crash');
        } else if (e.type === 'spring') hud.pop('Spring!', 'zahl');
        else if (e.type === 'leg') hud.pop('Hinlegen!', 'zahl');
        else if (e.type === 'auf') hud.pop('Aufstehen!', 'zahl');
        else if (e.type === 'spaet') hud.pop('Zu spät!', 'hoppla');
        else if (e.type === 'pause') hud.showNochmal(e);
        else if (e.type === 'neustart') anfang(); // Musik läuft weiter
        else if (e.type === 'ziel') {
          fertigSeit = spiel.uhr;
          merkeLevel(nr);
          hud.showResult({ ...e, nr, weiter: weiter ? nr + 1 : null });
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
      // Beim Zählen läuft die Szene langsam auf den Start zu (am Speicherpunkt fast in Zeitlupe, dort ist der Lauf schon im Gang)
      const zaehlTempo = spiel.startT > 2 ? 0.12 : 0.4;
      szene.zeige(spiel.phase === 'countdown' ? spiel.startT - spiel.countdown * zaehlTempo : spiel.t, spiel);
      if (debug) {
        bilder++;
        if (now - seit > 500) { fps = (bilder * 1000) / (now - seit); bilder = 0; seit = now; }
        hud.setDebug(`${fps.toFixed(0)} FPS · ${canvas.width}×${canvas.height} · ${spiel.t.toFixed(1)} s · Spur ${spiel.spur} · Seite ${spiel.d.toFixed(2)} · ${spiel.liegt ? 'liegt' : spiel.duck ? 'geduckt' : spiel.sprung ? 'Sprung' : 'läuft'}`);
      }
    }

    // Nach dem Ziel: nächstes Level, im letzten Level nochmal
    const danach = () => (weiter ? starte(naechstes) : neu());
    function onKey(e) {
      if (actionOf(e) === 'ok' && spiel.phase === 'fertig' && !paused && !e.repeat) {
        e.preventDefault();
        danach();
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
          if (spiel.uhr - fertigSeit > NOCHMAL_NACH) danach();
          return;
        }
        spiel.bewegung(evt, source === 'local');
      },
      setPaused(p) {
        paused = !!p;
        letzte = null; // Pause nicht nachholen
        if (paused) {
          spiel.bewegung({ type: 'DUCK', active: false }, true);
          spiel.bewegung({ type: 'LIE', active: false });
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
});

export const run = lauf({
  id: 'run', nr: 1, naechstes: 'run2',
  name: 'Bunte Wiese',
  description: 'Level 1: Lauf über die Wiese! Spring über Hindernisse, duck dich und mach einen Schritt nach links oder rechts. Die Pfeile zeigen dir, was kommt.',
});

export const run2 = lauf({
  id: 'run2', nr: 2, naechstes: 'run3',
  name: 'Bunte Wiese 2: Der Krabbenkönig',
  description: 'Level 2: Stachelpendel, Bienenschwärme und am Ende der Krabbenkönig! Schaffe alle Hindernisse, sonst geht es von vorn los.',
});

export const run3 = lauf({
  id: 'run3', nr: 3, gestures: ['JUMP', 'DUCK', 'LIE', 'LANE', 'MOVE'],
  name: 'Bunte Wiese 3: Der Wolkendrache',
  description: 'Level 3: 90 Sekunden mit Geysiren, Schnappblumen und dem Wolkendrachen! Neu: Leg dich flach auf den Boden. Ab dem Drachen gibt es einen Speicherpunkt.',
});
