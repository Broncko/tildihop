// Tilda: kleines, blondes Mädchen mit Hose und T-Shirt (Standardfigur).
// Gezeichnet mit Canvas-Primitiven in die Kollisionsbox s = { x, y, w, h, frame, vy };
// die Füße stehen auf der Unterkante der Box, Blickrichtung rechts.

const SKIN = '#ffd9b8';
const HAIR = '#f6cf57';
const HAIR_DARK = '#d9aa2e';
const SHIRT = '#ff7eb6';
const PANTS = '#3f6fd8';
const SHOES = '#c8412d';
const EYE = '#2b2b2b';

function disc(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function rrect(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

function limb(ctx, x1, y1, x2, y2, width, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

// Kopf mit Haaren und Zopf. (cx, cy) = Kopfmitte, tail = Zopfspitze relativ zum Zopfansatz.
function head(ctx, cx, cy, r, tailDx, tailDy) {
  const baseX = cx - r * 0.8;
  const baseY = cy - r * 0.1;
  limb(ctx, baseX, baseY, baseX + tailDx, baseY + tailDy, r * 0.55, HAIR_DARK);
  disc(ctx, baseX + tailDx, baseY + tailDy, r * 0.32, HAIR_DARK);
  disc(ctx, cx - r * 0.12, cy - r * 0.05, r * 1.08, HAIR); // Hinterkopf
  disc(ctx, cx + r * 0.1, cy + r * 0.12, r * 0.88, SKIN); // Gesicht
  // Pony
  ctx.fillStyle = HAIR;
  ctx.beginPath();
  ctx.arc(cx + r * 0.05, cy - r * 0.1, r * 1.0, Math.PI * 1.02, Math.PI * 1.98);
  ctx.lineTo(cx + r * 0.6, cy - r * 0.25);
  ctx.lineTo(cx - r * 0.5, cy - r * 0.2);
  ctx.closePath();
  ctx.fill();
  // Auge, Wange
  disc(ctx, cx + r * 0.45, cy + r * 0.1, r * 0.14, EYE);
  disc(ctx, cx + r * 0.42, cy + r * 0.5, r * 0.16, 'rgba(255,120,120,0.45)');
}

function run(ctx, s) {
  const phase = s.frame * 0.3;
  const swing = Math.sin(phase);
  const bob = Math.abs(Math.cos(phase)) * 2;
  const cx = s.x + s.w / 2;
  const hipY = s.y + s.h - 22;
  const shoulderY = s.y + 33 - bob;
  // hintere Gliedmaßen zuerst
  limb(ctx, cx, hipY, cx - swing * 11, hipY + 18, 7, PANTS);
  disc(ctx, cx - swing * 11 + 2, hipY + 19, 4.5, SHOES);
  limb(ctx, cx - 1, shoulderY + 2, cx + swing * 11, shoulderY + 14, 5, SKIN);
  // Rumpf: Hose, T-Shirt
  rrect(ctx, cx - 10, hipY - 8 - bob, 20, 16, 5, PANTS);
  rrect(ctx, cx - 11, shoulderY - 2, 22, 19, 7, SHIRT);
  // vordere Gliedmaßen
  limb(ctx, cx, hipY, cx + swing * 11, hipY + 18, 7, PANTS);
  disc(ctx, cx + swing * 11 + 2, hipY + 19, 4.5, SHOES);
  limb(ctx, cx + 1, shoulderY + 2, cx - swing * 11, shoulderY + 14, 5, SKIN);
  head(ctx, cx + 1, s.y + 17 - bob, 14, -9, 8 + swing * 5);
}

function jump(ctx, s) {
  const cx = s.x + s.w / 2;
  const hipY = s.y + s.h - 24;
  const shoulderY = s.y + 34;
  // Zopf weht entgegen der Flugrichtung (steigt: nach unten, fällt: nach oben)
  const tailDy = Math.max(-10, Math.min(14, s.vy * 0.9));
  // Arme nach oben (hinten), Beine angewinkelt
  limb(ctx, cx - 2, shoulderY + 2, cx - 12, shoulderY - 14, 5, SKIN);
  limb(ctx, cx, hipY, cx - 12, hipY + 8, 7, PANTS);
  limb(ctx, cx - 12, hipY + 8, cx - 18, hipY + 18, 7, PANTS);
  disc(ctx, cx - 18, hipY + 19, 4.5, SHOES);
  rrect(ctx, cx - 10, hipY - 8, 20, 16, 5, PANTS);
  rrect(ctx, cx - 11, shoulderY - 2, 22, 19, 7, SHIRT);
  limb(ctx, cx, hipY, cx + 12, hipY + 7, 7, PANTS);
  limb(ctx, cx + 12, hipY + 7, cx + 14, hipY + 19, 7, PANTS);
  disc(ctx, cx + 16, hipY + 20, 4.5, SHOES);
  limb(ctx, cx + 2, shoulderY + 2, cx + 14, shoulderY - 14, 5, SKIN);
  head(ctx, cx + 1, s.y + 17, 14, -9, tailDy);
}

// Geduckt: Box ist nur ~40 px hoch, die Figur hockt komplett darin.
function duck(ctx, s) {
  const cx = s.x + s.w / 2;
  const bottom = s.y + s.h;
  const wobble = Math.sin(s.frame * 0.15) * 1;
  // Unterschenkel + Schuhe, Oberschenkel waagerecht, Rumpf nach vorn geneigt
  limb(ctx, cx - 6, bottom - 9, cx - 6, bottom - 4, 8, PANTS);
  disc(ctx, cx - 2, bottom - 3.5, 4, SHOES);
  rrect(ctx, cx - 14, bottom - 18, 26, 11, 5, PANTS);
  rrect(ctx, cx - 14, bottom - 31, 24, 17, 7, SHIRT);
  limb(ctx, cx + 4, bottom - 23, cx + 15, bottom - 12, 5, SKIN); // Arme auf den Knien
  limb(ctx, cx + 12, bottom - 9, cx + 12, bottom - 4, 8, PANTS);
  disc(ctx, cx + 16, bottom - 3.5, 4, SHOES);
  head(ctx, cx + 8, bottom - 29 + wobble, 10, -7, 4);
}

export const tilda = {
  id: 'tilda',
  name: 'Tilda',
  poses: { run, jump, duck },
};
