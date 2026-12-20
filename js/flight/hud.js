// HUD von "Tilda fliegt" als HTML-Overlay (nicht im WebGL): Punkte, Leben, Hinweis,
// kurze Einblendungen, Ergebnisbildschirm und (?debug=1) FPS/Draw-Calls.
// Schreibt ins DOM nur bei Änderungen (schwache TV-Browser).

export function createFlightHud(anchor) {
  const root = document.createElement('div');
  root.className = 'flight-hud';
  root.innerHTML = `
    <div class="fh-score" data-r="score">0</div>
    <div class="fh-lives" data-r="lives"></div>
    <div class="fh-hint" data-r="hint">Arme ausbreiten!</div>
    <div class="fh-pop" data-r="pop"></div>
    <div class="fh-debug" data-r="debug" hidden></div>
    <div class="overlay fh-result hidden" data-r="result">
      <div class="pair-box">
        <h1 data-r="title"></h1>
        <p class="fh-final"><strong data-r="final">0</strong> Punkte</p>
        <p data-r="best"></p>
        <p class="hint">Enter/OK oder Arme ausbreiten = nochmal · Esc = Spielauswahl</p>
      </div>
    </div>`;
  const ref = (k) => root.querySelector(`[data-r="${k}"]`);
  const el = {
    score: ref('score'), lives: ref('lives'), hint: ref('hint'), pop: ref('pop'), debug: ref('debug'),
    result: ref('result'), title: ref('title'), final: ref('final'), best: ref('best'),
  };
  // Direkt hinter dem Canvas einhängen: so bleiben die Overlays der TV-Shell (Kopplung, Auswahl) darüber.
  anchor.after(root);

  const shown = { score: null, lives: null, livesMax: null, hint: null };
  let popTimer = null;

  return {
    setScore(n) {
      if (shown.score === n) return;
      shown.score = n;
      el.score.textContent = String(n);
    },
    setLives(n, max) {
      if (shown.lives === n && shown.livesMax === max) return;
      shown.lives = n;
      shown.livesMax = max;
      el.lives.textContent = '';
      for (let i = 0; i < max; i++) {
        const h = document.createElement('span');
        h.textContent = '♥';
        if (i >= n) h.className = 'lost';
        el.lives.append(h);
      }
    },
    showHint(on) {
      if (shown.hint === on) return;
      shown.hint = on;
      el.hint.classList.toggle('hidden', !on);
    },
    pop(text) {
      el.pop.textContent = text;
      el.pop.classList.remove('show');
      void el.pop.offsetWidth; // Animation neu starten
      el.pop.classList.add('show');
      clearTimeout(popTimer);
      popTimer = setTimeout(() => el.pop.classList.remove('show'), 700);
    },
    showResult({ score, best, record }) {
      el.title.textContent = record ? 'Neuer Rekord!' : 'Gelandet!';
      el.final.textContent = String(score);
      el.best.textContent = `Rekord: ${best}`;
      el.result.classList.remove('hidden');
    },
    hideResult() {
      el.result.classList.add('hidden');
    },
    setDebug(text) {
      el.debug.hidden = false;
      el.debug.textContent = text;
    },
    destroy() {
      clearTimeout(popTimer);
      root.remove();
    },
  };
}
