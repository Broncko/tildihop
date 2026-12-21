// Tastenzuordnung für Tastatur und TV-Fernbedienung (rein, ohne DOM, in Node testbar).
// TV-Browser füllen KeyboardEvent unterschiedlich: manche nur keyCode, manche key oder code.
// Deshalb wird jede Aktion über alle drei Merkmale erkannt.
//
// Aktionen:
//   up     Steuerkreuz hoch / Pfeil hoch / Leertaste / W   → Springen
//   down   Steuerkreuz runter / Pfeil runter / S           → Ducken
//   left   Steuerkreuz links / Pfeil links / A             → Lenken, Auswahl
//   right  Steuerkreuz rechts / Pfeil rechts / D           → Lenken, Auswahl
//   ok     OK (Select) / Enter                             → Start, Neustart, weiter
//   back   Zurück / Esc / Rücktaste                        → Spielauswahl
//   mute   Play/Pause / Menü / M                           → Ton an/aus
// Gemessene Codes am Fire TV: siehe docs/spikes/fernbedienung.html und #18.

const TABLE = {
  up: { codes: ['ArrowUp', 'KeyW', 'Space'], keys: ['ArrowUp', 'Up', ' '], keyCodes: [38, 32] },
  down: { codes: ['ArrowDown', 'KeyS'], keys: ['ArrowDown', 'Down'], keyCodes: [40] },
  left: { codes: ['ArrowLeft', 'KeyA'], keys: ['ArrowLeft', 'Left'], keyCodes: [37] },
  right: { codes: ['ArrowRight', 'KeyD'], keys: ['ArrowRight', 'Right'], keyCodes: [39] },
  // 23 = Android DPAD_CENTER, 66 = Android ENTER (manche Fire-TV-Browser reichen sie durch)
  ok: { codes: ['Enter', 'NumpadEnter', 'Select'], keys: ['Enter', 'Select', 'Accept'], keyCodes: [13, 23, 66] },
  // 8 Rücktaste, 27 Esc, 4 Android BACK, 10009 Samsung, 461 LG
  back: { codes: ['Escape', 'Backspace', 'BrowserBack', 'GoBack'], keys: ['Escape', 'Esc', 'Backspace', 'BrowserBack', 'GoBack'], keyCodes: [27, 8, 4, 10009, 461] },
  // 179 Play/Pause, 85 Android MEDIA_PLAY_PAUSE, 93 Kontextmenü, 82 Android MENU
  mute: { codes: ['KeyM', 'MediaPlayPause', 'ContextMenu'], keys: ['m', 'M', 'MediaPlayPause', 'ContextMenu', 'Menu'], keyCodes: [179, 85, 93, 82] },
};

const ORDER = ['back', 'ok', 'mute', 'up', 'down', 'left', 'right'];

/** Aktion zu einem KeyboardEvent (oder einem Objekt mit code/key/keyCode), sonst null. */
export function actionOf(e) {
  if (!e) return null;
  const code = e.code || '';
  const key = e.key || '';
  const keyCode = e.keyCode || e.which || 0;
  const unknown = (v) => !v || v === 'Unidentified';
  // erst das genaueste Merkmal (code), dann key, dann keyCode
  if (!unknown(code)) for (const a of ORDER) if (TABLE[a].codes.includes(code)) return a;
  if (!unknown(key)) for (const a of ORDER) if (TABLE[a].keys.includes(key)) return a;
  // keyCode nur, wenn der Browser code nicht liefert und key kein Schriftzeichen ist
  // (auf einer Tastatur ist keyCode 82 das „R“, auf Android-Fernbedienungen die Menütaste)
  if (unknown(code) && (unknown(key) || key.length > 1)) {
    for (const a of ORDER) if (TABLE[a].keyCodes.includes(keyCode)) return a;
  }
  return null;
}

/**
 * Langes Drücken einer Taste erkennen (z. B. OK ≥ 800 ms). Funktioniert mit und ohne
 * Wiederholungs-Ereignisse: press() bei jedem keydown (auch Wiederholungen), release() bei keyup.
 * Beide liefern true genau einmal, wenn die Haltedauer erreicht ist.
 */
export function createLongPress(ms = 800) {
  let since = null;
  let fired = false;
  return {
    press(t) {
      if (since === null) {
        since = t;
        fired = false;
      }
      if (!fired && t - since >= ms) {
        fired = true;
        return true;
      }
      return false;
    },
    release(t) {
      const hit = since !== null && !fired && t - since >= ms;
      since = null;
      fired = false;
      return hit;
    },
    get held() {
      return since !== null;
    },
  };
}
