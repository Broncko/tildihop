// Frame-Differenz-Bewegungserkennung auf einem stark verkleinerten Canvas.
import { MOTION } from './config.js';

export function createMotionDetector(video, opts = {}) {
  const cfg = { ...MOTION, ...opts };
  const { width: W, height: H } = cfg;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const splitY = Math.round(H * cfg.splitRatio);
  const topCount = W * splitY;
  const botCount = W * (H - splitY);

  let prev = null;
  let frames = 0;
  let lastTrigger = -Infinity;
  let running = false;
  let handle = null;
  const useRVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

  const onFrame = opts.onFrame || (() => {});
  const onJump = opts.onJump || (() => {});

  function threshold() {
    return cfg.baselineNoise * cfg.triggerFactor;
  }

  function process() {
    if (video.readyState < 2) return;
    ctx.drawImage(video, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H).data;

    if (prev && frames >= cfg.warmupFrames) {
      let top = 0;
      let bot = 0;
      for (let y = 0; y < H; y++) {
        const isTop = y < splitY;
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          const d =
            (Math.abs(data[i] - prev[i]) +
              Math.abs(data[i + 1] - prev[i + 1]) +
              Math.abs(data[i + 2] - prev[i + 2])) / 3;
          if (d > cfg.pixelThreshold) {
            if (isTop) top++;
            else bot++;
          }
        }
      }
      const topScore = top / topCount;
      const botScore = bot / botCount;
      const score = Math.max(0, topScore - cfg.bottomWeight * botScore);
      const thr = threshold();
      const now = performance.now();
      let jumped = false;
      if (score > thr && now - lastTrigger >= cfg.cooldownMs) {
        lastTrigger = now;
        jumped = true;
        onJump();
      }
      onFrame({ score, topScore, botScore, threshold: thr, jumped });
    }

    frames++;
    if (!prev) prev = new Uint8ClampedArray(data.length);
    prev.set(data);
  }

  function tick() {
    if (!running) return;
    process();
    handle = useRVFC ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
  }

  return {
    start() {
      if (running) return;
      running = true;
      frames = 0;
      prev = null;
      tick();
    },
    stop() {
      running = false;
      if (handle != null) {
        if (useRVFC) video.cancelVideoFrameCallback(handle);
        else cancelAnimationFrame(handle);
      }
    },
    setBaselineNoise(v) {
      cfg.baselineNoise = v;
    },
    get threshold() {
      return threshold();
    },
  };
}
