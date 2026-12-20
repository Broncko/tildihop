// Gemeinsames Vokabular aller Bewegungen. Jede Erkennung (js/gestures/*) liefert nur diese
// Typen, jedes Spiel (js/games/*) deklariert die Teilmenge, die es versteht.
// kind 'impulse': einmaliges Ereignis; kind 'state': gehaltener Zustand { active }.
export const GESTURE_TYPES = Object.freeze({
  JUMP: Object.freeze({ kind: 'impulse', label: 'Springen' }),
  DUCK: Object.freeze({ kind: 'state', label: 'Ducken' }),
});

export const isGestureType = (type) =>
  typeof type === 'string' && Object.hasOwn(GESTURE_TYPES, type);
