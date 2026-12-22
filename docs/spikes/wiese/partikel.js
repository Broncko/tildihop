// Partikel als reine Funktion der Zeit: Alle Ausbrüche werden beim Aufbau eingetragen, jedes Bild
// berechnet nur die gerade sichtbaren Teilchen (Startort, Geschwindigkeit, Schwerkraft, Lebensdauer).
import * as THREE from 'three';
import { zufall } from './strecke.js';

const MAX = 900;

export function erzeugePartikel(scene, formen) {
  const rnd = zufall(99), arten = {};
  for (const [name, { geo, mat, schatten }] of Object.entries(formen)) {
    const im = new THREE.InstancedMesh(geo, mat, MAX);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3).fill(1), 3);
    im.frustumCulled = false;
    im.castShadow = !!schatten;
    scene.add(im);
    arten[name] = { im, liste: [], sortiert: false, maxLeben: 0 };
  }
  const o = new THREE.Object3D(), f = new THREE.Color();
  return {
    // n Teilchen ab Zeit t am Ort p; v: [seitlich, hoch min, hoch max], dauer: Zeitspanne des Ausstoßes
    stoss(art, t, p, { n = 10, v = [2, 2, 5], g = 9, leben = 1, gr = 0.2, farben = ['#ffffff'], dauer = 0, streu = 0.2, drift = [0, 0, 0], hell = 1, brems = 0, kugel = false }) {
      const a = arten[art];
      for (let i = 0; i < n; i++) {
        const w = rnd() * 6.283, r = Math.sqrt(rnd());
        let vx = Math.cos(w) * r * v[0], vz = Math.sin(w) * r * v[0], vy = v[1] + rnd() * (v[2] - v[1]);
        if (kugel) { const u = rnd() * 2 - 1, q = Math.sqrt(1 - u * u), k = v[0] * (0.85 + 0.15 * rnd()); vx = Math.cos(w) * q * k; vz = Math.sin(w) * q * k; vy = u * k; }
        f.set(farben[Math.floor(rnd() * farben.length)]).multiplyScalar(hell);
        const l = leben * (0.7 + 0.6 * rnd());
        a.maxLeben = Math.max(a.maxLeben, l);
        a.liste.push({ t: t + rnd() * dauer, l, x: p.x + (rnd() - 0.5) * 2 * streu, y: p.y + (rnd() - 0.5) * streu, z: p.z + (rnd() - 0.5) * 2 * streu, vx: vx + drift[0], vy: vy + drift[1], vz: vz + drift[2], g, gr: gr * (0.6 + 0.8 * rnd()), r: f.r, gg: f.g, b: f.b, dreh: (rnd() - 0.5) * 12, w: rnd() * 6, brems });
        a.sortiert = false;
      }
    },
    zeige(t) {
      for (const [name, a] of Object.entries(arten)) {
        if (!a.sortiert) { a.liste.sort((x, y) => x.t - y.t); a.sortiert = true; }
        let k = 0, lo = 0, hi = a.liste.length;
        const ab = t - a.maxLeben;
        while (lo < hi) { const m = (lo + hi) >> 1; if (a.liste[m].t < ab) lo = m + 1; else hi = m; }
        for (let i = lo; i < a.liste.length && k < MAX; i++) {
          const p = a.liste[i], dt = t - p.t;
          if (dt < 0) break;
          if (dt > p.l) continue;
          const u = dt / p.l, weg = p.brems ? (1 - Math.exp(-p.brems * dt)) / p.brems : dt;
          o.position.set(p.x + p.vx * weg, p.y + p.vy * weg - 0.5 * p.g * dt * dt, p.z + p.vz * weg);
          if (name === 'konfetti' || name === 'blatt') { o.position.x += Math.sin(dt * 5 + p.w) * 0.15; o.rotation.set(p.w + dt * p.dreh, p.w * 2 + dt * p.dreh * 0.7, 0); }
          else if (name === 'stern' || name === 'muenze') o.rotation.set(0, p.w + dt * p.dreh, Math.sin(dt * 4 + p.w) * 0.3);
          else o.rotation.set(p.w, p.w * 2, 0);
          const form = name === 'staub' ? Math.min(1, u * 7) * (1 - u) ** 0.7 * (1 + u) : Math.min(1, u * 14) * Math.min(1, (1 - u) * 3);
          o.scale.setScalar(Math.max(0.0001, p.gr * form));
          o.updateMatrix();
          a.im.setMatrixAt(k, o.matrix);
          a.im.instanceColor.setXYZ(k, p.r, p.gg, p.b);
          k++;
        }
        a.im.count = k;
        a.im.visible = k > 0;
        a.im.instanceMatrix.needsUpdate = a.im.instanceColor.needsUpdate = true;
      }
    },
  };
}
