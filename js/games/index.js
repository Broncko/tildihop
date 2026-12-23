// Spiele-Registry. Ein Spiel ist eine Entität mit Metadaten (Name, Beschreibung), den
// verstandenen Bewegungen, untergeordneten Ressourcen (Figur, Musik) und create().
// Alle Spiele teilen das Bewegungs-Vokabular aus js/gestures/types.js.
import { GESTURE_TYPES } from '../gestures/types.js';
import { CHARACTERS } from '../characters/index.js';
import { TRACKS } from '../audio/tracks.js';
import { jumpnrun } from './jumpnrun.js';
import { flight } from './flight.js';
import { run, run2, run3 } from './run.js';

export const DEFAULT_GAME = 'jumpnrun';

export function validateGame(g) {
  if (!g || typeof g.id !== 'string' || typeof g.name !== 'string') throw new Error('Ungültiges Spiel');
  if (typeof g.create !== 'function') throw new Error(`Spiel "${g.id}" hat kein create()`);
  if (!Array.isArray(g.gestures) || !g.gestures.length) {
    throw new Error(`Spiel "${g.id}" deklariert keine Bewegungen`);
  }
  for (const t of g.gestures) {
    if (!Object.hasOwn(GESTURE_TYPES, t)) throw new Error(`Spiel "${g.id}": unbekannte Bewegung "${t}"`);
  }
  if (g.defaultCharacter && !CHARACTERS.has(g.defaultCharacter)) {
    throw new Error(`Spiel "${g.id}": unbekannte Figur "${g.defaultCharacter}"`);
  }
  if (g.music && !Object.hasOwn(TRACKS, g.music)) {
    throw new Error(`Spiel "${g.id}": unbekannter Musiktitel "${g.music}"`);
  }
  return g;
}

export const GAMES = new Map([jumpnrun, flight, run, run2, run3].map((g) => [g.id, validateGame(g)]));

export function listGames() {
  return [...GAMES.values()];
}

export function getGame(id) {
  return GAMES.get(id) || GAMES.get(DEFAULT_GAME);
}
