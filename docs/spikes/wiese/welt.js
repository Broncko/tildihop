// Landschaft: Himmel, Boden, Wasser, Gras, Pflanzen, Kulisse. Alles aus festem Seed, bewegt über uZeit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as K from './strecke.js';
import { LEVELS } from './level.js';

// Bäume und Lichtungen richten sich in Level 1 und 2 nach Level 1: dieselbe Welt. Level 3 ist länger und
// braucht eigene Lichtungen (EIGENE_WELT), Machart und Fluss bleiben gleich.

export const uZeit = { value: 0 };
export const SONNE = new THREE.Vector3(-0.62, 0.74, 0.34).normalize();
export const HORIZONT = new THREE.Color('#c4e8fb');
const S0 = -30;
let S1, GRAS_BIS, FREI; // hängen von der Länge des Levels ab, gesetzt in baueWelt()

// Kachelbares Rauschen (R: weich, G: fein) für Boden und Wasser
function rauschTextur() {
  const n = 256, data = new Uint8Array(n * n * 4);
  const oktave = (x, y, f, seed) => {
    const X = (x / n) * f, Y = (y / n) * f, xi = Math.floor(X), yi = Math.floor(Y);
    const h = (a, b) => { const v = Math.sin((a % f) * 127.1 + (b % f) * 311.7 + seed) * 43758.5453; return v - Math.floor(v); };
    const u = K.smooth(0, 1, X - xi), v = K.smooth(0, 1, Y - yi);
    return K.mix(K.mix(h(xi, yi), h(xi + 1, yi), u), K.mix(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    data[i] = 255 * (oktave(x, y, 4, 1) * 0.55 + oktave(x, y, 8, 2) * 0.3 + oktave(x, y, 16, 3) * 0.15);
    data[i + 1] = 255 * (oktave(x, y, 32, 4) * 0.6 + oktave(x, y, 64, 5) * 0.4);
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const GRAS_GLSL = `
  uniform sampler2D uRauschen;
  vec3 grasFarbe(vec2 ds){
    float a = texture2D(uRauschen, ds / 90.0).r, b = texture2D(uRauschen, ds / 23.0 + 0.3).r;
    vec3 c = mix(vec3(0.105, 0.42, 0.045), vec3(0.30, 0.62, 0.05), smoothstep(0.3, 0.7, a));
    return mix(c, vec3(0.52, 0.70, 0.07), smoothstep(0.52, 0.78, b) * 0.55);
  }`;

function himmel(scene, renderer) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sonne: { value: SONNE }, horizont: { value: HORIZONT } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 p; uniform vec3 sonne, horizont;
      void main(){ vec3 d = normalize(p); float h = d.y;
        vec3 c = mix(horizont, vec3(0.16, 0.52, 0.93), smoothstep(-0.02, 0.32, h));
        c = mix(c, vec3(0.035, 0.22, 0.72), smoothstep(0.25, 0.95, h));
        float s = max(dot(d, sonne), 0.0);
        c += vec3(1.0, 0.85, 0.55) * (pow(s, 6.0) * 0.12 + pow(s, 60.0) * 0.35 + smoothstep(0.9985, 0.9992, s) * 6.0);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const dom = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), mat);
  dom.frustumCulled = false;
  // Umgebungslicht aus demselben Himmel, unten grün reflektierend
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
  env.add(new THREE.Mesh(new THREE.CircleGeometry(49, 32).rotateX(-Math.PI / 2).translate(0, -4, 0), new THREE.MeshBasicMaterial({ color: '#7fae4a' })));
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.03).texture;
  scene.environmentIntensity = 0.95;
  scene.add(dom);
  return dom;
}

function gitter(dWerte, sWerte, yFn) {
  const pos = [], uv = [], idx = [];
  for (const s of sWerte) for (const d of dWerte) {
    pos.push(K.pfadX(s) + d, yFn(d, s), -s);
    uv.push(d, s);
  }
  const w = dWerte.length;
  for (let j = 0; j < sWerte.length - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i;
    idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const reihe = (a, b, schritt) => Array.from({ length: Math.round((b - a) / schritt) + 1 }, (_, i) => a + i * schritt);

function boden(scene, rausch) {
  const halb = [...reihe(0, 1.8, 0.45), ...reihe(2.0, 3.0, 0.14), ...reihe(3.4, 8, 0.55), ...reihe(9, 30, 1.2), ...reihe(33, 63, 2.5), ...reihe(68, 140, 6)];
  const dW = [...halb.slice(1).reverse().map((x) => -x), ...halb];
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, bumpMap: rausch, bumpScale: 1.3 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uRauschen: { value: rausch }, uFluss: { value: K.FLUSS } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDS; varying float vSteil; varying float vH;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvDS = uv; vSteil = normal.y; vH = position.y; vBumpMapUv = uv * 0.33;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vDS; varying float vSteil; varying float vH; uniform float uFluss; ${GRAS_GLSL}`)
      .replace('#include <color_fragment>', `
        { float n = texture2D(uRauschen, vDS * 0.13).r, f = texture2D(uRauschen, vDS * 0.21).g, gr = texture2D(uRauschen, vDS * 0.05).r;
        vec3 gras = grasFarbe(vDS) * (0.72 + 0.4 * f);
        vec3 sand = mix(vec3(0.80, 0.47, 0.20), vec3(0.95, 0.68, 0.36), smoothstep(0.3, 0.7, n)) * (0.86 + 0.26 * f);
        float korn = texture2D(uRauschen, vDS * 0.9).g, korn2 = texture2D(uRauschen, vDS * 0.47 + 0.2).g;
        sand *= 0.93 + 0.14 * korn;
        sand = mix(sand, vec3(0.98, 0.82, 0.58), smoothstep(0.66, 0.80, korn2) * 0.28);
        sand *= 1.0 - 0.14 * smoothstep(0.30, 0.20, korn2);
        float ad = abs(vDS.x) + (n - 0.5) * 0.55 + (f - 0.5) * 0.14;
        sand *= mix(0.62, 1.0, smoothstep(0.0, 0.55, 2.55 - ad)); // Rand des Wegs dunkler
        vec3 c = mix(sand, gras, smoothstep(2.40, 2.50, ad));
        // Ufer und Klippen
        float wasser = ${K.WASSER.toFixed(3)};
        float nahFluss = 1.0 - smoothstep(14.0, 18.0, abs(vDS.y - uFluss - 5.0 * sin(vDS.x / 17.0)));
        float ufer = nahFluss * (1.0 - smoothstep(wasser + 0.35, wasser + 0.75, vH + (n - 0.5) * 0.5));
        c = mix(c, mix(vec3(0.93, 0.76, 0.47), vec3(0.10, 0.42, 0.44), smoothstep(wasser + 0.1, wasser - 1.0, vH)), ufer);
        float fels = smoothstep(0.70, 0.60, vSteil + (n - 0.5) * 0.2);
        c = mix(c, mix(vec3(0.50, 0.33, 0.25), vec3(0.80, 0.58, 0.42), texture2D(uRauschen, vec2(vDS.x * 0.02, vH * 0.16)).r) * (0.75 + 0.5 * f), fels);
        diffuseColor.rgb *= c; }`);
  };
  const m = new THREE.Mesh(gitter(dW, reihe(S0, S1, 0.85), K.hoehe), mat);
  m.receiveShadow = true;
  m.frustumCulled = false;
  scene.add(m);
}

function wasser(scene, rausch) {
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.08, metalness: 0, transparent: true, envMapIntensity: 1.6 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uRauschen: { value: rausch }, uZeit });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDS;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvDS = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDS; uniform sampler2D uRauschen; uniform float uZeit;')
      .replace('#include <color_fragment>', `
        float strom = vDS.x - uZeit * 2.2;
        float fa = abs(vDS.y - ${K.FLUSS.toFixed(3)} - 5.0 * sin(vDS.x / 17.0));
        float w1 = texture2D(uRauschen, vec2(strom * 0.05, vDS.y * 0.11)).r, w2 = texture2D(uRauschen, vec2(strom * 0.09 + 0.4, vDS.y * 0.16 - uZeit * 0.02)).r;
        vec3 c = mix(vec3(0.02, 0.42, 0.62), vec3(0.10, 0.75, 0.80), smoothstep(3.0, 8.5, fa));
        float linie = smoothstep(0.035, 0.0, abs(w1 - w2)) * 0.55;
        float schaum = smoothstep(7.0, 8.6, fa + (w1 - 0.5) * 3.5 + 0.3 * sin(uZeit * 2.0 + vDS.x));
        schaum = max(schaum, smoothstep(-36.0, -44.0, vDS.x + (w2 - 0.5) * 9.0));
        diffuseColor = vec4(mix(c, vec3(1.0), max(linie, schaum)), mix(0.86, 0.97, schaum));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 q = vec2(strom * 0.12, vDS.y * 0.12); float e = 0.012;
          float h0 = texture2D(uRauschen, q).r, hx = texture2D(uRauschen, q + vec2(e, 0.0)).r, hy = texture2D(uRauschen, q + vec2(0.0, e)).r;
          normal = normalize(normal + (viewMatrix * vec4((h0 - hx) * 2.2, 0.0, (h0 - hy) * 2.2, 0.0)).xyz); }`);
  };
  const m = new THREE.Mesh(gitter(reihe(-47, 120, 3), reihe(K.FLUSS - 18, K.FLUSS + 18, 2), () => K.WASSER), mat);
  m.receiveShadow = true;
  scene.add(m);
  // Wasserfall links: gewölbte Fläche mit nach unten laufenden Streifen
  const g = new THREE.PlaneGeometry(15, 15, 24, 24);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = (p.getY(i) + 7.5) / 15;
    p.setZ(i, 3.6 * Math.sqrt(1 - v) - 1.2 + 0.5 * Math.sin(p.getX(i) * 1.3));
  }
  g.computeVertexNormals();
  const fall = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide,
    uniforms: { uRauschen: { value: rausch }, uZeit },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D uRauschen; uniform float uZeit;
      void main(){
        float a = texture2D(uRauschen, vec2(vUv.x * 1.6, vUv.y * 0.35 + uZeit * 0.42)).r, b = texture2D(uRauschen, vec2(vUv.x * 3.1 + 0.4, vUv.y * 0.5 + uZeit * 0.65)).r;
        vec3 c = mix(vec3(0.16, 0.66, 0.88), vec3(1.05), smoothstep(0.42, 0.66, a * 0.6 + b * 0.5));
        c = mix(c, vec3(1.1), smoothstep(0.28, 0.0, vUv.y) * 0.85);
        float rand = smoothstep(0.0, 0.07, vUv.x + (a - 0.5) * 0.1) * smoothstep(1.0, 0.93, vUv.x + (b - 0.5) * 0.1);
        gl_FragColor = vec4(c, rand * 0.96);
      }`,
  }));
  const sf = K.FLUSS + 5 * Math.sin(-47 / 17);
  fall.position.set(K.pfadX(sf) - 47, K.WASSER + 6.6, -sf);
  fall.rotation.y = Math.PI / 2;
  scene.add(fall);
}

