// Smartphone-Controller: Kamera, Bewegungserkennung, Wake Lock, PeerJS-Client.
// Einrichtung: Nach Verbindung und Kamerastart geht das Kamerabild per Medienanruf an den TV,
// dazu die Bewertung der Position (SETUP-Nachrichten). Nach der Bestätigung (SETUP_DONE) endet der Anruf.
import { GESTURES, SETUP, ROOM_LENGTH, roomToPeerId } from './config.js';
import { assessPosition, createOutline, createSetupTracker, HINTS } from './pose/position.js';
import { createPractice, practiceText } from './pose/practice.js';
import { createPoseTracker } from './pose/tracker.js';
import { createFeatureExtractor } from './pose/features.js';
import { createGestureEngine } from './gestures/index.js';
import { createJumpDetector } from './gestures/jump.js';
import { createDuckDetector } from './gestures/duck.js';
import { createArmsDetector } from './gestures/arms.js';
import { createSteerDetector } from './gestures/steer.js';
import { createLaneDetector } from './gestures/lane.js';
import { createMoveDetector } from './gestures/move.js';

const params = new URLSearchParams(location.search);
const debug = params.has('debug');
const jumpOpts = {
  minLift: parseFloat(params.get('lift')) || GESTURES.JUMP.minLift,
  minVel: parseFloat(params.get('vel')) || GESTURES.JUMP.minVel,
};
const duckEnter = parseFloat(params.get('duck')) || GESTURES.DUCK.enterDepth;
const duckOpts = { enterDepth: duckEnter, exitDepth: duckEnter * (GESTURES.DUCK.exitDepth / GESTURES.DUCK.enterDepth) };
const armsEnter = parseFloat(params.get('arms')) || GESTURES.ARMS_OUT.enterSpan;
const armsOpts = {
  enterSpan: armsEnter,
  exitSpan: armsEnter * (GESTURES.ARMS_OUT.exitSpan / GESTURES.ARMS_OUT.enterSpan),
};
// Seitschritt (Spike #19): ?lane=0.55 = Schwelle in Torso-Längen
const laneEnter = parseFloat(params.get('lane')) || GESTURES.LANE.enterShift;
const laneOpts = { enterShift: laneEnter, exitShift: laneEnter * (GESTURES.LANE.exitShift / GESTURES.LANE.enterShift) };
const steerOpts = {
  maxDeg: parseFloat(params.get('tiltmax')) || GESTURES.STEER.maxDeg,
  deadDeg: parseFloat(params.get('tiltdead')) || GESTURES.STEER.deadDeg,
};

const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const video = $('preview');
const meterFill = $('meter-fill');
const meterMark = $('meter-mark');
const meter = $('meter');
const debugEl = $('debug');
const poseStatusEl = $('pose-status');
const overlay = $('overlay');
const previewWrap = document.querySelector('.preview-wrap');
const startBtn = $('start');
const testBtn = $('test-jump');
const redoBtn = $('redo-setup');
const joinForm = $('join');
const roomInput = $('room-input');

// Meter-Skala: Auslöse-Höhe (minLift) liegt bei 50 % der Balkenbreite.
const METER_MAX_FACTOR = 2;

let conn = null;
let peer = null;
let currentRoom = null;
let mediaCall = null;
let setupDone = false;
let lastSetupSend = 0;
const setupTracker = createSetupTracker();
let outline = createOutline();
let practice = null; // Bewegungstest, beginnt nach guter Position
let setupRun = Date.now(); // Kennung dieser Einrichtung
let restarted = false; // am Handy neu angefordert: der TV öffnet die Einrichtung wieder
let lastCallTry = 0;
let wakeLock = null;

function setStatus(text, kind = '') {
  statusEl.textContent = text;
  statusEl.className = `status ${kind}`;
}

// ---------- Verbindung ----------

