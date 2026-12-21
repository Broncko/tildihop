// Spiel "Jump'n'Run": Endlosläufer mit Springen (Boden-Hindernisse) und Ducken (Luft-Hindernisse).
import { GAME } from '../config.js';
import { createGame } from '../game.js';
import { createSfx } from '../audio/sfx.js';

export const jumpnrun = {
  id: 'jumpnrun',
  name: "Jump'n'Run",
  description: 'Lauf los! Spring über Steine und Abgründe und duck dich unter Vögeln und Wolken durch.',
  gestures: ['JUMP', 'DUCK'], // verstandene Bewegungen (Teilmenge von GESTURE_TYPES)
  defaultCharacter: GAME.defaultCharacter,
  music: 'adventure',

  /**
   * Startet das Spiel auf dem Canvas.
   * env = { characterId?, music? } – music ist der Musik-Player (js/audio/music.js).
   * Liefert die Instanz-Schnittstelle, die für alle Spiele gleich ist:
   *   handleGesture({ type, ... }, source), setPaused(bool), destroy()
   */
  create(canvas, env = {}) {
    const music = env.music;
    const sfx = music && createSfx(music);
    if (music) music.play(this.music);
    let playing = this.music;
    // Neues Level hörbar machen: Fanfare, Musik schneller/voller; Endgegner mit eigenem Stück.
    function onEvent(evt) {
      if (!music || evt.type !== 'level') return;
      const track = evt.boss ? evt.boss.music : jumpnrun.music;
      if (track !== playing) {
        music.play(track);
        playing = track;
      }
      if (evt.boss) sfx.timeUp();
      else {
        music.setIntensity(evt.level);
        sfx.levelUp();
      }
    }
    const game = createGame(canvas, {
      character: env.characterId || this.defaultCharacter, level: env.level, onEvent,
    });
    return {
      handleGesture(evt, source = 'remote') {
        if (evt.type === 'JUMP') game.triggerJump(source);
        else if (evt.type === 'DUCK') game.setDuck(evt.active === true, source);
      },
      setPaused(paused) {
        game.setPaused(paused);
        if (music) paused ? music.pause() : music.resume();
      },
      destroy() {
        if (music) music.stop();
        game.destroy();
      },
    };
  },
};
