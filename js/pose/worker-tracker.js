// Wie createPoseTracker (tracker.js), rechnet aber in js/pose/worker.js. Klappt das nicht
// (alter Browser, Ladefehler im Worker), übernimmt der normale Tracker im Hauptthread.
import { POSE } from '../config.js';
import { createPoseTracker } from './tracker.js';

export function createWorkerPoseTracker(video, { onPose, onError } = {}) {
  let worker = null, fallback = null, loading = null, running = false, busy = false, lastTs = -1, delegate = '';
  let handle = null;
  const useRVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

  function startWorker() {
    return new Promise((resolve, reject) => {
      const w = new Worker(new URL('./worker.js', import.meta.url));
      w.onerror = (e) => { e.preventDefault(); w.terminate(); reject(new Error(e.message || 'Worker startet nicht')); };
      w.onmessage = ({ data }) => {
        if (data.failed) {
          w.terminate();
          reject(new Error(data.failed));
        } else if (data.ready) {
          delegate = `Worker ${data.ready}`;
          resolve(w);
        } else {
          busy = false;
          if (!running) return;
          if (data.error) onError && onError(new Error(data.error));
          else onPose && onPose(data.landmarks, data.ts);
        }
      };
      w.postMessage({ pose: { visionBundle: POSE.visionBundle, wasmBase: POSE.wasmBase, modelUrl: POSE.modelUrl } });
    });
  }

  function load() {
    if (!loading) {
      loading = (async () => {
        try {
          if (typeof OffscreenCanvas === 'undefined') throw new Error('kein OffscreenCanvas');
          worker = await startWorker();
        } catch (err) {
          console.warn('Körpererkennung im Worker nicht möglich, nutze den Hauptthread', err);
          fallback = createPoseTracker(video, { onPose, onError });
          await fallback.load();
        }
      })();
      loading.catch(() => (loading = null)); // erneuter Versuch möglich
    }
    return loading;
  }

  // Immer nur ein Bild unterwegs: Ist der Worker noch beschäftigt, fällt das Bild weg statt sich zu stauen.
  async function tick() {
    if (!running) return;
    handle = useRVFC ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    if (busy || video.readyState < 2) return;
    busy = true;
    const ts = Math.max(performance.now(), lastTs + 1); // streng steigend
    lastTs = ts;
    try {
      const image = await createImageBitmap(video);
      if (running) worker.postMessage({ image, ts }, [image]);
      else { image.close(); busy = false; }
    } catch (err) {
      busy = false;
      console.warn('Kamerabild nicht lesbar', err);
    }
  }

  return {
    load,
    get delegate() {
      return fallback ? fallback.delegate : delegate;
    },
    start() {
      if (running) return;
      running = true;
      if (fallback) fallback.start();
      else tick();
    },
    /** beendet auch den Worker; danach ist ein neuer Tracker nötig */
    stop() {
      running = false;
      if (fallback) fallback.stop();
      if (handle != null) {
        if (useRVFC) video.cancelVideoFrameCallback(handle);
        else cancelAnimationFrame(handle);
      }
      if (worker) worker.terminate();
      worker = null;
    },
  };
}
