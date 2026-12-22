// Spielauswahl-Dialog für den TV: Karten per Pfeiltasten (Fernbedienung) oder Klick wählen,
// Enter/OK startet. Rein DOM, kennt nur die Spiele-Liste.
import { GESTURE_TYPES } from './gestures/types.js';

export function createGameMenu({ root, list, games, onSelect, extra = [] }) {
  let open = false;
  const buttons = [];

  for (const game of games) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.className = 'game-card';
    btn.dataset.id = game.id;
    const title = document.createElement('strong');
    title.textContent = game.name;
    const desc = document.createElement('span');
    desc.textContent = game.description || '';
    const moves = document.createElement('em');
    moves.textContent = game.gestures.map((g) => GESTURE_TYPES[g].label).filter(Boolean).join(' · ');
    btn.append(title, desc, moves);
    btn.addEventListener('click', () => { if (!game.gesperrt?.()) onSelect(game.id); });
    li.append(btn);
    list.append(li);
    buttons.push(btn);
  }

  // Gesperrte Spiele (z. B. Level 2 vor Level 1) bleiben sichtbar, lassen sich aber nicht starten.
  function sperren() {
    games.forEach((game, i) => {
      const grund = game.gesperrt?.() || null, btn = buttons[i];
      btn.classList.toggle('gesperrt', !!grund);
      btn.setAttribute('aria-disabled', String(!!grund));
      btn.querySelector('strong').textContent = (grund ? '🔒 ' : '') + game.name;
      btn.querySelector('span').textContent = grund || game.description || '';
    });
  }

  const stops = [...buttons, ...extra]; // mit den Pfeiltasten erreichbar

  function move(delta) {
    const i = stops.indexOf(document.activeElement);
    const next = (Math.max(i, 0) + delta + stops.length) % stops.length;
    stops[next].focus();
  }

  document.addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.code === 'ArrowRight' || e.code === 'ArrowDown') {
      e.preventDefault();
      move(1);
    } else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') {
      e.preventDefault();
      move(-1);
    }
  });

  return {
    show() {
      open = true;
      sperren();
      root.classList.remove('hidden');
      (buttons[0] || root).focus();
    },
    hide() {
      open = false;
      root.classList.add('hidden');
    },
    get isOpen() {
      return open;
    },
  };
}
