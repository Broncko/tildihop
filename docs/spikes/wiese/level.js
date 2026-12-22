// Level 1 „Bunte Wiese“ als Tabelle. Alle Zeiten in Sekunden: der Moment, in dem man den Ort erreicht.
// was: springen | ducken | links | rechts (Richtung, in die man ausweicht); art: Aussehen des Hindernisses
// pruef: Bewertung im Spiel so viele Sekunden vor t (js/run/state.js)
// halt: so lange bleibt man nach dem Hindernis noch auf der Seite
export const DAUER = 60;
export const ABSTAND = 3; // freie Zeit zwischen dem Ende eines Hindernisses und dem Anfang des nächsten; schwierigere Level: kleiner
export const HINDERNISSE = [
  { t: 5.0, was: 'springen', art: 'stamm' },
  { t: 8.3, was: 'rechts', art: 'wand', farbe: '#ff3b5c' },
  { t: 11.6, was: 'links', art: 'wand', farbe: '#8a3cff', monster: true, halt: 1.2 },
  { t: 16.25, was: 'ducken', art: 'balken' },
  { t: 19.8, was: 'springen', art: 'huerde', farbe: '#ff8a1f' },
  { t: 25.0, was: 'rechts', art: 'kugeln', halt: 0.4 },
  { t: 28.4, was: 'springen', art: 'rollkugel' },
  { t: 31.9, was: 'ducken', art: 'schlauch', farbe: '#16b364' },
  { t: 35.5, was: 'links', art: 'pilze', halt: 0.4 },
  { t: 38.9, was: 'springen', art: 'stamm' },
  { t: 42.0, was: 'rechts', art: 'pilze', halt: 0.4 },
  { t: 46.0, was: 'springen', art: 'huerde', farbe: '#2f8bff' },
  { t: 51.5, was: 'ducken', art: 'trex', pruef: 0.2, von: -1.0, bis: 1.35 },
  { t: 55.9, was: 'springen', art: 'huerde', farbe: '#8a3cff' },
];
// Schauplätze ohne Pflicht zur Bewegung
export const FLUSS_T = 22;
export const HERDEN = [[18.1, 1], [44.3, -1]]; // [Zeit, Richtung]
export const KANONEN = [28.6, 55.7];
export const SPRUNG_AB = 1.5; // so viele Sekunden vor dem Hindernis zählt ein Sprung; dann wird der Pfeil grün
export const PILZWALD = [33.5, 43];
export const TREX_T = HINDERNISSE.find((h) => h.art === 'trex').t;

const spanne = (h) => (h.was === 'ducken' ? [h.t + (h.von ?? -0.45), h.t + (h.bis ?? 0.5)] : [h.t, h.t + (h.was === 'springen' ? 0 : h.halt ?? 0.25)]);
HINDERNISSE.forEach((h, i) => {
  if (i && spanne(h)[0] - spanne(HINDERNISSE[i - 1])[1] < ABSTAND - 1e-6) throw new Error(`Hindernis bei ${h.t} s liegt zu dicht am vorigen`);
});
export const DUCKEN = HINDERNISSE.filter((h) => h.was === 'ducken').map(spanne);
export const SPRUENGE = HINDERNISSE.filter((h) => h.was === 'springen').map((h) => h.t);
