// Headless-Browser-Test der TV-Seite (Chrome per DevTools-Protokoll, siehe tools/browser.mjs).
//   node tools/tv-smoke.mjs [--runs 10] [--full] [--shots DIR]
// Prüft: Laden, Spielauswahl mit Raum-Code, Start von "Tilda fliegt" (Ladeanzeige → HUD), Lenken
// per Tastatur, Draw-Calls (?debug=1) ≤ 150, Esc zurück zur Auswahl ohne Konsolenfehler, Speicher
// nach mehrfachem Starten/Beenden, Jump'n'Run startet weiterhin. --full spielt bis zum
// Ergebnisbildschirm und startet mit Enter neu. Braucht Netz (three.js, PeerJS vom CDN).
import { join } from 'node:path';
import { openBrowser, sleep } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const RUNS = Number(opt('--runs', 10));
const FULL = args.includes('--full');
const SHOTS = opt('--shots', null);

const b = await openBrowser();
const { evaluate, waitFor, key, goto, errors } = b;
const shot = (name) => (SHOTS ? b.screenshot(join(SHOTS, `${name}.png`)) : null);
const heapMB = () => b.heapMB();

const MENU_OPEN = "!document.getElementById('menu').classList.contains('hidden')";
const IN_FLIGHT = "!!document.querySelector('.flight-hud') && document.getElementById('loading').classList.contains('hidden')";
const CLEAN = "!document.querySelector('canvas#game') && !document.querySelector('.flight-hud')";

let failed = false;
const check = (ok, text) => {
  console.log(`${ok ? '✔' : '✘'} ${text}`);
  if (!ok) failed = true;
};

try {
  await goto('tv.html?debug=1&camera=off');
  await waitFor("document.readyState === 'complete' && !!document.querySelector('.game-card')", 20000, 'TV-Seite geladen');
  await key('Enter'); // OK auf der Fernbedienung: ohne Handy weiter
  await waitFor(MENU_OPEN, 5000, 'Spielauswahl offen');
  check(true, 'TV-Seite geladen, Spielauswahl offen');
  await waitFor("/^[A-Z2-9]{4}$/.test(document.getElementById('menu-room').textContent)", 15000, 'Raum-Code in der Spielauswahl');
  check(true, `Raum-Code in der Spielauswahl: ${await evaluate("document.getElementById('menu-room').textContent")}`);
  check(await evaluate("!!document.querySelector('.game-card[data-id=flight]')"), '„Tilda fliegt“ in der Spielauswahl');

  let heapAfterFirst = null;
  let maxCalls = 0;
  for (let i = 1; i <= RUNS; i++) {
    await evaluate("document.querySelector('.game-card[data-id=flight]').click()");
    await waitFor(IN_FLIGHT, 30000, `Start ${i}: HUD sichtbar`);
    await sleep(1200);
    await key('ArrowLeft', 'down');
    await sleep(600);
    await key('ArrowLeft', 'up');
    const dbg = await evaluate("document.querySelector('.fh-debug')?.textContent || ''");
    const calls = Number((dbg.match(/(\d+) Draw-Calls/) || [])[1]);
    maxCalls = Math.max(maxCalls, calls || 0);
    if (i === 1) {
      console.log(`  Debug: ${dbg}`);
      check(calls > 0 && calls <= 150, `Draw-Calls ${calls} ≤ 150`);
      check(await evaluate("document.querySelector('.fh-hint').classList.contains('hidden')"),
        'Hinweis „Arme ausbreiten!“ verschwindet nach Tastatursteuerung');
      await shot('flight');
      if (FULL) {
        await waitFor("!document.querySelector('.fh-result').classList.contains('hidden')", 180000, 'Ergebnisbildschirm nach 3 Crashs');
        check(true, `Ergebnisbildschirm: ${await evaluate("document.querySelector('.fh-result').innerText.replace(/\\s+/g, ' ')")}`);
        await shot('result');
        await key('Enter');
        await waitFor("document.querySelector('.fh-result').classList.contains('hidden')", 3000, 'Enter startet neu');
        await waitFor("document.querySelector('.fh-score').textContent === '0'", 2000, 'Neustart mit 0 Punkten');
        check(true, 'Enter startet neu mit 0 Punkten');
      }
    }
    await key('Escape');
    await waitFor(MENU_OPEN, 5000, `Esc ${i}: Spielauswahl`);
    check(await evaluate(CLEAN), `Lauf ${i}: Canvas und HUD entfernt`);
    if (i === 1) heapAfterFirst = await heapMB();
  }
  const heapEnd = await heapMB();
  console.log(`  JS-Heap nach Lauf 1: ${heapAfterFirst.toFixed(1)} MB, nach Lauf ${RUNS}: ${heapEnd.toFixed(1)} MB, Draw-Calls max ${maxCalls}`);
  check(heapEnd - heapAfterFirst < 5, `Speicher wächst nicht (Δ ${(heapEnd - heapAfterFirst).toFixed(1)} MB < 5 MB)`);

  // Zurück-Taste der Fernbedienung (= Browser-Zurück) im Spiel: zur Auswahl, Seite bleibt
  await evaluate("document.querySelector('.game-card[data-id=flight]').click()");
  await waitFor(IN_FLIGHT, 30000, 'Start für Zurück-Test');
  await key('ArrowUp'); // Nutzeraktion im Spiel
  await evaluate('history.back()');
  await waitFor(MENU_OPEN, 5000, 'Zurück führt zur Spielauswahl');
  await sleep(300);
  check(await evaluate("location.pathname.endsWith('tv.html') && " + CLEAN), 'Zurück-Taste: Spielauswahl, Seite nicht verlassen');

  // Esc während des Ladens
  await evaluate("document.querySelector('.game-card[data-id=flight]').click()");
  await key('Escape');
  await waitFor(MENU_OPEN, 5000, 'Esc während des Ladens');
  await sleep(1500);
  check(await evaluate(CLEAN), 'Abbruch während des Ladens hinterlässt nichts');

  // Jump'n'Run unverändert startbar
  await evaluate("document.querySelector('.game-card[data-id=jumpnrun]').click()");
  await waitFor("!!document.querySelector('canvas#game') && document.getElementById('loading').classList.contains('hidden')", 5000, "Jump'n'Run startet");
  await sleep(800);
  await shot('jumpnrun');
  await key('Escape');
  await waitFor(MENU_OPEN, 5000, "Jump'n'Run: Esc");
  check(true, "Jump'n'Run startet und endet mit Esc");

  check(errors.length === 0, `keine Konsolenfehler${errors.length ? `:\n  ${errors.join('\n  ')}` : ''}`);
} catch (err) {
  check(false, err.message);
  if (errors.length) console.log(`  Konsole:\n  ${errors.join('\n  ')}`);
} finally {
  await b.close();
}
process.exit(failed ? 1 : 0);
