// Spike #19: Prototyp Lauf-Spiel aus der Ego-Perspektive mit vorgebackenem Licht (Wegwerf-Code).
import * as THREE from 'three';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js';
import { actionOf } from '../../../js/input/keys.js';

const params = new URLSearchParams(location.search);
const LIVE = params.get('light') === 'live'; // Vergleich: Echtzeit-Licht statt Lightmaps
const AA = params.get('aa') !== '0';
// Optimierungsrunde: ?res=960 interne Breite (16:9), ?trees=lod ferne Tannen als Billboard (?near=10 m),
// ?far=95 Sichtweite (Nebel und Kamera)
const W = Math.max(480, Math.min(1920, parseInt(params.get('res'), 10) || 1280));
const H = Math.round((W * 9) / 16);
const LOD = params.get('trees') === 'lod';
const NEAR = parseFloat(params.get('near')) || 10;
const FAR = parseFloat(params.get('far')) || 95;
const LANE = 1.35; // Spurabstand (m)
const hud = document.getElementById('hud');
const t0 = performance.now();

// ---------------------------------------------------------------- Laden
const base = new URL('assets/', import.meta.url);
const [data, gltf, ...maps] = await Promise.all([
  fetch(new URL('strecke.json', base)).then((r) => r.json()),
  new GLTFLoader().loadAsync(new URL('strecke.glb', base).href),
  ...['boden', 'requisiten', 'tanne'].map((n) => new THREE.TextureLoader().loadAsync(new URL(`${n}.jpg`, base).href)),
]);
const loadMs = performance.now() - t0;
const bytes = performance.getEntriesByType('resource')
  .filter((e) => e.name.includes('/assets/'))
  .reduce((a, e) => a + (e.transferSize || e.encodedBodySize || 0), 0);

// ---------------------------------------------------------------- Renderer und Szene
const renderer = new THREE.WebGLRenderer({ antialias: AA, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
function fit() {
  const k = Math.min(innerWidth / W, innerHeight / H);
  renderer.domElement.style.width = `${W * k}px`;
  renderer.domElement.style.height = `${H * k}px`;
}
addEventListener('resize', fit);
fit();

const scene = new THREE.Scene();
const horizon = new THREE.Color(0xd6e6f2);
scene.background = horizon;
scene.fog = new THREE.Fog(horizon, Math.min(25, FAR * 0.3), FAR);
const camera = new THREE.PerspectiveCamera(68, W / H, 0.1, FAR + 20);

// Himmel: Verlauf (kostet einen Draw-Call)
// Radius innerhalb der Kamera-Sichtweite, sonst wird die Kugel angeschnitten
const sky = new THREE.Mesh(new THREE.SphereGeometry(FAR + 10, 16, 8), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color(0x3f8fd8) }, bottom: { value: horizon } },
  vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 p; void main(){ gl_FragColor = vec4(mix(bottom, top, pow(max(p.y, 0.0), 0.6)), 1.0); }',
}));
scene.add(sky);

// Lightmap-Material: Textur enthält Licht und Schatten; ausgeglichen wird die beim Backen verringerte Helligkeit
const gain = 1 / (data.bake ? data.bake.exposure : 1);
function baked(tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // glTF-UV
  tex.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(gain, gain, gain) });
}
const [mapGround, mapProps, mapTree] = maps;
let groundMat, propMat, treeMat;
if (LIVE) {
  // Vergleich: gleiche Geometrie, Licht in Echtzeit (Lambert, Sonne + Himmel), keine Schatten
  scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x8090a0, 1.4));
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.2);
  const d = data.sun;
  sun.position.set(-d[0], -d[2], d[1]).multiplyScalar(50);
  scene.add(sun);
  groundMat = new THREE.MeshLambertMaterial({ color: 0xf2f5fa });
  propMat = new THREE.MeshLambertMaterial({ color: 0x8a7060 });
  treeMat = new THREE.MeshLambertMaterial({ color: 0x2f6b3a, flatShading: true });
} else {
  groundMat = baked(mapGround);
  propMat = baked(mapProps);
  treeMat = baked(mapTree);
}

let treeGeo = null;
gltf.scene.traverse((o) => {
  if (!o.isMesh) return;
  if (o.name.startsWith('Boden')) o.material = groundMat;
  else if (o.name.startsWith('Requisiten')) o.material = propMat;
  else if (o.name.startsWith('Tanne')) treeGeo = o.geometry;
});
const tplTree = gltf.scene.getObjectByName('Tanne');
if (tplTree) tplTree.removeFromParent();
scene.add(gltf.scene);

