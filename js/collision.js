// Reine Geometrie des Spiels (ohne DOM), damit sie testbar bleibt.
import { GAME } from './config.js';

// Figur: Kollisionsbox. Geduckt ist nur die Oberkante abgesenkt (Physik rechnet mit Steh-Höhe).
export function playerBox(p, ducking) {
  if (!ducking) return { x: p.x, y: p.y, w: p.w, h: p.h };
  return { x: p.x, y: GAME.groundY - GAME.duckHeight, w: p.w, h: GAME.duckHeight };
}

export function collides(b, o) {
  const s = GAME.hitboxShrink;
  const jump = o.type === 'jump';
  const sx = s + (jump ? GAME.jumpForgivenessX : 0);
  // Oberkante: nur so weit nachgeben, dass am Boden noch ein Treffer möglich bleibt.
  const top = jump
    ? Math.max(o.y, Math.min(o.y + GAME.jumpForgivenessY, GAME.groundY - GAME.minHitHeight))
    : o.y;
  return (
    b.x + s < o.x + o.w - sx &&
    b.x + b.w - s > o.x + sx &&
    b.y + s < o.y + o.h &&
    b.y + b.h > top + s
  );
}

// Zeigt "Spring!" an, solange das nächste Boden-Hindernis kurz vor der Figur ist.
export function jumpCue(player, obstacles, speed = GAME.speed) {
  const front = player.x + player.w;
  return obstacles.find(
    (o) => o.type === 'jump' && o.x + o.w > front && o.x - front <= speed * GAME.jumpCueFrames,
  ) || null;
}