function connect(room) {
  room = room.toUpperCase();
  setStatus(`Verbinde mit Raum ${room}…`);
  if (peer) peer.destroy();
  currentRoom = room;
  peer = new Peer();
  peer.on('open', () => {
    conn = peer.connect(roomToPeerId(room), { reliable: false });
    conn.on('open', () => {
      setStatus(`Verbunden mit ${room}`, 'ok');
      testBtn.disabled = false;
      beginSetup();
      if (!video.srcObject) setPoseStatus('Tippe auf „Kamera starten“ – die Einrichtung siehst du dann am Fernseher.');
      maybeCallTv();
    });
    conn.on('data', (msg) => {
      if (msg && msg.type === 'SETUP_SKIP' && practice) practice.skip(msg.step);
      if (msg && msg.type === 'SETUP_DONE' && !setupDone && (!msg.run || msg.run === setupRun)) {
        setupDone = true;
        redoBtn.hidden = false;
        document.body.dataset.setup = 'done'; // stabiles Merkmal (Statuszeile wird vom nächsten Bild überschrieben)
        closeCall();
        setPoseStatus('Fertig eingerichtet – los geht’s! Wähle am Fernseher ein Spiel.');
      }
    });
    conn.on('close', () => {
      setStatus('Verbindung getrennt – TV neu geladen? QR-Code erneut scannen.', 'err');
      testBtn.disabled = true;
      conn = null;
      closeCall();
    });
    conn.on('error', (err) => setStatus(`Fehler: ${err.message || err}`, 'err'));
  });
  peer.on('error', (err) => {
    const msg =
      err.type === 'peer-unavailable'
        ? `Raum ${room} nicht gefunden. Code prüfen oder TV neu laden.`
        : `Fehler: ${err.type || err.message}`;
    setStatus(msg, 'err');
    testBtn.disabled = true;
  });
}

// Kamerabild an den TV (nur während der Einrichtung). Der TV nimmt den Anruf nur vom
// gekoppelten Handy an.
function maybeCallTv() {
  const stream = video.srcObject;
  if (!conn || !conn.open || !stream || setupDone || mediaCall || !peer || !currentRoom) return;
  const call = peer.call(roomToPeerId(currentRoom), stream);
  if (!call) return;
  mediaCall = call;
  call.on('close', () => {
    if (mediaCall === call) mediaCall = null;
  });
  call.on('error', (err) => console.warn('call error', err));
}

function closeCall() {
  if (mediaCall) mediaCall.close();
  mediaCall = null;
}

// Einrichtung in zwei Schritten: 1. Position (Umriss passt sich an, Stehhöhe wird gemessen),
// 2. Bewegungstest (js/pose/practice.js). Der Stand geht gedrosselt an den TV; jede Nachricht enthält
// alles, weil der Kanal unzuverlässig ist.
function updateSetup(landmarks, f, tMs) {
  if (setupDone || !conn || !conn.open) return;
  const now = performance.now();
  if (!mediaCall && now - lastCallTry > 1500) { // Anruf abgelehnt oder verloren: erneut
    lastCallTry = now;
    maybeCallTv();
  }
  const msg = { type: 'SETUP', run: setupRun, restart: restarted, status: 'ok', progress: 1, ready: false };
  if (!practice) {
    const pos = assessPosition(landmarks);
    const r = setupTracker.update(pos.status, f.calibrated && !f.calibrating, tMs);
    if (r.started) { // die Person steht jetzt dort, wo sie spielt: Stehhöhe neu messen
      features.reset();
      engine.reset();
    }
    Object.assign(msg, { status: r.status, progress: r.progress });
    lastOutline = outline.update(pos, landmarks, tMs);
    if (r.ready) practice = createPractice({ jump: jumpDetector, duck: duckDetector, lane: laneDetector, arms: armsDetector, steer: steerDetector });
    setPoseStatus(`Schau auf den Fernseher: ${HINTS[r.status]}`);
  }
  if (practice) {
    const p = practice.update(f, frameEvents);
    Object.assign(msg, { practice: p, ready: p.ready });
    setPoseStatus(practiceText(p));
  }
  msg.outline = lastOutline;
  if (msg.ready || now - lastSetupSend >= SETUP.sendIntervalMs) {
    lastSetupSend = now;
    conn.send(msg);
  }
}
let lastOutline = null;

