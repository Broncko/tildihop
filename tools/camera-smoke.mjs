// Browser-Test der eigenen Kamera am TV-Gerät (z. B. MacBook), Chrome headless:
//   node tools/camera-smoke.mjs [--shots DIR]
// 1. Künstliche Person (nur MediaPipe ersetzt): Startbild → Einrichtung → alle Bewegungen → Spiel → Sprung.
// 2. Echtes MediaPipe im Worker: lädt, liefert Ergebnisse; Wechsel zum Handy; verweigerte Kamera.
import { join } from 'node:path';
import { openBrowser, sleep } from './browser.mjs';
import { fakePose } from './fake-pose.mjs';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
let failed = false;
const check = (ok, text) => { console.log(`${ok ? '✔' : '✘'} ${text}`); if (!ok) failed = true; };
const OPEN = (id) => `!document.getElementById('${id}').classList.contains('hidden')`;
const CAM = "!document.getElementById('own-camera').hidden && document.activeElement.id === 'use-camera'";
const HINT = "document.getElementById('setup-hint').textContent";
const LIVE = "(document.querySelector('.local-camera')?.srcObject?.getVideoTracks()[0]?.readyState === 'live')";

async function lauf(name, opts, fn) {
  const b = await openBrowser({ fakeCamera: true, gpu: true, ...opts });
  const shot = (n) => (SHOTS ? b.screenshot(join(SHOTS, `${n}.png`)) : null);
  try {
    await b.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 789, deviceScaleFactor: 1, mobile: false }); // Browserfenster am MacBook
    await fn(b, shot);
    check(!b.errors.length, `${name}: keine Konsolenfehler ${b.errors.slice(0, 3).join(' | ')}`);
  } catch (err) {
    check(false, `${name}: ${err.message} · „${await b.evaluate(HINT).catch(() => '')}“ ${b.errors.slice(0, 3).join(' | ')}`);
    await shot(`fehler-${name}`);
  } finally {
    await b.close();
  }
}

