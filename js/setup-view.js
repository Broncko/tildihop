// Einrichtung am TV: Kamerabild vom Handy (gespiegelt), Umriss als Zielposition, Farbe und Text
// zeigen, ob die Position passt, Balken für die Haltezeit. Rein DOM; die Bewertung macht das Handy
// (js/pose/position.js) und schickt { status, progress }.
import { SETUP } from './config.js';
import { HINTS, STATUS } from './pose/position.js';

const SVG = 'http://www.w3.org/2000/svg';

// Umriss einer stehenden Person: x in Körperhöhen um die Mitte, y als Anteil der Körperhöhe.
const BODY = [
  [-0.04, 0.14], [-0.13, 0.18], [-0.18, 0.5], [-0.135, 0.52], [-0.11, 0.28], [-0.1, 0.55],
  [-0.1, 1], [-0.02, 1], [0, 0.6],
];
const OUTLINE = [...BODY, ...BODY.slice().reverse().map(([x, y]) => [-x, y])];

function outlinePath(W, H) {
  const top = SETUP.outlineTop * H;
  const h = (SETUP.outlineBottom - SETUP.outlineTop) * H;
  const pts = OUTLINE.map(([x, y]) => `${(W / 2 + x * h).toFixed(1)},${(top + y * h).toFixed(1)}`);
  return { d: `M${pts.join(' L')} Z`, head: { cx: W / 2, cy: top + 0.065 * h, r: 0.065 * h } };
}

export function createSetupView(root) {
  const video = root.querySelector('#setup-video');
  const svg = root.querySelector('#setup-outline');
  const wait = root.querySelector('#setup-wait');
  const hint = root.querySelector('#setup-hint');
  const fill = root.querySelector('#setup-progress-fill');
  let open = false;
  let shown = null;

  const path = document.createElementNS(SVG, 'path');
  const head = document.createElementNS(SVG, 'circle');
  svg.append(path, head);

  function layout(W = 480, H = 640) {
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    root.querySelector('.setup-stage').style.aspectRatio = `${W} / ${H}`;
    const o = outlinePath(W, H);
    path.setAttribute('d', o.d);
    head.setAttribute('cx', o.head.cx);
    head.setAttribute('cy', o.head.cy);
    head.setAttribute('r', o.head.r);
  }
  layout();
  video.addEventListener('loadedmetadata', () => layout(video.videoWidth || 480, video.videoHeight || 640));

  function setState(status, text) {
    const kind = status === STATUS.OK ? 'ok' : status === STATUS.NONE || !status ? 'none' : 'bad';
    root.dataset.status = kind;
    if (shown !== text) {
      shown = text;
      hint.textContent = text;
    }
  }

  return {
    get isOpen() {
      return open;
    },
    show() {
      open = true;
      root.classList.remove('hidden');
      this.update(null);
    },
    hide() {
      open = false;
      root.classList.add('hidden');
      this.setStream(null);
    },
    setStream(stream) {
      video.srcObject = stream || null;
      wait.hidden = !!stream;
      if (stream) video.play().catch(() => {}); // stumm, Autoplay erlaubt
      if (!stream) this.update(null);
    },
    // msg = { status, progress } vom Handy; null = noch keine Daten
    update(msg) {
      if (!msg) {
        setState(null, video.srcObject ? HINTS.none : 'Tippe am Handy auf „Kamera starten“');
        fill.style.width = '0%';
        return;
      }
      const status = HINTS[msg.status] ? msg.status : STATUS.NONE;
      setState(status, HINTS[status]);
      fill.style.width = `${Math.round(Math.max(0, Math.min(1, msg.progress || 0)) * 100)}%`;
    },
  };
}
