# tildihop

Backendfreies Browser-Jump'n'Run für Kinder: Das Spiel läuft auf dem Fernseher, ein Smartphone erkennt per Kamera echte Sprünge und schickt sie per WebRTC (PeerJS) an den TV. Hat das Gerät selbst eine Kamera (z. B. MacBook), geht es auch ohne Handy. Spezifikation: [idea.md](idea.md).

## Spielen

1. Am TV (oder Laptop am TV) `…/tv.html` öffnen.
2. Den angezeigten QR-Code mit dem Handy scannen (oder `…/play.html` öffnen und den 4-stelligen Code eingeben).
3. Am Handy **„Kamera starten“** tippen und Kamera erlauben.
4. Handy aufrecht (Hochformat) in 2–3 m Abstand aufstellen. Der **Fernseher** zeigt jetzt das Kamerabild mit einem Umriss: er passt sich der Größe an. Der Umriss ist grau (niemand erkannt), orange (Position falsch, der Text sagt, wohin) oder grün (gut). Nach 1,5 s in grüner Position (dabei wird die Stehhöhe kalibriert) folgt der **Bewegungstest** (jede Bewegung einmal), dann die **Spielauswahl**. `S` am TV überspringt die Einrichtung.

**Eigene Kamera (z. B. MacBook):** Findet `tv.html` eine Kamera am Gerät, ist auf dem Startbild **„Mit dieser Kamera spielen“** vorausgewählt; der QR-Code fürs Handy bleibt daneben. Die Kamera geht erst nach Klick/OK an, das Bild bleibt auf dem Gerät. Einrichtung und Bewegungstest sind dieselben wie mit dem Handy. Wechseln: in der Spielauswahl „Kamera ändern oder neu einrichten“ (`K`), oder einfach mit dem Handy verbinden, dann übernimmt es. `tv.html?camera=off` bietet nur das Handy an.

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
node tools/serve.mjs 8080   # ohne Browser-Cache; python3 -m http.server kann alte JS-Dateien liefern
```

- `http://localhost:8080/tv.html` im einen Tab, `http://localhost:8080/play.html?room=CODE` im anderen (localhost gilt als sicherer Kontext, die Laptop-Kamera funktioniert).
- Für echte Handys wird HTTPS benötigt → GitHub-Pages-Deployment nutzen.

## Spiele

Ein Spiel ist eine Entität (`js/games/`): Name, Beschreibung, verstandene Bewegungen (`gestures`), untergeordnete Ressourcen (`defaultCharacter`, `music`) und `create(canvas, env)`. Alle Spiele teilen das Bewegungs-Vokabular aus `js/gestures/types.js` (`JUMP`, `DUCK`, `ARMS_OUT`, `STEER`); ein Spiel ignoriert Bewegungen, die es nicht deklariert. Instanzen haben dieselbe Schnittstelle: `handleGesture(evt, source)`, `setPaused(bool)`, `destroy()`. Neues Spiel = Datei in `js/games/` + Eintrag in `js/games/index.js`; die Registry prüft Bewegungen, Figur und Musik.

