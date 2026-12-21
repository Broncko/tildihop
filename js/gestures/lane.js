// Seitschritt-Detektor (Spike #19): gehaltener Zustand wie DUCK, aber mit drei Werten.
// Signal: seitliche Verschiebung der Hüfte gegenüber der Standposition (features.hipShift, Torso-Längen,
// > 0 = rechte Seite des Kindes). Hysterese und Mindesthaltezeit trennen den Schritt vom Wackeln.
// Events: { type: 'LANE', lane } bei Wechsel und als Heartbeat, solange lane ≠ 0.
import { GESTURES } from '../config.js';

export function createLaneDetector(opts = {}) {
  const cfg = { ...GESTURES.LANE, ...opts };
  let lane = 0;
  let candidate = 0;
  let since = null;
  let lastSignalT = 0;
  let lastSentT = -Infinity;

  function emit(t, l) {
    lane = l;
    lastSentT = t;
    return { type: 'LANE', lane: l };
  }

  // Ziel-Spur aus der Verschiebung (mit Hysterese um die aktuelle Spur)
  function target(shift) {
    if (shift > cfg.enterShift) return 1;
    if (shift < -cfg.enterShift) return -1;
    if (Math.abs(shift) < cfg.exitShift) return 0;
    return lane; // dazwischen: bleiben
  }

  return {
    id: 'LANE',
    cfg,
    get lane() {
      return lane;
    },
    reset() {
      const was = lane;
      lane = candidate = 0;
      since = null;
      return was !== 0 ? { type: 'LANE', lane: 0 } : undefined;
    },
    update(f) {
      if (!f.calibrated || f.hipShift == null) {
        if (lane !== 0 && f.t - lastSignalT > cfg.releaseLostMs) return emit(f.t, 0);
        return null;
      }
      lastSignalT = f.t;
      const want = target(f.hipShift);
      if (want === lane) {
        since = null;
        return lane !== 0 && f.t - lastSentT >= cfg.heartbeatMs ? emit(f.t, lane) : null;
      }
      if (want !== candidate || since === null) {
        candidate = want;
        since = f.t;
      }
      return f.t - since >= cfg.holdMs ? emit(f.t, want) : null;
    },
  };
}
