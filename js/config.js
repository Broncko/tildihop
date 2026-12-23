// Zentrale Konstanten für TV und Smartphone.

export const PEER_PREFIX = 'tildihop-';
export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O/1/I
export const ROOM_LENGTH = 4;

export const GAME = {
  width: 1280,
  height: 720,
  groundY: 600,
  gravity: 0.72,
  jumpVelocity: -14.5,
  jumpMinIntervalMs: 180,
  speed: 7,
  spawnMinFrames: 75,
  spawnMaxFrames: 140,
  defaultCharacter: 'tilda',
  hitboxShrink: 8, // px pro Seite, kinderfreundlich
  // Zusätzliche Toleranz nur für Boden-Hindernisse (#23): Die Bewegungserkennung hat Latenz, der
  // Sprung darf etwas zu früh oder zu spät kommen. Luft-Hindernisse bleiben unüberspringbar.
  jumpForgivenessX: 20, // px je Seite, zusätzlich zu hitboxShrink
  jumpForgivenessY: 20, // px an der Oberkante
  minHitHeight: 16, // so viel Höhe eines Boden-Hindernisses trifft immer (flacher Abgrund)
  jumpCueFrames: 34, // "Spring!"-Hinweis so viele Bilder, bevor das Hindernis die Figur erreicht
  duckHeight: 40, // Höhe der geduckten Figur (stehend: 72)
  duckTimeoutMs: 600, // Remote-Ducken endet ohne Auffrischung (verlorenes "aufgestanden"-Paket)
  overheadChance: 0.35, // Anteil der Hindernisse, unter denen man durchducken muss
  overheadClearance: 50, // Abstand Unterkante Luft-Hindernis zum Boden (px)
  typeChangeGapFrames: 25, // Extra-Abstand beim Wechsel Boden/Luft (landen, dann ducken)
};

// "Tilda fliegt": reine Spiellogik (js/flight/). Einheiten: Weltmeter; x = seitlich (+ = rechts),
// z = Flugrichtung. Die Flughöhe ist konstant, Kollision läuft daher in der Draufsicht.
export const FLIGHT = {
  dt: 1 / 60, // fester Zeitschritt
  maxFrameMs: 250, // längere Pausen (Tab im Hintergrund) werden nicht nachgeholt
  chunkLength: 60, // Länge eines Abschnitts
  aheadChunks: 4, // so viele Abschnitte vor dem aktuellen sind sichtbar/erzeugt
  behindChunks: 1, // … und so viele dahinter (bis hinter der Kamera)
  laneHalfWidth: 36, // Flugbahn: x ∈ [−36, +36]
  lateralSpeed: 30, // seitliche Geschwindigkeit bei STEER = ±1 (m/s)
  steerTimeoutMs: 500, // ohne neue STEER-Nachricht läuft der Wert danach auf 0 aus
  maxRoll: 0.6, // Rollwinkel bei STEER = ±1 (rad), + = rechter Flügel unten
  rollSmooth: 8, // Nachführung des Rollwinkels (1/s)
  speedStart: 24, // Vorwärtstempo (m/s)
  speedLevel: 30, // Höchsttempo in Level 1 …
  speedLevelStep: 4, // … und so viel mehr je weiterem Level
  speedMax: 46, // absolute Obergrenze (spätere Level)
  speedAccel: 0.25, // m/s je Sekunde (zum Höchsttempo des Levels hin, auch abwärts)
  planeRadius: 1.2, // Trefferradius des Flugzeugs (Spannweite ca. 3, kinderfreundlich kleiner)
  tolerance: 0.3, // Hindernisse zählen um so viel kleiner
  lives: 3,
  invulnerableMs: 1500,
  ringScore: 5,
  chunkScore: 1,
  ringRadius: 4, // Ring zählt, wenn |x_Flugzeug − x_Ring| ≤ Radius beim Durchflug
  corridorHalf: 5, // freier Korridor: Breite 10 (Flugzeugbreite 3 + Reserve)
  corridorMaxShift: 10, // größte Verschiebung der Korridormitte je Abschnitt
  safeMargin: 10, // Pufferstreifen am Anfang/Ende jedes Abschnitts ohne Hindernisse
  obstaclesBase: 3, // Hindernisse je Abschnitt in Level 1, +1 je weiterem Level, steigt im Level mit der Strecke
  obstaclesMax: 9,
  obstaclesEvery: 8, // alle so viele Abschnitte (innerhalb eines Levels) ein Hindernis mehr
  ringChance: 0.6,
  ringMaxOffset: 10, // Ring höchstens so weit neben der Korridormitte
  bridgeChance: 0.2, // + bridgeChanceStep je weiterem Level, höchstens bridgeChanceMax
  bridgeChanceStep: 0.05,
  bridgeChanceMax: 0.45,
  treeRadius: 1.6,
  houseHalf: 3,
  pillarHalf: 1.2,
  // Level (#21): feste Spielzeit, danach erscheint der Zielring; Durchflug (oder Vorbeiflug) = Level geschafft
  levelMs: 45000, // Dauer eines Levels
  finishRadius: 6, // Zielring (größer als normale Ringe); Durchflug gibt finishScore extra
  finishScore: 10,
  levelScore: 10, // Bonus je geschafftem Level (× erreichtes Level)
  armsTimeoutMs: 600, // ARMS_OUT vom Handy gilt so lange ohne Heartbeat (Heartbeat alle 200 ms)
};

