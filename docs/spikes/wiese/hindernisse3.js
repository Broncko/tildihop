// Neue Hindernisse von Level 3: Geysir (ausweichen), Schnappblume (springen), Kriechtunnel und Donnerwalze (hinlegen).
// Zum Hinlegen bleiben unten nur etwa 65 cm frei: geduckt (Kamera 0,72 m) passt man sichtbar nicht hindurch.
// Alles ist eine Funktion der Zeit; h.r = Seite, zu der man ausweicht (−1 links, 1 rechts).
import * as THREE from 'three';
import * as K from './strecke.js';
import { uZeit } from './welt.js';

const { ort, smooth, clamp, mix } = K;
const PI = Math.PI;
export const FREI_UNTEN = 0.65;

const farbig = (g, f) => { // Eckenfarbe, damit viele Teile ein Mesh werden können
  const n = g.attributes.position.count, col = new Float32Array(n * 3), c = new THREE.Color(f);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
};

export function baueHindernisse3({ scene, partikel, lack, schatten, stamm, wolke, staubBei, seitlich, szenen, klaenge }) {
  const v = new THREE.Vector3(), kugel = (r, n = 28) => new THREE.SphereGeometry(r, n, Math.round(n * 0.7));

  // ------------------------------------------------ Geysir: Becken blubbert, dann schießt Wasser hoch
  const strahlMat = new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { uZeit },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; varying vec3 vN; uniform float uZeit;
      void main(){
        float a = sin(vUv.x * 44.0 + sin(vUv.y * 5.0 - uZeit * 9.0) * 1.6), b = sin(vUv.x * 25.0 + 1.3 + vUv.y * 9.0 - uZeit * 17.0);
        float schaum = smoothstep(0.35, 0.95, a * 0.55 + b * 0.55) + smoothstep(0.72, 1.0, vUv.y) + smoothstep(0.12, 0.0, vUv.y);
        float rand = pow(1.0 - abs(vN.z), 1.5);
        vec3 c = mix(vec3(0.10, 0.62, 0.95), vec3(1.05), clamp(schaum * 0.8 + rand * 0.6, 0.0, 1.0));
        gl_FragColor = vec4(c, 0.86 * smoothstep(1.0, 0.86, vUv.y));
        #include <colorspace_fragment>
      }`,
  });
  const steinMat = lack('#b9876a', 0.75), beckenMat = lack('#39c8f2', 0.08, { emissive: '#0b8fd0', emissiveIntensity: 0.35 });
  function geysir(h, s) {
    [[0.95, 0, 0.8, 5.4], [2.05, 1.5, 0.62, 4.2]].forEach(([d, ds, r, H], nr) => {
      const dG = -h.r * d, sG = s + ds, becken = new THREE.Group(), aus = h.t - 1.25 + nr * 0.12;
      for (let i = 0; i < 11; i++) {
        const w = (i / 11) * 2 * PI, stein = new THREE.Mesh(kugel(0.26 + 0.07 * (i % 3), 16), steinMat);
        stein.position.set(Math.sin(w) * r * 1.12, 0.1, Math.cos(w) * r * 1.12);
        stein.scale.set(1.1, 0.85, 1);
        becken.add(stein);
      }
      const wasser = new THREE.Mesh(new THREE.SphereGeometry(r * 1.05, 36, 12, 0, 2 * PI, 0, PI / 2), beckenMat);
      becken.add(wasser);
      ort(becken.position, dG, sG, 0.02);
      scene.add(schatten(becken));
      const profil = Array.from({ length: 25 }, (_, i) => { const u = i / 24; return new THREE.Vector2(r * (0.62 + 0.16 * Math.sin(u * 9) * u + 0.75 * u ** 5), u); });
      const strahl = new THREE.Mesh(new THREE.LatheGeometry(profil, 48), strahlMat);
      ort(strahl.position, dG, sG, 0.1);
      scene.add(strahl);
      szenen.push((t) => {
        becken.visible = t > h.t - 11 && t < h.t + 1;
        const blub = smooth(h.t - 6, aus, t) * (t < aus ? 1 : 0.3);
        wasser.scale.set(1, 0.28 + 0.13 * blub * Math.sin(t * 13 + nr) + 0.12 * blub, 1);
        const hoch = smooth(aus, aus + 0.28, t) * (1 - smooth(h.t + 0.9, h.t + 1.4, t));
        if (!(strahl.visible = hoch > 0.01)) return;
        const puls = 1 + 0.05 * Math.sin(t * 21 + nr);
        strahl.scale.set(puls, H * hoch * (1 + 0.04 * Math.sin(t * 17)), puls);
      });
      for (let t = h.t - 5; t < aus; t += 0.11) partikel.stoss('tropfen', t, ort(v, dG, sG, 0.25), { n: 2, v: [0.9, 1.2, 2 + 2 * smooth(h.t - 5, aus, t)], g: 9, leben: 0.6, gr: 0.11, farben: ['#ffffff', '#8fe0ff'], streu: r * 0.5 });
      for (let t = aus; t < h.t + 0.9; t += 0.07) {
        partikel.stoss('tropfen', t, ort(v, dG, sG, H * 0.92), { n: 7, v: [3.4, 0.5, 3.5], g: 11, leben: 1.1, gr: 0.15, farben: ['#ffffff', '#c8f3ff', '#7fdcff'], streu: 0.4 });
        partikel.stoss('staub', t, ort(v, dG, sG, H * 0.95), { n: 1, v: [1.4, 0.4, 1.6], g: 1.5, leben: 0.7, gr: 0.55, farben: ['#ffffff', '#e6f8ff'], hell: 1.7, streu: 0.3 });
      }
      partikel.stoss('staub', aus, ort(v, dG, sG, 0.4), { n: 16, v: [4, 0.5, 2.5], g: 1, leben: 0.8, gr: 0.5, farben: ['#ffffff', '#dff7ff'], hell: 1.7, brems: 1.5 });
      if (!nr) klaenge.push({ t: aus, k: 'crash' });
    });
    seitlich({ ...h, art: 'kugeln', vorn: 1.5 });
  }

  // ------------------------------------------------ Schnappblume: Ranke wächst quer über den Weg, der Kopf schnappt am Boden
  const gruen = lack('#35b43a', 0.45), dorn = lack('#fff0c8', 0.4), pink = lack('#ff4fa0', 0.38), lila = lack('#8a2be2', 0.4), zahnMat = lack('#ffffff', 0.25), rachen = lack('#7a123f', 0.6, { side: THREE.DoubleSide });
  const blatt = new THREE.SphereGeometry(0.5, 24, 14).scale(1, 0.16, 0.5).translate(0.42, 0, 0);
  function blume(h, s) {
    const wurzel = new THREE.Group();
    ort(wurzel.position, 0, s, 0);
    scene.add(wurzel);
    const linie = new THREE.CatmullRomCurve3([[4.6, -0.5, -0.5], [3.7, 0.55, -0.3], [2.6, 0.32, 0.1], [1.4, 0.38, -0.12], [0, 0.3, 0.1], [-1.4, 0.38, -0.1], [-2.6, 0.3, 0.1], [-3.4, 0.55, -0.1], [-4.1, 1.2, 0]].map((p) => new THREE.Vector3(...p)));
    // Boden folgt dem Gelände neben dem Weg
    for (const p of linie.points) p.y += K.laufY(p.x, s - p.z) - K.laufY(0, s);
    const N = 150, M = 14, ranke = new THREE.Mesh(new THREE.TubeGeometry(linie, N, 0.24, M), gruen);
    wurzel.add(schatten(ranke));
    const am = []; // Dornen und Blätter erscheinen, sobald die Ranke sie erreicht
    for (let i = 0; i < 15; i++) {
      const u = 0.12 + (i / 15) * 0.84, blattig = i % 3 === 1, m = new THREE.Mesh(blattig ? blatt : new THREE.ConeGeometry(0.09, 0.3, 14), blattig ? gruen : dorn);
      linie.getPoint(u, m.position);
      if (blattig) m.rotation.set(0.5, (i % 2 ? 1 : -1) * 1.3 + PI / 2, 0.5);
      else { const w = (i % 5) * 0.7 - 1.4; m.rotation.x = w * 0.5; m.position.y += 0.3 * Math.cos(w * 0.5); m.position.z += 0.3 * Math.sin(w * 0.5); }
      m.userData.u = u;
      wurzel.add(schatten(m));
      am.push(m);
    }
    // Kopf: zwei Halbkugeln mit Zähnen, dahinter Blütenblätter
    const kopf = new THREE.Group(), kiefer = [1, -1].map((o) => {
      const g = new THREE.Group(), schale = new THREE.Mesh(new THREE.SphereGeometry(0.62, 36, 20, 0, 2 * PI, 0, PI / 2), pink), innen = new THREE.Mesh(new THREE.SphereGeometry(0.57, 28, 16, 0, 2 * PI, 0, PI / 2), rachen);
      g.add(schale, innen);
      for (let i = 0; i < 5; i++) { const w = (i - 2) * 0.55, z = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 14), zahnMat); z.position.set(Math.sin(w) * 0.55, -0.08, Math.cos(w) * 0.55); z.rotation.x = PI; g.add(z); }
      for (let i = 0; i < 5; i++) { const w = i * 1.25 + 0.4, p = new THREE.Mesh(kugel(0.1, 16), zahnMat); p.position.set(Math.sin(w) * 0.42, 0.44, Math.cos(w) * 0.42); p.scale.set(1, 0.5, 1); g.add(p); }
      g.scale.set(1, o, 1); // Unterkiefer gespiegelt
      kopf.add(g);
      return g;
    });
    kiefer[1].scale.y = -0.8;
    for (let i = 0; i < 9; i++) { const w = (i / 9) * 2 * PI, p = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14).scale(0.62, 1.25, 0.25), i % 2 ? lila : lack('#b25cff', 0.4)); p.position.set(Math.sin(w) * 0.62, Math.cos(w) * 0.62, -0.38); p.rotation.z = -w; kopf.add(p); }
    for (const x of [-0.24, 0.24]) { const a = new THREE.Mesh(kugel(0.16, 20), zahnMat), q = new THREE.Mesh(kugel(0.085, 16), lack('#1a1020', 0.15)); a.position.set(x, 0.52, 0.3); q.position.set(x * 0.95, 0.55, 0.42); kiefer[0].add(a, q); }
    wurzel.add(schatten(kopf));
    szenen.push((t) => {
      if (!(wurzel.visible = t > h.t - 4.2 && t < h.t + 1.2)) return;
      const w = smooth(h.t - 4.0, h.t - 2.5, t);
      ranke.geometry.setDrawRange(0, Math.floor(N * w) * M * 6);
      for (const m of am) m.scale.setScalar(Math.max(0.001, smooth(m.userData.u, m.userData.u + 0.12, w * 1.12)));
      const auf = smooth(h.t - 3.0, h.t - 2.4, t), biss = Math.abs(Math.sin((t - h.t) * 5.5));
      kopf.scale.setScalar(Math.max(0.001, auf * (1 + 0.12 * Math.sin(clamp((t - h.t + 2.4) / 0.4) * PI))));
      kopf.position.set(0.18 * Math.sin(t * 4), 0.6 + 0.08 * biss, 0.42);
      kopf.rotation.set(0.1, 0.25 * Math.sin(t * 4), 0.08 * Math.sin(t * 6));
      kiefer[0].rotation.x = -0.75 * biss;
      kiefer[1].rotation.x = 0.35 * biss;
    });
    for (let i = 0; i < 12; i++) staubBei(h.t - 4 + i * 0.125, linie.getPoint(i / 12).x, s, 4, 0.26, ['#c98d4c', '#8fd04a', '#fff1d8']);
    partikel.stoss('blatt', h.t - 2.8, ort(v, 0, s, 0.5), { n: 40, v: [3, 2, 6], g: 8, leben: 1.1, gr: 0.2, farben: ['#ff7ad1', '#b25cff', '#5fc62d'], streu: 0.5 });
  }

  // ------------------------------------------------ Kriechtunnel: eine schlafende Riesenraupe, man kriecht unter ihr durch
  function tunnel(h, sH) {
    const s = sH + 2; // Eingang erst kurz vor dem Hindernispunkt: Wer zu spät liegt, steckt nicht im Gesicht
    const raupe = new THREE.Group(), R = 2.05, r = 0.72, hoch = (FREI_UNTEN + 0.42) / (R - r), F = ['#ffcf2e', '#7be04a', '#2fc6ff', '#ff7ad1', '#ff8a1f', '#7be04a', '#ffcf2e'];
    const ringe = F.map((f, i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(R, r, 26, 60, PI), lack(f, 0.36, { emissive: f, emissiveIntensity: 0.12 })), sR = s - 2.3 + i * 0.78;
      m.scale.y = hoch;
      ort(m.position, 0, sR, -0.42);
      scene.add(schatten(m));
      for (const x of [-1, 1]) for (const [dx, fz] of [[R + 0.15, 0.26]]) { // Füßchen
        const fuss = new THREE.Mesh(kugel(fz, 18), lack('#ff5a3c', 0.4));
        ort(fuss.position, x * (dx + 0.5), sR, 0.1);
        fuss.scale.set(1.3, 0.8, 1);
        scene.add(schatten(fuss));
      }
      return { m, i };
    });
    // Gesicht über dem Eingang
    const o = (m, x, y, z, sx = 1, sy = 1, sz = 1) => { m.position.set(x, y, z); m.scale.set(sx, sy, sz); raupe.add(m); return m; };
    const haut = lack('#8fe85a', 0.36), weiss = lack('#ffffff', 0.2), dunkel = lack('#1a1020', 0.12), rosa = lack('#ff8fb8', 0.5);
    o(new THREE.Mesh(kugel(1, 48), haut), 0, 1.95, 0.1, 1.55, 1.08, 0.85);
    const lider = [];
    for (const x of [-0.55, 0.55]) {
      o(new THREE.Mesh(kugel(0.36, 28), weiss), x, 2.2, 0.72);
      o(new THREE.Mesh(kugel(0.21, 24), dunkel), x * 0.94, 2.16, 0.95);
      o(new THREE.Mesh(kugel(0.07, 14), weiss), x * 0.94 + 0.07, 2.26, 1.14);
      lider.push(o(new THREE.Mesh(new THREE.SphereGeometry(0.39, 28, 16, 0, 2 * PI, 0, PI / 2), lack('#6cc93e', 0.4)), x, 2.2, 0.72));
      o(new THREE.Mesh(kugel(0.2, 20), rosa), x * 1.95, 1.82, 0.72, 1, 0.7, 0.4);
      const fuehler = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(x * 0.8, 2.85, 0), new THREE.Vector3(x * 1.1, 3.5, 0), new THREE.Vector3(x * 2, 3.7, 0.1), ), 20, 0.07, 10), haut);
      raupe.add(fuehler);
      o(new THREE.Mesh(kugel(0.2, 20), lack('#ff5a3c', 0.3)), x * 2, 3.72, 0.1);
    }
    o(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 12, 40, PI * 0.8).rotateZ(PI + PI * 0.1), dunkel), 0, 1.86, 0.93, 1, 0.7, 1);
    ort(raupe.position, 0, s - 2.75, 0);
    scene.add(schatten(raupe));
    // Seiten: Kissen, damit man nicht vorbeiläuft
    for (const x of [-1, 1]) for (let k = 0; k < 2; k++) {
      const m = new THREE.Mesh(kugel(0.75, 28), lack(k ? '#ff7ad1' : '#ffffff', 0.4));
      ort(m.position, x * (3.2 + k * 0.75), s - 2.1 + k * 0.5, 0.35);
      scene.add(schatten(m));
    }
    szenen.push((t) => {
      const an = t > h.t - 12 && t < h.t + 2;
      raupe.visible = an;
      for (const { m, i } of ringe) { m.visible = an; const w = 1 + 0.025 * Math.sin(t * 3 - i * 0.7); m.scale.set(w, hoch * (2 - w), 1.08); }
      raupe.position.y = K.laufY(0, s - 2.75) + 0.03 * Math.sin(t * 3);
      raupe.rotation.z = 0.03 * Math.sin(t * 1.7);
      const zu = Math.abs((t * 0.45) % 1 - 0.5) < 0.05 ? 1 : 0.28; // schläfrig, blinzelt
      for (const l of lider) l.rotation.x = mix(-0.5, 1.2, zu);
    });
  }

  // ------------------------------------------------ Donnerwalze: dreht sich knapp über dem Boden, Blitze zucken
  function walzenBild() {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    const g = c.getContext('2d');
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#5a3fd6' : '#3a2a9c'; g.fillRect(i * 128, 0, 128, 512); }
    g.fillStyle = '#ffe14d'; g.strokeStyle = '#ff9d00'; g.lineWidth = 9; g.lineJoin = 'round';
    for (let i = 0; i < 8; i++) for (const y of [i % 2 ? 60 : 190, i % 2 ? 316 : 446]) {
      g.beginPath();
      for (const [x, z] of [[12, -56], [-34, 10], [-4, 10], [-16, 60], [36, -12], [6, -12], [30, -56]]) g.lineTo(i * 128 + 64 + x, y + z * 0.9);
      g.closePath(); g.stroke(); g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }
  function walze(h, s) {
    const R = 1.05, B = 7.2, y = FREI_UNTEN + R, dreh = new THREE.Group(), bild = walzenBild();
    const mantel = new THREE.Mesh(new THREE.CylinderGeometry(R, R, B, 64, 1, true).rotateZ(PI / 2), lack('#ffffff', 0.35, { map: bild, emissive: '#ffffff', emissiveMap: bild, emissiveIntensity: 0.22 }));
    // Bild längs der Achse laufen lassen: u = Achse, v = Umfang
    const uv = mantel.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * 1.0);
    dreh.add(mantel);
    const gelb = lack('#ffd42e', 0.3, { metalness: 0.2 });
    for (const x of [-1, 1]) {
      const kappe = new THREE.Mesh(kugel(R, 40), gelb), ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.13, 16, 56).rotateY(PI / 2), gelb);
      kappe.scale.x = 0.35;
      kappe.position.x = ring.position.x = (x * B) / 2;
      dreh.add(kappe, ring);
      for (const f of [0.17]) { const innen = new THREE.Mesh(new THREE.TorusGeometry(R, 0.1, 14, 56).rotateY(PI / 2), gelb); innen.position.x = x * B * f; dreh.add(innen); }
      const pf = stamm(4.4, 0.36);
      pf.rotation.z = PI / 2;
      ort(pf.position, x * 4.35, s, 1.6);
      pf.userData.fest = true;
      scene.add(pf);
    }
    scene.add(schatten(dreh));
    // Gewitterwolken auf den Pfosten
    const wolken = [];
    for (const x of [-1, 1]) for (let k = 0; k < 4; k++) {
      const m = wolke(k, '#6f7fb8', '#7c6cff');
      m.scale.setScalar([1.05, 0.8, 0.75, 0.6][k]);
      m.userData = { d: x * (4.35 + [0, 0.8, -0.8, 0.1][k]), y: 3.9 + [0, -0.1, -0.05, 0.55][k], k };
      scene.add(m);
      wolken.push(m);
    }
    const blitze = Array.from({ length: 4 }, (_, i) => {
      const form = new THREE.Shape([[0.1, 0.9], [-0.3, 0], [-0.03, 0], [-0.14, -0.9], [0.34, 0.16], [0.06, 0.16], [0.3, 0.9]].map((p) => new THREE.Vector2(...p)));
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(form, { depth: 0.05, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03 }), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe95c').multiplyScalar(1.8), toneMapped: false }));
      ort(m.position, [-3.7, 3.7, -4.7, 4.7][i], s - 0.6, 2.75);
      scene.add(m);
      return m;
    });
    const flackern = (t, i) => (Math.sin(t * 7 + i * 2.1) + Math.sin(t * 11.3 + i) > 1.0 ? 1 : 0);
    szenen.push((t) => {
      const an = t > h.t - 12 && t < h.t + 1.6;
      dreh.visible = an;
      ort(dreh.position, 0, s, y + 0.03 * Math.sin(t * 19));
      dreh.rotation.set(-t * 3.2, 0, 0);
      for (const m of wolken) { m.visible = an; ort(m.position, m.userData.d, s, m.userData.y + 0.08 * Math.sin(t * 2.3 + m.userData.k)); }
      blitze.forEach((m, i) => { m.visible = an && !!flackern(t, i); });
    });
    for (let t = h.t - 5; t < h.t + 0.3; t += 0.16) for (const x of [-1, 1]) partikel.stoss('funke', t, ort(v, x * 3.55, s - 0.5, y), { n: 4, v: [3, -1, 3.5], g: 8, leben: 0.45, gr: 0.085, farben: ['#ffe95c', '#ffffff', '#9fb0ff'], hell: 3 });
    for (const t of [h.t - 2.6, h.t - 1.3]) klaenge.push({ t, k: 'knall' });
  }
  return { geysir, blume, tunnel, walze };
}
