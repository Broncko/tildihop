// Hinlegen-Detektor (Lauf-Spiel, Level 3): gehaltener Zustand wie DUCK, aber nur flach am Boden.
// Signal: Schultern UND Hüfte weit unter der Stehhöhe (Torso-Längen). Hocken und Sitzen lassen die
// Schultern zu hoch, der Vierfüßlerstand die Hüfte. Liegende werden schlechter erkannt oder rutschen
// unten aus dem Bild: Verschwindet der Körper aus tiefer Haltung (features.deepLost), gilt das als liegend.
// Events: { type: 'LIE', active } bei Wechsel und als Heartbeat, solange aktiv.
import { GESTURES } from '../config.js';

export function createLieDetector(opts = {}) {
  const cfg = { ...GESTURES.LIE, ...opts };
  let active = false, enterSince = null, exitSince = null, lastSignalT = 0, lastSentT = -Infinity;

  function emit(t, on) {
    active = on;
    enterSince = exitSince = null;
    lastSentT = t;
    return { type: 'LIE', active: on };
  }

  return {
    id: 'LIE',
    cfg,
    get active() {
      return active;
    },
    reset() {
      const was = active;
      active = false;
      enterSince = exitSince = null;
      return was ? { type: 'LIE', active: false } : undefined;
    },
    update(f) {
      const beat = () => (active && f.t - lastSentT >= cfg.heartbeatMs ? emit(f.t, true) : null);
      const depth = f.calibrated && f.shoulderLift != null ? -f.shoulderLift : null;
      if (depth == null) {
        if (active) return f.t - lastSignalT > cfg.releaseLostMs ? emit(f.t, false) : beat();
        if (f.deepLost && f.lost >= cfg.lostEnterMs && f.lost < cfg.releaseLostMs) {
          lastSignalT = f.t;
          return emit(f.t, true);
        }
        return null;
      }
      lastSignalT = f.t;
      if (!active) {
        const flat = depth > cfg.enterDepth && (f.hipLift == null || -f.hipLift > cfg.enterHip);
        if (!flat) enterSince = null;
        else if (enterSince == null) enterSince = f.t;
        return flat && f.t - enterSince >= cfg.enterHoldMs ? emit(f.t, true) : null;
      }
      if (depth >= cfg.exitDepth) exitSince = null;
      else if (exitSince == null) exitSince = f.t;
      return exitSince != null && f.t - exitSince >= cfg.exitHoldMs ? emit(f.t, false) : beat();
    },
  };
}
