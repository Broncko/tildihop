// Reine Geometrie des Spiels (ohne DOM), damit sie testbar bleibt.
import { GAME } from './config.js';

// Figur: Kollisionsbox. Geduckt ist nur die Oberkante abgesenkt (Physik rechnet mit Steh-Höhe).
export function playerBox(p, ducking) {
  if (!ducking) return { x: p.x, y: p.y, w: p.w, h: p.h };
  return { x: p.x, y: GAME.groundY - GAME.duckHeight, w: p.w, h: GAME.duckHeight };
}

export function collides(b, o) {
  const s = GAME.hitboxShrink;
  return (
    b.x + s < o.x + o.w - s &&
    b.x + b.w - s > o.x + s &&
    b.y + s < o.y + o.h &&
    b.y + b.h > o.y + s
  );
}
