// "Tilda im Flugzeug" (3D, nur Primitive): kleines Propellerflugzeug, Tilda im offenen Cockpit
// mit blonden Haaren, wehendem Zopf und rosa T-Shirt (Farben wie die 2D-Tilda).
// Nase zeigt nach −z, Mitte im Ursprung; Spannweite 3,6, Länge ca. 3,3.
// 14 Meshes = höchstens 14 Draw-Calls. Nur Group, Mesh, Box-/Cylinder-/Cone-/SphereGeometry und
// MeshLambertMaterial; Formen entstehen über Position/Drehung der Meshes (testbar mit Fake-THREE).

const SKIN = 0xffd9b8;
const HAIR = 0xf6cf57;
const SHIRT = 0xff7eb6;
const BODY = 0x3f6fd8; // Rumpf blau wie Tildas Hose
const WING = 0xfff3c4;
const ACCENT = 0xff7eb6;
const DARK = 0x37474f;
const GLASS = 0xa8e0ff;

const TAU = Math.PI * 2;

export const tildaPlane = {
  id: 'tilda-plane',
  name: 'Tilda im Flugzeug',
  render: '3d',

  build(THREE) {
    const mats = new Map();
    const mat = (color) => {
      if (!mats.has(color)) mats.set(color, new THREE.MeshLambertMaterial({ color }));
      return mats.get(color);
    };
    const mesh = (parent, geo, color, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat(color));
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    const group = (parent, x = 0, y = 0, z = 0) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      parent.add(g);
      return g;
    };

    const root = new THREE.Group();

    // Flugzeug
    const body = mesh(root, new THREE.CylinderGeometry(0.42, 0.2, 3.0, 12), BODY);
    body.rotation.x = -Math.PI / 2; // dickes Ende vorn
    mesh(root, new THREE.BoxGeometry(3.6, 0.1, 0.85), WING, 0, -0.15, -0.4);
    mesh(root, new THREE.BoxGeometry(1.3, 0.08, 0.45), WING, 0, 0.05, 1.35);
    mesh(root, new THREE.BoxGeometry(0.08, 0.6, 0.5), ACCENT, 0, 0.35, 1.35);
    mesh(root, new THREE.BoxGeometry(0.62, 0.26, 0.06), GLASS, 0, 0.45, -0.5);

    const prop = group(root, 0, 0, -1.55);
    mesh(prop, new THREE.BoxGeometry(0.12, 1.6, 0.05), DARK);
    const spinner = mesh(prop, new THREE.ConeGeometry(0.2, 0.4, 8), ACCENT, 0, 0, -0.15);
    spinner.rotation.x = -Math.PI / 2; // Spitze nach vorn

    // Tilda im Cockpit
    const pilot = group(root, 0, 0.3, 0);
    mesh(pilot, new THREE.CylinderGeometry(0.22, 0.26, 0.5, 8), SHIRT, 0, 0.15, 0);
    mesh(pilot, new THREE.SphereGeometry(0.25, 12, 10), SKIN, 0, 0.62, 0);
    mesh(pilot, new THREE.SphereGeometry(0.27, 12, 8, 0, TAU, 0, Math.PI * 0.55), HAIR, 0, 0.65, 0.02);

    // Zopf: hängt am Hinterkopf, weht nach hinten
    const braid = group(pilot, 0, 0.62, 0.2);
    mesh(braid, new THREE.CylinderGeometry(0.07, 0.05, 0.45, 6), HAIR, 0, -0.2, 0);
    mesh(braid, new THREE.SphereGeometry(0.08, 8, 6), ACCENT, 0, -0.44, 0);

    // Arme: Drehpunkt an der Schulter, Arm hängt nach unten (−y)
    const arms = [-1, 1].map((side) => {
      const pivot = group(pilot, side * 0.27, 0.35, 0);
      mesh(pivot, new THREE.CylinderGeometry(0.06, 0.06, 0.45, 6), SHIRT, 0, -0.22, 0);
      return pivot;
    });

    root.userData.parts = { prop, pilot, braid, arms };
    return root;
  },

  // s = { roll, steer, t, p }: t = Sekunden, p = Fortschritt der Pose 0…1 (crash/celebrate).
  poses: {
    fly(g, s) {
      const { prop, braid, arms, pilot } = g.userData.parts;
      g.position.y = Math.sin(s.t * 2.2) * 0.08; // leichtes Wippen
      g.rotation.set(Math.sin(s.t * 1.7) * 0.03, 0, -s.roll);
      prop.rotation.z = s.t * 40;
      pilot.rotation.z = s.roll * 0.3; // Tilda lehnt sich in die Kurve
      braid.rotation.set(-1.2 - Math.sin(s.t * 13) * 0.15, Math.sin(s.t * 9) * 0.25, 0);
      for (const a of arms) a.rotation.set(0.9, 0, 0); // Hände am Steuer
    },
    crash(g, s) {
      const { prop, braid, arms, pilot } = g.userData.parts;
      const p = clamp01(s.p);
      g.position.y = Math.sin(p * Math.PI) * 0.3;
      // eine Rolle um die Längsachse plus Schütteln
      g.rotation.set(Math.sin(s.t * 25) * 0.2 * (1 - p), 0, -s.roll + p * TAU + Math.sin(s.t * 31) * 0.2 * (1 - p));
      prop.rotation.z = s.t * 6;
      pilot.rotation.z = Math.sin(s.t * 20) * 0.15;
      braid.rotation.set(-1.4 - Math.sin(s.t * 21) * 0.4, Math.sin(s.t * 17) * 0.6, 0);
      arms.forEach((a, i) => a.rotation.set(2.4, 0, (i ? -1 : 1) * 0.4)); // Arme hoch, Schreck
    },
    celebrate(g, s) {
      const { prop, braid, arms, pilot } = g.userData.parts;
      const p = clamp01(s.p);
      const arc = Math.sin(p * Math.PI);
      g.position.y = arc * 0.6; // Hüpfer
      g.rotation.set(arc * 0.5, 0, -s.roll + Math.sin(s.t * 22) * 0.15 * arc); // Nase hoch: Looping-Andeutung
      prop.rotation.z = s.t * 50;
      pilot.rotation.z = 0;
      braid.rotation.set(-1.3 - Math.sin(s.t * 15) * 0.2, 0, 0);
      arms.forEach((a, i) => a.rotation.set(Math.PI - 0.2 * arc, 0, (i ? -1 : 1) * 0.3)); // Jubeln
    },
  },
};

function clamp01(v) {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}
