// Synthetisches Skelett: Torso-Länge 0.2 (Bildhöhe), Hüfte y=0.6 im Stand.
// y nach unten; "hipUp" in Torso-Längen nach oben.
//
// Seiten wie bei MediaPipe: 11/13/15 = LINKE Körperseite des Kindes, erscheint im (ungespiegelten)
// Kamerabild rechts (größeres x); 12/14/16 = rechte Seite, im Bild links.
//
// Arme/Neigung (optional):
// - armUp: Grad über der Waagerechten (0 = seitlich ausgestreckt, wie Flügel), relativ zur
//   Schulterlinie; ohne Angabe hängen die Arme (alte Geometrie, wristUp gilt).
// - armUpL/armUpR: getrennt je Seite (z. B. nur mit den Armen kippen).
// - tilt: Grad, um den der Oberkörper um die Hüftmitte kippt; > 0 = zur RECHTEN Seite des Kindes.
// - wristVis/elbowVis: Sichtbarkeit (Hochformat: Hände außerhalb des Bildes).
// - aspect: Breite/Höhe des Bildes; Geometrie ist in Bildhöhen-Einheiten, x wird umgerechnet.
// - lie: 0…1 = Oberkörper liegt waagerecht neben der Hüfte (Höhe über hipUp/shoulderUp).
// - shift: seitlicher Schritt (Torso-Längen), > 0 = zur rechten Seite des Kindes.
export const ARM = { elbow: 0.12, wrist: 0.22 }; // Abstand zur Schulter in Bildhöhe (0,6 bzw. 1,1 Torso)

export function pose({
  hipUp = 0, shoulderUp = hipUp, wristUp = 0, vis = 1, shVis = vis,
  armUp = null, armUpL = armUp, armUpR = armUp, tilt = 0,
  wristVis = 1, elbowVis = 1, aspect = 1, shift = 0, lie = 0,
} = {}) {
  const hipY = 0.6 - hipUp * 0.2;
  const shY = 0.4 - shoulderUp * 0.2;
  const wrY = 0.5 - wristUp * 0.2;
  const lm = new Array(33).fill(null).map(() => ({ x: 0.5, y: 0.5, visibility: 0 }));

  // Punkte in Bildhöhen-Einheiten relativ zur Hüftmitte, dann um tilt drehen.
  const pts = {
    11: [0.05, shY - hipY], 12: [-0.05, shY - hipY],
    13: [0.06, (shY + wrY) / 2 - hipY], 14: [-0.06, (shY + wrY) / 2 - hipY],
    15: [0.1, wrY - hipY], 16: [-0.1, wrY - hipY],
  };
  const arm = (sh, el, wr, dir, up) => {
    if (up == null) return;
    const r = (up * Math.PI) / 180;
    const [sx, sy] = pts[sh];
    pts[el] = [sx + dir * ARM.elbow * Math.cos(r), sy - ARM.elbow * Math.sin(r)];
    pts[wr] = [sx + dir * ARM.wrist * Math.cos(r), sy - ARM.wrist * Math.sin(r)];
  };
  arm(11, 13, 15, 1, armUpL);
  arm(12, 14, 16, -1, armUpR);
  // tilt > 0: Oberkörper kippt im Bild nach links (rechte Körperseite sinkt).
  const c = Math.cos((tilt * Math.PI) / 180);
  const s = Math.sin((tilt * Math.PI) / 180);
  // shift: seitlicher Schritt in Torso-Längen, > 0 = rechte Seite des Kindes (im Bild nach links)
  const X = (dx) => 0.5 + (dx - shift * 0.2) / aspect;
  const set = (i, x, y, v) => (lm[i] = { x, y, visibility: v });
  for (const [i, [dx, dy]] of Object.entries(pts)) {
    const rx = dx * c + dy * s + 0.2 * lie;
    const ry = -dx * s + dy * c;
    const v = i >= 15 ? wristVis : i >= 13 ? elbowVis : shVis;
    set(+i, X(rx), hipY + ry, v);
  }
  set(23, X(0.03), hipY, vis); set(24, X(-0.03), hipY, vis);
  set(27, X(0.03), 0.9, 1); set(28, X(-0.03), 0.9, 1);
  return lm;
}
