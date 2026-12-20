// Körperrelative Messwerte aus Pose-Landmarken (rein, ohne DOM/MediaPipe).
// Alle Höhen/Geschwindigkeiten in Torso-Längen (Schulter–Hüfte) → unabhängig vom Abstand.
// y wächst im Bild nach unten; "lift" und "vel" sind positiv nach OBEN.
import { POSE } from '../config.js';

export const LM = {
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
};

function pair(lm, a, b, minVis) {
  const p = lm[a];
  const q = lm[b];
  const pv = p && (p.visibility ?? 1) >= minVis;
  const qv = q && (q.visibility ?? 1) >= minVis;
  if (pv && qv) return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  if (pv) return { x: p.x, y: p.y };
  if (qv) return { x: q.x, y: q.y };
  return null;
}

const alphaFor = (dtS, tauS) => 1 - Math.exp(-dtS / tauS);

export function createFeatureExtractor(opts = {}) {
  const cfg = { ...POSE, ...opts };
  const aspect = opts.aspect || 4 / 3; // Breite/Höhe, korrigiert x für Torso-Länge

  let t0 = null; // Start der aktuellen Kalibrierung
  let lastT = null;
  let lostSince = null;
  let baseline = null;
  let calibSum = 0;
  let calibN = 0;
  let hipY = null;
  let shoulderY = null;
  let torso = null;
  let hipVel = 0;
  let prevHipY = null;
  let shoulderBase = null;
  let stillSince = null;

  function reset() {
    t0 = null;
    lastT = null;
    lostSince = null;
    baseline = null;
    calibSum = 0;
    calibN = 0;
    hipY = null;
    shoulderY = null;
    torso = null;
    hipVel = 0;
    prevHipY = null;
    shoulderBase = null;
    stillSince = null;
  }

  function update(landmarks, tMs) {
    const dt = lastT == null ? 0 : Math.max(0, (tMs - lastT) / 1000);
    lastT = tMs;

    const hips = landmarks && pair(landmarks, LM.LEFT_HIP, LM.RIGHT_HIP, cfg.minVisibility);
    const shoulders =
      landmarks && pair(landmarks, LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, cfg.minVisibility);
    const wrists = landmarks && pair(landmarks, LM.LEFT_WRIST, LM.RIGHT_WRIST, cfg.minVisibility);
    const ankles = landmarks && pair(landmarks, LM.LEFT_ANKLE, LM.RIGHT_ANKLE, cfg.minVisibility);

    // Hüfte weg: kurz halten, bei langem Verlust neu kalibrieren.
    if (!hips) {
      if (lostSince == null) lostSince = tMs;
      const lost = tMs - lostSince;
      if (lost > cfg.lostResetMs) reset();
      return {
        t: tMs, valid: false, hipsOk: false, shouldersOk: !!shoulders, calibrating: baseline == null,
        calibProgress: 0, lost, hipLift: null, shoulderLift: null, hipVel: 0, torso,
        wristLift: null, ankleLift: null,
      };
    }
    lostSince = null;

    // Glättung der Hüfthöhe (zeitbasiert).
    const a = dt > 0 ? alphaFor(dt, cfg.smoothTauS) : 1;
    hipY = hipY == null ? hips.y : hipY + a * (hips.y - hipY);
    if (shoulders) shoulderY = shoulderY == null ? shoulders.y : shoulderY + a * (shoulders.y - shoulderY);
    if (shoulders) {
      const dx = (hips.x - shoulders.x) * aspect;
      const dy = hips.y - shoulders.y;
      const len = Math.hypot(dx, dy);
      if (len > 1e-3) torso = torso == null ? len : torso + a * (len - torso);
    }

    // Geschwindigkeit (nach oben positiv) in Torso-Längen/s, leicht geglättet.
    if (prevHipY != null && dt > 0 && torso) {
      const v = (-(hipY - prevHipY) / dt) / torso;
      hipVel = hipVel + a * (v - hipVel);
    }
    prevHipY = hipY;

    // Kalibrierung: Grundhöhe nur bei sichtbarem Oberkörper und ruhiger Hüfte.
    if (baseline == null) {
      if (!shoulders || !torso || Math.abs(hipVel) > cfg.baselineMaxVel) {
        t0 = null;
        calibSum = 0;
        calibN = 0;
      } else {
        if (t0 == null) t0 = tMs;
        calibSum += hipY;
        calibN++;
        const progress = Math.min(1, (tMs - t0) / cfg.calibrateMs);
        if (progress >= 1 && calibN > 3) baseline = calibSum / calibN;
        else
          return {
            t: tMs, valid: false, hipsOk: true, shouldersOk: true, calibrating: true,
            calibProgress: progress, lost: 0, hipLift: null, shoulderLift: null, hipVel: 0, torso,
            wristLift: null, ankleLift: null,
          };
      }
      if (baseline == null)
        return {
          t: tMs, valid: false, hipsOk: true, shouldersOk: !!shoulders, calibrating: true,
          calibProgress: 0, lost: 0, hipLift: null, shoulderLift: null, hipVel: 0, torso,
          wristLift: null, ankleLift: null,
        };
      shoulderBase = shoulderY;
    }

    const hipLift = (baseline - hipY) / torso;

    // Grundhöhe im ruhigen Stand langsam nachführen (nicht während Sprung/Ducken).
    if (dt > 0 && Math.abs(hipLift) < cfg.baselineBand && Math.abs(hipVel) < cfg.baselineMaxVel) {
      const ab = alphaFor(dt, cfg.baselineTauS);
      baseline += ab * (hipY - baseline);
      if (shoulders && shoulderBase != null) shoulderBase += ab * (shoulderY - shoulderBase);
    }

    // Standort gewechselt (Schritt vor/zurück)? Dann ruht die Hüfte außerhalb des Bandes:
    // nach kurzer Zeit dort als neue Grundhöhe übernehmen, sonst bliebe der Lift dauerhaft hoch/negativ.
    if (Math.abs(hipLift) >= cfg.baselineBand && Math.abs(hipVel) < cfg.rebaseMaxVel) {
      if (stillSince == null) stillSince = tMs;
      const limit = hipLift > 0 ? cfg.rebaseUpMs : cfg.rebaseDownMs;
      if (tMs - stillSince >= limit) {
        baseline = hipY;
        if (shoulderY != null) shoulderBase = shoulderY;
        stillSince = null;
      }
    } else {
      stillSince = null;
    }

    return {
      t: tMs,
      valid: true,
      hipsOk: true,
      shouldersOk: !!shoulders,
      calibrating: false,
      calibProgress: 1,
      lost: 0,
      hipLift,
      shoulderLift: shoulders && shoulderBase != null ? (shoulderBase - shoulderY) / torso : null,
      hipVel,
      torso,
      // für spätere Gesten (Armgesten, Ducken, Laufen)
      wristLift: wrists ? (hipY - wrists.y) / torso : null,
      ankleLift: ankles ? (ankles.y - hipY) / torso : null,
    };
  }

  return { update, reset };
}
