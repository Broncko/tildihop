// Spiellogik + Rendering des Auto-Runners (ohne Netzwerk).
import { GAME } from './config.js';
import { playerBox, collides, groundObstacle, overheadObstacle } from './collision.js';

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
  let duckUntil = 0;     // Ducken aktiv bis (ms, performance.now); Infinity = gehalten (Taste)
  let lastKind = 'ground';
  let remoteDuckFrames = 0;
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
    duckUntil = 0; // Sprung gewinnt immer (tiefes Einsinken vor dem Absprung kann wie Ducken aussehen)
    return true;
  }

  // active=true: Ducken (remote: gilt duckTimeoutMs, muss aufgefrischt werden; lokal: bis false).
  function setDuck(active, source = 'local') {
    if (source === 'remote' && active) remoteDuckFrames = 30;
    if (!active) duckUntil = 0;
    else duckUntil = source === 'remote' ? performance.now() + GAME.duckTimeoutMs : Infinity;
  }

  // Geduckt nur am Boden; in der Luft zählt die Steh-Höhe.
  const isDucking = () => player.onGround && performance.now() < duckUntil;

  function spawnObstacle() {
    if (Math.random() < GAME.overheadChance) {
      obstacles.push(overheadObstacle(W + 10, randInt(160, 260)));
      return 'overhead';
    }
    obstacles.push(groundObstacle(W + 10, randInt(30, 55), randInt(40, 90)));
    return 'ground';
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
      const kind = spawnObstacle();
      nextSpawnIn = randInt(GAME.spawnMinFrames, GAME.spawnMaxFrames);
      if (kind !== lastKind) nextSpawnIn += GAME.typeChangeGapFrames; // landen, dann ducken (oder umgekehrt)
      lastKind = kind;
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

    const box = playerBox(player, isDucking());
    if (obstacles.some((o) => collides(box, o))) {
      score = 0;
      obstacles = [];
      nextSpawnIn = 90;
      lastKind = 'ground';
      flashFrames = 20;
    }

    groundOffset = (groundOffset + GAME.speed) % 40;
    if (flashFrames > 0) flashFrames--;
    if (remoteFrames > 0) remoteFrames--;
    if (remoteDuckFrames > 0) remoteDuckFrames--;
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
      if (o.kind === 'overhead') {
        // hängender Balken: Kette von oben, Warnstreifen an der Unterkante
        ctx.fillStyle = '#6b4a8a';
        ctx.fillRect(o.x, o.y, o.w, o.h - 18);
        const bottom = o.y + o.h - 18;
        for (let x = o.x, i = 0; x < o.x + o.w; x += 24, i++) {
          ctx.fillStyle = i % 2 ? '#222' : '#ffd23f';
          ctx.fillRect(x, bottom, Math.min(24, o.x + o.w - x), 18);
        }
        continue;
      }
      ctx.fillStyle = '#e8563f';
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.fillStyle = '#b83a27';
      ctx.fillRect(o.x, o.y, o.w, 8);
    }

    // Spieler (geduckt: gestaucht, gleiche Breite)
    const p = playerBox(player, isDucking());
    ctx.fillStyle = '#ffb300';
    roundRect(p.x, p.y, p.w, p.h, 14);
    const eyeY = p.y + (p.h < player.h ? 14 : 22);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p.x + 36, eyeY, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(p.x + 39, eyeY + 1, 5, 0, Math.PI * 2);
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

    if (remoteDuckFrames > 0 && remoteFrames === 0) {
      ctx.textAlign = 'left';
      ctx.font = 'bold 36px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(20,60,120,0.9)';
      ctx.fillText('📱 Ducken!', 40, 80);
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

  return { triggerJump, setDuck };
}
