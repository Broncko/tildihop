// Die Level von „Bunte Wiese“ als Tabellen. Alle Zeiten in Sekunden: der Moment, in dem man den Ort erreicht.
// Strecke, Fluss und Landschaft sind in allen Leveln gleich (strecke.js, welt.js).
// was: springen | ducken | hinlegen | links | rechts (Richtung, in die man ausweicht); art: Aussehen des Hindernisses
// pruef: Bewertung im Spiel so viele Sekunden vor t (js/run/state.js)
// luft: ein Sprung bleibt so lange nach t noch in der Luft (langes Hindernis; sonst 0,3 s)
// halt: so lange bleibt man nach dem Hindernis noch auf der Seite
// Je Level: DAUER = Länge in Sekunden bis ins Ziel
export const FLUSS_T = 22;
export const SPRUNG_AB = 1.5; // so viele Sekunden vor dem Hindernis zählt ein Sprung; dann wird der Pfeil grün

export const LIEGE_ABSTAND = 3; // vor und nach dem Hinlegen bleibt mindestens so viel Zeit

const spanne = (h) => (h.was === 'hinlegen' ? [h.t + (h.von ?? -0.5), h.t + (h.bis ?? 0.6)]
  : h.was === 'ducken' ? [h.t + (h.von ?? -0.45), h.t + (h.bis ?? 0.5)] : [h.t, h.t + (h.was === 'springen' ? 0 : h.halt ?? 0.25)]);
function level(L) {
  L.HINDERNISSE.forEach((h, i) => {
    const vor = L.HINDERNISSE[i - 1], liegen = [h, vor].some((x) => x?.was === 'hinlegen');
    if (i && spanne(h)[0] - spanne(vor)[1] < (liegen ? LIEGE_ABSTAND : L.ABSTAND) - 1e-6) throw new Error(`Hindernis bei ${h.t} s liegt zu dicht am vorigen`);
  });
  return Object.freeze({
    ...L,
    LIEGEN: L.HINDERNISSE.filter((h) => h.was === 'hinlegen').map(spanne),
    DUCKEN: L.HINDERNISSE.filter((h) => h.was === 'ducken').map(spanne),
    SPRUENGE: L.HINDERNISSE.filter((h) => h.was === 'springen').map((h) => h.t),
  });
}

