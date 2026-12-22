// Lokaler Server zum Entwickeln: node tools/serve.mjs [port]   (Standard 8080, nur dieser Rechner)
// Verbietet dem Browser das Zwischenspeichern. "python3 -m http.server" tut das nicht: Dort kann Chrome beim
// Aufruf über die Adresszeile alte JS-Dateien verwenden.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.argv[2]) || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };

createServer(async (req, res) => {
  const head = { 'cache-control': 'no-store' };
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT) || file.slice(ROOT.length).split(sep).some((t) => t.startsWith('.'))) throw new Error('nicht erlaubt');
    const data = await readFile(file);
    res.writeHead(200, { ...head, 'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream' }).end(data);
  } catch {
    res.writeHead(404, head).end('Nicht gefunden');
  }
}).listen(PORT, 'localhost', () => console.log(`TV:    http://localhost:${PORT}/tv.html\nHandy: http://localhost:${PORT}/play.html?room=CODE`));