// Jede Einrichtung beginnt von vorn, immer mit Bewegungstest und den Standard-Schwellen.
function beginSetup() {
  Object.assign(jumpDetector.cfg, GESTURES.JUMP, jumpOpts);
  Object.assign(duckDetector.cfg, GESTURES.DUCK, duckOpts);
  Object.assign(laneDetector.cfg, GESTURES.LANE, laneOpts);
  Object.assign(armsDetector.cfg, GESTURES.ARMS_OUT, armsOpts);
  features.reset();
  engine.reset();
  setupDone = false;
  setupRun = Date.now();
  practice = null;
  delete document.body.dataset.setup;
  setupTracker.reset();
  outline.reset();
}

// Neue Person oder neuer Platz: Einrichtung vom Handy aus neu starten.
function redoSetup() {
  restarted = true;
  redoBtn.hidden = true;
  beginSetup();
}

// Sendet ein Gesten-Event ({ type, ... }) an den TV.
function sendEvent(evt) {
  const msg = { ...evt, t: Date.now() };
  const send = () => { if (conn && conn.open) conn.send(msg); };
  send();
  // Der Kanal darf Pakete verlieren, ein Sprung kommt aber nur einmal: wiederholen (der TV erkennt Doppelte an t).
  if (evt.type === 'JUMP') for (const ms of [40, 100]) setTimeout(send, ms);
  if (evt.type === 'JUMP') {
    meter.classList.remove('flash');
    void meter.offsetWidth; // Animation neu starten
    meter.classList.add('flash');
    if (navigator.vibrate) navigator.vibrate(50);
  }
}

// ---------- Wake Lock ----------

async function requestWakeLock() {
  if (!('wakeLock' in navigator)) {
    console.info('Wake Lock API nicht verfügbar');
    return;
  }
  try {
    wakeLock = await navigator.wakeLock.request('screen');
  } catch (err) {
    console.warn('Wake Lock fehlgeschlagen', err);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && video.srcObject) requestWakeLock();
});

// ---------- Kamera & Motion ----------

let cameraInfo = '';
let fpsCount = 0;
let fps = 0;
setInterval(() => {
  fps = fpsCount;
  fpsCount = 0;
}, 1000);

function setPoseStatus(text) {
  poseStatusEl.textContent = text;
}

// Neue Bewegung = Detektor hier ergänzen (siehe js/gestures/).
const jumpDetector = createJumpDetector(jumpOpts);
const duckDetector = createDuckDetector(duckOpts);
const armsDetector = createArmsDetector(armsOpts);
const steerDetector = createSteerDetector({ ...steerOpts, arms: armsDetector }); // nach armsDetector
const laneDetector = createLaneDetector(laneOpts);
let frameEvents = []; // Events des aktuellen Bildes für den Bewegungstest
const engine = createGestureEngine([jumpDetector, duckDetector, armsDetector, steerDetector, laneDetector, createMoveDetector({ lane: laneDetector, duck: duckDetector })], (evt) => {
  frameEvents.push(evt);
  sendEvent(evt);
});
let features = createFeatureExtractor({ aspect: 3 / 4 });
const jumpCfg = jumpDetector.cfg;

