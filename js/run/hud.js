// Anzeige des Lauf-Spiels als HTML über dem Canvas: Sterne, Countdown, kurze Rückmeldungen, Ergebnis.
export function createRunHud(anchor) {
  const root = document.createElement('div');
  root.className = 'run-hud';
  root.innerHTML = `
    <div class="rh-score"><span>★</span> <b data-r="score">0</b></div>
    <div class="rh-pop" data-r="pop"></div>
    <div class="rh-nochmal" data-r="nochmal" role="status" hidden></div>
    <div class="fh-debug" data-r="debug" hidden></div>
    <div class="overlay rh-result hidden" data-r="result">
      <div class="pair-box">
        <h1 data-r="title"></h1>
        <p class="rh-stars" data-r="stars"></p>
        <p class="fh-final"><strong data-r="final"></strong> Hindernisse geschafft</p>
        <p class="rh-weiter" data-r="weiter" hidden></p>
        <p class="hint"><span data-r="taste">Springen oder OK = nochmal</span> · Zurück = Spielauswahl</p>
      </div>
    </div>`;
  const el = Object.fromEntries([...root.querySelectorAll('[data-r]')].map((e) => [e.dataset.r, e]));
  anchor.after(root); // hinter dem Canvas, unter den Overlays der TV-Shell
  return {
    setScore(n) { el.score.textContent = String(n); },
    pop(text, art = '') {
      el.pop.textContent = text;
      el.pop.className = `rh-pop ${art}`;
      void el.pop.offsetWidth; // Animation neu starten
      el.pop.classList.add('show');
    },
    /** Hinweis in der Pause nach einem Treffer (Level, in denen alles geschafft werden muss) */
    showNochmal({ geschafft, gesamt, speicher = false }) {
      el.nochmal.innerHTML = `<strong>Gleich nochmal ${speicher ? 'ab dem Drachen' : 'von vorn'}!</strong><span></span>`;
      el.nochmal.lastChild.textContent = `${geschafft} von ${gesamt} Hindernissen geschafft`;
      el.nochmal.hidden = false;
    },
    hideNochmal() { el.nochmal.hidden = true; },
    showResult({ geschafft, gesamt, sterne, weiter = null }) {
      el.weiter.hidden = !weiter;
      el.weiter.textContent = weiter ? `Level ${weiter} ist offen!` : '';
      el.taste.textContent = weiter ? `Springen oder OK = Level ${weiter}` : 'Springen oder OK = nochmal';
      el.title.textContent = ['Geschafft!', 'Gut gemacht!', 'Fantastisch!'][sterne - 1];
      el.stars.textContent = '★'.repeat(sterne);
      el.final.textContent = `${geschafft} von ${gesamt}`;
      el.result.classList.remove('hidden');
    },
    hideResult() { el.result.classList.add('hidden'); },
    setDebug(text) { el.debug.hidden = false; el.debug.textContent = text; },
    destroy() { root.remove(); },
  };
}
