// Endgegner von Level 3: Der Wolkendrache. Er fliegt am Anfang über die Wiese (sein Schatten zieht über den Weg),
// taucht an der Brücke wieder auf und stellt sich dann in den Weg. Angriffe (level.js): 'feuerball' (ausweichen),
// 'schwanz' (springen), 'tiefflug' (hinlegen), 'fluegel' (ducken), 'drache' (er liegt erschöpft im Weg, springen).
// Alles ist eine Funktion der Zeit. d < 0 = links aus Sicht des Kindes; a = Meter vor dem Kind.
import * as THREE from 'three';
import * as K from './strecke.js';

const { S, ort, smooth, clamp, mix } = K;
const LIEGT_Y = 1.0; // Körpermitte, wenn er platt im Weg liegt
const PI = Math.PI, G = 1.9, MITTE = 1.75 * G; // Größe; Höhe der Körpermitte über dem Ursprung des Modells

// Weiche Kurve durch Stützpunkte [t, …Werte] (kubisch, auch bei ungleichen Abständen ohne Ruck)
function kurve(p) {
  const n = p[0].length - 1;
  const steig = p.map((_, i) => Array.from({ length: n }, (_, k) => {
    if (!i || i === p.length - 1) return 0;
    return (p[i + 1][k + 1] - p[i - 1][k + 1]) / (p[i + 1][0] - p[i - 1][0]);
  }));
  return (t) => {
    if (t <= p[0][0]) return p[0].slice(1);
    if (t >= p.at(-1)[0]) return p.at(-1).slice(1);
    let i = 0;
    while (t >= p[i + 1][0]) i++;
    const dt = p[i + 1][0] - p[i][0], u = (t - p[i][0]) / dt, u2 = u * u, u3 = u2 * u;
    return Array.from({ length: n }, (_, k) => (2 * u3 - 3 * u2 + 1) * p[i][k + 1] + (u3 - 2 * u2 + u) * dt * steig[i][k] + (3 * u2 - 2 * u3) * p[i + 1][k + 1] + (u3 - u2) * dt * steig[i + 1][k]);
  };
}

