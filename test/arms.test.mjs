import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeatureExtractor } from '../js/pose/features.js';
import { createJumpDetector } from '../js/gestures/jump.js';
import { createDuckDetector } from '../js/gestures/duck.js';
import { createArmsDetector } from '../js/gestures/arms.js';
import { createSteerDetector, steerValue } from '../js/gestures/steer.js';
import { createGestureEngine } from '../js/gestures/index.js';
import { GESTURE_TYPES } from '../js/gestures/types.js';
import { GAMES } from '../js/games/index.js';
import { pose } from './helpers.mjs';

// Spielt Posen ab (erst 2 s Stand zur Kalibrierung) mit allen vier Detektoren wie in play.js.
// Zittern: jede Landmarke ±jitter/2 (Bildhöhe), zusätzlich Hüfte/Schultern wie in duck.test.
function run(fps, build, { jitter = 0.006, aspect = 1 } = {}) {
  const fx = createFeatureExtractor({ aspect });
  const events = [];
  const arms = createArmsDetector();
  const steer = createSteerDetector({ arms });
  const engine = createGestureEngine(
    [createJumpDetector(), createDuckDetector(), arms, steer],
    (e) => events.push({ ...e, t }),
  );
  const dt = 1000 / fps;
  let t = 0;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * jitter;
  let last = null;
  const feed = (opts = {}) => {
    const lm = pose({ aspect, ...opts }).map((p) => ({ ...p, x: p.x + rnd(), y: p.y + rnd() }));
    last = fx.update(lm, t);
    engine.update(last);
    t += dt;
  };
  for (let i = 0; i < fps * 2; i++) feed();
  const tStart = t;
  build(feed, fps);
  return { events, tStart, tEnd: t, last: () => last, arms, steer };
}

const steers = (ev) => ev.filter((e) => e.type === 'STEER');
const lastSteer = (ev) => steers(ev).at(-1)?.value;
const armStates = (ev) =>
  ev.filter((e) => e.type === 'ARMS_OUT').map((e) => e.active).filter((v, i, a) => i === 0 || v !== a[i - 1]);
const count = (ev, type) => ev.filter((e) => e.type === type).length;
const hold = (feed, fps, secs, o) => {
  for (let i = 0; i < Math.round(secs * fps); i++) feed(o);
};
const ramp = (feed, fps, from, to, secs, mk) => {
  const n = Math.max(1, Math.round(secs * fps));
  for (let i = 1; i <= n; i++) feed(mk(from + ((to - from) * i) / n));
};

// ---- Konvention, Kennlinie ----

test('Vokabular: ARMS_OUT ist Zustand, STEER kontinuierlich; Jump\'n\'Run deklariert beide nicht', () => {
  assert.equal(GESTURE_TYPES.ARMS_OUT.kind, 'state');
  assert.equal(GESTURE_TYPES.STEER.kind, 'continuous');
  const g = GAMES.get('jumpnrun').gestures;
  assert.ok(!g.includes('ARMS_OUT') && !g.includes('STEER'));
});

test('Vorzeichen: rechte Schulter des Kindes (12, im Kamerabild links) tiefer → tiltDeg > 0', () => {
  // Rohe Landmarken ohne Hilfsfunktion. Kamerabild ungespiegelt: rechte Körperseite bei kleinem x.
  const lm = new Array(33).fill(null).map(() => ({ x: 0.5, y: 0.5, visibility: 0 }));
  lm[11] = { x: 0.6, y: 0.35, visibility: 1 }; // linke Schulter, oben
  lm[12] = { x: 0.4, y: 0.45, visibility: 1 }; // rechte Schulter, tiefer → Kind kippt nach rechts
  lm[23] = { x: 0.53, y: 0.6, visibility: 1 };
  lm[24] = { x: 0.47, y: 0.6, visibility: 1 };
  const f1 = createFeatureExtractor({ aspect: 1 }).update(lm, 0);
  assert.equal(f1.tiltSource, 'shoulder');
  assert.ok(Math.abs(f1.tiltDeg - 26.57) < 0.1, `tilt ${f1.tiltDeg}`);
  // Hochformat 3:4: x-Abstand schrumpft auf 0,15 Bildhöhen → steilerer Winkel.
  const f2 = createFeatureExtractor({ aspect: 3 / 4 }).update(lm, 0);
  assert.ok(Math.abs(f2.tiltDeg - 33.69) < 0.1, `tilt ${f2.tiltDeg}`);
  // Spiegelbild (linke Seite tiefer) → negativ.
  const mirrored = lm.map((p) => ({ ...p }));
  mirrored[11].y = 0.45;
  mirrored[12].y = 0.35;
  assert.ok(createFeatureExtractor({ aspect: 1 }).update(mirrored, 0).tiltDeg < -26);
});