function gras(scene, rausch) {
  // Halm: 5 Punkte, 3 Dreiecke; Wurzel in Bodenfarbe, Spitze heller
  const halm = new THREE.InstancedBufferGeometry();
  halm.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.75, 0.5, 0, 0.75, 0.5, 0, 0, 1, 0], 3));
  halm.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  halm.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uRauschen: { value: rausch }, uZeit });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aOrt; attribute vec4 aForm; varying vec2 vDS; varying float vH; uniform sampler2D uRauschen; uniform float uZeit;`)
      .replace('#include <begin_vertex>', `
        float h = position.y, bw = 0.012 + aForm.y * 0.030;
        float wind = texture2D(uRauschen, vec2(aOrt.x + uZeit * 5.0, aOrt.z) / 60.0).r;
        float c1 = cos(aForm.x), s1 = sin(aForm.x);
        float bieg = h * h * aForm.y;
        vec3 transformed = aOrt.xyz + vec3(c1 * position.x * bw, h * aForm.y, s1 * position.x * bw);
        transformed.xz += bieg * (vec2(-s1, c1) * aForm.z + vec2(1.0, 0.35) * ((wind - 0.45) * 1.7 + 0.09 * sin(uZeit * 5.0 + aOrt.x * 2.0 + aForm.x)));
        vDS = vec2(aForm.w, -aOrt.z); vH = h;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vDS; varying float vH; ${GRAS_GLSL}`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = grasFarbe(vDS) * mix(0.70, 1.45, vH) + vec3(0.12, 0.10, 0.0) * vH * vH;')
      // Licht wie auf der Wiese darunter (Normale nach oben), unabhängig von der Seite des Halms
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  const rnd = K.zufall(7), L = 10, stuecke = [];
  for (let s0 = -12; s0 < GRAS_BIS; s0 += L) {
    const ortA = [], form = [];
    const setze = (n, a, b, hMin, hMax) => {
      for (let i = 0; i < n; i++) {
        const seite = rnd() < 0.5 ? -1 : 1, d = seite * (a + (b - a) * rnd()), s = s0 + rnd() * L;
        if (Math.abs(d) < 2.5 + 0.35 * (K.rauschen(d / 3, s / 3) - 0.5)) continue;
        if (K.flussAbstand(d, s) < 9.5 && K.hoehe(d, s) < K.WASSER + 0.8) continue;
        const wuchs = 0.6 + 0.8 * K.rauschen(d / 5 + 50, s / 5);
        ortA.push(K.pfadX(s) + d, K.hoehe(d, s) - 0.02, -s, 0);
        form.push(rnd() * 6.283, (hMin + (hMax - hMin) * rnd()) * wuchs, 0.2 + rnd() * 0.5, d);
      }
    };
    setze(4200, 2.5, 4, 0.14, 0.34);
    setze(17000, 3.4, 10, 0.22, 0.5);
    setze(10500, 10, 27, 0.36, 0.7);
    for (let i = ortA.length / 4 - 1; i > 0; i--) { // mischen, damit ein Teil der Halme die Fläche gleichmäßig füllt
      const j = Math.floor(rnd() * (i + 1));
      for (let k = 0; k < 4; k++) { [ortA[i * 4 + k], ortA[j * 4 + k]] = [ortA[j * 4 + k], ortA[i * 4 + k]]; [form[i * 4 + k], form[j * 4 + k]] = [form[j * 4 + k], form[i * 4 + k]]; }
    }
    const g = halm.clone();
    g.setAttribute('aOrt', new THREE.InstancedBufferAttribute(new Float32Array(ortA), 4));
    g.setAttribute('aForm', new THREE.InstancedBufferAttribute(new Float32Array(form), 4));
    g.instanceCount = ortA.length / 4;
    const mitte = new THREE.Vector3();
    K.ort(mitte, 0, s0 + L / 2);
    g.boundingSphere = new THREE.Sphere(mitte, 30);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    scene.add(m);
    stuecke.push({ m, s: s0 + L / 2, n: ortA.length / 4 });
  }
  return (s) => { for (const c of stuecke) { c.m.visible = c.s > s - 9 && c.s < s + 85; c.m.geometry.instanceCount = Math.round(c.n * (1 - 0.78 * K.smooth(12, 55, c.s - s))); } };
}

// ---------------------------------------------------------------- Pflanzen
const TOENE = { // Blattfarben: Textur × Farbe (hell und warm statt der dunklen Originaltöne)
  Leaves_NormalTree: [2.1, 2.0, 0.9], Leaves_CherryBlossom: [2.5, 1.25, 0.95], Leaves_Birch: [1.9, 1.7, 1.1],
  Leaves_TwistedTree: [2.0, 1.5, 1.2], Leaves_TallThick: [0.9, 2.3, 1.25], Leaves_Pine: [1.6, 1.9, 1.3], Leaves_GiantPine: [1.8, 1.9, 1.1],
  Leaves: [1.35, 1.35, 1.1], Flowers: [1.5, 1.4, 1.4], Mushrooms: [1.5, 1.2, 1.1], Rocks: [2.7, 2.25, 1.95], PathRocks: [2.5, 2.2, 1.95],
};
const istLaub = (n) => /^Leaves_/.test(n);

export function pflanzenMaterial(m) {
  if (m.userData.fertig) return m.userData.fertig;
  const laub = /^(Leaves|Flowers)/.test(m.name);
  const neu = new THREE.MeshStandardMaterial({ name: m.name, map: m.map, normalMap: laub ? null : m.normalMap, roughness: laub ? 0.75 : 0.85, metalness: 0, vertexColors: istLaub(m.name) });
  neu.map.anisotropy = 8;
  if (TOENE[m.name]) neu.color.setRGB(...TOENE[m.name]);
  else if (/^Bark/.test(m.name)) neu.color.setRGB(1.5, 1.35, 1.25);
  if (laub) Object.assign(neu, { alphaTest: 0.45, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  if (laub) {
    neu.onBeforeCompile = (sh) => {
      sh.uniforms.uZeit = uZeit;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uZeit;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
          { float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.9;
            transformed.x += (sin(uZeit * 1.7 + ph) * 0.010 + sin(uZeit * 5.3 + position.x * 2.0 + position.y * 3.0) * 0.006) * max(position.y, 0.0);
            transformed.z += cos(uZeit * 1.3 + ph + position.y) * 0.008 * max(position.y, 0.0); }
          #endif`);
      // Rückseiten behalten ihre Normale (sonst fleckige Kronen); Gegenlicht scheint durch die Blätter
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
        THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.09;');
    };
  }
  m.userData.fertig = neu;
  return neu;
}

