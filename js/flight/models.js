// Low-Poly-Geometrien für "Tilda fliegt" (three.js wird übergeben). Mehrere Teile werden zu
// einer Geometrie mit Vertex-Farben zusammengefügt, damit jede Objektart ein InstancedMesh
// (ein Draw-Call) bleibt. Farben je Fläche → kantiger Low-Poly-Look mit flatShading.
// Ursprung jeweils am Fuß (y = 0) bzw. an der Unterkante; Maße in Weltmetern.
import { FLIGHT as F, FLIGHT_VIEW as V } from '../config.js';

export const PALETTE = {
  trunk: 0x7a5230,
  pine: [0x2f7d3a, 0x3a8f45, 0x4aa253],
  leaf: [0x5aa83c, 0x72bf4c],
  wall: 0xfaf6ee,
  frame: 0xffffff,
  window: 0x35506e,
  door: 0x8a5a35,
  chimney: 0xa0522d,
  roof: 0xffffff, // Dach wird per Instanz gefärbt
  stone: 0xb7b2a6,
  stoneDark: 0x8f8a80,
  deck: 0xa8834f,
  rail: 0xf4f1ea,
  rock: [0x7d8a96, 0x95a3ae, 0x6f8a6a],
  snow: 0xffffff,
  cloud: 0xffffff,
  cloudShade: 0xdde6f0,
  millTower: 0xf3f0e8,
  millBlade: 0xffffff,
  millHub: 0xd9534f,
  bird: 0x34404a,
};

/** Fügt Teile [{ geo, color }] zu einer nicht indizierten Geometrie mit Vertex-Farben zusammen. */
export function mergeParts(THREE, parts) {
  const pos = [];
  const col = [];
  const c = new THREE.Color();
  for (const { geo, color, faceColor } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) {
      // Farbe je Dreieck: fest oder aus der Lage der Fläche (z. B. Schnee oben)
      const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      c.set(faceColor ? faceColor(cy) : color);
      for (let k = 0; k < 3; k++) {
        pos.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k));
        col.push(c.r, c.g, c.b);
      }
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}

const box = (THREE, w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);

/** Nadelbaum: Stamm und drei gestapelte Kegel, ca. 12 hoch (Krone bei Flughöhe ≈ Trefferradius). */
export function pineTree(THREE) {
  return mergeParts(THREE, [
    { geo: new THREE.CylinderGeometry(0.3, 0.45, 3.5, 6).translate(0, 1.75, 0), color: PALETTE.trunk },
    { geo: new THREE.ConeGeometry(2.3, 4.6, 7).translate(0, 3 + 2.3, 0), color: PALETTE.pine[0] },
    { geo: new THREE.ConeGeometry(1.85, 4.2, 7).translate(0, 5.6 + 2.1, 0), color: PALETTE.pine[1] },
    { geo: new THREE.ConeGeometry(1.3, 3.8, 7).translate(0, 8.2 + 1.9, 0), color: PALETTE.pine[2] },
  ]);
}

/** Laubbaum: Stamm und zwei kantige Kugeln als Krone. */
export function leafTree(THREE) {
  return mergeParts(THREE, [
    { geo: new THREE.CylinderGeometry(0.35, 0.5, 5, 6).translate(0, 2.5, 0), color: PALETTE.trunk },
    { geo: new THREE.IcosahedronGeometry(2.1, 0).scale(1, 1.25, 1).translate(0, 7.6, 0), color: PALETTE.leaf[0] },
    { geo: new THREE.IcosahedronGeometry(1.4, 0).translate(0.7, 9.6, -0.4), color: PALETTE.leaf[1] },
  ]);
}

/** Haus (ohne Dach): Wände, Fenster, Tür, Schornstein; Grundfläche 2·houseHalf, Höhe 7. */
export function houseBody(THREE) {
  const w = 2 * F.houseHalf;
  const h = 7;
  const parts = [{ geo: box(THREE, w, h, w), color: PALETTE.wall }];
  const front = w / 2 + 0.06; // Fenster stehen etwas vor (Kamera sieht die +z-Seite)
  for (const x of [-1.6, 1.6]) {
    parts.push({ geo: box(THREE, 1.5, 1.6, 0.12, x, 4.2, front), color: PALETTE.window });
    parts.push({ geo: box(THREE, 1.8, 0.25, 0.16, x, 4.05, front), color: PALETTE.frame });
  }
  parts.push({ geo: box(THREE, 1.4, 2.6, 0.12, 0, 0, front), color: PALETTE.door });
  for (const s of [-1, 1]) {
    for (const z of [-1.4, 1.4]) parts.push({ geo: box(THREE, 0.12, 1.5, 1.4, s * (w / 2 + 0.06), 4.2, z), color: PALETTE.window });
  }
  parts.push({ geo: box(THREE, 0.9, 3.5, 0.9, 1.5, h, -1), color: PALETTE.chimney });
  return mergeParts(THREE, parts);
}

