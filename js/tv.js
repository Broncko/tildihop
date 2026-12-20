// TV: Raum erzeugen, QR anzeigen, PeerJS-Host, Spielauswahl, Tastatur-Fallback.
// Zustände: Kopplung (QR) → Spielauswahl → Spiel. Bewegungen vom Handy und von der Tastatur
// laufen über dieselbe Schnittstelle (dispatch) ins laufende Spiel.
import QRCode from 'https://esm.sh/qrcode@1.5.4';
import { ROOM_ALPHABET, ROOM_LENGTH, roomToPeerId } from './config.js';
import { isGestureType } from './gestures/types.js';
import { listGames, getGame } from './games/index.js';
import { createGameMenu } from './menu.js';
import { createMusicPlayer } from './audio/music.js';

const canvas = document.getElementById('game');
const overlay = document.getElementById('overlay'); // Kopplung (QR)
const qrCanvas = document.getElementById('qr');
const roomEl = document.getElementById('room-code');
const urlEl = document.getElementById('room-url');
const statusEl = document.getElementById('status');

let activeConn = null;
let current = null; // { def, instance } des laufenden Spiels
let music = null; // wird erst in einer Nutzeraktion (Spielstart) erzeugt, Autoplay-Regeln

const menu = createGameMenu({
  root: document.getElementById('menu'),
  list: document.getElementById('game-list'),
  games: listGames(),
  onSelect: startGame,
});

// ---------- Spielablauf ----------

function startGame(id) {
  const def = getGame(id);
  if (current) current.instance.destroy();
  if (!music) music = createMusicPlayer(); // Klick/Enter der Auswahl ist die nötige Nutzeraktion
  menu.hide();
  current = { def, instance: def.create(canvas, { music }) };
}

function leaveGame() {
  if (current) current.instance.destroy();
  current = null;
  menu.show();
}

// Bewegung ins laufende Spiel geben (nur verstandene Bewegungen, nur bekannte Typen).
function dispatch(evt, source) {
  if (!current || !evt || !isGestureType(evt.type)) return;
  if (!current.def.gestures.includes(evt.type)) return;
  current.instance.handleGesture(evt, source);
}

function showMenuOrResume() {
  if (current) current.instance.setPaused(false);
  else menu.show();
}

// ---------- Tastatur (Fallback ohne Handy) ----------

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') {
    if (music) music.toggleMuted();
  } else if (!current || menu.isOpen) {
    return; // in der Auswahl gelten nur Menütasten
  } else if (e.code === 'Escape') {
    leaveGame();
  } else if (e.code === 'Space') {
    e.preventDefault();
    dispatch({ type: 'JUMP' }, 'local');
  } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
    e.preventDefault();
    dispatch({ type: 'DUCK', active: true }, 'local');
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowDown' || e.code === 'KeyS') dispatch({ type: 'DUCK', active: false }, 'local');
});

// Klick auf den Kopplungs-Hinweis: ohne Handy weiterspielen (Tastatur).
overlay.addEventListener('click', () => {
  overlay.classList.add('hidden');
  showMenuOrResume();
});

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

function handleConnection(conn) {
  if (activeConn && activeConn !== conn) activeConn.close();
  activeConn = conn;
  conn.on('open', () => {
    overlay.classList.add('hidden');
    setStatus('Verbunden');
    showMenuOrResume();
  });
  conn.on('data', (msg) => {
    if (msg && typeof msg.type === 'string') dispatch(msg, 'remote');
  });
  conn.on('close', () => {
    if (activeConn !== conn) return;
    activeConn = null;
    // Spiel anhalten (Musik pausiert mit); Ducken-Zustand zurücksetzen.
    if (current) {
      dispatch({ type: 'DUCK', active: false }, 'remote');
      current.instance.setPaused(true);
    }
    menu.hide();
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