// Tannen: InstancedMesh je 15-m-Streifen entlang der Strecke. Streifen hinter der Kamera oder außerhalb
// des Bildes verwirft three.js (Frustum-Culling), gezeichnet wird nur, was sichtbar ist.
// Positionen aus strecke.json (Blender: x, y, z → three: x, z, −y).
const BAND = 15;
const { amp: pAmp, len: pLen } = data.path;
const distToPath = (t) => Math.abs(t[0] - pAmp * Math.sin(t[1] / pLen));
function bandsOf(list) {
  const out = new Map();
  for (const t of list) {
    const k = Math.floor(t[1] / BAND);
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(t);
  }
  return out;
}
const nearTrees = LOD ? data.trees.filter((t) => distToPath(t) <= NEAR) : data.trees;
const farTrees = LOD ? data.trees.filter((t) => distToPath(t) > NEAR) : [];
const bands = bandsOf(nearTrees);
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);

// Billboard ferner Tannen: Bild der gebackenen Tanne beim Laden einmal in eine Textur rendern
// (ohne Aufhellung, damit nichts übersteuert), dann zwei gekreuzte Flächen = 4 statt ~500 Dreiecke.
if (farTrees.length) {
  treeGeo.computeBoundingBox();
  const bb = treeGeo.boundingBox;
  const tw = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), th = bb.max.y - bb.min.y;
  const rt = new THREE.WebGLRenderTarget(256, 512, { samples: AA ? 4 : 0 });
  const shot = new THREE.Scene();
  const keepColor = treeMat.color ? treeMat.color.clone() : null;
  if (keepColor) treeMat.color.setScalar(1);
  if (LIVE) shot.add(new THREE.HemisphereLight(0xcfe8ff, 0x8090a0, 1.4), new THREE.DirectionalLight(0xfff0d0, 2.2));
  shot.add(new THREE.Mesh(treeGeo, treeMat));
  const cam = new THREE.OrthographicCamera(-tw / 2, tw / 2, bb.max.y, bb.min.y, -50, 50);
  cam.position.set(0, 0, 10);
  cam.lookAt(0, 0, 0);
  const tm = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(shot, cam);
  renderer.setRenderTarget(null);
  renderer.toneMapping = tm;
  if (keepColor) treeMat.color.copy(keepColor);
  const quad = (rot) => new THREE.PlaneGeometry(tw, th).rotateY(rot).translate(0, bb.min.y + th / 2, 0);
  const cross = quad(0);
  const second = quad(Math.PI / 2);
  // zwei Ebenen in eine Geometrie zusammenführen
  const merged = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = cross.getAttribute(name), b = second.getAttribute(name);
    const arr = new Float32Array(a.array.length + b.array.length);
    arr.set(a.array);
    arr.set(b.array, a.array.length);
    merged.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  const ia = cross.index.array, ib = second.index.array, n = cross.getAttribute('position').count;
  merged.setIndex([...ia, ...Array.from(ib, (i) => i + n)]);
  const bbMat = new THREE.MeshBasicMaterial({
    map: rt.texture, alphaTest: 0.5, side: THREE.DoubleSide, color: keepColor || new THREE.Color(1, 1, 1),
  });
  for (const list of bandsOf(farTrees).values()) {
    const mesh = new THREE.InstancedMesh(merged, bbMat, list.length);
    list.forEach(([x, y, z, rz, s, sz], i) => {
      q.setFromAxisAngle(up, rz);
      mesh.setMatrixAt(i, m.compose(v.set(x, z, -y), q, sc.set(s, sz, s)));
    });
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}

for (const list of bands.values()) {
  const mesh = new THREE.InstancedMesh(treeGeo, treeMat, list.length);
  list.forEach(([x, y, z, rz, s, sz], i) => {
    q.setFromAxisAngle(up, rz);
    mesh.setMatrixAt(i, m.compose(v.set(x, z, -y), q, sc.set(s, sz, s)));
  });
  mesh.computeBoundingSphere(); // Kugel um alle Instanzen des Streifens
  scene.add(mesh);
}

// ---------------------------------------------------------------- Pfad und Spieler
const { amp, len } = data.path;
const pathX = (s) => amp * Math.sin(s / len);
const pathDX = (s) => (amp / len) * Math.cos(s / len);
function pathAt(s) {
  // Punkt auf dem Weg (three), Laufrichtung und Normale nach rechts
  const t = new THREE.Vector2(pathDX(s), 1).normalize(); // Blender: (dx, dy)
  return { x: pathX(s), z: -s, tx: t.x, tz: -t.y, nx: t.y, nz: t.x };
}
const END = data.speed * data.seconds; // Streckenlänge, danach von vorn