// Kronen: Normalen wie auf einer Kugel (weiche, plastische Büschel) und innen/unten dunkler
function kroneFormen(geo) {
  geo = geo.clone();
  geo.computeBoundingBox();
  const c = new THREE.Vector3(), g = new THREE.Vector3();
  geo.boundingBox.getCenter(c);
  geo.boundingBox.getSize(g);
  const p = geo.attributes.position, n = geo.attributes.normal, farbe = new Float32Array(p.count * 3);
  const v = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(c);
    const r = Math.hypot(v.x / g.x, v.y / g.y, v.z / g.z) * 2;
    nn.fromBufferAttribute(n, i).multiplyScalar(0.45);
    v.y += g.y * 0.12;
    v.normalize().add(nn).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    const h = (p.getY(i) - geo.boundingBox.min.y) / g.y;
    const k = K.mix(0.42, 1.12, K.smooth(0.25, 0.95, r)) * K.mix(0.72, 1.12, h);
    farbe.set([k * K.mix(0.86, 1.06, h), k, k * K.mix(1.12, 0.9, h)], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(farbe, 3));
  return geo;
}

// Ferne Fassung einer Krone: jedes vierte Blatt, dafür größer (Blätter = zusammenhängende Flächen)
function ausduennen(geo, jedes = 4, faktor = 1.75) {
  const p = geo.attributes.position, idx = geo.index.array, eltern = new Int32Array(p.count).map((_, i) => i);
  const wurzel = (i) => { while (eltern[i] !== i) { eltern[i] = eltern[eltern[i]]; i = eltern[i]; } return i; };
  for (let i = 0; i < idx.length; i += 3) { const a = wurzel(idx[i]); eltern[wurzel(idx[i + 1])] = a; eltern[wurzel(idx[i + 2])] = a; }
  const nr = new Map(), mitte = [];
  for (let i = 0; i < p.count; i++) { const w = wurzel(i); if (!nr.has(w)) { nr.set(w, nr.size); mitte.push([0, 0, 0, 0]); } const m = mitte[nr.get(w)]; m[0] += p.getX(i); m[1] += p.getY(i); m[2] += p.getZ(i); m[3]++; }
  if (nr.size < 40) return geo; // keine Einzelblätter
  const neu = geo.clone(), q = neu.attributes.position, behalten = [];
  for (let i = 0; i < p.count; i++) { const m = mitte[nr.get(wurzel(i))]; q.setXYZ(i, ...[p.getX(i), p.getY(i), p.getZ(i)].map((x, k) => m[k] / m[3] + (x - m[k] / m[3]) * faktor)); }
  for (let i = 0; i < idx.length; i += 3) if (nr.get(wurzel(idx[i])) % jedes === 0) behalten.push(idx[i], idx[i + 1], idx[i + 2]);
  neu.setIndex(behalten);
  return neu;
}

