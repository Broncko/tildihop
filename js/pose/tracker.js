// Einzige Datei mit MediaPipe-Abhängigkeit. Lädt Bibliothek und Modell erst bei load(),
// damit ein Ladefehler (offline/CDN) den Rest der Seite nicht lahmlegt.
import { POSE } from '../config.js';

export function createPoseTracker(video, { onPose, onError } = {}) {
  const useRVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  let landmarker = null;
  let loading = null;
  let running = false;
  let handle = null;
  let lastTs = -1;
  let delegate = 'GPU';

  async function create(vision, PoseLandmarker, del) {
    return PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: POSE.modelUrl, delegate: del },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
  }

  function load() {
    if (!loading) {
      loading = (async () => {
        const { FilesetResolver, PoseLandmarker } = await import(POSE.visionBundle);
        const vision = await FilesetResolver.forVisionTasks(POSE.wasmBase);
        try {
          landmarker = await create(vision, PoseLandmarker, 'GPU');
        } catch (err) {
          console.warn('GPU-Delegate fehlgeschlagen, nutze CPU', err);
          delegate = 'CPU';
          landmarker = await create(vision, PoseLandmarker, 'CPU');
        }
      })();
      loading.catch(() => (loading = null)); // erneuter Versuch möglich
    }
    return loading;
  }

  function tick() {
    if (!running) return;
    if (video.readyState >= 2 && landmarker) {
      // detectForVideo verlangt streng steigende Zeitstempel.
      const ts = Math.max(performance.now(), lastTs + 1);
      lastTs = ts;
      try {
        const res = landmarker.detectForVideo(video, ts);
        onPose && onPose(res.landmarks && res.landmarks[0] ? res.landmarks[0] : null, ts);
      } catch (err) {
        console.warn('Pose-Erkennung fehlgeschlagen', err);
        onError && onError(err);
      }
    }
    handle = useRVFC ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
  }

  return {
    load,
    get delegate() {
      return delegate;
    },
    start() {
      if (running) return;
      running = true;
      tick();
    },
    stop() {
      running = false;
      if (handle != null) {
        if (useRVFC) video.cancelVideoFrameCallback(handle);
        else cancelAnimationFrame(handle);
      }
    },
  };
}
