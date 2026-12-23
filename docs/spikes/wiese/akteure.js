// Figuren und Regie des Levels (Zeiten der Hindernisse: level.js). Jede Figur berechnet ihre Pose direkt aus der Zeit t.
import * as THREE from 'three';
import { clone as klone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as K from './strecke.js';
import { FLUSS_T, SPRUNG_AB } from './level.js';
import { baueKrabbenkoenig } from './krabbenkoenig.js';
import { baueHindernisse3 } from './hindernisse3.js';
import { baueDrache } from './drache.js';
import { holeTeile } from './welt.js';
import { erzeugePartikel } from './partikel.js';

const { S, zeitBei, ort, smooth, clamp, mix } = K;
const PI = Math.PI;

// ---------------------------------------------------------------- Drehbuch (Zeiten der Kamera in s)
const GASSE = 1.45; // so weit neben der Wegmitte läuft man am Hindernis vorbei
const SPRUNG_S = 0.86, SPRUNG_H = 1.35;
const PAL = ['#ff3b5c', '#ffb800', '#2fc6ff', '#7be04a', '#b25cff', '#ff7ad1'];

const sprung = (t, liste) => { for (const tj of liste) { const u = (t - tj) / SPRUNG_S + 0.5; if (u > 0 && u < 1) return 4 * u * (1 - u); } return 0; };
// ---------------------------------------------------------------- Figuren
const figurMat = (rauh = 0.42) => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rauh, metalness: 0 });
  m.onBeforeCompile = (sh) => { // heller Lichtsaum an den Kanten
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float r = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        totalEmissiveRadiance += (diffuseColor.rgb * 0.55 + vec3(0.10, 0.14, 0.18)) * pow(r, 3.0) * 0.75; }`);
  };
  return m;
};
const MAT = figurMat(), MATT = figurMat(0.7);

// Fasst die Teil-Meshes je Körperteil zusammen (Materialfarbe → Eckenfarbe): weniger Draw-Calls, beliebige Farbvarianten
function vorlage(gltf, farben, mat = MAT) {
  const wurzel = klone(gltf.scene), gruppen = new Map();
  wurzel.traverse((o) => { if (o.isMesh) { const p = o.parent; if (!gruppen.has(p)) gruppen.set(p, []); gruppen.get(p).push(o); } });
  const c = new THREE.Color();
  for (const [eltern, ms] of gruppen) for (const skel of new Set(ms.map((m) => m.skeleton))) {
    const teil = ms.filter((m) => m.skeleton === skel);
    const geos = teil.map((m) => {
      const g = new THREE.BufferGeometry(), n = m.geometry.attributes.position.count;
      for (const a of ['position', 'normal', 'skinIndex', 'skinWeight']) if (m.geometry.attributes[a]) g.setAttribute(a, m.geometry.attributes[a]);
      g.setIndex(m.geometry.index);
      const name = m.material.name;
      if (farben[name]) c.set(farben[name]); else c.copy(m.material.color).multiplyScalar(1.5);
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    });
    const erst = teil[0];
    erst.geometry = mergeGeometries(geos);
    erst.material = mat;
    erst.castShadow = erst.receiveShadow = true;
    erst.frustumCulled = false;
    for (const m of teil.slice(1)) eltern.remove(m);
  }
  return { wurzel, clips: gltf.animations };
}

class Figur {
  constructor(v, scene, groesse) {
    this.o = new THREE.Group();
    this.k = klone(v.wurzel);
    this.k.scale.multiplyScalar(groesse);
    this.o.add(this.k);
    this.o.visible = false;
    scene.add(this.o);
    this.mixer = new THREE.AnimationMixer(this.k);
    this.a = {};
    for (const c of v.clips) {
      const n = c.name.split('|').pop(), a = this.mixer.clipAction(c);
      if (this.a[n]) continue;
      a.play();
      a.weight = 0;
      a.enabled = false;
      this.a[n] = a;
    }
  }
  // posen: { Name: [Gewicht, Zeit, einmalig?] }
  pose(posen) {
    for (const [n, a] of Object.entries(this.a)) {
      const p = posen[n], w = p ? p[0] : 0;
      a.enabled = w > 0.001;
      a.weight = w;
      a.setEffectiveWeight(w);
      if (!a.enabled) continue;
      const d = a.getClip().duration;
      a.time = p[2] ? clamp(p[1], 0, d - 0.001) : ((p[1] % d) + d) % d;
    }
    this.mixer.update(0);
  }
  sicht(an) { this.o.visible = an; return an; }
  stelle(d, s, y = 0, rot = 0) { ort(this.o.position, d, s, y); this.o.rotation.set(0, rot, 0); }
}
const richtung = (dd, ds) => Math.atan2(dd, -ds); // Laufrichtung in (d, s) → rotation.y

// ---------------------------------------------------------------- Gebaute Requisiten
const lack = (f, r = 0.4, extra = {}) => new THREE.MeshStandardMaterial({ color: f, roughness: r, ...extra });
const schatten = (o) => { o.traverse((x) => { if (x.isMesh) x.castShadow = x.receiveShadow = true; }); return o; };

function jahresringe() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f0c88a'; g.fillRect(0, 0, 256, 256);
  for (let r = 118; r > 4; r -= 13) { g.strokeStyle = r % 2 ? '#c98d4c' : '#d9a160'; g.lineWidth = 4; g.beginPath(); g.ellipse(128, 128, r, r * 0.96, r, 0, 7); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function baumstamm(rinde, laenge, r) {
  const gr = new THREE.Group(), g = new THREE.CylinderGeometry(r, r * 1.08, laenge, 40, 24, true), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const w = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.045 * Math.sin(w * 5 + p.getY(i)) + 0.03 * Math.sin(w * 3 - p.getY(i) * 1.7);
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
    uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * laenge * 0.35);
  }
  g.computeVertexNormals();
  gr.add(new THREE.Mesh(g, rinde));
  const holz = new THREE.MeshStandardMaterial({ map: jahresringe(), roughness: 0.8 });
  for (const e of [-1, 1]) {
    const rr = r * (e < 0 ? 1.08 : 1);
    const deckel = new THREE.Mesh(new THREE.CircleGeometry(rr * 0.98, 40).rotateX((-e * PI) / 2), holz);
    deckel.position.y = (e * laenge) / 2;
    const wulst = new THREE.Mesh(new THREE.TorusGeometry(rr * 0.98, 0.07, 12, 40).rotateX(PI / 2), rinde);
    wulst.position.y = (e * laenge) / 2;
    gr.add(deckel, wulst);
  }
  gr.children.forEach((c) => c.geometry.rotateZ(PI / 2) && c.position.set(-c.position.y, 0, 0));
  return schatten(gr);
}

// Aufblasbarer Torbogen mit Streifen und Schrift
function torbogen(text, f1, f2) {
  const gr = new THREE.Group(), g = new THREE.TorusGeometry(4.1, 0.62, 28, 112, PI), col = [], c = new THREE.Color(), uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    c.set(Math.floor(uv.getX(i) * 14 + 0.001) % 2 ? f1 : f2);
    col.push(c.r, c.g, c.b);
    const w = uv.getX(i) * PI, k = 0.07 * Math.abs(Math.sin(uv.getX(i) * PI * 14)), mx = Math.cos(w) * 4.1, my = Math.sin(w) * 4.1;
    p.setXYZ(i, p.getX(i) + (p.getX(i) - mx) * k, p.getY(i) + (p.getY(i) - my) * k, p.getZ(i) * (1 + k));
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const bogen = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }));
  bogen.position.y = 0.6;
  bogen.scale.y = 1.12;
  gr.add(bogen);
  for (const x of [-4.1, 4.1]) {
    const fuss = new THREE.Mesh(new RoundedBoxGeometry(1.7, 1.3, 1.7, 6, 0.4), lack(f1, 0.4));
    fuss.position.set(x, 0.35, 0);
    gr.add(fuss);
  }
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 256;
  const x = cv.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 1024, 256);
  x.font = '900 200px "Arial Rounded MT Bold", ui-rounded, system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 26; x.lineJoin = 'round'; x.strokeStyle = f1; x.strokeText(text, 512, 140); x.fillStyle = '#ffd42e'; x.fillText(text, 512, 140);
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 8;
  const schild = new THREE.Mesh(new RoundedBoxGeometry(4.6, 1.25, 0.4, 6, 0.18), lack('#ffffff', 0.4));
  const schrift = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.05), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.5 }));
  schild.position.set(0, 5.35, 0.45);
  schrift.position.set(0, 5.35, 0.66);
  gr.add(schild, schrift);
  return schatten(gr);
}

// Wimpelkette zwischen zwei Punkten
function wimpel(a, b, n = 14) {
  const gr = new THREE.Group(), kurve = new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, -1.3, 0)), b);
  gr.add(new THREE.Mesh(new THREE.TubeGeometry(kurve, 40, 0.03, 6), lack('#ffffff', 0.6)));
  const form = new THREE.Shape([new THREE.Vector2(-0.24, 0), new THREE.Vector2(0.24, 0), new THREE.Vector2(0, -0.55)]);
  const g = new THREE.ExtrudeGeometry(form, { depth: 0.02, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.02, bevelSegments: 2 });
  const w = Math.atan2(-(b.z - a.z), b.x - a.x);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(g, lack(PAL[i % PAL.length], 0.5));
    kurve.getPoint((i + 0.5) / n, m.position);
    m.rotation.y = w;
    m.userData.ph = i;
    gr.add(m);
  }
  return schatten(gr);
}

// Staub und Rauch: weiche Ränder statt fester Kugeln
function staubMat() {
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, emissive: '#ffffff', emissiveIntensity: 0.3 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      { float r = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0); diffuseColor.a = smoothstep(0.0, 0.95, r) * 0.8; }
      #include <opaque_fragment>`);
  };
  return m;
}

