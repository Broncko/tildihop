// Kollision und Ring-Durchflug in der Draufsicht (x seitlich, z vorwärts), ohne DOM.
// Flugzeug = Kreis mit Trefferradius; Hindernisse zählen um die Toleranz kleiner (kinderfreundlich).
import { FLIGHT as F } from '../config.js';

// Trifft das Flugzeug an (px, pz) das feste Objekt o? (nicht-solide Objekte: nie)
export function hitsObstacle(px, pz, o) {
  if (!o.solid) return false;
  if (o.shape === 'circle') {
    const rr = Math.max(0, o.r - F.tolerance) + F.planeRadius;
    const dx = px - o.x, dz = pz - o.z;
    return dx * dx + dz * dz < rr * rr;
  }
  const dx = Math.max(Math.abs(px - o.x) - Math.max(0, o.hw - F.tolerance), 0);
  const dz = Math.max(Math.abs(pz - o.z) - Math.max(0, o.hd - F.tolerance), 0);
  return dx * dx + dz * dz < F.planeRadius * F.planeRadius;
}

// Flugzeug überquert in diesem Schritt (prevZ → z) die Ringebene innerhalb des Ringradius?
export function passesRing(px, prevZ, z, ring) {
  if (ring.kind !== 'ring' || ring.collected) return false;
  return prevZ < ring.z && z >= ring.z && Math.abs(px - ring.x) <= ring.r;
}
