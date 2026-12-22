// Smartphone-Controller: Kamera, Bewegungserkennung, Wake Lock, PeerJS-Client.
// Einrichtung: Nach Verbindung und Kamerastart geht das Kamerabild per Medienanruf an den TV,
// dazu die Bewertung der Position (SETUP-Nachrichten). Nach der Bestätigung (SETUP_DONE) endet der Anruf.
import { ROOM_LENGTH, roomToPeerId } from './config.js';
import { createController } from './pose/controller.js';
import { openFrontCamera, widenCamera } from './pose/camera.js';
import { createPoseTracker } from './pose/tracker.js';

const params = new URLSearchParams(location.search);
const debug = params.has('debug');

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
      controller.receive(msg);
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
  if (!conn || !conn.open || !stream || controller.setupDone || mediaCall || !peer || !currentRoom) return;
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

// Einrichtung läuft (js/pose/controller.js): Anruf an den TV abgelehnt oder verloren → erneut
function keepCall() {
  const now = performance.now();
  if (controller.setupDone || mediaCall || now - lastCallTry <= 1500) return;
  lastCallTry = now;
  maybeCallTv();
}

function beginSetup(opts) {
  controller.begin(opts);
  delete document.body.dataset.setup;
}

function onSetupDone() {
  redoBtn.hidden = false;
  document.body.dataset.setup = 'done'; // stabiles Merkmal (Statuszeile wird vom nächsten Bild überschrieben)
  closeCall();
  setPoseStatus('Fertig eingerichtet – los geht’s! Wähle am Fernseher ein Spiel.');
}

// Neue Person oder neuer Platz: Einrichtung vom Handy aus neu starten.
function redoSetup() {
  redoBtn.hidden = true;
  beginSetup({ restart: true });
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

const controller = createController({
  params,
  onEvent: sendEvent,
  onSetup: (msg) => conn.send(msg),
  onText: setPoseStatus,
  onDone: onSetupDone,
});
const { jump: jumpDetector, duck: duckDetector, arms: armsDetector, steer: steerDetector, lane: laneDetector } = controller.detectors;
const jumpCfg = jumpDetector.cfg;

const tracker = createPoseTracker(video, {
  onPose(landmarks, tMs) {
    fpsCount++;
    const connected = !!(conn && conn.open);
    if (connected) keepCall();
    const f = controller.update(landmarks, tMs, { connected });

    if (!controller.setupDone && connected) {
      // Hinweise kommen aus dem Controller (Einrichtung läuft am Fernseher)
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
    controller.setAspect(overlay.width / overlay.height);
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
    controller.reset();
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
