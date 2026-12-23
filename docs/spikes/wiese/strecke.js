// Strecke und Gelände als reine Funktionen: Zeit → Weg, Weg → Position, Höhe.
// s = Weg in Metern (Laufrichtung −z), d = seitlicher Abstand zur Wegmitte (+ = rechts).
import { FLUSS_T, LEVELS } from './level.js';
const V = 7.6;

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
export const mix = (a, b, k) => a + (b - a) * k;

export function zufall(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const h2 = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
export function rauschen(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi);
  return mix(mix(h2(xi, yi), h2(xi + 1, yi), u), mix(h2(xi, yi + 1), h2(xi + 1, yi + 1), u), v);
}

// Weg über der Zeit: sanft anlaufen (1,3–2,3 s), sanft abbremsen (2,4 bis 0,4 s vor Schluss)
const rampe = (t, a, b) => { // Integral der weichen Rampe 0 → 1
  if (t <= a) return 0;
  if (t >= b) return (b - a) / 2 + (t - b);
  const u = (t - a) / (b - a);
  return (b - a) * (u ** 3 - u ** 4 / 2);
};
// Dauer des laufenden Levels (s); sie bestimmt nur, wo der Weg endet
export let DAUER = LEVELS[0].DAUER;
export const S = (t) => V * (rampe(t, 1.3, 2.3) - rampe(t, DAUER - 2.4, DAUER - 0.4));
export const tempo = (t) => smooth(1.3, 2.3, t) * (1 - smooth(DAUER - 2.4, DAUER - 0.4, t));
export function zeitBei(s) { // Umkehrung von S
  let a = 0, b = DAUER;
  for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (S(m) < s) a = m; else b = m; }
  return (a + b) / 2;
}
export let ENDE = S(DAUER);
/** Vor dem Aufbau einer Szene: Strecke auf die Dauer ihres Levels einstellen. */
export function setzeDauer(d) { DAUER = d; ENDE = S(d); }

export const pfadX = (s) => 6 * Math.sin(s / 40) + 1.2 * (Math.sin(s / 15 + 1) - Math.sin(1));
const pfadDX = (s) => (6 / 40) * Math.cos(s / 40) + (1.2 / 15) * Math.cos(s / 15 + 1);
export const pfadY = (s) => 1.1 * Math.sin(s / 24) + 0.5 * Math.sin(s / 11 + 2);
export const blick = (s) => Math.atan2(pfadDX(s), -1); // rotation.y einer Figur, die den Weg entlangläuft

export const FLUSS = S(FLUSS_T);
export const WASSER = pfadY(FLUSS) - 1.55;
export const BRUECKE = 10.5; // halbe Länge
const flussMitte = (d) => FLUSS + 5 * Math.sin(d / 17);
export const flussAbstand = (d, s) => Math.abs(s - flussMitte(d));

export function hoehe(d, s) {
  const ad = Math.abs(d);
  const n = rauschen(d / 13 + 7, s / 13), n2 = rauschen(d / 38 + 3, s / 38 + 9), n3 = rauschen(d / 3, s / 3);
  let bank = smooth(3.2, 15, ad) * (0.5 + 2.4 * n) + smooth(13, 62, ad) * (7 + 15 * n2) + smooth(2.6, 5, ad) * 0.22 * n3;
  const fa = flussAbstand(d, s);
  const tal = smooth(-54, -46, d); // links: Klippe mit Wasserfall
  bank *= 1 - 0.95 * tal * Math.exp(-((fa / 17) ** 2));
  if (d < -40) bank += 5 * (1 - tal) * Math.exp(-((fa / 26) ** 2));
  const bett = (1 - smooth(4.5, 10, fa)) * tal * 3.3;
  const weg = -0.16 * (1 - smooth(2.15, 2.75, ad + 0.35 * (n3 - 0.5)));
  return pfadY(s) + bank - bett + weg;
}
export const deck = (s) => { const u = (s - FLUSS) / BRUECKE; return Math.abs(u) < 1 ? 0.95 * (1 - u * u) : 0; };
export const laufY = (d, s) => (Math.abs(s - FLUSS) < BRUECKE && Math.abs(d) < 2.6 ? pfadY(s) + deck(s) : hoehe(d, s));
export const ort = (v, d, s, y = 0) => v.set(pfadX(s) + d, laufY(d, s) + y, -s);
