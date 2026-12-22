// Körpererkennung in einem eigenen Thread, damit sie das Spiel auf demselben Gerät nicht bremst.
// Klassischer Worker (kein Modul): MediaPipe lädt seine WASM-Dateien mit importScripts().
let landmarker = null;

async function load({ visionBundle, wasmBase, modelUrl }) {
  const { FilesetResolver, PoseLandmarker } = await import(visionBundle);
  const vision = await FilesetResolver.forVisionTasks(wasmBase);
  let err;
  for (const delegate of ['GPU', 'CPU']) {
    try {
      landmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: modelUrl, delegate },
        canvas: new OffscreenCanvas(1, 1),
        runningMode: 'VIDEO',
        numPoses: 1,
      });
      return delegate;
    } catch (e) {
      err = e;
    }
  }
  throw err;
}

self.onmessage = async ({ data }) => {
  if (data.pose) {
    try {
      self.postMessage({ ready: await load(data.pose) });
    } catch (err) {
      self.postMessage({ failed: String((err && err.message) || err) });
    }
    return;
  }
  const { image, ts } = data;
  try {
    const res = landmarker.detectForVideo(image, ts);
    self.postMessage({ ts, landmarks: (res.landmarks && res.landmarks[0]) || null });
  } catch (err) {
    self.postMessage({ ts, error: String((err && err.message) || err) });
  } finally {
    image.close();
  }
};
