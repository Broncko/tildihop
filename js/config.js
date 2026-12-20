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
  duckHeight: 40, // Höhe der geduckten Figur (stehend: 72)
  duckTimeoutMs: 600, // Remote-Ducken endet ohne Auffrischung (verlorenes "aufgestanden"-Paket)
  overheadChance: 0.35, // Anteil der Hindernisse, unter denen man durchducken muss
  overheadClearance: 50, // Abstand Unterkante Luft-Hindernis zum Boden (px)
  typeChangeGapFrames: 25, // Extra-Abstand beim Wechsel Boden/Luft (landen, dann ducken)
};

// Pose-Tracking (MediaPipe Tasks Vision, feste Versionen).
export const POSE = {
  visionBundle: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs',
  wasmBase: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm',
  modelUrl:
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  minVisibility: 0.5, // Landmarken darunter gelten als nicht sichtbar
  smoothTauS: 0.05, // Zeitkonstante der Glättung (Sekunden)
  calibrateMs: 1000, // ruhiges Stehen zur Messung der Grundhöhe
  lostResetMs: 1500, // so lange ohne Hüfte → neu kalibrieren
  baselineTauS: 3, // Nachführung der Grundhöhe im Stand
  baselineBand: 0.15, // nur innerhalb ±Torso-Längen um die Grundhöhe nachführen
  baselineMaxVel: 0.5, // … und nur bei ruhiger Hüfte (Torso-Längen/s)
  rebaseUpMs: 1000, // Hüfte ruhig deutlich über der Grundhöhe (Schritt zurück) → neue Grundhöhe
  rebaseDownMs: 3000, // … flach darunter (Schritt vor, bis rebaseShallow)
  rebaseShallow: 0.35, // tiefer als das = Ducken/Bücken, wird nicht als neue Grundhöhe übernommen
  rebaseDeepMs: 15000, // Sicherung: auch ein sehr langes Ducken wird irgendwann neue Grundhöhe
  rebaseMaxVel: 0.8, // "ruhig" für diese Neu-Kalibrierung (verträgt Landmarken-Zittern)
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
};

export function roomToPeerId(room) {
  return PEER_PREFIX + room.toUpperCase();
}