await Promise.all([
  lauf('Person', {}, async (b, shot) => {
    await fakePose(b);
    await b.goto('tv.html?pose=main');
    await b.waitFor(CAM, 15000, 'eigene Kamera vorausgewählt');
    check(!(await b.evaluate(LIVE)), 'Kamera erkannt und vorausgewählt, aber noch aus');
    await b.waitFor("/^[A-Z2-9]{4}$/.test(document.getElementById('room-code').textContent)", 15000, 'Raum-Code');
    await shot('start');
    await b.key('Enter');
    await b.waitFor("document.getElementById('setup').dataset.status === 'ok'", 20000, 'Position gut');
    await shot('einrichtung');
    for (const [i, n] of ['jump', 'duck', 'left', 'right', 'arms', 'tilt', 'lie'].entries()) {
      await b.waitFor(`document.querySelectorAll('#setup-steps li')[${i}].className === 'now' && document.getElementById('setup').dataset.status === 'task' && !/^(Stell dich|Super!)/.test(${HINT})`, 15000, `Aufgabe ${n}`);
      await b.evaluate(`tu('${n}')`);
      await b.waitFor(`document.querySelectorAll('#setup-steps li')[${i}].className === 'ok'`, 6000, `${n} erkannt`);
    }
    await b.waitFor(OPEN('menu'), 8000, 'Spielauswahl');
    check(true, 'Alle Bewegungen über die eigene Kamera erkannt, danach Spielauswahl');
    await shot('auswahl');
    check(await b.evaluate("(() => { const e = document.querySelector('.menu-box'); return e.scrollHeight <= e.clientHeight + 1; })()"), 'Spielauswahl passt ohne Rollen ins Fenster');
    // Kamera ändern und abbrechen: Steuerung läuft weiter
    await b.key('KeyK');
    await b.waitFor(OPEN('overlay'), 2000, 'K öffnet die Kamera-Auswahl');
    await b.key('Escape');
    await b.waitFor(OPEN('menu'), 2000, 'Zurück zur Spielauswahl');
    check(await b.evaluate(LIVE), '„Kamera ändern“ lässt sich abbrechen, die Kamera läuft weiter');
    await b.evaluate("document.querySelector('.game-card[data-id=run]').click()");
    await b.waitFor("!!document.querySelector('.run-hud') && document.getElementById('loading').classList.contains('hidden')", 60000, 'Bunte Wiese');
    await b.waitFor("(() => { if (!window._n) { window._n = 1; window._l = 0; window._i = setInterval(() => tu('jump'), 1300); } return Number(document.querySelector('.run-hud [data-r=score]').textContent) >= 1; })()", 15000, 'Sprung über das erste Hindernis');
    check(true, 'Sprung vor der eigenen Kamera überwindet das erste Hindernis');
    // Kamera fällt aus: Spiel wartet, Startbild mit Hinweis
    await b.evaluate("clearInterval(_i); document.querySelector('.local-camera').srcObject.getVideoTracks()[0].dispatchEvent(new Event('ended'))");
    await b.waitFor(`${OPEN('overlay')} && /getrennt/.test(document.getElementById('camera-error').textContent)`, 3000, 'Hinweis bei getrennter Kamera');
    check(await b.evaluate("!document.querySelector('.local-camera') && !!document.querySelector('canvas#game')"), 'Kamera getrennt: Spiel wartet, Hinweis auf dem Startbild');
  }),
  lauf('Worker', {}, async (b, shot) => {
    await b.goto('tv.html');
    await b.waitFor(CAM, 15000, 'eigene Kamera vorausgewählt');
    await b.waitFor("/^[A-Z2-9]{4}$/.test(document.getElementById('room-code').textContent)", 15000, 'Raum-Code');
    await shot('start-macbook');
    await b.evaluate("window._warn = []; const w = console.warn; console.warn = (...a) => { _warn.push(a.join(' ')); w(...a); }; 1");
    await b.key('Enter');
    await b.waitFor(`${HINT} === 'Stell dich vor die Kamera'`, 40000, 'Ergebnisse aus der Erkennung');
    check(!(await b.evaluate("_warn.some((t) => t.includes('Worker'))")), 'Echtes MediaPipe rechnet im Worker');
    await b.key('Escape');
    await b.waitFor(OPEN('overlay'), 2000, 'Zurück → Startbild');
    check(!(await b.evaluate("!!document.querySelector('.local-camera')")), 'Zurück in der Einrichtung schaltet die Kamera aus');
    await b.key('Enter');
    await b.waitFor(`${OPEN('setup')} && ${LIVE}`, 10000, 'Kamera wieder an');
    const phone = await b.newPage();
    await phone.goto(`play.html?room=${await b.evaluate("document.getElementById('room-code').textContent")}`);
    await b.waitFor(`${HINT}.includes('am Handy')`, 30000, 'Handy übernimmt');
    check(!(await b.evaluate("!!document.querySelector('.local-camera')")), 'Handy verbindet sich: es übernimmt, die eigene Kamera geht aus');
    phone.ws.close();
  }),
  lauf('Verweigert', {}, async (b, shot) => {
    await b.cdp('Page.addScriptToEvaluateOnNewDocument', { source: "navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('nein', 'NotAllowedError'); };" });
    await b.goto('tv.html');
    await b.waitFor(CAM, 15000, 'eigene Kamera vorausgewählt');
    await b.key('Enter');
    await b.waitFor(`${OPEN('overlay')} && /nicht erlaubt/.test(document.getElementById('camera-error').textContent)`, 5000, 'Hinweis');
    check(true, 'Kamera verweigert: Hinweis, QR-Code fürs Handy bleibt sichtbar');
    await sleep(300);
    await shot('verweigert');
    await b.key('ArrowRight');
    await b.key('Enter');
    await b.waitFor(OPEN('menu'), 3000, 'ohne Kamera');
    await b.goto('tv.html?camera=off');
    await b.waitFor("document.getElementById('status').textContent.startsWith('Warte')", 15000, 'Startbild');
    check(await b.evaluate("document.getElementById('own-camera').hidden"), 'Ohne Kamera: Startbild wie bisher');
    await shot('ohne-kamera');
  }),
]);
process.exit(failed ? 1 : 0);
