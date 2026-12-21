// Welt von "Tilda fliegt": Abschnitte (Chunks) deterministisch aus einem Seed (ohne DOM, ohne three.js).
// Objekt: { id, kind, x, z, solid, ... }; kind = 'tree' | 'house' | 'pillar' | 'bridge' | 'ring' | 'finish' | 'mountain'.
//  - solid: true  → Hindernis (tree: shape 'circle' mit r; house/pillar: shape 'rect' mit hw/hd)
//  - bridge: Fahrbahn über der Flughöhe (solid: false, w = Breite quer, d = Tiefe); die Pfeiler
//    sind eigene 'pillar'-Objekte. Zwischen den Pfeilern liegt der Korridor.
//  - ring: r = Radius, collected (wird vom Spielzustand gesetzt)
//  - finish: Zielring am Levelende (r = Radius, collected), allein in seinem Abschnitt (keine Hindernisse)
//  - mountain: Kulisse außerhalb der Bahn (solid: false), h = Höhe, r = Fußradius
// z ist absolut (Weltkoordinate). id = Abschnitt * 100 + laufende Nummer, stabil für Instanzen.
//
// Level (#21): Jeder Abschnitt gehört zu einem Level (chunk.level), das die Schwierigkeit bestimmt
// (mehr Hindernisse, mehr Brücken). addFinish(i, nextLevel) macht Abschnitt i zum Zielabschnitt;
// alle Abschnitte dahinter gehören zu nextLevel. i muss hinter allen bereits erzeugten Abschnitten liegen.
import { FLIGHT as F } from '../config.js';

export function mulberry32(a) {
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngFor(seed, index, salt) {
  let h = (seed | 0) ^ Math.imul(index + 1000, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return mulberry32(h ^ (h >>> 16));
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const between = (r, a, b) => a + r() * (b - a);

export function createWorld(seed, { level = 1 } = {}) {
  const levels = [{ from: 0, level }]; // ab Abschnitt from gilt level (aufsteigend)
  const finishes = new Set();
  let built = -1; // höchster bereits erzeugter Abschnitt
  const centers = [0]; // Korridormitte je Abschnitt (Index 0 = Start, immer mittig)
  const cache = new Map();

  function centerOf(i) {
    if (i <= 0) return 0;
    while (centers.length <= i) {
      const k = centers.length;
      const r = rngFor(seed, k, 1);
      const lim = F.laneHalfWidth - F.corridorHalf - 2;
      centers.push(clamp(centers[k - 1] + between(r, -F.corridorMaxShift, F.corridorMaxShift), -lim, lim));
    }
    return centers[i];
  }

  function segmentOf(i) {
    let seg = levels[0];
    for (const l of levels) if (l.from <= i) seg = l;
    return seg;
  }

  function build(i) {
    const z0 = i * F.chunkLength;
    const c = centerOf(i);
    const objects = [];
    const seg = segmentOf(i);
    const lvl = seg.level;
    const finish = finishes.has(i);
    const chunk = { index: i, z0, z1: z0 + F.chunkLength, corridorX: c, level: lvl, finish, objects };
    const r = rngFor(seed, i, 2);
    let n = 0;
    const id = () => i * 100 + n++;

    // Berge: Kulisse links und rechts außerhalb der Bahn
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const rad = between(r, 10, 18);
        objects.push({
          id: id(), kind: 'mountain', solid: false,
          x: side * (F.laneHalfWidth + rad + between(r, 4, 30)),
          z: z0 + between(r, 0, F.chunkLength), r: rad, h: between(r, 18, 45),
        });
      }
    }
    if (i < 1) return chunk; // Startabschnitt: frei
    if (finish) { // Zielabschnitt: nur der Zielring in der Korridormitte
      objects.push({ id: id(), kind: 'finish', solid: false, x: c, z: z0 + F.chunkLength / 2, r: F.finishRadius, collected: false });
      return chunk;
    }

    const zLo = z0 + F.safeMargin;
    const zHi = z0 + F.chunkLength - F.safeMargin;
    const free = (x, e) => Math.abs(x - c) >= F.corridorHalf + e + 0.5 && Math.abs(x) <= F.laneHalfWidth;
    const count = Math.min(F.obstaclesMax, F.obstaclesBase + (lvl - 1) + Math.floor((i - seg.from) / F.obstaclesEvery));
    let placed = 0;

    if (r() < Math.min(F.bridgeChanceMax, F.bridgeChance + (lvl - 1) * F.bridgeChanceStep)) {
      const z = (zLo + zHi) / 2;
      const off = F.corridorHalf + F.pillarHalf + 0.5;
      objects.push({ id: id(), kind: 'bridge', solid: false, x: 0, z, w: 2 * F.laneHalfWidth + 8, d: 6 });
      for (const s of [-1, 1]) {
        objects.push({ id: id(), kind: 'pillar', solid: true, shape: 'rect', x: c + s * off, z, hw: F.pillarHalf, hd: F.pillarHalf });
      }
      placed += 2;
    }
    for (let tries = 0; placed < count && tries < 40; tries++) {
      const isHouse = r() < 0.35;
      const e = isHouse ? F.houseHalf : F.treeRadius;
      const x = between(r, -F.laneHalfWidth, F.laneHalfWidth);
      const z = between(r, zLo, zHi);
      if (!free(x, e)) continue;
      objects.push(isHouse
        ? { id: id(), kind: 'house', solid: true, shape: 'rect', x, z, hw: F.houseHalf, hd: F.houseHalf }
        : { id: id(), kind: 'tree', solid: true, shape: 'circle', x, z, r: F.treeRadius });
      placed++;
    }
    // Ring: erreichbar, teils neben der Ideallinie; nie in einem Hindernis
    if (r() < F.ringChance) {
      for (let tries = 0; tries < 10; tries++) {
        const x = clamp(c + between(r, -F.ringMaxOffset, F.ringMaxOffset), -F.laneHalfWidth + 2, F.laneHalfWidth - 2);
        const z = between(r, zLo, zHi);
        const blocked = objects.some((o) => o.solid && Math.hypot(o.x - x, o.z - z) < (o.r || o.hw) + F.ringRadius);
        if (blocked) continue;
        objects.push({ id: id(), kind: 'ring', solid: false, x, z, r: F.ringRadius, collected: false });
        break;
      }
    }
    return chunk;
  }

  return {
    seed,
    corridorCenter: centerOf,
    getChunk(i) {
      let ch = cache.get(i);
      if (!ch) { ch = build(i); cache.set(i, ch); built = Math.max(built, i); }
      return ch;
    },
    levelOf: (i) => segmentOf(i).level,
    // Abschnitt i wird Zielabschnitt, danach beginnt nextLevel. Liefert den Zielring (noch nicht erzeugt: nur z).
    addFinish(i, nextLevel) {
      if (i <= built) throw new Error(`Abschnitt ${i} ist schon erzeugt`);
      finishes.add(i);
      levels.push({ from: i + 1, level: nextLevel });
      return { chunk: i, z: i * F.chunkLength + F.chunkLength / 2 };
    },
    // Abschnitte hinter der Kamera aus dem Speicher werfen
    prune(minIndex) {
      for (const k of cache.keys()) if (k < minIndex) cache.delete(k);
    },
  };
}
