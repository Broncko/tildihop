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
  hitboxShrink: 8, // px pro Seite, kinderfreundlich
};

export const MOTION = {
  width: 96,
  height: 72,
  splitRatio: 0.55,
  bottomWeight: 0.6,
  pixelThreshold: 25,
  baselineNoise: 0.04,
  triggerFactor: 3.2,
  cooldownMs: 550,
  warmupFrames: 10,
};

export function roomToPeerId(room) {
  return PEER_PREFIX + room.toUpperCase();
}