// Große Augen für den T-Rex (das Modell hat keine): sitzen seitlich oben am Kopf und hängen am Kopfknochen.
// Lage relativ zur Kopf-Geometrie in der Bindepose, damit die Maßeinheit des Modells keine Rolle spielt.
function trexAugen(fig) {
  let netz = null, ki = -1;
  const kasten = new THREE.Box3(), p = new THREE.Vector3();
  fig.k.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    netz = o;
    ki = o.skeleton.bones.findIndex((b) => b.name === 'Head');
    const { position: q, color: f, skinIndex: si, skinWeight: sw } = o.geometry.attributes;
    for (let i = 0; i < q.count; i++) if (f.getY(i) > f.getX(i) * 3 && si.getX(i) === ki && sw.getX(i) > 0.5) kasten.expandByPoint(p.fromBufferAttribute(q, i));
  });
  const g = kasten.getSize(new THREE.Vector3()), e = g.x / 3.14; // Einheit des Modells
  for (const seite of [-1, 1]) {
    const auge = new THREE.Group();
    const kugel = (r, f, rauh, seg = 32) => new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg / 2), lack(f, rauh));
    const weiss = kugel(0.66, '#ffffff', 0.2), iris = kugel(0.43, '#ffb300', 0.25), pupille = kugel(0.31, '#120c18', 0.08), glanz = kugel(0.11, '#ffffff', 0.1, 16);
    const r = new THREE.Vector3(seite * 0.5, 0.05, 0.86).normalize();
    iris.position.copy(r).multiplyScalar(0.31);
    pupille.position.copy(r).multiplyScalar(0.47);
    glanz.position.copy(r).multiplyScalar(0.74).add(new THREE.Vector3(-0.1, 0.17, 0));
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.74, 32, 16, 0, 2 * PI, 0, 1.12), lack('#19b86a', 0.5, { side: THREE.DoubleSide }));
    lid.rotation.set(0.2, 0, seite * 0.42);
    auge.add(weiss, iris, pupille, glanz, lid);
    schatten(auge);
    p.set((kasten.min.x + kasten.max.x) / 2 + seite * 0.98 * e, kasten.min.y + g.y * 0.92, kasten.min.z + g.z * 0.5);
    auge.matrix.compose(p, new THREE.Quaternion(), new THREE.Vector3(e, e, e)).premultiply(netz.bindMatrix).premultiply(netz.skeleton.boneInverses[ki]);
    auge.matrixAutoUpdate = false;
    netz.skeleton.bones[ki].add(auge);
  }
}

