// Künstliche Person für Browser-Tests (practice-smoke, camera-smoke).
import { POSE } from '../js/config.js';

// Ersatz für MediaPipe: Person mit Körperhöhe h (Anteil der Bildhöhe), Fußpunkt fuss, Mitte x.
// window.tu(bewegung) startet eine Bewegung.
const ERSATZ = `
window.person = { h: 0.6, fuss: 0.92, x: 0.42 };
let mv = null;
window.tu = (name) => { mv = { name, t: performance.now() }; };
const glatt = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
function punkte(video) {
  const { h, fuss, x } = window.person, a = video.videoWidth / video.videoHeight, T = 0.34 * h, z = () => (Math.random() - 0.5) * 0.004;
  let up = 0, side = 0, arm = false, tilt = 0;
  if (mv) {
    const u = (performance.now() - mv.t) / 1000, halten = glatt(u / 0.35) * (1 - glatt((u - 1.1) / 0.35));
    if (mv.name === 'jump') up = u < 0.5 ? 0.7 * 4 * (u / 0.5) * (1 - u / 0.5) : 0;
    if (mv.name === 'duck') up = -0.55 * halten;
    if (mv.name === 'left') side = -0.9 * halten;
    if (mv.name === 'right') side = 0.9 * halten;
    if (mv.name === 'arms' || mv.name === 'tilt') arm = u < 6;
    if (mv.name === 'tilt') tilt = 0.45 * glatt(u / 0.4) * (1 - glatt((u - 5) / 0.4));
  }
  const liegt = mv && mv.name === 'lie' ? (() => { const u = (performance.now() - mv.t) / 1000; return glatt(u / 1.2) * (1 - glatt((u - 2.6) / 1.2)); })() : 0;
  const kopf = fuss - h, lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const hy = kopf + 0.52 * h - up * T, setze = (i, dx, y, oben = false) => {
    let px = dx * h, py = y;
    if (oben) { const ry = y - hy, c = Math.cos(tilt), s = Math.sin(tilt), qx = px * c + ry * s; py = hy - px * s + ry * c; px = qx; }
    lm[i] = { x: x + (px - side * T) / a + z(), y: py + z(), visibility: 0.95 };
  };
  setze(0, 0, hy - 0.52 * h, true);
  for (const [l, r, dx, dy] of [[11, 12, 0.1, -0.34], [13, 14, arm ? 0.26 : 0.13, arm ? -0.34 : -0.15], [15, 16, arm ? 0.42 : 0.15, arm ? -0.34 : 0.02]]) { setze(l, dx, hy + dy * h, true); setze(r, -dx, hy + dy * h, true); }
  setze(23, 0.05, hy); setze(24, -0.05, hy);
  for (const [l, r, y] of [[25, 26, 0.76], [27, 28, 1]]) { setze(l, 0.05, kopf + y * h - Math.max(0, up) * T); setze(r, -0.05, kopf + y * h - Math.max(0, up) * T); }
  // Hinlegen: um die Füße zur Seite kippen, bis alles knapp über dem Boden liegt
  if (liegt) for (const p of lm) if (p.visibility) { const w = liegt * Math.PI / 2, dx = (p.x - x) * a, dy = fuss - p.y; p.x = x + (dx * Math.cos(w) + dy * Math.sin(w) - 0.5 * h * liegt) / a; p.y = fuss - (dy * Math.cos(w) - dx * Math.sin(w)) - 0.06 * h * liegt; }
  return lm;
}
export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const PoseLandmarker = { createFromOptions: async () => ({ detectForVideo: (v) => ({ landmarks: [punkte(v)] }) }) };
`;

/** Liefert der Seite statt MediaPipe die künstliche Person. Wirkt nur im Hauptthread (?pose=main). */
export async function fakePose(page) {
  await page.cdp('Fetch.enable', { patterns: [{ urlPattern: POSE.visionBundle }] });
  page.ws.addEventListener('message', (m) => {
    const msg = JSON.parse(m.data);
    if (msg.method === 'Fetch.requestPaused') page.cdp('Fetch.fulfillRequest', { requestId: msg.params.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/javascript' }, { name: 'access-control-allow-origin', value: '*' }], body: Buffer.from(ERSATZ).toString('base64') });
  });
}
