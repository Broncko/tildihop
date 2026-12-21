// Spielzustand und Fixed-Timestep-Schritt von "Tilda fliegt" (rein, ohne DOM/three.js).
//
// Schnittstelle für das Rendering (#10):
//   createFlightState({ seed, level }) neuer Zustand (seed: Zahl, Standard Zufall; level: Startlevel, Standard 1;
//                                    { objects } nur für Tests)
//   setSteer(state, value, nowMs?)   Steuerwert −1…+1 (+ = Flugzeug nach rechts); nowMs in der Zeitbasis von advance
//   advance(state, nowMs)            pro Frame aufrufen; rechnet feste Schritte à 1/60 s; liefert die Ereignisse
//   step(state, dt?)                 genau ein Schritt (Tests); liefert die Ereignisse dieses Schritts
//   restart(state, seed?)            Zustand zurücksetzen (gleicher Seed, wenn keiner angegeben; wieder Level 1)
//   resetClock(state)                nach einer Pause: nächstes advance() holt keine Zeit nach
//
// Zustandsfelder (nur lesen):
//   phase 'playing' | 'over'         nach dem letzten Leben 'over' (Punkte bleiben), Welt steht dann still
//   x            Flugzeug seitlich (−36…+36, + = rechts);  z  Vorwärtsposition (Weltkoordinate, wächst)
//   roll         Rollwinkel in rad (+ = rechter Flügel unten, Kurve nach rechts); speed  Tempo (m/s)
//   steer        wirksamer Steuerwert (nach 500 ms ohne Nachricht 0)
//   lives, score  Leben (Start 3) und Punkte (1 je Abschnitt, +5 je Ring, +10 Zielring, +10 × Level je Level)
//   level        aktuelles Level (ab 1); höher = schneller, mehr Hindernisse und Brücken
//   levelMs      Restzeit des Levels (ms); bei 0 bleibt sie stehen, bis der Zielring passiert ist
//   finish       null | { chunk, z }: geplanter Zielring. Er wird so gelegt, dass das Flugzeug ihn
//                frühestens bei Ablauf der Zeit erreicht (erscheint am Horizont, nie vorher sichtbar).
//   invulnerableMs  Restzeit der Unverwundbarkeit nach Crash (> 0 → Flugzeug blinken lassen)
//   chunk        Index des aktuellen Abschnitts
//   objects      sichtbare Weltobjekte (Abschnitt −1 … +4 um das Flugzeug), Format siehe world.js;
//                das Array wird nur beim Abschnittswechsel ersetzt (objectsVersion zählt hoch),
//                Objekte haben stabile ids → Renderer kann Instanzen wiederverwenden.
//                Position im Bild = obj.z − state.z. Ringe haben 'collected'.
//   events       Ereignisse seit dem letzten Aufruf von step/advance: { type: 'crash', lives, obj }
//                | { type: 'ring', score, obj } | { type: 'gameover', score } | { type: 'chunk', index, score }
//                | { type: 'timeup', level } (Zeit abgelaufen, Zielring kommt)
//                | { type: 'level', level, score, bonus, hit, obj } (Ziel passiert: level = neues Level,
//                  hit = durch den Zielring geflogen, obj = Zielring oder null)
import { FLIGHT as F } from '../config.js';
import { createWorld } from './world.js';
import { hitsObstacle, passesRing } from './collision.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Höchsttempo eines Levels
export const levelTopSpeed = (level) => Math.min(F.speedMax, F.speedLevel + (level - 1) * F.speedLevelStep);

function refreshObjects(s) {
  if (s.fixedObjects) { // Testhilfe: feste Objektliste statt Welt
    s.objects = s.fixedObjects;
    s.solids = s.fixedObjects.filter((o) => o.solid);
    s.objectsVersion++;
    return;
  }
  const lo = s.chunk - F.behindChunks;
  const hi = s.chunk + F.aheadChunks;
  const objects = [];
  for (let i = lo; i <= hi; i++) {
    if (i < 0) continue;
    objects.push(...s.world.getChunk(i).objects);
  }
  s.world.prune(lo);
  s.objects = objects;
  s.solids = objects.filter((o) => o.solid);
  s.objectsVersion++;
}

export function createFlightState({ seed, objects, level = 1 } = {}) {
  const sd = seed ?? Math.floor(Math.random() * 2 ** 31);
  const s = {
    seed: sd, world: createWorld(sd, { level }), phase: 'playing',
    level, levelMs: F.levelMs, finish: null,
    x: 0, z: 0, roll: 0, speed: F.speedStart, steer: 0,
    steerRaw: 0, steerAt: -Infinity, clockMs: 0,
    lives: F.lives, score: 0, invulnerableMs: 0, chunk: 0,
    objects: [], solids: [], objectsVersion: 0, events: [],
    fixedObjects: objects || null, // nur für Tests
    _lastNow: null, _acc: 0,
  };
  refreshObjects(s);
  return s;
}

