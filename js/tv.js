// TV: Raum erzeugen, QR anzeigen, PeerJS-Host, Einrichtung, Spielauswahl, Tastatur-Fallback.
// Zustände: Kopplung (QR) → Einrichtung (Kamerabild vom Handy, Umriss) → Spielauswahl → Spiel. Bewegungen vom Handy und von der Tastatur
// laufen über dieselbe Schnittstelle (dispatch) ins laufende Spiel.
import QRCode from 'https://esm.sh/qrcode@1.5.4';
import { ROOM_ALPHABET, ROOM_LENGTH, roomToPeerId } from './config.js';
import { isGestureType } from './gestures/types.js';
import { listGames, getGame } from './games/index.js';
import { createGameLoader } from './games/loader.js';
import { createGameMenu } from './menu.js';
import { actionOf, createLongPress } from './input/keys.js';
import { createSetupView } from './setup-view.js';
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
let setupRun; // Kennung der laufenden Einrichtung (vom Handy)
let doneRun; // zuletzt abgeschlossene
let mediaCall = null; // Kamerabild vom Handy während der Einrichtung
let current = null; // { def, instance } des laufenden Spiels
let canvas = null; // Canvas der aktuellen Spielinstanz (frisch pro Start, auch während des Ladens)
let music = null; // wird erst in einer Nutzeraktion (Spielstart) erzeugt, Autoplay-Regeln
let sfx = null; // Soundeffekte, teilen den AudioContext der Musik
const loader = createGameLoader();

