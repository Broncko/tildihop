// Endgegner von Level 2: Der Krabbenkönig gräbt sich aus dem Boden, läuft rückwärts vor dem Kind her und greift
// viermal an (Hindernisse 'schlag', 'feger', 'schnapper', 'koenig' in level.js). Alles ist eine Funktion der Zeit.
// d < 0 = links aus Sicht des Kindes; s = Weg in Metern (kleiner = näher am Kind).
import * as THREE from 'three';
import * as K from './strecke.js';

const { S, ort, smooth, clamp, mix } = K;
const PI = Math.PI;
const GROESSE = 2.3, HOEHE = 1.5 * GROESSE;

// Kleine Scheren des Modells entfernen (er bekommt große): Dreiecke in der Hauptfarbe seitlich außen über den Beinen
function ohneScheren(wurzel) {
  wurzel.traverse((o) => {
    if (!o.isMesh || !o.geometry.index) return;
    const g = o.geometry, p = g.attributes.position;
    g.computeBoundingBox();
    const { min, max } = g.boundingBox, groesse = max.clone().sub(min), idx = [];
    // Breiteste Achse = links/rechts; Höhe: Achse mit der Unterkante nahe 0
    const quer = ['x', 'y', 'z'].reduce((a, b) => (groesse[b] > groesse[a] ? b : a)), hoch = ['x', 'y', 'z'].filter((a) => a !== quer).reduce((a, b) => (Math.abs(min[b]) < Math.abs(min[a]) ? b : a));
    const wert = (a, i) => (a === 'x' ? p.getX(i) : a === 'y' ? p.getY(i) : p.getZ(i));
    const mitte = (min[quer] + max[quer]) / 2;
    const f = g.attributes.color; // Augen, Brauen und Mund behalten
    const aussen = (i) => f.getX(i) > 0.8 && f.getY(i) < 0.3 && Math.abs(wert(quer, i) - mitte) > groesse[quer] * 0.285 && wert(hoch, i) - min[hoch] > groesse[hoch] * 0.27;
    for (let i = 0; i < g.index.count; i += 3) {
      const e = [0, 1, 2].map((k) => g.index.getX(i + k));
      if (!e.every(aussen)) idx.push(...e);
    }
    g.setIndex(idx);
  });
}

