// Screenshot einer Seite des Repos (headless Chrome), z. B. die Posen der 3D-Figur:
//   node tools/screenshot.mjs "docs/figures/tilda-plane.html?still=1" docs/figures/tilda-plane-poses.png [1280x480]
import { openBrowser, sleep } from './browser.mjs';

const [page, out, size = '1280x720'] = process.argv.slice(2);
if (!page || !out) {
  console.error('Aufruf: node tools/screenshot.mjs <seite> <ausgabe.png> [BxH]');
  process.exit(2);
}
const [width, height] = size.split('x').map(Number);
const b = await openBrowser({ width, height });
try {
  await b.goto(page);
  // Die Seite meldet sich mit <body data-ready="1"> fertig (z. B. nach dem ersten WebGL-Bild).
  await b.waitFor("document.body?.dataset.ready === '1'", 30000, 'Seite bereit (body[data-ready])');
  await sleep(500);
  await b.screenshot(out);
  if (b.errors.length) console.error(b.errors.join('\n'));
  console.log(`gespeichert: ${out}`);
} finally {
  await b.close();
}
process.exit(b.errors.length ? 1 : 0);