test('Kennlinie: Totzone ±5°, linear bis ±30°, begrenzt', () => {
  assert.equal(steerValue(0), 0);
  assert.equal(steerValue(4.9), 0);
  assert.equal(steerValue(-5), 0);
  assert.equal(steerValue(10), 0.2);
  assert.equal(steerValue(-10), -0.2);
  assert.equal(steerValue(30), 1);
  assert.equal(steerValue(-45), -1);
});

test('Hilfsfunktion: Neigung des Skeletts ergibt passenden tiltDeg (auch Hochformat)', () => {
  for (const aspect of [1, 3 / 4]) {
    for (const tilt of [-30, -10, 10, 30]) {
      const f = createFeatureExtractor({ aspect }).update(pose({ armUp: 0, tilt, aspect }), 0);
      assert.ok(Math.abs(f.tiltDeg - tilt) < 0.01, `aspect ${aspect} tilt ${tilt}: ${f.tiltDeg}`);
      assert.equal(f.tiltSource, 'wrist');
      assert.ok(Math.abs(f.armSpan - 1.1) < 0.01, `armSpan ${f.armSpan}`);
      assert.ok(Math.abs(f.armHeight) < 0.01, `armHeight ${f.armHeight}`);
    }
  }
});

// ---- Ablauf mit Framerate und Zittern ----

