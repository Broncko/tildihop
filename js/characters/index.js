// Spielfiguren-Registry. Eine Figur zeichnet sich selbst für jede unterstützte Bewegung (Pose).
// Neue Bewegung (z. B. 'wave') = Eintrag in POSES; die Tests schlagen dann bei jeder Figur
// fehl, die sie noch nicht kann. Neue Figur = Datei in js/characters/ + Eintrag in CHARACTERS.
import { GAME } from '../config.js';
import { tilda } from './tilda.js';
import { block } from './block.js';

// Alle Bewegungen, die jede Figur animieren können muss.
export const POSES = ['run', 'jump', 'duck'];

/**
 * Figur-Schnittstelle:
 *   { id, name, poses: { [pose]: (ctx, s) => void } }
 * s = { x, y, w, h, frame, vy }: Kollisionsbox der Figur (Füße = Unterkante der Box;
 *   geduckt ist h niedriger), frame = Animationszähler (60/s), vy = vertikale Geschwindigkeit.
 */
export function validateCharacter(c) {
  if (!c || typeof c.id !== 'string' || !c.poses) throw new Error('Ungültige Figur');
  for (const pose of POSES) {
    if (typeof c.poses[pose] !== 'function') {
      throw new Error(`Figur "${c.id}" unterstützt die Bewegung "${pose}" nicht`);
    }
  }
  return c;
}

export const CHARACTERS = new Map([tilda, block].map((c) => [c.id, validateCharacter(c)]));

export function listCharacters() {
  return [...CHARACTERS.values()].map(({ id, name }) => ({ id, name }));
}

// Unbekannte oder fehlende ID → Standardfigur.
export function getCharacter(id) {
  return CHARACTERS.get(id) || CHARACTERS.get(GAME.defaultCharacter);
}

export function drawCharacter(character, ctx, pose, state) {
  character.poses[pose](ctx, state);
}
