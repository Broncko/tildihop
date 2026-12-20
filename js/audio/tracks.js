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
};

// Platzhalter für "Tilda fliegt", bis das eigene Stück „Himmelsflug“ kommt (#12).
TRACKS.skyflight = { ...TRACKS.adventure, name: 'Himmelsflug (Platzhalter)', bpm: 126 };
