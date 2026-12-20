// Positionierung vor der Kamera für die Einrichtung am TV (rein, ohne DOM, in Node testbar).
// Landmarken wie MediaPipe (0…1 im ungespiegelten Kamerabild, y nach unten). Die rechte Körperseite
// des Kindes erscheint im Bild links; Hinweise "links/rechts" gelten aus Sicht des Kindes, das
// sich am TV wie in einem Spiegel sieht.
import { SETUP } from '../config.js';

export const STATUS = Object.freeze({
  NONE: 'none', // niemand erkannt
  FAR: 'far', // zu klein im Bild
  NEAR: 'near', // zu groß / Kopf oder Füße abgeschnitten
  LEFT: 'left', // soll nach links gehen
  RIGHT: 'right', // soll nach rechts gehen
  OK: 'ok',
});

// Texte für den TV (kindgerecht, aus Sicht des Kindes).
export const HINTS = Object.freeze({
  none: 'Stell dich vor die Kamera',
  far: 'Komm etwas näher',
  near: 'Geh ein Stück zurück – Kopf und Füße müssen ins Bild',
  left: 'Geh ein Stück nach links',
  right: 'Geh ein Stück nach rechts',
  ok: 'Super, bleib so stehen!',
});

const IDX = { nose: 0, lSh: 11, rSh: 12, lHip: 23, rHip: 24, lAnk: 27, rAnk: 28 };

/**
 * Bewertet die Position. Liefert { status, body, center } (body = Körperhöhe als Anteil der
 * Bildhöhe, center = x der Hüftmitte; null, wenn nicht messbar).
 */
export function assessPosition(landmarks, cfg = SETUP) {
  const vis = (i) => {
    const p = landmarks && landmarks[i];
    return p && (p.visibility ?? 1) >= cfg.minVisibility ? p : null;
  };
  const lSh = vis(IDX.lSh), rSh = vis(IDX.rSh), lHip = vis(IDX.lHip), rHip = vis(IDX.rHip);
  if (!(lSh || rSh) || !(lHip || rHip)) return { status: STATUS.NONE, body: null, center: null };

  const hips = [lHip, rHip].filter(Boolean);
  const center = hips.reduce((a, p) => a + p.x, 0) / hips.length;
  const nose = vis(IDX.nose);
  const ankles = [vis(IDX.lAnk), vis(IDX.rAnk)].filter(Boolean);
  const inside = (p) => p.y >= 0 && p.y <= 1;

  // Kopf oder Füße fehlen oder liegen am Rand: zu nah (bzw. Kamera schneidet ab)
  if (!nose || !ankles.length || !inside(nose) || !ankles.every(inside)) {
    return { status: STATUS.NEAR, body: null, center };
  }
  const footY = Math.max(...ankles.map((p) => p.y));
  const body = footY - nose.y;
  if (body > cfg.maxBody || nose.y < cfg.marginTop || footY > 1 - cfg.marginBottom) {
    return { status: STATUS.NEAR, body, center };
  }
  if (body < cfg.minBody) return { status: STATUS.FAR, body, center };
  // Im Bild links (kleines x) = das Kind steht zu weit auf SEINER rechten Seite → nach links gehen
  if (center < cfg.centerMin) return { status: STATUS.LEFT, body, center };
  if (center > cfg.centerMax) return { status: STATUS.RIGHT, body, center };
  return { status: STATUS.OK, body, center };
}

/**
 * Halte-Logik: Freigabe erst, wenn die Position holdMs lang gut ist und die Stehhöhe kalibriert
 * ist. Kurze Aussetzer (graceMs) unterbrechen nicht. Liefert pro update { status, progress, ready, started }:
 * started = true genau beim Beginn einer guten Phase (dann Kalibrierung neu starten).
 */
export function createSetupTracker(cfg = SETUP) {
  let okSince = null;
  let lastOk = -Infinity;
  let ready = false;
  return {
    update(status, calibrated, tMs) {
      if (ready) return { status: STATUS.OK, progress: 1, ready: true, started: false };
      let started = false;
      if (status === STATUS.OK) {
        if (okSince === null || tMs - lastOk > cfg.graceMs) {
          okSince = tMs;
          started = true;
        }
        lastOk = tMs;
      } else if (tMs - lastOk > cfg.graceMs) {
        okSince = null;
      }
      const holding = okSince !== null;
      const progress = holding ? Math.min(1, (tMs - okSince) / cfg.holdMs) : 0;
      // Freigabe nur bei einem tatsächlich guten Bild, nicht während eines Aussetzers
      if (holding && status === STATUS.OK && progress >= 1 && calibrated) ready = true;
      // während der Gnadenfrist weiter als "ok" anzeigen, damit der Umriss nicht flackert
      const shown = holding ? STATUS.OK : status;
      return { status: shown, progress: ready ? 1 : Math.min(progress, calibrated ? 1 : 0.95), ready, started };
    },
    reset() {
      okSince = null;
      lastOk = -Infinity;
      ready = false;
    },
    get ready() {
      return ready;
    },
  };
}
