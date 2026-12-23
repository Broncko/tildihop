// TV: Raum erzeugen, QR anzeigen, PeerJS-Host, Einrichtung, Spielauswahl, Tastatur-Fallback.
// Zustände: Kopplung (eigene Kamera oder QR fürs Handy) → Einrichtung (Kamerabild, Umriss) → Spielauswahl → Spiel.
// Bewegungen vom Handy, von der eigenen Kamera (js/local-camera.js) und von der Tastatur
// laufen über dieselbe Schnittstelle (dispatch) ins laufende Spiel.
import QRCode from 'https://esm.sh/qrcode@1.5.4';
import { ROOM_ALPHABET, ROOM_LENGTH, roomToPeerId } from './config.js';
import { isGestureType } from './gestures/types.js';
import { listGames, getGame } from './games/index.js';
import { createGameLoader } from './games/loader.js';
import { createGameMenu } from './menu.js';
import { actionOf, createLongPress } from './input/keys.js';
import { createSetupView } from './setup-view.js';
import { createLocalCamera } from './local-camera.js';
import { hasCamera, cameraErrorText } from './pose/camera.js';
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

const ownCameraEl = document.getElementById('own-camera');
const useCameraBtn = document.getElementById('use-camera');
const noCameraBtn = document.getElementById('no-camera');
const phoneTitleEl = document.getElementById('phone-title');
const pairHintEl = document.getElementById('pair-hint');
const cameraErrorEl = document.getElementById('camera-error');
const changeCameraBtn = document.getElementById('change-camera');
const params = new URLSearchParams(location.search);

let activeConn = null;
let local = null; // eigene Kamera (js/local-camera.js), wenn sie statt des Handys steuert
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
  extra: [changeCameraBtn],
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

function startSetup(opts) {
  menu.hide();
  setupView.show(opts);
}

function closeCall() {
  if (mediaCall) mediaCall.close();
  mediaCall = null;
  setupView.setStream(null);
}

// Nachricht an die Bewegungserkennung: eigene Kamera oder Handy
function sendToController(msg) {
  if (local) local.receive(msg);
  else if (activeConn && activeConn.open) activeConn.send(msg);
}

