// Körperrelative Messwerte aus Pose-Landmarken (rein, ohne DOM/MediaPipe).
// Alle Höhen/Geschwindigkeiten in Torso-Längen (Schulter–Hüfte im Stehen) → abstandsunabhängig.
// y wächst im Bild nach unten; "lift" und "vel" sind positiv nach OBEN (negativ = gesunken).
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
  const aspect = opts.aspect || 4 / 3; // Breite/Höhe, korrigiert x für die Torso-Länge

  let lastT, lostSince, hipY, shoulderY, torso, torsoRef, hipVel, prevHipY;
  let baseline, shoulderBase;
  let calibStart, calibN, calibHip, calibSh, calibTorso;
  let hipStill, shStill;

  function reset() {
    lastT = null;
    lostSince = null;
    hipY = null;
    shoulderY = null;
    torso = null; // aktuelle (live) Torso-Länge, schrumpft beim Bücken
    torsoRef = null; // Torso-Länge im Stehen = Maßeinheit für alle Messwerte
    hipVel = 0;
    prevHipY = null;
    baseline = null; // Stehhöhe der Hüfte
    shoulderBase = null; // Stehhöhe der Schultern
    calibStart = null;
    calibN = 0;
    calibHip = 0;
    calibSh = 0;
    calibTorso = 0;
    hipStill = null;
    shStill = null;
  }
  reset();

  const blank = (tMs, extra) => ({
    t: tMs, valid: false, hipsOk: false, shouldersOk: false, calibrated: baseline != null,
    calibrating: baseline == null, calibProgress: 0, lost: 0, hipLift: null, shoulderLift: null,
    hipVel: 0, torso, torsoRef, wristLift: null, ankleLift: null, ...extra,
  });

  function update(landmarks, tMs) {
    const dt = lastT == null ? 0 : Math.max(0, (tMs - lastT) / 1000);
    lastT = tMs;

    const hips = landmarks && pair(landmarks, LM.LEFT_HIP, LM.RIGHT_HIP, cfg.minVisibility);
    const shoulders =
      landmarks && pair(landmarks, LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, cfg.minVisibility);
    const wrists = landmarks && pair(landmarks, LM.LEFT_WRIST, LM.RIGHT_WRIST, cfg.minVisibility);
    const ankles = landmarks && pair(landmarks, LM.LEFT_ANKLE, LM.RIGHT_ANKLE, cfg.minVisibility);

    // Zeitbasierte Glättung, Hüfte und Schultern unabhängig (Schultern bleiben auch ohne Hüfte nutzbar).
    const a = dt > 0 ? alphaFor(dt, cfg.smoothTauS) : 1;
    if (hips) hipY = hipY == null ? hips.y : hipY + a * (hips.y - hipY);
    if (shoulders) shoulderY = shoulderY == null ? shoulders.y : shoulderY + a * (shoulders.y - shoulderY);
    if (hips && shoulders) {
      const len = Math.hypot((hips.x - shoulders.x) * aspect, hips.y - shoulders.y);
      if (len > 1e-3) torso = torso == null ? len : torso + a * (len - torso);
    }
    const norm = torsoRef ?? torso;

    // Hüfte weg: kurz halten, bei langem Verlust neu kalibrieren.
    if (!hips) {
      prevHipY = null; // sonst Geschwindigkeitsspitze beim Wiederauftauchen
      if (lostSince == null) lostSince = tMs;
      const lost = tMs - lostSince;
      if (lost > cfg.lostResetMs) reset();
      const calibrated = baseline != null;
      return blank(tMs, {
        shouldersOk: !!shoulders,
        lost,
        // Schultern allein reichen fürs Ducken (tiefe Hocke verdeckt oft die Hüfte).
        shoulderLift:
          calibrated && shoulders && shoulderBase != null && norm ? (shoulderBase - shoulderY) / norm : null,
      });
    }
    lostSince = null;

    // Geschwindigkeit der Hüfte (aufwärts positiv).
    if (prevHipY != null && dt > 0 && norm) {
      const v = (-(hipY - prevHipY) / dt) / norm;
      hipVel += a * (v - hipVel);
    }
    prevHipY = hipY;

    // Kalibrierung: Stehhöhe, nur bei sichtbarem Oberkörper und ruhiger Hüfte.
    if (baseline == null) {
      if (!shoulders || !torso || Math.abs(hipVel) > cfg.baselineMaxVel) {
        calibStart = null;
        calibN = calibHip = calibSh = calibTorso = 0;
        return blank(tMs, { hipsOk: true, shouldersOk: !!shoulders });
      }
      if (calibStart == null) calibStart = tMs;
      calibN++;
      calibHip += hipY;
      calibSh += shoulderY;
      calibTorso += torso;
      const progress = Math.min(1, (tMs - calibStart) / cfg.calibrateMs);
      if (progress < 1 || calibN <= 3) {
        return blank(tMs, { hipsOk: true, shouldersOk: true, calibProgress: progress });
      }
      baseline = calibHip / calibN;
      shoulderBase = calibSh / calibN;
      torsoRef = calibTorso / calibN;
    }

    const hipLift = (baseline - hipY) / torsoRef;
    const shoulderLift = shoulders ? (shoulderBase - shoulderY) / torsoRef : null;

    // Im Stand (beides nahe der Grundhöhe, Hüfte ruhig) Stehhöhen langsam nachführen.
    const hipIn = Math.abs(hipLift) < cfg.baselineBand;
    const shIn = shoulderLift == null || Math.abs(shoulderLift) < cfg.baselineBand;
    if (dt > 0 && hipIn && shIn && Math.abs(hipVel) < cfg.baselineMaxVel) {
      const ab = alphaFor(dt, cfg.baselineTauS);
      baseline += ab * (hipY - baseline);
      if (shoulders) shoulderBase += ab * (shoulderY - shoulderBase);
      if (shoulders && torso) torsoRef += ab * (torso - torsoRef);
    }

    // Standort gewechselt (Schritt vor/zurück)? Dann ruht die Hüfte außerhalb des Bandes:
    // nach einer Weile dort neue Grundhöhe. Tiefes Absenken (Ducken/Bücken) bleibt davon
    // ausgenommen, sonst würde Aufstehen wie ein Sprung aussehen.
    if (!hipIn && Math.abs(hipVel) < cfg.rebaseMaxVel) {
      if (hipStill == null) hipStill = tMs;
      const limit =
        hipLift > 0 ? cfg.rebaseUpMs : hipLift > -cfg.rebaseShallow ? cfg.rebaseDownMs : cfg.rebaseDeepMs;
      if (tMs - hipStill >= limit) {
        baseline = hipY;
        if (shoulders) shoulderBase = shoulderY;
        hipStill = null;
        shStill = null;
      }
    } else {
      hipStill = null;
    }
    // Schultern allein weit weg bei ruhiger Hüfte (z. B. langes Bücken): nur über die lange Sicherung.
    if (hipIn && shoulderLift != null && !shIn) {
      if (shStill == null) shStill = tMs;
      const limit = shoulderLift > 0 ? cfg.rebaseUpMs : cfg.rebaseDeepMs;
      if (tMs - shStill >= limit) {
        shoulderBase = shoulderY;
        shStill = null;
      }
    } else if (shIn) {
      shStill = null;
    }

    return {
      t: tMs,
      valid: true,
      hipsOk: true,
      shouldersOk: !!shoulders,
      calibrated: true,
      calibrating: false,
      calibProgress: 1,
      lost: 0,
      hipLift,
      shoulderLift,
      hipVel,
      torso,
      torsoRef,
      // für spätere Gesten (Armgesten, Laufen)
      wristLift: wrists ? (hipY - wrists.y) / torsoRef : null,
      ankleLift: ankles ? (ankles.y - hipY) / torsoRef : null,
    };
  }

  return { update, reset };
}