for (const fps of [15, 30]) {
  for (const aspect of [1, 3 / 4]) {
    const tag = `${fps} fps, aspect ${aspect.toFixed(2)}`;

    for (const [tilt, want] of [[10, 0.2], [-10, -0.2], [30, 1], [-30, -1]]) {
      test(`Arme ausgebreitet, Neigung ${tilt}° → STEER ≈ ${want} (${tag})`, () => {
        const r = run(fps, (feed) => {
          ramp(feed, fps, -90, 0, 0.4, (a) => ({ armUp: a }));
          ramp(feed, fps, 0, tilt, 0.3, (x) => ({ armUp: 0, tilt: x }));
          hold(feed, fps, 1.5, { armUp: 0, tilt });
        }, { aspect });
        assert.deepEqual(armStates(r.events), [true]);
        const v = lastSteer(r.events);
        assert.ok(Math.abs(v - want) <= 0.06, `STEER ${v}, erwartet ${want}`);
        assert.equal(count(r.events, 'JUMP'), 0);
        assert.equal(count(r.events, 'DUCK'), 0);
      });
    }

    test(`Totzone: ±3° bei ausgebreiteten Armen → STEER 0 (${tag})`, () => {
      for (const tilt of [3, -3]) {
        const r = run(fps, (feed) => {
          ramp(feed, fps, -90, 0, 0.4, (a) => ({ armUp: a, tilt }));
          hold(feed, fps, 2, { armUp: 0, tilt });
        }, { aspect });
        assert.deepEqual(armStates(r.events), [true]);
        assert.ok(steers(r.events).length > 0);
        assert.ok(steers(r.events).every((e) => e.value === 0), JSON.stringify(steers(r.events)));
      }
    });

    test(`Arme unten + Neigung 20° → kein ARMS_OUT, kein STEER ≠ 0 (${tag})`, () => {
      const r = run(fps, (feed) => {
        ramp(feed, fps, 0, 20, 0.3, (x) => ({ armUp: -85, tilt: x }));
        hold(feed, fps, 2, { armUp: -85, tilt: 20 });
        hold(feed, fps, 1, { tilt: -20 }); // hängende Arme der Grundpose
      }, { aspect });
      assert.deepEqual(armStates(r.events), []);
      assert.ok(steers(r.events).every((e) => e.value === 0));
    });

    test(`Arme senken → ARMS_OUT endet, STEER fällt auf 0 und verstummt (${tag})`, () => {
      const r = run(fps, (feed) => {
        hold(feed, fps, 1, { armUp: 0, tilt: 25 });
        ramp(feed, fps, 0, -85, 0.3, (a) => ({ armUp: a, tilt: 25 }));
        hold(feed, fps, 2, { armUp: -85 });
      }, { aspect });
      assert.deepEqual(armStates(r.events), [true, false]);
      assert.equal(lastSteer(r.events), 0);
      const late = r.events.filter((e) => e.t > r.tEnd - 1000);
      assert.equal(late.length, 0, `noch ${late.length} Nachrichten in der letzten Sekunde`);
    });

    test(`Hände außerhalb des Bildes: Ellbogen genügen für ARMS_OUT und Neigung (${tag})`, () => {
      for (const [tilt, want] of [[20, 0.6], [-20, -0.6]]) {
        const r = run(fps, (feed) => {
          ramp(feed, fps, -90, 0, 0.4, (a) => ({ armUp: a, wristVis: 0 }));
          ramp(feed, fps, 0, tilt, 0.3, (x) => ({ armUp: 0, tilt: x, wristVis: 0 }));
          hold(feed, fps, 1.5, { armUp: 0, tilt, wristVis: 0 });
        }, { aspect });
        assert.deepEqual(armStates(r.events), [true]);
        assert.equal(r.last().tiltSource, 'elbow');
        const v = lastSteer(r.events);
        assert.ok(Math.abs(v - want) <= 0.08, `STEER ${v}, erwartet ${want}`);
      }
    });

    test(`Arme ganz außerhalb: Neigung kommt aus der Schulterlinie (${tag})`, () => {
      const r = run(fps, (feed) => hold(feed, fps, 0.5, { armUp: 0, tilt: 20, wristVis: 0, elbowVis: 0 }), { aspect });
      const f = r.last();
      assert.equal(f.tiltSource, 'shoulder');
      assert.ok(Math.abs(f.tiltDeg - 20) < 2, `tilt ${f.tiltDeg}`);
      assert.equal(f.armSpan, null);
    });

    test(`nur mit den Armen kippen (Oberkörper gerade): ARMS_OUT bleibt, Vorzeichen stimmt (${tag})`, () => {
      const r = run(fps, (feed) => {
        hold(feed, fps, 1, { armUp: 0 });
        ramp(feed, fps, 0, 25, 0.3, (x) => ({ armUpL: x, armUpR: -x })); // linke Hand hoch, rechte runter
        hold(feed, fps, 1.5, { armUpL: 25, armUpR: -25 });
      }, { aspect });
      assert.deepEqual(armStates(r.events), [true]);
      assert.ok(lastSteer(r.events) > 0.4, `STEER ${lastSteer(r.events)}`);
    });
  }

  // ---- Keine Fehlauslösung ----

  test(`Springen löst kein ARMS_OUT aus (${fps} fps)`, () => {
    const r = run(fps, (feed) => {
      const g = 25, v = Math.sqrt(2 * g * 0.4), flight = (2 * v) / g;
      for (let k = 0; k < 3; k++) {
        ramp(feed, fps, 0, -0.15, 0.15, (x) => ({ hipUp: x }));
        for (let i = 1; i <= Math.round(flight * fps); i++) {
          const tt = i / fps;
          const up = Math.max(0, v * tt - 0.5 * g * tt * tt);
          feed({ hipUp: up, armUp: -60 + 40 * Math.sin(Math.PI * (i / (flight * fps))) }); // Arme schwingen mit
        }
        hold(feed, fps, 0.6, {});
      }
    });
    assert.ok(count(r.events, 'JUMP') >= 1);
    assert.deepEqual(armStates(r.events), []);
    assert.equal(count(r.events, 'STEER'), 0);
  });

  test(`Ducken löst kein ARMS_OUT aus (${fps} fps)`, () => {
    const r = run(fps, (feed) => {
      ramp(feed, fps, 0, -0.4, 0.4, (v) => ({ hipUp: v, shoulderUp: v * 1.75 }));
      hold(feed, fps, 3, { hipUp: -0.4, shoulderUp: -0.7, armUp: -50 }); // Arme vor dem Körper/schräg
      ramp(feed, fps, -0.4, 0, 0.3, (v) => ({ hipUp: v, shoulderUp: v * 1.75 }));
      hold(feed, fps, 1, {});
    });
    assert.deepEqual(r.events.filter((e) => e.type === 'DUCK').map((e) => e.active).filter((v, i, a) => i === 0 || v !== a[i - 1]), [true, false]);
    assert.deepEqual(armStates(r.events), []);
  });

  for (const hz of [1.5, 3]) {
    test(`Armwedeln (±70°, ${hz} Hz) löst kein ARMS_OUT aus (${fps} fps)`, () => {
      const r = run(fps, (feed, f) => {
        for (let i = 0; i < f * 4; i++) feed({ armUp: 70 * Math.sin((2 * Math.PI * hz * i) / f) });
      });
      assert.deepEqual(armStates(r.events), []);
      assert.equal(count(r.events, 'JUMP'), 0);
    });
  }

  test(`altes Armwedeln (Hände vor dem Körper) löst kein ARMS_OUT aus (${fps} fps)`, () => {
    const r = run(fps, (feed) => {
      for (let i = 0; i < fps * 3; i++) feed({ wristUp: i % 2 ? 1.5 : -0.5 });
    });
    assert.deepEqual(armStates(r.events), []);
  });

  test(`Jubeln (Arme schräg nach oben, V) ist kein ARMS_OUT (${fps} fps)`, () => {
    const r = run(fps, (feed) => hold(feed, fps, 2, { armUp: 45 }));
    assert.deepEqual(armStates(r.events), []);
  });

  test(`ausgebreitete Arme mit starkem Kippen (±35°, schnelle Wechsel, 6 s) lösen weder JUMP noch DUCK aus (${fps} fps)`, () => {
    const r = run(fps, (feed) => {
      ramp(feed, fps, -90, 0, 0.4, (a) => ({ armUp: a }));
      for (let k = 0; k < 4; k++) {
        ramp(feed, fps, -35, 35, 0.3, (x) => ({ armUp: 0, tilt: x }));
        hold(feed, fps, 0.6, { armUp: 0, tilt: 35 });
        ramp(feed, fps, 35, -35, 0.3, (x) => ({ armUp: 0, tilt: x }));
        hold(feed, fps, 0.3, { armUp: 0, tilt: -35 });
      }
      hold(feed, fps, 2, { armUp: 0, tilt: 35 });
    });
    assert.equal(count(r.events, 'JUMP'), 0);
    assert.equal(count(r.events, 'DUCK'), 0);
    assert.deepEqual(armStates(r.events), [true]);
  });

  // ---- Nachrichtenrate ----

  test(`Stillstand ohne Geste: höchstens 5 Nachrichten/s (${fps} fps)`, () => {
    const r = run(fps, (feed) => hold(feed, fps, 5, {}), { jitter: 0.01 });
    const n = r.events.filter((e) => e.t >= r.tStart).length;
    assert.ok(n / 5 <= 5, `${n} Nachrichten in 5 s`);
  });

  test(`Arme ruhig ausgebreitet (15°, Zittern): STEER nur als Heartbeat, ≤ 5/s (${fps} fps)`, () => {
    const r = run(fps, (feed) => {
      hold(feed, fps, 1, { armUp: 0, tilt: 15 });
      hold(feed, fps, 5, { armUp: 0, tilt: 15 });
    }, { jitter: 0.01 });
    const from = r.tStart + 1000;
    const s = steers(r.events).filter((e) => e.t >= from).length;
    const a = count(r.events.filter((e) => e.t >= from), 'ARMS_OUT');
    assert.ok(s <= 26, `${s} STEER in 5 s`);
    assert.ok(a <= 26, `${a} ARMS_OUT in 5 s`);
  });

  test(`Kippen in Bewegung (±30°, 1 Hz): STEER höchstens 20/s, Abstand ≥ 50 ms (${fps} fps)`, () => {
    const r = run(fps, (feed, f) => {
      hold(feed, fps, 0.5, { armUp: 0 });
      for (let i = 0; i < f * 4; i++) feed({ armUp: 0, tilt: 30 * Math.sin((2 * Math.PI * i) / f) });
    });
    const s = steers(r.events).filter((e) => e.t >= r.tStart + 500);
    for (let i = 1; i < s.length; i++) assert.ok(s[i].t - s[i - 1].t >= 50 - 1e-6, `Abstand ${s[i].t - s[i - 1].t} ms`);
    for (let w = r.tStart + 500; w + 1000 <= r.tEnd; w += 100) {
      const n = s.filter((e) => e.t >= w && e.t < w + 1000).length;
      assert.ok(n <= 20, `${n} STEER in 1 s`);
    }
    assert.ok(s.length / 4 >= 5, 'bei Bewegung soll häufiger als der Heartbeat gesendet werden');
  });
}