const tracker = createPoseTracker(video, {
  onPose(landmarks, tMs) {
    fpsCount++;
    const f = features.update(landmarks, tMs);
    frameEvents = [];
    engine.update(f);
    updateSetup(landmarks, f, tMs);

    if (!setupDone && conn && conn.open) {
      // Hinweise kommen aus updateSetup (Einrichtung läuft am Fernseher)
    } else if (f.calibrating && f.hipsOk) {
      setPoseStatus(
        f.shouldersOk
          ? `Ruhig hinstellen… ${Math.round(f.calibProgress * 100)} %`
          : 'Oberkörper (Schultern bis Hüfte) muss im Bild sein.',
      );
    } else if (!f.hipsOk) {
      setPoseStatus('Körper nicht erkannt – weiter weg stellen oder ins Bild treten.');
    } else {
      setPoseStatus('Bereit – spring, duck dich oder mach einen Schritt zur Seite!');
    }

    const lift = f.valid ? Math.max(0, f.hipLift) : 0;
    meterFill.style.width = `${Math.min(100, (lift / (jumpCfg.minLift * METER_MAX_FACTOR)) * 100)}%`;
    if (debug) {
      const n = (v) => (v == null ? '  – ' : v.toFixed(2).padStart(5));
      debugEl.textContent =
        `lift ${n(f.hipLift)} (min ${jumpCfg.minLift.toFixed(2)})  vel ${n(f.hipVel)} (min ${jumpCfg.minVel.toFixed(2)})\n` +
        `schulter ${n(f.shoulderLift)} (duck ab -${duckDetector.cfg.enterDepth.toFixed(2)})  duck ${duckDetector.active ? 'JA' : 'nein'}\n` +
        `neigung ${f.tiltDeg == null ? '  – ' : f.tiltDeg.toFixed(0).padStart(4)}° (${f.tiltSource || '–'})  ` +
        `arme ${n(f.armSpan)} (ab ${armsDetector.cfg.enterSpan.toFixed(2)}) höhe ${n(f.armHeight)}\n` +
        `arme aus ${armsDetector.active ? 'JA' : 'nein'}  steer ${steerDetector.value.toFixed(2).padStart(5)}\n` +
        `seite ${n(f.hipShift)} (ab ±${laneDetector.cfg.enterShift.toFixed(2)})  spur ${laneDetector.lane}\n` +
        `torso ${n(f.torsoRef)}  fps ${fps}  ${tracker.delegate}\n${cameraInfo}`;
      drawSkeleton(landmarks);
    }
  },
  onError: (err) => setPoseStatus(`Erkennungsfehler: ${err.message || err}`),
});

const BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
function drawSkeleton(landmarks) {
  const ctx = overlay.getContext('2d');
  const { width: W, height: H } = overlay;
  ctx.clearRect(0, 0, W, H);
  if (!landmarks) return;
  ctx.strokeStyle = '#0f0';
  ctx.fillStyle = '#ff0';
  ctx.lineWidth = 3;
  for (const [i, j] of BONES) {
    const p = landmarks[i];
    const q = landmarks[j];
    if (!p || !q || (p.visibility ?? 1) < 0.5 || (q.visibility ?? 1) < 0.5) continue;
    ctx.beginPath();
    ctx.moveTo(p.x * W, p.y * H);
    ctx.lineTo(q.x * W, q.y * H);
    ctx.stroke();
  }
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 27, 28]) {
    const p = landmarks[i];
    if (p && (p.visibility ?? 1) >= 0.5) ctx.fillRect(p.x * W - 4, p.y * H - 4, 8, 8);
  }
}

// Hochformat (Handy steht aufrecht, Kind passt von Kopf bis Fuß ins Bild). 3:4 nutzt meist
// den vollen Sensor; 9:16 würde seitlich beschneiden. Auf Querformat-Geräten (Laptop) wird
// 4:3 angefordert.
const PORTRAIT = window.matchMedia('(orientation: portrait)').matches;
const VIDEO_BASE = PORTRAIT
  ? { width: { ideal: 480 }, height: { ideal: 640 }, aspectRatio: { ideal: 3 / 4 } }
  : { width: { ideal: 640 }, height: { ideal: 480 }, aspectRatio: { ideal: 4 / 3 } };
