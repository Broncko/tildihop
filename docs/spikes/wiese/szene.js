// Szene „Bunte Wiese“: lädt Modelle, baut Landschaft und Figuren, zeichnet das Bild zur Zeit t.
// Genutzt von der Vorschau (wiese.js) und vom Spiel am TV (js/games/run.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as K from './strecke.js';
import { LEVELS } from './level.js';
import { baueWelt } from './welt.js';
import { baueAkteure } from './akteure.js';
import { erzeugeBild } from './bild.js';

const FIGUREN = ['biene', 'krabbe', 'monster', 'kuh', 'alpaka', 'fuchs', 'koi', 'kugelfisch', 'trex'];

export async function erstelleSzene(canvas, { breite = 1920, ao = true, bloom = true, level = LEVELS[0] } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; // hält kräftige Farben kräftig
  renderer.toneMappingExposure = 0.92;
  renderer.info.autoReset = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.15, 950);
  const bild = erzeugeBild(renderer, scene, camera, { ao, bloom });
  function groesse() {
    const w = Math.round(Math.min(breite, innerWidth * devicePixelRatio)), h = Math.round((w * innerHeight) / innerWidth);
    renderer.setSize(w, h, false);
    bild.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', groesse);
  groesse();

  const t0 = performance.now();
  const loader = new GLTFLoader(), basis = new URL('assets/', import.meta.url);
  const namen = [...FIGUREN, ...(level.DRACHE ? ['drache'] : [])];
  const [natur, req, ...figs] = await Promise.all(['natur', 'requisiten', ...namen].map((n) => loader.loadAsync(new URL(`${n}.glb`, basis).href)));
  K.setzeDauer(level.DAUER);
  camera.far = Math.max(950, K.ENDE * 1.7); // Berge rings um die ganze Strecke
  camera.updateProjectionMatrix();
  const figuren = Object.fromEntries(namen.map((n, i) => [n, figs[i]]));
  const welt = baueWelt({ scene, renderer, natur: natur.scene, req: req.scene, level });
  const akteure = baueAkteure({ scene, natur: natur.scene, req: req.scene, figuren, level });

  const ziel = new THREE.Vector3();
  // spieler: Zustand aus js/run/state.js; ohne ihn läuft die Kamera von selbst (Vorschau)
  function zeige(t, spieler = null) {
    if (K.DAUER !== level.DAUER) K.setzeDauer(level.DAUER);
    t = K.clamp(t, 0, K.DAUER + 600);
    const k = akteure.kamera(t, spieler); // { d, y, blickD, blickY, fov, rollen, wackeln }
    const s = K.S(t);
    K.ort(camera.position, k.d, s, 0);
    camera.position.y = K.pfadY(s) + K.deck(s) + k.y;
    K.ort(ziel, k.blickD, s + 9, 0);
    ziel.y = K.mix(K.pfadY(s + 9) + K.deck(s + 9), K.pfadY(s) + K.deck(s), 0.55) + k.blickY;
    if (k.wackeln) {
      camera.position.x += Math.sin(t * 71) * 0.05 * k.wackeln;
      camera.position.y += Math.sin(t * 83 + 1) * 0.07 * k.wackeln;
      ziel.y += Math.sin(t * 61 + 2) * 0.14 * k.wackeln;
    }
    camera.lookAt(ziel);
    camera.rotateZ(k.rollen);
    if (Math.abs(camera.fov - k.fov) > 0.01) { camera.fov = k.fov; camera.updateProjectionMatrix(); }
    akteure.zeige(t, spieler);
    welt(t, camera, akteure.laeufer(t, spieler));
    bild.render();
  }

  // Vorwärmen: alle Schauplätze einmal zeichnen, damit Shader und Texturen beim Lauf schon auf der GPU liegen
  for (let t = 0; t <= K.DAUER + 1; t += 0.5) {
    zeige(t);
    if (t % 5 === 0) await new Promise((r) => setTimeout(r)); // Ladeanzeige bleibt lebendig
  }

  return {
    zeige, bild, scene, renderer, klaenge: akteure.klaenge, ladeMs: performance.now() - t0,
    /** Innere Auflösung verkleinern (langsames oder beschäftigtes Gerät); die Anzeigegröße bleibt. */
    verkleinere(faktor) { breite = Math.round(renderer.domElement.width * faktor); groesse(); return breite; },
    dispose() {
      removeEventListener('resize', groesse);
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.skeleton?.dispose();
        if (o.isInstancedMesh) o.dispose();
        for (const m of [o.material].flat()) if (m) { for (const w of Object.values(m)) if (w?.isTexture) w.dispose(); m.dispose(); }
      });
      scene.environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // Grafikspeicher sofort freigeben
    },
  };
}