export function baueKrabbenkoenig({ scene, level, Figur, vorlage, gltf, figurMat, lack, schatten, partikel, staubBei, klaenge, szenen }) {
  const zeit = (art) => level.HINDERNISSE.find((h) => h.art === art).t;
  const t1 = zeit('schlag'), t2 = zeit('feger'), t3 = zeit('schnapper'), t4 = zeit('koenig');
  const tAuf = 41.3, tLauf = 43.0, tFlug = t4 + 0.25, tLand = t4 + 2.0, tEnde = 1e9;
  const seite1 = level.HINDERNISSE.find((h) => h.art === 'schlag').was === 'links' ? 1 : -1; // Schere schlägt auf der gesperrten Seite ein
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();

  // ------------------------------------------------ Körper und Krone
  const V = vorlage(gltf, { Main: '#ff4a2e', Main_Dark: '#8f1d3f', Black: '#1a1016', White: '#ffffff' }, figurMat(0.32));
  ohneScheren(V.wurzel);
  const fig = new Figur(V, scene, GROESSE);
  const gold = lack('#ffc21a', 0.2, { metalness: 0.45, emissive: '#ff9500', emissiveIntensity: 0.25 });
  const krone = () => {
    const g = new THREE.Group(), R = 0.62;
    const reif = new THREE.Mesh(new THREE.LatheGeometry([[R, 0], [R + 0.08, 0.03], [R + 0.08, 0.16], [R + 0.02, 0.2], [R + 0.1, 0.5], [R + 0.04, 0.5], [R - 0.05, 0.2], [R - 0.05, 0]].map((p) => new THREE.Vector2(...p)), 48), gold);
    g.add(reif);
    for (let i = 0; i < 7; i++) {
      const w = (i / 7) * 2 * PI, zacke = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.52, 20), gold), perle = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), lack(['#ff3b5c', '#2fc6ff', '#7be04a'][i % 3], 0.15));
      zacke.position.set(Math.sin(w) * (R + 0.08), 0.68, Math.cos(w) * (R + 0.08));
      perle.position.set(Math.sin(w) * (R + 0.08), 0.98, Math.cos(w) * (R + 0.08));
      g.add(zacke, perle);
    }
    return schatten(g);
  };
  const aufKopf = krone(), fliegt = krone();
  fig.o.updateMatrixWorld(true);
  aufKopf.position.set(0, HOEHE - 0.42, 0);
  fig.o.add(aufKopf);
  let kopf = null;
  fig.k.traverse((o) => { if (o.isBone && o.name === 'Head') kopf = o; });
  if (kopf) { fig.o.updateMatrixWorld(true); kopf.attach(aufKopf); }
  fliegt.visible = false;
  scene.add(fliegt);

  // ------------------------------------------------ Große Scheren an Gummiarmen
  const rot = lack('#ff4a2e', 0.3), zangenMat = lack('#ffffff', 0.3, { vertexColors: true }), zahn = lack('#ffe6c4', 0.35), armMat = lack('#d9341c', 0.4);
  const zange = (laenge, r, bogen) => { // gebogen, läuft spitz zu; zeigt nach +y
    const g = new THREE.CylinderGeometry(1, 1, 1, 28, 28, false), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getY(i) + 0.5, k = r * (1 - u ** 1.7) ** 0.6 * (0.85 + 0.3 * Math.sin(u * PI)) + 0.015;
      p.setXYZ(i, p.getX(i) * k + bogen * Math.sin(u * PI * 0.9), u * laenge, p.getZ(i) * k * 0.8);
    }
    g.computeVertexNormals();
    // rot, zur Spitze hin hell; runde Zähnchen an der Innenseite kommen als eigene Kugeln dazu
    const col = new Float32Array(p.count * 3), c1 = new THREE.Color('#ff4a2e'), c2 = new THREE.Color('#ffe6c4'), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { c.copy(c1).lerp(c2, smooth(0.6, 0.78, p.getY(i) / laenge)); col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  };
  const gross = zange(1.75, 0.5, 0.52), klein = zange(1.5, 0.36, -0.46);
  const scheren = [-1, 1].map((seite) => {
    const o = new THREE.Group(), dreh = new THREE.Group();
    const ballen = new THREE.Mesh(new THREE.SphereGeometry(0.66, 36, 24).scale(1.12, 0.95, 0.72), rot);
    const z1 = new THREE.Mesh(gross, zangenMat), z2 = new THREE.Mesh(klein, zangenMat);
    for (let i = 0; i < 3; i++) { const z = new THREE.Mesh(new THREE.SphereGeometry(0.13 - 0.02 * i, 16, 12), zahn); z.position.set(-0.12 + 0.12 * i, 0.55 + 0.28 * i, 0); z1.add(z); }
    z1.position.set(0.2, 0.1, 0);
    z2.position.set(-0.3, 0.1, 0);
    dreh.add(ballen, z1, z2);
    dreh.scale.set(-seite, 1, 1); // Spiegelbild
    o.add(dreh);
    schatten(o);
    const arm = Array.from({ length: 8 }, () => schatten(new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 14), armMat)));
    scene.add(o, ...arm);
    return { seite, o, z1, z2, arm };
  });

  // ------------------------------------------------ Bewegung des Körpers
  const stuetzen = [[tLauf, 12], [t1 - 1, 11], [t1, 9.5], [t1 + 1.4, 10.5], [t2, 9], [t2 + 1.4, 10.5], [t3, 9], [t4 - 2.0, 9]];
  const abstand = (t) => {
    for (let i = 1; i < stuetzen.length; i++) if (t < stuetzen[i][0]) return mix(stuetzen[i - 1][1], stuetzen[i][1], smooth(stuetzen[i - 1][0], stuetzen[i][0], t));
    return stuetzen.at(-1)[1];
  };
  const tStolper = t4 - 2.0, sStolper = S(tStolper) + 9, sLiegt = S(t4) + 0.9, sTanz = K.ENDE + 10.5, dTanz = -4.4;
  // → { d, s, y, platt, dreh, kipp, laeuft, tanzt }
  function koerper(t) {
    if (t < 5) { // Vorschau: lugt kurz aus dem Boden
      return { d: 5.2, s: 31, y: mix(-HOEHE - 1.2, -0.5, smooth(1.3, 1.7, t) * (1 - smooth(3.0, 3.3, t))), platt: 0, dreh: 0, kipp: 0, laeuft: 0, tanzt: 1 };
    }
    if (t < tLauf) return { d: 0, s: S(tLauf) + 12, y: mix(-HOEHE - 1.2, 0, smooth(tAuf + 0.6, tAuf + 1.1, t)) + 1.6 * Math.sin(clamp((t - tAuf - 0.8) / 0.7) * PI), platt: 0.25 * Math.sin(clamp((t - tAuf - 1.5) / 0.3) * PI), dreh: 0, kipp: 0, laeuft: 0, tanzt: 0.4 };
    if (t < tStolper) return { d: 0.5 * Math.sin(t * 1.9), s: S(t) + abstand(t), y: 0.16 * Math.abs(Math.sin(t * 9)), platt: 0, dreh: 0.12 * Math.sin(t * 2.3), kipp: 0, laeuft: 1, tanzt: 0 };
    if (t < tFlug) {
      const u = smooth(tStolper, tStolper + 0.75, t);
      return { d: 0.5 * Math.sin(tStolper * 1.9) * (1 - u), s: mix(sStolper, sLiegt, 1 - (1 - clamp((t - tStolper) / 0.75)) ** 2), y: 1.0 * Math.sin(clamp((t - tStolper) / 0.6) * PI), platt: 0.7 * smooth(tStolper + 0.45, tStolper + 0.65, t), dreh: 0, kipp: 0.5 * Math.sin(clamp((t - tStolper) / 0.6) * PI), laeuft: 0, tanzt: 0 };
    }
    if (t < tLand) { // im hohen Bogen links am Kind vorbei zum Ziel
      const u = (t - tFlug) / (tLand - tFlug);
      return { d: mix(0, dTanz, smooth(0, 0.16, u)), s: mix(sLiegt, sTanz, u ** 1.15), y: 4 * 4.6 * u * (1 - u), platt: 0.7 * (1 - smooth(0, 0.3, u)), dreh: u * 4 * PI, kipp: 0, laeuft: 0, tanzt: 0.5 };
    }
    const u = clamp((t - tLand) / 1.8); // Kreisel, dann tanzt er mit
    return { d: dTanz, s: sTanz, y: 0, platt: 0.35 * Math.sin(clamp((t - tLand) / 0.3) * PI), dreh: 10 * PI * (1 - (1 - u) ** 2) + 0.35 * smooth(0.9, 1, u), kipp: 0, laeuft: 0, tanzt: smooth(0.8, 1, u), schwindel: 1 - u };
  }

  // Ziel der Schere: [d, s, y, Drehung um die Blickachse (0 = Zange nach oben), Öffnung]
  function schere(seite, t, k) {
    const wipp = 0.14 * Math.sin(t * 5 + seite), pose = [k.d + seite * 2.55, k.s - 0.7, Math.max(-3, k.y) + (1 - 0.6 * k.platt) * 2.0 + wipp, seite * -0.25, 0.25 + 0.2 * Math.sin(t * 8)];
    if (k.tanzt && t > tLand) pose[2] += 1.0 + 0.35 * Math.sin(t * 7.5 + seite * 1.5);
    const misch = (ziel, w) => { for (let i = 0; i < 5; i++) pose[i] = mix(pose[i], ziel[i], w); };
    const fenster = (von, dauerEin, bis, dauerAus) => smooth(von, von + dauerEin, t) * (1 - smooth(bis, bis + dauerAus, t));
    if (seite === seite1) { // 1. Schlag: hoch ausholen, auf die eine Seite des Weges krachen
      const faellt = smooth(t1 - 1.25, t1 - 1.05, t), prall = Math.exp(-Math.max(0, t - t1 + 1.05) * 6) * Math.abs(Math.sin(Math.max(0, t - t1 + 1.05) * 18));
      misch([seite * 1.45, S(t1) + 0.5, mix(4.6, 1.0, faellt ** 2) + 0.35 * prall, mix(0, seite * 0.35, faellt), mix(0.9, 0.35, faellt)], fenster(t1 - 2.4, 0.8, t1 + 0.35, 0.6));
    } else { // 2. Fegen: von der Seite flach über den ganzen Weg
      const zieht = smooth(t2 - 0.5, t2 + 0.4, t);
      misch([mix(seite * 4.9, -seite * 4.2, zieht), S(t2) + 0.15, 0.55, seite * PI / 2, 0.35], fenster(t2 - 1.9, 0.9, t2 + 0.45, 0.6));
    }
    // 3. Schnappen: beide Scheren in Kopfhöhe
    const zu = smooth(t3 - 0.85, t3 - 0.55, t);
    misch([seite * mix(3.9, 1.95, zu), S(t3) + 0.1, 2.3, seite * PI / 2, zu > 0.9 ? 0.2 + 0.5 * Math.abs(Math.sin((t - t3) * 9)) : 0.9], fenster(t3 - 1.9, 0.8, t3 + 0.5, 0.6));
    return pose;
  }

  szenen.push((t) => {
    const an = (t > 1.2 && t < 3.4) || (t > tAuf + 0.4 && t < tEnde);
    fig.sicht(an);
    const mitArmen = an && t > tAuf + 0.4;
    for (const c of scheren) { c.o.visible = mitArmen; for (const m of c.arm) m.visible = mitArmen; }
    aufKopf.visible = t < tLand;
    if (!an) { fliegt.visible = false; return; }
    const k = koerper(t);
    fig.stelle(k.d, k.s, k.y, k.dreh);
    fig.o.rotation.x = -k.kipp;
    if (k.schwindel) fig.o.rotation.z = 0.16 * k.schwindel * Math.sin(t * 13);
    fig.o.scale.set(1 + 0.45 * k.platt, 1 - k.platt, 1 + 0.35 * k.platt);
    fig.pose({ Walk: [k.laeuft, t * 2.3], Dance: [Math.max(0, 1 - k.laeuft) * k.tanzt, t * 1.2], Jump: [Math.max(0, 1 - k.laeuft) * (1 - k.tanzt), 0.2, true] });

    if (mitArmen) for (const c of scheren) {
      const [d, s, y, w, auf] = schere(c.seite, t, k);
      ort(b, d, s, y);
      c.o.position.copy(b);
      c.o.rotation.set(0, 0, w);
      c.o.scale.setScalar(1.3);
      c.z1.rotation.z = -auf * 0.55;
      c.z2.rotation.z = auf * 0.8;
      ort(a, k.d + c.seite * 1.45, k.s - 0.2, Math.max(-3, k.y) + (1 - k.platt) * 1.55);
      const weit = a.distanceTo(b);
      c.arm.forEach((m, i) => {
        const u = (i + 0.6) / c.arm.length;
        m.position.lerpVectors(a, b, u * 0.97);
        m.position.y += Math.sin(u * PI) * Math.min(0.7, weit * 0.07);
        m.scale.setScalar(1.25 - 0.35 * Math.sin(u * PI) * clamp(weit / 7));
      });
    }

    // Krone fliegt beim Aufprall davon und bleibt vor dem Ziel liegen
    if ((fliegt.visible = t >= tLand)) {
      const u = clamp((t - tLand) / 1.7), h = u < 1 ? mix(HOEHE - 0.4, 0.45, u) + 4 * 4.2 * u * (1 - u) : 0.45;
      ort(fliegt.position, mix(dTanz, 2.3, u), mix(sTanz, K.ENDE + 5.2, u), h);
      fliegt.rotation.set(u * 4 * PI + 0.5 * smooth(0.9, 1, u), u * 5, 0.35 * smooth(0.9, 1, u));
    }
  });

  // ------------------------------------------------ Staub, Sterne, Klänge
  const erde = ['#c98d4c', '#fff1d8', '#8fd04a'];
  for (const t of [1.3, 3.05]) staubBei(t, 5.2, 30, 22, 0.7, erde);
  for (let i = 0; i < 9; i++) staubBei(tAuf + i * 0.13, (i % 3 - 1) * 1.1, S(tLauf) + 11.4, 12, 0.5 + i * 0.04, erde);
  partikel.stoss('blatt', tAuf + 0.75, ort(v, 0, S(tLauf) + 11.5, 0.6), { n: 120, v: [5, 6, 13], g: 11, leben: 1.6, gr: 0.3, farben: ['#5fc62d', '#8a5a2c', '#c98d4c'], streu: 1.4 });
  staubBei(tAuf + 1.5, 0, S(tLauf) + 11, 34, 0.8);
  for (let t = tLauf; t < tStolper; t += 0.16) staubBei(t, 1.4 * Math.sin(t * 20), S(t) + abstand(t) - 0.5, 3, 0.34);
  staubBei(t1 - 1.05, seite1 * 1.45, S(t1) + 0.3, 40, 0.75);
  partikel.stoss('stern', t1 - 1.05, ort(v, seite1 * 1.45, S(t1), 0.6), { n: 22, v: [6, 4, 8], g: 11, leben: 1, gr: 0.24, farben: ['#ffe27a', '#ffd23a'] });
  for (let i = 0; i < 10; i++) { const u = i / 9; staubBei(t2 - 0.5 + u * 0.8, -seite1 * mix(4.6, -4, smooth(0, 1, u)), S(t2) + 0.2, 8, 0.42); }
  for (const t of [t3 - 0.55, t3 - 0.2]) partikel.stoss('funke', t, ort(v, 0, S(t3), 2.4), { n: 26, v: [6, 1, 5], g: 5, leben: 0.4, gr: 0.12, farben: ['#ffd23a', '#ffffff'], hell: 3 });
  staubBei(tStolper + 0.6, 0, sLiegt, 44, 0.8);
  partikel.stoss('stern', tFlug, ort(v, 0, sLiegt + 2, 1), { n: 60, v: [8, 5, 12], g: 9, leben: 1.3, gr: 0.28, farben: ['#ffe27a', '#fff4c4', '#ff9ad5'] });
  staubBei(tLand, dTanz, sTanz - 1, 44, 0.9);
  partikel.stoss('konfetti', tLand, ort(v, dTanz, sTanz, 3), { n: 90, v: [6, 5, 11], g: 5, leben: 2, gr: 0.2, farben: ['#ffc21a', '#ff3b5c', '#2fc6ff'], brems: 1 });
  for (const [t, k] of [[tAuf, 'crash'], [tAuf + 0.75, 'knall'], [t1 - 1.05, 'crash'], [t2 - 0.4, 'knall'], [t3 - 0.55, 'knall'], [tStolper + 0.6, 'crash'], [tLand, 'knall']]) klaenge.push({ t, k });

  // Beben der Kamera
  const stoesse = [[tAuf, 0.6], [tAuf + 0.3, 0.6], [tAuf + 0.6, 0.8], [tAuf + 1.5, 1.1], [t1 - 1.05, 1.2], [t3 - 0.55, 0.4], [tStolper + 0.6, 1.0], [tLand, 0.6]];
  return { beben: (t) => stoesse.reduce((x, [ts, w]) => x + (t > ts ? w * Math.exp(-(t - ts) * 6) : 0), 0) };
}
