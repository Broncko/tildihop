import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeatureExtractor } from '../js/pose/features.js';
import { createJumpDetector } from '../js/gestures/jump.js';

// Synthetisches Skelett: Torso-Länge 0.2 (Bildhöhe), Hüfte y=0.6 im Stand.
// y nach unten; "hipUp" in Torso-Längen nach oben.
function pose({ hipUp = 0, shoulderUp = hipUp, wristUp = 0, vis = 1, shVis = vis } = {}) {
  const hipY = 0.6 - hipUp * 0.2;
  const shY = 0.4 - shoulderUp * 0.2;
  const wrY = 0.5 - wristUp * 0.2;
  const lm = new Array(33).fill(null).map(() => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const set = (i, x, y, v) => (lm[i] = { x, y, visibility: v });
  set(11, 0.45, shY, shVis); set(12, 0.55, shY, shVis);
  set(15, 0.4, wrY, 1); set(16, 0.6, wrY, 1);
  set(23, 0.47, hipY, vis); set(24, 0.53, hipY, vis);
  set(27, 0.47, 0.9, 1); set(28, 0.53, 0.9, 1);
  return lm;
}

// Spielt eine Folge von Posen mit gegebener Framerate ab, liefert Auslöse-Zeitpunkte.
function run(frames, fps, { calibFrames = fps * 2 } = {}) {
  const fx = createFeatureExtractor({ aspect: 1 });
  const jd = createJumpDetector();
  const dt = 1000 / fps;
  let t = 0;
  const hits = [];
  const feed = (p) => {
    const f = fx.update(p, t);
    const e = jd.update(f);
    if (e) hits.push({ t, ...e });
    t += dt;
    return f;
  };
  for (let i = 0; i < calibFrames; i++) feed(pose());
  for (const p of frames) feed(p);
  return hits;
}

// Sprung: schneller Anstieg (~0.16 s), Flug, Landung. Höhe 0.6 Torso-Längen.
function jumpFrames(fps, { peak = 0.6, riseS = 0.16, fallS = 0.2 } = {}) {
  const out = [];
  const n1 = Math.round(riseS * fps);
  const n2 = Math.round(fallS * fps);
  for (let i = 1; i <= n1; i++) out.push(pose({ hipUp: (peak * i) / n1 }));
  for (let i = 1; i <= n2; i++) out.push(pose({ hipUp: peak * (1 - i / n2) }));
  for (let i = 0; i < fps; i++) out.push(pose()); // Stand
  return out;
}

for (const fps of [15, 30]) {
  test(`echter Sprung löst genau einmal aus (${fps} fps)`, () => {
    const hits = run(jumpFrames(fps), fps);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].type, 'JUMP');
  });

  test(`zwei getrennte Sprünge lösen zweimal aus (${fps} fps)`, () => {
    const hits = run([...jumpFrames(fps), ...jumpFrames(fps)], fps);
    assert.equal(hits.length, 2);
  });

  test(`Armwedeln ohne Hüftbewegung löst nicht aus (${fps} fps)`, () => {
    const frames = [];
    for (let i = 0; i < fps * 2; i++) frames.push(pose({ wristUp: i % 2 ? 1.5 : -0.5, shoulderUp: 0 }));
    assert.equal(run(frames, fps).length, 0);
  });

  test(`langsames Aufrichten/Anheben löst nicht aus (${fps} fps)`, () => {
    const frames = [];
    const n = fps * 2; // 0.6 Torso-Längen in 2 s = 0.3/s
    for (let i = 1; i <= n; i++) frames.push(pose({ hipUp: (0.6 * i) / n }));
    for (let i = 0; i < fps; i++) frames.push(pose({ hipUp: 0.6 }));
    assert.equal(run(frames, fps).length, 0);
  });

  test(`Nachwippen bei der Landung löst nicht doppelt aus (${fps} fps)`, () => {
    const frames = [...jumpFrames(fps, { fallS: 0.2 })];
    // Wippen: kleine Auf-/Ab-Bewegung nach der Landung
    for (let i = 0; i < fps; i++) frames.push(pose({ hipUp: 0.12 * Math.sin(i) }));
    assert.equal(run(frames, fps).length, 1);
  });

  test(`Hüfte nicht sichtbar → kein Auslösen, kurze Verluste stören nicht (${fps} fps)`, () => {
    const frames = [];
    for (let i = 0; i < fps; i++) frames.push(pose({ hipUp: 0.6, vis: 0 }));
    assert.equal(run(frames, fps).length, 0);
  });

  test(`Schultern verlassen mitten im Sprung das Bild → Sprung zählt trotzdem (${fps} fps)`, () => {
    const frames = jumpFrames(fps).map((p, i) => {
      const hipY = p[23].y;
      return hipY < 0.5 ? pose({ hipUp: (0.6 - hipY) / 0.2, shVis: 0 }) : p;
    });
    assert.equal(run(frames, fps).length, 1);
  });
}

