// Die fünf Endgegner des Jump'n'Run (#25). Jeder hat eine eigene Figur, eigene Musik und
// eigene Geschosse: unten rollt etwas an (springen), oben fliegt etwas heran (ducken).

function disc(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function poly(ctx, pts, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
}

function eyes(ctx, x, y, gap, r) {
  for (const dx of [0, gap]) {
    disc(ctx, x + dx, y, r, '#fff');
    disc(ctx, x + dx - r * 0.3, y, r * 0.55, '#111');
  }
}

// draw(ctx, x, y, t): (x, y) = Bodenmitte der Figur, t = Bilderzähler; Blick nach links.
export const BOSSES = [
  {
    id: 'troll', name: 'Troll Rumpel', music: 'boss-troll', shot: '#7d6b57', wave: '#8fbf4f',
    draw(ctx, x, y, t) {
      const b = Math.sin(t * 0.1) * 5;
      for (const dx of [-45, 45]) disc(ctx, x + dx, y - 20, 28, '#4f7a2e'); // Füße
      disc(ctx, x, y - 100 + b, 85, '#6a9b3a');
      disc(ctx, x, y - 195 + b, 55, '#7bb044');
      eyes(ctx, x - 28, y - 205 + b, 34, 12);
      poly(ctx, [[x - 34, y - 170 + b], [x - 22, y - 190 + b], [x - 10, y - 170 + b]], '#fff'); // Zahn
      ctx.fillStyle = '#7a4d24'; // Keule
      ctx.fillRect(x - 130, y - 170 + b * 2, 26, 110);
      disc(ctx, x - 117, y - 175 + b * 2, 34, '#8b5a2b');
    },
  },
  {
    id: 'dragon', name: 'Drache Funki', music: 'boss-dragon', shot: '#e8641f', wave: '#ff9a1f',
    draw(ctx, x, y, t) {
      const f = Math.sin(t * 0.15) * 30;
      poly(ctx, [[x, y - 170], [x + 130, y - 250 - f], [x + 70, y - 120]], '#8e2c25'); // Flügel
      poly(ctx, [[x + 40, y - 60], [x + 150, y - 30], [x + 60, y - 20]], '#c0392b'); // Schwanz
      disc(ctx, x, y - 90, 70, '#d9483b');
      disc(ctx, x, y - 70, 45, '#f4c36a');
      disc(ctx, x - 50, y - 175, 45, '#d9483b');
      disc(ctx, x - 90, y - 160, 28, '#d9483b'); // Schnauze
      eyes(ctx, x - 68, y - 190, 30, 11);
      for (const dx of [-55, -25]) poly(ctx, [[x + dx, y - 215], [x + dx + 12, y - 250], [x + dx + 22, y - 212]], '#f4e3b0');
    },
  },
  {
    id: 'robot', name: 'Robo Klonk', music: 'boss-robot', shot: '#6d7a8c', wave: '#37d6e8',
    draw(ctx, x, y, t) {
      ctx.fillStyle = '#566275';
      ctx.fillRect(x - 55, y - 50, 30, 50);
      ctx.fillRect(x + 25, y - 50, 30, 50);
      ctx.fillStyle = '#8d9bb0';
      ctx.fillRect(x - 75, y - 170, 150, 122);
      ctx.fillStyle = '#aab7cc';
      ctx.fillRect(x - 55, y - 250, 110, 76);
      ctx.fillStyle = '#123';
      ctx.fillRect(x - 45, y - 232, 90, 26);
      ctx.fillStyle = '#ff4040'; // wanderndes Auge
      ctx.fillRect(x - 10 + Math.sin(t * 0.08) * 30, y - 228, 18, 18);
      ctx.fillStyle = '#566275';
      ctx.fillRect(x - 3, y - 280, 6, 30);
      disc(ctx, x, y - 284, 9, Math.floor(t / 15) % 2 ? '#ffd23f' : '#ff4040');
      for (let i = 0; i < 3; i++) disc(ctx, x - 40 + i * 40, y - 105, 12, ['#ffd23f', '#5cd65c', '#37d6e8'][i]);
    },
  },
  {
    id: 'octopus', name: 'Krake Blubba', music: 'boss-octopus', shot: '#8e5bc0', wave: '#5ab0ff',
    draw(ctx, x, y, t) {
      ctx.strokeStyle = '#8e5bc0';
      ctx.lineWidth = 24;
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const bx = x - 70 + i * 35;
        ctx.beginPath();
        ctx.moveTo(bx, y - 100);
        ctx.quadraticCurveTo(bx + Math.sin(t * 0.1 + i) * 40, y - 50, bx + (i - 2) * 18, y - 8);
        ctx.stroke();
      }
      disc(ctx, x, y - 160, 90, '#a46ad8');
      eyes(ctx, x - 45, y - 165, 55, 21);
      disc(ctx, x - 18, y - 118, 12, '#4b2670'); // Mund
      for (const [dx, dy] of [[30, -215], [55, -180], [-10, -225]]) disc(ctx, x + dx, y + dy, 9, '#c597ea');
    },
  },
  {
    id: 'ghost', name: 'Geist Huhu', music: 'boss-ghost', shot: '#b9c4ee', wave: '#e6e9ff',
    draw(ctx, x, y, t) {
      const b = Math.sin(t * 0.07) * 18 - 30;
      ctx.fillStyle = '#eef0ff';
      ctx.beginPath();
      ctx.arc(x, y - 160 + b, 80, Math.PI, 0);
      ctx.lineTo(x + 80, y - 40 + b);
      for (let i = 0; i < 4; i++) ctx.quadraticCurveTo(x + 60 - i * 40, y - 80 + b, x + 40 - i * 40, y - 40 + b);
      ctx.closePath();
      ctx.fill();
      for (const dx of [-38, 16]) disc(ctx, x + dx, y - 170 + b, 15, '#232946');
      disc(ctx, x - 12, y - 120 + b, 20, '#232946');
      poly(ctx, [[x - 40, y - 235 + b], [x - 32, y - 285 + b], [x - 10, y - 252 + b], [x + 8, y - 295 + b], [x + 24, y - 252 + b], [x + 46, y - 282 + b], [x + 44, y - 232 + b]], '#ffd23f'); // Krone
    },
  },
];