export function baueDrache({ scene, level, Figur, vorlage, gltf, figurMat, lack, schatten, wolke, partikel, staubBei, seitlich, klaenge, szenen, publikum: PAL }) {
  const von = (art) => level.HINDERNISSE.filter((h) => h.art === art);
  const baelle = von('feuerball').map((h) => ({ ...h, r: h.was === 'links' ? -1 : 1 }));
  const [f1, f2] = baelle.map((h) => h.t), tS = von('schwanz')[0].t, tT = von('tiefflug')[0].t, tW = von('fluegel')[0].t, tP = von('drache')[0].t;
  const tAuftritt = level.DRACHE.von + 0.6, tDa = 60.2, tBruell = 60.8, tFall = tP - 1.8, sFall = S(tFall) + 10, sLiegt = S(tP) + 3.8, tWeg = tP + 0.72, tZiel = tP + 2.6;
  const sZiel = K.ENDE + 11.5, dZiel = -5.2, tFest = K.DAUER - 1.8;
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const punkt = (z, d, s, y) => z.set(K.pfadX(s) + d, K.pfadY(s) + K.deck(s) + y, -s);

  // ------------------------------------------------ Körper
  const V = vorlage(gltf, { Dragon_Main: '#1f9bff', Dragon_Secondary: '#eaf6ff', Dragon_Horn: '#ffc21a', Eye_Black: '#141020', Eye_White: '#ffffff' }, figurMat(0.36));
  const fig = new Figur(V, scene, G);
  fig.k.position.y = -MITTE; // dreht sich um die Körpermitte
  const knochen = {};
  fig.k.traverse((o) => { if (o.isBone) knochen[o.name.replace(/[._]/g, '')] = o; });
  // Wolkenmähne um Hals und Handgelenke
  fig.pose({ Flying_Idle: [1, 0.4] });
  fig.o.updateMatrixWorld(true);
  const bausch = (kn, x, y, z, r, i) => { const m = wolke(i, '#ffffff', '#cfe4ff'); m.position.set(x, y - MITTE, z); m.scale.setScalar(r); m.rotation.y = i * 1.3; fig.o.add(m); m.updateMatrixWorld(true); if (kn) kn.attach(m); };
  for (let i = 0; i < 9; i++) { const w = (i / 9) * 2 * PI; bausch(knochen.Torso, Math.sin(w) * 1.18, 3.15 + 0.12 * Math.cos(w * 2), -0.15 + Math.cos(w) * 0.85, 0.56 + 0.08 * (i % 3), i); }

  // ------------------------------------------------ Langer Schwanz mit Wolkenquaste
  const blau = lack('#1f9bff', 0.36), hell = lack('#eaf6ff', 0.4), GLIEDER = 22;
  const glieder = Array.from({ length: GLIEDER }, (_, i) => schatten(new THREE.Mesh(new THREE.SphereGeometry(mix(0.52, 0.2, i / GLIEDER), 24, 16), i % 4 === 3 ? hell : blau)));
  const quaste = Array.from({ length: 6 }, (_, i) => wolke(i, '#ffffff', '#cfe4ff'));
  scene.add(...glieder, ...quaste);

  // ------------------------------------------------ Flugbahn: [t, d, a, y, Nicken, Drehen, Rollen]
  const vorbei = kurve([[1.4, -14, -16, 17, 0.9, PI, 0], [2.6, -14, 0, 17, 0.9, PI, 0.1], [3.7, -13, 16, 17, 0.9, PI, 0], [5.0, -4, 75, 26, 0.8, PI, -0.2]]);
  const bruecke = kurve([[18.4, 40, 62, 16, 0.7, -1.0, -0.2], [20.2, 13, 27, 8.5, 0.6, -1.1, -0.45], [21.4, -4, 17, 6.2, 0.5, -1.4, -0.3], [23.4, -48, 30, 17, 0.6, -1.9, 0.4]]);
  const kampf = kurve([
    [tAuftritt, 20, 80, 34, 0.9, -0.2, 0.3], [59.1, 5, 34, 13, 0.7, -0.15, 0.3], [tDa, 0, 12.5, 3.2, -0.4, 0, 0], [60.7, 0, 11.5, 3.1, 0, 0, 0],
    [f1 - 1.7, 0, 10.5, 3.3, -0.1, 0, 0], [f1 - 1.2, 0, 10.5, 3.3, 0.15, 0, 0], [f1 + 0.6, 0, 11, 3.4, 0, 0, 0],
    [tS - 1.6, 0, 9.5, 3.4, 0, 0.3, 0], [tS - 0.9, 0.3, 7.6, 3.2, 0.1, PI, 0.1], [tS + 0.5, -0.3, 7.2, 3.3, 0.1, PI, -0.1], [tS + 1.3, 0, 11, 4, 0, 2 * PI, 0],
    [tT - 1.9, 0, 20, 6.5, 0.2, 2 * PI, 0], [tT - 1.1, 0, 13, 3.6, 1.0, 2 * PI, 0], [tT - 0.5, 0, 5.8, 2.4, 1.35, 2 * PI, 0], [tT, 0, 0.2, 2.35, 1.35, 2 * PI, 0], [tT + 0.5, 0, -6, 3.2, 1.2, 2 * PI, 0], [tT + 1.0, 1, -11, 8, 0.8, 2.6 * PI, 0],
    [tT + 1.9, 3, 4, 10.5, 0.9, 3 * PI, 0.2], [tW - 1.55, -3, 15, 6.5, 0.2, 3.6 * PI, 0.4], [tW - 0.95, -3.4, 8.4, 2.9, 0, 4 * PI, -0.22], [tW, -3.3, 1.2, 2.75, 0, 4 * PI, -0.25], [tW + 0.5, -3.4, -2.6, 2.9, 0, 4 * PI, -0.2],
    [tW + 1.1, -4, 2, 8.5, 0.6, 4.6 * PI, 0.3], [f2 - 1.7, -1, 10, 4.6, 0, 6 * PI, 0], [f2 - 1.2, 0, 10.5, 3.3, 0.15, 6 * PI, 0], [f2 + 0.4, 0, 11, 3.2, 0, 6 * PI, 0.05], [tFall - 0.5, 0.4, 10.4, 2.7, 0.2, 6 * PI, -0.12], [tFall, 0, 10, 2.9, 0.1, 6 * PI, 0.1],
  ]);
  // → { d, s, y, rx, ry, rz, platt, schnell, schlag (Flügel) }
  function koerper(t) {
    if (t < tFall) {
      const p = t < 5 ? vorbei(t) : t < 30 ? bruecke(t) : kampf(t), hover = t > tDa ? 1 : 0;
      const [d, abst, y, rx, ry, rz] = p;
      return { d: d + 0.25 * hover * Math.sin(t * 1.7) * (Math.abs(rx) < 0.3 ? 1 : 0), s: S(t) + abst, y: y + 0.14 * hover * Math.sin(t * 5), rx, ry, rz, platt: 0, schnell: smooth(0.35, 0.8, rx) };
    }
    if (t < tWeg) { // torkelt, plumpst quer auf den Weg und bleibt platt liegen
      const u = clamp((t - tFall) / 0.75);
      return { d: 0, s: mix(sFall, sLiegt, 1 - (1 - u) ** 2), y: mix(2.9, LIEGT_Y, u ** 2) + 1.4 * Math.sin(u * PI) + 0.3 * Math.abs(Math.sin(clamp((t - tFall - 0.75) / 0.35) * PI)), rx: 1.25 * smooth(0.1, 0.8, u), ry: 0, rz: 0.4 * Math.sin(u * PI), platt: 0.7 * smooth(0.75, 1, u), schnell: 0, liegt: smooth(0.6, 1, u) };
    }
    if (t < tZiel) { // rappelt sich auf und flattert links über das Kind hinweg zum Ziel
      const u = (t - tWeg) / (tZiel - tWeg);
      return { d: mix(0, dZiel, smooth(0, 0.2, u)), s: mix(sLiegt, sZiel, u ** 1.2), y: mix(LIEGT_Y, 3.3, smooth(0, 0.3, u)) + 4 * 6 * u * (1 - u), rx: 0.9 * smooth(0.1, 0.35, u) * (1 - smooth(0.7, 0.95, u)), ry: PI * smooth(0.05, 0.3, u) + PI * smooth(0.75, 1, u), rz: 0.2 * Math.sin(u * PI * 3), platt: 0.7 * (1 - smooth(0, 0.18, u)), schnell: 1 - smooth(0.7, 0.95, u) };
    }
    const speit = smooth(tFest - 0.3, tFest, t) * (0.5 + 0.5 * Math.sin((t - tFest) * 5.2)) ;
    return { d: dZiel, s: sZiel, y: 3.3 + 0.3 * Math.sin(t * 2.4), rx: -0.55 * smooth(tFest - 0.6, tFest, t) - 0.1 * speit, ry: 0.42, rz: 0.08 * Math.sin(t * 2), platt: 0, schnell: 0, froh: 1 };
  }

  const kopfRuck = (t) => Math.max(...baelle.map((h) => smooth(h.t - 2.0, h.t - 1.7, t) * (1 - smooth(h.t - 0.9, h.t - 0.6, t))));
  const bruell = (t) => smooth(tBruell - 0.2, tBruell + 0.1, t) * (1 - smooth(tBruell + 1.0, tBruell + 1.3, t));
  const nrP = level.HINDERNISSE.findIndex((h) => h.art === 'drache');
  szenen.push((t, _s, sp) => {
    const an = (t > 1.4 && t < 5) || (t > 18.4 && t < 23.4) || t > tAuftritt;
    fig.sicht(an);
    for (const m of glieder) m.visible = an;
    for (const m of quaste) m.visible = an;
    if (!an) return;
    const k = koerper(t), tTreffer = sp?.trefferZeit.get(nrP);
    if (tTreffer !== undefined) { // nicht übersprungen: Er hopst erschrocken nach links aus dem Weg
      const u = smooth(0, 0.3, t - tTreffer);
      k.d -= 6 * u; k.y += 2.2 * Math.sin(u * PI) + 0.6 * u; k.liegt = (k.liegt || 0) * (1 - u); k.platt *= 1 - 0.6 * u;
    }
    punkt(fig.o.position, k.d, k.s, k.y);
    fig.o.rotation.set(k.rx, k.ry, k.rz, 'YXZ');
    const p = k.platt;
    // platt: am Boden liegend flach gedrückt (der Körper ist nach vorn gekippt, seine Tiefe zeigt nach oben)
    fig.o.scale.set(1 + 0.18 * p, 1 + 0.1 * p, 1 - 0.55 * p);
    const ruck = kopfRuck(t), laut = bruell(t), fest = smooth(tW - 0.9, tW - 0.6, t) * (1 - smooth(tW + 0.3, tW + 0.6, t)), ohn = k.liegt || 0;
    const rest = Math.max(0, 1 - ruck - laut - ohn) * (1 - fest);
    fig.pose({
      Fast_Flying: [rest * k.schnell, t * 1.3], Flying_Idle: [rest * (1 - k.schnell) * (k.froh ? 0.4 : 1) + fest + ohn, fest ? mix((t * 1.25) % 1.5, 0.0, fest) : ohn ? mix((t * 1.25) % 1.5, 0.1, ohn) : t * 1.25],
      Yes: [k.froh ? 0.6 : laut * 0.3, t * 1.1], HitReact: [laut * 0.7, 0.18 + 0.05 * Math.sin(t * 30), true],
      Headbutt: [ruck, 0.45 + 0.75 * Math.max(...baelle.map((h) => clamp((t - h.t + 2.0) / 1.2) * (t < h.t ? 1 : 0))), true],
    });
    fig.o.updateMatrixWorld(true);

    // Schwanz: Bogen vom Rücken nach hinten; beim Fegen führt die Spitze quer über den Weg
    fig.o.localToWorld(a.set(0, -1.05, -0.55));
    fig.o.localToWorld(b.set(0.7 * Math.sin(t * 2.1), -2.0, -2.4));
    fig.o.localToWorld(c.set(1.5 * Math.sin(t * 2.1 - 0.9), -0.7, -4.3));
    const fegt = smooth(tS - 1.3, tS - 0.7, t) * (1 - smooth(tS + 0.45, tS + 0.9, t));
    if (fegt) {
      const u = smooth(tS - 0.55, tS + 0.42, t);
      punkt(v, mix(4.6, -4.8, u), S(tS) + 0.2, 0.5);
      c.lerp(v, fegt);
      punkt(v, mix(3.6, -3.0, u) * 0.75, S(tS) + 3.0, 0.55);
      b.lerp(v, fegt);
    }
    const liegt = k.liegt ? k.liegt * (1 - smooth(tWeg, tWeg + 0.2, t)) : 0;
    if (liegt) { // Schwanz liegt rechts neben ihm am Boden
      punkt(v, 2.2, k.s + 4.2, 0.5); b.lerp(v, liegt);
      punkt(v, 4.6, k.s + 1.6 + 0.3 * Math.sin(t * 3), 0.5); c.lerp(v, liegt);
    }
    const boden = (m, r) => { m.position.y = Math.max(m.position.y, K.laufY(m.position.x - K.pfadX(-m.position.z), -m.position.z) + r * 0.8); };
    glieder.forEach((m, i) => {
      const u = i / (GLIEDER - 1), w = 1 - u;
      m.position.set(w * w * a.x + 2 * w * u * b.x + u * u * c.x, w * w * a.y + 2 * w * u * b.y + u * u * c.y, w * w * a.z + 2 * w * u * b.z + u * u * c.z);
      boden(m, 0.4);
    });
    quaste.forEach((m, i) => { const w = i * 1.257; m.position.copy(glieder.at(-1).position).add(v.set(i ? Math.sin(w) * 0.34 : 0, i ? Math.cos(w) * 0.26 : 0.05, i ? 0.2 * Math.cos(w * 2) : 0)); m.scale.setScalar(i ? 0.42 : 0.55); boden(m, 0.45); m.rotation.set(0, w + t, 0); });
  });

  // ------------------------------------------------ Feuerbälle: aus dem Maul auf eine Seite des Weges
  const glut = (f, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(f).multiplyScalar(k), toneMapped: false });
  const flammeGeo = new THREE.LatheGeometry(new THREE.SplineCurve([[0.001, -0.5], [0.42, -0.25], [0.46, 0.1], [0.2, 0.65], [0.001, 1.2]].map((p) => new THREE.Vector2(...p))).getPoints(24), 28);
  for (const h of baelle) {
    const ab = h.t - 1.62, auf = h.t - 1.05, ball = new THREE.Group(), kern = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 5), glut('#ffd23a', 1.25)), flammen = [];
    ball.add(kern);
    for (let i = 0; i < 11; i++) {
      const w = (i / 10) * 2 * PI, m = new THREE.Mesh(flammeGeo, glut(['#ff5a1f', '#ff8a1f', '#ff3b2e'][i % 3], 1.15));
      m.position.set(i < 10 ? Math.sin(w) * 0.55 : 0, i < 10 ? 0.1 : 0.45, i < 10 ? Math.cos(w) * 0.5 - 0.25 : -0.35);
      m.userData.w = w;
      ball.add(m);
      flammen.push(m);
    }
    const gesicht = new THREE.Group(); // grimmiges Gesicht, damit klar ist: ausweichen
    for (const x of [-0.24, 0.24]) {
      const auge = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), glut('#3a0c0c', 1)), braue = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.26, 4, 10), auge.material);
      auge.position.set(x, 0.12, 0.62); auge.scale.set(1, 1.35, 0.6);
      braue.position.set(x, 0.36, 0.62); braue.rotation.z = PI / 2 + Math.sign(x) * 0.45;
      gesicht.add(auge, braue);
    }
    ball.add(gesicht);
    scene.add(ball);
    const s0 = S(ab) + 9.2, dB = -h.r * 1.4;
    szenen.push((t) => {
      if (!(ball.visible = t > ab && t < h.t + 0.45)) return;
      const u = clamp((t - ab) / (auf - ab)), huepf = 0.3 * Math.abs(Math.sin(Math.max(0, t - auf) * 9)) * Math.exp(-Math.max(0, t - auf) * 4);
      punkt(ball.position, mix(0, dB, u), mix(s0, S(h.t) + 0.1, u), mix(4.3, 0.95, u ** 1.7) + huepf);
      ball.scale.setScalar(mix(0.45, 1.3, smooth(0, 0.8, u)));
      flammen.forEach((m, i) => { m.scale.set(1, 1 + 0.35 * Math.sin(t * 17 + i * 2.4), 1); m.rotation.set(0, 0, -0.35 * Math.sin(m.userData.w)); });
    });
    seitlich({ ...h, art: 'pilze', vorn: 1.0 }, 1.0);
    partikel.stoss('funke', ab, punkt(v, 0, s0 - 0.6, 4.2), { n: 40, v: [5, -2, 3], g: 3, leben: 0.6, gr: 0.16, farben: ['#ffd23a', '#ff8a1f'], hell: 3 });
    for (let t = auf; t < h.t + 0.3; t += 0.05) partikel.stoss('funke', t, punkt(v, dB, S(h.t), 1.3), { n: 3, v: [1.4, 2, 5], g: -1, leben: 0.6, gr: 0.13, farben: ['#ffd23a', '#ff8a1f', '#ff5a1f'], hell: 2.6, streu: 0.7 });
    staubBei(auf, dB, S(h.t), 30, 0.7);
    klaenge.push({ t: ab, k: 'knall' }, { t: auf, k: 'crash' });
  }

  // ------------------------------------------------ Wolken, Sterne, Feuerwerk
  const weiss = ['#ffffff', '#f2f8ff', '#e4f0ff'], wolkig = (t, p, o) => partikel.stoss('staub', t, p, { farben: weiss, hell: 1.7, ...o });
  for (let t = tAuftritt; t < tDa - 0.35; t += 0.05) { const k = koerper(t); wolkig(t, punkt(v, k.d, k.s, k.y), { n: 2, v: [1, -0.5, 1], g: 0, leben: 1.0, gr: 0.8, streu: 0.8 }); }
  for (let i = 0; i < 4; i++) wolkig(tDa + i * 0.06, ort(v, 0, S(tDa + 0.4) + 11, 0.4), { n: 14, v: [11, 0.2, 1.4], g: 0.5, leben: 1.1, gr: 0.75, brems: 1.5, streu: 0.8 });
  for (let t = tBruell; t < tBruell + 1.1; t += 0.07) wolkig(t, punkt(v, 0, S(t) + 9.4, 4.0), { n: 3, v: [7, -1.5, 2], g: 0, leben: 0.45, gr: 0.28, brems: 1, drift: [0, 0, 5] });
  for (let i = 0; i < 12; i++) { const u = i / 11; staubBei(tS - 0.5 + u * 0.85, mix(4.4, -4.4, smooth(0, 1, u)), S(tS) + 0.2, 8, 0.42); }
  for (let t = tT - 0.9; t < tT + 0.2; t += 0.07) { const k = koerper(t); for (const x of [-1, 1]) wolkig(t, ort(v, x * 2.6, k.s, 0.15), { n: 4, v: [2.6, 0.6, 2.2], g: 1.2, leben: 0.7, gr: 0.4, streu: 0.35 }); }
  for (const x of [-1, 1]) wolkig(tFall + 0.7, ort(v, x * 2.2, sLiegt, 0.2), { n: 26, v: [5, 0.5, 2], g: 1.5, leben: 0.8, gr: 0.6, brems: 1.5, streu: 0.6 });
  for (let t = tFall + 0.8; t < tP; t += 0.12) { const w = t * 5; partikel.stoss('stern', t, punkt(v, 1.3 * Math.cos(w), sLiegt - 1.5, 1.7 + 0.2 * Math.sin(w)), { n: 1, v: [0.2, 0.2, 0.5], g: 0.4, leben: 0.7, gr: 0.24, farben: ['#ffe27a', '#ffd23a'], streu: 0.05 }); }
  partikel.stoss('stern', tWeg, ort(v, 0, sLiegt + 1, 1), { n: 60, v: [8, 5, 12], g: 9, leben: 1.3, gr: 0.28, farben: ['#ffe27a', '#fff4c4', '#8fe0ff'] });
  for (let t = tWeg; t < tZiel; t += 0.06) { const k = koerper(t); wolkig(t, punkt(v, k.d, k.s, k.y - 0.5), { n: 2, v: [1, -0.5, 1], g: 0, leben: 0.9, gr: 0.6, streu: 0.6 }); }
  for (let k = 0; k < 12; k++) { // aus dem Maul in den Himmel
    const t0 = tFest + k * 0.6, T = 0.75, p0 = punkt(new THREE.Vector3(), dZiel + 0.5, sZiel - 1.2, 5.6), p1 = p0.clone().add(new THREE.Vector3(3 + 9 * ((k * 0.618) % 1), 11 + 5 * ((k * 0.377) % 1), -6 - 5 * ((k * 0.73) % 1)));
    const f = PAL[k % PAL.length];
    for (let j = 0; j < 16; j++) { const u = j / 16; partikel.stoss('funke', t0 + u * T, v.lerpVectors(p0, p1, u), { n: 3, v: [0.5, -0.6, 0.4], g: 1.5, leben: 0.45, gr: 0.2 - 0.08 * u, farben: ['#ffe9a8', f], hell: 2.8, streu: 0.1 }); }
    partikel.stoss('funke', t0 + T, p1, { n: 130, v: [10, 0, 0], kugel: true, g: 2.4, leben: 1.5, gr: 0.24, farben: [f, f, '#ffffff'], hell: 3.2, brems: 1.7, streu: 0.05 });
    if (k < 6) klaenge.push({ t: t0 + T, k: 'knall' });
  }
  for (const [t, k] of [[tDa, 'crash'], [tBruell, 'crash'], [tS - 0.4, 'knall'], [tT - 0.5, 'knall'], [tFall + 0.7, 'crash']]) klaenge.push({ t, k });

  const stoesse = [[tDa, 1.0], [f1 - 1.05, 0.7], [f2 - 1.05, 0.7], [tT - 0.1, 0.7], [tFall + 0.7, 1.2]];
  const fenster = (t, a0, a1, b0, b1) => smooth(a0, a1, t) * (1 - smooth(b0, b1, t));
  return {
    beben: (t) => 0.9 * bruell(t) + stoesse.reduce((x, [ts, w]) => x + (t > ts ? w * Math.exp(-(t - ts) * 6) : 0), 0),
    // Blick der Kamera zum Drachen anheben (m am Zielpunkt)
    blick: (t) => 0.7 * fenster(t, 3.3, 3.8, 4.0, 4.4) + 1.3 * fenster(t, 19.4, 20.4, 22.4, 23.4) + 1.1 * fenster(t, tAuftritt, 59.4, f1 - 1.6, f1 - 1.0) + 1.3 * fenster(t, tT - 1.0, tT - 0.4, tT + 0.3, tT + 0.9),
  };
}
