// Spiel "Tilda fliegt": Arme ausbreiten und kippen lenkt ein Flugzeug durch eine 3D-Welt.
// Spiellogik: js/flight/state.js (rein), Darstellung: js/flight/scene.js (three.js), HUD: js/flight/hud.js.
// three.js wird erst in create() per import() geladen; create() ist deshalb asynchron.
import { FLIGHT as F, FLIGHT_VIEW as V, THREE_URL } from '../config.js';
import { getCharacter } from '../characters/index.js';
import { createFlightState, setSteer, advance, restart, resetClock } from '../flight/state.js';
import { createFpsGuard } from '../flight/fps-guard.js';
import { actionOf } from '../input/keys.js';

const BEST_KEY = 'tildihop.flight.best';
const QUALITY_KEY = 'tildihop.flight.quality'; // 'low', wenn das Gerät zu langsam war
const POSE_MS = { crash: 700, celebrate: 450 };

let threePromise = null;
function loadThree() {
  if (!threePromise) {
    threePromise = import(THREE_URL).catch((err) => {
      threePromise = null; // nächster Start versucht es erneut
      throw err;
    });
  }
  return threePromise;
}

function storage(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // privater Modus o. Ä.
  }
  return null;
}

function readBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeBest(n) {
  try {
    localStorage.setItem(BEST_KEY, String(n));
  } catch {
    // privater Modus o. Ä.: Rekord gilt nur für diese Sitzung
  }
}

const clamp1 = (v) => Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));

