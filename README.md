# tildihop

Backendfreies Browser-Jump'n'Run für Kinder: Das Spiel läuft auf dem Fernseher, ein Smartphone erkennt per Kamera echte Sprünge und schickt sie per WebRTC (PeerJS) an den TV. Spezifikation: [idea.md](idea.md).

## Spielen

1. Am TV (oder Laptop am TV) `…/tv.html` öffnen.
2. Den angezeigten QR-Code mit dem Handy scannen (oder `…/play.html` öffnen und den 4-stelligen Code eingeben).
3. Am Handy **„Kamera starten“** tippen und Kamera erlauben.
4. Handy aufrecht (Hochformat) in 2–3 m Abstand aufstellen. Der **Fernseher** zeigt jetzt das Kamerabild mit einem Umriss: so hinstellen, dass man hineinpasst. Der Umriss ist grau (niemand erkannt), orange (Position falsch, der Text sagt, wohin) oder grün (gut). Nach 1,5 s in grüner Position (dabei wird die Stehhöhe kalibriert) geht es zur **Spielauswahl**. `S` am TV überspringt die Einrichtung.

Ohne Handy lässt sich alles mit der **Fernbedienung** (oder Tastatur) bedienen:

| Fernbedienung | Tastatur | Wirkung |
| :--- | :--- | :--- |
| OK | Enter | Kopplungsbild: ohne Handy weiter · Auswahl: Spiel starten · Ergebnis: nochmal |
| OK lange drücken (≥ 0,8 s) | S | Einrichtung überspringen |
| ▲ | Pfeil hoch, Leertaste, W | Springen |
| ▼ (halten) | Pfeil runter, S | Ducken |
| ◀ ▶ | Pfeile, A/D | Auswahl wechseln, Lenken |
| Zurück | Esc, Rücktaste | zur Spielauswahl (verlässt die Seite nicht) |
| ⏯ oder Menü | M | Ton an/aus |

Die Zuordnung steht zentral in `js/input/keys.js` (erkennt `code`, `key` und `keyCode`, weil TV-Browser sie unterschiedlich liefern). Welche Werte eine Fernbedienung tatsächlich sendet, zeigt `docs/spikes/fernbedienung.html`. „Test-Sprung senden“ am Handy prüft die Verbindung ohne Kamera.

## Lokal testen

```sh
python3 -m http.server 8000
```

- `http://localhost:8000/tv.html` im einen Tab, `http://localhost:8000/play.html?room=CODE` im anderen (localhost gilt als sicherer Kontext, die Laptop-Kamera funktioniert).
- Für echte Handys wird HTTPS benötigt → GitHub-Pages-Deployment nutzen.

## Spiele

Ein Spiel ist eine Entität (`js/games/`): Name, Beschreibung, verstandene Bewegungen (`gestures`), untergeordnete Ressourcen (`defaultCharacter`, `music`) und `create(canvas, env)`. Alle Spiele teilen das Bewegungs-Vokabular aus `js/gestures/types.js` (`JUMP`, `DUCK`, `ARMS_OUT`, `STEER`); ein Spiel ignoriert Bewegungen, die es nicht deklariert. Instanzen haben dieselbe Schnittstelle: `handleGesture(evt, source)`, `setPaused(bool)`, `destroy()`. Neues Spiel = Datei in `js/games/` + Eintrag in `js/games/index.js`; die Registry prüft Bewegungen, Figur und Musik.

