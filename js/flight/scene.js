// 3D-Darstellung von "Tilda fliegt" mit three.js (THREE wird übergeben, nicht importiert).
// Liest nur den Spielzustand aus state.js; Spiellogik und Kollision liegen dort.
//
// Koordinaten: three.x = Welt-x (+ = rechts), three.y = Höhe, three.z = −Welt-z (Flug nach −z).
// Alle Weltobjekte einer Art sind ein InstancedMesh (ein Draw-Call je Art). Beim
// Abschnittswechsel werden die Instanzen neu belegt: Objekte hinter der Kamera fallen heraus,
// ihre Plätze übernehmen neue Objekte vorn. Insgesamt ca. 25 Draw-Calls.
import { FLIGHT as F, FLIGHT_VIEW as V } from '../config.js';
import { mulberry32 } from './world.js';
import { animateCharacter } from '../characters/index.js';

const WALL_COLORS = [0xfff3e0, 0xffe0b2, 0xe3f2fd, 0xfce4ec, 0xf1f8e9];
const ROOF_COLORS = [0xc0392b, 0x8d4b2a, 0x5d6d7e];
const CROWN_COLORS = [0x2e7d32, 0x388e3c, 0x43a047, 0x1b5e20];
const FIELD_COLORS = [0xd4c35a, 0x9ccc65, 0x7cb342, 0xc5a572, 0xaed581];

// Fester Pseudo-Zufall aus einer id (Farbwahl bleibt pro Objekt gleich).
const pick = (list, id) => list[Math.abs(Math.imul(id + 1, 0x9e3779b1) >> 7) % list.length];