/** Satteldach als Prisma (First entlang z), Breite 1, Höhe 1, Tiefe 1; per Instanz skaliert. */
export function gableRoof(THREE) {
  const v = [
    // vorn, hinten (Giebel)
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0, 1, 0.5,
    0.5, 0, -0.5, -0.5, 0, -0.5, 0, 1, -0.5,
    // linke Dachfläche
    -0.5, 0, -0.5, -0.5, 0, 0.5, 0, 1, 0.5, -0.5, 0, -0.5, 0, 1, 0.5, 0, 1, -0.5,
    // rechte Dachfläche
    0.5, 0, 0.5, 0.5, 0, -0.5, 0, 1, -0.5, 0.5, 0, 0.5, 0, 1, -0.5, 0, 1, 0.5,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return mergeParts(THREE, [{ geo: g, faceColor: () => PALETTE.roof }]);
}

/** Brückenpfeiler, Breite 1, Höhe deckY (per Instanz in x/z skaliert), mit Kappe und Sockel. */
export function pillar(THREE) {
  return mergeParts(THREE, [
    { geo: box(THREE, 1, V.deckY, 1), color: PALETTE.stone },
    { geo: box(THREE, 1.3, 0.8, 1.3, 0, V.deckY - 0.8, 0), color: PALETTE.stoneDark },
    { geo: box(THREE, 1.25, 1, 1.25), color: PALETTE.stoneDark },
  ]);
}

/** Brückenfahrbahn (Unterkante y = 0) mit Geländer und Brückenköpfen bis zum Boden. */
export function bridgeDeck(THREE, width, depth) {
  const parts = [{ geo: box(THREE, width, 1.2, depth), color: PALETTE.deck }];
  for (const z of [-depth / 2 + 0.2, depth / 2 - 0.2]) {
    parts.push({ geo: box(THREE, width, 0.18, 0.18, 0, 2.1, z), color: PALETTE.rail });
    for (let x = -width / 2 + 1; x <= width / 2 - 1; x += 4) parts.push({ geo: box(THREE, 0.18, 0.9, 0.18, x, 1.2, z), color: PALETTE.rail });
  }
  for (const s of [-1, 1]) parts.push({ geo: box(THREE, 3, V.deckY, depth + 0.6, s * (width / 2 - 1.5), -V.deckY, 0), color: PALETTE.stone });
  return mergeParts(THREE, parts);
}

/** Berg: unregelmäßiger Kegel (Höhe 1, Radius 1), unten grün-grau, Fels, Schneekappe. */
export function mountain(THREE) {
  const g = new THREE.ConeGeometry(1, 1, 9, 4).translate(0, 0.5, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > 0.99) continue; // Spitze bleibt
    const x = p.getX(i), z = p.getZ(i);
    // gleiche Verschiebung für gleiche Position (Naht der Kegelfläche bleibt geschlossen)
    const h = Math.sin(Math.round(x * 1000) * 12.9898 + Math.round(z * 1000) * 78.233 + Math.round(y * 1000) * 3.1) * 43758.5453;
    const f = 0.82 + (h - Math.floor(h)) * 0.32;
    p.setXYZ(i, x * f, y + (y > 0.01 ? (h - Math.floor(h) - 0.5) * 0.05 : 0), z * f);
  }
  return mergeParts(THREE, [{
    geo: g,
    faceColor: (cy) => (cy > 0.7 ? PALETTE.snow : cy > 0.45 ? PALETTE.rock[1] : cy > 0.15 ? PALETTE.rock[0] : PALETTE.rock[2]),
  }]);
}

/** Wolke aus mehreren kantigen Kugeln (Größe ca. 1, per Instanz skaliert), unten leicht grau. */
export function cloud(THREE) {
  const parts = [[0, 0, 0, 1], [1.1, -0.15, 0.2, 0.75], [-1.05, -0.2, -0.1, 0.7], [0.4, 0.45, -0.3, 0.65], [-0.5, 0.35, 0.35, 0.6]]
    .map(([x, y, z, r]) => ({ geo: new THREE.IcosahedronGeometry(r, 0).translate(x, y, z), faceColor: (cy) => (cy < -0.25 ? PALETTE.cloudShade : PALETTE.cloud) }));
  return mergeParts(THREE, parts);
}