export const LEVELS = [
  level({
    DAUER: 60,
    ABSTAND: 3, // freie Zeit zwischen dem Ende eines Hindernisses und dem Anfang des nächsten
    REGELN: {}, // Abweichungen von RUN (js/run/state.js)
    HINDERNISSE: [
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
    ],
    // Schauplätze ohne Pflicht zur Bewegung
    HERDEN: [[18.1, 1], [44.3, -1]], // [Zeit, Richtung]
    KANONEN: [28.6, 55.7],
    PILZWALD: [33.5, 43],
    BIENEN: [[3.9, 7, 0.22], [23.6, 5, 0.5], [33.4, 7, 0.3], [40.6, 6, 0.25], [54.0, 5, 0.3]], // Schwärme am Rand: [Zeit, Anzahl, Abstand]
    PURZLER: [[10.4, 5, 17], [23.2, 6, 16], [28.6, 5, 17], [33.0, 6, 16], [38.2, 6, 17], [42.4, 4, 13], [53.6, 5, 15], [55.6, 6, 14]], // Monster: [Zeit, Anzahl, Abstand voraus in m]
    TREX_T: 51.5,
  }),
  // Level 2 „Der Krabbenkönig“: neu sind Stachelpendel, Bienenschwarm und der Endgegner (krabbenkoenig.js)
  level({
    DAUER: 60,
    ABSTAND: 2.6,
    REGELN: { zeitlupeAb: 0.6, zeitlupe: 0.5, alleNoetig: true }, // ein Treffer: Pause, dann von vorn
    HINDERNISSE: [
      { t: 4.5, was: 'springen', art: 'stamm' },
      { t: 7.4, was: 'rechts', art: 'wand', farbe: '#00b8c4' },
      { t: 10.7, was: 'ducken', art: 'balken' },
      { t: 13.9, was: 'links', art: 'pendel', halt: 0.4 },
      { t: 17.0, was: 'springen', art: 'huerde', farbe: '#ff4f97' },
      { t: 24.6, was: 'ducken', art: 'bienen' },
      { t: 27.8, was: 'rechts', art: 'kugeln', halt: 0.4 },
      { t: 30.9, was: 'springen', art: 'rollkugel' },
      { t: 33.6, was: 'links', art: 'pilze', halt: 0.4 },
      { t: 37.1, was: 'ducken', art: 'bienen' },
      { t: 40.3, was: 'rechts', art: 'pendel', halt: 0.4 },
      { t: 45.5, was: 'links', art: 'schlag', halt: 0.4 },
      { t: 48.6, was: 'springen', art: 'feger' },
      { t: 51.7, was: 'ducken', art: 'schnapper' },
      { t: 54.9, was: 'springen', art: 'koenig' },
    ],
    HERDEN: [[19.2, -1]],
    KANONEN: [30.2],
    PILZWALD: [33.5, 43],
    BIENEN: [[3.9, 7, 0.22]],
    PURZLER: [[9.4, 5, 17], [23.2, 4, 16], [31.6, 5, 17], [35.0, 5, 16]],
    KOENIG: { von: 41, bis: 56 },
  }),
  // Level 3 „Der Wolkendrache“: neu sind Geysir, Schnappblume, Hinlegen (Kriechtunnel, Donnerwalze) und der
  // Endgegner (drache.js). Wer am Drachen scheitert, beginnt beim Speicherpunkt.
  level({
    DAUER: 90,
    ABSTAND: 2.4,
    REGELN: { zeitlupeAb: 0.6, zeitlupe: 0.5, alleNoetig: true, speicher: 58 },
    EIGENE_WELT: true,
    HINDERNISSE: [
      { t: 4.5, was: 'springen', art: 'stamm' },
      { t: 7.5, was: 'links', art: 'wand', farbe: '#ff8a1f' },
      { t: 10.6, was: 'ducken', art: 'bienen' },
      { t: 13.9, was: 'rechts', art: 'geysir', halt: 0.4 },
      { t: 17.0, was: 'springen', art: 'blume' },
      { t: 26.8, was: 'hinlegen', art: 'tunnel', bis: 0.85 },
      { t: 31.0, was: 'springen', art: 'huerde', farbe: '#00b8c4' },
      { t: 34.0, was: 'links', art: 'pendel', halt: 0.35 },
      { t: 37.2, was: 'ducken', art: 'balken' },
      { t: 41.6, was: 'hinlegen', art: 'walze' },
      { t: 45.8, was: 'links', art: 'geysir', halt: 0.4 },
      { t: 48.8, was: 'springen', art: 'rollkugel' },
      { t: 51.8, was: 'rechts', art: 'pilze', halt: 0.4 },
      { t: 54.8, was: 'springen', art: 'blume' },
      { t: 64.0, was: 'rechts', art: 'feuerball', halt: 0.3 },
      { t: 67.1, was: 'springen', art: 'schwanz' },
      { t: 71.4, was: 'hinlegen', art: 'tiefflug', bis: 0.75 },
      { t: 75.6, was: 'ducken', art: 'fluegel' },
      { t: 78.8, was: 'links', art: 'feuerball', halt: 0.3 },
      { t: 82.0, was: 'springen', art: 'drache', luft: 0.9 },
    ],
    HERDEN: [[29.0, 1]],
    KANONEN: [48.6],
    PILZWALD: [32.8, 45],
    BIENEN: [[2.6, 5, 0.3], [24.0, 5, 0.4], [53.2, 5, 0.3]],
    PURZLER: [[8.4, 5, 17], [23.4, 4, 17], [32.4, 5, 17], [38.4, 5, 17], [43.2, 4, 16], [50.2, 5, 16], [55.4, 4, 15]],
    DRACHE: { von: 57, bis: 85 },
  }),
];
