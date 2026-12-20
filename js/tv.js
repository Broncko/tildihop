// TV: Raum erzeugen, QR anzeigen, PeerJS-Host, Spielauswahl, Tastatur-Fallback.
// Zustände: Kopplung (QR) → Spielauswahl → Spiel. Bewegungen vom Handy und von der Tastatur
// laufen über dieselbe Schnittstelle (dispatch) ins laufende Spiel.
import QRCode from 'https://esm.sh/qrcode@1.5.4';
import { ROOM_ALPHABET, ROOM_LENGTH, roomToPeerId } from './config.js';
import { isGestureType } from './gestures/types.js';
import { listGames, getGame } from './games/index.js';
import { createGameLoader } from './games/loader.js';
import { createGameMenu } from './menu.js';
import { createMusicPlayer } from './audio/music.js';
import { createSfx } from './audio/sfx.js';

const overlay = document.getElementById('overlay'); // Kopplung (QR)
const qrCanvas = document.getElementById('qr');
const roomEl = document.getElementById('room-code');
const menuRoomEl = document.getElementById('menu-room'); // Raum-Code auch in der Spielauswahl
const urlEl = document.getElementById('room-url');
const statusEl = document.getElementById('status');
const loadingEl = document.getElementById('loading');
const loadingGameEl = document.getElementById('loading-game');
const menuErrorEl = document.getElementById('menu-error');

let activeConn = null;
let current = null; // { def, instance } des laufenden Spiels
let canvas = null; // Canvas der aktuellen Spielinstanz (frisch pro Start, auch während des Ladens)
let music = null; // wird erst in einer Nutzeraktion (Spielstart) erzeugt, Autoplay-Regeln
let sfx = null; // Soundeffekte, teilen den AudioContext der Musik
const loader = createGameLoader();

const menu = createGameMenu({
  root: document.getElementById('menu'),
  list: document.getElementById('game-list'),
  games: listGames(),
  onSelect: startGame,
});

// ---------- Spielablauf ----------

// Pro Spielinstanz ein frisches Canvas: ein Canvas mit 2D-Kontext liefert kein WebGL mehr.
function mountCanvas() {
  unmountCanvas();
  canvas = document.createElement('canvas');
  canvas.id = 'game';
  document.body.prepend(canvas); // vor den Overlays, damit diese darüber liegen
  return canvas;
}

function unmountCanvas() {
  if (canvas) canvas.remove();
  canvas = null;
}

function showLoading(name) {
  loadingGameEl.textContent = name;
  loadingEl.classList.remove('hidden');
}

function hideLoading() {
  loadingEl.classList.add('hidden');
}

function startGame(id) {
  const def = getGame(id);
  steerKeys.left = steerKeys.right = false;
  // Laufendes oder ladendes Spiel beenden, bevor das neue startet.
  loader.cancel();
  if (current) current.instance.destroy();
  current = null;
  if (!music) {
    music = createMusicPlayer(); // Klick/Enter der Auswahl ist die nötige Nutzeraktion
    sfx = createSfx(music);
  }
  menu.hide();
  menuErrorEl.hidden = true;
  const target = mountCanvas();
  showLoading(def.name);
  loader.load(() => def.create(target, { music, sfx }), {
    onReady(instance) {
      hideLoading();
      current = { def, instance };
      // Verbindung während des Ladens verloren (Kopplung sichtbar): pausiert starten.
      if (!overlay.classList.contains('hidden')) instance.setPaused(true);
    },
    onError(err) {
      console.error(err);
      unmountCanvas();
      hideLoading();
      menuErrorEl.textContent = `„${def.name}“ konnte nicht geladen werden. Bitte wähle ein anderes Spiel.`;
      menuErrorEl.hidden = false;
      menu.show();
    },
  });
}

// Beendet Spiel bzw. Ladevorgang und öffnet die Spielauswahl.
function leaveGame() {
  steerKeys.left = steerKeys.right = false;
  loader.cancel();
  hideLoading();
  if (current) current.instance.destroy();
  current = null;
  unmountCanvas();
  menu.show();
}

// Bewegung ins laufende Spiel geben (nur verstandene Bewegungen, nur bekannte Typen).
function dispatch(evt, source) {
  if (!current || !evt || !isGestureType(evt.type)) return;
  if (!current.def.gestures.includes(evt.type)) return;
  current.instance.handleGesture(evt, source);
}

function showMenuOrResume() {
  if (loader.loading) return; // Spiel lädt noch; nach dem Laden entscheidet der Zustand
  if (current) current.instance.setPaused(false);
  else menu.show();
}

// ---------- Tastatur (Fallback ohne Handy) ----------

// ← / → (oder A / D) lenken: gedrückt = −1 / +1, beide oder keine = 0.
const steerKeys = { left: false, right: false };
const STEER_KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };

function sendSteer() {
  dispatch({ type: 'STEER', value: (steerKeys.right ? 1 : 0) - (steerKeys.left ? 1 : 0) }, 'local');
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') {
    if (music) music.toggleMuted();
  } else if (menu.isOpen) {
    return; // in der Auswahl gelten nur Menütasten
  } else if (e.code === 'Escape') {
    if (current || loader.loading) leaveGame(); // auch während des Ladens abbrechen
  } else if (!current) {
    return; // ohne laufendes Spiel (Kopplung, Ladeanzeige) keine Spielbewegungen
  } else if (e.code === 'Space') {
    e.preventDefault();
    dispatch({ type: 'JUMP' }, 'local');
  } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
    e.preventDefault();
    dispatch({ type: 'DUCK', active: true }, 'local');
  } else if (STEER_KEYS[e.code]) {
    e.preventDefault();
    if (e.repeat) return;
    steerKeys[STEER_KEYS[e.code]] = true;
    sendSteer();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowDown' || e.code === 'KeyS') dispatch({ type: 'DUCK', active: false }, 'local');
  else if (STEER_KEYS[e.code] && steerKeys[STEER_KEYS[e.code]]) {
    steerKeys[STEER_KEYS[e.code]] = false;
    sendSteer();
  }
});
// Fenster verliert den Fokus: losgelassene Tasten kommen nicht mehr an.
window.addEventListener('blur', () => {
  if (!steerKeys.left && !steerKeys.right) return;
  steerKeys.left = steerKeys.right = false;
  sendSteer();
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
  menuRoomEl.textContent = room;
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
    // Spiel anhalten (Musik pausiert mit); gehaltene Zustände zurücksetzen.
    if (current) {
      dispatch({ type: 'DUCK', active: false }, 'remote');
      dispatch({ type: 'ARMS_OUT', active: false }, 'remote');
      dispatch({ type: 'STEER', value: 0 }, 'remote');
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
