// Gemeinsames Vokabular aller Bewegungen. Jede Erkennung (js/gestures/*) liefert nur diese
// Typen, jedes Spiel (js/games/*) deklariert die Teilmenge, die es versteht.
// kind 'impulse': einmaliges Ereignis; kind 'state': gehaltener Zustand { active };
// kind 'continuous': fortlaufender Messwert { value } (bei Änderung und als Heartbeat gesendet).
export const GESTURE_TYPES = Object.freeze({
  JUMP: Object.freeze({ kind: 'impulse', label: 'Springen' }),
  DUCK: Object.freeze({ kind: 'state', label: 'Ducken' }),
  LIE: Object.freeze({ kind: 'state', label: 'Hinlegen' }), // flach am Boden; DUCK ist dabei meist auch aktiv
  ARMS_OUT: Object.freeze({ kind: 'state', label: 'Arme ausbreiten' }),
  // value −1 … +1: Neigung nach links (−) / rechts (+) aus Sicht des Kindes; 0 ohne ARMS_OUT.
  STEER: Object.freeze({ kind: 'continuous', label: 'Kippen' }),
  // lane −1 / 0 / +1: Schritt zur linken Seite / Mitte / rechten Seite (aus Sicht des Kindes).
  LANE: Object.freeze({ kind: 'state', label: 'Seitschritt' }),
  // x −1 … +1, y 0 … 1: Körper stufenlos zur Seite bzw. nach unten; begleitet LANE und DUCK.
  MOVE: Object.freeze({ kind: 'continuous', label: null }),
});

export const isGestureType = (type) =>
  typeof type === 'string' && Object.hasOwn(GESTURE_TYPES, type);