export function holeTeile(natur, name) {
  const o = natur.getObjectByName(name);
  if (!o) throw new Error(`Modell fehlt: ${name}`);
  o.updateMatrixWorld(true);
  const teile = [];
  o.traverse((x) => {
    if (!x.isMesh) return;
    const laub = istLaub(x.material.name);
    if (!x.userData.geo) {
      x.userData.geo = laub ? kroneFormen(x.geometry) : x.geometry.clone();
      if (!laub) x.userData.geo.deleteAttribute('color');
    }
    if (!x.userData.fern) x.userData.fern = laub ? ausduennen(x.userData.geo) : x.userData.geo;
    teile.push({ geo: x.userData.geo, fern: x.userData.fern, mat: pflanzenMaterial(x.material) });
  });
  return teile;
}

// Sammelt Instanzen je Modell und 30-m-Abschnitt; Abschnitte hinter der Kamera werden nicht gezeichnet
function sammler(scene, natur) {
  const listen = new Map(), alle = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler(), sk = new THREE.Vector3(), p = new THREE.Vector3();
  return {
    setze(name, d, s, gr, { y = 0, rot = 0, kipp = 0, schatten = true } = {}) {
      const k = `${name}|${Math.floor(s / 30)}|${schatten}`;
      if (!listen.has(k)) listen.set(k, []);
      p.set(K.pfadX(s) + d, K.hoehe(d, s) + y, -s);
      q.setFromEuler(e.set(kipp, rot, kipp * 0.6));
      listen.get(k).push(new THREE.Matrix4().compose(p, q, sk.setScalar(gr)));
    },
    fertig(sicht) {
      for (const [k, ms] of listen) {
        const [name, band, schatten] = k.split('|');
        for (const { geo, fern, mat } of holeTeile(natur, name)) {
          const neu = (g) => {
            const im = new THREE.InstancedMesh(g, mat, ms.length);
            ms.forEach((m, i) => im.setMatrixAt(i, m));
            im.computeBoundingSphere();
            im.receiveShadow = true;
            scene.add(im);
            return im;
          };
          const nah = neu(geo), weit = fern === geo ? null : neu(fern);
          (weit || nah).castShadow = schatten === 'true';
          if (weit) { // Schatten wirft immer die einfache Fassung; im Bild erscheint sie nur in der Ferne
            weit.onBeforeShadow = () => { weit.count = ms.length; };
            weit.onAfterShadow = () => { weit.count = weit.userData.bild; };
          }
          alle.push({ nah, weit, n: ms.length, a: band * 30, b: band * 30 + 30, sicht });
        }
      }
      listen.clear();
    },
    zeige(s) {
      for (const x of alle) {
        const da = x.b > s - 25 && x.a < s + x.sicht, fern = x.weit && x.a > s + 38;
        x.nah.visible = da && !fern && x.b > s - 6;
        if (x.weit) { x.weit.visible = da; x.weit.userData.bild = x.weit.count = fern ? x.n : 0; }
      }
    },
  };
}

