// Spielfiguren-Registry. Eine Figur zeichnet sich selbst für jede unterstützte Bewegung (Pose).
// Neue Bewegung (z. B. 'wave') = Eintrag in POSES; die Tests schlagen dann bei jeder Figur
// fehl, die sie noch nicht kann. Neue Figur = Datei in js/characters/ + Eintrag in CHARACTERS.
import { GAME } from '../config.js';
import { tilda } from './tilda.js';
import { block } from './block.js';
import { tildaPlane } from './tilda-plane.js';

// Alle Bewegungen, die jede 2D-Figur animieren können muss.
export const POSES = ['run', 'jump', 'duck'];
export const POSES_2D = POSES;
// … und jede 3D-Figur (three.js).
export const POSES_3D = ['fly', 'crash', 'celebrate'];

// Standardfigur je Darstellung (Fallback bei unbekannter oder unpassender ID).
const DEFAULTS = { '2d': GAME.defaultCharacter, '3d': 'tilda-plane' };

/**
 * Figur-Schnittstelle, render '2d' (Standard):
 *   { id, name, poses: { [pose]: (ctx, s) => void } }
 * s = { x, y, w, h, frame, vy }: Kollisionsbox der Figur (Füße = Unterkante der Box;
 *   geduckt ist h niedriger), frame = Animationszähler (60/s), vy = vertikale Geschwindigkeit.
 *
 * render '3d': { id, name, render: '3d', build(THREE) → Group, poses: { [pose]: (group, s) => void } }
 *   build liefert die Figur (Nase zeigt nach −z, Mitte im Ursprung); das Spiel setzt Position
 *   und Gierwinkel an einer äußeren Gruppe, die Pose bewegt nur die Figur selbst.
 *   s = { roll, steer, t, p }: roll = Rollwinkel in rad (+ = rechter Flügel unten), t = Sekunden,
 *   p = Fortschritt kurzer Posen (crash, celebrate) von 0 bis 1. Aufruf über animateCharacter().
 */
export function validateCharacter(c) {
  if (!c || typeof c.id !== 'string' || !c.poses) throw new Error('Ungültige Figur');
  const render = c.render || '2d';
  if (render !== '2d' && render !== '3d') throw new Error(`Figur "${c.id}": unbekannte Darstellung "${render}"`);
  if (render === '3d' && typeof c.build !== 'function') throw new Error(`Figur "${c.id}" hat kein build()`);
  for (const pose of render === '3d' ? POSES_3D : POSES) {
    if (typeof c.poses[pose] !== 'function') {
      throw new Error(`Figur "${c.id}" unterstützt die Bewegung "${pose}" nicht`);
    }
  }
  return c;
}

export const CHARACTERS = new Map([tilda, block, tildaPlane].map((c) => [c.id, validateCharacter(c)]));

export function listCharacters() {
  return [...CHARACTERS.values()].map(({ id, name, render = '2d' }) => ({ id, name, render }));
}

// Unbekannte, fehlende oder zur Darstellung unpassende ID → Standardfigur dieser Darstellung.
export function getCharacter(id, { render = '2d' } = {}) {
  const c = CHARACTERS.get(id);
  if (c && (c.render || '2d') === render) return c;
  return CHARACTERS.get(DEFAULTS[render]);
}

export function drawCharacter(character, ctx, pose, state) {
  character.poses[pose](ctx, state);
}

// 3D-Figur in eine Pose bringen (group = Ergebnis von build()).
export function animateCharacter(character, group, pose, state) {
  character.poses[pose](group, state);
}