**Tilda fliegt** (`js/games/flight.js`, 3D mit three.js r170, wird erst beim Start vom CDN geladen): Arme ausbreiten und kippen lenkt das Flugzeug stufenlos, am TV auch **Pfeil links/rechts** (oder A/D). Bäume, Häuser und Brückenpfeiler kosten ein Leben, Ringe geben +5. **Level** (#21): Jedes Level dauert 45 s, die Uhr oben in der Mitte zeigt die Restzeit. Läuft sie ab („Ziel!“), kommt am Horizont ein bunter Zielring in einem hindernisfreien Abschnitt; wer ihn passiert, hat das Level geschafft (+10 × Level, Durchflug +10 extra), dann startet das nächste mit voller Zeit. Je Level steigen Höchsttempo (+4 m/s, bis 46), Hindernisse je Abschnitt (+1) und Brücken-Anteil (Werte in `FLIGHT`, `js/config.js`). Die Musik steigert sich mit (`setIntensity` in `js/audio/music.js`, wirksam ab dem nächsten Takt): je Level +5 % Tempo (höchstens +30 %) und eine höhere Tonart; ab Level 2 Hi-Hats in Sechzehnteln und Snare, ab 3 ein Arpeggio, ab 4 treibender Achtel-Bass und Kick auf jedem Viertel, ab 5 ein Becken zu jedem Takt. Zwischen Zeitablauf und Zielring läuft ein anschwellender Trommelwirbel. `tv.html?level=3` startet direkt in Level 3. Nach 3 Crashs kommt der Ergebnisbildschirm mit Rekord (`localStorage`); **Enter** oder erneutes Arme-Ausbreiten startet neu. Spiellogik rein in `js/flight/` (`world.js`, `collision.js`, `state.js`), Darstellung in `js/flight/scene.js` (ein `InstancedMesh` je Objektart, ca. 20 Draw-Calls), HUD als HTML-Overlay in `js/flight/hud.js`. `tv.html?debug=1` zeigt FPS, Draw-Calls, Partikel und die Qualitätsstufe.

**Grafik** (#16, Vergleichsbilder in `docs/images/flight-gfx/`): Low-Poly-Stil mit Vertex-Farben und kantiger Schattierung, Kantenglättung und filmischem Tone Mapping, Himmel mit Farbverlauf und Sonne, Hügel außerhalb der Flugbahn (`js/flight/decor.js`), Wolken, Windräder, Vogelschwärme, weiche Blob-Schatten und Partikel (Ring-Funkeln, Crash-Rauch, Kondensstreifen; `js/flight/particles.js`). Die Kamera wackelt beim Crash, der Bildwinkel wächst mit dem Tempo. **Tiere** (#20, `js/flight/animals.js`): Kuh- und Pferdeherden auf den Wiesen, Hühner und Hunde (gern bei Häusern), Katzen auf Dachfirsten; etwa die Hälfte bewegt sich (hin und her laufen, picken, Kreise rennen, am First spazieren). Platzierung fest aus Seed und Abschnitt, nie in Hindernissen; Tiere sind Deko, keine Hindernisse. Geometrien entstehen aus Primitiven (`js/flight/models.js`), jede Objektart bleibt ein `InstancedMesh` (ca. 35 Draw-Calls), kein Post-Processing. Qualitätsstufen: `?quality=low` (ohne Kantenglättung, Wolken, Vögel und Kondensstreifen), `?aa=0` (nur ohne Kantenglättung), `?quality=high` erzwingt die hohe Stufe. Automatisch: Liegt die Bildrate nach dem Start 4 s lang unter 45 FPS, schaltet das Spiel die Effekte ab und startet beim nächsten Mal mit `quality=low` (gemerkt in `localStorage`). `?seed=123` erzeugt immer dieselbe Welt; `node tools/flight-shot.mjs <ordner> [seed]` nimmt damit Vergleichsbilder auf. Figur „Tilda im Flugzeug“ aus Primitiven (`js/characters/tilda-plane.js`, Vorschau der Posen: `docs/figures/tilda-plane.html`), Musik „Himmelsflug“ und Soundeffekte für Ring, Crash, Zeitablauf, Level geschafft und Spielende (`js/audio/sfx.js`).

Ablauf am TV: QR-Code scannen → **Einrichtung** (Kamerabild vom Handy per WebRTC-Medienanruf, Umriss, Positionsbewertung aus `js/pose/position.js`) → **Spielauswahl** (zeigt den Raum-Code) (◀ ▶ und OK, oder Klick) → Spiel. Zurück (bzw. `Esc`) führt zur Auswahl. Reißt die Verbindung zum Handy ab, pausieren Spiel und Musik.

## Prototyp „Bunte Wiese“ (Spike #19)

**Spiel:** In der Spielauswahl (`tv.html`) als „Bunte Wiese“ (`js/games/run.js`, Regeln ohne Grafik in `js/run/state.js`). Das Handy schickt `JUMP`, `DUCK`, `LANE` (Seitschritt) und `MOVE` (stufenlos); Tasten: ▲ ▼ ◀ ▶ (◀ ▶ gedrückt halten = zur Seite stehen). Jedes geschaffte Hindernis gibt einen Stern, Treffer beenden das Spiel nicht („Hoppla!“). Wie früh oder spät eine Bewegung noch zählt, steht in `RUN`: Ein Sprung zählt ab 1,5 s vor dem Hindernis (Pfeil wird grün, kurz danach „Spring!“); wer noch nicht gesprungen ist, erlebt die letzten Meter in Zeitlupe, das gleicht die Verzögerung von Kamera und Funk aus. Verpasste Sprünge melden „Zu früh!“, „Zu spät!“ oder „Kein Sprung!“ (nichts erkannt). Freie Zeit zwischen Hindernissen: `ABSTAND` in `level.js` (Level 1: 3 s, Level 2: 2,6 s).

**Level 2 „Der Krabbenkönig“** (`run2`) ist gesperrt, bis Level 1 einmal bis ins Ziel gespielt wurde (gemerkt in `localStorage`, `tildihop.run.level`); nach dem Ziel führt ein Sprung oder OK direkt weiter. **Alle Hindernisse müssen geschafft werden:** Nach einem Treffer folgt eine kurze Pause, dann beginnt das Level von vorn (Regel `alleNoetig` in `REGELN` des Levels, `level.js`; Dauer `pause` in `RUN`). Neu: Stachelpendel, Bienenschwarm und der Endgegner (`docs/spikes/wiese/krabbenkoenig.js`). Browser-Test: `node tools/wiese-smoke.mjs --level 2`. Läuft es dauerhaft unter ca. 49 FPS, senkt das Spiel die innere Auflösung. Browser-Test mit echter Verbindung Handy → TV: `node tools/wiese-smoke.mjs`.

**Level 3 „Der Wolkendrache“** (`run3`) dauert 90 Sekunden (`DAUER` je Level in `level.js`) und öffnet sich nach Level 2. Neu: **Hinlegen** (Bewegung `LIE`) bei Kriechtunnel, Donnerwalze und Tiefflug, dazu Geysir und Schnappblume (`docs/spikes/wiese/hindernisse3.js`) und der Endgegner (`docs/spikes/wiese/drache.js`). Vor dem Hinlegen läuft das Spiel langsamer, bis das Kind liegt; Ducken reicht dort nicht. Auch hier müssen alle Hindernisse geschafft werden: Ein Treffer vor Sekunde 58 führt ganz an den Anfang, ein Treffer danach zum Speicherpunkt vor dem Drachen (`speicher` in `REGELN`). Tastatur: ▼ kurz = ducken, gehalten = hinlegen. Browser-Test: `node tools/wiese-smoke.mjs --level 3` (etwa 3 min).

**Vorschau ohne Steuerung:** `docs/spikes/wiese/index.html`: selbstlaufende Level von je 60 Sekunden (`?level=2` für Level 2; Vorbild: runder, plastischer Look) mit 14 bzw. 15 Hindernissen zum Springen, Ducken und Ausweichen nach links und rechts. Zielgerät ist ein Rechner der Klasse Apple M4, nicht der Fire TV. Start mit OK/Enter oder Klick. Parameter: `?auto=1` (ohne Eingabe, ohne Ton), `?t=12.5` (Standbild), `?debug=1` (FPS), `?res=1280`, `?ao=0`, `?bloom=0`. Alles ist eine Funktion der Zeit; Hindernisse, Schauplätze und Mindestabstand als Tabelle in `level.js`, Figuren in `akteure.js`, Landschaft in `welt.js`, Strecke in `strecke.js`. Modelle: CC0 von Quaternius, siehe `docs/spikes/wiese/assets/QUELLEN.md`. Bilder, Video und Messung: `node tools/wiese-shot.mjs <ordner> 4,12.6 | --video | --messen`.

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

Das Handy erkennt den Körper per **MediaPipe Pose** (Modell wird beim ersten Start vom CDN geladen, danach gecacht). Aus den Landmarken werden körperrelative Messwerte berechnet (`js/pose/features.js`, Einheit: Torso-Längen, also abstandsunabhängig). Erkannt werden **Springen** (rote Boden-Hindernisse), **Ducken** (Hocke oder Bücken, für Vögel, Flugzeuge und Gewitterwolken), **Arme ausbreiten** (`ARMS_OUT`, Handgelenke oder ersatzweise Ellbogen seitlich auf Schulterhöhe) und **Kippen** (`STEER`, stufenlos −1 … +1, + = das Kind kippt zu seiner rechten Seite; nur bei ausgebreiteten Armen, sonst 0). Pro Bewegung gibt es einen Detektor in `js/gestures/`; neue Bewegungen (Ducken, Armgesten, Laufen) kommen als weitere Datei dazu. **Hinlegen** (`LIE`, `js/gestures/lie.js`) zählt nur flach am Boden, quer zur Kamera; verschwindet der Körper aus tiefer Haltung, gilt er als liegend, und nach dem Aufstehen wird der neue Platz zur Mitte. **Seitschritt** (`LANE`, −1/0/+1) wechselt die Seite. **Stufenlose Bewegung** (`MOVE`, `x` −1 … +1, `y` 0 … 1, `js/gestures/move.js`) lässt die Kamera im Lauf-Spiel dem Körper sofort folgen, ohne auf `LANE`/`DUCK` zu warten. Ein Sprung wird schon am Schwung beim Abheben erkannt (`earlyVel`), auch nach dem Schwungholen in der Hocke. Die Events (`{ type: 'JUMP' }`, `{ type: 'DUCK', active }`, `{ type: 'ARMS_OUT', active }`, `{ type: 'STEER', value }`) gehen per WebRTC an den TV, wo `EVENT_HANDLERS` in `js/tv.js` sie auf Spielaktionen abbildet.

Die Stehhöhe wird während der Einrichtung am TV kalibriert (ruhig im grünen Umriss stehen). Der Umriss passt sich Größe, Breite und Platz der Person an (`createOutline` in `js/pose/position.js`); zu sehen sein müssen Kopf und Beine mindestens bis zu den Knien. Danach folgt ein **Bewegungstest** (`js/pose/practice.js`): Springen, Ducken, Schritt links/rechts, Arme ausbreiten, Kippen und Hinlegen werden je einmal gemacht, der Umriss macht sie vor, der TV meldet erkannt (✓), „Fast!“, falsche Bewegung oder nicht erkannt (✗, am Ende eine zweite Runde). Wer kleinere Bewegungen macht, bekommt automatisch niedrigere Schwellen. OK überspringt eine Bewegung, OK lange die ganze Einrichtung. Für eine andere Person am Handy „Neu einrichten“ tippen. Schwellen in `SETUP` und `PRACTICE` (`js/config.js`), Test mit simulierter Person: `node tools/practice-smoke.mjs`.

**Aufbau:** `js/pose/controller.js` (Detektoren, Einrichtung) nutzen Handy (`js/play.js`) und eigene Kamera (`js/local-camera.js`) gemeinsam. Mit eigener Kamera rechnet MediaPipe in einem Worker (`js/pose/worker.js`), damit das Spiel flüssig bleibt; klappt das nicht, übernimmt der Hauptthread (`?pose=main` erzwingt ihn). Browser-Test: `node tools/camera-smoke.mjs`.

## Debug & Tuning (play.html)

| Parameter | Bedeutung | Standard |
| :--- | :--- | :--- |
| `debug=1` | zeigt Messwerte, FPS und Skelett über der Vorschau | aus |
| `lift=0.15` | Hüfte muss so viele Torso-Längen über die Stehhöhe steigen | `0.15` |
| `vel=1.5` | nötige Aufwärtsgeschwindigkeit (Torso-Längen/s) | `1.5` |
| `duck=0.35` | Schulterabsenkung (Torso-Längen), ab der geduckt gilt | `0.35` |
| `lie=1.8` | Hinlegen: so weit (Torso-Längen) müssen die Schultern unter die Stehhöhe | `1.8` |
| `arms=0.6` | so weit (Torso-Längen) müssen beide Arme seitlich außerhalb der Schultern liegen (Arme ausbreiten) | `0.6` |
| `tiltmax=30` | Neigung in Grad, ab der voll gelenkt wird (Kippen) | `30` |
| `tiltdead=5` | Totzone der Neigung in Grad (darunter geradeaus) | `5` |
| `lane=0.55` | Seitschritt (Spike #19): so weit (Torso-Längen) muss die Hüfte zur Seite, damit die Spur wechselt | `0.55` |

Mit eigener Kamera gelten die Schwellen (alle außer `debug`) genauso an `tv.html`.

Beispiel: `play.html?room=A7K9&debug=1&lift=0.15`

Tests der Erkennungslogik: `npm test` (nutzt `node --test`, keine Abhängigkeiten).

Ende-zu-Ende-Test der Einrichtung (TV und Handy-Seite im selben Chrome, Fake-Kamera): `node tools/setup-smoke.mjs`.

Browser-Test der TV-Seite (Chrome headless, braucht Netz für three.js/PeerJS): `node tools/tv-smoke.mjs [--runs 10] [--full] [--shots DIR]` startet „Tilda fliegt“ mehrfach, lenkt per Tastatur, prüft Draw-Calls, Konsolenfehler und Speicher und startet zum Vergleich das Jump'n'Run. `--full` spielt bis zum Ergebnisbildschirm.

## TV-Leistung messen

Am TV `docs/spikes/3d-benchmark.html` öffnen (läuft ca. 30 s ohne Eingabe) und danach `tv.html?debug=1` mit „Tilda fliegt“ spielen: unten links stehen FPS und Draw-Calls. Werte in Ticket #6 eintragen. Ziel: ≥ 30 FPS im Schnitt, ≥ 55 FPS ist flüssig. Stellschrauben bei zu wenig FPS: `FLIGHT_VIEW.fogFar` und `FLIGHT.aheadChunks` (Sichtweite), `FLIGHT.obstaclesMax`, interne Auflösung `FLIGHT_VIEW.width/height` (`js/config.js`).

## Deployment

Push auf `main` deployt per GitHub Action (`.github/workflows/pages.yml`). Einmalig in den Repo-Einstellungen unter *Settings → Pages → Source* „GitHub Actions“ auswählen.