// Freie Flächen für Auftritte (keine Bäume): [s von, s bis, d von, d bis]
const freieFlaechen = (WELT) => [
  ...WELT.HERDEN.map(([t]) => [K.S(t) - 25, K.S(t) + 22, -45, 45]), // Herden und Felsen
  [K.FLUSS - 17, K.FLUSS + 17, -60, 60],
  ...WELT.KANONEN.map((t) => [K.S(t) - 13, K.S(t) + 18, -13, 13]),
  [K.S(WELT.PILZWALD[0]) - 4, K.S(WELT.PILZWALD[1]) + 4, -23, 23],
  ...(WELT.TREX_T ? [[K.S(WELT.TREX_T) - 9, K.S(WELT.TREX_T) + 11, 0, 40]] : []),
  ...(WELT.DRACHE ? [[K.S(WELT.DRACHE.von) - 4, K.S(WELT.DRACHE.bis) + 6, -13, 13]] : []), // Platz für die Flügel
  [K.ENDE - 14, K.ENDE + 26, -15, 15], // Ziel
];
const frei = (d, s, r = 0) => FREI.some(([a, b, c, e]) => s > a - r && s < b + r && d > c - r && d < e + r);

function pflanzen(scene, natur) {
  const viel = (K.ENDE + 60) / 265; // Dichte unabhängig von der Länge des Levels
  const rnd = K.zufall(42), w = (l) => l[Math.floor(rnd() * l.length)], um = () => rnd() * 6.283;
  const baum = sammler(scene, natur), klein = sammler(scene, natur);
  const plaetze = [];
  const passt = (d, s, r) => { if (plaetze.some(([a, b, c]) => Math.hypot(a - d, b - s) < r + c)) return false; plaetze.push([d, s, r]); return true; };
  const BAEUME = [['CommonTree_1', 1.0], ['CommonTree_3', 0.9], ['CommonTree_5', 1.05], ['CommonTree_1', 1.15], ['CherryBlossom_1', 0.62], ['CherryBlossom_3', 0.6], ['Birch_1', 0.66], ['Birch_3', 0.7], ['TallThick_1', 0.62], ['Pine_1', 1.15], ['Pine_3', 1.2], ['TwistedTree_1', 0.5]];
  for (let i = 0; i < 2600 * viel; i++) {
    const s = -20 + rnd() * (S1 - 25), ad = 7.5 + 62 * rnd() ** 1.35, d = rnd() < 0.5 ? -ad : ad;
    if (frei(d, s, 2) || K.flussAbstand(d, s) < 13) continue;
    if (K.rauschen(d / 16 + 20, s / 16) < 0.42 && ad > 11) continue; // Lichtungen
    if (!passt(d, s, ad < 14 ? 3.4 : 2.7)) continue;
    const [n, g] = w(BAEUME);
    baum.setze(n, d, s, g * (0.8 + 0.5 * rnd()), { y: -0.1, rot: um(), kipp: (rnd() - 0.5) * 0.12, schatten: ad < 34 });
  }
  for (let i = 0; i < 420 * viel; i++) {
    const s = -10 + rnd() * (GRAS_BIS + 10), ad = 4.6 + 26 * rnd() ** 1.6, d = rnd() < 0.5 ? -ad : ad;
    if (frei(d, s, 1) || K.flussAbstand(d, s) < 9.5 || !passt(d, s, 0.9)) continue;
    const n = w(['Bush_Common_Flowers', 'Bush_Large_Flowers', 'Bush_Large_Flowers', 'Bush_Long_1', 'Bush_Common', 'Rock_Medium_1', 'Rock_Medium_3', 'Rock_Big_2']);
    const g = { Bush_Common_Flowers: 0.95, Bush_Large_Flowers: 0.55, Bush_Long_1: 0.8, Bush_Common: 0.9, Rock_Medium_1: 0.45, Rock_Medium_3: 0.45, Rock_Big_2: 0.4 }[n];
    klein.setze(n, d, s, g * (0.7 + 0.7 * rnd()), { y: -0.08, rot: um() });
  }
  // Blumen in Nestern gleicher Art, dicht am Weg
  for (let i = 0; i < 210 * viel; i++) {
    const s0 = -6 + rnd() * (GRAS_BIS), ad = 3.3 + 13 * rnd() ** 1.5, d0 = rnd() < 0.5 ? -ad : ad;
    const n = w(['Flower_1_Group', 'Flower_2_Group', 'Flower_3_Group', 'Flower_4_Group', 'Flower_7_Group', 'Flower_6', 'Clover_1', 'Fern_1', 'Mushroom_RedCap', 'Flower_3_Group', 'Flower_2_Group']);
    for (let k = 0, m = n === 'Mushroom_RedCap' || n === 'Fern_1' ? 1 : 3 + Math.floor(rnd() * 4); k < m; k++) {
      const d = d0 + (rnd() - 0.5) * 2.4, s = s0 + (rnd() - 0.5) * 2.4;
      if (Math.abs(d) < 3 || K.flussAbstand(d, s) < 9.5) continue;
      klein.setze(n, d, s, (n === 'Mushroom_RedCap' ? 0.55 : n === 'Fern_1' ? 0.7 : 0.48) * (0.75 + 0.5 * rnd()), { rot: um(), schatten: false });
    }
  }
  // Trittsteine und Kiesel auf dem Weg
  for (let s = -4; s < K.ENDE + 10; s += 2.2 + rnd() * 2.5) {
    if (K.flussAbstand(0, s) < K.BRUECKE + 1) continue;
    klein.setze(w(['RockPath_Round_Wide', 'RockPath_Round_Small_1', 'RockPath_Round_Small_2']), (rnd() - 0.5) * 3, s, 0.55 + rnd() * 0.3, { y: 0.02, rot: um(), schatten: false });
  }
  // Felsen am Ufer und am Wasserfall
  for (let i = 0; i < 46; i++) {
    const d = -44 + rnd() * 90, seite = rnd() < 0.5 ? -1 : 1, s = K.FLUSS + 5 * Math.sin(d / 17) + seite * (7 + rnd() * 2.5);
    if (Math.abs(d) < 3.6) continue;
    klein.setze(w(['Rock_Medium_1', 'Rock_Medium_3', 'Rock_Big_1']), d, s, 0.25 + rnd() * 0.4, { y: -0.2, rot: um() });
  }
  for (const [ds, g] of [[-10, 2.2], [10, 2.0], [-15, 1.7], [15, 1.9]]) klein.setze('Rock_Big_1', -46, K.FLUSS - 1.8 + ds, g, { y: -1, rot: ds });
  baum.fertig(190);
  klein.fertig(58);
  return (s) => { baum.zeige(s); klein.zeige(s); };
}

