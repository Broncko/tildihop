// Partikel-Pool (rein, ohne three.js): feste Größe, keine Speicheranforderung im Spiel.
// Jedes Partikel: Position, Geschwindigkeit, Lebensdauer, Größe, Farbe, Schwerkraft, Wachstum.
// Die Darstellung liest positions/colors/sizes/alphas (Float32Arrays) und count.

export function createParticlePool(max) {
  const pos = new Float32Array(max * 3);
  const vel = new Float32Array(max * 3);
  const col = new Float32Array(max * 3);
  const size = new Float32Array(max);
  const alpha = new Float32Array(max);
  const life = new Float32Array(max); // Restleben (s)
  const total = new Float32Array(max); // Anfangsleben (s)
  const base = new Float32Array(max); // Startgröße
  const grow = new Float32Array(max); // Größenzuwachs (1/s, relativ)
  const grav = new Float32Array(max);
  const drag = new Float32Array(max);
  let count = 0;
  let next = 0; // ältestes Partikel wird überschrieben, wenn der Pool voll ist

  function spawn(p) {
    let i;
    if (count < max) i = count++;
    else {
      i = next;
      next = (next + 1) % max;
    }
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    vel[i * 3] = p.vx || 0; vel[i * 3 + 1] = p.vy || 0; vel[i * 3 + 2] = p.vz || 0;
    col[i * 3] = p.r ?? 1; col[i * 3 + 1] = p.g ?? 1; col[i * 3 + 2] = p.b ?? 1;
    life[i] = total[i] = Math.max(0.01, p.life || 1);
    base[i] = size[i] = p.size || 1;
    grow[i] = p.grow || 0;
    grav[i] = p.gravity || 0;
    drag[i] = p.drag || 0;
    alpha[i] = p.alpha ?? 1;
    return i;
  }

  function move(from, to) {
    for (const [a, n] of [[pos, 3], [vel, 3], [col, 3]]) for (let k = 0; k < n; k++) a[to * n + k] = a[from * n + k];
    for (const a of [size, alpha, life, total, base, grow, grav, drag]) a[to] = a[from];
  }

  function update(dt) {
    for (let i = 0; i < count; i++) {
      life[i] -= dt;
      if (life[i] <= 0) {
        move(--count, i); // letztes Partikel auf den freien Platz
        if (next > count) next = 0;
        i--;
        continue;
      }
      const k = Math.max(0, 1 - drag[i] * dt);
      vel[i * 3] *= k; vel[i * 3 + 1] = (vel[i * 3 + 1] - grav[i] * dt) * k; vel[i * 3 + 2] *= k;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const age = 1 - life[i] / total[i];
      size[i] = base[i] * (1 + grow[i] * age * total[i]);
      alpha[i] = Math.min(1, life[i] / (total[i] * 0.4)); // letzte 40 % ausblenden
    }
  }

  return {
    max, positions: pos, colors: col, sizes: size, alphas: alpha,
    get count() { return count; },
    spawn, update,
    clear() { count = 0; next = 0; },
  };
}

const rnd = (r, a, b) => a + r() * (b - a);

// Effekte als Rezepte (r = Zufallsquelle 0…1, Koordinaten wie three.js: y hoch).
export const EFFECTS = {
  ring(pool, x, y, z, r = Math.random) {
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * Math.PI * 2;
      const sp = rnd(r, 5, 9);
      pool.spawn({ x: x + Math.cos(a) * 3.6, y: y + Math.sin(a) * 3.6, z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rnd(r, -2, 2),
        life: rnd(r, 0.5, 0.8), size: rnd(r, 0.6, 1.0), r: 1, g: rnd(r, 0.8, 0.95), b: rnd(r, 0.3, 0.5), drag: 2.5, gravity: 4 });
    }
  },
  // carry: Geschwindigkeit des Flugzeugs (three-z, negativ = vorwärts). Die Wolke fliegt ein Stück
  // mit, sonst bliebe sie im getroffenen Hindernis (Baumkrone) stecken und wäre verdeckt.
  crash(pool, x, y, z, r = Math.random, carry = 0) {
    for (let k = 0; k < 14; k++) {
      const g = rnd(r, 0.45, 0.7);
      pool.spawn({ x: x + rnd(r, -1, 1), y: y + rnd(r, -0.3, 0.8), z: z + 1.5 + rnd(r, -1, 1), vx: rnd(r, -3, 3), vy: rnd(r, 1, 4), vz: carry * 0.9 + rnd(r, -2, 2),
        life: rnd(r, 0.8, 1.3), size: rnd(r, 1.4, 2.2), grow: 1.2, r: g, g, b: g, drag: 1.2 });
    }
    for (let k = 0; k < 12; k++) {
      const a = r() * Math.PI * 2;
      pool.spawn({ x, y: y + 0.8, z: z + 1.5, vx: Math.cos(a) * rnd(r, 4, 8), vy: rnd(r, 3, 7), vz: carry * 0.9 + Math.sin(a) * rnd(r, 3, 6),
        life: rnd(r, 0.6, 0.9), size: rnd(r, 0.7, 1.0), r: 1, g: 0.85, b: 0.25, gravity: 12, drag: 0.6 });
    }
  },
  trail(pool, x, y, z, r = Math.random) {
    // kurz: der Streifen endet, bevor er die Kamera erreicht
    pool.spawn({ x: x + rnd(r, -0.05, 0.05), y: y + rnd(r, -0.05, 0.05), z, vy: 0.2, life: 0.22, size: 0.26, grow: 3, r: 1, g: 1, b: 1, alpha: 0.3 });
  },
};
