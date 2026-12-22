// Eigene Kamera des Geräts, auf dem das Spiel läuft (z. B. MacBook): gleiche Erkennung und Einrichtung
// wie am Handy, nur ohne Verbindung. Das Bild verlässt das Gerät nicht.
import { createController } from './pose/controller.js';
import { createWorkerPoseTracker } from './pose/worker-tracker.js';
import { createPoseTracker } from './pose/tracker.js';
import { openFrontCamera, widenCamera } from './pose/camera.js';

/**
 * onEvent(evt), onSetup(msg) wie vom Handy; onStream(stream): Kamerabild läuft; onReady(): Erkennung
 * geladen; onLost(): Kamera weg (abgezogen, Erlaubnis entzogen).
 */
export function createLocalCamera({ params = new URLSearchParams(), onEvent, onSetup, onStream, onReady, onLost } = {}) {
  const video = document.createElement('video');
  video.className = 'local-camera'; // unsichtbar, muss aber im Dokument sein, damit Bilder ankommen
  video.muted = video.playsInline = true;
  const controller = createController({ params, onEvent, onSetup });
  // ?pose=main: Erkennung im Hauptthread (Vergleich, Tests)
  const make = params.get('pose') === 'main' ? createPoseTracker : createWorkerPoseTracker;
  const tracker = make(video, {
    onPose: (landmarks, tMs) => { if (!stopped) controller.update(landmarks, tMs); },
  });
  let stream = null, stopped = false, wakeLock = null;

  async function keepAwake() { // beim Spielen drückt niemand eine Taste
    if (stopped || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (stopped) lock.release();
      else wakeLock = lock;
    } catch { /* z. B. Energiesparmodus */ }
  }

  return {
    get stream() {
      return stream;
    },
    get delegate() {
      return tracker.delegate;
    },
    async start() {
      const s = await openFrontCamera();
      if (stopped) { // inzwischen abgebrochen
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = s;
      await widenCamera(stream);
      if (stopped) return;
      stream.getVideoTracks()[0].addEventListener('ended', () => { if (!stopped && onLost) onLost(); });
      document.body.append(video);
      video.srcObject = stream;
      await video.play();
      if (stopped) return;
      controller.setAspect((video.videoWidth || 640) / (video.videoHeight || 480));
      document.addEventListener('visibilitychange', keepAwake);
      keepAwake();
      onStream && onStream(stream);
      await tracker.load();
      if (stopped) {
        tracker.stop();
        return;
      }
      controller.begin();
      tracker.start();
      onReady && onReady();
    },
    receive: (msg) => controller.receive(msg),
    stop() {
      if (stopped) return;
      stopped = true;
      tracker.stop();
      if (stream) stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      video.remove();
      document.removeEventListener('visibilitychange', keepAwake);
      if (wakeLock) wakeLock.release().catch(() => {});
    },
  };
}