const player = { s: 0, lane: 0, laneX: 0, jumpT: -1, duckUntil: 0, lives: 3, invUntil: 0, hits: 0 };
const JUMP_S = 0.65, JUMP_H = 0.7;
const DUCK_S = 0.9, DUCK_Y = 0.6;

function act(a, now) {
  if (a === 'up' && player.jumpT < 0) player.jumpT = 0;
  else if (a === 'down') player.duckUntil = now + DUCK_S * 1000;
  else if (a === 'left') player.lane = Math.max(-1, player.lane - 1);
  else if (a === 'right') player.lane = Math.min(1, player.lane + 1);
  else if (a === 'ok' && player.lives <= 0) Object.assign(player, { s: 0, lives: 3, hits: 0, invUntil: 0 });
}
addEventListener('keydown', (e) => {
  const a = actionOf(e);
  if (!a) return;
  e.preventDefault();
  if (!e.repeat) act(a, performance.now());
});

// Hindernis-Prüfung: Baumstamm = drüber springen, Balken = ducken, Felsen = Spur −1 (links)
const passed = new Set();
function check(now, lift, duck) {
  for (const [i, o] of data.obstacles.entries()) {
    if (passed.has(i) || player.s < o.s) continue;
    passed.add(i);
    const ok = o.type === 'JUMP' ? lift > 0.3 : o.type === 'DUCK' ? duck : player.lane === -1;
    if (!ok && now > player.invUntil) {
      player.lives--;
      player.hits++;
      player.invUntil = now + 1500;
      const f = document.getElementById('flash');
      f.style.opacity = 0.45;
      setTimeout(() => { f.style.opacity = 0; }, 180);
    }
  }
}

// ---------------------------------------------------------------- Schleife
let last = performance.now();
let frames = 0, fpsT = last, fps = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (player.lives > 0) {
    player.s += data.speed * dt;
    if (player.s > END) {
      player.s = 0;
      passed.clear();
    }
  }
  if (player.jumpT >= 0) {
    player.jumpT += dt;
    if (player.jumpT > JUMP_S) player.jumpT = -1;
  }
  const lift = player.jumpT >= 0 ? JUMP_H * Math.sin((Math.PI * player.jumpT) / JUMP_S) : 0;
  const duck = now < player.duckUntil;
  player.laneX += (player.lane * LANE - player.laneX) * Math.min(1, dt * 10);
  check(now, lift, duck);

  const p = pathAt(player.s);
  const bob = player.lives > 0 && !duck && player.jumpT < 0 ? Math.abs(Math.sin(now / 1000 * Math.PI * 2.6)) * 0.04 : 0;
  const eye = (duck ? DUCK_Y : data.eye) + lift + bob;
  camera.position.set(p.x + p.nx * player.laneX, eye, p.z + p.nz * player.laneX);
  const a = pathAt(player.s + 7);
  camera.lookAt(a.x + a.nx * player.laneX * 0.6, eye * 0.82, a.z + a.nz * player.laneX * 0.6);
  sky.position.copy(camera.position);
  renderer.render(scene, camera);

  frames++;
  if (now - fpsT > 500) {
    fps = (frames * 1000) / (now - fpsT);
    frames = 0;
    fpsT = now;
    const info = renderer.info.render;
    hud.textContent =
      `${LIVE ? 'Echtzeit-Licht' : 'gebackenes Licht'}${AA ? '' : ' · ohne AA'} · ${W}×${H} · Sicht ${FAR} m` +
      `${LOD ? ` · ${farTrees.length} Billboards ab ${NEAR} m` : ''}\n` +
      `${fps.toFixed(0)} FPS · ${info.calls} Draw-Calls · ${(info.triangles / 1000).toFixed(0)}k Dreiecke\n` +
      `Laden ${(loadMs / 1000).toFixed(1)} s · ${(bytes / 1e6).toFixed(1)} MB · ${nearTrees.length} Tannen in ${bands.size} Streifen\n` +
      `Spur ${player.lane} · Treffer ${player.hits}`;
    document.getElementById('lives').textContent = '♥'.repeat(Math.max(0, player.lives)) || 'OK = nochmal';
  }
}
requestAnimationFrame(frame);
document.body.dataset.ready = '1';
