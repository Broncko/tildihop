// TV: Raum erzeugen, QR anzeigen, PeerJS-Host, Tastatur-Fallback.
import QRCode from 'https://esm.sh/qrcode@1.5.4';
import { ROOM_ALPHABET, ROOM_LENGTH, roomToPeerId } from './config.js';
import { createGame } from './game.js';

const game = createGame(document.getElementById('game'));
const overlay = document.getElementById('overlay');
const qrCanvas = document.getElementById('qr');
const roomEl = document.getElementById('room-code');
const urlEl = document.getElementById('room-url');
const statusEl = document.getElementById('status');

let activeConn = null;

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    game.triggerJump('local');
  } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
    e.preventDefault();
    game.setDuck(true, 'local');
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowDown' || e.code === 'KeyS') game.setDuck(false, 'local');
});
overlay.addEventListener('click', () => overlay.classList.add('hidden'));

function randomRoom() {
  let s = '';
  const buf = crypto.getRandomValues(new Uint32Array(ROOM_LENGTH));
  for (const n of buf) s += ROOM_ALPHABET[n % ROOM_ALPHABET.length];
  return s;
}

function setStatus(text) {
  statusEl.textContent = text;
}

function showPairing(room) {
  const url = new URL(`play.html?room=${room}`, location.href).toString();
  roomEl.textContent = room;
  urlEl.textContent = url;
  QRCode.toCanvas(qrCanvas, url, { width: 320, margin: 1 }, (err) => {
    if (err) console.error(err);
  });
}

// Gesten-Events vom Smartphone → Spielaktionen. Neue Bewegung = neuer Eintrag.
const EVENT_HANDLERS = new Map([
  ['JUMP', () => game.triggerJump('remote')],
  ['DUCK', (msg) => game.setDuck(msg.active === true, 'remote')],
]);

function handleConnection(conn) {
  if (activeConn && activeConn !== conn) activeConn.close();
  activeConn = conn;
  conn.on('open', () => {
    overlay.classList.add('hidden');
    setStatus('Verbunden');
  });
  conn.on('data', (msg) => {
    const handler = msg && typeof msg.type === 'string' ? EVENT_HANDLERS.get(msg.type) : null;
    if (handler) handler(msg);
  });
  conn.on('close', () => {
    if (activeConn !== conn) return;
    activeConn = null;
    game.setDuck(false, 'remote'); // sonst bliebe die Figur bis zum Timeout geduckt
    overlay.classList.remove('hidden');
    setStatus('Verbindung getrennt – bitte erneut scannen');
  });
  conn.on('error', (err) => console.warn('conn error', err));
}

function startHost(attempt = 0) {
  const room = randomRoom();
  setStatus('Verbinde mit Signaling-Server…');
  const peer = new Peer(roomToPeerId(room));

  peer.on('open', () => {
    showPairing(room);
    setStatus('Warte auf Handy…');
  });
  peer.on('connection', handleConnection);
  peer.on('disconnected', () => {
    // Signaling-Verbindung verloren; bestehende DataChannel bleiben bestehen.
    if (!peer.destroyed) peer.reconnect();
  });
  peer.on('error', (err) => {
    console.warn('peer error', err);
    if (err.type === 'unavailable-id' && attempt < 5) {
      peer.destroy();
      startHost(attempt + 1);
    } else {
      setStatus(`Fehler: ${err.type || err.message}`);
    }
  });
}

startHost();