export function createFlightScene(THREE, canvas, character) {
  // Wirft ohne WebGL; dann ist noch nichts weiteres angelegt.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(V.width, V.height, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(V.sky);
  scene.fog = new THREE.Fog(V.sky, V.fogNear, V.fogFar);
  const camera = new THREE.PerspectiveCamera(60, V.width / V.height, 0.5, V.fogFar + 30);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x7a9a5a, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-30, 60, 20);
  scene.add(sun);

  const mat = (color) => new THREE.MeshLambertMaterial({ color });

  // Boden: große grüne Fläche, wandert mit dem Flugzeug mit (einfarbig, daher unsichtbar).
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), mat(0x6fbf4f));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // ---------- Geometrien (Ursprung am Fuß, Größe per Instanz-Skalierung) ----------
  const base = (geo) => geo.translate(0, 0.5, 0); // Höhe 1, Fuß bei y = 0
  const flat = (geo) => geo.rotateX(-Math.PI / 2); // Fläche in der Waagerechten

  const kinds = {};
  function instanced(name, geo, material, colored = false) {
    const m = new THREE.InstancedMesh(geo, material, V.capacity);
    m.count = 0;
    m.frustumCulled = false; // Instanzen liegen überall; ein Test pro Art lohnt nicht
    if (colored) m.setColorAt(0, new THREE.Color(0xffffff)); // instanceColor vor dem 1. Bild anlegen
    scene.add(m);
    kinds[name] = m;
    return m;
  }

  instanced('trunk', base(new THREE.CylinderGeometry(0.35, 0.45, 1, 6)), mat(0x8d6e63));
  instanced('crown', base(new THREE.ConeGeometry(1, 1, 7)), mat(0xffffff), true);
  instanced('wall', base(new THREE.BoxGeometry(1, 1, 1)), mat(0xffffff), true);
  // Vierseitiges Dach: Radius √2, um 45° gedreht → Grundfläche 2 × 2 (Halbbreite 1)
  instanced('roof', base(new THREE.ConeGeometry(Math.SQRT2, 1, 4).rotateY(Math.PI / 4)), mat(0xffffff), true);
  instanced('pillar', base(new THREE.BoxGeometry(1, 1, 1)), mat(0x9e9e9e));
  instanced('deck', base(new THREE.BoxGeometry(1, 1, 1)), mat(0xb0a089));
  instanced('ring', new THREE.TorusGeometry(1, 0.12, 8, 24), mat(0xffc107));
  instanced('mountain', base(new THREE.ConeGeometry(1, 1, 8)), mat(0x8d9aa6));
  instanced('snow', base(new THREE.ConeGeometry(1, 1, 8)), mat(0xffffff));
  instanced('field', flat(new THREE.PlaneGeometry(1, 1)), mat(0xffffff), true);
  instanced('river', flat(new THREE.PlaneGeometry(1, 1)), mat(0x4fa3e0));

  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const rot = new THREE.Quaternion();
  const col = new THREE.Color();

  function put(name, x, y, z, sx, sy, sz, color) {
    const mesh = kinds[name];
    if (mesh.count >= V.capacity) return;
    m4.compose(pos.set(x, y, -z), rot, scl.set(sx, sy, sz));
    mesh.setMatrixAt(mesh.count, m4);
    if (color != null) mesh.setColorAt(mesh.count, col.setHex(color));
    mesh.count++;
  }

  function finish(names) {
    for (const n of names) {
      const mesh = kinds[n];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // Felder unter einem Abschnitt, fest aus Seed und Abschnitt (Zufall, aber stabil).
  function fieldsOf(seed, chunk) {
    const r = mulberry32((seed ^ Math.imul(chunk + 7, 0x9e3779b1)) >>> 0);
    const z0 = chunk * F.chunkLength;
    for (let k = 0; k < 6; k++) {
      const w = 14 + r() * 30;
      const d = 10 + r() * 30;
      const x = (r() * 2 - 1) * 110;
      const z = z0 + r() * F.chunkLength;
      put('field', x, 0.02 + k * 0.01, z, w, 1, d, FIELD_COLORS[Math.floor(r() * FIELD_COLORS.length)]);
    }
  }

  // Statische Weltobjekte neu belegen (nur beim Abschnittswechsel bzw. Neustart).
  const STATIC = ['trunk', 'crown', 'wall', 'roof', 'pillar', 'deck', 'mountain', 'snow', 'field', 'river'];
  let rings = [];
  function rebuild(state) {
    for (const n of STATIC) kinds[n].count = 0;
    rings = [];
    for (const o of state.objects) {
      switch (o.kind) {
        case 'tree': {
          const h = 11 + (o.id % 3);
          put('trunk', o.x, 0, o.z, 1, h * 0.35, 1);
          put('crown', o.x, h * 0.35, o.z, o.r * 1.4, h * 0.65, o.r * 1.4, pick(CROWN_COLORS, o.id));
          break;
        }
        case 'house': {
          const h = 8 + (o.id % 2) * 2;
          put('wall', o.x, 0, o.z, 2 * o.hw, h, 2 * o.hd, pick(WALL_COLORS, o.id));
          put('roof', o.x, h, o.z, o.hw + 0.4, 4, o.hd + 0.4, pick(ROOF_COLORS, o.id));
          break;
        }
        case 'pillar':
          put('pillar', o.x, 0, o.z, 2 * o.hw, V.deckY, 2 * o.hd);
          break;
        case 'bridge':
          put('deck', o.x, V.deckY, o.z, o.w, 1.2, o.d);
          // Brückenköpfe an den Enden (außerhalb der Flugbahn, nur Kulisse)
          for (const s of [-1, 1]) put('pillar', o.x + s * (o.w / 2 - 1.5), 0, o.z, 3, V.deckY, o.d);
          put('river', 0, 0.1, o.z, 400, 1, 14);
          break;
        case 'mountain':
          put('mountain', o.x, 0, o.z, o.r, o.h, o.r);
          put('snow', o.x, o.h * 0.7, o.z, o.r * 0.3 + 0.05, o.h * 0.3 + 0.05, o.r * 0.3 + 0.05);
          break;
        case 'ring':
          rings.push(o);
          break;
        default:
          break;
      }
    }
    const lo = Math.max(0, state.chunk - F.behindChunks);
    for (let i = lo; i <= state.chunk + F.aheadChunks; i++) fieldsOf(state.seed, i);
    finish(STATIC);
  }

  // Ringe pro Bild: eingesammelte verschwinden, die übrigen pulsieren leicht.
  function updateRings(t) {
    kinds.ring.count = 0;
    const pulse = 1 + Math.sin(t * 5) * 0.05;
    for (const o of rings) {
      if (!o.collected) put('ring', o.x, V.flyY, o.z, o.r * pulse, o.r * pulse, o.r * pulse);
    }
    finish(['ring']);
  }

  // ---------- Flugzeug mit Figur ----------
  const plane = new THREE.Group();
  plane.rotation.order = 'YXZ'; // erst gieren, dann (in der Figur) rollen
  const figure = character.build(THREE);
  plane.add(figure);
  scene.add(plane);

  let lastObjects = null;
  let camX = 0;
  let lookX = 0;

  // ---------- Bildgröße: feste interne Auflösung, per CSS eingepasst ----------
  function resize() {
    const scale = Math.min(window.innerWidth / V.width, window.innerHeight / V.height);
    canvas.style.width = `${Math.round(V.width * scale)}px`;
    canvas.style.height = `${Math.round(V.height * scale)}px`;
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    /**
     * Szene an den Zustand anpassen. view = { t (s), dt (s), pose ('fly'|'crash'|'celebrate'),
     * p (Fortschritt der Pose 0…1) }.
     */
    update(state, { t, dt, pose = 'fly', p = 0 }) {
      if (state.objects !== lastObjects) {
        lastObjects = state.objects;
        rebuild(state);
      }
      updateRings(t);

      plane.position.set(state.x, V.flyY, -state.z);
      plane.rotation.y = -state.steer * 0.25; // Nase in Kurvenrichtung
      animateCharacter(character, figure, pose, { roll: state.roll, steer: state.steer, t, p });
      // Blinken während der Unverwundbarkeit nach einem Crash
      plane.visible = state.phase === 'over' || state.invulnerableMs <= 0 || Math.floor(state.invulnerableMs / 120) % 2 === 0;

      const k = Math.min(1, dt * V.camLerp);
      camX += (state.x * V.camFollow - camX) * k;
      lookX += (state.x - lookX) * k;
      camera.position.set(camX, V.flyY + V.camUp, -state.z + V.camBack);
      camera.lookAt(lookX, V.flyY, -state.z - V.camLook);
      ground.position.set(0, 0, -state.z);
    },

    render() {
      renderer.render(scene, camera);
    },

    /** Neue Welt (Neustart): Kamera ohne Nachlauf setzen. */
    reset() {
      lastObjects = null;
      camX = 0;
      lookX = 0;
    },

    get drawCalls() {
      return renderer.info.render.calls;
    },

    dispose() {
      window.removeEventListener('resize', resize);
      const mats = new Set();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) [].concat(o.material).forEach((m) => mats.add(m));
        if (o.isInstancedMesh) o.dispose();
      });
      mats.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss(); // WebGL-Kontext sofort freigeben (Browser begrenzen ihre Zahl)
    },
  };
}
