# Spike #5: Spiele in 3D

**Frage:** Wie können Spiele in 3D umgesetzt werden? Reicht die Leistung von Smart-TV-Browsern, und wie ändern sich die Ladezeiten?
**Entscheidungskriterium:** Kann ein weiteres Spiel mit 3D-Spielwelt angelegt werden?
**Ergebnis:** **positiv.** Technisch machbar, und auf dem ersten Ziel-TV flüssig (60 FPS auch in der schweren Szene, siehe [Messung auf dem Ziel-TV](#messung-auf-dem-ziel-tv)). Entscheidung in #6: **Option B (echtes 3D)**, umgesetzt mit „Tilda fliegt“.

## Was nötig ist

3D im Browser heißt WebGL. Von Hand ist das aufwendig, praktisch bräuchte man eine Bibliothek. Verglichen (jsDelivr, Download-Größe der minifizierten Datei):

| Option | roh | gzip | brotli | Bewertung |
| :--- | ---: | ---: | ---: | :--- |
| **three.js r170** (`three.module.min.js`) | 692 KB | 172 KB | 139 KB | Verbreitetster Standard, ES-Modul, braucht WebGL2, viele Beispiele. **Empfehlung.** |
| PlayCanvas 2.4 | 1,6 MB | 423 KB | 340 KB | Auf Spiele ausgelegt, aber größer und stärker an den Editor gebunden. |
| Babylon.js 7.40 | 6,3 MB | 1,3 MB | 939 KB | Sehr mächtig, für diesen Zweck viel zu groß für Smart-TVs. |
| Reines WebGL | 0 | 0 | 0 | Kleinster Download, aber Shader, Matrizen und Material-System selbst bauen: unverhältnismäßig. |
| CSS 3D / 2.5D auf Canvas | 0 | 0 | 0 | Taugt für Parallax-Optik, ist aber keine echte 3D-Welt. |

Zum Vergleich: der gesamte TV-seitige Code des heutigen 2D-Spiels ist ca. 42 KB groß (unkomprimiert). three.js ist also rund 16-mal so groß, aber mit ca. 140–170 KB komprimiert für einmaliges Laden vertretbar. Es wird nur geladen, wenn ein 3D-Spiel gewählt wird (dynamischer `import()`), die Spielauswahl bleibt schnell.

## Was in diesem Repo schon passt

- **Spiel als Entität** (`js/games/`): `create(canvas, env)` liefert `handleGesture`, `setPaused`, `destroy`. Ein 3D-Spiel ist ein weiterer Eintrag; Bewegungen, Musik, Auswahlmenü und Pause gelten unverändert.
- **Spiellogik ist 2D-Geometrie** (`collision.js`, Hindernis-Maße, Physik). Ein „2,5D"-Runner kann sie unverändert nutzen und nur das Rendern durch eine 3D-Szene mit Perspektivkamera ersetzen. Das ist der günstigste erste Schritt.

## Was dafür geändert werden muss

1. **Canvas pro Spielinstanz.** `tv.js` gibt jedem Spiel dasselbe `<canvas id="game">`. Ein Canvas, auf dem einmal `getContext('2d')` aufgerufen wurde, liefert danach **kein WebGL mehr** (im Test: `getContext('webgl')` ergibt `null`). Die Shell muss pro Spiel ein frisches Canvas anlegen.
2. **Figuren und Hindernisse sind 2D-gezeichnet** (`poses`/`draw` mit Canvas-2D). Für 3D braucht es eine eigene Figuren-Schnittstelle (Posen als Animation von Körperteilen einer `THREE.Group`). Die Figuren-Registry bekommt ein Feld `render: '2d' | '3d'`. Zuerst aus Primitiven (Kapsel, Kugel, Quader) bauen, keine Modell-Dateien (keine Ladezeit, keine Lizenzfragen). glTF-Modelle wären ein späterer Schritt.
3. **Hindernisse:** je Art zusätzlich eine 3D-Darstellung (gleiche Hitbox-Daten wie heute).
4. **Laden:** three.js mit fester Version, dynamisch geladen, Ladeanzeige in der Spielauswahl. Ob die Datei vom CDN oder aus dem Repo (eingecheckt) kommt, ist eine Entscheidung (siehe Ticket); aus dem Repo ist unabhängig vom CDN und gleichzeitig Pages-konform.
5. **Auflösung begrenzen** (z. B. 1280×720 intern, per CSS skaliert), kein Antialiasing, kein Schattenwurf, wenige Draw-Calls (Geometrien zusammenfassen). Das ist die übliche Maßnahme für schwache Geräte.

## Ziel-Browser: was die Recherche ergab

- **Samsung Tizen:** Chromium M47 (2017), M63 (2019), M108 (2024), M120 (2025); WebGL (Canvas 3D) ist laut Samsung unterstützt. ([Samsung Web Engine Specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html))
- **LG webOS:** Chromium 68 (2020), 79 (2021), 87 (2022), 108 (2024), 120 (2025). ([LG Web API and Web Engine](https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine))
- **Amazon Silk (Fire TV):** Amazon dokumentiert WebGL-Unterstützung in Silk; ältere Stick-Generationen sind schwach. Es fand sich **kein** Benchmark für three.js auf Fire TV. ([Silk: HTML5 API support](https://docs.aws.amazon.com/silk/latest/developerguide/html.html))
- **Chromecast mit Google TV:** keine belastbaren Messwerte gefunden.
- three.js ab r163 benötigt **WebGL2** (ab Chromium 56 vorhanden) und nutzt u. a. private Klassenfelder (Chromium 74). Laufzeit-Untergrenze für three.js ist damit grob Chromium 74–90.

## Messungen in dieser Umgebung (Desktop, Chrome Headless mit Software-Renderer)

- Kaltstart-Import von three.js über CDN: 939 ms bei einem Lauf, danach 3–4 ms aus dem Cache (schneller Dev-Rechner, schnelle Leitung; auf einem TV ist mit Faktor 3–10 zu rechnen).
- Aufbau von Renderer und Szene (26 Draw-Calls, ca. 1000 Dreiecke): 85–203 ms auf CPU-Software-Rendering.
- **Bildraten ließen sich hier nicht aussagekräftig messen** (Headless-Chrome begrenzt `requestAnimationFrame`, Software-Renderer ist mit TV-GPUs nicht vergleichbar). Die Zahlen oben sind deshalb **kein** Leistungsnachweis für TVs.

## Messung auf dem Ziel-TV

Dafür liegt eine Seite bereit, die auf dem TV geöffnet wird und ohne Eingabe läuft: [`docs/spikes/3d-benchmark.html`](3d-benchmark.html) (nach dem Deployment unter `…/docs/spikes/3d-benchmark.html`). Sie misst Ladezeit von three.js, zeigt WebGL-Version und GPU und rendert drei Szenen (26, 102 und 282 Objekte) je 8 Sekunden. Ausgegeben werden durchschnittliche FPS, 95-%-Frame-Zeit und die Anzahl langsamer Frames.

Bewertung: **≥ 30 FPS im Schnitt bei der leichten Szene** ist die Untergrenze, ≥ 55 FPS ist flüssig. Wird sie auf einem Zielgerät verfehlt, bleibt dort das 2D-Spiel (die Spielauswahl kann Spiele pro Gerätefähigkeit ausblenden).

**Ergebnis (20.12.2026, eingetragen in #6):**

| Gerät | Browser / Version | three.js Ladezeit | leicht | mittel | schwer |
| :--- | :--- | ---: | ---: | ---: | ---: |
| Toshiba-TV mit Fire TV (AFTSS) | Android 9, Amazon Silk | 206 ms | 59,9 FPS | 59,7 FPS | 59,9 FPS |

Alle drei Szenen laufen an der Bildwiederholrate (60 Hz) und damit deutlich über der Freigabe-Schwelle. „Tilda fliegt“ braucht mit ca. 23 Draw-Calls weniger als die mittlere Szene (102 Objekte); das Leistungsbudget hat also Reserve. Weitere Geräte (Samsung, LG, Chromecast) sind ungemessen.

**Nach der Grafik-Überarbeitung (#16, 20.12.2026):** „Tilda fliegt“ mit `?quality=high` (Kantenglättung, Wolken, Partikel, ca. 35 Draw-Calls) läuft auf demselben Gerät mit **48–50 FPS** und wirkt flüssig. Das liegt unter dem ursprünglichen Ziel von 55 FPS; der Product Owner hat entschieden, die hohe Stufe trotzdem als Standard zu behalten. Die automatische Rückstufung (unter 45 FPS) bleibt als Sicherung für schwächere Geräte.

## Nebenbefund: Kompatibilität des bestehenden TV-Codes

`js/gestures/types.js` und `js/games/index.js` nutzen `Object.hasOwn` (Chromium ≥ 93). Auf LG webOS 2021/2022 (Chromium 79/87) und älteren Samsung-Modellen läuft das **heutige 2D-Spiel** deshalb nicht. Das ist unabhängig von 3D und mit `Object.prototype.hasOwnProperty.call` schnell behoben.

## Entscheidung

**Option B: three.js, echtes 3D** (#6). Sie ist mit „Tilda fliegt“ (Epic #7) bereits exemplarisch umgesetzt: eigene 3D-Welt, neue Bewegungen (`ARMS_OUT`, `STEER`), three.js r170 vom CDN, erst beim Spielstart geladen. Das 2D-Jump'n'Run bleibt als Spiel für schwächere Geräte.
