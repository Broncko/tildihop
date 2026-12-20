# Plan: Sprungerkennung auf Pose-Tracking umstellen, Architektur für weitere Bewegungen

## Context

Die Sprungerkennung in `js/motion.js` zählt nur veränderte Pixel in der oberen gegen die untere Bildhälfte (`score = top − 0.6·bot > 0.128`). Das führt zu den beobachteten Problemen:

- **Fehlauslösungen:** Armwedeln, Vorbeugen oder eine Person im Hintergrund erzeugen genauso „Bewegung oben" wie ein Sprung.
- **Abhängig vom Aufbau:** Die Schwelle ist fest (`baselineNoise` 0.04), die Trennlinie liegt fest bei 55 % der Bildhöhe. Abstand, Licht und Kamerahöhe verschieben alles.

Entscheidung: Wechsel auf **MediaPipe Pose** (weiter ohne Backend, Modell vom CDN). Ein Sprung wird dann am Körper gemessen (Hüfte steigt schnell nach oben), nicht an Pixeln. Die Architektur wird so geschnitten, dass **Ducken, Armgesten und Laufen auf der Stelle** später als eigene Detektoren dazukommen, ohne Tracking oder Übertragung anzufassen.

## Architektur

Drei Schichten, jede kennt nur die darunterliegende:

```
Kamera → [1] PoseTracker → Landmarken
              → [2] BodyFeatures → körperrelative Messwerte
                    → [3] Gesten-Detektoren (jump, später duck/arms/run) → Events
                          → play.js → DataChannel → tv.js Handler-Tabelle
```

### 1. `js/pose/tracker.js` (neu) – einzige Datei mit MediaPipe-Abhängigkeit
- Lädt `@mediapipe/tasks-vision` (feste Version, jsDelivr, ES-Modul) und `pose_landmarker_lite` (float16).
- `PoseLandmarker`, `runningMode: 'VIDEO'`, `numPoses: 1`, Delegate `GPU`, bei Fehler Fallback auf `CPU`.
- Frame-Schleife wie bisher (`requestVideoFrameCallback`, sonst `requestAnimationFrame` – Logik aus `motion.js:70-74` übernehmen).
- API: `createPoseTracker(video, { onPose(landmarks | null, tMs) })`, `start()`, `stop()`.

### 2. `js/pose/features.js` (neu) – reine Funktionen, kein DOM
Macht aus Landmarken Messwerte, die vom Aufbau unabhängig sind:
- `hipY`, `shoulderY`, `ankleY`, `wristY` (Mittel links/rechts), geglättet (EMA).
- `torso` = Abstand Schulter–Hüfte als **Maßeinheit**. Alle Höhen und Geschwindigkeiten werden in Torso-Längen angegeben → gleicher Schwellwert bei 2 m und 3 m Abstand.
- `baselineHipY`: Stehhöhe, wird beim Start ~1 s gemessen und danach langsam nachgeführt, solange der Körper ruhig ist.
- `hipLift` = (baseline − hipY) / torso, `hipVel` = Änderung pro Sekunde.
- `visible`: false, wenn Hüfte/Schultern unter Sichtbarkeits-Schwelle liegen → Detektoren pausieren, UI zeigt „Körper nicht erkannt".

### 3. `js/gestures/` (neu) – ein Detektor pro Bewegung
Einheitliche Schnittstelle:
```js
{ id: 'JUMP', update(features) → null | { type: 'JUMP', ...payload }, reset() }
```
- `js/gestures/jump.js`: Zustandsautomat `ready → airborne → ready`.
  - Auslösen: `hipLift > JUMP.minLift` **und** `hipVel > JUMP.minVel` (aufwärts). Zusätzlich müssen die Schultern mitsteigen – das trennt Sprung von Armheben oder Aufrichten.
  - Wieder scharf erst, wenn `hipLift` zurück unter `JUMP.rearmLift` ist. Ersetzt den starren 550-ms-Cooldown und verhindert Doppelauslösung bei der Landung.
- `js/gestures/index.js`: `createGestureEngine(detectors, { onEvent })` ruft alle Detektoren pro Frame auf. Neue Bewegung = neue Datei + ein Eintrag in der Liste.
- Diskrete Gesten (Sprung, Armgeste) liefern einmalige Events; kontinuierliche (Ducken, Laufen) später Zustands-Events wie `{ type: 'DUCK', active: true }` oder `{ type: 'RUN', value: 0.7 }`. Die Schnittstelle deckt beides ab.

### Bestehende Dateien
- **`js/play.js`**: `createMotionDetector` durch Tracker + Features + Engine ersetzen. `sendJump()` wird zu generischem `sendEvent(evt)` (Flash/Vibration bleiben für JUMP; Test-Button sendet weiter `JUMP`). Meter zeigt `hipLift` relativ zu `minLift`. Status für „Modell lädt…", „Ruhig hinstellen…" (Kalibrierung), „Körper nicht erkannt". Im Debug-Modus: Messwerte als Text und Skelett auf einem Canvas über der Vorschau.
- **`js/config.js`**: `MOTION` ersetzen durch `POSE` (Modell-URL, Glättung, Sichtbarkeit, Kalibrierdauer) und `GESTURES.JUMP` (`minLift`, `minVel`, `rearmLift`). URL-Parameter zum Tunen: `lift=`, `vel=` statt `k=`, `noise=`.
- **`js/tv.js`** (Zeile 50-51): `if (msg.type === 'JUMP')` durch Handler-Tabelle `{ JUMP: () => game.triggerJump('remote') }` ersetzen; unbekannte Typen ignorieren.
- **`play.html`**: Canvas für Debug-Skelett in `.preview-wrap`; Hinweistext anpassen. **`css/style.css`**: Overlay-Canvas gespiegelt wie das Video.
- **`js/motion.js`**: löschen.
- **`README.md`** (Debug-Tabelle) und **`idea.md`** Abschnitt 4: auf Pose-Erkennung aktualisieren.

## Reihenfolge
1. `features.js` und `gestures/jump.js` + `gestures/index.js` als reine Module, mit Tests.
2. `tracker.js`, Einbau in `play.js`, Debug-Anzeige.
3. `tv.js` Handler-Tabelle, Config, Aufräumen (`motion.js`), Doku.
4. Schwellwerte am echten Aufbau justieren.

## Verifikation
- **Unit-Tests** (`node --test`, neue Datei `test/jump.test.mjs`): synthetische Feature-Folgen – echter Sprung löst genau einmal aus; Armheben (Handgelenke hoch, Hüfte ruhig), langsames Aufrichten, Landung/Nachwippen und „Körper nicht sichtbar" lösen nicht aus.
- **Lokal:** `python3 -m http.server 8000`, `tv.html` und `play.html?room=CODE&debug=1` mit Laptop-Kamera: springen, Arme wedeln, durchs Bild gehen, zweite Person im Hintergrund, verschiedene Abstände.
- **Echtes Handy:** nach Push über GitHub Pages; FPS im Debug-Modus prüfen (Ziel ≥ 15), Ladezeit des Modells, Latenz Sprung → Figur.

## Risiken
- Schwache Handys: Lite-Modell auf CPU kann unter 15 FPS fallen. Erst messen; ein Frame-Diff-Fallback ist bewusst nicht Teil dieses Plans.
- Erster Start lädt mehrere MB (WASM + Modell); danach aus dem Browser-Cache.
- Schwellwerte (`minLift`, `minVel`) sind Startwerte und müssen mit Kindern am echten Aufbau justiert werden.
