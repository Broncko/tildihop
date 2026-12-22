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
  near: 'Geh ein Stück zurück – Kopf und Beine müssen ins Bild',
  left: 'Geh ein Stück nach links',
  right: 'Geh ein Stück nach rechts',
  ok: 'Super, bleib so stehen!',
});

const IDX = { nose: 0, lSh: 11, rSh: 12, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28 };

// Umriss-Modell in Anteilen der Gesamthöhe (Scheitel 0, Sohle 1), passend zu js/setup-view.js
const MODEL = { nose: 0.075, ankle: 0.97, shoulders: 0.2 };
const SPAN = MODEL.ankle - MODEL.nose;
const LEGS = 1.92; // (Nase–Knöchel) / (Nase–Hüfte), falls die Füße nicht zu sehen sind

/**
 * Bewertet die Position. Liefert { status, body, center } (body = Körperhöhe als Anteil der
 * Bildhöhe, center = x der Hüftmitte, nose = y der Nase; null, wenn nicht messbar).
 */
export function assessPosition(landmarks, cfg = SETUP) {
  const vis = (i, min = cfg.minVisibility) => {
    const p = landmarks && landmarks[i];
    return p && (p.visibility ?? 1) >= min ? p : null;
  };
  const legs = (...ids) => ids.map((i) => vis(i, cfg.minVisibilityLegs)).filter(Boolean);
  const lSh = vis(IDX.lSh), rSh = vis(IDX.rSh), lHip = vis(IDX.lHip), rHip = vis(IDX.rHip);
  if (!(lSh || rSh) || !(lHip || rHip)) return { status: STATUS.NONE, body: null, center: null };

  const hips = [lHip, rHip].filter(Boolean);
  const center = hips.reduce((a, p) => a + p.x, 0) / hips.length;
  const nose = vis(IDX.nose);
  const inside = (p) => p.y >= 0 && p.y <= 1;
  const ankles = legs(IDX.lAnk, IDX.rAnk).filter(inside);
  const knees = legs(IDX.lKnee, IDX.rKnee).filter(inside);

  // Kopf fehlt oder Beine sind höchstens bis zur Hüfte zu sehen: zu nah
  if (!nose || !inside(nose) || !(ankles.length || knees.length)) return { status: STATUS.NEAR, body: null, center };
  // Knöchel nicht erkannt, Knie schon: Fußhöhe schätzen. Das Spiel braucht nur Schultern und Hüfte.
  const hipY = hips.reduce((a, p) => a + p.y, 0) / hips.length;
  const footY = ankles.length ? Math.max(...ankles.map((p) => p.y)) : nose.y + (hipY - nose.y) * LEGS;
  const body = footY - nose.y;
  if (body > cfg.maxBody || nose.y < cfg.marginTop || footY > (ankles.length ? 1 - cfg.marginBottom : cfg.maxFoot)) {
    return { status: STATUS.NEAR, body, center, nose: nose.y };
  }
  if (body < cfg.minBody) return { status: STATUS.FAR, body, center, nose: nose.y };
  // Im Bild links (kleines x) = das Kind steht zu weit auf SEINER rechten Seite → nach links gehen
  if (center < cfg.centerMin) return { status: STATUS.LEFT, body, center, nose: nose.y };
  if (center > cfg.centerMax) return { status: STATUS.RIGHT, body, center, nose: nose.y };
  return { status: STATUS.OK, body, center, nose: nose.y };
}

/**
 * Umriss für den TV, der sich an Größe, Breite und Platz der Person anpasst. Er folgt ihr überall dort,
 * wo gutes Spielen möglich ist, und bleibt sonst an der Grenze stehen (dorthin soll sie gehen).
 * Liefert { x, top, height } in Anteilen der Bildbreite bzw. -höhe und wide (Breite gegenüber dem Modell).
 */
export function createOutline(aspect = 3 / 4, cfg = SETUP) {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const start = () => ({ x: 0.5, top: 0.16, height: 0.7, wide: 1 });
  let o = start();
  let lastT = null;
  return {
    update(pos, landmarks, tMs) {
      const dt = lastT === null ? 0 : (tMs - lastT) / 1000;
      lastT = tMs;
      if (pos.center == null) return { ...o };
      const body = clamp(pos.body ?? cfg.maxBody, cfg.minBody, cfg.maxBody);
      const height = body / SPAN;
      const nose = clamp(pos.nose ?? cfg.marginTop, cfg.marginTop, 1 - cfg.marginBottom - body > cfg.marginTop ? 1 - cfg.marginBottom - body : cfg.marginTop);
      const l = landmarks[IDX.lSh], r = landmarks[IDX.rSh];
      const wide = l && r && pos.body ? clamp((Math.abs(l.x - r.x) * aspect) / (pos.body / SPAN) / MODEL.shoulders, 0.85, 1.5) : o.wide;
      const want = { x: clamp(pos.center, cfg.centerMin, cfg.centerMax), top: nose - MODEL.nose * height, height, wide };
      const a = dt > 0 ? 1 - Math.exp(-dt / cfg.outlineTauS) : 1;
      for (const k of Object.keys(o)) o[k] += a * (want[k] - o[k]);
      return { ...o };
    },
    reset() { o = start(); lastT = null; },
  };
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
