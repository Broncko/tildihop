// Bewegungstest der Einrichtung (rein, ohne DOM, in Node testbar): Jede Bewegung wird einmal gemacht
// und als erkannt oder nicht erkannt gemeldet. Dabei stellt sich die Erkennung auf die Person ein:
// Wer kleinere Bewegungen macht, bekommt niedrigere Schwellen (nie höhere als der Standard).
import { PRACTICE } from '../config.js';

export const STEPS = Object.freeze([
  { id: 'jump', name: 'Springen', aufgabe: 'Spring einmal hoch!', fast: 'Fast! Spring noch etwas höher.' },
  { id: 'duck', name: 'Ducken', aufgabe: 'Geh in die Hocke!', fast: 'Fast! Geh noch etwas tiefer.' },
  { id: 'left', name: 'Schritt nach links', aufgabe: 'Mach einen großen Schritt nach links!', fast: 'Fast! Mach den Schritt nach links größer.' },
  { id: 'right', name: 'Schritt nach rechts', aufgabe: 'Mach einen großen Schritt nach rechts!', fast: 'Fast! Mach den Schritt nach rechts größer.' },
  { id: 'arms', name: 'Arme ausbreiten', aufgabe: 'Breite die Arme aus wie Flügel!', fast: 'Fast! Streck die Arme weiter zur Seite.' },
  { id: 'tilt', name: 'Kippen', aufgabe: 'Lass die Arme ausgebreitet und kippe zur Seite!', fast: 'Fast! Kippe noch etwas weiter.' },
  { id: 'lie', name: 'Hinlegen', aufgabe: 'Leg dich flach auf den Boden, quer zur Kamera!', fast: 'Fast! Leg dich ganz flach hin.' },
].map(Object.freeze));

const WRONG = { jump: 'ein Sprung', duck: 'Ducken', left: 'ein Schritt nach links', right: 'ein Schritt nach rechts', lie: 'Hinlegen' };

/** Text für den TV zum Zustand aus createPractice().update(). */
export function practiceText(p) {
  const s = STEPS[p.step] || STEPS[0];
  if (p.done) return p.results.includes('no') ? 'Fertig! Nicht alles wurde erkannt, spielen kannst du trotzdem.' : 'Alles erkannt. Super gemacht!';
  if (p.phase === 'lost') return 'Ich sehe dich nicht. Stell dich vor die Kamera.';
  if (p.phase === 'ok') return p.adapted ? 'Erkannt! Ich habe mich auf dich eingestellt.' : 'Erkannt! Super!';
  if (p.phase === 'no') return 'Leider nicht erkannt. Weiter geht’s.';
  if (p.phase === 'ready' && !p.results.some(Boolean)) return 'Super! Jetzt testen wir deine Bewegungen.';
  if (p.phase === 'ready') return s.id === 'tilt' ? s.aufgabe : 'Stell dich wieder in die Mitte.';
  if (p.note === 'almost') return s.fast;
  if (p.note === 'nothing') return `Nichts erkannt. ${s.aufgabe}`;
  if (WRONG[p.note]) return `Das war ${WRONG[p.note]}. ${s.aufgabe}`;
  return s.aufgabe;
}

// Welcher Schritt gehört zu einem Gesten-Event?
function stepOf(e) {
  if (e.type === 'JUMP') return 'jump';
  if (e.type === 'DUCK') return e.active ? 'duck' : null;
  if (e.type === 'LIE') return e.active ? 'lie' : null;
  if (e.type === 'LANE') return e.lane < 0 ? 'left' : e.lane > 0 ? 'right' : null;
  if (e.type === 'ARMS_OUT') return e.active ? 'arms' : null;
  if (e.type === 'STEER') return Math.abs(e.value) >= PRACTICE.tiltValue ? 'tilt' : null;
  return null;
}

