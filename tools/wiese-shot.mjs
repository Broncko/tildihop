// Standbilder, Video und Messung der Szene „Bunte Wiese“ (Spike #19), Chrome headless mit echter GPU.
//   node tools/wiese-shot.mjs <ordner> 0.5,4,8.5        Standbilder
//   node tools/wiese-shot.mjs <ordner> --video [fps] [von] [bis]   Video, auch abschnittsweise (braucht ffmpeg)
//   node tools/wiese-shot.mjs <ordner> --messen         Bildzeit in 1920×1080
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { openBrowser } from './browser.mjs';

const LEVEL = process.env.LEVEL || 1; // LEVEL=2 node tools/wiese-shot.mjs …
const [dir = '.', was = '0.5', fps = '30', von = '0', bis = ''] = process.argv.slice(2);
await mkdir(dir, { recursive: true });
const b = await openBrowser({ width: 1920, height: 1080, gpu: true });
await b.cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
try {
  await b.goto(`docs/spikes/wiese/index.html?t=0.5&level=${LEVEL}`);
  await b.waitFor('document.body && document.body.dataset.ready === "1"', 60000).catch((e) => { throw new Error(`${e.message}\n${b.errors.join('\n')}`); });
  console.log('GPU:', await b.evaluate('wiese.gpu()'), '· Laden', Math.round(await b.evaluate('wiese.ladeMs')), 'ms');
  if (was === '--messen') {
    await b.evaluate('wiese.messe(0, wiese.dauer, 0.5)'); // aufwärmen (Shader, Texturen)
    console.log(await b.evaluate('wiese.messe()'));
  } else if (was === '--video') {
    const ende = bis ? +bis : (await b.evaluate('wiese.dauer')) + 1, datei = join(dir, bis ? `bunte-wiese-${von}.mp4` : 'bunte-wiese.mp4');
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', fps, '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', datei], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let i = Math.round(von * fps); i < ende * fps; i++) {
      await b.evaluate(`wiese.zeige(${i / fps})`);
      const { data } = await b.cdp('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
      if (!ff.stdin.write(Buffer.from(data, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    await new Promise((r) => ff.on('close', r));
    console.log(datei);
  } else {
    for (const t of was.split(',')) {
      await b.evaluate(`wiese.zeige(${+t})`);
      await b.screenshot(join(dir, `t${String(+t).padStart(4, '0')}.png`));
    }
    console.log(await b.evaluate('JSON.stringify(wiese.bild.info)'));
  }
} finally {
  if (b.errors.length) console.log('FEHLER', [...new Set(b.errors)].slice(0, 6).join('\n').slice(0, 3000));
  await b.close();
}