test('Kalibrierung: während der Messung keine Auslösung, danach schon', () => {
  const fx = createFeatureExtractor({ aspect: 1 });
  const f = fx.update(pose(), 0);
  assert.equal(f.calibrating, true);
  assert.equal(f.valid, false);
});

test('längerer Verlust startet die Kalibrierung neu', () => {
  const fx = createFeatureExtractor({ aspect: 1 });
  let f;
  for (let t = 0; t <= 2000; t += 50) f = fx.update(pose(), t);
  assert.equal(f.valid, true);
  for (let t = 2050; t <= 4500; t += 50) f = fx.update(null, t);
  f = fx.update(pose(), 4550);
  assert.equal(f.calibrating, true);
});

test('Abstandsunabhängig: halber Maßstab liefert dieselbe Lift-Größe', () => {
  const scale = (p, k) => p.map((l) => ({ ...l, y: 0.5 + (l.y - 0.5) * k, x: 0.5 + (l.x - 0.5) * k }));
  const run1 = (k) => {
    const fx = createFeatureExtractor({ aspect: 1 });
    let t = 0, f;
    for (; t < 2000; t += 50) f = fx.update(scale(pose(), k), t);
    for (let i = 1; i <= 4; i++, t += 50) f = fx.update(scale(pose({ hipUp: 0.15 * i }), k), t);
    return f.hipLift;
  };
  assert.ok(Math.abs(run1(1) - run1(0.5)) < 0.02);
});

// ---- Realistische Fälle ----

// Läuft eine Folge mit gegebener Framerate und liefert Treffer-Zeitpunkte.
function runSeq(fps, build) {
  const fx = createFeatureExtractor({ aspect: 1 });
  const jd = createJumpDetector();
  const dt = 1000 / fps;
  let t = 0;
  const hits = [];
  const feed = (p) => {
    const e = jd.update(fx.update(p, t));
    if (e) hits.push(t);
    t += dt;
  };
  build(feed, fps);
  return hits;
}

// Ballistischer Hüpfer: kurze Hocke, dann Flug mit g (Torso-Längen/s²).
function hop(fps, { height, crouch = 0.1, crouchS = 0.15, base = 0 }) {
  const g = 25;
  const vTake = Math.sqrt(2 * g * height);
  const flight = (2 * vTake) / g;
  const out = [];
  for (let i = 1; i <= Math.round(crouchS * fps); i++)
    out.push(pose({ hipUp: base - (crouch * i) / Math.round(crouchS * fps) }));
  for (let i = 1; i <= Math.round(flight * fps); i++) {
    const tt = i / fps;
    out.push(pose({ hipUp: base + Math.max(0, vTake * tt - 0.5 * g * tt * tt) }));
  }
  for (let i = 0; i < fps; i++) out.push(pose({ hipUp: base }));
  return out;
}

for (const fps of [15, 30]) {
  for (const height of [0.2, 0.3, 0.45]) {
    test(`kleiner Hüpfer (${height} Torso) wird erkannt (${fps} fps)`, () => {
      const hits = runSeq(fps, (feed) => {
        for (let i = 0; i < fps * 2; i++) feed(pose());
        hop(fps, { height }).forEach(feed);
      });
      assert.equal(hits.length, 1);
    });
  }

  for (const shift of [0.3, -0.3]) {
    test(`Schritt vor/zurück (${shift} Torso) → keine Fehlauslösung, danach Sprung ok (${fps} fps)`, () => {
      let seed = 1;
      const jitter = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.04;
      const hits = runSeq(fps, (feed) => {
        for (let i = 0; i < fps * 2; i++) feed(pose());
        // Schritt dauert ca. 1 s (kein Teleport), danach 5 s ruhig mit Zittern
        for (let i = 0; i < fps * 6; i++) {
          const k = Math.min(1, i / fps);
          feed(pose({ hipUp: shift * k + jitter(), shoulderUp: shift * k + jitter() }));
        }
        hop(fps, { height: 0.4, base: shift }).forEach(feed);
      });
      assert.equal(hits.length, 1, `Treffer: ${hits.length}`);
    });
  }
}
