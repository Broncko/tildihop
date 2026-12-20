# Technische Spezifikation: Backendfreies Browser-Jump'n'Run (TV + Smartphone)

## 1. Projektziel & Rahmenbedingungen

Ein einfaches 2D-Endlosläufer-Spiel (Jump'n'Run) für Kinder, bei dem Hindernisse auf einem Fernseher durch echte Körperbewegungen vor einer Smartphone-Kamera überwunden werden.

**Kernanforderungen:**

* **Keine zusätzliche Hardware:** Vorhandener TV (Smart-TV, Fire TV oder Chromecast mit Browser) und ein Smartphone genügen.
* **Kein eigenes Backend:** Hosting erfolgt rein statisch (z. B. GitHub Pages, Vercel, Cloudflare Pages oder Netlify).
* **Zwingend HTTPS:** Erforderlich für den Zugriff auf die Smartphone-Kamera (`getUserMedia`) und die Screen Wake Lock API.
* **Kein Video-Mirroring im ersten Schritt:** Auf dem TV läuft ausschließlich das Spiel; es wird kein Kamerabild an den Fernseher übertragen.
* **Fokus Prototyp:** Automatisch laufender Charakter, Erkennung beschränkt sich im ersten Schritt auf **Springen (`JUMP`)**.

---

## 2. Systemarchitektur & Datenfluss

Das System trennt **Sensorik/Steuerung** (Smartphone) und **Darstellung/Spiellogik** (TV). Beide Geräte laden lediglich eine statische Webseite im jeweiligen Browser.

```text
+-----------------------------------+          +-----------------------------------+
|  Smartphone (play.html)           |          |  TV-Browser (tv.html)             |
|-----------------------------------|          |-----------------------------------|
|  - Kamera-Zugriff (getUserMedia)  |          |  - Erzeugt Raum-ID & QR-Code      |
|  - Motion-Detection (Frame-Diff)  |          |  - 2D-Canvas Game-Loop            |
|  - Setup & Kalibrierung           |          |  - Physik, Hindernisse & Score    |
|  - Wake Lock (Display aktiv)      |          |  - Tastatur-Fallback (Space)      |
+-----------------+-----------------+          +-----------------+-----------------+
                  |                                              ^
                  |   1. Signaling (einmalig, PeerJS-Cloud)      |
                  +---------------------->+----------------------+
                                          |
                  2. Direktverbindung (WebRTC DataChannel, LAN)
                  +--------------------------------------------->+
                      Event: { "type": "JUMP" }
```

### Verbindungsaufbau (Pairing)

1. **TV öffnen:** `tv.html` generiert eine zufällige Raum-ID (z. B. `jr-A7K9`) und rendert einen QR-Code mit der Ziel-URL `.../play.html?room=jr-A7K9`.
2. **QR-Code scannen:** Das Smartphone öffnet den Link im mobilen Browser und liest den `room`-Parameter aus.
3. **WebRTC-Handshake:** Beide Peers verbinden sich über **PeerJS** (`peerjs@1.5.4`). Der Signaling-Server vermittelt nur den initialen Verbindungsaufbau.
4. **Steuerung starten:** Sobald der DataChannel steht, blendet der TV das QR-Overlay aus. Das Smartphone sendet unidirektionale Events (`{ type: "JUMP" }`) mit `reliable: false` für minimale Latenz.

---

## 3. Komponenten-Spezifikation

### 3.1 TV-Client (`tv.html`)

* **Externe Abhängigkeiten (CDN):**
  * `peerjs@1.5.4` (WebRTC Signaling & DataChannel)
  * `qrcode@1.5.4` (Clientseitige QR-Code-Generierung)
* **Spiellogik (Auto-Runner):**
  * Fester Boden (`groundY`), Spielerfigur mit einfacher Schwerkraft-Physik (`vy += 0.72`).
  * `triggerJump()`: Löst Sprung-Impuls (`vy = -14.5`) aus, sofern `player.onGround === true` und mindestens `180 ms` seit dem letzten Sprung vergangen sind.
  * Hindernisse spawnen in zufälligen Intervallen (`75–140` Frames) und bewegen sich mit konstanter Geschwindigkeit nach links.
  * **Kollision:** Setzt im Prototyp `score` auf `0` und leert aktive Hindernisse.
  * **Fallback:** Leertaste (`Space`) löst ebenfalls `triggerJump()` aus.
* **Spiele als Entitäten** (`js/games/`): Spielauswahl nach der Kopplung (mit Raum-Code). Jedes Spiel deklariert seine Bewegungen, Figur und Musik; pro Spielinstanz legt die Shell ein frisches Canvas an und darf asynchron laden.
* **„Tilda fliegt“** (`js/games/flight.js`): 3D mit three.js r170 (erst beim Start geladen). Arme ausbreiten (`ARMS_OUT`) und kippen (`STEER`, −1 … +1) lenken ein Flugzeug durch eine Welt aus Abschnitten mit garantiert freiem Korridor; Bäume, Häuser und Brückenpfeiler kosten Leben, Ringe geben +5. Spiellogik rein in `js/flight/`, Darstellung mit einem `InstancedMesh` je Objektart (ca. 20 Draw-Calls), HUD als HTML. Fallback: Pfeil links/rechts.