**Tilda fliegt** (`js/games/flight.js`, 3D mit three.js r170, wird erst beim Start vom CDN geladen): Arme ausbreiten und kippen lenkt das Flugzeug stufenlos, am TV auch **Pfeil links/rechts** (oder A/D). Bäume, Häuser und Brückenpfeiler kosten ein Leben, Ringe geben +5. **Level** (#21): Jedes Level dauert 45 s, die Uhr oben in der Mitte zeigt die Restzeit. Läuft sie ab („Ziel!“), kommt am Horizont ein bunter Zielring in einem hindernisfreien Abschnitt; wer ihn passiert, hat das Level geschafft (+10 × Level, Durchflug +10 extra), dann startet das nächste mit voller Zeit. Je Level steigen Höchsttempo (+4 m/s, bis 46), Hindernisse je Abschnitt (+1) und Brücken-Anteil (Werte in `FLIGHT`, `js/config.js`). Die Musik steigert sich mit (`setIntensity` in `js/audio/music.js`, wirksam ab dem nächsten Takt): je Level +5 % Tempo (höchstens +30 %) und eine höhere Tonart; ab Level 2 Hi-Hats in Sechzehnteln und Snare, ab 3 ein Arpeggio, ab 4 treibender Achtel-Bass und Kick auf jedem Viertel, ab 5 ein Becken zu jedem Takt. Zwischen Zeitablauf und Zielring läuft ein anschwellender Trommelwirbel. `tv.html?level=3` startet direkt in Level 3. Nach 3 Crashs kommt der Ergebnisbildschirm mit Rekord (`localStorage`); **Enter** oder erneutes Arme-Ausbreiten startet neu. Spiellogik rein in `js/flight/` (`world.js`, `collision.js`, `state.js`), Darstellung in `js/flight/scene.js` (ein `InstancedMesh` je Objektart, ca. 20 Draw-Calls), HUD als HTML-Overlay in `js/flight/hud.js`. `tv.html?debug=1` zeigt FPS, Draw-Calls, Partikel und die Qualitätsstufe.

**Grafik** (#16, Vergleichsbilder in `docs/images/flight-gfx/`): Low-Poly-Stil mit Vertex-Farben und kantiger Schattierung, Kantenglättung und filmischem Tone Mapping, Himmel mit Farbverlauf und Sonne, Hügel außerhalb der Flugbahn (`js/flight/decor.js`), Wolken, Windräder, Vogelschwärme, weiche Blob-Schatten und Partikel (Ring-Funkeln, Crash-Rauch, Kondensstreifen; `js/flight/particles.js`). Die Kamera wackelt beim Crash, der Bildwinkel wächst mit dem Tempo. **Tiere** (#20, `js/flight/animals.js`): Kuh- und Pferdeherden auf den Wiesen, Hühner und Hunde (gern bei Häusern), Katzen auf Dachfirsten; etwa die Hälfte bewegt sich (hin und her laufen, picken, Kreise rennen, am First spazieren). Platzierung fest aus Seed und Abschnitt, nie in Hindernissen; Tiere sind Deko, keine Hindernisse. Geometrien entstehen aus Primitiven (`js/flight/models.js`), jede Objektart bleibt ein `InstancedMesh` (ca. 35 Draw-Calls), kein Post-Processing. Qualitätsstufen: `?quality=low` (ohne Kantenglättung, Wolken, Vögel und Kondensstreifen), `?aa=0` (nur ohne Kantenglättung), `?quality=high` erzwingt die hohe Stufe. Automatisch: Liegt die Bildrate nach dem Start 4 s lang unter 45 FPS, schaltet das Spiel die Effekte ab und startet beim nächsten Mal mit `quality=low` (gemerkt in `localStorage`). `?seed=123` erzeugt immer dieselbe Welt; `node tools/flight-shot.mjs <ordner> [seed]` nimmt damit Vergleichsbilder auf. Figur „Tilda im Flugzeug“ aus Primitiven (`js/characters/tilda-plane.js`, Vorschau der Posen: `docs/figures/tilda-plane.html`), Musik „Himmelsflug“ und Soundeffekte für Ring, Crash, Zeitablauf, Level geschafft und Spielende (`js/audio/sfx.js`).

Ablauf am TV: QR-Code scannen → **Einrichtung** (Kamerabild vom Handy per WebRTC-Medienanruf, Umriss, Positionsbewertung aus `js/pose/position.js`) → **Spielauswahl** (zeigt den Raum-Code) (◀ ▶ und OK, oder Klick) → Spiel. Zurück (bzw. `Esc`) führt zur Auswahl. Reißt die Verbindung zum Handy ab, pausieren Spiel und Musik.

## Musik

Die Spielmusik wird live per WebAudio synthetisiert (`js/audio/`, Stücke als Daten in `tracks.js`, keine Audiodateien): „Abenteuer“ fürs Jump'n'Run, „Himmelsflug“ für Tilda fliegt (mit Flächen-Akkorden, Feld `pad`). Soundeffekte (`sfx.js`) teilen den AudioContext der Musik. Sie startet erst mit dem Spielstart (der Klick bzw. Enter in der Spielauswahl erfüllt die Autoplay-Regeln der Browser) und läuft in Schleife. `M` schaltet den Ton an/aus.

## Hindernisse

`js/obstacles.js` enthält alle Hindernis-Arten. **Springen** (am Boden): Block, Stein, Kaktus, Abgrund, Baumstamm, Fass, Igel, Schneemann. **Ducken** (nicht überspringbar): Vogelschwarm, Flugzeug, Gewitterwolke, Fledermäuse, Zeppelin, UFO, Bienenschwarm, Rakete. Vogelschwarm und Flugzeug fliegen etwas schneller als die Welt. Weil die Bewegungserkennung Latenz hat, verzeihen Boden-Hindernisse mehr (`jumpForgivenessX/Y` in `js/config.js`), und über ihnen erscheint rechtzeitig „Spring!“. Neue Art = Eintrag in `KINDS`; `npm test` simuliert Sprünge und prüft, dass Springen-Hindernisse in allen Maßen überspringbar und Ducken-Hindernisse nur geduckt passierbar sind.

## Level (Jump'n'Run)

Nach 8 überstandenen Hindernissen beginnt das nächste Level (`js/levels.js`): Das Tempo steigt (bis 9,5), die Abstände werden kürzer, und jedes normale Level schaltet ein neues Hindernis zum Springen und eins zum Ducken frei (ab Level 9 sind alle 8 je Typ da). Ein Treffer kostet 2 Schritte Fortschritt und die Punkte dieses Levels, das Level bleibt. Fanfare und eine schnellere, vollere Musik zeigen den Aufstieg.

Jedes 5. Level ist ein **Endgegner** (`js/bosses.js`) mit eigener Figur, eigenen Geschossen und eigenem Stück: Troll Rumpel (5), Drache Funki (10), Robo Klonk (15), Krake Blubba (20), Geist Huhu (25), danach von vorn. Er ist besiegt, wenn 8 seiner Angriffe überstanden sind.

## Spielfiguren

Figuren haben eine Darstellung `render: '2d' | '3d'`. 3D-Figuren (für Tilda fliegt) liefern `build(THREE) → Group` und die Posen `fly`, `crash`, `celebrate` (`POSES_3D`), aufgerufen über `animateCharacter()`.

Standardfigur ist **Tilda** (`GAME.defaultCharacter` in `js/config.js`). Figuren liegen in `js/characters/` und werden in `js/characters/index.js` registriert. Jede Figur zeichnet sich selbst für alle Bewegungen aus `POSES` (aktuell `run`, `jump`, `duck`); fehlt eine, wirft die Registry einen Fehler und `npm test` schlägt fehl. Wird eine neue Bewegung ins Spiel aufgenommen, kommt sie in `POSES`, und jede Figur muss sie dann implementieren. Eine Figur-Auswahl im Spiel gibt es noch nicht (`listCharacters()` und `createGame(canvas, { character })` sind dafür vorbereitet).

## Bewegungserkennung

Das Handy erkennt den Körper per **MediaPipe Pose** (Modell wird beim ersten Start vom CDN geladen, danach gecacht). Aus den Landmarken werden körperrelative Messwerte berechnet (`js/pose/features.js`, Einheit: Torso-Längen, also abstandsunabhängig). Erkannt werden **Springen** (rote Boden-Hindernisse), **Ducken** (Hocke oder Bücken, für Vögel, Flugzeuge und Gewitterwolken), **Arme ausbreiten** (`ARMS_OUT`, Handgelenke oder ersatzweise Ellbogen seitlich auf Schulterhöhe) und **Kippen** (`STEER`, stufenlos −1 … +1, + = das Kind kippt zu seiner rechten Seite; nur bei ausgebreiteten Armen, sonst 0). Pro Bewegung gibt es einen Detektor in `js/gestures/`; neue Bewegungen (Ducken, Armgesten, Laufen) kommen als weitere Datei dazu. Die Events (`{ type: 'JUMP' }`, `{ type: 'DUCK', active }`, `{ type: 'ARMS_OUT', active }`, `{ type: 'STEER', value }`) gehen per WebRTC an den TV, wo `EVENT_HANDLERS` in `js/tv.js` sie auf Spielaktionen abbildet.

Die Stehhöhe wird während der Einrichtung am TV kalibriert (ruhig im grünen Umriss stehen). Für die Einrichtung muss der ganze Körper von Kopf bis Fuß zu sehen sein; Schwellen in `SETUP` (`js/config.js`).

## Debug & Tuning (play.html)

| Parameter | Bedeutung | Standard |
| :--- | :--- | :--- |
| `debug=1` | zeigt Messwerte, FPS und Skelett über der Vorschau | aus |
| `lift=0.15` | Hüfte muss so viele Torso-Längen über die Stehhöhe steigen | `0.15` |
| `vel=1.5` | nötige Aufwärtsgeschwindigkeit (Torso-Längen/s) | `1.5` |
| `duck=0.35` | Schulterabsenkung (Torso-Längen), ab der geduckt gilt | `0.35` |
| `arms=0.6` | so weit (Torso-Längen) müssen beide Arme seitlich außerhalb der Schultern liegen (Arme ausbreiten) | `0.6` |
| `tiltmax=30` | Neigung in Grad, ab der voll gelenkt wird (Kippen) | `30` |
| `tiltdead=5` | Totzone der Neigung in Grad (darunter geradeaus) | `5` |

Beispiel: `play.html?room=A7K9&debug=1&lift=0.15`

Tests der Erkennungslogik: `npm test` (nutzt `node --test`, keine Abhängigkeiten).

Ende-zu-Ende-Test der Einrichtung (TV und Handy-Seite im selben Chrome, Fake-Kamera): `node tools/setup-smoke.mjs`.

Browser-Test der TV-Seite (Chrome headless, braucht Netz für three.js/PeerJS): `node tools/tv-smoke.mjs [--runs 10] [--full] [--shots DIR]` startet „Tilda fliegt“ mehrfach, lenkt per Tastatur, prüft Draw-Calls, Konsolenfehler und Speicher und startet zum Vergleich das Jump'n'Run. `--full` spielt bis zum Ergebnisbildschirm.

## TV-Leistung messen

Am TV `docs/spikes/3d-benchmark.html` öffnen (läuft ca. 30 s ohne Eingabe) und danach `tv.html?debug=1` mit „Tilda fliegt“ spielen: unten links stehen FPS und Draw-Calls. Werte in Ticket #6 eintragen. Ziel: ≥ 30 FPS im Schnitt, ≥ 55 FPS ist flüssig. Stellschrauben bei zu wenig FPS: `FLIGHT_VIEW.fogFar` und `FLIGHT.aheadChunks` (Sichtweite), `FLIGHT.obstaclesMax`, interne Auflösung `FLIGHT_VIEW.width/height` (`js/config.js`).

## Deployment

Push auf `main` deployt per GitHub Action (`.github/workflows/pages.yml`). Einmalig in den Repo-Einstellungen unter *Settings → Pages → Source* „GitHub Actions“ auswählen.
