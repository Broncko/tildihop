// Bewegungssteuerung hinter einer Kamera, gemeinsam für Handy (js/play.js) und eigene Kamera des
// TV-Geräts (js/local-camera.js): Landmarken → Messwerte → Gesten-Events, dazu die Einrichtung.
// Rein, ohne DOM. Einrichtung in zwei Schritten: 1. Position (Umriss passt sich an, Stehhöhe wird
// gemessen), 2. Bewegungstest (js/pose/practice.js).
import { GESTURES, SETUP } from '../config.js';
import { assessPosition, createOutline, createSetupTracker, HINTS } from './position.js';
import { createPractice, practiceText } from './practice.js';
import { createFeatureExtractor } from './features.js';
import { createGestureEngine } from '../gestures/index.js';
import { createJumpDetector } from '../gestures/jump.js';
import { createDuckDetector } from '../gestures/duck.js';
import { createLieDetector } from '../gestures/lie.js';
import { createArmsDetector } from '../gestures/arms.js';
import { createSteerDetector } from '../gestures/steer.js';
import { createLaneDetector } from '../gestures/lane.js';
import { createMoveDetector } from '../gestures/move.js';

/** Schwellen aus den URL-Parametern (siehe README, „Debug & Tuning“), sonst Standard. */
function optionsFrom(params) {
  const num = (name, def) => parseFloat(params.get(name)) || def;
  const pair = (name, g, enter, exit) => {
    const v = num(name, g[enter]);
    return { [enter]: v, [exit]: v * (g[exit] / g[enter]) };
  };
  return {
    jump: { minLift: num('lift', GESTURES.JUMP.minLift), minVel: num('vel', GESTURES.JUMP.minVel) },
    duck: pair('duck', GESTURES.DUCK, 'enterDepth', 'exitDepth'),
    lie: pair('lie', GESTURES.LIE, 'enterDepth', 'exitDepth'),
    arms: pair('arms', GESTURES.ARMS_OUT, 'enterSpan', 'exitSpan'),
    lane: pair('lane', GESTURES.LANE, 'enterShift', 'exitShift'),
    steer: { maxDeg: num('tiltmax', GESTURES.STEER.maxDeg), deadDeg: num('tiltdead', GESTURES.STEER.deadDeg) },
  };
}

/**
 * onEvent(evt): erkannte Bewegung. onSetup(msg): Stand der Einrichtung, gedrosselt; jede Nachricht
 * enthält alles, weil der Kanal zum TV unzuverlässig ist. onText(text): Hinweis zur Einrichtung.
 * onDone(): Einrichtung vom TV bestätigt.
 */
export function createController({ params = new URLSearchParams(), aspect = 3 / 4, onEvent, onSetup, onText, onDone } = {}) {
  const opts = optionsFrom(params);
  // Neue Bewegung = Detektor hier ergänzen (siehe js/gestures/).
  const jump = createJumpDetector(opts.jump);
  const duck = createDuckDetector(opts.duck);
  const lie = createLieDetector(opts.lie);
  const arms = createArmsDetector(opts.arms);
  const steer = createSteerDetector({ ...opts.steer, arms }); // nach arms
  const lane = createLaneDetector(opts.lane);
  const detectors = { jump, duck, lie, lane, arms, steer };
  let frameEvents = []; // Events des aktuellen Bildes für den Bewegungstest
  const engine = createGestureEngine([jump, duck, lie, arms, steer, lane, createMoveDetector({ lane, duck })], (evt) => {
    frameEvents.push(evt);
    onEvent && onEvent(evt);
  });
  const setupTracker = createSetupTracker();
  let features = createFeatureExtractor({ aspect });
  let outline = createOutline(aspect);
  let lastOutline = null;
  let practice = null; // Bewegungstest, beginnt nach guter Position
  let done = false;
  let run = Date.now(); // Kennung dieser Einrichtung
  let restarted = false; // neu angefordert: der TV öffnet die Einrichtung wieder
  let lastSend = -Infinity;

  function reset() {
    features.reset();
    engine.reset();
  }

  function setup(landmarks, f, tMs) {
    const msg = { type: 'SETUP', run, restart: restarted, status: 'ok', progress: 1, ready: false };
    if (!practice) {
      const pos = assessPosition(landmarks);
      const r = setupTracker.update(pos.status, f.calibrated && !f.calibrating, tMs);
      if (r.started) reset(); // die Person steht jetzt dort, wo sie spielt: Stehhöhe neu messen
      Object.assign(msg, { status: r.status, progress: r.progress });
      lastOutline = outline.update(pos, landmarks, tMs);
      if (r.ready) practice = createPractice(detectors);
      onText && onText(`Schau auf den Fernseher: ${HINTS[r.status]}`);
    }
    if (practice) {
      const p = practice.update(f, frameEvents);
      Object.assign(msg, { practice: p, ready: p.ready });
      onText && onText(practiceText(p));
    }
    msg.outline = lastOutline;
    if (msg.ready || tMs - lastSend >= SETUP.sendIntervalMs) {
      lastSend = tMs;
      onSetup && onSetup(msg);
    }
  }

  return {
    detectors,
    reset,
    get setupDone() {
      return done;
    },
    /** Seitenverhältnis des echten Kamerabilds (für Torso-Länge und Umriss) */
    setAspect(a) {
      features = createFeatureExtractor({ aspect: a });
      outline = createOutline(a);
    },
    // Jede Einrichtung beginnt von vorn, immer mit Bewegungstest und den Standard-Schwellen.
    begin({ restart = restarted } = {}) {
      restarted = restart;
      Object.assign(jump.cfg, GESTURES.JUMP, opts.jump);
      Object.assign(duck.cfg, GESTURES.DUCK, opts.duck);
      Object.assign(lie.cfg, GESTURES.LIE, opts.lie);
      Object.assign(lane.cfg, GESTURES.LANE, opts.lane);
      Object.assign(arms.cfg, GESTURES.ARMS_OUT, opts.arms);
      reset();
      done = false;
      run = Date.now();
      practice = null;
      lastSend = -Infinity;
      setupTracker.reset();
      outline.reset();
    },
    /** Nachricht vom TV: Bewegung überspringen bzw. Einrichtung bestätigt */
    receive(msg) {
      if (!msg) return;
      if (msg.type === 'SETUP_SKIP' && practice) practice.skip(msg.step);
      if (msg.type === 'SETUP_DONE' && !done && (!msg.run || msg.run === run)) {
        done = true;
        onDone && onDone();
      }
    },
    /** Ein Kamerabild auswerten (landmarks = null: niemand erkannt); liefert die Messwerte. */
    update(landmarks, tMs, { connected = true } = {}) {
      const f = features.update(landmarks, tMs);
      frameEvents = [];
      engine.update(f);
      if (connected && !done) setup(landmarks, f, tMs);
      return f;
    },
  };
}
