// Level des Jump'n'Run (#25): reine Regeln, ohne DOM. Ein Level ist geschafft, wenn genug
// Hindernisse überstanden sind; jedes 5. Level ist ein Endgegner.
import { GAME } from './config.js';

export const LEVELS = {
  obstaclesPerLevel: 8, // so viele Hindernisse (bzw. Angriffe des Endgegners) je Level
  hitPenalty: 2, // Treffer: so viel Fortschritt geht verloren, das Level bleibt
  bossEvery: 5,
  speedStep: 0.25, // Tempo je Level …
  speedMax: 9.5, // … höchstens
  spawnStep: 2, // Abstand je Level um so viele Bilder kürzer …
  spawnMinFloor: 62, // … aber nie kürzer (Sprung dauert ca. 40 Bilder)
  spawnMaxFloor: 105,
  newKindChance: 0.4, // so oft erscheint das in diesem Level neue Hindernis
};

export const isBossLevel = (level) => level % LEVELS.bossEvery === 0;
// 0 = Endgegner von Level 5; nach dem fünften (Level 25) beginnt die Reihe von vorn.
export const bossIndex = (level, count) => (level / LEVELS.bossEvery - 1) % count;

export const levelSpeed = (level) => Math.min(LEVELS.speedMax, GAME.speed + (level - 1) * LEVELS.speedStep);
export const levelSpawnRange = (level) => {
  const cut = (level - 1) * LEVELS.spawnStep;
  return [
    Math.max(LEVELS.spawnMinFloor, GAME.spawnMinFrames - cut),
    Math.max(LEVELS.spawnMaxFloor, GAME.spawnMaxFrames - 2 * cut),
  ];
};

// Wie viele Hindernis-Arten je Typ freigeschaltet sind: jedes normale Level bringt eine dazu.
export const unlockedCount = (level, max) => Math.min(max, level - Math.floor(level / LEVELS.bossEvery));

// Zufällige Art aus den freigeschalteten; die neueste kommt bevorzugt, damit man sie kennenlernt.
export function pickKind(kinds, level, random = Math.random) {
  const n = unlockedCount(level, kinds.length);
  if (random() < LEVELS.newKindChance) return kinds[n - 1];
  return kinds[Math.floor(random() * n)];
}

export const createProgress = (level = 1) => ({ level, done: 0 });

// Ein Hindernis überstanden. Liefert true, wenn damit das nächste Level beginnt.
export function passObstacle(p) {
  if (++p.done < LEVELS.obstaclesPerLevel) return false;
  p.level++;
  p.done = 0;
  return true;
}

export function hitObstacle(p) {
  p.done = Math.max(0, p.done - LEVELS.hitPenalty);
}