// ---- reset() ----

test('reset() meldet Ende von ARMS_OUT und STEER 0', () => {
  const arms = createArmsDetector();
  const steer = createSteerDetector({ arms });
  const f = (t) => ({ t, armSpan: 1, armHeight: 0, tiltDeg: 20 });
  for (let t = 0; t <= 400; t += 50) {
    arms.update(f(t));
    steer.update(f(t));
  }
  assert.equal(arms.active, true);
  assert.ok(steer.value > 0.5);
  assert.deepEqual(arms.reset(), { type: 'ARMS_OUT', active: false });
  assert.deepEqual(steer.reset(), { type: 'STEER', value: 0 });
  assert.equal(arms.reset(), undefined);
  assert.equal(steer.reset(), undefined);
});

test('ARMS_OUT: Arme kurz nicht messbar hält den Zustand, länger gibt frei', () => {
  const arms = createArmsDetector();
  let t = 0;
  for (; t <= 400; t += 50) arms.update({ t, armSpan: 1, armHeight: 0 });
  for (; t <= 700; t += 50) arms.update({ t, armSpan: null, armHeight: null });
  assert.equal(arms.active, true);
  for (; t <= 1200; t += 50) arms.update({ t, armSpan: null, armHeight: null });
  assert.equal(arms.active, false);
});
