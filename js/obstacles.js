// Hindernis-Arten: Geometrie (Hitbox = Rechteck x/y/w/h), Spawn-Bereiche und Zeichnung.
// type 'jump': am Boden, darüber springen. type 'duck': fliegt über dem Boden und ist
// nicht überspringbar (breit genug), nur Ducken kommt durch.
// Neue Art = Eintrag in KINDS; test/obstacles.test.mjs prüft Überspringbarkeit bzw. Ducken.
import { GAME } from './config.js';
import { BOSSES } from './bosses.js';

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
  id: 'block', name: 'Block', type: 'jump', w: [30, 55], h: [40, 90],
  top: (h) => G - h,
  draw(ctx, o) {
    ctx.fillStyle = '#e8563f';
    ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#b83a27';
    ctx.fillRect(o.x, o.y, o.w, 8);
  },
};

const stone = {
  id: 'stone', name: 'Stein', type: 'jump', w: [56, 80], h: [34, 55],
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
  id: 'cactus', name: 'Kaktus', type: 'jump', w: [46, 46], h: [60, 95],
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
  id: 'pit', name: 'Abgrund', type: 'jump', w: [80, 110], h: [60, 60],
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

const log = {
  id: 'log', name: 'Baumstamm', type: 'jump', w: [60, 90], h: [36, 50],
  top: (h) => G - h,
  draw(ctx, o) {
    const { x, y, w, h } = o;
    rrect(ctx, x, y, w, h, h / 2, '#8b5a2b');
    disc(ctx, x + h / 2, y + h / 2, h / 2 - 3, '#d9a866');
    disc(ctx, x + h / 2, y + h / 2, h / 5, '#8b5a2b');
  },
};

const barrel = {
  id: 'barrel', name: 'Fass', type: 'jump', w: [44, 54], h: [55, 75],
  top: (h) => G - h,
  draw(ctx, o) {
    const { x, y, w, h } = o;
    rrect(ctx, x, y, w, h, 14, '#a8672f');
    ctx.fillStyle = '#4a4f59';
    for (const f of [0.18, 0.72]) ctx.fillRect(x, y + h * f, w, 8);
  },
};

const hedgehog = {
  id: 'hedgehog', name: 'Igel', type: 'jump', w: [60, 76], h: [36, 46],
  top: (h) => G - h,
  draw(ctx, o) {
    const { x, y, w, h } = o;
    for (let i = 0; i < 6; i++) {
      const sx = x + 8 + i * (w - 16) / 6;
      path(ctx, [[sx, y + h * 0.6], [sx + 10, y], [sx + 18, y + h * 0.6]], '#5b4332');
    }
    rrect(ctx, x + 6, y + h * 0.35, w - 6, h * 0.65, h * 0.3, '#7b5b43');
    disc(ctx, x + 10, y + h * 0.72, h * 0.24, '#e3bd93');
    disc(ctx, x + 6, y + h * 0.7, 4, '#111');
  },
};

const snowman = {
  id: 'snowman', name: 'Schneemann', type: 'jump', w: [46, 56], h: [70, 90],
  top: (h) => G - h,
  draw(ctx, o) {
    const { x, y, w, h } = o;
    const cx = x + w / 2;
    disc(ctx, cx, y + h * 0.72, h * 0.28, '#f4f8ff');
    disc(ctx, cx, y + h * 0.28, h * 0.22, '#f4f8ff');
    path(ctx, [[cx - 8, y + h * 0.3], [cx - 28, y + h * 0.34], [cx - 8, y + h * 0.37]], '#f4852a');
    disc(ctx, cx - 9, y + h * 0.22, 3, '#111');
    disc(ctx, cx + 6, y + h * 0.22, 3, '#111');
  },
};

// ---------- Ducken ----------

const birds = {
  id: 'birds', name: 'Vogelschwarm', type: 'duck', w: [170, 220], h: [70, 70], speedBonus: 2,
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
  id: 'plane', name: 'Flugzeug', type: 'duck', w: [240, 280], h: [70, 70], speedBonus: 3,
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
  id: 'storm', name: 'Gewitterwolke', type: 'duck', w: [200, 280], h: [90, 90],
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

const bats = {
  id: 'bats', name: 'Fledermäuse', type: 'duck', w: [180, 230], h: [70, 70], speedBonus: 1,
  top: (h) => BOTTOM - h,
  draw(ctx, o) {
    for (let i = 0; i < 4; i++) {
      const bx = o.x + 25 + i * (o.w - 50) / 3;
      const by = o.y + 25 + (i % 2) * 22;
      const f = Math.sin(o.age * 0.4 + i) * 12;
      path(ctx, [[bx, by], [bx - 26, by - f], [bx - 12, by + 10]], '#3b2a55');
      path(ctx, [[bx, by], [bx + 26, by - f], [bx + 12, by + 10]], '#3b2a55');
      disc(ctx, bx, by + 4, 10, '#3b2a55');
      disc(ctx, bx - 4, by + 2, 2, '#ff5050');
      disc(ctx, bx + 4, by + 2, 2, '#ff5050');
    }
  },
};

const balloon = {
  id: 'balloon', name: 'Zeppelin', type: 'duck', w: [200, 250], h: [90, 90], speedBonus: 1,
  top: (h) => BOTTOM - h,
  draw(ctx, o) {
    const { x, y, w, h } = o;
    rrect(ctx, x, y, w, h * 0.68, h * 0.34, '#e0567a');
    rrect(ctx, x + w * 0.25, y + h * 0.1, w * 0.12, h * 0.48, 8, '#ffd23f');
    rrect(ctx, x + w * 0.55, y + h * 0.1, w * 0.12, h * 0.48, 8, '#ffd23f');
    rrect(ctx, x + w * 0.36, y + h * 0.68, w * 0.28, h * 0.3, 8, '#7a4d24');
  },
};

const ufo = {
  id: 'ufo', name: 'UFO', type: 'duck', w: [180, 220], h: [80, 80], speedBonus: 2,
  top: (h) => BOTTOM - h,
  draw(ctx, o) {
    const { x, y, w, h } = o;
    disc(ctx, x + w / 2, y + h * 0.42, h * 0.38, '#9fe8ff');
    rrect(ctx, x, y + h * 0.45, w, h * 0.4, h * 0.2, '#9aa3b8');
    for (let i = 0; i < 5; i++) disc(ctx, x + 25 + i * (w - 50) / 4, y + h * 0.65, 7, (i + Math.floor(o.age / 8)) % 2 ? '#ffd23f' : '#5cd65c');
  },
};

const bees = {
  id: 'bees', name: 'Bienenschwarm', type: 'duck', w: [180, 220], h: [70, 70], speedBonus: 1,
  top: (h) => BOTTOM - h,
  draw(ctx, o) {
    for (let i = 0; i < 9; i++) {
      const bx = o.x + 14 + i * (o.w - 28) / 8 + Math.sin(o.age * 0.2 + i) * 6;
      const by = o.y + 16 + ((i * 23) % 40) + Math.cos(o.age * 0.25 + i) * 6;
      disc(ctx, bx - 3, by - 9, 7, 'rgba(255,255,255,0.85)');
      disc(ctx, bx, by, 10, '#ffd23f');
      ctx.fillStyle = '#222';
      ctx.fillRect(bx - 2, by - 9, 4, 18);
    }
  },
};

const rocket = {
  id: 'rocket', name: 'Rakete', type: 'duck', w: [180, 230], h: [70, 70], speedBonus: 3,
  top: (h) => BOTTOM - h,
  draw(ctx, o) {
    const { x, y, w, h } = o;
    path(ctx, [[x, y + h / 2], [x + 45, y + 14], [x + 45, y + h - 14]], '#d9483b');
    rrect(ctx, x + 40, y + 14, w - 90, h - 28, 6, '#e8e8f0');
    path(ctx, [[x + w - 80, y + 16], [x + w - 45, y], [x + w - 50, y + 20]], '#d9483b');
    path(ctx, [[x + w - 80, y + h - 16], [x + w - 45, y + h], [x + w - 50, y + h - 20]], '#d9483b');
    path(ctx, [[x + w - 50, y + 22], [x + w - (o.age % 10), y + h / 2], [x + w - 50, y + h - 22]], '#ffb020');
    disc(ctx, x + 75, y + h / 2, 10, '#7ec8ff');
  },
};

// Reihenfolge je Typ = Reihenfolge der Freischaltung (js/levels.js).
export const KINDS = [block, stone, cactus, pit, log, barrel, hedgehog, snowman, birds, plane, storm, bats, balloon, ufo, bees, rocket];

// Geschosse der Endgegner: unten eine Kugel (springen), oben eine Welle (ducken).
export const BOSS_KINDS = BOSSES.flatMap((boss) => [
  {
    id: `${boss.id}-shot`, type: 'jump', w: [52, 52], h: [52, 52],
    top: (h) => G - h,
    draw(ctx, o) {
      const r = o.w / 2;
      disc(ctx, o.x + r, o.y + r, r, boss.shot);
      const a = -o.age * 0.2;
      disc(ctx, o.x + r + Math.cos(a) * r * 0.55, o.y + r + Math.sin(a) * r * 0.55, 6, '#fff');
      disc(ctx, o.x + r - Math.cos(a) * r * 0.4, o.y + r - Math.sin(a) * r * 0.4, 9, 'rgba(0,0,0,0.25)');
    },
  },
  {
    id: `${boss.id}-wave`, type: 'duck', w: [200, 200], h: [70, 70],
    top: (h) => BOTTOM - h,
    draw(ctx, o) {
      for (let i = 0; i < 5; i++) {
        const r = 34 - i * 4;
        disc(ctx, o.x + 34 + i * 37, o.y + o.h / 2 + Math.sin(o.age * 0.3 + i) * (35 - r), r, boss.wave);
      }
      disc(ctx, o.x + 34, o.y + o.h / 2, 16, '#fff');
    },
  },
]);
const ALL_KINDS = [...KINDS, ...BOSS_KINDS];

export const kindsOfType = (type) => KINDS.filter((k) => k.type === type);

const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

export function makeObstacle(kind, x, w, h) {
  return {
    kind: kind.id, type: kind.type, x, y: kind.top(h), w, h,
    speedBonus: kind.speedBonus || 0, passed: false, age: 0,
  };
}

const size = (kind) => [randInt(...kind.w), randInt(...kind.h)];

// Luft-Hindernisse werden bei höherem Tempo breiter, damit man nie darüber springen kann.
export function spawnKind(kind, x, speed = GAME.speed) {
  const [w, h] = size(kind);
  return makeObstacle(kind, x, kind.type === 'duck' ? Math.round((w * speed) / GAME.speed) : w, h);
}

export function drawObstacle(ctx, o, env) {
  ALL_KINDS.find((k) => k.id === o.kind).draw(ctx, o, env);
}

// Kurzformen (Tests, einfache Fälle)
export const groundObstacle = (x, w, h) => makeObstacle(block, x, w, h);
export const overheadObstacle = (x, w) => makeObstacle(storm, x, w, storm.h[0]);
