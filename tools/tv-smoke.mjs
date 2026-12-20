// Headless-Browser-Test der TV-Seite (ohne Abhängigkeiten, Chrome per DevTools-Protokoll).
//   node tools/tv-smoke.mjs [--runs 10] [--full] [--shots DIR]
// Prüft: Laden, Spielauswahl, Start von "Tilda fliegt" (Ladeanzeige → HUD), Lenken per Tastatur,
// Draw-Calls (?debug=1) ≤ 150, Esc zurück zur Auswahl ohne Konsolenfehler, Speicher nach
// mehrfachem Starten/Beenden, Jump'n'Run startet weiterhin. --full spielt bis zum
// Ergebnisbildschirm und startet mit Enter neu. Braucht Netz (three.js, PeerJS vom CDN).
// Chrome-Pfad: CHROME=/pfad/zu/chrome (Standard: macOS-Pfad bzw. google-chrome).
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const RUNS = Number(opt('--runs', 10));
const FULL = args.includes('--full');
const SHOTS = opt('--shots', null);
const CHROME = process.env.CHROME
  || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- statischer Server ----------
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(ROOT, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---------- Chrome ----------
const profile = await mkdtemp(join(tmpdir(), 'tildihop-smoke-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,720',
  '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check',
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsBrowser = await new Promise((resolve, reject) => {
  let buf = '';
  chrome.stderr.on('data', (d) => {
    buf += d;
    const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) resolve(m[1]);
  });
  chrome.on('exit', (c) => reject(new Error(`Chrome beendet (${c})`)));
  setTimeout(() => reject(new Error('Chrome startet nicht')), 15000);
});
const port = new URL(wsBrowser).port;
const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = pages.find((p) => p.type === 'page');

// ---------- CDP ----------
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let nextId = 1;
const pending = new Map();
const errors = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    errors.push(`Exception: ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`);
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    errors.push(`console.error: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`);
  } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    errors.push(`Log: ${msg.params.entry.text} ${msg.params.entry.url || ''}`);
  }
};
const cdp = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
async function evaluate(expr) {
  const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`${expr}: ${r.exceptionDetails.exception?.description}`);
  return r.result.value;
}
async function waitFor(expr, ms = 20000, what = expr) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await evaluate(expr)) return;
    await sleep(100);
  }
  throw new Error(`Zeitüberschreitung: ${what}`);
}
const KEYS = { Escape: 27, Enter: 13, ArrowLeft: 37, ArrowRight: 39 };
async function key(code, type = 'press') {
  const ev = { key: code, code, windowsVirtualKeyCode: KEYS[code], nativeVirtualKeyCode: KEYS[code] };
  if (type !== 'up') await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...ev });
  if (type !== 'down') await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...ev });
}
async function shot(name) {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
}
async function heapMB() {
  await cdp('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp('Runtime.getHeapUsage');
  return usedSize / 1048576;
}

const MENU_OPEN = "!document.getElementById('menu').classList.contains('hidden')";
const IN_FLIGHT = "!!document.querySelector('.flight-hud') && document.getElementById('loading').classList.contains('hidden')";
const CLEAN = "!document.querySelector('canvas#game') && !document.querySelector('.flight-hud')";

let failed = false;
const check = (ok, text) => {
  console.log(`${ok ? '✔' : '✘'} ${text}`);
  if (!ok) failed = true;
};

try {
  await cdp('Runtime.enable');
  await cdp('Log.enable');
  await cdp('Page.enable');
  await cdp('Page.navigate', { url: `${base}/tv.html?debug=1` });
  await waitFor("document.readyState === 'complete' && !!document.querySelector('.game-card')", 20000, 'TV-Seite geladen');
  await evaluate("document.getElementById('overlay').click()");
  await waitFor(MENU_OPEN, 5000, 'Spielauswahl offen');
  check(true, 'TV-Seite geladen, Spielauswahl offen');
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
  ws.close();
  chrome.kill();
  server.close();
  await sleep(300);
  await rm(profile, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