### 3.2 Smartphone-Controller (`play.html`)

* **Externe Abhängigkeiten (CDN):**
  * `peerjs@1.5.4`
* **System-APIs:**
  * `navigator.mediaDevices.getUserMedia`: Frontkamera (`facingMode: "user"`), Zielauflösung `640×480`, ohne Audio.
  * `navigator.wakeLock.request("screen")`: Verhindert automatisches Sperren des Bildschirms während des Spielens.
* **Benutzeroberfläche:**
  * Gespiegelte Live-Vorschau (`transform: scaleX(-1)`).
  * Visueller Aktivitätsbalken (Meter) als sofortiges Feedback.
  * Buttons: *Kamera & Kalibrierung starten* sowie *Test-Sprung senden* (zum isolierten Testen der WebRTC-Verbindung).

---

## 4. Motion-Detection-Algorithmus

Die ursprüngliche Frame-Differenz (Pixelzählung oben/unten) löste bei Armwedeln und Hintergrundbewegung aus und hing stark vom Aufbau ab. Sie wurde durch **Pose-Tracking** ersetzt; Details und Begründung: [docs/motion-detection-plan.md](docs/motion-detection-plan.md).

1. **Tracking** (`js/pose/tracker.js`): MediaPipe `PoseLandmarker` (Lite) auf dem Kamerabild, dynamisch vom CDN geladen.
2. **Messwerte** (`js/pose/features.js`): Hüft-/Schulterhöhe, auf Torso-Längen normiert, mit zeitbasierter Glättung. Stehhöhe wird ca. 1 s kalibriert und im Stand nachgeführt.
3. **Gesten** (`js/gestures/`): ein Detektor pro Bewegung mit Schnittstelle `update(features) → Event | null`. Sprung: Hüfte klar über der Stehhöhe, kurz zuvor schnell aufwärts, Schultern steigen mit; wieder scharf erst bei Landung.
4. **Übertragung:** Events `{ type, ... }` per DataChannel, auf dem TV über eine Handler-Tabelle ausgewertet.

---

## 5. Bekannte Einschränkungen & Risiken

| Bereich | Risiko / Einschränkung | Maßnahme / Workaround |
| :--- | :--- | :--- |
| **Netzwerk / WLAN** | WebRTC kann hinter restriktiven Firewalls oder Gäste-WLANs (Client-Isolation) fehlschlagen. | Für das Heimnetz in der Regel unproblematisch; langfristig ggf. optionaler TURN/WebSocket-Fallback. |
| **Licht & Hintergrund** | Frame-Differenz reagiert auf flackernde Lampen, Schatten oder Personen im Hintergrund. | Ausbau auf automatische Rausch-Kalibrierung oder Wechsel zu leichtgewichtigem Pose-Tracking. |
| **Fehltrigger durch Arme** | Starkes Armewedeln erhöht `topScore` und kann ungewollte Sprünge auslösen. | Smartphone hochkant mit ca. 2–3 m Abstand aufstellen, sodass der gesamte Körper sichtbar ist. |
| **Browser-Kompatibilität** | Ältere Smart-TV-Browser haben teils eingeschränkte WebRTC- oder Performance-Unterstützung. | Schlanke Canvas-Grafik ohne komplexe CSS-Effekte; kurze Domain/Lesezeichen zum einfachen Aufruf. |

---

## 6. Geplante Ausbaustufen (Roadmap)

1. **Auto-Kalibrierung (2 Sekunden):** Dynamische Messung von `baselineNoise` im Stand, angepasst an Raumlicht und Kamera-Abstand.
2. ~~**Ducken-Erkennung (`DUCK`)**~~ *(umgesetzt)*: Luft-Hindernisse im Spiel (hängender Balken, nur duckend passierbar) und `js/gestures/duck.js`. Ducken ist ein gehaltener Zustand (Schulterabsenkung mit Hysterese); das Handy wiederholt ihn als Heartbeat, der TV lässt ihn nach 600 ms ohne Auffrischung verfallen.
3. ~~**Zweites Spiel mit neuer Steuerung**~~ *(umgesetzt, Epic #7)*: „Tilda fliegt“ mit `ARMS_OUT` und `STEER`, eigener Musik „Himmelsflug“ und Soundeffekten (`js/audio/sfx.js`). Leistung gemessen (#6): Fire TV am Toshiba-TV schafft 60 FPS auch in der schweren Benchmark-Szene; Entscheidung für echtes 3D (Option B).
4. **Kinder-freundliche UX & Fairness:** Großzügige Hitboxen, Coyote-Time und ein klareres visuelles/akustisches Feedback beim Springen und Punktesammeln.
4. **Robustheit:** Automatisches Reconnect-Handling bei kurzzeitigem WLAN-Verlust oder App-Wechsel am Smartphone.