// Musikstücke als Daten: 16tel-Raster, 4 Takte à 16 Schritte = 64 Schritte pro Durchlauf.
// Töne als MIDI-Nummern, null = Pause. Die Wiedergabe erzeugt alles per WebAudio-Synthese
// (keine Audiodateien, keine Lizenzfragen).

const _ = null;

export const TRACKS = {
  // "Abenteuer": treibend, a-Moll, Progression Am – F – C – G.
  adventure: {
    name: 'Abenteuer',
    bpm: 152,
    steps: 64,
    lead: [
      // Am
      69, _, 72, _, 76, _, 72, _, 69, _, 72, 76, 79, _, 76, _,
      // F
      72, _, 69, _, 65, _, 69, _, 72, _, 77, _, 76, 74, 72, _,
      // C
      67, _, 72, _, 76, _, 72, _, 67, _, 72, 76, 79, _, 76, _,
      // G
      74, _, 71, _, 67, _, 71, _, 74, _, 79, _, 78, 76, 74, _,
    ],
    bass: [
      45, _, 45, _, 57, _, 45, _, 45, _, 45, _, 57, _, 45, 52,
      41, _, 41, _, 53, _, 41, _, 41, _, 41, _, 53, _, 41, 48,
      48, _, 48, _, 60, _, 48, _, 48, _, 48, _, 60, _, 48, 55,
      43, _, 43, _, 55, _, 43, _, 43, _, 43, _, 55, _, 43, 50,
    ],
    // Schlagzeug pro Schritt: 'k' Kick, 's' Snare, 'h' Hi-Hat, '' nichts, 'kh' beides
    drums: Array.from({ length: 64 }, (_, i) => {
      const s = i % 16;
      let d = '';
      if (s % 4 === 0) d += 'k';
      if (s === 4 || s === 12) d += 's';
      if (s % 2 === 0) d += 'h';
      return d;
    }),
  },

  // "Himmelsflug" (Tilda fliegt): luftig, C-Dur, 8 Takte C – G – Am – F – C – Em – F – G.
  // Weicher Lead (Dreieck, lang ausklingend), Flächen-Akkorde, leichtes Schlagzeug ohne Snare.
  skyflight: {
    name: 'Himmelsflug',
    bpm: 124,
    steps: 128,
    leadWave: 'triangle',
    leadLen: 3,
    leadVol: 0.75,
    padVol: 0.1,
    drumVol: 0.6,
    lead: [
      76, _, 79, _, 84, _, _, _, 83, _, 79, _, 76, _, _, _, // C
      74, _, 79, _, 83, _, _, _, 81, _, 79, _, 74, _, 79, _, // G
      72, _, 76, _, 81, _, _, _, 79, _, 76, _, 72, _, 76, _, // Am
      77, _, 76, _, 74, _, 72, _, 74, _, _, _, _, _, _, _, // F
      76, _, 79, _, 84, _, 86, _, 84, _, 79, _, 76, _, 79, _, // C
      83, _, _, _, 79, _, 76, _, 71, _, 76, _, 79, _, _, _, // Em
      81, _, 79, _, 77, _, 76, _, 77, _, 81, _, 84, _, _, _, // F
      83, _, _, _, 81, _, 79, _, 74, _, _, _, 79, _, _, _, // G
    ],
    bass: [48, 43, 45, 41, 48, 40, 41, 43].flatMap((r) => [
      r, _, _, _, _, _, r + 7, _, r, _, _, _, r + 12, _, _, _,
    ]),
    pad: [
      [60, 64, 67], [59, 62, 67], [60, 64, 69], [60, 65, 69],
      [60, 64, 67], [59, 64, 67], [60, 65, 69], [59, 62, 67],
    ].flatMap((chord) => [chord, ...Array(15).fill(null)]),
    drums: Array.from({ length: 128 }, (_, i) => {
      const s = i % 16;
      if (s === 0 || s === 8) return 'k';
      return s % 4 === 2 ? 'h' : '';
    }),
  },
};