function sendSetupDone(run) {
  sendToController({ type: 'SETUP_DONE', run });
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

// ---------- Eigene Kamera ----------
// Hat dieses Gerät eine Kamera (z. B. MacBook), ist sie auf dem Startbild vorausgewählt; der QR-Code
// bleibt daneben. Eingeschaltet wird sie erst nach Klick/OK. Verbindet sich ein Handy, übernimmt es.

function stopLocal() {
  if (!local) return;
  const cam = local;
  local = null;
  setupView.setStream(null);
  cam.stop();
}

function disconnectPhone() {
  const conn = activeConn;
  activeConn = null; // zuerst: der close-Handler soll nichts mehr anzeigen
  closeCall();
  if (conn) conn.close();
}

// Gehaltene Zustände der Kamera-Steuerung zurücksetzen
function releaseMoves() {
  dispatch({ type: 'DUCK', active: false }, 'remote');
  dispatch({ type: 'LIE', active: false }, 'remote');
  dispatch({ type: 'ARMS_OUT', active: false }, 'remote');
  dispatch({ type: 'STEER', value: 0 }, 'remote');
  dispatch({ type: 'LANE', lane: 0 }, 'remote');
}

// Startbild zeigen: Kamera wählen. Ein laufendes Spiel (samt Musik) wartet so lange.
function showStart({ error = '' } = {}) {
  if (current) {
    releaseMoves();
    current.instance.setPaused(true);
  }
  setupView.hide();
  menu.hide();
  cameraErrorEl.textContent = error;
  cameraErrorEl.hidden = !error;
  overlay.classList.remove('hidden');
  if (!ownCameraEl.hidden) useCameraBtn.focus();
}

function hideStart() {
  overlay.classList.add('hidden');
  cameraErrorEl.hidden = true;
}

async function playWithOwnCamera() {
  stopLocal();
  disconnectPhone();
  hideStart();
  startSetup({ ownCamera: true, wait: 'Bitte erlaube die Kamera …' });
  const cam = createLocalCamera({
    params,
    onEvent: (evt) => { if (local === cam && !setupView.isOpen) dispatch(evt, 'remote'); },
    onSetup: (msg) => { if (local === cam) handleSetupMessage(msg); },
    onStream: (stream) => {
      if (local !== cam || !setupView.isOpen) return;
      setupView.setWaiting('Einen Moment, die Erkennung lädt …');
      setupView.setStream(stream);
    },
    onLost: () => leaveOwnCamera(cam, 'Die Kamera wurde getrennt.'),
  });
  local = cam;
  try {
    await cam.start();
  } catch (err) {
    console.warn('eigene Kamera', err);
    leaveOwnCamera(cam, cam.stream ? 'Die Körpererkennung konnte nicht geladen werden. Prüfe das Internet und versuche es nochmal.' : cameraErrorText(err));
  }
}

function leaveOwnCamera(cam, error) {
  if (!cam || local !== cam) return;
  stopLocal();
  showStart({ error });
}

function playWithoutCamera() {
  stopLocal();
  disconnectPhone();
  hideStart();
  showMenuOrResume();
}

async function checkCamera() {
  const found = params.get('camera') !== 'off' && await hasCamera(); // ?camera=off: nur Handy anbieten
  if (ownCameraEl.hidden !== found) return;
  ownCameraEl.hidden = !found;
  phoneTitleEl.hidden = !found;
  pairHintEl.textContent = found ? '◀ ▶ wählen · OK starten' : 'Ohne Handy spielen: OK auf der Fernbedienung (oder Klick)';
  if (found && pairingVisible()) useCameraBtn.focus();
}

useCameraBtn.addEventListener('click', playWithOwnCamera);
noCameraBtn.addEventListener('click', playWithoutCamera);
changeCameraBtn.addEventListener('click', () => showStart());
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', checkCamera);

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
  if (pairingVisible()) {
    if (local || activeConn) { // „Kamera ändern“ abgebrochen: weiter mit der bisherigen
      hideStart();
      showMenuOrResume();
    }
  } else if (setupView.isOpen) {
    if (local) leaveOwnCamera(local); // doch lieber das Handy
  } else if (current || loader.loading) leaveGame(); // Spiel oder Ladevorgang → Spielauswahl
  // In Einrichtung mit dem Handy und Spielauswahl bleibt Zurück ohne Wirkung (beenden mit der Home-Taste).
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
    if (action === 'back') {
      goBack();
      return;
    }
    // Kurz OK im Bewegungstest: diese Bewegung überspringen
    if (action === 'ok' && e.repeat) setupOkRepeat = true;
    // Erwachsene: Einrichtung überspringen (OK lange drücken, Tastatur: S)
    if ((action === 'ok' && okLong.press(performance.now())) || e.code === 'KeyS') finishSetup();
  } else if (pairingVisible()) {
    if (!action || action === 'mute') return;
    e.preventDefault();
    if (e.repeat) return;
    const focused = document.activeElement === noCameraBtn ? noCameraBtn : useCameraBtn;
    if (action === 'back') goBack();
    else if (action === 'ok') {
      if (ownCameraEl.hidden) playWithoutCamera(); // ohne Handy weiter (Tastatur/Fernbedienung)
      else focused.click();
    } else if (!ownCameraEl.hidden) (focused === useCameraBtn ? noCameraBtn : useCameraBtn).focus();
  } else if (menu.isOpen) {
    if (e.code === 'KeyK' && !e.repeat) showStart();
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
    else if (!setupOkRepeat && setupView.isOpen && setupView.step !== null) sendToController({ type: 'SETUP_SKIP', step: setupView.step });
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

// Ohne eigene Kamera: Klick auf das Startbild spielt ohne Handy weiter (Tastatur, Maus).
overlay.addEventListener('click', () => {
  armBack();
  if (ownCameraEl.hidden) playWithoutCamera();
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
    stopLocal(); // das Handy übernimmt
    if (current) {
      releaseMoves();
      current.instance.setPaused(true);
    }
    hideStart();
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
    if (local) return; // Verbindung kam nie zustande, die eigene Kamera steuert weiter
    closeCall();
    showStart(); // hält das Spiel an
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

checkCamera();
startHost();