// three.js (feste Version), wird nur beim Start eines 3D-Spiels per import() geladen.
export const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

// Darstellung von "Tilda fliegt" (three.js). Leistungsbudget für Smart-TVs: feste interne
// Auflösung, pixelRatio 1, kein Antialiasing, keine Schatten, wenige Draw-Calls.
export const FLIGHT_VIEW = {
  width: 1280,
  height: 720,
  sky: 0x9fdcff,
  fogNear: 70,
  fogFar: 250, // ≈ sichtbare Strecke (aheadChunks × chunkLength)
  flyY: 7, // Flughöhe (Bäume und Häuser sind höher, die Brückenfahrbahn liegt darüber)
  deckY: 12, // Unterkante der Brückenfahrbahn
  camBack: 12, // Kamera so weit hinter …
  camUp: 5, // … und über dem Flugzeug
  camLook: 24, // Blickpunkt so weit vor dem Flugzeug
  camFollow: 0.75, // Anteil der seitlichen Flugzeugposition, dem die Kamera folgt
  camLerp: 4, // Nachführung der Kamera (1/s)
  capacity: 64, // Instanzen je Objektart (sichtbar: 6 Abschnitte)
  restartDelayMs: 1500, // Ergebnisbildschirm: so lange sperren, bevor Arme ausbreiten neu startet
  // Grafik (#16)
  skyTop: 0x2f86d6,
  skyHorizon: 0xcfe9f7, // = Nebelfarbe
  sunDir: [-0.45, 0.55, -0.7], // Richtung zur Sonne (vor dem Flugzeug, links oben)
  flatHalf: 48, // Ebene |x| ≤ flatHalf (Flugbahn, Felder, Fluss); dahinter steigen Hügel an
  hillRamp: 40, // Breite des Übergangs zu den Hügeln
  hillHeight: 14, // größte Hügelhöhe
  terrainHalf: 190, // Gelände-Gitter: x ∈ [−190, 190]
  terrainSeg: 48, // Gitterfelder je Richtung
  fovBase: 58, // Bildwinkel bei Starttempo …
  fovFast: 68, // … und bei Höchsttempo
  shakeMs: 450, // Kamerawackeln nach Crash
  shakeAmp: 0.5,
  particlesMax: 400, // Partikel insgesamt (quality=low: 100)
  autoLowFps: 45, // nach dem Start dauerhaft darunter → Effekte reduzieren, nächster Start mit quality=low
  trailEveryMs: 16, // Kondensstreifen: alle so viele ms ein Partikel (≈ jedes Bild)
};