/** Windrad-Mast mit Gondel (Höhe 14, Nabe bei y = 14, Rotor sitzt bei z = +0.9). */
export function millTower(THREE) {
  return mergeParts(THREE, [
    { geo: new THREE.CylinderGeometry(0.45, 0.9, 14, 8).translate(0, 7, 0), color: PALETTE.millTower },
    { geo: box(THREE, 1.1, 1.1, 2.2, 0, 13.45, 0), color: PALETTE.millTower },
  ]);
}

/** Rotor: drei Flügel um die z-Achse, Radius ca. 5,5, Ursprung = Nabe. */
export function millRotor(THREE) {
  const parts = [{ geo: new THREE.ConeGeometry(0.45, 0.9, 8).rotateX(Math.PI / 2), color: PALETTE.millHub }];
  for (let k = 0; k < 3; k++) {
    parts.push({ geo: new THREE.BoxGeometry(0.55, 5.2, 0.12).translate(0, 3, 0).rotateZ((k * Math.PI * 2) / 3), color: PALETTE.millBlade });
  }
  return mergeParts(THREE, parts);
}

/** Vogel: zwei Flügel als V (Flügelschlag = Skalierung in y). */
export function bird(THREE) {
  const v = [0, 0, -0.3, 0, 0, 0.3, -1, 0.35, 0, 0, 0, 0.3, 0, 0, -0.3, 1, 0.35, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return mergeParts(THREE, [{ geo: g, color: PALETTE.bird }]);
}

// ---------------------------------------------------------------- Tiere (#20)
// Blickrichtung +x, Füße auf y = 0, Maße in Metern (etwas größer als echt, damit man sie von oben erkennt).
const ANIMAL = {
  cowWhite: 0xf4f1ea, cowBlack: 0x2b2b2b, pink: 0xf2a5a5, horn: 0xe8dcc0,
  horse: 0x8b5a2b, mane: 0x3b2416, hoof: 0x2a2018,
  hen: 0xfaf7f0, comb: 0xd9342b, beak: 0xf0b030, leg: 0xe8902a,
  dog: 0xb07a45, dogLight: 0xf2e2c8, nose: 0x1e1e1e,
  cat: 0xe08a3c, catDark: 0xa85a20,
};
const rbox = (THREE, w, h, d, x, y, z, rz = 0) => new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z);

export function cow(THREE) {
  const c = ANIMAL;
  const parts = [
    { geo: box(THREE, 2.0, 1.0, 0.9, 0, 0.7, 0), color: c.cowWhite },
    { geo: box(THREE, 0.6, 0.55, 0.94, -0.35, 0.95, 0), color: c.cowBlack },
    { geo: box(THREE, 0.45, 0.4, 0.94, 0.55, 0.75, 0), color: c.cowBlack },
    { geo: box(THREE, 0.5, 0.06, 0.5, 0.1, 1.68, 0.1), color: c.cowBlack },
    { geo: box(THREE, 0.6, 0.58, 0.54, 1.3, 1.0, 0), color: c.cowWhite },
    { geo: box(THREE, 0.26, 0.34, 0.5, 1.68, 0.98, 0), color: c.pink },
    { geo: box(THREE, 0.1, 0.1, 0.58, 1.48, 1.35, 0), color: c.cowBlack },
    { geo: box(THREE, 0.3, 0.2, 0.3, -0.35, 0.5, 0), color: c.pink },
    { geo: rbox(THREE, 0.07, 0.75, 0.07, -1.05, 1.15, 0, -0.25), color: c.cowBlack },
  ];
  for (const z of [-0.3, 0.3]) {
    parts.push({ geo: box(THREE, 0.08, 0.26, 0.08, 1.25, 1.56, z * 0.75), color: c.horn });
    parts.push({ geo: box(THREE, 0.12, 0.16, 0.26, 1.15, 1.38, z * 1.35), color: c.cowBlack });
    for (const x of [-0.7, 0.7]) {
      parts.push({ geo: box(THREE, 0.22, 0.58, 0.22, x, 0.12, z), color: c.cowWhite });
      parts.push({ geo: box(THREE, 0.24, 0.12, 0.24, x, 0, z), color: c.cowBlack });
    }
  }
  return mergeParts(THREE, parts);
}