export function setSteer(s, value, nowMs) {
  s.steerRaw = clamp(Number.isFinite(value) ? value : 0, -1, 1);
  s.steerAt = nowMs ?? s.clockMs;
}

export function restart(s, seed) {
  Object.assign(s, createFlightState({ seed: seed ?? s.seed, objects: s.fixedObjects }));
}

export function resetClock(s) {
  s._lastNow = null;
  s._acc = 0;
}

export function step(s, dt = F.dt) {
  const events = [];
  s.events = events;
  if (s.phase !== 'playing') return events;
  s.clockMs += dt * 1000;

  // Steuerwert halten, nach Timeout auf 0
  s.steer = s.clockMs - s.steerAt > F.steerTimeoutMs ? 0 : s.steerRaw;

  s.x = clamp(s.x + s.steer * F.lateralSpeed * dt, -F.laneHalfWidth, F.laneHalfWidth);
  s.roll += (s.steer * F.maxRoll - s.roll) * Math.min(1, F.rollSmooth * dt);
  const top = levelTopSpeed(s.level);
  s.speed += clamp(top - s.speed, -F.speedAccel * dt, F.speedAccel * dt);
  const prevZ = s.z;
  s.z += s.speed * dt;
  s.invulnerableMs = Math.max(0, s.invulnerableMs - dt * 1000);

  // Leveluhr und Zielring
  if (s.levelMs > 0) {
    s.levelMs = Math.max(0, s.levelMs - dt * 1000);
    if (s.levelMs === 0) events.push({ type: 'timeup', level: s.level });
  }
  if (!s.finish) {
    // erster noch nicht erzeugter Abschnitt; Zielring liegt in seiner Mitte
    const cand = s.chunk + F.aheadChunks + 1;
    const dist = cand * F.chunkLength + F.chunkLength / 2 - s.z;
    const t = s.levelMs / 1000;
    const reach = t * Math.max(s.speed, Math.min(top, s.speed + F.speedAccel * t)); // höchstens so weit bis Zeitablauf
    if (reach <= dist) s.finish = s.world.addFinish(cand, s.level + 1);
  }

  // Ringe
  for (const o of s.objects) {
    if (o.kind === 'ring' && passesRing(s.x, prevZ, s.z, o)) {
      o.collected = true;
      s.score += F.ringScore;
      events.push({ type: 'ring', score: s.score, obj: o });
    }
  }

  // Ziel: Level geschafft, sobald die Zeit abgelaufen und der Zielring erreicht ist
  if (s.finish && s.levelMs === 0 && s.z >= s.finish.z) {
    const obj = s.objects.find((o) => o.kind === 'finish' && Math.abs(o.z - s.finish.z) < 1e-6) || null;
    const hit = !!obj && Math.abs(s.x - obj.x) <= obj.r;
    if (obj) obj.collected = true;
    const bonus = F.levelScore * s.level + (hit ? F.finishScore : 0);
    s.score += bonus;
    s.level++;
    s.levelMs = F.levelMs;
    s.finish = null;
    events.push({ type: 'level', level: s.level, score: s.score, bonus, hit, obj });
  }

  // Hindernisse
  if (s.invulnerableMs <= 0) {
    for (const o of s.solids) {
      if (Math.abs(o.z - s.z) > 8) continue;
      if (hitsObstacle(s.x, s.z, o)) {
        s.lives--;
        s.invulnerableMs = F.invulnerableMs;
        events.push({ type: 'crash', lives: s.lives, obj: o });
        if (s.lives <= 0) {
          s.phase = 'over';
          events.push({ type: 'gameover', score: s.score });
        }
        break;
      }
    }
  }

  // Abschnittswechsel
  const idx = Math.floor(s.z / F.chunkLength);
  if (s.phase === 'playing' && idx > s.chunk) {
    s.chunk = idx;
    s.score += F.chunkScore;
    events.push({ type: 'chunk', index: idx, score: s.score });
    refreshObjects(s);
  }
  return events;
}

// Pro Frame mit der aktuellen Zeit (ms); gibt alle Ereignisse dieses Frames zurück.
export function advance(s, nowMs) {
  if (s._lastNow === null) { s._lastNow = nowMs; s.clockMs = nowMs; }
  const delta = Math.max(0, nowMs - s._lastNow);
  const used = Math.min(delta, F.maxFrameMs);
  s.clockMs += delta - used; // übersprungene Pause: Uhr trotzdem mitführen (STEER-Zeitstempel)
  s._acc += used;
  s._lastNow = nowMs;
  const all = [];
  const stepMs = F.dt * 1000;
  while (s._acc >= stepMs) {
    s._acc -= stepMs;
    all.push(...step(s, F.dt));
  }
  s.events = all;
  return all;
}
