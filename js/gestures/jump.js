// Sprung-Detektor: Zustandsautomat ready → airborne → ready.
// Auslösung: Hüfte klar über der Grundhöhe UND kurz zuvor schnelle Aufwärtsbewegung,
// Schultern steigen mit (trennt Sprung von Armheben/Aufrichten). Schwungholen in der Hocke ist erlaubt.
import { GESTURES } from '../config.js';

export function createJumpDetector(opts = {}) {
  const cfg = { ...GESTURES.JUMP, ...opts };
  let state = 'ready';
  let airSince = 0;
  let peakVel = 0;
  let peakT = 0;

  return {
    id: 'JUMP',
    cfg,
    get state() {
      return state;
    },
    reset() {
      state = 'ready';
      peakVel = 0;
    },
    update(f) {
      if (state === 'airborne') {
        // Wieder scharf bei Landung (auch wenn die Hüfte kurz verloren ging: Zeitsicherung).
        const landed = f.valid && f.hipLift < cfg.rearmLift;
        if (landed || f.t - airSince > cfg.maxAirMs) {
          state = 'ready';
          peakVel = 0;
        }
        return null;
      }
      if (!f.valid) return null;

      if (f.hipVel > peakVel || f.t - peakT > cfg.velWindowMs) {
        peakVel = Math.max(0, f.hipVel);
        peakT = f.t;
      }
      const shouldersOk =
        f.shoulderLift == null || f.shoulderLift > cfg.shoulderFactor * cfg.minLift;
      // Abheben am Schwung erkannt (auch aus der Hocke): nicht auf die volle Höhe warten
      const early = f.hipLift > cfg.earlyLift && f.hipVel >= cfg.earlyVel && (f.shoulderLift == null || f.shoulderLift > -0.05);
      if (early || (f.hipLift > cfg.minLift && peakVel >= cfg.minVel && shouldersOk)) {
        state = 'airborne';
        airSince = f.t;
        return { type: 'JUMP', lift: f.hipLift, vel: peakVel };
      }
      return null;
    },
  };
}
