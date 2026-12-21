// Tiere in "Tilda fliegt" (#20): Platzierung und Bewegung, rein und ohne three.js (in Node testbar).
// Tiere sind Deko, keine Hindernisse: sie stehen am Boden (bzw. auf Dachfirsten), das Flugzeug fliegt
// darüber. Koordinaten wie die Spiellogik: x seitlich, z vorwärts (Welt), y Höhe.
//
// Tier: { kind, x, z, y, yaw, move, range, speed, phase }
//   kind  'cow' | 'horse' | 'chicken' | 'dog' | 'cat'
//   move  'stand' (steht, wiegt leicht) | 'walk' (hin und her entlang yaw) | 'peck' (trippeln, picken)
//         | 'run' (Kreise um x/z) | 'ridge' (Katze läuft auf dem First hin und her)
import { FLIGHT as F, FLIGHT_VIEW as V } from '../config.js';
import { mulberry32 } from './world.js';

export const KINDS = ['cow', 'horse', 'chicken', 'dog', 'cat'];

// Platzbedarf je Tier (m, so wie im Spiel vergrößert dargestellt): Mindestabstand innerhalb einer Gruppe
const SPACING = { cow: 4, horse: 4, chicken: 1.3, dog: 2, cat: 1.2 };

/** Haushöhe bis zur Traufe (Dach beginnt dort) – gleiche Formel wie in scene.js. */
export const houseWallHeight = (o) => 7 * (1 + (o.id % 2) * 0.22);
export const ROOF_HEIGHT = 3.6;

const between = (r, a, b) => a + r() * (b - a);
const rngFor = (seed, chunk) => mulberry32((seed ^ Math.imul(chunk + 31, 0x2545f491) ^ 0x5bd1e995) >>> 0);

// Platz frei? Abstand zu allen festen Hindernissen (Bäume, Häuser, Pfeiler) und Brücken.
function clear(x, z, obstacles, margin) {
  if (Math.abs(x) > V.flatHalf - 3) return false; // in der Ebene, nicht am Hang
  for (const o of obstacles) {
    const r = o.kind === 'bridge' ? 12 : (o.r || o.hw || 2) + margin;
    if (o.kind === 'bridge' ? Math.abs(z - o.z) < r : Math.hypot(x - o.x, z - o.z) < r) return false;
  }
  return true;
}

// Bewegte Tiere brauchen den ganzen Weg frei (beide Enden und die Mitte).
function clearPath(a, obstacles, margin) {
  if (a.move === 'walk') {
    const dx = Math.cos(a.yaw) * a.range;
    const dz = Math.sin(a.yaw) * a.range;
    return [-1, 0, 1].every((k) => clear(a.x + dx * k, a.z + dz * k, obstacles, margin));
  }
  if (a.move === 'run' || a.move === 'peck') {
    const pts = Array.from({ length: 16 }, (_, k) => (k / 16) * Math.PI * 2);
    return pts.every((w) => clear(a.x + Math.cos(w) * a.range, a.z + Math.sin(w) * a.range, obstacles, margin));
  }
  return clear(a.x, a.z, obstacles, margin);
}

/**
 * Tiere am Boden für einen Abschnitt, fest aus Seed und Abschnitt.
 * obstacles: Weltobjekte dieses Abschnitts (state.objects gefiltert), damit kein Tier in einem Baum steht.
 */
