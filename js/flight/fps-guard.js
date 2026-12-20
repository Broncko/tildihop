// Automatische Qualitätsanpassung (rein, testbar): misst nach einer Aufwärmzeit die mittlere
// Bildrate über ein Zeitfenster. Liegt sie darunter, meldet update() einmalig true
// (→ Effekte reduzieren und für den nächsten Start die niedrige Stufe merken).
export function createFpsGuard({ warmupMs = 2000, windowMs = 4000, minFps = 45 } = {}) {
  let start = null;
  let frames = 0;
  let from = null;
  let done = false;
  return {
    /** pro Bild mit der aktuellen Zeit (ms) aufrufen; paused: Pausen zählen nicht. */
    update(now, paused = false) {
      if (done) return false;
      if (paused) {
        start = null; // nach einer Pause neu aufwärmen
        from = null;
        frames = 0;
        return false;
      }
      if (start === null) start = now;
      if (now - start < warmupMs) return false;
      if (from === null) {
        from = now;
        frames = 0;
        return false;
      }
      frames++;
      if (now - from < windowMs) return false;
      const fps = (frames * 1000) / (now - from);
      done = true;
      return fps < minFps;
    },
    get done() {
      return done;
    },
  };
}
