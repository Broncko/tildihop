// Browser-Test der Einrichtung mit simulierter Person (Chrome headless, zwei Tabs):
//   node tools/practice-smoke.mjs [--shots DIR]
// Nur die Bilderkennung (MediaPipe) ist ersetzt: sie liefert künstliche Körperpunkte. Alles andere ist echt:
// Handy-Seite, Kalibrierung, Bewegungstest, Verbindung, Anzeige am TV. Prüft auch „Neu einrichten“ mit
// einer kleineren Person, während ein Spiel läuft. Braucht Netz (PeerJS-Signaling).
import { join } from 'node:path';
import { openBrowser, sleep } from './browser.mjs';
import { POSE } from '../js/config.js';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
// gpu: TV und Handy teilen sich hier einen Browser; ohne Grafikkarte bremst die Anzeige am TV die Erkennung (0,5 s Aussetzer)
const b = await openBrowser({ fakeCamera: true, gpu: true });
let failed = false;
const check = (ok, text) => { console.log(`${ok ? '✔' : '✘'} ${text}`); if (!ok) failed = true; };
const shot = (n) => (SHOTS ? b.screenshot(join(SHOTS, `${n}.png`)) : null);

// Ersatz für MediaPipe: Person mit Körperhöhe h (Anteil der Bildhöhe), Fußpunkt fuss, Mitte x.
// window.tu(bewegung) startet eine Bewegung.
const ERSATZ = `
window.person = { h: 0.6, fuss: 0.92, x: 0.42 };
let mv = null;
window.tu = (name) => { mv = { name, t: performance.now() }; };
const glatt = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
function punkte(video) {
  const { h, fuss, x } = window.person, a = video.videoWidth / video.videoHeight, T = 0.34 * h, z = () => (Math.random() - 0.5) * 0.004;
  let up = 0, side = 0, arm = false, tilt = 0;
  if (mv) {
    const u = (performance.now() - mv.t) / 1000, halten = glatt(u / 0.35) * (1 - glatt((u - 1.1) / 0.35));
    if (mv.name === 'jump') up = u < 0.5 ? 0.7 * 4 * (u / 0.5) * (1 - u / 0.5) : 0;
    if (mv.name === 'duck') up = -0.55 * halten;
    if (mv.name === 'left') side = -0.9 * halten;
    if (mv.name === 'right') side = 0.9 * halten;
    if (mv.name === 'arms' || mv.name === 'tilt') arm = u < 6;
    if (mv.name === 'tilt') tilt = 0.45 * glatt(u / 0.4) * (1 - glatt((u - 5) / 0.4));
  }
  const kopf = fuss - h, lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const hy = kopf + 0.52 * h - up * T, setze = (i, dx, y, oben = false) => {
    let px = dx * h, py = y;
    if (oben) { const ry = y - hy, c = Math.cos(tilt), s = Math.sin(tilt), qx = px * c + ry * s; py = hy - px * s + ry * c; px = qx; }
    lm[i] = { x: x + (px - side * T) / a + z(), y: py + z(), visibility: 0.95 };
  };
  setze(0, 0, hy - 0.52 * h, true);
  for (const [l, r, dx, dy] of [[11, 12, 0.1, -0.34], [13, 14, arm ? 0.26 : 0.13, arm ? -0.34 : -0.15], [15, 16, arm ? 0.42 : 0.15, arm ? -0.34 : 0.02]]) { setze(l, dx, hy + dy * h, true); setze(r, -dx, hy + dy * h, true); }
  setze(23, 0.05, hy); setze(24, -0.05, hy);
  for (const [l, r, y] of [[25, 26, 0.76], [27, 28, 1]]) { setze(l, 0.05, kopf + y * h - Math.max(0, up) * T); setze(r, -0.05, kopf + y * h - Math.max(0, up) * T); }
  return lm;
}
export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const PoseLandmarker = { createFromOptions: async () => ({ detectForVideo: (v) => ({ landmarks: [punkte(v)] }) }) };
`;
const hint = () => b.evaluate("document.getElementById('setup-hint').textContent");
const schritte = () => b.evaluate("[...document.querySelectorAll('#setup-steps li')].map((l) => l.className || '-').join(' ')");
const OFFEN = "!document.getElementById('setup').classList.contains('hidden')";
const MENU = "!document.getElementById('menu').classList.contains('hidden')";
const umrissPasst = () => b.evaluate(`(() => {
  const r = document.querySelector('.setup-outline g g').getBoundingClientRect(), s = document.getElementById('setup-video').getBoundingClientRect();
  return [(r.top - s.top) / s.height, (r.bottom - s.top) / s.height, 1 - (r.left + r.width / 2 - s.left) / s.width].map((v) => +v.toFixed(2));
})()`);
let phone;
async function uebe(bild) {
  const NAMEN = ['jump', 'duck', 'left', 'right', 'arms', 'tilt'];
  for (const [i, n] of NAMEN.entries()) {
    await b.waitFor(`document.querySelectorAll('#setup-steps li')[${i}].className === 'now' && document.getElementById('setup').dataset.status === 'task' && !document.getElementById('setup-hint').textContent.startsWith('Stell dich') && !document.getElementById('setup-hint').textContent.startsWith('Super!')`, 15000, `Aufgabe ${n}`);
    if (bild && i < 4) { await sleep(850); await shot(`${bild}-${n}`); }
    if (bild && n === 'duck') { // absichtlich falsch
      await phone.evaluate("tu('left')");
      await b.waitFor("document.getElementById('setup-hint').textContent.startsWith('Das war ein Schritt nach links')", 5000, 'falsche Bewegung wird benannt');
      check(true, `Falsche Bewegung: „${await hint()}“`);
      await shot(`${bild}-falsch`);
      await sleep(1200);
    }
    await phone.evaluate(`tu('${n}')`);
    await b.waitFor(`document.querySelectorAll('#setup-steps li')[${i}].className === 'ok'`, 6000, `${n} erkannt`);
  }
}
try {
  await b.goto('tv.html');
  await b.waitFor("/^[A-Z2-9]{4}$/.test(document.getElementById('room-code').textContent)", 20000, 'Raum-Code');
  phone = await b.newPage();
  await phone.cdp('Fetch.enable', { patterns: [{ urlPattern: POSE.visionBundle }] });
  phone.ws.addEventListener('message', (m) => {
    const msg = JSON.parse(m.data);
    if (msg.method === 'Fetch.requestPaused') phone.cdp('Fetch.fulfillRequest', { requestId: msg.params.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/javascript' }, { name: 'access-control-allow-origin', value: '*' }], body: Buffer.from(ERSATZ).toString('base64') });
  });
  await phone.goto(`play.html?room=${await b.evaluate("document.getElementById('room-code').textContent")}`);
  await b.waitFor(OFFEN, 30000, 'Einrichtung offen');
  await phone.evaluate("document.getElementById('start').click()");
  await b.waitFor("document.getElementById('setup').dataset.status === 'ok'", 20000, 'Position gut');
  await sleep(900);
  const gross = await umrissPasst();
  check(Math.abs(gross[1] - 0.92) < 0.06 && Math.abs(gross[2] - 0.42) < 0.05, `Umriss sitzt auf der Person (oben ${gross[0]}, unten ${gross[1]}, Mitte ${gross[2]})`);
  await shot('gross-position');
  await uebe('gross');
  check(true, `Alle Bewegungen erkannt: ${await schritte()}`);
  await sleep(1600);
  await shot('gross-fertig');
  await b.waitFor(MENU, 8000, 'Spielauswahl nach dem Bewegungstest');
  await phone.waitFor("document.body.dataset.setup === 'done'", 5000, 'Bestätigung am Handy');
  check(true, 'Danach Spielauswahl, Handy bestätigt');

  await b.evaluate("document.querySelector('.game-card[data-id=jumpnrun]').click()");
  await b.waitFor("!!document.querySelector('canvas#game')", 5000);
  await phone.evaluate("window.person = { h: 0.38, fuss: 0.95, x: 0.6 }; document.getElementById('redo-setup').click()");
  await b.waitFor(OFFEN, 5000, '„Neu einrichten“ öffnet die Einrichtung');
  await b.waitFor("document.getElementById('setup').dataset.status === 'ok'", 20000, 'Position kleine Person');
  await sleep(1000);
  const klein = await umrissPasst();
  check(klein[1] - klein[0] < (gross[1] - gross[0]) * 0.75, `Kleinere Person: Umriss schrumpft (Höhe ${(gross[1] - gross[0]).toFixed(2)} → ${(klein[1] - klein[0]).toFixed(2)})`);
  await shot('klein-position');
  await b.waitFor("document.querySelector('#setup-steps li').className === 'now'", 8000, 'Bewegungstest');
  await sleep(800);
  await b.key('Enter');
  await b.waitFor("document.querySelector('#setup-steps li').className === 'no'", 4000, 'OK überspringt eine Bewegung');
  check(true, 'Kurz OK überspringt eine Bewegung (rot markiert)');
  await b.key('Enter', 'down'); await sleep(1000); await b.key('Enter', 'up');
  await b.waitFor(`!(${OFFEN})`, 4000, 'OK lange: Einrichtung zu');
  await sleep(600);
  check(await b.evaluate(`!(${OFFEN}) && !(${MENU}) && !!document.querySelector('canvas#game')`), 'OK lange gedrückt: zurück im laufenden Spiel');

  // Nur der TV wird neu geladen; am offenen Handy wird der neue Code eingetippt: wieder mit Bewegungstest
  await b.goto('tv.html');
  await b.waitFor("/^[A-Z2-9]{4}$/.test(document.getElementById('room-code').textContent)", 20000, 'neuer Raum-Code');
  const neu = await b.evaluate("document.getElementById('room-code').textContent");
  await phone.evaluate(`(() => { const f = document.getElementById('join'); f.querySelector('input').value = '${neu}'; f.requestSubmit(); })()`);
  await b.waitFor(OFFEN, 30000, 'Einrichtung nach neuem Code');
  await b.waitFor("document.querySelector('#setup-steps li').className === 'now'", 20000, 'Bewegungstest nach neuem Code');
  check(true, 'TV neu geladen, neuer Code am offenen Handy: Bewegungen werden wieder abgefragt');

  // Verzögerung im Lauf-Spiel über die ganze Kette (ohne Kamera und MediaPipe): Schritt → Kamera im Spiel
  await b.key('Enter', 'down'); await sleep(1000); await b.key('Enter', 'up');
  await b.waitFor(MENU, 5000, 'Spielauswahl');
  // Beide Tabs gelten als aktiv, der TV liegt vorn (sonst hält Chrome dessen Bildausgabe an)
  for (const p of [phone, b]) await p.cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  await b.cdp('Page.bringToFront');
  await b.evaluate("history.replaceState(null, '', '?debug=1'); document.querySelector('.game-card[data-id=run]').click()");
  await b.waitFor("/Seite/.test(document.querySelector('.run-hud .fh-debug')?.textContent)", 60000, 'Bunte Wiese geladen');
  await sleep(5000);
  const ms = [];
  for (const seite of ['left', 'right', 'left', 'right']) {
    const t0 = Date.now();
    await phone.evaluate(`tu('${seite}')`);
    const nach = await b.evaluate(`new Promise((ok) => { const t0 = ${t0}, e = document.querySelector('.run-hud .fh-debug'); (function f() { const d = +e.textContent.match(/Seite (-?[\\d.]+)/)[1]; if (Math.abs(d) > 0.72 || Date.now() - t0 > 2000) ok(Date.now() - t0); else requestAnimationFrame(f); })(); })`);
    ms.push(nach);
    await sleep(2200);
  }
  const mittel = ms.sort((p, q) => p - q)[1];
  check(mittel < 380, `Seitschritt: Kamera nach ${ms.join(', ')} ms auf halbem Weg (der Körper braucht dafür selbst rund 170 ms)`);
  const errs = [...b.errors, ...phone.errors].filter((e) => !e.includes('navigator.vibrate')); // Test klickt per Skript
  check(!errs.length, `keine Konsolenfehler${errs.length ? `:\n  ${errs.slice(0, 4).join('\n  ')}` : ''}`);
} catch (err) {
  check(false, `${err.message} · Hinweis: „${await hint().catch(() => '')}“ · ${await schritte().catch(() => '')}`);
  if (phone) console.log('  Handy:', await phone.evaluate("document.getElementById('pose-status').textContent").catch((e) => e.message), [...b.errors, ...phone.errors].slice(0, 4));
  await shot('fehler');
} finally {
  if (phone) phone.ws.close();
  await b.close();
}
process.exit(failed ? 1 : 0);
