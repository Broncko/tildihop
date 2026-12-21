// 3D-Darstellung von "Tilda fliegt" mit three.js (THREE wird übergeben, nicht importiert).
// Liest nur den Spielzustand aus state.js; Spiellogik und Kollision liegen dort.
//
// Koordinaten: three.x = Welt-x (+ = rechts), three.y = Höhe, three.z = −Welt-z (Flug nach −z).
// Low-Poly-Stil (#16): Vertex-Farben je Fläche, flatShading, Lambert-Licht, Tone Mapping,
// Himmel mit Farbverlauf und Sonne, Hügel, Blob-Schatten, Partikel. Jede Objektart ist ein
// InstancedMesh (ein Draw-Call); beim Abschnittswechsel werden die Instanzen neu belegt.
// Kein Post-Processing, keine echten Schatten: das Budget für Smart-TVs bleibt klein (ca. 40 Draw-Calls).
import { FLIGHT as F, FLIGHT_VIEW as V } from '../config.js';
import { animateCharacter } from '../characters/index.js';
import { terrainHeight, terrainColor, decorFor } from './decor.js';
import { createParticlePool, EFFECTS } from './particles.js';
import { animalsFor, catsFor, animalPose, houseWallHeight } from './animals.js';
import * as M from './models.js';

const ROOF_COLORS = [0xd0503f, 0xb5643c, 0x5c6f82, 0xc77d3a];
const WALL_TINTS = [0xffffff, 0xfff0d6, 0xe6f1fb, 0xfbe6ea, 0xeef6e2];
const TREE_TINTS = [0xffffff, 0xeaf5da, 0xd6ecc4, 0xfff0cc];
const FIELD_COLORS = [0xe0cf6a, 0xa6d36d, 0x8cc152, 0xc9a96e, 0xb9dd85];
const pick = (list, id) => list[Math.abs(Math.imul(id + 1, 0x9e3779b1) >> 7) % list.length];

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKY_FRAG = `
uniform vec3 top;
uniform vec3 horizon;
uniform vec3 sunDir;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 c = mix(horizon, top, pow(h, 0.55));
  float s = max(dot(d, sunDir), 0.0);
  c += vec3(1.0, 0.92, 0.7) * (pow(s, 900.0) * 2.5 + pow(s, 12.0) * 0.25);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const PARTICLE_VERT = `