export function animalsFor(seed, chunk, obstacles = []) {
  const r = rngFor(seed, chunk);
  const z0 = chunk * F.chunkLength;
  const out = [];
  const houses = obstacles.filter((o) => o.kind === 'house');

  function tryAdd(a, margin = 2) {
    const apart = (b) => Math.hypot(a.x - b.x, a.z - b.z) > (SPACING[a.kind] + SPACING[b.kind]) / 2;
    if (clearPath(a, obstacles, margin) && out.every(apart)) {
      out.push(a);
      return true;
    }
    return false;
  }

  // Herde: Kühe oder Pferde auf einer Wiese
  const herd = r();
  if (herd < 0.75) {
    const kind = herd < 0.48 ? 'cow' : 'horse';
    const n = kind === 'cow' ? 3 + Math.floor(r() * 3) : 2 + Math.floor(r() * 2);
    const cx = between(r, -V.flatHalf + 8, V.flatHalf - 8);
    const cz = z0 + between(r, 10, F.chunkLength - 10);
    for (let k = 0, tries = 0; k < n && tries < 20; tries++) {
      const walk = r() < 0.45;
      const yaw = r() * Math.PI * 2;
      const ok = tryAdd({
        kind, x: cx + between(r, -7, 7), z: cz + between(r, -7, 7), y: 0, yaw,
        move: walk ? 'walk' : 'stand', range: walk ? between(r, 2, 4) : 0,
        speed: kind === 'horse' ? between(r, 1.2, 2.2) : between(r, 0.5, 0.9), phase: r() * 100,
      }, 2.5);
      if (ok) k++;
    }
  }

  // Hühner: kleine Schar, gern neben einem Haus
  if (r() < 0.45) {
    const h = houses.length && r() < 0.7 ? houses[Math.floor(r() * houses.length)] : null;
    const cx = h ? h.x + (r() < 0.5 ? -1 : 1) * (h.hw + 3) : between(r, -V.flatHalf + 6, V.flatHalf - 6);
    const cz = h ? h.z + between(r, -2, 2) : z0 + between(r, 8, F.chunkLength - 8);
    const n = 3 + Math.floor(r() * 4);
    for (let k = 0, tries = 0; k < n && tries < 20; tries++) {
      if (tryAdd({
        kind: 'chicken', x: cx + between(r, -2.5, 2.5), z: cz + between(r, -2.5, 2.5), y: 0,
        yaw: r() * Math.PI * 2, move: r() < 0.7 ? 'peck' : 'stand', range: between(r, 0.4, 1.0),
        speed: between(r, 0.8, 1.6), phase: r() * 100,
      }, 1)) k++;
    }
  }

  // Hund: rennt Kreise auf der Wiese, liegt manchmal (steht)
  if (r() < 0.4) {
    const h = houses.length ? houses[Math.floor(r() * houses.length)] : null;
    for (let tries = 0; tries < 6; tries++) {
      const cx = h ? h.x + between(r, -8, 8) : between(r, -V.flatHalf + 6, V.flatHalf - 6);
      const cz = h ? h.z + between(r, -8, 8) : z0 + between(r, 8, F.chunkLength - 8);
      const running = r() < 0.7;
      if (tryAdd({
        kind: 'dog', x: cx, z: cz, y: 0, yaw: r() * Math.PI * 2, move: running ? 'run' : 'stand',
        range: running ? between(r, 2.5, 4) : 0, speed: between(r, 2.5, 4), phase: r() * 100,
      }, 1.5)) break;
    }
  }
  return out;
}

/** Katzen auf Dachfirsten: jedes dritte Haus (fest über die id), manche spazieren am First. */
export function catsFor(houses) {
  const out = [];
  for (const h of houses) {
    if (h.id % 3 !== 0) continue;
    const walk = h.id % 2 === 0;
    out.push({
      kind: 'cat', x: h.x, z: h.z + (walk ? 0 : (h.id % 5) / 5 - 0.4) * h.hd, y: houseWallHeight(h) + ROOF_HEIGHT,
      yaw: Math.PI / 2, move: walk ? 'ridge' : 'stand', range: h.hd * 0.8, speed: 0.5, phase: h.id * 1.7,
    });
  }
  return out;
}

/**
 * Pose eines Tiers zur Zeit t (s): { x, y, z, yaw, pitch } (yaw = Blickrichtung in der Ebene,
 * Welt: 0 = +x, π/2 = +z; pitch = Nicken nach vorn, für Gang und Picken).
 */
export function animalPose(a, t) {
  const tt = t + a.phase;
  switch (a.move) {
    case 'walk': {
      // hin und her: Weg = range · sin, Blick in Laufrichtung, Pause an den Enden
      const w = (a.speed / a.range) * tt;
      const s = Math.sin(w);
      const dir = Math.cos(w) >= 0 ? 0 : Math.PI;
      const moving = Math.abs(Math.cos(w));
      return {
        x: a.x + Math.cos(a.yaw) * a.range * s, z: a.z + Math.sin(a.yaw) * a.range * s,
        y: a.y + Math.abs(Math.sin(tt * a.speed * 4)) * 0.06 * moving,
        yaw: a.yaw + dir, pitch: Math.sin(tt * a.speed * 8) * 0.04 * moving,
      };
    }
    case 'ridge': {
      const w = (a.speed / a.range) * tt;
      const s = Math.sin(w);
      return {
        x: a.x, z: a.z + a.range * s, y: a.y, yaw: Math.cos(w) >= 0 ? Math.PI / 2 : -Math.PI / 2,
        pitch: Math.sin(tt * 6) * 0.03,
      };
    }
    case 'run': {
      const w = (a.speed / a.range) * tt;
      return {
        x: a.x + Math.cos(w) * a.range, z: a.z + Math.sin(w) * a.range,
        y: a.y + Math.abs(Math.sin(tt * 9)) * 0.15, yaw: w + Math.PI / 2, pitch: Math.sin(tt * 18) * 0.08,
      };
    }
    case 'peck': {
      // kurze Trippelschritte im kleinen Kreis, dazwischen Picken (Nicken nach vorn)
      const step = Math.floor(tt * a.speed);
      const f = tt * a.speed - step;
      const ang = Math.sin(step * 12.9898) * Math.PI;
      const pecking = step % 3 === 0;
      return {
        x: a.x + Math.cos(ang) * a.range * 0.6, z: a.z + Math.sin(ang) * a.range * 0.6, y: a.y,
        yaw: a.yaw + ang, pitch: pecking ? Math.sin(f * Math.PI) * 0.7 : 0,
      };
    }
    default:
      return { x: a.x, z: a.z, y: a.y, yaw: a.yaw + Math.sin(tt * 0.3) * 0.15, pitch: 0 };
  }
}
