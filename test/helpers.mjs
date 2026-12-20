// Synthetisches Skelett: Torso-Länge 0.2 (Bildhöhe), Hüfte y=0.6 im Stand.
// y nach unten; "hipUp" in Torso-Längen nach oben.
export function pose({ hipUp = 0, shoulderUp = hipUp, wristUp = 0, vis = 1, shVis = vis } = {}) {
  const hipY = 0.6 - hipUp * 0.2;
  const shY = 0.4 - shoulderUp * 0.2;
  const wrY = 0.5 - wristUp * 0.2;
  const lm = new Array(33).fill(null).map(() => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const set = (i, x, y, v) => (lm[i] = { x, y, visibility: v });
  set(11, 0.45, shY, shVis); set(12, 0.55, shY, shVis);
  set(15, 0.4, wrY, 1); set(16, 0.6, wrY, 1);
  set(23, 0.47, hipY, vis); set(24, 0.53, hipY, vis);
  set(27, 0.47, 0.9, 1); set(28, 0.53, 0.9, 1);
  return lm;
}

