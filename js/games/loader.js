// Lade-Steuerung für Spiel-Instanzen (DOM-frei, in Node testbar).
// create() darf eine Instanz synchron oder ein Promise liefern (z. B. wenn three.js nachgeladen wird).
// Jeder Start bekommt eine Generation; Abbruch (Esc) oder ein neuer Start erhöht sie.
// Ein Ergebnis oder Fehler einer veralteten Generation wird verworfen. Eine trotzdem fertige
// Instanz wird sofort zerstört, damit sie nicht doch noch läuft (Musik, Listener).
export function createGameLoader() {
  let generation = 0;
  let loading = false;

  return {
    get loading() {
      return loading;
    },

    /**
     * produce() liefert die Instanz oder ein Promise darauf.
     * onReady(instance) nur, wenn der Start nicht abgebrochen wurde; sonst onError(err).
     */
    load(produce, { onReady, onError }) {
      const mine = ++generation;
      loading = true;
      let pending;
      try {
        pending = Promise.resolve(produce());
      } catch (err) {
        pending = Promise.reject(err);
      }
      pending.then(
        (instance) => {
          if (mine !== generation) {
            if (instance && typeof instance.destroy === 'function') instance.destroy();
            return;
          }
          loading = false;
          onReady(instance);
        },
        (err) => {
          if (mine !== generation) return;
          loading = false;
          onError(err);
        },
      );
    },

    /** Bricht den laufenden Start ab; ein später fertiges Ergebnis wird verworfen. */
    cancel() {
      generation++;
      loading = false;
    },
  };
}
