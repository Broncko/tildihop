// Spiellogik + Rendering des Auto-Runners (ohne Netzwerk).
import { GAME } from './config.js';

const STEP_MS = 1000 / 60;

export function createGame(canvas) {
  const ctx = canvas.getContext('2d');
  const W = GAME.width;
  const H = GAME.height;

  const player = { x: 180, y: GAME.groundY - 72, w: 56, h: 72, vy: 0, onGround: true };
  let obstacles = [];
  let score = 0;
  let best = 0;
  let nextSpawnIn = 90;
  let lastJumpAt = -Infinity;
  let flashFrames = 0;   // roter Flash bei Kollision
  let remoteFrames = 0;  // Anzeige „Sprung vom Handy“
  let groundOffset = 0;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = `${W * scale}px`;
    canvas.style.height = `${H * scale}px`;
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  function randInt(min, max) {
    return min + Math.floor(Math.random() * (max - min + 1));
  }

  function triggerJump(source = 'local') {
    if (source === 'remote') remoteFrames = 30;
    const now = performance.now();
    if (!player.onGround || now - lastJumpAt < GAME.jumpMinIntervalMs) return false;
    player.vy = GAME.jumpVelocity;
    player.onGround = false;
    lastJumpAt = now;
    return true;
  }

  function spawnObstacle() {
    const h = randInt(40, 90);
    const w = randInt(30, 55);
    obstacles.push({ x: W + 10, y: GAME.groundY - h, w, h, passed: false });
  }

  function collides(o) {
    const s = GAME.hitboxShrink;
    return (
      player.x + s < o.x + o.w - s &&
      player.x + player.w - s > o.x + s &&
      player.y + s < o.y + o.h &&
      player.y + player.h > o.y + s
    );
  }

  function update() {
    // Spieler-Physik
    player.vy += GAME.gravity;
    player.y += player.vy;
    const floor = GAME.groundY - player.h;
    if (player.y >= floor) {
      player.y = floor;
      player.vy = 0;
      player.onGround = true;
    }

    // Hindernisse
    if (--nextSpawnIn <= 0) {
      spawnObstacle();
      nextSpawnIn = randInt(GAME.spawnMinFrames, GAME.spawnMaxFrames);
    }
    for (const o of obstacles) {
      o.x -= GAME.speed;
      if (!o.passed && o.x + o.w < player.x) {
        o.passed = true;
        score++;
        best = Math.max(best, score);
      }
    }
    obstacles = obstacles.filter((o) => o.x + o.w > -20);

    if (obstacles.some(collides)) {
      score = 0;
      obstacles = [];
      nextSpawnIn = 90;
      flashFrames = 20;
    }

    groundOffset = (groundOffset + GAME.speed) % 40;
    if (flashFrames > 0) flashFrames--;
    if (remoteFrames > 0) remoteFrames--;
  }

  function draw() {
    // Himmel
    const sky = ctx.createLinearGradient(0, 0, 0, GAME.groundY);
    sky.addColorStop(0, '#6ec6ff');
    sky.addColorStop(1, '#d4f1ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, GAME.groundY);

    // Boden
    ctx.fillStyle = '#5cb85c';
    ctx.fillRect(0, GAME.groundY, W, 24);
    ctx.fillStyle = '#8b5a2b';
    ctx.fillRect(0, GAME.groundY + 24, W, H - GAME.groundY - 24);
    ctx.fillStyle = '#7a4d24';
    for (let x = -groundOffset; x < W; x += 40) ctx.fillRect(x, GAME.groundY + 40, 20, 8);

    // Hindernisse
    for (const o of obstacles) {
      ctx.fillStyle = '#e8563f';
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.fillStyle = '#b83a27';
      ctx.fillRect(o.x, o.y, o.w, 8);
    }

    // Spieler
    const p = player;
    ctx.fillStyle = '#ffb300';
    roundRect(p.x, p.y, p.w, p.h, 14);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p.x + 36, p.y + 22, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(p.x + 39, p.y + 23, 5, 0, Math.PI * 2);
    ctx.fill();

    // Score
    ctx.fillStyle = '#123';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(score), W - 40, 90);
    ctx.font = '28px system-ui, sans-serif';
    ctx.fillText(`Rekord: ${best}`, W - 40, 130);

    if (remoteFrames > 0) {
      ctx.textAlign = 'left';
      ctx.font = 'bold 36px system-ui, sans-serif';
      ctx.fillStyle = `rgba(20,60,120,${remoteFrames / 30})`;
      ctx.fillText('📱 Sprung!', 40, 80);
    }

    if (flashFrames > 0) {
      ctx.fillStyle = `rgba(255,0,0,${(flashFrames / 20) * 0.4})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
  }

  let last = performance.now();
  let acc = 0;
  function loop(now) {
    acc += Math.min(now - last, 250); // nach Tab-Wechsel nicht nachholen
    last = now;
    while (acc >= STEP_MS) {
      update();
      acc -= STEP_MS;
    }
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return { triggerJump };
}
