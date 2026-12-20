// Hindernis-Arten: Geometrie (Hitbox = Rechteck x/y/w/h), Spawn-Bereiche und Zeichnung.
// type 'jump': am Boden, darüber springen. type 'duck': hängt/fliegt über dem Boden und ist
// nicht überspringbar (bis zur Decke oder breit genug), nur Ducken kommt durch.
// Neue Art = Eintrag in KINDS; test/obstacles.test.mjs prüft Überspringbarkeit bzw. Ducken.
import { GAME } from './config.js';

const G = GAME.groundY;
const BOTTOM = G - GAME.overheadClearance; // Unterkante aller Duck-Hindernisse

function path(ctx, pts, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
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

function disc(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

// ---------- Springen ----------

const block = {
  id: 'block', type: 'jump', w: [30, 55], h: [40, 90],
  top: (h) => G - h,
  draw(ctx, o) {
    ctx.fillStyle = '#e8563f';
    ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#b83a27';
    ctx.fillRect(o.x, o.y, o.w, 8);
  },
};

const stone = {
  id: 'stone', type: 'jump', w: [56, 80], h: [34, 55],
  top: (h) => G - h,
  draw(ctx, o) {
    const { x, y, w, h } = o;
    ctx.fillStyle = '#8a8f98';
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.quadraticCurveTo(x - 2, y + h * 0.35, x + w * 0.3, y + 2);
    ctx.quadraticCurveTo(x + w * 0.55, y - 4, x + w * 0.8, y + h * 0.18);
    ctx.quadraticCurveTo(x + w + 3, y + h * 0.5, x + w, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#aab0ba'; // Licht
    ctx.beginPath();
    ctx.ellipse(x + w * 0.38, y + h * 0.3, w * 0.16, h * 0.12, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5f646c'; // Risse
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.62, y + h * 0.35);
    ctx.lineTo(x + w * 0.52, y + h * 0.6);
    ctx.lineTo(x + w * 0.6, y + h * 0.85);
    ctx.stroke();
  },
};

const cactus = {
  id: 'cactus', type: 'jump', w: [46, 46], h: [60, 95],
  top: (h) => G - h,
  draw(ctx, o) {
    const { x, y, w, h } = o;
    const cx = x + w / 2;
    const green = '#3c9a4a';
    rrect(ctx, cx - 10, y, 20, h, 10, green); // Stamm
    const armY = y + h * 0.4;
    rrect(ctx, x, armY, 12, 8, 4, green); // linker Arm
    rrect(ctx, x, armY - 16, 10, 24, 5, green);
    rrect(ctx, x + w - 12, armY + 12, 12, 8, 4, green); // rechter Arm
    rrect(ctx, x + w - 10, armY - 2, 10, 22, 5, green);
    ctx.fillStyle = '#d8f0c0'; // Stacheln
    for (let i = 0; i < 5; i++) ctx.fillRect(cx - 1 + (i % 2 ? 4 : -5), y + 10 + i * (h - 20) / 5, 2, 5);
    ctx.fillStyle = '#c0392b'; // Blüte
    ctx.beginPath();
    ctx.arc(cx, y + 2, 5, 0, Math.PI * 2);
    ctx.fill();
  },
};

// Abgrund: Lücke im Boden. Die Hitbox beginnt knapp über dem Boden, sie trifft also nur,
// wer am Boden darüber läuft; 12 px Höhe genügen zum Überspringen.
const pit = {
  id: 'pit', type: 'jump', w: [90, 130], h: [60, 60],
  top: () => G - 20,
  draw(ctx, o, { H }) {
    const gap = ctx.createLinearGradient(0, G, 0, H);
    gap.addColorStop(0, '#2b1a14');
    gap.addColorStop(0.6, '#1a0f0f');
    gap.addColorStop(1, '#ff6a00');
    ctx.fillStyle = gap;
    ctx.fillRect(o.x, G, o.w, H - G);
    ctx.fillStyle = '#5cb85c'; // Grasrand mit Zacken
    for (let i = 0; i < o.w; i += 14) path(ctx, [[o.x + i, G], [o.x + i + 7, G + 12], [o.x + i + 14, G]], '#5cb85c');
    ctx.fillStyle = 'rgba(255,200,80,0.35)'; // Glut
    for (let i = 0; i < 4; i++) {
      const gx = o.x + ((i * 37 + o.age * 0.6) % o.w);
      ctx.fillRect(gx, H - 30 - ((i * 13 + o.age) % 40), 4, 4);
    }
  },
};

// ---------- Ducken ----------

const beam = {
  id: 'beam', type: 'duck', w: [160, 260], h: [G - GAME.overheadClearance, G - GAME.overheadClearance],
  top: () => 0,
  draw(ctx, o) {
    const solid = o.h - 18;
    ctx.fillStyle = '#6b4a8a';
    ctx.fillRect(o.x, o.y, o.w, solid);
    for (let x = o.x, i = 0; x < o.x + o.w; x += 24, i++) {
      ctx.fillStyle = i % 2 ? '#222' : '#ffd23f';
      ctx.fillRect(x, solid, Math.min(24, o.x + o.w - x), 18);
    }
  },
};

const birds = {
  id: 'birds', type: 'duck', w: [170, 220], h: [70, 70], speedBonus: 2,
  top: (h) => BOTTOM - h,
  draw(ctx, o) {
    const n = 3;
    for (let i = 0; i < n; i++) {
      // V-Formation: Anführer vorn (links), die anderen gestaffelt dahinter
      const bx = o.x + 30 + i * (o.w - 70) / (n - 1);
      const by = o.y + (i === 1 ? 14 : i === 0 ? 30 : 44) + (i === 1 ? 4 : 0);
      const flap = Math.sin(o.age * 0.3 + i * 1.3);
      ctx.strokeStyle = '#33415c';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx - 20, by - flap * 14);
      ctx.lineTo(bx, by + 2);
      ctx.lineTo(bx + 20, by - flap * 14);
      ctx.stroke();
      disc(ctx, bx, by + 4, 9, '#33415c');
      path(ctx, [[bx - 11, by + 3], [bx - 22, by + 6], [bx - 11, by + 8]], '#f4a23a'); // Schnabel
      disc(ctx, bx - 5, by + 1, 2, '#fff');
    }
  },
};

const plane = {
  id: 'plane', type: 'duck', w: [240, 280], h: [70, 70], speedBonus: 3,
  top: (h) => BOTTOM - h,
  draw(ctx, o) {
    const { x, y, w, h } = o;
    const midY = y + h * 0.6;
    rrect(ctx, x + 20, midY - 16, w - 40, 32, 16, '#e8e8f0'); // Rumpf
    rrect(ctx, x + 20, midY + 2, w - 40, 14, 7, '#c0392b'); // Streifen
    path(ctx, [[x + w - 50, midY - 12], [x + w - 6, y + 2], [x + w - 28, y + 2], [x + w - 22, midY - 14]], '#c0392b'); // Leitwerk
    rrect(ctx, x + w * 0.4, midY - 4, w * 0.3, 10, 5, '#a9acc0'); // Tragfläche
    for (let i = 0; i < 4; i++) rrect(ctx, x + 60 + i * 26, midY - 10, 14, 10, 3, '#7ec8ff'); // Fenster
    ctx.fillStyle = '#444'; // Propeller dreht (Blattbreite pulsiert)
    const blade = 6 + Math.abs(Math.sin(o.age * 0.7)) * (h * 0.6);
    ctx.fillRect(x + 10, midY - blade / 2, 5, blade);
    disc(ctx, x + 16, midY, 5, '#222');
  },
};

const storm = {
  id: 'storm', type: 'duck', w: [200, 280], h: [90, 90],
  top: (h) => BOTTOM - h,
  draw(ctx, o) {
    const { x, y, w, h } = o;
    const dark = '#4b5468';
    const blobs = Math.round(w / 40);
    for (let i = 0; i < blobs; i++) {
      const cx = x + 25 + (i * (w - 50)) / (blobs - 1);
      disc(ctx, cx, y + h * 0.55 + (i % 2 ? -8 : 6), 30 + (i % 3) * 5, dark);
    }
    rrect(ctx, x + 10, y + h * 0.5, w - 20, h * 0.5, 14, dark);
    // Blitz blinkt (bleibt innerhalb der Wolke)
    if (Math.floor(o.age / 12) % 3 === 0) {
      path(ctx, [[x + w * 0.5, y + h * 0.35], [x + w * 0.5 - 12, y + h * 0.7], [x + w * 0.5 - 2, y + h * 0.7], [x + w * 0.5 - 10, y + h - 4], [x + w * 0.5 + 14, y + h * 0.58], [x + w * 0.5 + 3, y + h * 0.58], [x + w * 0.5 + 12, y + h * 0.35]], '#ffe14d');
    }
  },
};

export const KINDS = [block, stone, cactus, pit, beam, birds, plane, storm];
export const kindsOfType = (type) => KINDS.filter((k) => k.type === type);

const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

export function makeObstacle(kind, x, w, h) {
  return {
    kind: kind.id, type: kind.type, x, y: kind.top(h), w, h,
    speedBonus: kind.speedBonus || 0, passed: false, age: 0,
  };
}

// Zufälliges Hindernis des Typs 'jump' | 'duck' mit zufälligen Maßen aus dem Bereich der Art.
export function spawnObstacle(type, x) {
  const list = kindsOfType(type);
  const kind = list[Math.floor(Math.random() * list.length)];
  return makeObstacle(kind, x, randInt(...kind.w), randInt(...kind.h));
}

export function drawObstacle(ctx, o, env) {
  KINDS.find((k) => k.id === o.kind).draw(ctx, o, env);
}

// Kurzformen (Tests, einfache Fälle)
export const groundObstacle = (x, w, h) => makeObstacle(block, x, w, h);
export const overheadObstacle = (x, w) => makeObstacle(beam, x, w, beam.h[0]);