export function baueAkteure({ scene, natur, req, figuren: F, level }) {
  const { HINDERNISSE, SPRUENGE, DUCKEN, HERDEN, KANONEN, PILZWALD } = level;
  const E = K.DAUER - 30; // Verschiebung des Finales
  const TREX_T = level.TREX_T ?? 1e3, sTrex = level.TREX_T ? S(TREX_T) : -1e3; // ohne T-Rex: nie
  const SEITEN = HINDERNISSE.filter((h) => h.was === 'links' || h.was === 'rechts').map((h) => ({ ...h, r: h.was === 'links' ? -1 : 1, halt: h.halt ?? 0.25 }));
  const geduckt = (t) => Math.max(0, ...DUCKEN.map(([a, b]) => smooth(a, a + 0.3, t) * (1 - smooth(b - 0.05, b + 0.3, t))));
  const liegend = (t) => Math.max(0, ...level.LIEGEN.map(([a, b]) => smooth(a - 0.7, a, t) * (1 - smooth(b, b + 0.7, t))));
  const spur = (t) => SEITEN.reduce((d, h) => d + h.r * GASSE * smooth(h.t - 0.9, h.t - 0.35, t) * (1 - smooth(h.t + h.halt, h.t + h.halt + 0.6, t)), 0);
  const rnd = K.zufall(2024), v = new THREE.Vector3(), v2 = new THREE.Vector3();
  const szenen = []; // Funktionen (t, s) je Bild
  const klaenge = [];
  // Objekte je Hindernis (nach Zeit), damit ein getroffenes wegfliegen kann
  const teile = new Map();
  const merke = (t, ab) => teile.set(t, [...(teile.get(t) || []), ...scene.children.slice(ab).filter((o) => !o.userData.fest)]);

  // Metall und Gold der Requisiten
  const reqGeo = (n) => { let r = []; req.getObjectByName(n).traverse((o) => { if (o.isMesh) r.push(o); }); return r; };
  const FARBE = { Gold: ['#ffc21a', 0.22, 0.55], Gold_Dark: ['#f08c00', 0.3, 0.5], Wood: ['#b5672b', 0.6, 0], Wood_Light: ['#e8a050', 0.6, 0], Metal: ['#5b6478', 0.35, 0.3], DarkMetal: ['#3a4256', 0.35, 0.3], White: ['#ffffff', 0.5, 0], Tower: ['#f3d9b1', 0.75, 0], Tower_Dark: ['#ff7a52', 0.6, 0], Flag: ['#ff2f4f', 0.5, 0], Black: ['#4353a8', 0.28, 0.1], Blue: ['#2aa5ff', 0.4, 0], Blue_Dark: ['#1277e0', 0.4, 0], Red: ['#ff3b4a', 0.35, 0] };
  const reqMat = {};
  const macheMat = (m) => { const n = m.name.replace(/\.?\d+$/, ''); return (reqMat[n] ??= new THREE.MeshStandardMaterial({ name: n, color: (FARBE[n] || ['#ffffff'])[0], roughness: (FARBE[n] || [0, 0.5])[1], metalness: (FARBE[n] || [0, 0, 0])[2] })); };
  const requisit = (n, gr = 1) => {
    const o = new THREE.Group();
    for (const m of reqGeo(n)) { const x = new THREE.Mesh(m.geometry, macheMat(m.material)); o.add(x); }
    o.scale.setScalar(gr);
    return schatten(o);
  };
  const einfarbig = (n) => { const g = reqGeo(n).map((m) => { const q = new THREE.BufferGeometry(); for (const a of ['position', 'normal']) q.setAttribute(a, m.geometry.attributes[a]); q.setIndex(m.geometry.index); return q; }); return mergeGeometries(g); };

  const partikel = erzeugePartikel(scene, {
    staub: { geo: new THREE.IcosahedronGeometry(1, 3), mat: staubMat() },
    tropfen: { geo: new THREE.IcosahedronGeometry(1, 2), mat: new THREE.MeshStandardMaterial({ roughness: 0.1, emissive: '#7fd8ff', emissiveIntensity: 0.25 }) },
    konfetti: { geo: new THREE.PlaneGeometry(1, 0.6), mat: new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.5 }) },
    blatt: { geo: new THREE.CircleGeometry(0.6, 6).scale(1, 0.55, 1), mat: new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }) },
    stern: { geo: einfarbig('Star'), mat: new THREE.MeshStandardMaterial({ roughness: 0.3, emissive: '#ffb300', emissiveIntensity: 0.55 }) },
    funke: { geo: new THREE.IcosahedronGeometry(1, 1), mat: new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }) },
  });
  const staubBei = (t, d, s, n = 8, gr = 0.35, farben = ['#fff3dd', '#f3dcb4']) => partikel.stoss('staub', t, ort(v, d, s, 0.15), { n, v: [2.6, 0.6, 2.2], g: 1.2, leben: 0.7, gr, farben, streu: 0.35 });

  // ------------------------------------------------ Start: Bogen, Wimpel, Konfetti
  const start = torbogen('START', '#ff3b5c', '#ffffff');
  ort(start.position, 0, 13, 0);
  const zielbogen = torbogen('ZIEL!', '#7a3cff', '#ffd42e');
  ort(zielbogen.position, 0, S(27.0 + E), 0);
  scene.add(start, zielbogen);
  const ketten = [];
  for (const s of [5, 9, K.ENDE - 5, K.ENDE + 1, K.ENDE + 6]) {
    const a = ort(new THREE.Vector3(), -4.6, s, 0), b = ort(new THREE.Vector3(), 4.6, s, 0);
    const oben = Math.max(a.y, b.y) + 4.9;
    for (const p of [a, b]) {
      const h = oben - p.y + 0.6, mast = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, h, 6, 14), lack('#ffffff', 0.5)), knauf = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 16), lack('#ffd42e', 0.25));
      mast.position.set(p.x, p.y + h / 2 - 0.3, p.z);
      knauf.position.set(p.x, oben + 0.35, p.z);
      scene.add(schatten(mast), schatten(knauf));
      p.y = oben;
    }
    const w = wimpel(a, b);
    scene.add(w);
    ketten.push(w);
  }
  szenen.push((t) => { for (const w of ketten) for (const m of w.children) if (m.userData.ph !== undefined) m.rotation.x = Math.sin(t * 4 + m.userData.ph * 0.8) * 0.35; });
  for (const seite of [-1, 1]) {
    partikel.stoss('konfetti', 1.2, ort(v, seite * 3.4, 12, 0.6), { n: 110, v: [3.5, 7, 13], g: 5, leben: 2.6, gr: 0.17, farben: PAL, brems: 0.9, drift: [-seite * 3, 0, 1] });
    partikel.stoss('konfetti', 3.0, ort(v, seite * 4, 24, 0.6), { n: 60, v: [3, 7, 12], g: 5, leben: 2.2, gr: 0.16, farben: PAL, brems: 0.9, drift: [-seite * 2, 0, 0] });
  }

  // ------------------------------------------------ Bienenschwarm
  const bieneV = vorlage(F.biene, { Main: '#ffc81f', Main_2: '#3a2413', Eyes: '#15100c', Wings: '#c9f4ff', Tongue: '#ff6f91', Teeth: '#ffffff' });
  const schwaerme = level.BIENEN.flatMap(([t, n, dt]) => Array.from({ length: n }, (_, i) => t + i * dt));
  for (let i = 0; i < schwaerme.length; i++) {
    const b = new Figur(bieneV, scene, 0.3 + rnd() * 0.12), ph = rnd() * 6, tM = schwaerme[i], seite = i % 2 ? 1 : -1, ho = 1.9 + rnd() * 1.6, vor = 7 + rnd() * 7;
    const bahn = (t, ziel) => { const u = t - tM; ort(ziel, 0, S(t) + vor + Math.sin(u * 1.3 + ph) * 2.5, 0); ziel.x += seite * (u * 5.2 + Math.sin(u * 2.4 + ph) * 1.4); ziel.y += ho + 0.55 * Math.sin(u * 3.7 + ph) + 0.07 * u * u * 3; return ziel; };
    szenen.push((t) => {
      if (!b.sicht(Math.abs(t - tM) < 3.6)) return;
      bahn(t, b.o.position);
      bahn(t + 0.06, v2).sub(b.o.position);
      b.o.rotation.set(0, Math.atan2(v2.x, v2.z) * 0.75, -v2.x * 0.6, 'YXZ');
      b.pose({ Flying: [1, t * 2.4 + ph] });
    });
  }

  // ------------------------------------------------ Sprung 1: Baumstamm
  const rinde = holeTeile(natur, 'CommonTree_1').find((x) => /^Bark/.test(x.mat.name)).mat.clone();
  rinde.color.setRGB(1.9, 1.5, 1.25);
  rinde.vertexColors = false;
  rinde.map = rinde.map.clone(); rinde.map.wrapS = rinde.map.wrapT = THREE.RepeatWrapping;
  if (rinde.normalMap) { rinde.normalMap = rinde.normalMap.clone(); rinde.normalMap.wrapS = rinde.normalMap.wrapT = THREE.RepeatWrapping; }
  const deko = (gruppe, name, x, y, z, gr, rot = 0) => { for (const { geo, mat } of holeTeile(natur, name)) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.setScalar(gr); m.rotation.y = rot; m.castShadow = true; gruppe.add(m); } };
  for (const { t: tS } of HINDERNISSE.filter((h) => h.art === 'stamm')) {
  const stamm = new THREE.Group(), ab = scene.children.length;
  stamm.add(baumstamm(rinde, 7.4, 0.5));
  deko(stamm, 'Mushroom_RedCap', -2.8, 0.4, 0.1, 0.5); deko(stamm, 'Mushroom_RedCap', 2.6, 0.42, -0.1, 0.42, 2); deko(stamm, 'Clover_1', 3.2, 0.42, 0.1, 0.4); deko(stamm, 'Fern_1', -3.4, -0.4, 0.8, 0.6);
  ort(stamm.position, 0, S(tS), 0.42);
  stamm.rotation.y = 0.07;
  scene.add(stamm);
  merke(tS, ab);
  }

  // ------------------------------------------------ Krabben: tanzen quer über den Weg
  const krabbeV = [['#ff4a2e', '#c42a14'], ['#ff8a1f', '#d1600a'], ['#ff5a8c', '#c92f63']].map(([a, b]) => vorlage(F.krabbe, { Main: a, Main_Dark: b, Black: '#1a1016', White: '#ffffff' }));
  for (let i = 0; i < 11; i++) {
    const k = new Figur(krabbeV[i % 3], scene, 0.42 + rnd() * 0.16), sK = S(8.25) - 2.7 + (i % 4) * 1.4 + rnd(), seite = i % 2 ? 1 : -1, tM = 5.7 + rnd() * 0.8, ph = rnd() * 3;
    szenen.push((t) => {
      if (!k.sicht(t > 3.1 && t < 9.6)) return;
      let d = clamp((t - tM) * 3.1, -7.5, 99) * seite;
      const huepf = Math.abs(d) < 5 ? Math.abs(Math.sin(t * 7 + ph)) * 0.35 : 0;
      if (Math.abs(d) > 3.7 && t > tM) d = Math.sign(d) * Math.min(Math.abs(d), 3.9 + (i % 3) * 0.7);
      k.stelle(d, sK, huepf, -seite * 0.25);
      const steht = t > tM + 1.3 || Math.abs(d) >= 7.4 ? 1 : 0;
      k.pose({ Walk: [1 - steht, t * 2.6 + ph], Dance: [steht, t * 1.3 + ph] });
    });
  }

  // ------------------------------------------------ Ducken 1: Ast über dem Weg, Stachelkugeln schwingen daneben
  for (const { t: tB } of HINDERNISSE.filter((h) => h.art === 'balken')) {
  const ast = new THREE.Group();
  const quer = baumstamm(rinde, 9.6, 0.42);
  quer.position.y = 1.95;
  quer.rotation.z = 0.045;
  ast.add(quer);
  for (const x of [-4.1, 4.1]) { const p = baumstamm(rinde, 3.4, 0.5); p.rotation.z = PI / 2 + x * 0.02; p.position.set(x, 0.75, 0); ast.add(p); }
  for (let i = 0; i < 9; i++) deko(ast, i % 3 === 0 ? 'Bush_Common_Flowers' : 'Clover_1', -3.9 + i * 0.98, 2.2 + 0.045 * (i - 4), (i % 2) * 0.3 - 0.15, i % 3 === 0 ? 0.38 : 0.45, i);
  ort(ast.position, 0, S(tB), 0);
  scene.add(ast);
  }

  // ------------------------------------------------ Monster: hüpfen im Weg (ausweichen) und jubeln am Rand
  const MF = [['#35c82f', '#17871b'], ['#a04bff', '#6a22c4'], ['#ff8c1a', '#c75c00'], ['#19c3c9', '#0b7f8c'], ['#ff5fa8', '#c92f77']];
  const monsterV = MF.map(([a, b]) => vorlage(F.monster, { Main: a, Main_Dark: b, Eyes: '#121018', Horns: '#ffe6ae', Teeth: '#ffffff', Tongue: '#ff5a6e' }));
  const huepfer = (f, dF, sF, von, bis, takt, ph, hoch, dreh, tanz) => szenen.push((t) => {
    if (!f.sicht(t > von && t < bis)) return;
    const u = ((t * takt + ph) % 1 + 1) % 1, luft = u < 0.62 ? 4 * (u / 0.62) * (1 - u / 0.62) : 0;
    f.stelle(dF(t), sF(t), luft * hoch, dreh(t));
    const quetsch = u >= 0.62 ? Math.sin(((u - 0.62) / 0.38) * PI) : 0;
    f.k.scale.set(f.g * (1 + 0.22 * quetsch), f.g * (1 - 0.28 * quetsch + 0.1 * luft), f.g * (1 + 0.22 * quetsch));
    f.pose(tanz ? { Dance: [1, t * 1.2 + ph] } : { Jump: [luft > 0 ? 0.5 : 0, 0.4, true], Idle: [luft > 0 ? 0.5 : 1, t] });
  });
  const neuesMonster = (i, g) => { const f = new Figur(monsterV[i % 5], scene, g); f.g = f.k.scale.x; return f; };
  for (const h of SEITEN.filter((x) => x.monster)) {
    const sM = S(h.t) + 1.9, dM = (i) => -h.r * (0.55 + (i % 2) * 1.35);
    for (let i = 0; i < 4; i++) {
      huepfer(neuesMonster(i, 0.72 + 0.1 * (i % 2)), () => dM(i), () => sM + i * 1.9, h.t - 6, h.t + 1.9, 1.25, i * 0.27, 1.0, () => 0.1, false);
      for (let t = h.t - 3; t < h.t + 0.8; t += 0.8) staubBei(t - i * 0.27 * 0.8 + 0.5, dM(i), sM + i * 1.9, 4, 0.2);
    }
  }
  // Publikum am Wegrand über die ganze Strecke
  const publikum = Math.round(K.ENDE / 6);
  for (let i = 0; i < publikum; i++) {
    const s = 8 + (i * (K.ENDE - 6)) / publikum + rnd() * 3, seite = i % 2 ? 1 : -1, d = seite * (4.6 + rnd() * 2.6);
    if (Math.abs(s - K.FLUSS) < 13 || HERDEN.some(([t]) => s > S(t) - 14 && s < S(t) + 11) || (Math.abs(s - sTrex) < 12 && seite > 0)
      || HINDERNISSE.some((h) => ['balken', 'schlauch', 'tunnel', 'walze', 'blume'].includes(h.art) && Math.abs(s - S(h.t)) < (h.art === 'tunnel' ? 7 : 2))
      || (level.DRACHE && s > S(level.DRACHE.von) && s < S(level.DRACHE.bis)) || KANONEN.some((t) => Math.abs(s - S(t)) < 9)) continue;
    const g = 0.45 + rnd() * 0.4, tN = zeitBei(s);
    huepfer(neuesMonster(i, g), () => d, () => s, tN - 7, tN + 0.6, 1.4 + rnd() * 0.5, rnd(), 0.5 + rnd() * 0.5, () => -seite * 0.75, i % 3 === 0);
  }

  // ------------------------------------------------ Ausweichen: aufgeblasene Wände mit Pfeil, Stachelkugeln
  // Das Hindernis füllt den Weg von der einen Kante bis knapp über die Mitte; frei bleibt nur die andere Seite.
  const pfeilForm = new THREE.Shape([[-0.75, 0.2], [0.08, 0.2], [0.08, 0.56], [0.8, 0], [0.08, -0.56], [0.08, -0.2], [-0.75, -0.2]].map((p) => new THREE.Vector2(...p)));
  const pfeilGeo = new THREE.ExtrudeGeometry(pfeilForm, { depth: 0.12, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.08, bevelSegments: 6 });
  const pfeilMat = lack('#ffd42e', 0.28, { emissive: '#ff9d00', emissiveIntensity: 0.35 });
  const wand = (tM, seite, f1, f2) => {
    const gr = new THREE.Group(), s = S(tM), B = 2.9;
    for (let reihe = 0; reihe < 3; reihe++) for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new RoundedBoxGeometry(B / 3 + 0.05, 0.74, 0.85, 8, 0.27), lack((reihe + i) % 2 ? f1 : f2, 0.32));
      m.position.set((i - 1) * (B / 3), 0.36 + reihe * 0.69, 0);
      gr.add(m);
    }
    const pfeil = new THREE.Mesh(pfeilGeo, pfeilMat);
    pfeil.position.set(0, 1.12, 0.5);
    gr.add(pfeil);
    ort(gr.position, seite * (B / 2 - 0.15), s, 0);
    gr.rotation.y = K.blick(s) - PI;
    scene.add(schatten(gr));
    szenen.push((t) => {
      if (!(gr.visible = t > tM - 9 && t < tM + 0.4)) return;
      const puls = Math.sin(t * 7);
      pfeil.position.x = -seite * (0.05 + 0.13 * puls);
      pfeil.scale.set(-seite * (1.15 + 0.08 * puls), 1.15 + 0.08 * puls, 1);
      gr.scale.set(1 + 0.012 * Math.sin(t * 5), 1 + 0.025 * Math.sin(t * 5 + 1), 1); // atmet wie eine Hüpfburg
    });
  };
  // Sprungpfeil: wird grün und größer, sobald ein Sprung zählt
  const pfeilJetzt = lack('#4dff5e', 0.28, { emissive: '#12d43a', emissiveIntensity: 0.7 });
  const jetzt = (p, t, tM, gr = 1) => {
    const an = t > tM - SPRUNG_AB;
    p.material = an ? pfeilJetzt : pfeilMat;
    p.scale.setScalar(gr * (an ? 1.35 + 0.12 * Math.sin(t * 16) : 1));
  };
  // Pfeil nach oben (Springen) oder unten (Ducken)
  const hinweis = (tM, d, y, auf, ab = 7, vorn = 0.55) => {
    const p = new THREE.Mesh(pfeilGeo, pfeilMat), s = S(tM) - vorn;
    scene.add(schatten(p));
    szenen.push((t) => {
      if (!(p.visible = t > tM - ab && t < tM + 0.3)) return;
      ort(p.position, d, s, y + auf * 0.1 * Math.sin(t * 7));
      p.rotation.set(0, 0, (auf * PI) / 2);
      if (auf > 0) jetzt(p, t, tM);
    });
  };
  const seitlich = (h, ab = 7) => { // Pfeil schwebt über Pilzen und Kugeln
    const p = new THREE.Mesh(pfeilGeo, pfeilMat);
    scene.add(schatten(p));
    szenen.push((t) => {
      if (!(p.visible = t > h.t - ab && t < h.t)) return;
      const puls = Math.sin(t * 7);
      ort(p.position, h.r * (-1.25 + 0.13 * puls), S(h.t) - (h.vorn ?? 0.3), h.art === 'pilze' ? 3.05 : 2.55);
      p.scale.set(h.r * (1.15 + 0.08 * puls), 1.15 + 0.08 * puls, 1);
    });
  };
  const reihe = (n, b, h, tiefe, f, y) => { // Reihe aufgeblasener Klötze quer über den Weg
    const gr = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new RoundedBoxGeometry(b + 0.05, h, tiefe, 8, 0.27), lack(i % 2 ? '#ffffff' : f, 0.32));
      m.position.set((i - (n - 1) / 2) * b, y, 0);
      gr.add(m);
    }
    return gr;
  };
  // Riesenpilz: Stiel und Hut aus einem Guss, Punkte als flache Kugeln
  const PILZE = ['#ff3b4a', '#8a3cff', '#00b8c4', '#ff8a1f', '#ff4f97'].map((f) => {
    const teile = [], c = new THREE.Color();
    const dazu = (g, farbe) => { const n = g.attributes.position.count, col = new Float32Array(n * 3); c.set(farbe); for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); teile.push(g); };
    const dreh = (p) => new THREE.LatheGeometry(new THREE.SplineCurve(p.map((q) => new THREE.Vector2(...q))).getPoints(28), 40);
    dazu(dreh([[0.2, -0.05], [0.19, 0.12], [0.13, 0.35], [0.14, 0.62]]), '#fff1d6');
    dazu(dreh([[0.1, 0.6], [0.36, 0.55], [0.47, 0.55]]), '#ffd9b0');
    dazu(dreh([[0.47, 0.55], [0.5, 0.62], [0.42, 0.82], [0.24, 0.96], [0.001, 1.0]]), f);
    for (const [w, h, r] of [[0, 0.93, 0.1], [0.4, 0.74, 0.085], [1.65, 0.76, 0.1], [2.9, 0.73, 0.085], [4.15, 0.76, 0.1], [5.4, 0.73, 0.08]]) {
      const ra = h > 0.9 ? 0.2 : 0.455, n = new THREE.Vector3(Math.sin(w) * ra * 1.2, h - 0.5, Math.cos(w) * ra * 1.2).normalize();
      const g = new THREE.SphereGeometry(r, 20, 12).scale(1, 1, 0.35).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n));
      dazu(g.translate(Math.sin(w) * ra, h, Math.cos(w) * ra), '#ffffff');
    }
    return mergeGeometries(teile);
  });
  const pilzMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, side: THREE.DoubleSide });
  const pilz = (i, d, s, hoehe, breite = 1) => { // wippt sanft, federt beim Vorbeilaufen
    const m = new THREE.Mesh(PILZE[i % PILZE.length], pilzMat), ph = rnd() * 6, tN = zeitBei(s);
    ort(m.position, d, s, -0.05);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    szenen.push((t, sK) => {
      if (!(m.visible = s > sK - 8 && s < sK + 95)) return;
      const f = 0.025 * Math.sin(t * 3 + ph) + 0.09 * Math.exp(-(((t - tN + 0.5) / 0.6) ** 2)) * Math.sin(t * 11);
      m.scale.set(hoehe * breite * (1 - f), hoehe * (1 + f), hoehe * breite * (1 - f));
      m.rotation.set(0.03 * Math.sin(t * 1.7 + ph), ph, 0.03 * Math.cos(t * 1.4 + ph));
    });
  };
  const stachelBox = new THREE.Box3().setFromObject(requisit('SpikyBall', 1)), stachelH = stachelBox.max.y - stachelBox.min.y, stachelMitte = (stachelBox.max.y + stachelBox.min.y) / 2;
  const stachelkugel = (r) => {
    const kern = new THREE.Group(), kugel = requisit('SpikyBall', 1);
    kugel.position.y = -stachelMitte;
    kern.add(kugel);
    kern.scale.setScalar((2 * r) / stachelH);
    scene.add(kern);
    return kern;
  };
  let drache = null;
  const baue = {
    wand: (h, s) => wand(h.t, -h.r, h.farbe, '#ffffff'),
    huerde(h, s) {
      const gr = reihe(7, 0.8, 0.72, 0.72, h.farbe, 0.34);
      ort(gr.position, 0, s, 0);
      gr.rotation.y = K.blick(s) - PI;
      scene.add(schatten(gr));
    },
    schlauch(h, s) { // tiefes Hüpfburg-Tor
      const gr = reihe(9, 0.92, 0.76, 0.76, h.farbe, 1.98);
      for (const x of [-3.95, 3.95]) for (let k = 0; k < 3; k++) {
        const m = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.72, 0.95, 8, 0.27), lack(k % 2 ? h.farbe : '#ffd42e', 0.32));
        m.position.set(x, 0.1 + k * 0.62, 0);
        gr.add(m);
      }
      ort(gr.position, 0, s, 0);
      gr.rotation.y = K.blick(s) - PI;
      scene.add(schatten(gr));
      szenen.push((t) => { gr.scale.y = 1 + 0.012 * Math.sin(t * 5); });
    },
    pilze(h, s) {
      [[0.62, 0, 1.9], [1.95, 0.35, 2.5], [1.25, 1.5, 2.2]].forEach(([d, ds, g], i) => pilz(i + (h.r > 0 ? 1 : 3), -h.r * d, s + ds, g, 0.72));
      seitlich(h);
    },
    kugeln(h, s) {
      for (const [d, ds, r] of [[0.55, 0, 0.85], [2.0, 0.3, 0.95], [1.25, 1.7, 0.9]]) {
        const kern = stachelkugel(r);
        szenen.push((t) => {
          if (!(kern.visible = t > h.t - 9 && t < h.t + 0.6)) return;
          const w = Math.sin(t * 3 + ds * 2) * 0.22; // wippen auf der Stelle
          ort(kern.position, -h.r * d + w * 0.35, s + ds, r * 0.93);
          kern.rotation.set(0, d, -w);
        });
      }
      seitlich(h);
    },
    rollkugel(h, s) { // rollt den Laufenden entgegen
      const kern = stachelkugel(0.55), v0 = 5.5, p = new THREE.Mesh(pfeilGeo, pfeilMat);
      p.rotation.z = PI / 2;
      scene.add(schatten(p));
      szenen.push((t) => {
        p.visible = t > h.t - 4.5 && t < h.t - 0.1;
        if (!(kern.visible = t > h.t - 4.5 && t < h.t + 1)) return;
        ort(p.position, 0, s - (t - h.t) * v0, 1.85 + 0.1 * Math.sin(t * 7));
        jetzt(p, t, h.t, 0.8);
        ort(kern.position, 0, s - (t - h.t) * v0, 0.52);
        kern.rotation.set(((t - h.t) * v0) / 0.55, 0, 0);
      });
      for (let t = h.t - 3; t < h.t + 0.6; t += 0.12) partikel.stoss('staub', t, ort(v, 0, s - (t - h.t) * v0 + 0.4, 0.1), { n: 1, v: [0.7, 0.4, 1.4], g: 0.6, leben: 0.6, gr: 0.24, farben: ['#fff0d6'] });
    },
  };
  Object.assign(baue, {
    pendel(h, s) { // Stachelkugel schwingt am Seil über der gesperrten Seite
      const HO = 6.6, L = 5.55, dP = -h.r * 1.75, gestell = new THREE.Group();
      const holz = [baumstamm(rinde, HO + 1.4, 0.3), baumstamm(rinde, HO + 1.4, 0.3), baumstamm(rinde, 11, 0.32)];
      holz[0].rotation.z = holz[1].rotation.z = PI / 2;
      holz[0].position.set(-4.7, HO / 2, 0);
      holz[1].position.set(4.7, HO / 2, 0);
      holz[2].position.set(0, HO + 0.2, 0);
      gestell.add(...holz);
      for (let i = 0; i < 9; i++) deko(gestell, i % 3 === 0 ? 'Bush_Common_Flowers' : 'Clover_1', -4.6 + i * 1.15, HO + 0.4, (i % 2) * 0.3 - 0.15, i % 3 === 0 ? 0.36 : 0.45, i);
      gestell.userData.fest = true; // bleibt nach einem Treffer stehen
      ort(gestell.position, 0, s, 0);
      scene.add(gestell);
      const kern = stachelkugel(0.95), seil = schatten(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1, 12), lack('#fff1d6', 0.7)));
      scene.add(seil);
      const oben = new THREE.Vector3(), unten = new THREE.Vector3(), auf = new THREE.Vector3(0, 1, 0);
      ort(oben, 0, s, 0);
      oben.x += dP;
      oben.y += HO;
      szenen.push((t) => {
        kern.visible = seil.visible = t > h.t - 10 && t < h.t + 0.7;
        if (!kern.visible) return;
        const dx = h.r * 1.2 * Math.cos((t - h.t) * 2.5), w = Math.asin(dx / L); // am Hindernis ganz innen
        unten.set(oben.x + dx, oben.y - Math.cos(w) * L, oben.z);
        kern.position.copy(unten);
        kern.rotation.set(0, t * 0.8, w);
        seil.position.lerpVectors(oben, unten, 0.45);
        seil.scale.set(1, L * 0.9, 1);
        seil.quaternion.setFromUnitVectors(auf, v2.subVectors(oben, unten).normalize());
      });
      seitlich(h);
    },
    bienen(h, s) { // dichter Schwarm in Kopfhöhe, fliegt den Laufenden entgegen
      const V0 = 4.2, p = schatten(new THREE.Mesh(pfeilGeo, pfeilMat));
      p.rotation.z = -PI / 2;
      scene.add(p);
      szenen.push((t) => {
        if (!(p.visible = t > h.t - 5 && t < h.t - 0.15)) return;
        ort(p.position, 0, s - (t - h.t) * V0 - 2.1, 1.75 - 0.12 * Math.sin(t * 7));
      });
      for (let i = 0; i < 17; i++) {
        const b = new Figur(bieneV, scene, 0.5 + (i % 3) * 0.06), ph = i * 1.7, d0 = ((i * 0.618) % 1 - 0.5) * 4.6, ds = ((i * 0.377) % 1 - 0.35) * 2.6, ho = 1.85 + (i % 4) * 0.33;
        szenen.push((t) => {
          if (!b.sicht(t > h.t - 5 && t < h.t + 0.7)) return;
          b.stelle(d0 + 0.22 * Math.sin(t * 6 + ph), s - (t - h.t) * V0 + ds + 0.2 * Math.sin(t * 5 + ph * 2), ho + 0.13 * Math.sin(t * 9 + ph), 0.2 * Math.sin(t * 4 + ph));
          b.pose({ Flying: [1, t * 2.6 + ph] });
        });
      }
    },
    schlag: (h) => seitlich(h, 2.7),
  });
  if (level.EIGENE_WELT) {
    const wolkenForm = ['Cloud_1', 'Cloud_2', 'Cloud_3'].map((n) => { const g = reqGeo(n)[0].geometry.clone(); g.computeBoundingSphere(); const { center: c, radius: r } = g.boundingSphere; return g.translate(-c.x, -c.y, -c.z).scale(1 / r, 1 / r, 1 / r); });
    const wolke = (i, f = '#ffffff', glut = '#bcd6f5') => schatten(new THREE.Mesh(wolkenForm[i % 3], lack(f, 0.95, { emissive: glut, emissiveIntensity: 0.28 })));
    Object.assign(baue, baueHindernisse3({ scene, partikel, lack, schatten, stamm: (l, r) => baumstamm(rinde, l, r), wolke, staubBei, seitlich, szenen, klaenge }));
    drache = baueDrache({ scene, level, Figur, vorlage, gltf: F.drache, figurMat, lack, schatten, wolke, partikel, staubBei, seitlich, klaenge, szenen, publikum: PAL });
  }
  // Hinlegen: zwei Pfeile untereinander nach unten, wandern abwärts
  const hinlegen = (tM, sP, ab) => {
    for (const k of [0, 1]) {
      const p = schatten(new THREE.Mesh(pfeilGeo, lack('#ffd42e', 0.28, { emissive: '#ff9d00', emissiveIntensity: 0.35 })));
      scene.add(p);
      szenen.push((t) => {
        if (!(p.visible = t > tM - ab && t < tM - 0.5)) return;
        const u = (t * 1.5) % 1;
        ort(p.position, 0, sP, 1.45 - k * 0.65 - 0.18 * u);
        p.rotation.set(0, 0, -PI / 2);
        p.scale.setScalar((k ? 0.85 : 0.65) * (1 + 0.1 * Math.sin(t * 9)));
      });
    }
  };
  const SPAET = { trex: 2.4, schnapper: 2.4, feger: 2.4, koenig: 1.5, blume: 2.4, schwanz: 2.0, fluegel: 2.2, drache: 1.6 }; // Pfeil erst, wenn der Gegner bereit ist
  const HOCH = { stamm: 1.75, feger: 1.75, koenig: 2.2, blume: 2.5, schwanz: 2.3, drache: 2.2 };
  const FEST = new Set(['geysir', 'feuerball', 'schwanz', 'drache']); // fliegen nach einem Treffer nicht weg
  for (const h of HINDERNISSE) {
    const ab = scene.children.length;
    baue[h.art]?.({ ...h, r: h.was === 'links' ? -1 : 1 }, S(h.t));
    if (h.was === 'springen' && h.art !== 'rollkugel') hinweis(h.t, 0, HOCH[h.art] ?? 1.45, 1, SPAET[h.art], h.art === 'drache' ? 0.6 : undefined);
    if (h.was === 'ducken' && h.art !== 'bienen') hinweis(h.t, 0, 2.05, -1, SPAET[h.art]);
    if (h.was === 'hinlegen') hinlegen(h.t, S(h.t) - (h.art === 'tunnel' ? 2.6 : 1.6), h.art === 'tiefflug' ? 2.6 : 7);
    if (h.was !== 'ducken' && h.was !== 'hinlegen' && !FEST.has(h.art)) merke(h.t, ab);
  }

  // ------------------------------------------------ Pilzwald: Riesenpilze beiderseits, Monster hüpfen dazwischen
  {
    const [a, b] = PILZWALD.map(S), liegt = [];
    for (let i = 0; i < 400 && liegt.length < 44; i++) {
      const s = a + rnd() * (b - a), ad = 7.8 + 13 * rnd() ** 1.3, d = rnd() < 0.5 ? -ad : ad, g = 2.6 + rnd() * 1.6 + (ad - 7.8) * 0.42;
      if (liegt.some(([x, y, r]) => Math.hypot(x - d, y - s) < (r + g) * 0.46) || ad - g * 0.5 < 4.9) continue;
      liegt.push([d, s, g]);
      pilz(i, d, s, g);
    }
  }

  // ------------------------------------------------ Kuhherde stürmt quer über den Weg
  const kuhV = [{ Main: '#b9642c', Main_Light: '#fff1dc' }, { Main: '#fffaf0', Main_Light: '#ffd9c4' }, { Main: '#5b4038', Main_Light: '#fff1dc' }].map((f) => vorlage(F.kuh, { Muzzle: '#ffb3a0', Hooves: '#4a3022', Eye_Black: '#141014', Eye_White: '#ffffff', Horns: '#fff0c4', ...f }, MATT));
  const alpakaV = vorlage(F.alpaka, { Main_Light: '#fff3e0', Main: '#f2d3ad', Main_Dark: '#8a5a3c', Muzzle: '#5a3a2c', Hooves: '#4a3022', Eyes_Black: '#141014', Eyes_White: '#ffffff' }, MATT);
  const fuchsV = vorlage(F.fuchs, { Main: '#ff7a1c', Main_Light: '#fff4e4', Grey: '#4a3430', Black: '#241a1c', Eyes: '#141014' }, MATT);
  HERDEN.forEach(([tH, zu], nr) => { // zu: 1 = von rechts nach links, −1 umgekehrt
    for (let i = 0; i < 14; i++) {
      const alpaka = nr ? i % 3 !== 1 : i % 5 === 3, f = new Figur(alpaka ? alpakaV : kuhV[i % 3], scene, alpaka ? 0.4 : 0.42 + rnd() * 0.08);
      const tM = tH - 3.35 + i * 0.165, versatz = (rnd() - 0.5) * 6.5 + 1, vk = 9.5 + rnd(), ph = rnd() * 2;
      const qBei = (t) => 1 - (t - tM) * vk, sBei = (q) => S(tH) + versatz - q * 0.22 + Math.sin(q / 7 + i) * 0.7;
      szenen.push((t) => {
        const q = qBei(t);
        if (!f.sicht(q > -42 && q < 42 && t < tH + 2.75)) return;
        const s = sBei(q), g = 0.35 * Math.abs(Math.sin((t * 2.1 + ph) * PI));
        f.stelle(q * zu, s, g, richtung(-zu, sBei(q - 1) - s));
        f.o.rotation.z = Math.sin(t * 9 + ph) * 0.05;
        f.pose({ Gallop: [1, t * 1.25 + ph] });
      });
      for (let t = tM - 1.6; t < tM + 1.9; t += 0.1) { const q = qBei(t); partikel.stoss('staub', t, ort(v, (q + 0.8) * zu, sBei(q), 0.2), { n: 1, v: [0.9, 0.7, 2.2], g: 0.7, leben: 1.0, gr: 0.44, farben: ['#fff1d8', '#efd6a8', '#e0f2b8'], streu: 0.4 }); }
    }
  });
  // Füchse rennen neben den Läufern her
  for (let i = 0; i < 6; i++) {
    const f = new Figur(fuchsV, scene, 0.34), seite = i % 2 ? 1 : -1, [von, bis] = [[2.2, 8.6], [23.8, 29.5], [45.2, 50]][i >> 1];
    szenen.push((t) => {
      if (!f.sicht(t > von && t < bis)) return;
      const s = S(t) + mix(-3, 17, (t - von) / (bis - von)) + (i % 4) * 1.3, d = seite * (5.2 + 0.4 * Math.sin(t * 1.3 + i));
      f.stelle(d, s, 0, K.blick(s));
      f.pose({ Gallop: [1, t * 1.5 + i * 0.3] });
    });
  }

  // Kleine Monster purzeln in Bögen von einer Seite zur anderen über den Weg (füllt die ruhigeren Stellen)
  const purzler = [];
  for (const [von, anz, vor] of level.PURZLER) for (let i = 0; i < anz; i++) purzler.push([von + i * 0.27, S(von + i * 0.27) + vor + (i % 3) * 1.6, i % 2 ? 1 : -1]);
  const steht = (s) => HINDERNISSE.some((h) => h.art === 'tunnel' && Math.abs(s - S(h.t)) < 9) || HINDERNISSE.some((h) => h.art !== 'rollkugel' && s > S(h.t) - 1.6 && s < S(h.t) + 3);
  purzler.filter(([, s]) => !steht(s)).forEach(([tA, sF, seite], i) => {
    const f = neuesMonster(i + 1, 0.46 + rnd() * 0.16), D = 0.62, W = 3.1, N = 4; // N Hüpfer zu je W Metern
    for (let k = 1; k <= N; k++) if (Math.abs(sF - K.FLUSS) > 13) staubBei(tA + k * D, seite * (k * W - 6.2), sF, 7, 0.28);
    if (i % 2 === 0) partikel.stoss('stern', tA + 2 * D, ort(v, 0, sF, 0.6), { n: 7, v: [2.5, 3, 6], g: 10, leben: 0.8, gr: 0.16, farben: ['#ffe27a', '#ffd23a'] });
    szenen.push((t) => {
      const u = (t - tA) / D;
      if (!f.sicht(u > 0 && u < N)) return;
      const w = u % 1, luft = 4 * w * (1 - w), q = Math.max(0, 1 - luft * 4);
      f.stelle(seite * (u * W - 6.2), sF, luft * 1.7, seite * 0.9);
      f.k.rotation.x = Math.floor(u) % 2 ? smooth(0.1, 0.9, w) * 2 * PI : 0; // jeder zweite Hüpfer mit Salto
      f.k.position.y = 0;
      f.k.scale.set(f.g * (1 + 0.2 * q), f.g * (1 - 0.28 * q), f.g * (1 + 0.2 * q));
      f.pose({ Jump: [0.6, 0.4, true], Idle: [0.4, t] });
    });
  });

  // ------------------------------------------------ Sprung 2: Felskugeln rollen vom Hang
  const felsTeil = holeTeile(natur, 'Rock_Medium_1')[0];
  felsTeil.geo.computeBoundingSphere();
  const fz = felsTeil.geo.boundingSphere;
  const felsGeo = felsTeil.geo.clone().translate(-fz.center.x, -fz.center.y, -fz.center.z);
  const tFels = HINDERNISSE.find((h) => h.art === 'huerde').t, sFelsen = S(tFels);
  for (let i = 0; i < 5 && HERDEN.some(([t]) => Math.abs(t - tFels) < 3); i++) { // braucht die Lichtung der Herde
    const m = new THREE.Mesh(felsGeo, felsTeil.mat), r = 0.62 + (i % 2) * 0.16, tM = tFels + [-0.3, -0.6, 0.55, 1.0, -1.0][i], sF = [sFelsen + 1.6, sFelsen + 3.0, sFelsen + 4.6, sFelsen - 2.6, sFelsen - 1][i], seite = i % 2 ? 1 : -1;
    m.scale.setScalar((r * 1.12) / fz.radius);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    const dB = (t) => seite * -(t - tM) * 7.2, hB = (t) => { const u = (((t - tM) * 1.25 + 0.5) % 1 + 1) % 1; return 1.3 * u * (1 - u) * 1; };
    szenen.push((t) => {
      const d = dB(t);
      if (!(m.visible = Math.abs(d) < 28)) return;
      ort(m.position, d, sF, r * 0.86 + hB(t));
      m.rotation.set(0.3, 0, (seite * (t - tM) * 7.2) / r);
    });
    for (let k = -3; k < 3; k++) { const t = tM + (k + 0.5) / 1.25; staubBei(t, dB(t), sF, 9, 0.36, ['#fff1d8', '#e9cf9f', '#cfe89a']); }
  }

  // ------------------------------------------------ Brücke: Fische springen
  const koiV = [['#ff5a2a', '#ffffff'], ['#ffb01a', '#fff6dd'], ['#ff4f86', '#ffe6ef']].map(([a, b]) => vorlage(F.koi, { Koi_Main: a, Koi_Light: b, Koi_Fins: '#ffe3a8', Koi_Dark: '#4a2430', Eyes: '#100d14' }));
  const kugelV = vorlage(F.kugelfisch, { Pufferfish_Main: '#ffc928', Pufferfish_Light: '#fffbe8', Puffefish_Black: '#2a1a14', Eyes: '#100d14' });
  for (let i = 0; i < 34; i++) {
    const f = new Figur(i % 4 === 3 ? kugelV : koiV[i % 3], scene, i % 4 === 3 ? 0.42 : 0.36 + rnd() * 0.1), seite = i % 2 ? 1 : -1, ueber = i % 4 === 0;
    const tA = FLUSS_T - 2.9 + i * 0.112, D = ueber ? 1.35 : 1.05 + rnd() * 0.2, H = ueber ? 5.6 : 3.2 + rnd() * 1.6, sF = K.FLUSS - 2 + rnd() * 6, d0 = ueber ? seite * 5.5 : seite * (3.9 + rnd() * 4.5), d1 = ueber ? -seite * 5.5 : d0 + (rnd() - 0.5) * 5;
    const px0 = K.pfadX(sF);
    for (const [tt, dd] of [[tA, d0], [tA + D, d1]]) {
      partikel.stoss('tropfen', tt, v.set(px0 + dd, K.WASSER, -sF), { n: 26, v: [2.4, 2.5, 6.5], g: 12, leben: 0.85, gr: 0.13, farben: ['#ffffff', '#c8f3ff', '#8fe0ff'], streu: 0.35 });
      partikel.stoss('staub', tt, v.set(px0 + dd, K.WASSER, -sF), { n: 7, v: [2, 0.6, 1.8], g: 2, leben: 0.55, gr: 0.36, farben: ['#ffffff', '#dff7ff'], streu: 0.3 });
    }
    szenen.push((t) => {
      const u = (t - tA) / D;
      if (!f.sicht(u > -0.05 && u < 1.05)) return;
      const y = K.WASSER - 0.9 + 4 * (H + 0.9) * u * (1 - u), vy = 4 * (H + 0.9) * (1 - 2 * u), vx = d1 - d0;
      f.o.position.set(px0 + mix(d0, d1, u), y, -sF);
      f.o.rotation.set(-Math.atan2(vy, Math.max(2.2, Math.abs(vx))) * 0.85, ueber ? Math.sign(vx) * 1.25 : Math.sign(vx) * 0.6, 0, 'YXZ');
      f.pose({ Swimming_Fast: [1, t * 2 + i] });
    });
  }

  // ------------------------------------------------ Kanonen links und rechts, Kugeln fliegen über den Weg
  const kbox = new THREE.Box3().setFromObject(requisit('Cannonball', 1)), kugelGr = 0.95 / (kbox.max.x - kbox.min.x);
  for (const tKan of KANONEN) {
  const sKan = S(tKan);
  for (let i = 0; i < 6; i++) {
    const seite = i % 2 ? 1 : -1, sF = sKan - 6 + Math.floor(i / 2) * 6, dF = seite * 6.4, kan = requisit('Cannon', 0.62);
    ort(kan.position, dF, sF, 0);
    kan.rotation.y = seite < 0 ? PI / 2 : -PI / 2;
    scene.add(kan);
    const kugel = requisit('Cannonball', 1);
    scene.add(kugel);
    const schuesse = [-2.6 + i * 0.27, -1.0 + i * 0.24, 0.55 + i * 0.2].map((x) => tKan + x);
    const D = 1.05, H = 2.6, dZ = -seite * 8.5;
    for (const ts of schuesse) {
      const p = ort(new THREE.Vector3(), dF - seite * 1.5, sF, 1.75);
      partikel.stoss('staub', ts, p, { n: 12, v: [1.6, 0.6, 2.4], g: 0.4, leben: 0.8, gr: 0.42, farben: ['#ffffff', '#ffe9c9', '#e8e4ff'], drift: [-seite * 3.4, 0.6, 0], brems: 2 });
      partikel.stoss('funke', ts, p, { n: 10, v: [3, 0, 3], g: 3, leben: 0.3, gr: 0.09, farben: ['#ffd23a', '#ff8a1f'], hell: 3, drift: [-seite * 7, 1, 0] });
      const z = ort(new THREE.Vector3(), dZ, sF + 0.8, 0.4), f = PAL[(i + schuesse.indexOf(ts)) % PAL.length];
      partikel.stoss('staub', ts + D, z, { n: 16, v: [5, 1, 6], g: 2, leben: 0.95, gr: 0.6, farben: [f, '#ffffff', f], brems: 2.5, streu: 0.3 });
      partikel.stoss('stern', ts + D, z, { n: 9, v: [5, 4, 9], g: 11, leben: 1.0, gr: 0.24, farben: ['#ffe27a', '#ffd23a'] });
      partikel.stoss('konfetti', ts + D, z, { n: 22, v: [5, 4, 10], g: 7, leben: 1.3, gr: 0.16, farben: PAL, brems: 1 });
      if (ts === schuesse[0]) klaenge.push({ t: ts, k: 'knall' });
    }
    szenen.push((t, s) => {
      kan.visible = sF > s - 6 && sF < s + 75;
      let ruck = 0;
      kugel.visible = false;
      for (const ts of schuesse) {
        const u = (t - ts) / D;
        if (u >= 0 && u < 1) { ruck = Math.exp(-u * 7); kugel.visible = true; ort(kugel.position, 0, sF, 0); kugel.position.x += mix(dF - seite * 1.5, dZ, u); kugel.position.y = K.hoehe(dF, sF) + 1.4 + 4 * H * u * (1 - u) - 1.2 * u * u; kugel.scale.setScalar(kugelGr); kugel.rotation.set(t * 9, 0, t * 7); }
        else if (u < 0 && u > -0.25) ruck = -0.5 * (1 + u / 0.25); // aufblähen vor dem Schuss
      }
      kan.scale.set(0.62 * (1 + 0.18 * ruck), 0.62 * (1 + 0.18 * ruck), 0.62 * (1 - 0.28 * ruck));
    });
  }
  }

  if (level.TREX_T) {
  // ------------------------------------------------ T-Rex bricht aus dem Wald, brüllt, wir ducken uns unter ihm durch
  const trex = new Figur(vorlage(F.trex, { Green: '#19b86a', LightGreen: '#d8f07a', LightYellow: '#fff2b0', Black: '#1c1420', Red: '#ff3f5a' }, figurMat(0.5)), scene, 0.5);
  trexAugen(trex);
  const X = TREX_T - 24.75, tAn = 22.0 + X;
  const trexOrt = (t) => { const u = smooth(19.5 + X, tAn, t); return [mix(30, 0, u), sTrex + mix(9, 1.5, u)]; };
  szenen.push((t) => {
    if (!trex.sicht(t > 19.4 + X && t < 27.5 + X)) return;
    const [d, s] = trexOrt(t), dreh = smooth(21.3, 22.1, t - X), bruell = smooth(22.0, 22.3, t - X) * (1 - smooth(23.3, 23.7, t - X));
    trex.stelle(d, s, 0, mix(-PI / 2 - 0.2, 0, dreh) + mix(0, K.blick(s) - PI, dreh));
    const lauf = 1 - smooth(21.5, 22.1, t - X);
    trex.pose({ TRex_Run: [lauf, t * 1.1], TRex_Attack: [bruell * (1 - lauf), (t - tAn) * 0.85, true], TRex_Idle: [(1 - bruell) * (1 - lauf), t] });
  });
  for (let k = 0; k < 7; k++) { const t = 19.8 + X + k * 0.33, [d, s] = trexOrt(t); staubBei(t, d + 0.5, s, 14, 0.6); }
  partikel.stoss('blatt', 20.0 + X, ort(v, 15, sTrex + 5, 4), { n: 150, v: [8, 2, 9], g: 5, leben: 2.4, gr: 0.3, farben: ['#5fc62d', '#8fe03a', '#ff7ad1', '#ffb3e2'], brems: 0.8, streu: 3, dauer: 0.5, drift: [-3, 0, 0] });
  for (const [t, d] of [[21.95, -1.5], [22.1, 1.5]]) staubBei(t + X, d, sTrex, 24, 0.7);
  klaenge.push({ t: 22.1 + X, k: 'crash' });
  // zwei Bäume kippen um, wenn er durchbricht
  for (const [name, d, ds, tF, gr] of [['CommonTree_1', 14, 7.5, 20.05 + X, 1.1], ['CherryBlossom_1', 17, 1, 20.25 + X, 0.6]]) {
    const b = new THREE.Group();
    deko(b, name, 0, 0, 0, gr);
    ort(b.position, d, sTrex + ds, -0.1);
    scene.add(b);
    szenen.push((t, s) => {
      b.visible = s > sTrex - 110 && s < sTrex + 10;
      const u = clamp((t - tF) / 1.0), w = u * u * 1.42 - (u >= 1 ? 0.1 * Math.exp(-(t - tF - 1) * 5) * Math.abs(Math.sin((t - tF - 1) * 14)) : 0);
      b.rotation.set(ds > 4 ? -w : w, 0, 0.35 * u);
    });
    staubBei(tF + 1, d, sTrex + ds + (ds > 4 ? 3.5 : -3), 18, 0.6);
  }
  }
  const koenig = level.KOENIG && baueKrabbenkoenig({ scene, level, Figur, vorlage, gltf: F.krabbe, figurMat, lack, schatten, partikel, staubBei, klaenge, szenen });

  // ------------------------------------------------ Ziel: Turm, Truhe, Feuerwerk, alle tanzen
  const turm = requisit('Tower', 1.25);
  ort(turm.position, -9, K.ENDE + 30, -0.4);
  turm.rotation.y = 0.35;
  scene.add(turm);
  const sockel = new THREE.Group();
  for (const [r, h, y, f] of [[2.0, 0.4, 0.2, '#ffffff'], [1.55, 0.4, 0.55, '#ff5a7d']]) {
    const g = new THREE.LatheGeometry([[0, h / 2], [r - 0.14, h / 2], [r - 0.04, h / 2 - 0.05], [r, h / 2 - 0.14], [r, -h / 2]].map((p) => new THREE.Vector2(...p)).reverse(), 64);
    const m = new THREE.Mesh(g, lack(f, 0.45)); m.position.y = y; sockel.add(m);
  }
  ort(sockel.position, 0, K.ENDE + 6.6, 0);
  scene.add(schatten(sockel));
  const tJubel = 28.3 + E, stern = new THREE.Mesh(einfarbig('Star'), lack('#ffc21a', 0.22, { metalness: 0.35, emissive: '#ff9500', emissiveIntensity: 0.3 }));
  stern.geometry.center();
  stern.geometry.computeBoundingBox();
  const sternGr = 2.3 / (stern.geometry.boundingBox.max.y - stern.geometry.boundingBox.min.y);
  scene.add(schatten(stern));
  szenen.push((t) => {
    if (!(stern.visible = t > 20 + E)) return;
    const jubel = smooth(tJubel - 0.2, tJubel + 0.3, t);
    ort(stern.position, 0, K.ENDE + 6.6, 2.15 + 0.12 * Math.sin(t * 2.6) + 0.35 * jubel);
    stern.rotation.y = t * 1.6 + 2 * PI * smooth(tJubel - 0.3, tJubel + 0.9, t);
    stern.scale.setScalar(sternGr * (1 + 0.12 * jubel + 0.25 * Math.sin(clamp((t - tJubel) / 0.5) * PI)));
  });
  const quelle = ort(new THREE.Vector3(), 0, K.ENDE + 6.6, 2.2);
  partikel.stoss('stern', tJubel, quelle, { n: 170, v: [3.6, 5, 11], g: 9, leben: 1.7, gr: 0.25, dauer: 5, farben: ['#ffe27a', '#fff4c4', '#ff9ad5', '#8fe0ff'] });
  for (const seite of [-1, 1]) for (let k = 0; k < 5; k++) partikel.stoss('konfetti', 27.0 + E + k * 1.1, ort(v, seite * 4.2, K.ENDE - 3 + k * 1.2, 0.5), { n: 90, v: [3.5, 7, 14], g: 4.5, leben: 2.8, gr: 0.18, farben: PAL, brems: 0.9, drift: [-seite * 2.5, 0, 0] });
  for (let k = 0; k < 15; k++) {
    const t = 26.6 + E + k * 0.5, p = ort(new THREE.Vector3(), (rnd() - 0.5) * 46, K.ENDE + 32 + rnd() * 20, 0);
    p.y = 17 + rnd() * 13;
    const f = PAL[k % PAL.length];
    partikel.stoss('funke', t, p, { n: 110, v: [12, 0, 0], kugel: true, g: 2.2, leben: 1.5, gr: 0.26, farben: [f, f, '#ffffff'], hell: 3.2, brems: 1.7, streu: 0.05 });
    for (let j = 0; j < 9; j++) partikel.stoss('funke', t - 0.65 + j * 0.07, v.set(p.x, p.y - (9 - j) * 1.8, p.z), { n: 2, v: [0.4, -1, 0], g: 1, leben: 0.35, gr: 0.14, farben: ['#ffe9a8'], hell: 2.4 });
    if (t < 31 + E) klaenge.push({ t, k: 'knall' });
  }
  klaenge.push({ t: tJubel, k: 'ring' });
  // Festgesellschaft
  for (let i = 0; i < 16; i++) {
    const seite = i % 2 ? 1 : -1, d = seite * (4.7 + (i % 3) * 1.5), s = K.ENDE + 1.5 + Math.floor(i / 2) * 1.35, ph = rnd();
    if ((koenig || drache) && seite < 0 && i > (drache ? 4 : 8)) continue; // Platz für den Endgegner
    if (i % 4 === 2) {
      const k = new Figur(krabbeV[i % 3], scene, 0.62);
      szenen.push((t) => { if (k.sicht(t > 22 + E)) { k.stelle(d, s, Math.abs(Math.sin(t * 6 + ph)) * 0.35, -seite * 0.6); k.pose({ Dance: [1, t * 1.3 + ph] }); } });
    } else huepfer(neuesMonster(i, 0.6 + (i % 3) * 0.13), () => d, () => s, 22 + E, 1e9, 1.7, ph, 0.9, () => -seite * 0.6, i % 3 === 0);
  }
  for (const [d, ds, a] of [[-6.6, 13, 0], [6.4, 13.5, 1], [9.5, 11, 2]]) {
    if ((koenig || drache) && d < 0) continue;
    const f = new Figur(a === 1 ? alpakaV : kuhV[a], scene, 0.45);
    szenen.push((t) => { if (f.sicht(t > 22 + E)) { f.stelle(d, K.ENDE + ds, Math.abs(Math.sin(t * 5 + d)) * 0.3, -Math.sign(d) * 0.5); f.pose({ Idle: [1, t] }); } });
  }

  klaenge.sort((a, b) => a.t - b.t);
  // Getroffene Hindernisse fliegen nach vorn und zur Seite davon
  const ruhe = new Map();
  for (const os of teile.values()) for (const o of os) ruhe.set(o, { p: o.position.clone(), r: o.rotation.clone(), an: o.visible });
  const bewegt = new Set();
  const zurueck = () => { for (const o of bewegt) { const q = ruhe.get(o); o.position.copy(q.p); o.rotation.copy(q.r); o.visible = q.an; } bewegt.clear(); };
  const stosseWeg = (h, dt) => {
    if (dt < 0 || !teile.has(h.t)) return;
    const seite = h.was === 'links' ? 1 : -1;
    (teile.get(h.t) || []).forEach((o, i) => {
      bewegt.add(o);
      o.visible = dt < 1.3;
      o.position.x += seite * (5 + i) * dt;
      o.position.y += (7.5 + (i % 3)) * dt - 7 * dt * dt;
      o.position.z -= (15 + 2 * (i % 2)) * dt;
      o.rotation.x -= 5 * dt;
      o.rotation.z -= seite * 3 * dt;
    });
  };

  return {
    klaenge,
    laeufer: (t, sp) => [[S(t), sp ? sp.hoch : sprung(t, SPRUENGE)]],
    kamera(t, sp) {
      const hoch = sp ? sp.hoch : sprung(t, SPRUENGE), li = sp ? sp.li : liegend(t), du = sp ? sp.du : Math.max(li, geduckt(t)), lauf = K.tempo(t) * (1 - du * 0.6) * (hoch > 0 ? 0 : 1), d = sp ? sp.d : spur(t), tx = t - TREX_T + 24.75; // tx: Zeit im Auftritt des T-Rex
      let landung = 0;
      for (const tl of sp ? [sp.landung] : SPRUENGE.map((x) => x + SPRUNG_S / 2)) { const u = t - tl; if (u > 0 && u < 0.4) landung = Math.sin((u / 0.4) * PI) * 0.16; }
      const schritt = Math.abs(Math.sin(t * PI * 2.7)) * 0.075 * lauf;
      const stampf = [19.8, 20.13, 20.46, 20.79, 21.12, 21.45, 22.0].reduce((a, ts) => a + (tx > ts ? Math.exp(-(tx - ts) * 7) * 0.7 : 0), 0);
      const bruell = smooth(22.1, 22.4, tx) * (1 - smooth(23.2, 23.7, tx)) * 0.8;
      return {
        d, y: mix(mix(1.62, 0.72, du), 0.3, li) + hoch * SPRUNG_H - landung + schritt,
        blickD: d * 0.45, blickY: mix(mix(1.25, 0.95, du), 0.8, li) + (drache ? drache.blick(t) : 0) + hoch * 0.45 + 2.2 * smooth(21.3, 22.1, tx) * (1 - smooth(23.3, 24.0, tx)) + 1.0 * smooth(27.8, 29.5, t - E),
        fov: 62 + 7 * K.tempo(t) + 4 * hoch - 3 * du, rollen: (sp ? sp.vd * 0.24 : spur(t + 0.12) - spur(t - 0.12)) * -0.045 + (sp ? 0.05 * sp.wucht * Math.sin(t * 24) : 0) + Math.sin(t * PI * 2.7) * 0.004 * lauf,
        wackeln: Math.min(1.6, stampf + bruell + ((koenig || drache)?.beben(t) ?? 0) + (sp ? 1.3 * sp.wucht : 0)),
      };
    },
    zeige(t, sp) {
      const s = S(t);
      zurueck(); // weggestoßene Hindernisse an ihren Platz, bevor die Regie läuft
      for (const f of szenen) f(t, s, sp);
      if (sp) for (const [i, t0] of sp.trefferZeit) stosseWeg(HINDERNISSE[i], t - t0);
      partikel.zeige(t);
    },
  };
}
