// Smartphone-Controller: Kamera, Bewegungserkennung, Wake Lock, PeerJS-Client.
import { MOTION, ROOM_LENGTH, roomToPeerId } from './config.js';
import { createMotionDetector } from './motion.js';

const params = new URLSearchParams(location.search);
const debug = params.has('debug');
const triggerFactor = parseFloat(params.get('k')) || MOTION.triggerFactor;
const baselineNoise = parseFloat(params.get('noise')) || MOTION.baselineNoise;

const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const video = $('preview');
const meterFill = $('meter-fill');
const meterMark = $('meter-mark');
const meter = $('meter');
const debugEl = $('debug');
const startBtn = $('start');
const testBtn = $('test-jump');
const joinForm = $('join');
const roomInput = $('room-input');

// Meter-Skala: Schwellwert liegt bei 50 % der Balkenbreite.
const METER_MAX_FACTOR = 2;

let conn = null;
let peer = null;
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
  peer = new Peer();
  peer.on('open', () => {
    conn = peer.connect(roomToPeerId(room), { reliable: false });
    conn.on('open', () => {
      setStatus(`Verbunden mit ${room}`, 'ok');
      testBtn.disabled = false;
    });
    conn.on('close', () => {
      setStatus('Verbindung getrennt – TV neu geladen? QR-Code erneut scannen.', 'err');
      testBtn.disabled = true;
      conn = null;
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

function sendJump() {
  if (conn && conn.open) conn.send({ type: 'JUMP', t: Date.now() });
  meter.classList.remove('flash');
  void meter.offsetWidth; // Animation neu starten
  meter.classList.add('flash');
  if (navigator.vibrate) navigator.vibrate(50);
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

let fpsCount = 0;
let fps = 0;
setInterval(() => {
  fps = fpsCount;
  fpsCount = 0;
}, 1000);

const detector = createMotionDetector(video, {
  baselineNoise,
  triggerFactor,
  onJump: sendJump,
  onFrame: ({ score, topScore, botScore, threshold }) => {
    fpsCount++;
    const pct = Math.min(100, (score / (threshold * METER_MAX_FACTOR)) * 100);
    meterFill.style.width = `${pct}%`;
    if (debug) {
      debugEl.textContent =
        `top ${topScore.toFixed(3)}  bot ${botScore.toFixed(3)}\n` +
        `score ${score.toFixed(3)}  thr ${threshold.toFixed(3)}  fps ${fps}`;
    }
  },
});

async function startCamera() {
  startBtn.disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    detector.start();
    requestWakeLock();
    startBtn.textContent = 'Kamera läuft';
  } catch (err) {
    startBtn.disabled = false;
    setStatus(`Kamera-Fehler: ${err.message || err.name}`, 'err');
  }
}

// ---------- UI ----------

meterMark.style.left = `${100 / METER_MAX_FACTOR}%`;
if (debug) debugEl.hidden = false;
startBtn.addEventListener('click', startCamera);
testBtn.addEventListener('click', sendJump);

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
