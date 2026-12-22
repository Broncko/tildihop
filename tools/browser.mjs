// Hilfsmodul für Browser-Tests ohne Abhängigkeiten: statischer Server für das Repo und
// Chrome headless, gesteuert über das DevTools-Protokoll (WebSocket, ab Node 22 eingebaut).
// Chrome-Pfad: CHROME=/pfad/zu/chrome (Standard: macOS-Pfad bzw. google-chrome).
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEYS = { Escape: 27, Enter: 13, ArrowLeft: 37, ArrowRight: 39, Space: 32 };

// fakeCamera: Chrome liefert ein Testbild als Kamera und erlaubt sie ohne Nachfrage.
// gpu: echte Grafikkarte statt Software-Renderer (nur damit sind Bildzeiten aussagekräftig).
export async function openBrowser({ width = 1280, height = 720, fakeCamera = false, cameraFile = null, gpu = false } = {}) {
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

  const profile = await mkdtemp(join(tmpdir(), 'tildihop-browser-'));
  const chromePath = process.env.CHROME
    || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
  const chrome = spawn(chromePath, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    ...(gpu ? [`--use-angle=${process.platform === 'darwin' ? 'metal' : 'default'}`, '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    `--window-size=${width},${height}`,
    '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check',
    ...(fakeCamera ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] : []),
    ...(cameraFile ? [`--use-file-for-fake-video-capture=${cameraFile}`] : []), // .mjpeg oder .y4m statt Testbild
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

  const main = await attachPage(page.webSocketDebuggerUrl, base);

  return {
    ...main,
    // Weiterer Tab (z. B. die Handy-Seite neben dem TV)
    async newPage() {
      const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
      const info = await res.json();
      return attachPage(info.webSocketDebuggerUrl, base);
    },
    async close() {
      main.ws.close();
      chrome.kill();
      server.close();
      await sleep(300);
      await rm(profile, { recursive: true, force: true });
    },
  };
}

// Steuert einen Tab über das DevTools-Protokoll; sammelt Konsolenfehler in errors.
async function attachPage(wsUrl, base) {
  const ws = new WebSocket(wsUrl);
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
  await cdp('Runtime.enable');
  await cdp('Log.enable');
  await cdp('Page.enable');

  async function evaluate(expr) {
    const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`${expr}: ${r.exceptionDetails.exception?.description}`);
    return r.result.value;
  }


  async function evaluate(expr) {
    const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`${expr}: ${r.exceptionDetails.exception?.description}`);
    return r.result.value;
  }

  return {
    base,
    ws,
    errors,
    cdp,
    evaluate,
    async goto(path) {
      await cdp('Page.navigate', { url: `${base}/${path}` });
    },
    async waitFor(expr, ms = 20000, what = expr) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        if (await evaluate(expr)) return;
        await sleep(100);
      }
      throw new Error(`Zeitüberschreitung: ${what}`);
    },
    async key(code, type = 'press') {
      const letter = /^Key[A-Z]$/.test(code) ? code.slice(3) : null;
      const vk = KEYS[code] ?? (letter ? letter.charCodeAt(0) : 0);
      const keyText = code === 'Space' ? ' ' : letter ? letter.toLowerCase() : code;
      const ev = { key: keyText, code, windowsVirtualKeyCode: vk, ...(letter ? {} : { nativeVirtualKeyCode: vk }) }; // Buchstaben: falscher Mac-Code verbirgt sonst das Fenster
      if (type !== 'up') await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...ev });
      if (type !== 'down') await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...ev });
    },
    async screenshot(file) {
      await mkdir(dirname(file), { recursive: true });
      const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
      await writeFile(file, Buffer.from(data, 'base64'));
    },
    async heapMB() {
      await cdp('HeapProfiler.collectGarbage');
      const { usedSize } = await cdp('Runtime.getHeapUsage');
      return usedSize / 1048576;
    },
  };
}
