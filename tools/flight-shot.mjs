// Screenshots von "Tilda fliegt" mit fester Welt (Vorher/Nachher-Vergleich der Grafik):
//   node tools/flight-shot.mjs <ausgabe-ordner> [seed] [--quality low] [--params "aa=0"]
// Startet tv.html?seed=…&debug=1, überspringt die Kopplung, fliegt geradeaus und nimmt nach
// 2,5 s und 5 s je ein Bild auf (dazwischen kurz nach rechts gelenkt), danach eines beim ersten Crash.
import { join } from 'node:path';
import { openBrowser, sleep } from './browser.mjs';

const [dir, seed = '7'] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !['--quality', '--params'].includes(all[i - 1]));
const quality = process.argv.includes('--quality') ? process.argv[process.argv.indexOf('--quality') + 1] : null;
const extra = process.argv.includes('--params') ? `&${process.argv[process.argv.indexOf('--params') + 1]}` : '';
if (!dir) {
  console.error('Aufruf: node tools/flight-shot.mjs <ausgabe-ordner> [seed] [--quality low]');
  process.exit(2);
}
const b = await openBrowser();
try {
  await b.goto(`tv.html?debug=1&seed=${seed}${quality ? `&quality=${quality}` : ''}${extra}`);
  await b.waitFor("!!document.querySelector('.game-card[data-id=flight]')", 20000);
  await b.evaluate("document.getElementById('overlay').click()");
  await b.evaluate("document.querySelector('.game-card[data-id=flight]').click()");
  await b.waitFor("!!document.querySelector('.flight-hud') && document.getElementById('loading').classList.contains('hidden')", 30000);
  await sleep(2500);
  await b.screenshot(join(dir, 'flight-1.png'));
  await b.key('ArrowRight', 'down');
  await sleep(700);
  await b.key('ArrowRight', 'up');
  await sleep(1800);
  await b.screenshot(join(dir, 'flight-2.png'));
  console.log(await b.evaluate("document.querySelector('.fh-debug').textContent"));
  // Crash abwarten (geradeaus fliegen) und den Effekt aufnehmen
  const lost = "document.querySelectorAll('.fh-lives .lost').length";
  const before = await b.evaluate(lost);
  try {
    await b.waitFor(`${lost} > ${before}`, 60000, 'Crash');
    await sleep(120);
    await b.screenshot(join(dir, 'crash.png'));
    await sleep(250);
    await b.screenshot(join(dir, 'crash-2.png'));
    console.log(`Crash: ${await b.evaluate("document.querySelector('.fh-debug').textContent")}`);
    if (b.errors.length) console.error(b.errors.join('\n'));
  } catch {
    console.log('kein Crash innerhalb von 60 s – ohne Crash-Bild');
  }
  if (b.errors.length) console.error(b.errors.join('\n'));
} finally {
  await b.close();
}