attribute float psize;
attribute float palpha;
attribute vec3 pcolor;
uniform float scale;
varying float vA;
varying vec3 vC;
void main() {
  vA = palpha;
  vC = pcolor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = min(64.0, psize * scale / max(0.5, -mv.z)); // nah an der Kamera begrenzen (Füllrate)
  gl_Position = projectionMatrix * mv;
}`;
const PARTICLE_FRAG = `
varying float vA;
varying vec3 vC;
void main() {
  float r = length(gl_PointCoord - 0.5);
  if (r > 0.5) discard;
  gl_FragColor = vec4(vC, vA * smoothstep(0.5, 0.15, r));
  #include <colorspace_fragment>
}`;

/**
 * quality: 'high' (Standard) oder 'low' (ohne Kantenglättung, Wolken, Vögel, Kondensstreifen;
 * weniger Partikel). antialias: Kantenglättung einzeln abschaltbar (Standard: wie quality).
 */
export function createFlightScene(THREE, canvas, character, { quality = 'high', antialias } = {}) {
  const high = quality !== 'low';
  // Wirft ohne WebGL; dann ist noch nichts weiteres angelegt.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: antialias ?? high, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(V.width, V.height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const horizon = new THREE.Color(V.skyHorizon);
  scene.background = horizon;
  scene.fog = new THREE.Fog(horizon, V.fogNear, V.fogFar);
  const camera = new THREE.PerspectiveCamera(V.fovBase, V.width / V.height, 0.5, V.fogFar + 40);

  const sunDir = new THREE.Vector3(...V.sunDir).normalize();
  scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x5d7a3a, 1.5));
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.4);
  sun.position.copy(sunDir).multiplyScalar(100);
  scene.add(sun);

  // ---------- Himmel ----------
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(V.fogFar + 20, 24, 12),
    new THREE.ShaderMaterial({
      uniforms: { top: { value: new THREE.Color(V.skyTop) }, horizon: { value: horizon.clone() }, sunDir: { value: sunDir } },
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
    }),
  );
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  scene.add(sky);

  const lambert = (opts = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...opts });

  // ---------- Gelände: Gitter über 6 Abschnitte, wird beim Abschnittswechsel neu berechnet ----------
  const T_DEPTH = (F.behindChunks + F.aheadChunks + 2) * F.chunkLength;
  const terrainGeo = new THREE.PlaneGeometry(2 * V.terrainHalf, T_DEPTH, V.terrainSeg, V.terrainSeg).rotateX(-Math.PI / 2);
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(terrainGeo.getAttribute('position').count * 3), 3));
  const terrain = new THREE.Mesh(terrainGeo, lambert());
  terrain.frustumCulled = false;
  scene.add(terrain);

  function buildTerrain(seed, zStart) {
    const p = terrainGeo.getAttribute('position');
    const c = terrainGeo.getAttribute('color');
    const col = new THREE.Color();
    terrain.position.z = -(zStart + T_DEPTH / 2);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const wz = zStart + T_DEPTH / 2 - p.getZ(i);
      p.setY(i, terrainHeight(x, wz, seed));
      const [r, g, b] = terrainColor(x, wz, seed);
      col.setRGB(r, g, b, THREE.SRGBColorSpace);
      c.setXYZ(i, col.r, col.g, col.b);
    }
    p.needsUpdate = true;
    c.needsUpdate = true;
  }

  // ---------- Instanzen ----------
  const kinds = {};
  function instanced(name, geo, material, cap = V.capacity) {
    const m = new THREE.InstancedMesh(geo, material, cap);
    m.count = 0;
    m.frustumCulled = false; // Instanzen liegen überall; ein Test pro Art lohnt nicht
    m.setColorAt(0, new THREE.Color(0xffffff)); // instanceColor vor dem 1. Bild anlegen (Tönung)
    scene.add(m);
    kinds[name] = m;
    return m;
  }

  instanced('pine', M.pineTree(THREE), lambert());
  instanced('leaf', M.leafTree(THREE), lambert());
  instanced('house', M.houseBody(THREE), lambert());
  instanced('roof', M.gableRoof(THREE), lambert());
  instanced('pillar', M.pillar(THREE), lambert());
  instanced('deck', M.bridgeDeck(THREE, 2 * F.laneHalfWidth + 8, 6), lambert(), 8);
  instanced('mountain', M.mountain(THREE), lambert());
  instanced('mill', M.millTower(THREE), lambert(), 12);
  instanced('rotor', M.millRotor(THREE), lambert(), 12);
  instanced('ring', new THREE.TorusGeometry(1, 0.13, 8, 28),
    new THREE.MeshLambertMaterial({ color: 0xffc928, emissive: 0x8a5a00, emissiveIntensity: 0.6, flatShading: true }));
  // Zielring am Levelende (#21): dicker, Farbe wechselt pro Bild (Regenbogen)
  instanced('goal', new THREE.TorusGeometry(1, 0.18, 8, 36),
    new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x553355, emissiveIntensity: 0.7, flatShading: true }), 4);
  // Tiere (#20): je Art ein InstancedMesh, Positionen pro Bild
  instanced('cow', M.cow(THREE), lambert(), 48);
  instanced('horse', M.horse(THREE), lambert(), 32);
  instanced('chicken', M.chicken(THREE), lambert(), 64);
  instanced('dog', M.dog(THREE), lambert(), 16);
  instanced('cat', M.cat(THREE), lambert(), 16);
  const flatMat = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, ...opts });
  const flatPlane = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  instanced('field', flatPlane(), flatMat(0xffffff), 64);
  instanced('bank', flatPlane(), flatMat(0xe2cf98), 8);
  instanced('river', flatPlane(), flatMat(0x3f97d6, { emissive: 0x0b2a44, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 8);
  if (high) {
    instanced('cloud', M.cloud(THREE), lambert({ emissive: 0xc6d6e6, emissiveIntensity: 0.55 }), 48);
    instanced('mist', M.cloud(THREE), lambert({ transparent: true, opacity: 0.45, depthWrite: false, emissive: 0xc6d6e6, emissiveIntensity: 0.6 }), 16);
    instanced('bird', M.bird(THREE), lambert({ side: THREE.DoubleSide }), 16);
  }

  // Blob-Schatten: weicher dunkler Fleck (Textur aus einem Canvas-Verlauf)
  const blobCanvas = document.createElement('canvas');
  blobCanvas.width = blobCanvas.height = 64;
  const bctx = blobCanvas.getContext('2d');
  const grad = bctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  bctx.fillStyle = grad;
  bctx.fillRect(0, 0, 64, 64);
  const blobTex = new THREE.CanvasTexture(blobCanvas);
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  instanced('blob', flatPlane(), blobMat, 96);
  instanced('ablob', flatPlane(), blobMat, 160); // Schatten der Tiere (wandern mit)
  const planeShadow = new THREE.Mesh(flatPlane(), blobMat);
  planeShadow.scale.set(4.5, 1, 3.5);
  scene.add(planeShadow);

  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const rot = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const col = new THREE.Color();
  const goalCol = new THREE.Color();

  // Instanz setzen: Weltkoordinaten (z vorwärts), Drehung als Eulerwinkel (rx, ry, rz)
  function put(name, x, y, z, sx, sy, sz, color = 0xffffff, ry = 0, rz = 0, rx = 0) {
    const mesh = kinds[name];
    if (!mesh || mesh.count >= mesh.instanceMatrix.count) return;
    rot.setFromEuler(eul.set(rx, ry, rz));
    m4.compose(pos.set(x, y, -z), rot, scl.set(sx, sy, sz));
    mesh.setMatrixAt(mesh.count, m4);
    mesh.setColorAt(mesh.count, col.setHex(color));
    mesh.count++;
  }
  function finish(names) {
    for (const n of names) {
      const mesh = kinds[n];
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // ---------- Statische Welt (beim Abschnittswechsel bzw. Neustart) ----------
  const STATIC = ['pine', 'leaf', 'house', 'roof', 'pillar', 'deck', 'mountain', 'field', 'bank', 'river', 'mill', 'cloud', 'mist', 'blob'];
  let rings = [];
  let mills = [];
  let animals = [];
  function rebuild(state) {
    for (const n of STATIC) if (kinds[n]) kinds[n].count = 0;
    rings = [];
    mills = [];
    animals = [];
    for (const o of state.objects) {
      const turn = (o.id % 7) * 0.9;
      switch (o.kind) {
        case 'tree': {
          const pine = o.id % 3 !== 0;
          const k = 0.92 + (o.id % 4) * 0.05;
          put(pine ? 'pine' : 'leaf', o.x, 0, o.z, k, k + (o.id % 2) * 0.08, k, pick(TREE_TINTS, o.id), turn);
          put('blob', o.x + 0.6, 0, o.z - 0.6, 5.5, 1, 5.5);
          break;
        }
        case 'house': {
          const tall = houseWallHeight(o) / 7;
          put('house', o.x, 0, o.z, 1, tall, 1, pick(WALL_TINTS, o.id));
          put('roof', o.x, 7 * tall, o.z, 2 * o.hw + 0.8, 3.6, 2 * o.hd + 0.8, pick(ROOF_COLORS, o.id));
          put('blob', o.x + 1, 0, o.z - 1, 2 * o.hw + 5, 1, 2 * o.hd + 5);
          break;
        }
        case 'pillar':
          put('pillar', o.x, 0, o.z, 2 * o.hw, 1, 2 * o.hd);
          break;
        case 'bridge':
          put('deck', o.x, V.deckY, o.z, 1, 1, 1);
          put('bank', 0, 0, o.z, 2 * V.flatHalf + 16, 1, 20);
          put('river', 0, 0, o.z, 2 * V.flatHalf + 16, 1, 13);
          break;
        case 'mountain':
          put('mountain', o.x, -1, o.z, o.r, o.h, o.r, 0xffffff, turn);
          break;
        case 'ring':
        case 'finish':
          rings.push(o);
          break;
        default:
          break;
      }
    }
    const lo = Math.max(0, state.chunk - F.behindChunks);
    for (let i = lo; i <= state.chunk + F.aheadChunks + 1; i++) {
      const d = decorFor(state.seed, i);
      for (const f of d.fields) put('field', f.x, 0, f.z, f.w, 1, f.d, FIELD_COLORS[f.color]);
      for (const c of d.clouds) put(c.low ? 'mist' : 'cloud', c.x, c.y, c.z, c.s * 1.6, c.s, c.s * 1.2, 0xffffff, c.x * 0.1);
      const z0 = i * F.chunkLength;
      const near = state.objects.filter((o) => o.z > z0 - 8 && o.z < z0 + F.chunkLength + 8 && (o.solid || o.kind === 'bridge'));
      animals.push(...animalsFor(state.seed, i, near));
      for (const w of d.windmills) {
        put('mill', w.x, 0, w.z, 1, 1, 1);
        put('blob', w.x, 0, w.z, 4, 1, 4);
        mills.push(w);
      }
    }
    animals.push(...catsFor(state.objects.filter((o) => o.kind === 'house')));
    buildTerrain(state.seed, Math.max(0, state.chunk - F.behindChunks - 1) * F.chunkLength);
    finish(STATIC);
  }

  // ---------- Bewegte Teile pro Bild ----------
  function updateRings(t) {
    kinds.ring.count = 0;
    kinds.goal.count = 0;
    const pulse = 1 + Math.sin(t * 5) * 0.05;
    for (const o of rings) {
      if (o.collected) continue;
      if (o.kind === 'finish') {
        const hue = (t * 0.25) % 1;
        put('goal', o.x, V.flyY, o.z, o.r * pulse, o.r * pulse, o.r * pulse, goalCol.setHSL(hue, 0.85, 0.6).getHex(), 0, t * 0.8);
      } else {
        put('ring', o.x, V.flyY, o.z, o.r * pulse, o.r * pulse, o.r * pulse, 0xffffff, Math.sin(t * 1.5 + o.id) * 0.25);
      }
    }
    kinds.ring.material.emissiveIntensity = 0.5 + Math.sin(t * 5) * 0.25;
    finish(['ring', 'goal']);
  }

  // spielzeughaft vergrößert, damit man die Tiere aus Flughöhe erkennt
  const ANIMAL_SCALE = { cow: 1.5, horse: 1.5, chicken: 2.2, dog: 1.8, cat: 2.0 };
  const SHADOW = { cow: [3, 1.6], horse: [3, 1.4], chicken: [1.1, 0.9], dog: [1.5, 0.8] };
  const ANIMAL_KINDS = ['cow', 'horse', 'chicken', 'dog', 'cat', 'ablob'];
  function updateAnimals(t) {
    for (const n of ANIMAL_KINDS) kinds[n].count = 0;
    for (const a of animals) {
      const q = animalPose(a, t);
      const k = ANIMAL_SCALE[a.kind];
      // Modell schaut nach +x; yaw (Welt) entspricht der Drehung um die Hochachse, pitch nickt nach vorn
      put(a.kind, q.x, q.y, q.z, k, k, k, 0xffffff, q.yaw, -q.pitch);
      const sh = SHADOW[a.kind];
      if (sh) put('ablob', q.x, 0, q.z, sh[0] * k, 1, sh[1] * k, 0xffffff, q.yaw);
    }
    finish(ANIMAL_KINDS);
  }

  function updateMills(t) {
    kinds.rotor.count = 0;
    for (const w of mills) put('rotor', w.x, 13.6, w.z - 1.2, 1, 1, 1, 0xffffff, 0, w.phase + t * w.speed);
    finish(['rotor']);
  }

  // Vogelschwärme: fliegen langsamer als das Flugzeug, hoch über der Flughöhe; werden vorn neu gesetzt
  const flocks = high ? [0, 1].map(() => ({ x: 0, y: 0, z: -Infinity, n: 7, flap: Math.random() * 6 })) : [];
  function updateBirds(state, t, dt) {
    if (!kinds.bird) return;
    kinds.bird.count = 0;
    for (const f of flocks) {
      if (f.z < state.z - 30) {
        f.z = state.z + 160 + Math.random() * 120;
        f.x = (Math.random() * 2 - 1) * 45;
        f.y = 17 + Math.random() * 8;
      }
      f.z += 9 * dt;
      f.x += Math.sin(t * 0.4 + f.flap) * 2 * dt;
      for (let k = 0; k < f.n; k++) {
        const row = Math.ceil(k / 2);
        const side = k % 2 ? -1 : 1;
        const flap = Math.sin(t * 9 + k * 0.7 + f.flap);
        put('bird', f.x + side * row * 1.6, f.y + Math.sin(t * 2 + k) * 0.2, f.z - row * 1.4, 0.9, 0.9 * flap, 0.9);
      }
    }
    finish(['bird']);
  }

  // ---------- Partikel ----------
  const pool = createParticlePool(high ? V.particlesMax : 100);
  const pGeo = new THREE.BufferGeometry();
  const attr = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
  pGeo.setAttribute('position', attr(pool.positions, 3));
  pGeo.setAttribute('pcolor', attr(pool.colors, 3));
  pGeo.setAttribute('psize', attr(pool.sizes, 1));
  pGeo.setAttribute('palpha', attr(pool.alphas, 1));
  const pMat = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 1 } }, vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG,
    transparent: true, depthWrite: false,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  function updateParticles(dt) {
    pool.update(dt);
    pGeo.setDrawRange(0, pool.count);
    for (const n of ['position', 'pcolor', 'psize', 'palpha']) pGeo.getAttribute(n).needsUpdate = true;
  }

  // ---------- Flugzeug mit Figur ----------
  const plane = new THREE.Group();
  plane.rotation.order = 'YXZ'; // erst gieren, dann (in der Figur) rollen
  const figure = character.build(THREE);
  plane.add(figure);
  scene.add(plane);
  const tipL = new THREE.Vector3();
  const tipR = new THREE.Vector3();
  const lastTipL = new THREE.Vector3();
  const lastTipR = new THREE.Vector3();

  let lastObjects = null;
  let camX = 0;
  let lookX = 0;
  let shakeUntil = 0;
  let trailAcc = 0;
  let fov = V.fovBase;
  let reduced = !high; // ohne Wolken, Vögel und Kondensstreifen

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
     * p (Fortschritt der Pose 0…1), events (Ereignisse dieses Bildes aus advance) }.
     */
    update(state, { t, dt, pose = 'fly', p = 0, events = [] }) {
      if (state.objects !== lastObjects) {
        lastObjects = state.objects;
        rebuild(state);
      }
      updateRings(t);
      updateMills(t);
      updateAnimals(t);
      updateBirds(state, t, dt);

      plane.position.set(state.x, V.flyY, -state.z);
      plane.rotation.y = -state.steer * 0.25; // Nase in Kurvenrichtung
      animateCharacter(character, figure, pose, { roll: state.roll, steer: state.steer, t, p });
      // Blinken während der Unverwundbarkeit nach einem Crash
      plane.visible = state.phase === 'over' || state.invulnerableMs <= 0 || Math.floor(state.invulnerableMs / 120) % 2 === 0;
      planeShadow.position.set(state.x + 1.2, 0.05, -state.z - 1.2);

      for (const e of events) {
        if (e.type === 'ring') EFFECTS.ring(pool, e.obj.x, V.flyY, -e.obj.z);
        else if (e.type === 'level' && e.obj) {
          // Funkeln rund um den Zielring
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            EFFECTS.ring(pool, e.obj.x + Math.cos(a) * e.obj.r, V.flyY + Math.sin(a) * e.obj.r, -e.obj.z);
          }
        }
        else if (e.type === 'crash') {
          EFFECTS.crash(pool, state.x, V.flyY, -state.z, Math.random, -state.speed);
          shakeUntil = t + V.shakeMs / 1000;
        }
      }
      // Kondensstreifen an den Flügelspitzen
      if (!reduced && dt > 0 && state.phase === 'playing') {
        trailAcc += dt * 1000;
        if (trailAcc >= V.trailEveryMs) {
          trailAcc = 0;
          figure.updateWorldMatrix(true, false);
          figure.localToWorld(tipL.set(-1.8, -0.1, -0.2));
          figure.localToWorld(tipR.set(1.8, -0.1, -0.2));
          // Lücke seit dem letzten Bild füllen: durchgehender Streifen statt Punkte
          const gap = lastTipL.distanceTo(tipL);
          const steps = gap < 4 ? Math.max(1, Math.min(8, Math.ceil(gap / 0.2))) : 1; // ca. alle 20 cm
          for (let i = 1; i <= steps; i++) {
            const f = i / steps;
            EFFECTS.trail(pool, lastTipL.x + (tipL.x - lastTipL.x) * f, lastTipL.y + (tipL.y - lastTipL.y) * f, lastTipL.z + (tipL.z - lastTipL.z) * f);
            EFFECTS.trail(pool, lastTipR.x + (tipR.x - lastTipR.x) * f, lastTipR.y + (tipR.y - lastTipR.y) * f, lastTipR.z + (tipR.z - lastTipR.z) * f);
          }
          lastTipL.copy(tipL);
          lastTipR.copy(tipR);
        }
      }
      updateParticles(dt);

      // Kamera: Nachführung, Bildwinkel mit Tempo, leichte Neigung, Wackeln nach Crash
      const k = Math.min(1, dt * V.camLerp);
      camX += (state.x * V.camFollow - camX) * k;
      lookX += (state.x - lookX) * k;
      const fast = Math.min(1, Math.max(0, (state.speed - F.speedStart) / (F.speedMax - F.speedStart)));
      const target = V.fovBase + (V.fovFast - V.fovBase) * fast;
      if (Math.abs(target - fov) > 0.05) {
        fov = target;
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      const shake = t < shakeUntil ? ((shakeUntil - t) / (V.shakeMs / 1000)) * V.shakeAmp : 0;
      camera.position.set(camX + (Math.random() - 0.5) * shake, V.flyY + V.camUp + (Math.random() - 0.5) * shake, -state.z + V.camBack);
      camera.lookAt(lookX, V.flyY, -state.z - V.camLook);
      camera.rotateZ(-state.roll * 0.12);
      sky.position.copy(camera.position);
      pMat.uniforms.scale.value = V.height / (2 * Math.tan((fov * Math.PI) / 360));
    },

    render() {
      renderer.render(scene, camera);
    },

    /** Neue Welt (Neustart): Kamera ohne Nachlauf setzen, Partikel löschen. */
    reset() {
      lastObjects = null;
      camX = 0;
      lookX = 0;
      shakeUntil = 0;
      pool.clear();
    },

    /** Teure Effekte abschalten (automatische Qualitätsanpassung). */
    reduce() {
      reduced = true;
      for (const n of ['cloud', 'mist', 'bird']) if (kinds[n]) kinds[n].visible = false;
    },

    get reduced() {
      return reduced;
    },

    get animals() {
      return animals.length;
    },

    get particles() {
      return pool.count;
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
      mats.forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss(); // WebGL-Kontext sofort freigeben (Browser begrenzen ihre Zahl)
    },
  };
}