// ---------------------------------------------------------------- Kulisse: ferne Berge, Wolken, Ballons
function kulisse(scene, req) {
  const rnd = K.zufall(5), mitteS = K.ENDE / 2, mehr = Math.max(0, mitteS - 103); // Ring wächst mit der Strecke
  const huegel = [];
  const farbe = new THREE.Color();
  for (let i = 0; i < 46; i++) {
    const w = (i / 46) * 6.283 + rnd() * 0.1, fern = i % 2, r = (fern ? 420 : 290) + mehr + rnd() * 50;
    const g = new THREE.SphereGeometry(1, 32, 16, 0, 6.283, 0, Math.PI / 2);
    const h = (fern ? 95 : 42) * (0.6 + rnd() * 0.8), b = (fern ? 62 : 58) * (1 + mehr / 330) * (0.8 + rnd() * 0.5);
    const p = g.attributes.position, col = [];
    for (let k = 0; k < p.count; k++) { // Glockenform, oben heller (ferne Gipfel mit Schneekappe)
      const y = p.getY(k), rr = Math.hypot(p.getX(k), p.getZ(k));
      const yy = fern ? y ** 0.8 * (1 - 0.25 * rr) : y;
      p.setXYZ(k, p.getX(k) * b * (fern ? 1.1 - 0.35 * y : 1), yy * h - 8, p.getZ(k) * b * (fern ? 1.1 - 0.35 * y : 1));
      if (fern) farbe.set('#5b8fd0').lerp(new THREE.Color('#ffffff'), K.smooth(0.72, 0.8, y + 0.06 * Math.sin(k * 1.7)));
      else farbe.set('#4fae3f').lerp(new THREE.Color('#a8dc4e'), y);
      col.push(farbe.r, farbe.g, farbe.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    huegel.push(g.translate(Math.sin(w) * r, 0, -mitteS + Math.cos(w) * r));
  }
  const berge = new THREE.Mesh(mergeGeometries(huegel), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  berge.frustumCulled = false;
  scene.add(berge);

  // Wolken: Büschel aus runden Wolkenmodellen
  const wolkenMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#d9e8fb', emissiveIntensity: 0.80, fog: false });
  const wolken = new THREE.Group();
  const formen = ['Cloud_1', 'Cloud_2', 'Cloud_3'].map((n) => { const g = req.getObjectByName(n); let geo; g.traverse((o) => { if (o.isMesh) geo = o.geometry; }); return geo; });
  const mats = formen.map(() => []);
  const o = new THREE.Object3D();
  for (let i = 0; i < 26; i++) {
    const w = (i / 26) * 6.283 + rnd() * 0.2, r = 190 + mehr + rnd() * 190, x = Math.sin(w) * r, z = -mitteS + Math.cos(w) * r, y = 62 + rnd() * 75, g = 7 + rnd() * 8;
    for (let k = 0; k < 5; k++) {
      o.position.set(x + (k - 2) * g * 1.25 + rnd() * g * 0.5, y + rnd() * g * 0.5 - Math.abs(k - 2) * g * 0.25, z + (rnd() - 0.5) * g);
      o.rotation.set(0, rnd() * 6.3, 0);
      o.scale.setScalar(g * (1 - 0.2 * Math.abs(k - 2)));
      o.updateMatrix();
      mats[Math.floor(rnd() * 3)].push(o.matrix.clone());
    }
  }
  formen.forEach((geo, i) => {
    const im = new THREE.InstancedMesh(geo, wolkenMat, mats[i].length);
    mats[i].forEach((m, k) => im.setMatrixAt(k, m));
    im.frustumCulled = false;
    wolken.add(im);
  });
  scene.add(wolken);

  // Heißluftballons
  const PAL = [['#ff3b3b', '#ffffff'], ['#ff8a00', '#ffe14d'], ['#7a3cff', '#ff7ad1'], ['#0099ff', '#ffffff'], ['#16b364', '#ffe14d'], ['#ff2e88', '#ffd1e8'], ['#00b8c4', '#fff3b0']];
  const profil = [];
  for (let i = 0; i <= 24; i++) { const u = i / 24, a = u * Math.PI * 0.86; profil.push(new THREE.Vector2(Math.max(0.001, Math.sin(a) * (3.1 - 0.5 * u)), 3.2 * Math.cos(a) + (u > 0.6 ? -(u - 0.6) * 2.2 : 0))); }
  const ballons = [];
  for (let i = 0; 42 + i * 30 < K.ENDE + 20; i++) {
    const pal = PAL[i % PAL.length], g = new THREE.LatheGeometry(profil.slice().reverse(), 64), col = [], uv = g.attributes.uv, p = g.attributes.position;
    for (let k = 0; k < uv.count; k++) {
      const streifen = Math.floor(uv.getX(k) * 16 + 0.001) % 2;
      farbe.set(pal[streifen]);
      col.push(farbe.r, farbe.g, farbe.b);
      const wulst = 1 + 0.035 * Math.abs(Math.sin(uv.getX(k) * Math.PI * 16));
      p.setX(k, p.getX(k) * wulst); p.setZ(k, p.getZ(k) * wulst);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const gr = new THREE.Group();
    gr.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide })));
    const korb = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.9, 1.1, 4, 0.2), new THREE.MeshStandardMaterial({ color: '#b26a2c', roughness: 0.8 }));
    korb.position.y = -5.4;
    gr.add(korb);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const seil = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.6), korb.material);
      seil.position.set(x * 0.55, -4.4, z * 0.55);
      gr.add(seil);
    }
    const seite = i % 2 ? 1 : -1, sB = 42 + i * 30;
    gr.userData = { x: K.pfadX(sB) + seite * (20 + 9 * (i % 3)), y: 17 + (i % 3) * 6, z: -sB, ph: i };
    gr.scale.setScalar(1.25);
    scene.add(gr);
    ballons.push(gr);
  }
  return (t) => {
    wolken.position.x = t * 0.9;
    for (const b of ballons) {
      const u = b.userData;
      b.position.set(u.x + t * 0.25, u.y + Math.sin(t * 0.8 + u.ph) * 1.1 + t * 0.12, u.z);
      b.rotation.set(Math.sin(t * 0.7 + u.ph) * 0.05, t * 0.12 + u.ph, 0);
    }
  };
}