// Nur die Frontkamera. Die Rückkamera würde das Kind nicht zeigen (Vorschau/Einrichtung
// wären falsch), deshalb wird sie aktiv abgelehnt.
async function openFrontCamera() {
  const constraints = { ...VIDEO_BASE, facingMode: { exact: 'user' } };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: constraints, audio: false });
  } catch (err) {
    if (err.name !== 'OverconstrainedError') throw err;
    // Gerät ohne Frontkamera-Angabe (z. B. Laptop-Webcam am Test-Setup): ohne exact versuchen,
    // das Ergebnis unten trotzdem prüfen.
    stream = await navigator.mediaDevices.getUserMedia({
      video: { ...VIDEO_BASE, facingMode: 'user' },
      audio: false,
    });
  }
  const track = stream.getVideoTracks()[0];
  const facing = track.getSettings().facingMode;
  if (facing === 'environment') {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('Es wurde die Rückkamera geliefert. Bitte die Frontkamera nutzen.');
  }
  return stream;
}

// Zoom auf das Minimum (größtes Sichtfeld), falls die Kamera Zoom unterstützt.
async function widenCamera(stream) {
  let info = 'Weitwinkel: kein Zoom verfügbar';
  try {
    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.zoom) {
      await track.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] });
      info = `Zoom ${caps.zoom.min}×`;
    }
  } catch (err) {
    console.warn('Zoom-Einstellung fehlgeschlagen', err);
  }
  console.info(info);
  return { stream, info };
}

async function startCamera() {
  startBtn.disabled = true;
  try {
    if (!video.srcObject) {
      const front = await openFrontCamera();
      const { stream, info } = await widenCamera(front);
      cameraInfo = `Kamera: Frontkamera, ${info}`;
      video.srcObject = stream;
    }
    await video.play();
    // Seitenverhältnis des echten Streams (für Torso-Länge und Debug-Skelett).
    overlay.width = video.videoWidth || 480;
    overlay.height = video.videoHeight || 640;
    // Vorschau im echten Seitenverhältnis (Querformat-Streams, z. B. Laptop, füllen die Breite).
    previewWrap.style.aspectRatio = `${overlay.width} / ${overlay.height}`;
    if (overlay.width > overlay.height) previewWrap.style.width = '100%';
    features = createFeatureExtractor({ aspect: overlay.width / overlay.height });
    outline = createOutline(overlay.width / overlay.height);
    requestWakeLock();
    maybeCallTv(); // Kamerabild schon während die Erkennung lädt
    startBtn.textContent = 'Kamera läuft';
    setPoseStatus('Lade Körpererkennung… (beim ersten Mal einige MB)');
    try {
      await tracker.load();
    } catch (err) {
      setPoseStatus(`Körpererkennung konnte nicht geladen werden: ${err.message || err}`);
      startBtn.disabled = false;
      startBtn.textContent = 'Erneut versuchen';
      return;
    }
    features.reset();
    engine.reset();
    tracker.start();
    maybeCallTv();
  } catch (err) {
    startBtn.disabled = false;
    setStatus(`Kamera-Fehler: ${err.message || err.name}`, 'err');
  }
}

// ---------- UI ----------

meterMark.style.left = `${100 / METER_MAX_FACTOR}%`;
if (debug) {
  debugEl.hidden = false;
  overlay.hidden = false;
}
startBtn.addEventListener('click', startCamera);
redoBtn.addEventListener('click', redoSetup);
testBtn.addEventListener('click', () => sendEvent({ type: 'JUMP' }));

joinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const room = roomInput.value.trim().toUpperCase();
  if (room.length !== ROOM_LENGTH) return;
  const url = new URL(location.href);
  url.searchParams.set('room', room);
  history.replaceState(null, '', url);
  joinForm.hidden = true;
  connect(room);
});

if (!window.isSecureContext || !navigator.mediaDevices) {
  setStatus('Kamera benötigt HTTPS.', 'err');
}

const room = params.get('room');
if (room) {
  connect(room);
} else {
  joinForm.hidden = false;
  setStatus('Bitte den Code vom Fernseher eingeben.');
}