// Pose-Tracking (MediaPipe Tasks Vision, feste Versionen).
export const POSE = {
  visionBundle: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs',
  wasmBase: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm',
  modelUrl:
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  minVisibility: 0.5, // Landmarken darunter gelten als nicht sichtbar
  smoothTauS: 0.05, // Zeitkonstante der Glättung (Sekunden) in Ruhe …
  smoothFast: 0.6, // … bei Bewegung kürzer: geteilt durch 1 + smoothFast × Geschwindigkeit (Torso-Längen/s)
  calibrateMs: 1000, // ruhiges Stehen zur Messung der Grundhöhe
  calibrateSpread: 0.14, // „ruhig“: Hüfte und Schultern schwanken in dieser Zeit höchstens so viel (Torso-Längen)
  lostResetMs: 1500, // so lange ohne Hüfte → neu kalibrieren
  baselineTauS: 3, // Nachführung der Grundhöhe im Stand
  baselineBand: 0.15, // nur innerhalb ±Torso-Längen um die Grundhöhe nachführen
  baselineMaxVel: 0.5, // … und nur bei ruhiger Hüfte (Torso-Längen/s)
  rebaseUpMs: 1000, // Hüfte ruhig deutlich über der Grundhöhe (Schritt zurück) → neue Grundhöhe
  rebaseDownMs: 3000, // … flach darunter (Schritt vor, bis rebaseShallow)
  rebaseShallow: 0.35, // tiefer als das = Ducken/Bücken, wird nicht als neue Grundhöhe übernommen
  rebaseDeepMs: 15000, // Sicherung: auch ein sehr langes Ducken wird irgendwann neue Grundhöhe
  rebaseMaxVel: 0.8, // "ruhig" für diese Neu-Kalibrierung (verträgt Landmarken-Zittern)
  // Ersatz für ein fehlendes Handgelenk (Hochformat: Hände oft außerhalb des Bildes): Der
  // Ellbogen sitzt etwa in der Mitte des Arms, seine Auslage wird mit diesem Faktor hochgerechnet.
  elbowReach: 1.8,
  // Tief unten (Hinlegen): seitliche Lage zählt nicht, nach dem Aufstehen gilt der neue Platz als Mitte
  deepHip: 0.8, // Hüfte so viel unter der Stehhöhe (Torso-Längen)
  deepShoulders: 1.3, // Schultern so tief und dann verschwunden = vermutlich liegend (deepLost)
  deepLostResetMs: 8000, // dann so lange nicht neu kalibrieren
  upBand: 0.35, // wieder aufgestanden: Hüfte höchstens so weit neben der Stehhöhe …
  upStillMs: 300, // … und so lange ruhig
  upMaxMs: 1500, // spätestens dann
  shiftBand: 0.35, // seitliche Standposition nur innerhalb ± so viel (Torso-Längen) nachführen
};

// Einrichtung am TV (Positionierung vor der Kamera). Koordinaten wie MediaPipe: 0…1 vom
// ungespiegelten Kamerabild, y nach unten.
export const SETUP = {
  minVisibility: 0.5,
  minVisibilityLegs: 0.3, // Knie und Knöchel sind oft schlechter zu erkennen (dunkle Hose, Boden)
  minBody: 0.32, // Körperhöhe (Nase bis Knöchel) mindestens so viel der Bildhöhe, sonst "näher"
  maxBody: 0.84, // höchstens so viel, sonst "weiter weg"
  marginTop: 0.04, // Nase mindestens so weit vom oberen Rand
  marginBottom: 0.01, // Knöchel mindestens so weit vom unteren Rand
  maxFoot: 1.12, // Füße nicht im Bild (nur Knie): geschätzte Fußhöhe höchstens hier
  centerMin: 0.3, // Hüftmitte (x) im Bereich, sonst links/rechts
  centerMax: 0.7,
  holdMs: 1500, // so lange muss die Position gut sein (Kalibrierung läuft dabei)
  graceMs: 700, // kurze Aussetzer der Erkennung zählen noch als gut
  sendIntervalMs: 100, // Status an den TV
  outlineTauS: 0.25, // Glättung des mitwachsenden Umrisses
};

// Bewegungstest der Einrichtung (js/pose/practice.js). min…: So weit darf sich eine Schwelle höchstens
// auf eine Person mit kleinen Bewegungen einstellen (Torso-Längen).
export const PRACTICE = {
  resultMs: 1300, // so lange "Erkannt!" bzw. "Nicht erkannt" zeigen
  doneMs: 1800, // Zusammenfassung am Ende
  stillMs: 350, // so lange wieder ruhig in der Mitte, dann nächste Aufgabe
  readyMaxMs: 4000, // spätestens dann trotzdem weiter
  wrongMs: 900, // andere Bewegung erst melden, wenn die richtige so lange nicht folgt
  nothingMs: 7000, // danach "Nichts erkannt"
  giveUpMs: 20000, // danach nächste Bewegung (am Ende noch eine zweite Runde)
  maxTries: 5,
  lostMs: 500,
  tryFrom: 0.5, // ab diesem Anteil der Schwelle zählt ein Ausschlag als Versuch …
  tryBack: 0.25, // … wenn er wieder darunter fällt
  tuneFactor: 0.7, // neue Schwelle = gezeigter Ausschlag × Faktor
  tiltValue: 0.5, // Kippen erkannt ab diesem Steuerwert
  minJump: 0.09,
  minJumpVel: 0.9,
  minDuck: 0.22,
  minLane: 0.33,
  minArms: 0.4,
  minLie: 1.6,
};

