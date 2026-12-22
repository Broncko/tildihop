// Kamera öffnen (Handy und eigene Kamera des TV-Geräts).

/** Hat das Gerät eine nutzbare Kamera? Fragt nicht um Erlaubnis und schaltet sie nicht ein. */
export async function hasCamera(media = globalThis.navigator?.mediaDevices) {
  if (!media || !media.getUserMedia || !media.enumerateDevices) return false; // z. B. ohne HTTPS
  try {
    return (await media.enumerateDevices()).some((d) => d.kind === 'videoinput');
  } catch {
    return false;
  }
}

/** Verständlicher Text zu einem Fehler von getUserMedia. */
export function cameraErrorText(err) {
  switch (err && err.name) {
    case 'NotAllowedError': return 'Die Kamera ist nicht erlaubt. Erlaube sie im Browser (Kamera-Symbol in der Adresszeile) oder nimm das Handy.';
    case 'NotFoundError': return 'Keine Kamera gefunden. Nimm das Handy als Kamera.';
    case 'NotReadableError': case 'AbortError': return 'Die Kamera ist belegt. Schließe andere Programme mit Kamera oder nimm das Handy.';
    default: return `Die Kamera startet nicht (${(err && (err.message || err.name)) || 'unbekannter Fehler'}). Nimm das Handy als Kamera.`;
  }
}

// Hochformat (Handy steht aufrecht, Kind passt von Kopf bis Fuß ins Bild). 3:4 nutzt meist
// den vollen Sensor; 9:16 würde seitlich beschneiden. Auf Querformat-Geräten (Laptop) wird
// 4:3 angefordert.
// Nur die Frontkamera. Die Rückkamera würde das Kind nicht zeigen (Vorschau/Einrichtung
// wären falsch), deshalb wird sie aktiv abgelehnt.
export async function openFrontCamera() {
  const base = window.matchMedia('(orientation: portrait)').matches
    ? { width: { ideal: 480 }, height: { ideal: 640 }, aspectRatio: { ideal: 3 / 4 } }
    : { width: { ideal: 640 }, height: { ideal: 480 }, aspectRatio: { ideal: 4 / 3 } };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { ...base, facingMode: { exact: 'user' } }, audio: false });
  } catch (err) {
    if (err.name !== 'OverconstrainedError') throw err;
    // Gerät ohne Frontkamera-Angabe (z. B. Laptop-Webcam): ohne exact versuchen,
    // das Ergebnis unten trotzdem prüfen.
    stream = await navigator.mediaDevices.getUserMedia({ video: { ...base, facingMode: 'user' }, audio: false });
  }
  if (stream.getVideoTracks()[0].getSettings().facingMode === 'environment') {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('Es wurde die Rückkamera geliefert. Bitte die Frontkamera nutzen.');
  }
  return stream;
}

// Zoom auf das Minimum (größtes Sichtfeld), falls die Kamera Zoom unterstützt.
export async function widenCamera(stream) {
  let info = 'Weitwinkel: kein Zoom verfügbar';
  try {
    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.zoom) {
      await track.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] });
      info = `Zoom ${caps.zoom.min}×`;
    }
  } catch (err) {
    console.warn('Zoom-Einstellung fehlgeschlagen', err);
  }
  console.info(info);
  return { stream, info };
}
