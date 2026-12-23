// Körperrelative Messwerte aus Pose-Landmarken (rein, ohne DOM/MediaPipe).
// Alle Höhen/Geschwindigkeiten in Torso-Längen (Schulter–Hüfte im Stehen) → abstandsunabhängig.
// y wächst im Bild nach unten; "lift" und "vel" sind positiv nach OBEN (negativ = gesunken).
//
// Seiten-Konvention: MediaPipe benennt Landmarken aus Sicht der Person (LEFT_* = linke Körperseite
// des Kindes). Das Kamerabild ist NICHT gespiegelt, die rechte Körperseite erscheint darin links
// (kleineres x); nur die Vorschau auf dem Handy wird gespiegelt angezeigt.
// tiltDeg > 0 heißt: das Kind kippt zu SEINER rechten Seite (rechte Schulter/Hand tiefer).
import { POSE } from '../config.js';

export const LM = {
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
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

const NO_ARMS = Object.freeze({ tiltDeg: null, tiltSource: null, armSpan: null, armHeight: null });
const RANK = { shoulder: 0, elbow: 1, wrist: 2 };

// Arm-Messwerte (ungeglättet). x wird mit dem Seitenverhältnis in Einheiten der Bildhöhe
// umgerechnet, sonst wären Winkel im Hochformat verzerrt.
// - tiltDeg: Neigung der Linie zwischen den äußersten sichtbaren Punkten beider Seiten
//   (Handgelenk, sonst Ellbogen, sonst Schulter) gegen die Waagerechte; > 0 = Kind kippt nach rechts.
// - armSpan: wie weit beide Arme seitlich außerhalb der Schultern liegen (Torso-Längen, kleinerer
//   Wert beider Seiten), gemessen entlang der Schulterlinie → unabhängig von der Neigung.
// - armHeight: mittlere Höhe beider Arme über (+) bzw. unter (−) der Schulterlinie (Torso-Längen).
//   Kippen nur mit den Armen (wie Flügel) hebt den einen und senkt den anderen → Mittel ≈ 0.
// Ein fehlendes Handgelenk wird durch den Ellbogen ersetzt (Auslage × elbowReach).
function armMetrics(lm, aspect, norm, cfg) {
  if (!lm) return NO_ARMS;
  const vis = (i) => {
    const p = lm[i];
    return p && (p.visibility ?? 1) >= cfg.minVisibility ? { x: p.x * aspect, y: p.y } : null;
  };
  const side = (wrist, elbow, shoulder) => {
    const s = vis(shoulder);
    const w = vis(wrist);
    if (w) return { s, p: w, k: 1, src: 'wrist' };
    const e = vis(elbow);
    if (e) return { s, p: e, k: cfg.elbowReach, src: 'elbow' };
    return s ? { s, p: s, k: 0, src: 'shoulder' } : null;
  };
  const L = side(LM.LEFT_WRIST, LM.LEFT_ELBOW, LM.LEFT_SHOULDER);
  const R = side(LM.RIGHT_WRIST, LM.RIGHT_ELBOW, LM.RIGHT_SHOULDER);
  const out = { ...NO_ARMS };
  if (!L || !R) return out;

  // Linke Körperseite liegt im Bild rechts: dx > 0 bei normal zur Kamera stehendem Kind.
  const dx = L.p.x - R.p.x;
  if (dx > 1e-3) {
    out.tiltDeg = (Math.atan2(R.p.y - L.p.y, dx) * 180) / Math.PI;
    out.tiltSource = RANK[L.src] < RANK[R.src] ? L.src : R.src;
  }

  if (L.s && R.s && norm && L.k && R.k) {
    const ax = L.s.x - R.s.x;
    const ay = L.s.y - R.s.y;
    const len = Math.hypot(ax, ay);
    if (ax > 1e-3 && len > 1e-3) {
      const ux = ax / len; // Schulterlinie, zeigt zur linken Körperseite
      const uy = ay / len;
      const nx = uy; // Senkrechte nach oben (y wächst nach unten)
      const ny = -ux;
      const meas = (sd, dir) => {
        const ddx = sd.p.x - sd.s.x;
        const ddy = sd.p.y - sd.s.y;
        return {
          out: (dir * (ddx * ux + ddy * uy) * sd.k) / norm,
          up: ((ddx * nx + ddy * ny) * sd.k) / norm,
        };
      };
      const l = meas(L, 1);
      const r = meas(R, -1);
      out.armSpan = Math.min(l.out, r.out);
      out.armHeight = (l.up + r.up) / 2;
    }
  }
  return out;
}

export function createFeatureExtractor(opts = {}) {
  const cfg = { ...POSE, ...opts };
  const aspect = opts.aspect || 4 / 3; // Breite/Höhe, korrigiert x für die Torso-Länge

  let lastT, lostSince, hipY, hipX, shoulderY, torso, torsoRef, hipVel, hipVelX, prevHipY;
  let baseline, shoulderBase, baseX;
  let calib;
  let hipStill, shStill;
  let deep, low, upSince, upStill; // deep: Schultern zuletzt tief; low: war am Boden und steht noch nicht wieder

  function reset() {
    lastT = null;
    lostSince = null;
    hipY = null;
    hipX = null; // Hüftmitte seitlich (Bild-x)
    shoulderY = null;
    torso = null; // aktuelle (live) Torso-Länge, schrumpft beim Bücken
    torsoRef = null; // Torso-Länge im Stehen = Maßeinheit für alle Messwerte
    hipVel = 0;
    hipVelX = 0;
    prevHipY = null;
    baseline = null; // Stehhöhe der Hüfte
    shoulderBase = null; // Stehhöhe der Schultern
    baseX = null; // seitliche Standposition der Hüfte (für den Seitschritt)
    calib = []; // Messungen der letzten Zeit bis zur Kalibrierung
    hipStill = null;
    shStill = null;
    deep = low = false;
    upSince = upStill = null;
  }
  reset();

  const median = (list, k) => { const w = list.map((c) => c[k]).sort((p, q) => p - q); return w[w.length >> 1]; };
  // Schwankung ohne die äußersten 10 % (einzelne Ausreißer der Erkennung zählen nicht)
  const spanne = (list, k) => { const w = list.map((c) => c[k]).sort((p, q) => p - q), r = Math.floor(w.length * 0.1); return w[w.length - 1 - r] - w[r]; };
  const unruhig = (list) => { const max = cfg.calibrateSpread * median(list, 'torso'); return spanne(list, 'hip') > max || spanne(list, 'sh') > max; };

  const blank = (tMs, extra) => ({
    t: tMs, valid: false, hipsOk: false, shouldersOk: false, calibrated: baseline != null,
    calibrating: baseline == null, calibProgress: 0, lost: 0, deepLost: false, hipLift: null, shoulderLift: null,
    hipVel: 0, hipShift: null, torso, torsoRef, wristLift: null, ankleLift: null, ...NO_ARMS, ...extra,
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
    // Bei schneller Bewegung weniger glätten (weniger Verzögerung), in Ruhe das Zittern dämpfen.
    const glatt = (v) => (dt > 0 ? alphaFor(dt, cfg.smoothTauS / (1 + cfg.smoothFast * Math.abs(v))) : 1);
    const a = glatt(hipVel), ax = glatt(hipVelX);
    if (hips && lostSince != null && tMs - lostSince > 300) hipY = hipX = null; // nach längerem Aussetzer nicht vom alten Ort herübergleiten
    const vorX = hipX;
    if (hips) hipY = hipY == null ? hips.y : hipY + a * (hips.y - hipY);
    if (hips) hipX = hipX == null ? hips.x : hipX + ax * (hips.x - hipX);
    if (shoulders) shoulderY = shoulderY == null ? shoulders.y : shoulderY + a * (shoulders.y - shoulderY);
    if (hips && shoulders) {
      const len = Math.hypot((hips.x - shoulders.x) * aspect, hips.y - shoulders.y);
      if (len > 1e-3) torso = torso == null ? len : torso + a * (len - torso);
    }
    const norm = torsoRef ?? torso;
    // Arme/Neigung brauchen weder Hüfte noch Kalibrierung (nur eine Maßeinheit fürs armSpan).
    const arms = armMetrics(landmarks, aspect, norm, cfg);

    // Hüfte weg: kurz halten, bei langem Verlust neu kalibrieren.
    if (!hips) {
      hipVelX = 0;
      prevHipY = null; // sonst Geschwindigkeitsspitze beim Wiederauftauchen
      if (lostSince == null) lostSince = tMs;
      const lost = tMs - lostSince;
      if (shoulders && shoulderBase != null && norm) deep = (shoulderY - shoulderBase) / norm > cfg.deepShoulders;
      if (deep) low = true;
      if (lost > (deep ? cfg.deepLostResetMs : cfg.lostResetMs)) reset();
      const calibrated = baseline != null;
      return blank(tMs, {
        ...arms,
        shouldersOk: !!shoulders,
        lost,
        deepLost: calibrated && deep,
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
    if (vorX != null && dt > 0 && norm) hipVelX += ax * (((hipX - vorX) * aspect) / dt / norm - hipVelX);

    // Kalibrierung: Stehhöhe als Median über ein Zeitfenster. Ruhig heißt, die Höhe schwankt darin wenig;
    // Zittern der Landmarken (kleine Person, wenig Licht) startet die Messung nicht neu.
    if (baseline == null) {
      if (!shoulders || !torso) {
        calib = [];
        return blank(tMs, { ...arms, hipsOk: true, shouldersOk: !!shoulders });
      }
      calib.push({ t: tMs, hip: hipY, sh: shoulderY, torso, x: hipX });
      while (tMs - calib[0].t > cfg.calibrateMs * 1.5 || (calib.length > 1 && unruhig(calib))) calib.shift();
      const progress = Math.min(1, (tMs - calib[0].t) / cfg.calibrateMs);
      if (progress < 1 || calib.length <= 3) {
        return blank(tMs, { ...arms, hipsOk: true, shouldersOk: true, calibProgress: progress });
      }
      baseline = median(calib, 'hip');
      shoulderBase = median(calib, 'sh');
      torsoRef = median(calib, 'torso');
      baseX = median(calib, 'x');
      calib = [];
    }

    const hipLift = (baseline - hipY) / torsoRef;
    const shoulderLift = shoulders ? (shoulderBase - shoulderY) / torsoRef : null;
    // Seitliche Verschiebung (Torso-Längen), > 0 = zur RECHTEN Seite des Kindes. Das Kamerabild ist
    // nicht gespiegelt: die rechte Seite des Kindes liegt im Bild links (kleineres x).
    let hipShift = ((baseX - hipX) * aspect) / torsoRef;
    deep = shoulderLift != null ? -shoulderLift > cfg.deepShoulders : deep && hipLift < -cfg.deepHip;
    if (deep && hipLift < -cfg.deepHip) low = true;
    if (low) { // liegt oder steht gerade auf: danach gilt der neue Platz als Mitte
      const up = Math.abs(hipLift) < cfg.upBand && (shoulderLift == null || shoulderLift > -2 * cfg.upBand);
      const still = up && Math.abs(hipVel) < cfg.baselineMaxVel && Math.abs(hipVelX) < cfg.baselineMaxVel;
      upSince = up ? upSince ?? tMs : null;
      upStill = still ? upStill ?? tMs : null;
      if (up && ((still && tMs - upStill >= cfg.upStillMs) || tMs - upSince >= cfg.upMaxMs)) {
        baseX = hipX;
        if (still && shoulderLift != null) { // etwas näher oder weiter weg: auch die Stehhöhe
          baseline = hipY;
          shoulderBase = shoulderY;
        }
        low = false;
        upSince = upStill = null;
      }
    }
    if (low || hipLift < -cfg.deepHip) hipShift = 0;
    // Kleines Schwanken in der Mitte langsam nachführen (das Kind rückt mit der Zeit etwas)
    if (dt > 0 && !low && hipLift > -cfg.deepHip && Math.abs(hipShift) < cfg.shiftBand && Math.abs(hipVel) < cfg.baselineMaxVel) {
      baseX += alphaFor(dt, cfg.baselineTauS) * (hipX - baseX);
    }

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
      deepLost: false,
      hipLift,
      shoulderLift,
      hipVel,
      hipShift,
      torso,
      torsoRef,
      // für spätere Gesten (Armgesten, Laufen)
      wristLift: wrists ? (hipY - wrists.y) / torsoRef : null,
      ankleLift: ankles ? (ankles.y - hipY) / torsoRef : null,
      ...arms,
    };
  }

  return { update, reset };
}
