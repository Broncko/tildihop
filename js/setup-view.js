// Einrichtung am TV. Schritt 1: Kamerabild vom Handy (gespiegelt) mit einem Umriss, der sich an die
// Größe der Person anpasst. Schritt 2: Bewegungstest; der Umriss macht jede Bewegung vor, die Liste
// zeigt erkannt (✓) oder nicht erkannt (✗). Rein DOM; bewertet wird am Handy (js/pose/position.js,
// js/pose/practice.js).
import { HINTS, STATUS } from './pose/position.js';
import { STEPS, practiceText } from './pose/practice.js';

const SVG = 'http://www.w3.org/2000/svg';
const LEAD = 'Der Umriss passt sich deiner Größe an. Stell dich hinein, bis er grün wird.';

// Umriss einer stehenden Person: x in Körperhöhen um die Mitte, y als Anteil der Körperhöhe.
const BODY = [
  [-0.04, 0.14], [-0.13, 0.18], [-0.18, 0.5], [-0.135, 0.52], [-0.11, 0.28], [-0.1, 0.55],
  [-0.1, 1], [-0.02, 1], [0, 0.6],
];
const WINGS = [ // Arme ausgebreitet
  [-0.04, 0.14], [-0.13, 0.17], [-0.42, 0.18], [-0.42, 0.225], [-0.12, 0.26], [-0.1, 0.55],
  [-0.1, 1], [-0.02, 1], [0, 0.6],
];
const pathOf = (half) => `M${[...half, ...half.slice().reverse().map(([x, y]) => [-x, y])].map((p) => p.join(',')).join(' L')} Z`;

export function createSetupView(root) {
  const $ = (id) => root.querySelector(`#${id}`);
  const video = $('setup-video'), svg = $('setup-outline'), wait = $('setup-wait'), hint = $('setup-hint');
  const fill = $('setup-progress-fill'), title = $('setup-title'), lead = $('setup-lead'), list = $('setup-steps'), skip = $('setup-skip');
  const back = $('setup-back');
  let waiting = null; // Text, bis die ersten Daten kommen (eigene Kamera), sonst der fürs Handy
  let open = false, shown = null, step = null, W = 480, H = 640;
  let outline = null;

  // place: Lage und Größe (laufend), move: vorgemachte Bewegung (CSS-Animation)
  const place = document.createElementNS(SVG, 'g');
  const move = document.createElementNS(SVG, 'g');
  const path = document.createElementNS(SVG, 'path');
  const head = document.createElementNS(SVG, 'circle');
  head.setAttribute('cx', 0);
  head.setAttribute('cy', 0.065);
  head.setAttribute('r', 0.065);
  move.append(path, head);
  place.append(move);
  svg.append(place);

  const items = STEPS.map((s) => {
    const li = document.createElement('li');
    li.textContent = s.name;
    list.append(li);
    return li;
  });

  function draw() {
    const o = outline || { x: 0.5, top: 0.16, height: 0.7, wide: 1 };
    const h = o.height * H;
    place.setAttribute('transform', `translate(${(o.x * W).toFixed(1)} ${(o.top * H).toFixed(1)}) scale(${(h * o.wide).toFixed(1)} ${h.toFixed(1)})`);
  }
  function layout(w = 480, h = 640) {
    W = w;
    H = h;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    root.querySelector('.setup-stage').style.aspectRatio = `${W} / ${H}`;
    draw();
  }
  function setMove(id) {
    if (move.dataset.move === id) return;
    move.dataset.move = id;
    path.setAttribute('d', pathOf(id === 'arms' || id === 'tilt' ? WINGS : BODY));
  }
  setMove('none');
  layout();
  video.addEventListener('loadedmetadata', () => layout(video.videoWidth || 480, video.videoHeight || 640));

  const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  function setState(kind, text) {
    root.dataset.status = kind;
    if (shown === text) return;
    shown = text;
    hint.textContent = text;
  }

  function showPosition(status, progress, text) {
    step = null;
    list.hidden = skip.hidden = true;
    set(title, 'Aufstellen');
    set(lead, LEAD);
    setMove('none');
    setState(status === STATUS.OK ? 'ok' : status === STATUS.NONE || !status ? 'none' : 'bad', text);
    fill.style.width = `${Math.round(Math.max(0, Math.min(1, progress || 0)) * 100)}%`;
  }

  function showPractice(p) {
    step = p.done ? null : p.step;
    list.hidden = false;
    skip.hidden = !!p.done;
    set(title, p.done ? 'Fertig!' : 'Bewegungen testen');
    set(lead, p.done ? '' : `${STEPS[p.step].name}${p.round > 1 ? ' – zweiter Versuch' : ''}`);
    const kind = p.done || p.phase === 'ok' ? 'ok' : p.phase === 'no' || (p.phase === 'active' && p.note) ? 'bad' : p.phase === 'lost' ? 'none' : 'task';
    setState(kind, practiceText(p));
    setMove(!p.done && p.phase === 'active' ? STEPS[p.step].id : p.phase === 'ready' && STEPS[p.step].id === 'tilt' ? 'tilt' : 'none');
    items.forEach((li, i) => { li.className = !p.done && i === p.step && p.phase !== 'ok' && p.phase !== 'no' ? 'now' : p.results[i] || ''; });
    fill.style.width = `${Math.round((p.results.filter(Boolean).length / STEPS.length) * 100)}%`;
  }

  return {
    get isOpen() {
      return open;
    },
    /** laufender Schritt des Bewegungstests, sonst null */
    get step() {
      return step;
    },
    /** wait: Text, bis Daten kommen; ownCamera: Kamera dieses Geräts statt Handy */
    show({ ownCamera = false, wait: text = null } = {}) {
      open = true;
      back.hidden = !ownCamera;
      this.setWaiting(text);
      outline = null;
      draw();
      root.classList.remove('hidden');
      this.update(null);
    },
    hide() {
      open = false;
      step = null;
      root.classList.add('hidden');
      this.setStream(null);
    },
    setWaiting(text) {
      waiting = text;
      wait.textContent = text || 'Kamera startet am Handy …';
      if (open) this.update(null);
    },
    setStream(stream) {
      video.srcObject = stream || null;
      wait.hidden = !!stream;
      if (stream) video.play().catch(() => {}); // stumm, Autoplay erlaubt
      if (!stream) this.update(null);
    },
    // msg = { status, progress, outline, practice } vom Handy bzw. der eigenen Kamera; null = noch keine Daten
    update(msg) {
      if (!msg) {
        showPosition(null, 0, waiting || (video.srcObject ? HINTS.none : 'Tippe am Handy auf „Kamera starten“'));
        return;
      }
      const o = msg.outline;
      if (o && ['x', 'top', 'height', 'wide'].every((k) => Number.isFinite(o[k]))) {
        outline = o;
        draw();
      }
      const p = msg.practice;
      if (p && STEPS[p.step] && Array.isArray(p.results)) showPractice(p);
      else {
        const status = HINTS[msg.status] ? msg.status : STATUS.NONE;
        showPosition(status, msg.progress, HINTS[status]);
      }
    },
  };
}
