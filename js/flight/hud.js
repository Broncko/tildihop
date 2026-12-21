// HUD von "Tilda fliegt" als HTML-Overlay (nicht im WebGL): Punkte, Leben, Level-Uhr, Hinweis,
// kurze Einblendungen, Ergebnisbildschirm und (?debug=1) FPS/Draw-Calls.
// Schreibt ins DOM nur bei Änderungen (schwache TV-Browser).

export function createFlightHud(anchor) {
  const root = document.createElement('div');
  root.className = 'flight-hud';
  root.innerHTML = `
    <div class="fh-score" data-r="score">0</div>
    <div class="fh-lives" data-r="lives"></div>
    <div class="fh-clock" data-r="clock"><span data-r="level">Level 1</span><b data-r="time">0:45</b></div>
    <div class="fh-hint" data-r="hint">Arme ausbreiten!</div>
    <div class="fh-banner" data-r="banner"><b data-r="bannerTitle"></b><span data-r="bannerSub"></span></div>
    <div class="fh-pop" data-r="pop"></div>
    <div class="fh-debug" data-r="debug" hidden></div>
    <div class="overlay fh-result hidden" data-r="result">
      <div class="pair-box">
        <h1 data-r="title"></h1>
        <p class="fh-final"><strong data-r="final">0</strong> Punkte</p>
        <p data-r="reached"></p>
        <p data-r="best"></p>
        <p class="hint">OK oder Arme ausbreiten = nochmal · Zurück = Spielauswahl</p>
      </div>
    </div>`;
  const ref = (k) => root.querySelector(`[data-r="${k}"]`);
  const el = {
    score: ref('score'), lives: ref('lives'), hint: ref('hint'), pop: ref('pop'), debug: ref('debug'),
    result: ref('result'), title: ref('title'), final: ref('final'), best: ref('best'),
    clock: ref('clock'), level: ref('level'), time: ref('time'), reached: ref('reached'),
    banner: ref('banner'), bannerTitle: ref('bannerTitle'), bannerSub: ref('bannerSub'),
  };
  // Direkt hinter dem Canvas einhängen: so bleiben die Overlays der TV-Shell (Kopplung, Auswahl) darüber.
  anchor.after(root);

  const shown = { score: null, lives: null, livesMax: null, hint: null, level: null, time: null };
  let popTimer = null;
  let bannerTimer = null;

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
    // Level und Restzeit (ms); bei 0: „Ziel!“ (Zielring kommt), die letzten 10 s hervorgehoben
    setClock(level, ms) {
      if (shown.level !== level) {
        shown.level = level;
        el.level.textContent = `Level ${level}`;
      }
      const sec = Math.ceil(ms / 1000);
      if (shown.time === sec) return;
      shown.time = sec;
      el.time.textContent = sec > 0 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : 'Ziel!';
      el.clock.classList.toggle('low', sec > 0 && sec <= 10);
      el.clock.classList.toggle('goal', sec <= 0);
    },
    // große Einblendung in der Bildmitte (Levelstart), ca. 2,5 s
    banner(title, sub = '') {
      el.bannerTitle.textContent = title;
      el.bannerSub.textContent = sub;
      el.banner.classList.remove('show');
      void el.banner.offsetWidth;
      el.banner.classList.add('show');
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => el.banner.classList.remove('show'), 2500);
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
    showResult({ score, best, record, level }) {
      el.title.textContent = record ? 'Neuer Rekord!' : 'Gelandet!';
      el.final.textContent = String(score);
      el.reached.textContent = level ? `Level ${level} erreicht` : '';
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
      clearTimeout(bannerTimer);
      root.remove();
    },
  };
}