export function horse(THREE) {
  const c = ANIMAL;
  const parts = [
    { geo: box(THREE, 2.0, 0.85, 0.75, 0, 1.15, 0), color: c.horse },
    { geo: rbox(THREE, 0.42, 1.0, 0.42, 1.0, 2.1, 0, -0.55), color: c.horse },
    { geo: rbox(THREE, 0.16, 1.0, 0.46, 0.86, 2.18, 0, -0.55), color: c.mane },
    { geo: rbox(THREE, 0.8, 0.36, 0.36, 1.48, 2.42, 0, -0.35), color: c.horse },
    { geo: rbox(THREE, 0.18, 0.85, 0.2, -1.08, 1.45, 0, -0.35), color: c.mane },
  ];
  for (const z of [-0.26, 0.26]) {
    parts.push({ geo: box(THREE, 0.08, 0.2, 0.08, 1.25, 2.72, z * 0.5), color: c.horse });
    for (const x of [-0.75, 0.75]) {
      parts.push({ geo: box(THREE, 0.18, 1.02, 0.18, x, 0.14, z), color: c.horse });
      parts.push({ geo: box(THREE, 0.2, 0.14, 0.2, x, 0, z), color: c.hoof });
    }
  }
  return mergeParts(THREE, parts);
}

export function chicken(THREE) {
  const c = ANIMAL;
  return mergeParts(THREE, [
    { geo: new THREE.IcosahedronGeometry(0.32, 0).scale(1.25, 1, 1).translate(0, 0.48, 0), color: c.hen },
    { geo: new THREE.IcosahedronGeometry(0.17, 0).translate(0.34, 0.82, 0), color: c.hen },
    { geo: box(THREE, 0.16, 0.12, 0.05, 0.33, 0.95, 0), color: c.comb },
    { geo: box(THREE, 0.05, 0.1, 0.05, 0.44, 0.66, 0), color: c.comb },
    { geo: new THREE.ConeGeometry(0.06, 0.16, 5).rotateZ(-Math.PI / 2).translate(0.54, 0.8, 0), color: c.beak },
    { geo: rbox(THREE, 0.14, 0.34, 0.26, -0.38, 0.68, 0, 0.5), color: c.hen },
    { geo: box(THREE, 0.04, 0.22, 0.04, 0.03, 0, -0.1), color: c.leg },
    { geo: box(THREE, 0.04, 0.22, 0.04, 0.03, 0, 0.1), color: c.leg },
  ]);
}

export function dog(THREE) {
  const c = ANIMAL;
  const parts = [
    { geo: box(THREE, 0.95, 0.4, 0.38, 0, 0.42, 0), color: c.dog },
    { geo: box(THREE, 0.5, 0.12, 0.4, 0.15, 0.4, 0), color: c.dogLight },
    { geo: box(THREE, 0.38, 0.34, 0.32, 0.58, 0.7, 0), color: c.dog },
    { geo: box(THREE, 0.22, 0.16, 0.2, 0.82, 0.7, 0), color: c.dogLight },
    { geo: box(THREE, 0.06, 0.07, 0.08, 0.94, 0.8, 0), color: c.nose },
    { geo: rbox(THREE, 0.07, 0.38, 0.07, -0.52, 0.85, 0, 0.6), color: c.dog },
  ];
  for (const z of [-0.13, 0.13]) {
    parts.push({ geo: box(THREE, 0.1, 0.2, 0.06, 0.52, 0.98, z * 1.1), color: 0x7a4f2a });
    for (const x of [-0.33, 0.33]) parts.push({ geo: box(THREE, 0.1, 0.44, 0.1, x, 0, z), color: c.dog });
  }
  return mergeParts(THREE, parts);
}

export function cat(THREE) {
  const c = ANIMAL;
  const parts = [
    { geo: box(THREE, 0.62, 0.26, 0.24, 0, 0.24, 0), color: c.cat },
    { geo: box(THREE, 0.14, 0.27, 0.25, -0.1, 0.24, 0), color: c.catDark },
    { geo: new THREE.IcosahedronGeometry(0.16, 0).translate(0.38, 0.52, 0), color: c.cat },
    { geo: rbox(THREE, 0.06, 0.42, 0.06, -0.38, 0.5, 0, 0.35), color: c.catDark },
  ];
  for (const z of [-0.08, 0.08]) {
    parts.push({ geo: new THREE.ConeGeometry(0.06, 0.13, 4).translate(0.38, 0.7, z), color: c.catDark });
    for (const x of [-0.22, 0.22]) parts.push({ geo: box(THREE, 0.07, 0.25, 0.07, x, 0, z * 1.2), color: c.cat });
  }
  return mergeParts(THREE, parts);
}
