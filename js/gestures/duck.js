// Ducken-Detektor: gehaltener Zustand (Hocke oder Bücken), kein Impuls wie JUMP.
// Signal: Absenkung der Schultern unter die Stehhöhe (Torso-Längen); ohne Schultern ersatzweise
// die Hüfte. Hysterese + Mindesthaltezeit trennen Ducken vom kurzen Einsinken vor dem Absprung.
// Events: { type: 'DUCK', active } bei Wechsel und als Heartbeat alle heartbeatMs, solange
// aktiv – der DataChannel ist unzuverlässig, ein verlorenes "aufgestanden" darf nicht hängen bleiben.
import { GESTURES } from '../config.js';

export function createDuckDetector(opts = {}) {
  const cfg = { ...GESTURES.DUCK, ...opts };
  let active = false;
  let enterSince = null;
  let exitSince = null;
  let lastSignalT = 0;
  let lastSentT = -Infinity;

  function emit(t, on) {
    lastSentT = t;
    return { type: 'DUCK', active: on };
  }

  function release(t) {
    active = false;
    enterSince = exitSince = null;
    return emit(t, false);
  }

  return {
    id: 'DUCK',
    cfg,
    get active() {
      return active;
    },
    // Liefert bei aktivem Ducken ein "aufgestanden"-Event (Kamera/Erkennung gestoppt).
    reset() {
      const was = active;
      active = false;
      enterSince = exitSince = null;
      return was ? { type: 'DUCK', active: false } : undefined;
    },
    update(f) {
      let depth = null;
      if (f.calibrated) {
        if (f.shoulderLift != null) depth = -f.shoulderLift;
        else if (f.valid && f.hipLift != null) depth = -f.hipLift;
      }

      if (depth == null) {
        // Körper (kurz) nicht messbar: Zustand halten, dann loslassen.
        if (active && f.t - lastSignalT > cfg.releaseLostMs) return release(f.t);
        if (active && f.t - lastSentT >= cfg.heartbeatMs) return emit(f.t, true);
        return null;
      }
      lastSignalT = f.t;

      if (!active) {
        if (depth > cfg.enterDepth) {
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

      if (depth < cfg.exitDepth) {
        if (exitSince == null) exitSince = f.t;
        if (f.t - exitSince >= cfg.exitHoldMs) return release(f.t);
      } else {
        exitSince = null;
      }
      return f.t - lastSentT >= cfg.heartbeatMs ? emit(f.t, true) : null;
    },
  };
}
