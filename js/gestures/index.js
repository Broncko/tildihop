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
    reset() {
      for (const d of detectors) d.reset();
    },
  };
}