// ---------------------------------------------------------------- Brücke und Zaun
function bauten(scene, level) {
  const holz = (f) => new THREE.MeshStandardMaterial({ color: f, roughness: 0.7 });
  const bretterGeo = new RoundedBoxGeometry(5.4, 0.2, 0.62, 3, 0.08), n = 30;
  const bretter = new THREE.InstancedMesh(bretterGeo, holz('#ffffff'), n);
  const o = new THREE.Object3D(), c = new THREE.Color(), rnd = K.zufall(9);
  const L = K.BRUECKE, sB = Array.from({ length: n }, (_, i) => K.FLUSS - L + 0.35 + (i * (2 * L - 0.7)) / (n - 1));
  sB.forEach((_, i) => bretter.setColorAt(i, c.set(['#d98b45', '#e8a05a', '#c97a38'][i % 3]).multiplyScalar(0.9 + rnd() * 0.2)));
  bretter.castShadow = bretter.receiveShadow = true;
  bretter.frustumCulled = false;
  scene.add(bretter);
  for (const seite of [-1, 1]) {
    const pkt = [];
    for (let i = 0; i <= 8; i++) {
      const s = K.FLUSS - L + (i * 2 * L) / 8, y = K.pfadY(s) + K.deck(s);
      const pf = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 1.25, 6, 16), holz('#ff5a3c'));
      pf.position.set(K.pfadX(s) + seite * 2.65, y + 0.55, -s);
      pf.castShadow = true;
      const kugel = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 14), holz('#fff2d6'));
      kugel.position.copy(pf.position).y += 0.86;
      kugel.castShadow = true;
      scene.add(pf, kugel);
      pkt.push(new THREE.Vector3(pf.position.x, y + 0.95, -s));
      if (i < 8) { const m = s + L / 8; pkt.push(new THREE.Vector3(K.pfadX(m) + seite * 2.65, K.pfadY(m) + K.deck(m) + 0.72, -m)); }
    }
    const seil = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pkt), 120, 0.075, 8), holz('#ffe2a8'));
    seil.castShadow = true;
    const traeger = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sB.filter((_, i) => i % 3 === 0 || i === n - 1).map((s) => new THREE.Vector3(K.pfadX(s) + seite * 2.2, K.pfadY(s) + K.deck(s) - 0.32, -s))), 60, 0.2, 10), holz('#a85f2a'));
    traeger.castShadow = true;
    scene.add(seil, traeger);
  }
  // Zaun aus runden, bunten Pfosten (abschnittsweise)
  const orte = [];
  const zaunFrei = (s) => K.flussAbstand(0, s) > 13 && level.HERDEN.every(([t]) => Math.abs(s - K.S(t)) > 13) && (!level.TREX_T || Math.abs(s - K.S(level.TREX_T)) > 9)
    && [level.KOENIG, level.DRACHE].every((x) => !x || s < K.S(x.von) || s > K.S(x.bis))
    && level.HINDERNISSE.every((h) => !['stamm', 'balken', 'schlauch', 'pendel', 'walze', 'blume', 'tunnel'].includes(h.art) || Math.abs(s - K.S(h.t)) > (h.art === 'tunnel' ? 6 : 1.2));
  for (let a = 8, i = 0; a < K.ENDE - 26; a += 20 + rnd() * 6, i++) for (let s = a, b = a + 13 + rnd() * 8; s <= b; s += 0.62) if (zaunFrei(s)) orte.push([i % 2 ? -3.15 : 3.15, s]);
  for (const seite of [-1, 1]) for (let s = K.ENDE - 24; s <= K.ENDE - 9; s += 0.62) orte.push([seite * 3.15, s]);
  const pfosten = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.21, 0.62, 6, 16), holz('#ffffff'), orte.length);
  orte.forEach(([d, s], i) => {
    o.position.set(K.pfadX(s) + d, K.hoehe(d, s) + 0.26 + 0.09 * Math.sin(i * 1.9), -s);
    o.rotation.set((rnd() - 0.5) * 0.1, 0, (rnd() - 0.5) * 0.1);
    o.updateMatrix();
    pfosten.setMatrixAt(i, o.matrix);
    pfosten.setColorAt(i, c.set(['#fff4dc', '#ffcf3f', '#fff4dc', '#ff6a4d'][i % 4]));
  });
  pfosten.castShadow = pfosten.receiveShadow = true;
  scene.add(pfosten);
  // Bretter federn unter den Läufern
  return (t, laeufer) => {
    sB.forEach((s, i) => {
      let y = 0;
      for (const [ls, lift] of laeufer) y -= 0.13 * Math.exp(-(((s - ls) / 0.9) ** 2)) * (lift > 0.1 ? 0 : 1);
      y += 0.04 * Math.sin(t * 7 + i * 1.3) * Math.exp(-(((s - laeufer[0][0]) / 5) ** 2));
      o.position.set(K.pfadX(s), K.pfadY(s) + K.deck(s) - 0.1 + y, -s);
      o.rotation.set((K.deck(s + 0.1) + K.pfadY(s + 0.1) - K.deck(s - 0.1) - K.pfadY(s - 0.1)) / 0.2, 0, y * 0.4 * (i % 2 ? 1 : -1));
      o.updateMatrix();
      bretter.setMatrixAt(i, o.matrix);
    });
    bretter.instanceMatrix.needsUpdate = true;
  };
}