export const flight = {
  id: 'flight',
  name: 'Tilda fliegt',
  description: 'Breite die Arme aus wie Flügel und kippe nach links und rechts. Weiche Bäumen und Häusern aus und flieg durch die Ringe!',
  gestures: ['STEER', 'ARMS_OUT'],
  defaultCharacter: 'tilda-plane',
  music: 'skyflight',

  /**
   * env = { characterId?, music?, sfx? } – sfx (js/audio/sfx.js): crash(), ring(), gameOver(), levelUp(), timeUp().
   * Liefert die gemeinsame Instanz-Schnittstelle: handleGesture, setPaused, destroy.
   */
  async create(canvas, env = {}) {
    const [THREE, { createFlightScene }, { createFlightHud }] = await Promise.all([
      loadThree(),
      import('../flight/scene.js'),
      import('../flight/hud.js'),
    ]);
    const params = new URLSearchParams(location.search);
    const character = getCharacter(env.characterId || this.defaultCharacter, { render: '3d' });
    // Qualität: ?quality=low|high erzwingt (high löscht eine gemerkte Rückstufung); sonst die
    // gemerkte Stufe, falls das Gerät beim letzten Mal zu langsam war.
    const forced = params.get('quality');
    if (forced === 'high') storage(QUALITY_KEY, null);
    const quality = forced === 'low' || (forced !== 'high' && storage(QUALITY_KEY) === 'low') ? 'low' : 'high';
    const antialias = params.get('aa') === '0' ? false : undefined; // ?aa=0: ohne Kantenglättung
    const view = createFlightScene(THREE, canvas, character, { quality, antialias }); // wirft ohne WebGL
    let hud;
    try {
      hud = createFlightHud(canvas);
    } catch (err) {
      view.dispose();
      throw err;
    }

    const { music, sfx } = env;
    const debug = params.get('debug') === '1';
    // ?seed=123: feste Welt (Screenshots, Vergleiche); sonst zufällig
    const fixedSeed = Number.isInteger(Number(params.get('seed'))) && params.has('seed') ? Number(params.get('seed')) : null;
    // ?level=3: mit Level 3 beginnen (Testen der Schwierigkeit)
    const startLevel = Math.max(1, Math.floor(Number(params.get('level'))) || 1);
    const state = createFlightState({ level: startLevel, ...(fixedSeed === null ? {} : { seed: fixedSeed }) });
    const fpsGuard = quality === 'high' && !forced ? createFpsGuard({ minFps: V.autoLowFps }) : null;
    let best = readBest();
    let paused = false;
    let destroyed = false;
    let rafId = null;
    let localSteer = 0; // Tastatur: gehalten, solange die Taste gedrückt ist
    let keyboardUsed = false;
    let armsUntil = 0; // ARMS_OUT vom Handy aktiv bis (performance.now)
    let overAt = 0;
    let pose = 'fly';
    let poseUntil = 0;
    let poseFrom = 0;
    let lastNow = null;
    let fpsFrames = 0;
    let fpsSince = 0;
    let fps = 0;

    const sound = (name) => {
      if (sfx && typeof sfx[name] === 'function') sfx[name]();
    };
    const armsActive = (now) => now < armsUntil;

    function newGame() {
      restart(state, fixedSeed ?? Math.floor(Math.random() * 2 ** 31));
      view.reset();
      hud.hideResult();
      hud.banner('Level 1', 'Los geht’s!');
      if (music && music.setIntensity) { music.setIntensity(1); music.setTension(false); }
      pose = 'fly';
      poseUntil = 0;
    }

    function handle(events, now) {
      for (const e of events) {
        if (e.type === 'ring') {
          sound('ring');
          hud.pop(`+${F.ringScore}`);
          pose = 'celebrate';
          poseFrom = now;
          poseUntil = now + POSE_MS.celebrate;
        } else if (e.type === 'crash') {
          sound('crash');
          pose = 'crash';
          poseFrom = now;
          poseUntil = now + POSE_MS.crash;
        } else if (e.type === 'timeup') {
          sound('timeUp');
          if (music && music.setTension) music.setTension(true);
          hud.banner('Zeit um!', 'Flieg durch den Zielring!');
        } else if (e.type === 'level') {
          sound('levelUp');
          if (music && music.setIntensity) { music.setTension(false); music.setIntensity(e.level); }
          hud.banner(`Level ${e.level}`, `${e.hit ? 'Volltreffer' : 'Geschafft'}! +${e.bonus} · Jetzt wird’s schneller!`);
          pose = 'celebrate';
          poseFrom = now;
          poseUntil = now + POSE_MS.celebrate * 2;
        } else if (e.type === 'gameover') {
          const record = e.score > best;
          if (record) {
            best = e.score;
            writeBest(best);
          }
          overAt = now;
          sound('gameOver');
          if (music && music.setTension) music.setTension(false);
          hud.showResult({ score: e.score, best, record, level: state.level });
        }
      }
    }

    function frame(now) {
      if (destroyed) return;
      rafId = requestAnimationFrame(frame);
      const dt = lastNow === null ? 0 : Math.min(0.25, (now - lastNow) / 1000);
      lastNow = now;
      let events = [];
      if (!paused) {
        if (localSteer !== 0) setSteer(state, localSteer);
        events = advance(state, now);
        handle(events, now);
      }
      if (now >= poseUntil && state.phase === 'playing') pose = 'fly';
      const p = poseUntil > poseFrom ? Math.min(1, (now - poseFrom) / (poseUntil - poseFrom)) : 0;
      view.update(state, { t: now / 1000, dt: paused ? 0 : dt, pose, p, events });
      view.render();
      if (fpsGuard && fpsGuard.update(now, paused)) {
        view.reduce(); // sofort leichter …
        storage(QUALITY_KEY, 'low'); // … und beim nächsten Start auch ohne Kantenglättung
      }

      hud.setScore(state.score);
      hud.setLives(state.lives, F.lives);
      hud.setClock(state.level, state.levelMs);
      hud.showHint(state.phase === 'playing' && !armsActive(now) && !keyboardUsed);
      if (debug) {
        fpsFrames++;
        if (now - fpsSince >= 500) {
          fps = (fpsFrames * 1000) / (now - fpsSince);
          fpsFrames = 0;
          fpsSince = now;
        }
        const q = view.reduced ? (quality === 'low' ? 'niedrig' : 'reduziert') : 'hoch';
        hud.setDebug(`${fps.toFixed(0)} FPS · ${view.drawCalls} Draw-Calls · ${view.particles} Partikel · ${view.animals} Tiere · Qualität ${q} · Steuer ${state.steer.toFixed(2)}`);
      }
    }

    function onKey(e) {
      if (actionOf(e) === 'ok' && state.phase === 'over' && !paused) {
        e.preventDefault();
        newGame();
      }
    }
    window.addEventListener('keydown', onKey);

    if (music) {
      music.play(this.music);
      if (music.setIntensity) music.setIntensity(state.level); // ?level=3
    }
    hud.banner(`Level ${state.level}`, 'Los geht’s!');
    rafId = requestAnimationFrame(frame);

    return {
      handleGesture(evt, source = 'remote') {
        if (paused) return;
        if (evt.type === 'STEER') {
          const v = clamp1(evt.value);
          if (source === 'local') {
            localSteer = v;
            keyboardUsed = true;
          }
          setSteer(state, v);
        } else if (evt.type === 'ARMS_OUT') {
          const now = performance.now();
          const active = evt.active === true;
          const was = armsActive(now);
          armsUntil = active ? now + F.armsTimeoutMs : 0;
          // Ergebnisbildschirm: erneutes Arme-Ausbreiten startet neu (nach kurzer Sperre)
          if (active && !was && state.phase === 'over' && now - overAt > V.restartDelayMs) newGame();
        }
      },
      setPaused(p) {
        paused = !!p;
        if (paused) {
          localSteer = 0;
          armsUntil = 0;
          setSteer(state, 0);
        } else {
          resetClock(state); // Pause nicht nachholen
        }
        if (music) paused ? music.pause() : music.resume();
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (rafId != null) cancelAnimationFrame(rafId);
        window.removeEventListener('keydown', onKey);
        if (music) music.stop();
        hud.destroy();
        view.dispose();
      },
    };
  },
};
