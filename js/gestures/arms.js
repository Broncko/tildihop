// Arme-ausbreiten-Detektor: gehaltener Zustand wie DUCK (Hysterese, Mindesthaltezeit, Heartbeat).
// Signal: beide Arme (Handgelenk oder ersatzweise Ellbogen) seitlich weit außerhalb der Schultern
// und im Mittel etwa auf Schulterhöhe (armSpan/armHeight aus features.js, beide neigungsunabhängig).
// Die Mindesthaltezeit trennt das Ausbreiten vom Armwedeln, bei dem die Arme die Waagerechte nur
// kurz durchlaufen.
// Events: { type: 'ARMS_OUT', active } bei Wechsel und als Heartbeat alle heartbeatMs, solange aktiv.
import { GESTURES } from '../config.js';

export function createArmsDetector(opts = {}) {
  const cfg = { ...GESTURES.ARMS_OUT, ...opts };
  let active = false;
  let enterSince = null;
  let exitSince = null;
  let lastSignalT = 0;
  let lastSentT = -Infinity;

  function emit(t, on) {
    lastSentT = t;
    return { type: 'ARMS_OUT', active: on };
  }

  function release(t) {
    active = false;
    enterSince = exitSince = null;
    return emit(t, false);
  }

  return {
    id: 'ARMS_OUT',
    cfg,
    get active() {
      return active;
    },
    // Liefert bei aktivem Zustand ein "Arme unten"-Event (Kamera/Erkennung gestoppt).
    reset() {
      const was = active;
      active = false;
      enterSince = exitSince = null;
      return was ? { type: 'ARMS_OUT', active: false } : undefined;
    },
    update(f) {
      const span = f.armSpan;
      const height = f.armHeight;

      if (span == null || height == null) {
        // Arme (kurz) nicht messbar: Zustand halten, dann loslassen.
        if (active && f.t - lastSignalT > cfg.releaseLostMs) return release(f.t);
        if (active && f.t - lastSentT >= cfg.heartbeatMs) return emit(f.t, true);
        return null;
      }
      lastSignalT = f.t;

      if (!active) {
        if (span >= cfg.enterSpan && Math.abs(height) <= cfg.enterHeight) {
          if (enterSince == null) enterSince = f.t;
          if (f.t - enterSince >= cfg.enterHoldMs) {
            active = true;
            exitSince = null;
            return emit(f.t, true);
          }
        } else {
          enterSince = null;
        }
        return null;
      }

      if (span < cfg.exitSpan || Math.abs(height) > cfg.exitHeight) {
        if (exitSince == null) exitSince = f.t;
        if (f.t - exitSince >= cfg.exitHoldMs) return release(f.t);
      } else {
        exitSince = null;
      }
      return f.t - lastSentT >= cfg.heartbeatMs ? emit(f.t, true) : null;
    },
  };
}
