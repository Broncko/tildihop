// Gesten-Engine: reicht die Messwerte jedes Frames an alle Detektoren weiter.
// Neue Bewegung = neue Datei mit { id, update(features) → Event | null, reset() }
// und ein Eintrag in der Detektor-Liste (siehe play.js).

export function createGestureEngine(detectors, onEvent) {
  return {
    detectors,
    update(features) {
      for (const d of detectors) {
        const evt = d.update(features);
        if (evt) onEvent(evt);
      }
    },
    // Detektoren dürfen beim Zurücksetzen ein Abschluss-Event liefern (z. B. DUCK active:false).
    reset() {
      for (const d of detectors) {
        const evt = d.reset();
        if (evt) onEvent(evt);
      }
    },
  };
}