/** detectors = { jump, duck, lie, lane, arms, steer }; ihre cfg-Schwellen werden angepasst. */
export function createPractice(detectors, cfg = PRACTICE) {
  const { jump, duck, lie, lane, arms } = detectors;
  // je Schritt: Messwert, Schwelle lesen/setzen, Untergrenze
  const ratio = (d, enter, exit) => d.cfg[exit] / d.cfg[enter];
  const rDuck = ratio(duck, 'enterDepth', 'exitDepth'), rLane = ratio(lane, 'enterShift', 'exitShift'), rArms = ratio(arms, 'enterSpan', 'exitSpan'), rLie = ratio(lie, 'enterDepth', 'exitDepth');
  const setLane = (v) => { lane.cfg.enterShift = v; lane.cfg.exitShift = v * rLane; };
  const M = {
    jump: { value: (f) => f.hipLift, get: () => jump.cfg.minLift, set: (v) => { jump.cfg.minLift = v; jump.cfg.rearmLift = Math.min(jump.cfg.rearmLift, v * 0.6); }, min: cfg.minJump },
    duck: { value: (f) => (f.shoulderLift != null ? -f.shoulderLift : f.hipLift == null ? null : -f.hipLift), get: () => duck.cfg.enterDepth, set: (v) => { duck.cfg.enterDepth = v; duck.cfg.exitDepth = v * rDuck; }, min: cfg.minDuck },
    left: { value: (f) => (f.hipShift == null ? null : -f.hipShift), get: () => lane.cfg.enterShift, set: setLane, min: cfg.minLane },
    right: { value: (f) => f.hipShift, get: () => lane.cfg.enterShift, set: setLane, min: cfg.minLane },
    arms: { value: (f) => (f.armHeight != null && Math.abs(f.armHeight) < arms.cfg.exitHeight ? f.armSpan : 0), get: () => arms.cfg.enterSpan, set: (v) => { arms.cfg.enterSpan = v; arms.cfg.exitSpan = v * rArms; }, min: cfg.minArms },
    lie: { value: (f) => (f.shoulderLift == null ? null : -f.shoulderLift), get: () => lie.cfg.enterDepth, set: (v) => { lie.cfg.enterDepth = v; lie.cfg.exitDepth = v * rLie; }, min: cfg.minLie },
    tilt: { value: () => 0, get: () => 1, set() {}, min: 1 },
  };

  let queue = STEPS.map((_, i) => i);
  const results = STEPS.map(() => null); // null | 'ok' | 'no'
  let round = 1, phase = 'ready', since = null, still = null, note = null, wrong = null;
  let peak = 0, peakVel = 0, tries = [], adapted = false, done = false, lastT = null, activeMs = 0, down = false; // down: vom Hinlegen noch nicht wieder aufgestanden

  const id = () => STEPS[queue[0]].id;
  const enter = (p, t) => { phase = p; since = t; still = null; };
  const clearPeak = () => { peak = 0; peakVel = 0; };

  function finish(ok, t) {
    results[queue[0]] = ok ? 'ok' : 'no';
    note = wrong = null;
    enter(ok ? 'ok' : 'no', t);
  }

  // Schwelle nur senken: deutlich unter den gezeigten Ausschlag, nie unter die Untergrenze.
  function tune(amount) {
    const m = M[id()], v = Math.max(m.min, amount * cfg.tuneFactor);
    if (v < m.get()) m.set(v);
  }

  function next(t) {
    if (results[queue[0]] === 'ok' && !adapted && peak > 0) tune(peak); // Ausschlag der erkannten Bewegung
    queue.shift();
    if (!queue.length && round === 1 && results.includes('no')) {
      round = 2;
      queue = results.flatMap((r, i) => (r === 'no' ? [i] : []));
    }
    adapted = false;
    tries = [];
    activeMs = 0;
    clearPeak();
    if (!queue.length) { done = true; since = t; } else enter('ready', t);
  }

  const state = (t, over) => ({
    step: queue[0] ?? STEPS.length - 1, phase, note, adapted, round, results: results.slice(), done,
    ready: done && t - since >= cfg.doneMs, ...over,
  });

  return {
    /** Messwerte eines Bildes und die dabei ausgelösten Gesten-Events. */
    update(f, events = []) {
      const t = f.t, dt = lastT === null ? 0 : t - lastT;
      lastT = t;
      if (since === null) since = t;
      if (done) return state(t);
      if (!f.calibrated || (f.lost > cfg.lostMs && !(f.deepLost && id() === 'lie'))) return state(t, { phase: 'lost' }); // Zeitlimits laufen nicht weiter

      if (lie.active) down = true;
      else if (!duck.active) down = false;
      const m = M[id()], v = m.value(f) ?? 0;
      peak = Math.max(peak, v);
      peakVel = Math.max(peakVel, f.hipVel || 0);

      if (phase === 'ok' || phase === 'no') {
        if (t - since >= cfg.resultMs) next(t);
        return state(t);
      }

      const seen = events.map(stepOf).filter((x) => x && !(down && x === 'duck')); // Aufstehen ist kein Ducken
      if (seen.includes(id())) { finish(true, t); return state(t); }

      if (phase === 'ready') {
        const neutral = id() === 'tilt' || (!duck.active && !lie.active && lane.lane === 0 && Math.abs(f.hipLift ?? 0) < 0.12);
        if (!neutral) still = null;
        else if (still === null) still = t;
        if ((still !== null && t - still >= cfg.stillMs) || t - since > cfg.readyMaxMs) { enter('active', t); clearPeak(); }
        return state(t);
      }

      activeMs += dt;
      // Andere Bewegung erkannt: erst nach kurzer Zeit melden (Schwungholen vor dem Sprung ist auch Ducken)
      const other = seen.find((x) => WRONG[x]);
      if (other && !wrong) wrong = { id: other, t };
      if (wrong && wrong.id === 'duck' && (id() === 'jump' || id() === 'lie') && duck.active) wrong.t = t; // Schwungholen bzw. unterwegs zum Boden: erst nach dem Aufstehen urteilen
      if (wrong && t - wrong.t > cfg.wrongMs) { note = wrong.id; wrong = null; clearPeak(); }

      // Versuch: Ausschlag deutlich, aber nicht erkannt, und wieder zurück
      const thr = m.get();
      if (!wrong && peak > thr * cfg.tryFrom && v < thr * cfg.tryBack) {
        tries.push({ peak, vel: peakVel });
        clearPeak();
        note = 'almost';
        if (tries.length >= 2) { // zweimal ähnlich: Die Person bewegt sich kleiner, Erkennung anpassen
          const two = tries.slice(-2), small = Math.min(...two.map((x) => x.peak));
          if (small * cfg.tuneFactor >= m.min) {
            tune(small);
            if (id() === 'jump') jump.cfg.minVel = Math.max(cfg.minJumpVel, Math.min(jump.cfg.minVel, cfg.tuneFactor * Math.min(...two.map((x) => x.vel))));
            adapted = true;
            finish(true, t);
            return state(t);
          }
        }
        if (tries.length >= cfg.maxTries) { finish(false, t); return state(t); }
      }
      if (!note && activeMs > cfg.nothingMs) note = 'nothing';
      if (activeMs > cfg.giveUpMs) finish(false, t);
      return state(t);
    },
    /** Schritt am TV übersprungen (OK). */
    skip(step) {
      if (!done && queue[0] === step && phase !== 'ok' && phase !== 'no') { round = 2; finish(false, lastT ?? 0); }
    },
    get done() { return done; },
  };
}