export function baueWelt({ scene, renderer, natur, req, level }) {
  S1 = K.ENDE + 150;
  GRAS_BIS = K.ENDE + 45;
  FREI = freieFlaechen(level.EIGENE_WELT ? level : LEVELS[0]);
  const rausch = rauschTextur();
  scene.fog = new THREE.Fog(HORIZONT, 55, 520);
  const dom = himmel(scene, renderer);
  boden(scene, rausch);
  wasser(scene, rausch);
  const grasZeige = gras(scene, rausch);
  const pflanzenZeige = pflanzen(scene, natur);
  const kulisseZeit = kulisse(scene, req);
  const bautenZeit = bauten(scene, level);
  const sonne = new THREE.DirectionalLight('#ffedc9', 3.6);
  sonne.castShadow = true;
  sonne.shadow.mapSize.set(4096, 4096);
  const R = 34;
  Object.assign(sonne.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 220 });
  sonne.shadow.normalBias = 0.05;
  sonne.shadow.bias = -0.0009;
  sonne.shadow.radius = 2.2;
  scene.add(sonne, sonne.target);
  const lichtBasis = new THREE.Matrix4().lookAt(SONNE, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), inv = lichtBasis.clone().invert();
  const z = new THREE.Vector3();
  return (t, camera, laeufer) => {
    const s = K.S(t);
    uZeit.value = t;
    dom.position.copy(camera.position);
    grasZeige(s);
    pflanzenZeige(s);
    kulisseZeit(t);
    bautenZeit(t, laeufer);
    // Schattenausschnitt vor der Kamera, auf Texel gerastet (kein Flimmern)
    K.ort(z, 0, s + 24).applyMatrix4(inv);
    const texel = (2 * R) / 4096;
    z.x = Math.round(z.x / texel) * texel;
    z.y = Math.round(z.y / texel) * texel;
    z.applyMatrix4(lichtBasis);
    sonne.target.position.copy(z);
    sonne.position.copy(z).addScaledVector(SONNE, 110);
  };
}
