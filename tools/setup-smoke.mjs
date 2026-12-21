// Ende-zu-Ende-Test der Einrichtung am TV (Chrome headless, zwei Tabs, Fake-Kamera):
//   node tools/setup-smoke.mjs [--shots DIR]
// TV-Seite öffnen → Handy-Seite mit dem Raum-Code verbinden und Kamera starten → TV zeigt das
// Kamerabild mit Umriss und Hinweis, die Spielauswahl bleibt gesperrt → OK lange drücken überspringt →
// Auswahl offen (OK lange drücken), das Handy erhält die Bestätigung und beendet den Videoanruf.
// Die Fake-Kamera zeigt keine Person; die Freigabe über eine gute Position prüfen die Unit-Tests
// (test/position.test.mjs). Braucht Netz (PeerJS-Signaling, MediaPipe vom CDN).
import { join } from 'node:path';
import { openBrowser, sleep } from './browser.mjs';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;

const b = await openBrowser({ fakeCamera: true });
let failed = false;
const check = (ok, text) => {
  console.log(`${ok ? '✔' : '✘'} ${text}`);
  if (!ok) failed = true;
};
const SETUP_OPEN = "!document.getElementById('setup').classList.contains('hidden')";
const MENU_OPEN = "!document.getElementById('menu').classList.contains('hidden')";

let phone;
try {
  await b.goto('tv.html');
  await b.waitFor("/^[A-Z2-9]{4}$/.test(document.getElementById('room-code').textContent)", 20000, 'Raum-Code am TV');
  const room = await b.evaluate("document.getElementById('room-code').textContent");
  check(true, `TV bereit, Raum ${room}`);

  phone = await b.newPage();
  await phone.goto(`play.html?room=${room}`);
  await b.waitFor(SETUP_OPEN, 30000, 'Einrichtung am TV nach der Kopplung');
  check(await b.evaluate(`!(${MENU_OPEN})`), 'Nach der Kopplung: Einrichtung statt Spielauswahl');
  check((await b.evaluate("document.getElementById('setup-hint').textContent")).includes('Kamera starten'),
    'TV bittet darum, am Handy die Kamera zu starten');

  await phone.waitFor("!!document.getElementById('start')", 5000);
  await phone.evaluate("document.getElementById('start').click()");
  await b.waitFor("document.getElementById('setup-video').videoWidth > 0", 30000, 'Kamerabild vom Handy am TV');
  const dims = await b.evaluate("(() => { const v = document.getElementById('setup-video'); return `${v.videoWidth}×${v.videoHeight}`; })()");
  check(true, `Kamerabild vom Handy läuft am TV (${dims})`);
  check(await b.evaluate("!!document.querySelector('#setup-outline path')?.getAttribute('d')"), 'Umriss wird angezeigt');

  // Bewertung vom Handy (Fake-Kamera: niemand im Bild)
  await b.waitFor("document.getElementById('setup-hint').textContent === 'Stell dich vor die Kamera'", 60000, 'Positionsstatus vom Handy');
  check(await b.evaluate("document.getElementById('setup').dataset.status === 'none'"), 'Indikator: niemand erkannt (grau), Hinweis „Stell dich vor die Kamera“');
  await sleep(1500);
  check(await b.evaluate(`!(${MENU_OPEN})`), 'Ohne gute Position bleibt die Spielauswahl gesperrt');
  if (SHOTS) await b.screenshot(join(SHOTS, 'setup.png'));

  // Kurz OK drücken darf nichts überspringen, langes Drücken (≥ 0,8 s) schon
  await b.key('Enter');
  await sleep(300);
  check(await b.evaluate(SETUP_OPEN), 'Kurzes OK: Einrichtung bleibt offen');
  await b.key('Enter', 'down');
  await sleep(1000);
  await b.key('Enter', 'up');
  await b.waitFor(MENU_OPEN, 5000, 'OK lange drücken überspringt die Einrichtung');
  check(await b.evaluate(`!(${SETUP_OPEN})`), 'OK lange gedrückt: Einrichtung zu, Spielauswahl offen');
  await phone.waitFor("document.body.dataset.setup === 'done'", 10000, 'Handy erhält die Bestätigung');
  check(true, 'Handy erhält die Bestätigung und beendet die Einrichtung');
  check(await b.evaluate("!document.getElementById('setup-video').srcObject"), 'Videostrom am TV beendet');

  const errs = [...b.errors, ...phone.errors];
  check(errs.length === 0, `keine Konsolenfehler${errs.length ? `:\n  ${errs.join('\n  ')}` : ''}`);
} catch (err) {
  check(false, err.message);
  if (phone) console.log(`  Handy: ${await phone.evaluate("document.getElementById('status').textContent + ' | ' + document.getElementById('pose-status').textContent").catch((e) => e.message)}`);
  const errs = [...b.errors, ...(phone ? phone.errors : [])];
  if (errs.length) console.log(`  Konsole:\n  ${errs.join('\n  ')}`);
  if (SHOTS) await b.screenshot(join(SHOTS, 'setup-fail.png')).catch(() => {});
} finally {
  if (phone) phone.ws.close();
  await b.close();
}
process.exit(failed ? 1 : 0);