const setupView = createSetupView(document.getElementById('setup'));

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
  if (def.gesperrt?.()) return;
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
  loader.load(() => def.create(target, { music, sfx, starte: startGame }), {
    onReady(instance) {
      hideLoading();
      current = { def, instance };
      // Verbindung während des Ladens verloren (Kopplung/Einrichtung sichtbar): pausiert starten.
      if (!overlay.classList.contains('hidden') || setupView.isOpen) instance.setPaused(true);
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
  if (loader.loading || setupView.isOpen) return; // Spiel lädt noch; nach dem Laden entscheidet der Zustand
  if (current) current.instance.setPaused(false);
  else menu.show();
}

// ---------- Einrichtung ----------
// Das Handy bewertet die Position (js/pose/position.js) und danach jede Bewegung (js/pose/practice.js)
// und schickt { type: 'SETUP', run, status, progress, outline, practice, ready }. Der TV bestätigt mit SETUP_DONE (Kanal ist unzuverlässig: das Handy
// wiederholt ready, bis die Bestätigung ankommt; der TV bestätigt jede späte SETUP-Nachricht).

function startSetup() {
  menu.hide();
  setupView.show();
}

function closeCall() {
  if (mediaCall) mediaCall.close();
  mediaCall = null;
  setupView.setStream(null);
}

function sendSetupDone(run) {
  if (activeConn && activeConn.open) activeConn.send({ type: 'SETUP_DONE', run });
}

function finishSetup() {
  if (!setupView.isOpen) return;
  doneRun = setupRun;
  sendSetupDone(setupRun);
  closeCall();
  setupView.hide();
  showMenuOrResume();
}

function handleSetupMessage(msg) {
  if (!setupView.isOpen) {
    // Am Handy „Neu einrichten“ getippt: Spiel anhalten und Einrichtung wieder öffnen.
    if (msg.restart && msg.run && msg.run !== doneRun && !loader.loading) {
      if (current) current.instance.setPaused(true);
      startSetup();
    } else {
      sendSetupDone(msg.run); // Bestätigung verloren oder Einrichtung übersprungen
      return;
    }
  }
  setupRun = msg.run;
  setupView.update(msg);
  if (msg.ready === true) finishSetup();
}

function handleCall(call) {
  // Nur das Kamerabild des gekoppelten Handys, nur während der Einrichtung
  if (!activeConn || call.peer !== activeConn.peer || !setupView.isOpen) {
    call.close();
    return;
  }
  if (mediaCall && mediaCall !== call) mediaCall.close();
  mediaCall = call;
  call.on('stream', (stream) => {
    if (mediaCall === call && setupView.isOpen) setupView.setStream(stream);
  });
  call.on('close', () => {
    if (mediaCall !== call) return;
    mediaCall = null;
    setupView.setStream(null);
  });
  call.on('error', (err) => console.warn('call error', err));
  call.answer(); // nur empfangen, der TV sendet kein Bild
}

// ---------- Tastatur und Fernbedienung ----------
// Zuordnung der Tasten zu Aktionen in js/input/keys.js (Steuerkreuz, OK, Zurück, Play/Pause …).

// ◀ / ▶ lenken: gedrückt = −1 / +1, beide oder keine = 0.
const steerKeys = { left: false, right: false };
const okLong = createLongPress(800); // OK lange drücken = Einrichtung überspringen

function sendSteer() {
  const value = (steerKeys.right ? 1 : 0) - (steerKeys.left ? 1 : 0);
  dispatch({ type: 'STEER', value }, 'local');
  dispatch({ type: 'LANE', lane: value }, 'local'); // Spiele mit Seitschritt statt Lenken
}

let lastJumpT = null;
let lastMoveT = 0;
let setupOkRepeat = false;
const pairingVisible = () => !overlay.classList.contains('hidden');

// Zurück-Taste der Fernbedienung = „Zurück“ im Browser. Ein eigener Verlaufseintrag fängt sie ab,
// damit sie die Seite nicht verlässt. Eintragen nur bei einer Nutzeraktion (Tastendruck, Klick):
// Browser überspringen Einträge ohne Nutzeraktion beim Zurückgehen.
function armBack() {
  if (!(history.state && history.state.tildihop)) history.pushState({ tildihop: true }, '');
}

function goBack() {
  if (current || loader.loading) leaveGame(); // Spiel oder Ladevorgang → Spielauswahl
  // In Einrichtung und Spielauswahl bleibt Zurück ohne Wirkung (beenden mit der Home-Taste).
}

window.addEventListener('popstate', () => {
  goBack();
  // auf dem Kopplungsbild ohne Verbindung darf das nächste Zurück die Seite verlassen
});

window.addEventListener('keydown', (e) => {
  const action = actionOf(e);
  if (action) armBack();
  if (action === 'mute') {
    e.preventDefault();
    if (music) music.toggleMuted();
  } else if (setupView.isOpen) {
    if (action) e.preventDefault();
    // Kurz OK im Bewegungstest: diese Bewegung überspringen
    if (action === 'ok' && e.repeat) setupOkRepeat = true;
    // Erwachsene: Einrichtung überspringen (OK lange drücken, Tastatur: S)
    if ((action === 'ok' && okLong.press(performance.now())) || e.code === 'KeyS') finishSetup();
  } else if (pairingVisible()) {
    if (action === 'ok') {
      e.preventDefault(); // ohne Handy weiter (Tastatur/Fernbedienung)
      overlay.classList.add('hidden');
      showMenuOrResume();
    }
  } else if (menu.isOpen) {
    if (action === 'back') e.preventDefault(); // in der Auswahl gelten nur Menütasten
  } else if (action === 'back') {
    e.preventDefault();
    goBack(); // auch während des Ladens abbrechen
  } else if (!current) {
    // ohne laufendes Spiel (Ladeanzeige) keine Spielbewegungen
  } else if (action === 'up') {
    e.preventDefault();
    if (!e.repeat) dispatch({ type: 'JUMP' }, 'local');
  } else if (action === 'down') {
    e.preventDefault();
    dispatch({ type: 'DUCK', active: true }, 'local');
  } else if (action === 'left' || action === 'right') {
    e.preventDefault();
    if (e.repeat) return;
    steerKeys[action] = true;
    sendSteer();
  }
});
window.addEventListener('keyup', (e) => {
  const action = actionOf(e);
  if (action === 'ok') {
    const long = okLong.release(performance.now());
    if (long && setupView.isOpen) finishSetup();
    else if (!setupOkRepeat && setupView.isOpen && setupView.step !== null && activeConn && activeConn.open) activeConn.send({ type: 'SETUP_SKIP', step: setupView.step });
    setupOkRepeat = false;
  } else if (action === 'down') dispatch({ type: 'DUCK', active: false }, 'local');
  else if ((action === 'left' || action === 'right') && steerKeys[action]) {
    steerKeys[action] = false;
    sendSteer();
  }
});
// Fenster verliert den Fokus: losgelassene Tasten kommen nicht mehr an.
window.addEventListener('blur', () => {
  okLong.release(0);
  if (!steerKeys.left && !steerKeys.right) return;
  steerKeys.left = steerKeys.right = false;
  sendSteer();
});

// Klick auf den Kopplungs-Hinweis: ohne Handy weiterspielen (Tastatur, Maus).
overlay.addEventListener('click', () => {
  armBack();
  overlay.classList.add('hidden');
  showMenuOrResume();
});
document.addEventListener('click', armBack); // jede Klick-Aktion (z. B. Spielkarte) sichert Zurück ab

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
  lastMoveT = 0;
  conn.on('open', () => {
    overlay.classList.add('hidden');
    setStatus('Verbunden');
    startSetup();
  });
  conn.on('data', (msg) => {
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'JUMP' && msg.t != null) { // vom Handy mehrfach gesendet
      if (msg.t === lastJumpT) return;
      lastJumpT = msg.t;
    }
    if (msg.type === 'MOVE') { // überholte Messwerte verwerfen (Kanal ohne feste Reihenfolge)
      if (msg.t < lastMoveT) return;
      lastMoveT = msg.t;
    }
    if (msg.type === 'SETUP') handleSetupMessage(msg);
    else if (!setupView.isOpen) dispatch(msg, 'remote');
  });
  conn.on('close', () => {
    if (activeConn !== conn) return;
    activeConn = null;
    // Spiel anhalten (Musik pausiert mit); gehaltene Zustände zurücksetzen.
    if (current) {
      dispatch({ type: 'DUCK', active: false }, 'remote');
      dispatch({ type: 'ARMS_OUT', active: false }, 'remote');
      dispatch({ type: 'STEER', value: 0 }, 'remote');
      dispatch({ type: 'LANE', lane: 0 }, 'remote');
      current.instance.setPaused(true);
    }
    closeCall();
    setupView.hide();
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
  peer.on('call', handleCall);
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
