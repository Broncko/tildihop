// Browser-Test von „Bunte Wiese“ über tv.html (Chrome headless mit echter GPU, zwei Tabs):
//   node tools/wiese-smoke.mjs [--shots DIR] [--level 2|3]
// Koppelt eine Handy-Seite (Fake-Kamera), startet das Spiel, prüft einen Sprung über die echte
// Verbindung, spielt danach per Tastatur bis ins Ziel (absichtlich ein Treffer), Ergebnis, Neustart per
// Sprung vom Handy, Rückkehr zur Auswahl. Dauert etwa 80 s,
// Level 3 etwa 3 min (90-s-Level, zusätzlich ein Fehler am Drachen → Speicherpunkt). Braucht Netz (PeerJS, three.js, MediaPipe).
import { join } from 'node:path';
import { openBrowser, sleep } from './browser.mjs';
import { LEVELS } from '../docs/spikes/wiese/level.js';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const NR = args.includes('--level') ? Number(args[args.indexOf('--level') + 1]) : 1, HINDERNISSE = LEVELS[NR - 1].HINDERNISSE;
const b = await openBrowser({ gpu: true, fakeCamera: true, width: 1920, height: 1080 });
let failed = false;
const check = (ok, text) => { console.log(`${ok ? '✔' : '✘'} ${text}`); if (!ok) failed = true; };
const MENU = "!document.getElementById('menu').classList.contains('hidden')";
const START = `document.querySelector('.game-card[data-id=${NR === 1 ? 'run' : `run${NR}`}]').click()`;
const LETZTES = NR === LEVELS.length, ZU = NR === 3 ? 3 : 2; // ZU: dieses Level muss am Anfang gesperrt sein
const GESPERRT = `document.querySelector('.game-card[data-id=run${ZU}]').classList.contains('gesperrt')`;
const BEREIT = "!!document.querySelector('.run-hud') && document.getElementById('loading').classList.contains('hidden')";
const zeit = async () => Number((await b.evaluate("document.querySelector('.run-hud .fh-debug').textContent")).match(/([\d.]+) s/)?.[1] ?? 0);
const text = (r) => b.evaluate(`document.querySelector('.run-hud [data-r=${r}]').textContent`);
const bis = async (t) => { while ((await zeit()) < t) await sleep(15); };
let phone;
try {
  await b.cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await b.goto('tv.html?debug=1&camera=off');
  await b.waitFor("/^[A-Z2-9]{4}$/.test(document.getElementById('room-code').textContent)", 20000, 'Raum-Code');
  const raum = await b.evaluate("document.getElementById('room-code').textContent");
  phone = await b.newPage();
  await phone.goto(`play.html?room=${raum}`);
  await b.waitFor("!document.getElementById('setup').classList.contains('hidden')", 30000, 'Einrichtung');
  await b.cdp('Page.bringToFront');
  await b.key('Enter', 'down'); await sleep(1000); await b.key('Enter', 'up');
  await b.waitFor(MENU, 5000, 'Spielauswahl');
  check(true, `Handy gekoppelt (Raum ${raum}), Spielauswahl offen`);
  await b.evaluate(`document.querySelector('.game-card[data-id=run${ZU}]').click()`);
  await sleep(300);
  check(await b.evaluate(`${GESPERRT} && ${MENU} && !document.querySelector('canvas#game')`), `Level ${ZU} ist vor Level ${ZU - 1} gesperrt`);
  if (SHOTS) await b.screenshot(join(SHOTS, 'gesperrt.png'));
  if (NR > 1) { // Fortschritt vorgeben, Auswahl neu anzeigen
    await b.evaluate(`localStorage.setItem('tildihop.run.level', '${NR - 1}')`);
    await b.evaluate("document.querySelector('.game-card[data-id=jumpnrun]').click()");
    await sleep(500);
    await b.key('Escape');
    await b.waitFor(`${MENU} && !(${GESPERRT})`, 5000, `Level ${NR} offen`);
  }
  await b.evaluate(START);
  await b.waitFor(BEREIT, 60000, 'Spiel geladen');
  await b.evaluate('window._z=[];(function f(n){_z.push(n);requestAnimationFrame(f)})(performance.now());1');
  await b.waitFor(`${"document.querySelector('.run-hud .fh-debug').textContent"}.includes(' s ')`, 5000, 'Debug-Anzeige');

  await bis(HINDERNISSE[0].t - 0.5);
  await phone.evaluate("document.getElementById('test-jump').click()");
  await bis(HINDERNISSE[0].t + 0.3);
  check((await text('score')) === '1', 'Sprung vom Handy über die echte Verbindung: erstes Hindernis geschafft');

  const TASTE = { springen: 'ArrowUp', ducken: 'ArrowDown', hinlegen: 'ArrowDown', links: 'ArrowLeft', rechts: 'ArrowRight' };
  if (NR > 1) { // ab Level 2: ein Fehler → Pause → von vorn, danach fehlerfrei
    await bis(HINDERNISSE[1].t + 0.05);
    await b.waitFor("!document.querySelector('.rh-nochmal').hidden", 3000, 'Hinweis nach dem Treffer');
    check((await text('nochmal')).includes(`1 von ${HINDERNISSE.length}`), `Treffer: Pause mit Hinweis „${await text('nochmal')}“`);
    await sleep(500);
    if (SHOTS) await b.screenshot(join(SHOTS, 'nochmal.png'));
    await b.waitFor("document.querySelector('.rh-nochmal').hidden && document.querySelector('.run-hud [data-r=score]').textContent === '0'", 5000, 'Neustart nach der Pause');
    check((await zeit()) < 2, 'Level beginnt nach der Pause von vorn');
  }
  let fehlerBei = NR === 3 ? HINDERNISSE.findIndex((h) => h.t > LEVELS[2].REGELN.speicher) : -1; // Level 3: einmal am Drachen scheitern
  for (let i = 0; i < HINDERNISSE.length; i++) {
    const h = HINDERNISSE[i];
    if (i === fehlerBei) {
      await b.waitFor("!document.querySelector('.rh-nochmal').hidden", 15000, 'Pause am Drachen');
      check((await text('nochmal')).includes('ab dem Drachen'), `Treffer am Drachen: „${await text('nochmal')}“`);
      if (SHOTS) await b.screenshot(join(SHOTS, 'nochmal-drache.png'));
      await b.waitFor("document.querySelector('.rh-nochmal').hidden", 5000, 'Neustart am Speicherpunkt');
      const t = await zeit(), stand = await text('score');
      check(t >= 58 && t < 59 && stand === String(i), `Start am Speicherpunkt: ${t} s, ${stand} Hindernisse zählen schon`);
      if (SHOTS) { await sleep(1500); await b.screenshot(join(SHOTS, 'speicherpunkt.png')); }
      fehlerBei = -1;
    }
    if (i === 0 && NR === 1) continue; // schon vom Handy gesprungen
    if (i === 1 && NR === 1) { // absichtlich stehen bleiben
      await bis(h.t + 0.15);
      check((await text('pop')) === 'Hoppla!', 'Nicht ausgewichen: „Hoppla!“');
      if (SHOTS) await b.screenshot(join(SHOTS, 'treffer.png'));
      continue;
    }
    if (h.was === 'springen') { await bis(h.t - 0.45); await b.key(TASTE[h.was]); if (SHOTS && i === 4) { await bis(h.t); await b.screenshot(join(SHOTS, 'sprung.png')); } continue; }
    await bis(h.t - (h.was === 'hinlegen' ? 1.3 : 0.7));
    await b.key(TASTE[h.was], 'down');
    await bis(h.t + (h.bis ?? h.halt ?? 0.25));
    if (SHOTS && (i === 2 || i === 12 || (NR > 1 && i > 9))) await b.screenshot(join(SHOTS, `${i}-${h.was}.png`));
    await b.key(TASTE[h.was], 'up');
  }
  await b.waitFor("!document.querySelector('.rh-result').classList.contains('hidden')", 15000, 'Ergebnis');
  const n = HINDERNISSE.length, soll = NR === 1 ? n - 1 : n;
  check((await text('final')) === `${soll} von ${n}`, `Ergebnis: ${await text('final')}, ${await text('stars')}, „${await text('title')}“`);
  check(await b.evaluate("(()=>{const r=document.querySelector('canvas#game').getBoundingClientRect();return Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2&&r.left<2&&r.top<2})()"), `Bild füllt den Schirm (innere Breite ${await b.evaluate("document.querySelector('canvas#game').width")})`);
  if (SHOTS) { await sleep(600); await b.screenshot(join(SHOTS, 'ergebnis.png')); }
  console.log('  Bildrate:', await b.evaluate("(()=>{const d=_z.slice(1).map((x,i)=>x-_z[i]).sort((a,b)=>a-b);return `${(1000*d.length/(_z.at(-1)-_z[0])).toFixed(1)} FPS, p99 ${d[Math.floor(d.length*.99)].toFixed(0)} ms, max ${d.at(-1).toFixed(0)} ms`})()"));
  await sleep(3600); // das Spiel nimmt Sprünge erst 3 s nach dem Ziel an
  await phone.evaluate("document.getElementById('test-jump').click()");
  if (!LETZTES) await b.waitFor("document.querySelector('.run-hud .rh-result')?.classList.contains('hidden') && document.getElementById('loading').classList.contains('hidden')", 30000, 'nächstes Level nach dem Ziel');
  else await b.waitFor("document.querySelector('.rh-result').classList.contains('hidden') && document.querySelector('.run-hud [data-r=score]').textContent === '0'", 3000, 'Neustart per Sprung');
  check(true, !LETZTES ? `Sprung am Handy startet Level ${NR + 1}` : 'Sprung am Handy startet eine neue Runde');
  await b.key('Escape');
  await b.waitFor(MENU, 5000, 'Esc');
  check(await b.evaluate(`!(${GESPERRT})`), `Level ${ZU} ist jetzt in der Auswahl offen`);
  check(await b.evaluate("!document.querySelector('canvas#game') && !document.querySelector('.run-hud')"), 'Zurück zur Auswahl, alles aufgeräumt');
  await b.evaluate(START);
  await b.waitFor(BEREIT, 60000, 'zweiter Start');
  await sleep(800);
  phone.ws.close(); // Fenster bleibt; Trennung wird über Navigation geprüft
  await b.key('Escape');
  await b.waitFor(MENU, 5000, 'Esc nach zweitem Start');
  check(true, 'Zweiter Start klappt');
  check(!b.errors.length, `keine Konsolenfehler${b.errors.length ? `:\n  ${[...new Set(b.errors)].slice(0, 5).join('\n  ')}` : ''}`);
} catch (err) {
  check(false, err.message);
  if (b.errors.length) console.log([...new Set(b.errors)].slice(0, 6).join('\n'));
  if (SHOTS) await b.screenshot(join(SHOTS, 'fehler.png')).catch(() => {});
} finally {
  await b.close();
}
process.exit(failed ? 1 : 0);