// Schwellen in Torso-Längen (Schulter–Hüfte), damit sie vom Abstand unabhängig sind.
export const GESTURES = {
  JUMP: {
    minLift: 0.15, // Hüfte über Grundhöhe
    minVel: 1.5, // Spitzen-Aufwärtsgeschwindigkeit (Torso-Längen/s)
    velWindowMs: 350, // so lange zählt die Spitzengeschwindigkeit
    shoulderFactor: 0.5, // Schultern müssen mindestens so viel mitsteigen (Anteil von minLift)
    rearmLift: 0.08, // erst darunter wieder scharf (Landung)
    maxAirMs: 1200, // Sicherung: danach wieder scharf
    // Früh auslösen am Schwung: Beim Abheben ist die Hüfte in Stehhöhe am schnellsten, beim bloßen
    // Aufstehen aus der Hocke bremst sie dort schon ab.
    earlyLift: 0.02,
    earlyVel: 2.4,
  },
  // Ducken ist ein gehaltener Zustand: Schultern sinken unter die Stehhöhe (Hocke oder Bücken).
  DUCK: {
    enterDepth: 0.35, // Schulterabsenkung (Torso-Längen) zum Einrasten
    exitDepth: 0.18, // erst darunter wieder aufgestanden (Hysterese)
    enterHoldMs: 150, // so lange gehalten (trennt Ducken vom Absprung-Einsinken)
    exitHoldMs: 100,
    heartbeatMs: 200, // Zustand wird wiederholt (Kanal ist unzuverlässig)
    releaseLostMs: 500, // Körper weg: Zustand so lange halten, dann loslassen
  },
  // Hinlegen: flach am Boden, quer zur Kamera (Stehen → Liegen: Schultern etwa 2,4, Hüfte etwa 1,35 tiefer)
  LIE: {
    enterDepth: 1.8, // Schulterabsenkung (Torso-Längen); Sitzen und tiefe Hocke bleiben darunter
    enterHip: 0.95, // Hüftabsenkung; im Vierfüßlerstand nur etwa 0,7
    exitDepth: 1.2,
    enterHoldMs: 150,
    exitHoldMs: 150,
    lostEnterMs: 300, // Körper aus tiefer Haltung verschwunden: so lange weg = liegt
    heartbeatMs: 200,
    releaseLostMs: 5000, // … und so lange höchstens
  },
  // Arme seitlich ausgebreitet (wie Flügel), gehaltener Zustand wie DUCK.
  ARMS_OUT: {
    enterSpan: 0.6, // beide Arme mindestens so weit seitlich außerhalb der Schultern (Torso-Längen)
    exitSpan: 0.45, // erst darunter wieder "Arme unten" (Hysterese)
    enterHeight: 0.45, // mittlere Armhöhe zur Schulterlinie höchstens ± so viel (Torso-Längen)
    exitHeight: 0.65,
    enterHoldMs: 300, // so lange gehalten (trennt Ausbreiten von Armwedeln)
    exitHoldMs: 150,
    heartbeatMs: 200,
    releaseLostMs: 500,
  },
  // Seitschritt (Spike #19): Hüfte seitlich gegenüber der Standposition → Spur −1 / 0 / +1.
  LANE: {
    enterShift: 0.55, // so weit (Torso-Längen) zur Seite = Spur gewechselt
    exitShift: 0.3, // erst darunter wieder Mitte (Hysterese)
    holdMs: 120, // so lange stabil (trennt Schritt von Wackeln)
    heartbeatMs: 250, // Spur ≠ 0 wird wiederholt (Kanal ist unzuverlässig)
    releaseLostMs: 600, // Körper weg: dann zurück zur Mitte
  },
  // Stufenlose Körperbewegung (js/gestures/move.js), Torso-Längen
  MOVE: {
    deadShift: 0.12, // Schwanken in der Mitte
    deadDepth: 0.1,
    leadS: 0.08, // so weit wird vorausgerechnet
    leadMinVel: 0.5,
    velTauS: 0.05,
    minDelta: 0.02,
    heartbeatMs: 200,
    releaseLostMs: 600,
  },
  // Kippen: Neigung der Arm-/Schulterlinie → Steuerwert −1 … +1 (nur bei ARMS_OUT).
  STEER: {
    deadDeg: 5, // Totzone ± Grad → 0
    maxDeg: 30, // ab hier volle Auslenkung ±1
    smoothTauS: 0.08, // Zeitkonstante der Glättung des Winkels
    minDelta: 0.03, // nur bei größerer Änderung senden …
    minIntervalMs: 50, // … höchstens 20×/s
    heartbeatMs: 200, // sonst Wiederholung (Kanal ist unzuverlässig)
    releaseRepeats: 2, // "0" nach dem Ende von ARMS_OUT so oft wiederholen, dann schweigen
  },
};

export function roomToPeerId(room) {
  return PEER_PREFIX + room.toUpperCase();
}
