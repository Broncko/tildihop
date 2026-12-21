// Spiellogik + Rendering des Auto-Runners (ohne Netzwerk).
import { GAME } from './config.js';
import { getCharacter, drawCharacter } from './characters/index.js';
import { playerBox, collides, jumpCue } from './collision.js';
import { spawnKind, drawObstacle, kindsOfType, BOSS_KINDS } from './obstacles.js';
import { BOSSES } from './bosses.js';
import {
  LEVELS, isBossLevel, bossIndex, levelSpeed, levelSpawnRange, unlockedCount,
  pickKind, createProgress, passObstacle, hitObstacle,
} from './levels.js';

const STEP_MS = 1000 / 60;

// onEvent({ type: 'level', level, boss }) meldet jedes neue Level (boss = Endgegner oder null).
export function createGame(canvas, { character: characterId, level: startLevel = 1, onEvent = () => {} } = {}) {
  const character = getCharacter(characterId);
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
  let lastType = 'jump';
  let remoteDuckFrames = 0;
  let flashFrames = 0;   // roter Flash bei Kollision
  let remoteFrames = 0;  // Anzeige „Sprung vom Handy“
  let groundOffset = 0;
  let animFrame = 0;     // Animationszähler der Figur (60/s)
  const progress = createProgress(startLevel);
  let levelStartScore = 0;
  let bannerFrames = 150; // Einblendung zum Levelbeginn
  let boss = null;        // Endgegner des Levels oder null
  let bossFrames = 0;     // Bilder seit seinem Auftritt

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

  let paused = false;
  let destroyed = false;
  let rafId = null;

  function startLevelNow() {
    boss = isBossLevel(progress.level) ? BOSSES[bossIndex(progress.level, BOSSES.length)] : null;
    bossFrames = 0;
    bannerFrames = 150;
    levelStartScore = score;
    nextSpawnIn = 120; // Zeit zum Lesen der Einblendung
    onEvent({ type: 'level', level: progress.level, boss });
  }

  function spawn(type) {
    if (boss) {
      const kind = BOSS_KINDS.find((k) => k.id === `${boss.id}-${type === 'jump' ? 'shot' : 'wave'}`);
      return spawnKind(kind, W - 260, levelSpeed(progress.level)); // fliegt vom Endgegner los
    }
    return spawnKind(pickKind(kindsOfType(type), progress.level), W + 10, levelSpeed(progress.level));
  }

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
      const type = Math.random() < GAME.overheadChance ? 'duck' : 'jump';
      obstacles.push({ ...spawn(type), level: progress.level });
      nextSpawnIn = randInt(...levelSpawnRange(progress.level));
      if (type !== lastType) nextSpawnIn += GAME.typeChangeGapFrames; // landen, dann ducken (oder umgekehrt)
      lastType = type;
    }
    const speed = levelSpeed(progress.level);
    let levelUp = false;
    for (const o of obstacles) {
      o.x -= speed + o.speedBonus;
      o.age++;
      if (!o.passed && o.x + o.w < player.x) {
        o.passed = true;
        score++;
        best = Math.max(best, score);
        // Nur Hindernisse des laufenden Levels zählen (Nachzügler nicht)
        if (o.level === progress.level && passObstacle(progress)) levelUp = true;
      }
    }
    obstacles = obstacles.filter((o) => o.x + o.w > -20);
    if (levelUp) startLevelNow();

    const box = playerBox(player, isDucking());
    if (obstacles.some((o) => collides(box, o))) {
      score = levelStartScore; // Level bleibt, nur etwas Fortschritt geht verloren
      hitObstacle(progress);
      obstacles = [];
      nextSpawnIn = 90;
      lastType = 'jump';
      flashFrames = 20;
    }

    animFrame++;
    groundOffset = (groundOffset + speed) % 40;
    if (boss) bossFrames++;
    if (bannerFrames > 0) bannerFrames--;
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

    // Endgegner fährt von rechts herein
    if (boss) boss.draw(ctx, W - 150 + Math.max(0, 60 - bossFrames) * 6, GAME.groundY, bossFrames);

    // Hindernisse
    for (const o of obstacles) drawObstacle(ctx, o, { W, H });

    // Spieler: Pose aus dem Spielzustand, Zeichnen übernimmt die Figur
    const ducking = isDucking();
    const pose = ducking ? 'duck' : player.onGround ? 'run' : 'jump';
    const b = playerBox(player, ducking);
    drawCharacter(character, ctx, pose, { x: b.x, y: b.y, w: b.w, h: b.h, frame: animFrame, vy: player.vy });

    // Absprung-Hinweis (#23): Pfeil über dem Hindernis, solange die Figur noch am Boden ist
    const cue = player.onGround && jumpCue(player, obstacles, levelSpeed(progress.level));
    if (cue) {
      const cx = cue.x + cue.w / 2;
      const top = Math.min(cue.y, GAME.groundY - 40) - 24 - Math.abs(Math.sin(animFrame * 0.2)) * 12;
      ctx.textAlign = 'center';
      ctx.font = 'bold 44px system-ui, sans-serif';
      ctx.lineWidth = 8;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#123';
      ctx.fillStyle = '#ffd23f';
      ctx.strokeText('⬆ Spring!', cx, top);
      ctx.fillText('⬆ Spring!', cx, top);
    }

    // Score
    ctx.fillStyle = '#123';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(score), W - 40, 90);
    ctx.font = '28px system-ui, sans-serif';
    ctx.fillText(`Rekord: ${best}`, W - 40, 130);

    // Level und Fortschritt (beim Endgegner: seine Kraft)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#123';
    ctx.font = 'bold 36px system-ui, sans-serif';
    ctx.fillText(boss ? `Level ${progress.level} · ${boss.name}` : `Level ${progress.level}`, W / 2, 52);
    const share = progress.done / LEVELS.obstaclesPerLevel;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(W / 2 - 150, 68, 300, 16);
    ctx.fillStyle = boss ? '#d9483b' : '#2f9e44';
    ctx.fillRect(W / 2 - 150, 68, 300 * (boss ? 1 - share : share), 16);

    if (bannerFrames > 0) {
      let title = `Level ${progress.level}`;
      let sub = 'Los geht’s!';
      if (boss) {
        title = `Endgegner: ${boss.name}`;
        sub = 'Spring und duck dich, bis er aufgibt!';
      } else if (progress.level > 1) {
        const news = ['jump', 'duck']
          .map((t) => kindsOfType(t))
          .filter((kinds) => unlockedCount(progress.level, kinds.length) > unlockedCount(progress.level - 1, kinds.length))
          .map((kinds) => kinds[unlockedCount(progress.level, kinds.length) - 1].name);
        sub = news.length ? `Neu: ${news.join(' und ')}` : 'Jetzt noch schneller!';
      }
      ctx.lineWidth = 10;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#123';
      ctx.fillStyle = '#ffd23f';
      for (const [text, size, y] of [[title, 72, 220], [sub, 40, 285]]) {
        ctx.font = `bold ${size}px system-ui, sans-serif`;
        ctx.strokeText(text, W / 2, y);
        ctx.fillText(text, W / 2, y);
      }
    }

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

  let last = performance.now();
  let acc = 0;
  function loop(now) {
    if (destroyed) return;
    // Pause: Bild bleibt stehen, Zeit wird nicht nachgeholt.
    acc += paused ? 0 : Math.min(now - last, 250); // nach Tab-Wechsel nicht nachholen
    last = now;
    while (acc >= STEP_MS) {
      update();
      acc -= STEP_MS;
    }
    draw();
    rafId = requestAnimationFrame(loop);
  }
  if (startLevel > 1) startLevelNow();
  rafId = requestAnimationFrame(loop);

  return {
    triggerJump,
    setDuck,
    setPaused(p) {
      paused = !!p;
      if (paused) duckUntil = 0;
    },
    destroy() {
      destroyed = true;
      if (rafId != null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
