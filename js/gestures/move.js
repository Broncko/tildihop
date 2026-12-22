// Körperbewegung stufenlos: Das Spiel folgt dem Körper sofort, statt auf die sichere Erkennung von
// Seitschritt (LANE) oder Ducken (DUCK) zu warten. Die beiden bleiben für Wertung und andere Spiele.
// Event: { type: 'MOVE', x, y }; x −1 … +1 = links … rechts (±1 dort, wo LANE umschaltet),
// y 0 … 1 = stehend … geduckt (1 dort, wo DUCK einrastet). Aus der Geschwindigkeit wird ein kleines
// Stück vorausgerechnet (leadS), das gleicht Glättung und Übertragung aus.
import { GESTURES } from '../config.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** lane, duck: Detektoren, deren (an die Person angepasste) Schwellen gelten. */
export function createMoveDetector({ lane, duck }, opts = {}) {
  const cfg = { ...GESTURES.MOVE, ...opts };
  let x = 0, y = 0, sentT = -Infinity, signalT = -Infinity, prev = null, vx = 0, vy = 0;

  const ramp = (v, dead, full) => clamp((v - dead) / (full - dead), 0, 1);
  const emit = (t, nx, ny) => {
    x = nx;
    y = ny;
    sentT = t;
    return { type: 'MOVE', x: +x.toFixed(3), y: +y.toFixed(3) };
  };

  return {
    id: 'MOVE',
    cfg,
    reset() {
      const was = x !== 0 || y !== 0;
      x = y = vx = vy = 0;
      prev = null;
      return was ? { type: 'MOVE', x: 0, y: 0 } : undefined;
    },
    update(f) {
      const depth = f.shoulderLift != null ? -f.shoulderLift : f.hipLift != null ? -f.hipLift : null;
      if (!f.calibrated || f.hipShift == null || depth == null) {
        prev = null;
        vx = vy = 0;
        return (x !== 0 || y !== 0) && f.t - signalT > cfg.releaseLostMs ? emit(f.t, 0, 0) : null;
      }
      signalT = f.t;
      const dt = prev ? (f.t - prev.t) / 1000 : 0;
      if (dt > 0) {
        const a = 1 - Math.exp(-dt / cfg.velTauS);
        vx += a * ((f.hipShift - prev.s) / dt - vx);
        vy += a * ((depth - prev.d) / dt - vy);
      }
      prev = { t: f.t, s: f.hipShift, d: depth };
      const lead = (v) => (Math.abs(v) > cfg.leadMinVel ? v * cfg.leadS : 0); // Zittern nicht verstärken
      const s = f.hipShift + lead(vx);
      const nx = Math.sign(s) * ramp(Math.abs(s), cfg.deadShift, lane.cfg.enterShift);
      const ny = ramp(depth + lead(vy), cfg.deadDepth, duck.cfg.enterDepth);
      const changed = Math.abs(nx - x) >= cfg.minDelta || Math.abs(ny - y) >= cfg.minDelta || (nx === 0 && x !== 0) || (ny === 0 && y !== 0);
      const since = f.t - sentT;
      // Heartbeat auch in der Mitte (seltener): ein verlorenes „zurück in der Mitte“ darf nicht hängen bleiben
      return changed || since >= cfg.heartbeatMs ? emit(f.t, nx, ny) : null;
    },
  };
}
