// Kipp-Detektor: fortlaufender Steuerwert −1 … +1 aus der Neigung (tiltDeg aus features.js).
// Vorzeichen aus Sicht des Kindes: + = es kippt zu SEINER rechten Seite, − = nach links
// (unabhängig davon, dass die Handy-Vorschau gespiegelt ist).
// Kennlinie: Totzone ±deadDeg → 0, dann linear bis ±maxDeg → ±1. Der Winkel wird zeitbasiert
// geglättet (gleiches Verhalten bei 15 und 30 fps). Solange ARMS_OUT nicht aktiv ist, gilt 0.
// Senden: bei Änderung > minDelta (höchstens alle minIntervalMs), sonst Heartbeat alle heartbeatMs.
// Nach dem Ende von ARMS_OUT wird "0" noch releaseRepeats-mal wiederholt, danach Ruhe
// (der TV lässt den letzten Wert ohne Nachricht ohnehin auf 0 auslaufen).
import { GESTURES } from '../config.js';

export function steerValue(tiltDeg, cfg = GESTURES.STEER) {
  const a = Math.abs(tiltDeg);
  if (!(a > cfg.deadDeg)) return 0;
  const v = Math.min(1, (a - cfg.deadDeg) / (cfg.maxDeg - cfg.deadDeg));
  return Math.sign(tiltDeg) * Math.round(v * 100) / 100;
}

// arms: Detektor mit `active` (ARMS_OUT); muss in der Engine VOR diesem Detektor laufen.
export function createSteerDetector({ arms, ...opts } = {}) {
  const cfg = { ...GESTURES.STEER, ...opts };
  let tilt = null; // geglätteter Winkel
  let lastT = null;
  let value = 0;
  let lastSent = 0;
  let lastSentT = -Infinity;
  let repeatsLeft = 0;

  function emit(t, v) {
    lastSent = v;
    lastSentT = t;
    return { type: 'STEER', value: v };
  }

  return {
    id: 'STEER',
    cfg,
    get value() {
      return value;
    },
    get tilt() {
      return tilt;
    },
    reset() {
      const was = lastSent !== 0;
      tilt = lastT = null;
      value = lastSent = 0;
      lastSentT = -Infinity;
      repeatsLeft = 0;
      return was ? { type: 'STEER', value: 0 } : undefined;
    },
    update(f) {
      const dt = lastT == null ? 0 : Math.max(0, (f.t - lastT) / 1000);
      lastT = f.t;
      if (f.tiltDeg == null) {
        tilt = null; // Neigung nicht messbar: beim Wiederauftauchen ohne Nachlauf starten
      } else if (tilt == null || dt === 0) {
        tilt = f.tiltDeg;
      } else {
        tilt += (1 - Math.exp(-dt / cfg.smoothTauS)) * (f.tiltDeg - tilt);
      }

      const on = !!(arms && arms.active);
      value = on && tilt != null ? steerValue(tilt, cfg) : 0;
      const since = f.t - lastSentT;

      if (!on) {
        // Übergang auf 0 sofort melden, dann ein paar Wiederholungen, dann schweigen.
        if (lastSent !== 0) {
          repeatsLeft = cfg.releaseRepeats;
          return emit(f.t, 0);
        }
        if (repeatsLeft > 0 && since >= cfg.heartbeatMs) {
          repeatsLeft--;
          return emit(f.t, 0);
        }
        return null;
      }

      repeatsLeft = 0;
      if (Math.abs(value - lastSent) > cfg.minDelta && since >= cfg.minIntervalMs) return emit(f.t, value);
      if (since >= cfg.heartbeatMs) return emit(f.t, value);
      return null;
    },
  };
}
