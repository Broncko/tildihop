// Gelände und Deko von "Tilda fliegt" (rein, ohne three.js, in Node testbar).
// Nichts davon ist ein Hindernis: das Gelände ist in der Ebene (|x| ≤ flatHalf, enthält die
// Flugbahn) flach, Deko liegt außerhalb der Flugbahn oder hoch über der Flughöhe.
// Koordinaten wie die Spiellogik: x seitlich, z vorwärts (Welt), y Höhe.
import { FLIGHT as F, FLIGHT_VIEW as V } from '../config.js';
import { mulberry32 } from './world.js';

const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

function hash2(ix, iz, seed) {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Glattes Wertrauschen 0…1
export function valueNoise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(x - ix), fz = smooth(z - iz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** Geländehöhe an (x, z): 0 in der Ebene, außerhalb sanft ansteigende Hügel. */
export function terrainHeight(x, z, seed) {
  const ramp = clamp01((Math.abs(x) - V.flatHalf) / V.hillRamp);
  if (ramp <= 0) return 0;
  const n = valueNoise(x * 0.025, z * 0.025, seed) * 0.65 + valueNoise(x * 0.07, z * 0.07, seed + 1) * 0.35;
  return smooth(ramp) * V.hillHeight * (0.35 + 0.65 * n);
}

/** Farbton des Bodens an (x, z) als [r, g, b] 0…1: Wiese mit Flecken, Hügel dunkler. */
export function terrainColor(x, z, seed) {
  const h = terrainHeight(x, z, seed);
  const n = valueNoise(x * 0.06 + 50, z * 0.06, seed + 2);
  const k = 0.88 + n * 0.2;
  const hill = clamp01(h / V.hillHeight);
  return [(0.42 - hill * 0.12) * k, (0.7 - hill * 0.12) * k, (0.3 - hill * 0.08) * k];
}

const rngFor = (seed, chunk, salt) => mulberry32((seed ^ Math.imul(chunk + 11, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b)) >>> 0);
const between = (r, a, b) => a + r() * (b - a);

/**
 * Deko eines Abschnitts, fest aus Seed und Abschnitt:
 *   fields:    [{ x, z, w, d, color }]  Felder in der Ebene
 *   clouds:    [{ x, y, z, s, low }]    Wolken; low = auf Flughöhe (durchscheinend, zum Durchfliegen)
 *   windmills: [{ x, z, phase, speed }] Windräder neben der Flugbahn
 */
export function decorFor(seed, chunk) {
  const r = rngFor(seed, chunk, 5);
  const z0 = chunk * F.chunkLength;
  const fields = [];
  for (let k = 0; k < 6; k++) {
    const w = between(r, 12, 26);
    const d = between(r, 10, 30);
    const lim = V.flatHalf - w / 2 - 1;
    fields.push({ x: between(r, -lim, lim), z: z0 + r() * F.chunkLength, w, d, color: Math.floor(r() * 5) });
  }
  const clouds = [];
  const nClouds = 2 + Math.floor(r() * 3);
  for (let k = 0; k < nClouds; k++) {
    const low = r() < 0.15;
    clouds.push(low
      ? { x: between(r, -F.laneHalfWidth + 6, F.laneHalfWidth - 6), y: V.flyY + 1, z: z0 + r() * F.chunkLength, s: between(r, 2.2, 3), low }
      : { x: between(r, -160, 160), y: between(r, 22, 48), z: z0 + r() * F.chunkLength, s: between(r, 3, 6), low });
  }
  const windmills = [];
  if (chunk > 0 && r() < 0.35) {
    const side = r() < 0.5 ? -1 : 1;
    windmills.push({
      x: side * between(r, F.laneHalfWidth + 6, V.flatHalf - 2),
      z: z0 + between(r, 5, F.chunkLength - 5),
      phase: r() * Math.PI * 2,
      speed: between(r, 0.8, 1.6),
    });
  }
  return { fields, clouds, windmills };
}
