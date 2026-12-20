// Die ursprüngliche Platzhalter-Figur (gelber Block). Dient auch als Beispiel für eine
// minimale Figur: jede Pose zeichnet in die übergebene Box.

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

function body(ctx, s) {
  ctx.fillStyle = '#ffb300';
  rr(ctx, s.x, s.y, s.w, s.h, 14);
  const eyeY = s.y + (s.h < 60 ? 14 : 22);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(s.x + 36, eyeY, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(s.x + 39, eyeY + 1, 5, 0, Math.PI * 2);
  ctx.fill();
}

export const block = {
  id: 'block',
  name: 'Block',
  poses: { run: body, jump: body, duck: body },
};
