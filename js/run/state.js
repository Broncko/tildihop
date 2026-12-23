// Spielregeln des Lauf-Spiels (rein, ohne DOM und Grafik, in Node testbar).
// Die Strecke läuft von selbst; das Kind springt, duckt sich und macht Seitschritte. Jedes Hindernis
// wird genau einmal bewertet: geschafft oder getroffen. Treffer beenden das Spiel nicht,
// außer mit der Regel alleNoetig: dann folgt eine kurze Pause, und das Level beginnt von vorn
// (oder am Speicherpunkt, wenn das verpasste Hindernis dahinter liegt).
// t = Zeit im Level (s). Bewegungen vom Handy kommen etwa 0,1–0,3 s verspätet, deshalb zählen
// auch frühe und knapp späte Bewegungen (Zeiten in RUN).
export const RUN = {
  countdown: 3, // s vor dem Start
  startT: 1.2, // Levelzeit beim Start (bis dahin steht die Kamera)
  gasse: 1.45, // m neben der Wegmitte
  sprungDauer: 0.86,
  sprungFrueh: 1.5, // so früh vor dem Hindernis darf man abspringen (der Sprung wird dann länger)
  sprungSpaet: 0.1, // … und so spät danach
  // Noch nicht gesprungen? Dann läuft das Spiel vor dem Hindernis langsamer. Das gleicht die Verzögerung
  // von Kamera, Erkennung und Funk aus: Wer erst direkt davor abspringt, schafft es trotzdem.
  zeitlupeAb: 0.7, // s vor dem Hindernis
  zeitlupe: 0.4, // Tempo dabei
  rufVor: 1.3, // „Spring!“ so lange vor dem Hindernis
  sprungPuffer: 0.25, // Sprung kurz vor der Landung zählt nach der Landung
  duckFrueh: 0.45, // geduckt irgendwann in diesem Zeitraum vor der Bewertung reicht
  pruefVorher: 0.08, // Ducken und Ausweichen: so lange vor dem Hindernis bewerten
  // Hinlegen dauert länger als ein Sprung: früher rufen und langsamer laufen, bis das Kind liegt
  liegeRuf: 2.6, // „Hinlegen!“ so lange vor dem Hindernis
  liegeLupeAb: 1.2,
  liegeLupe: 0.35,
  liegePruef: 0.4, // so lange vor dem Hindernis muss das Kind liegen
  liegeFrueh: 0.6, // oder irgendwann in diesem Zeitraum davor gelegen haben
  liegeTimeout: 0.9,
  liegeTaste: 0.4, // Taste ▼ so lange gehalten = hinlegen (nur in Leveln mit Hinlegen)
  duckTimeout: 0.7, // ohne Wiederholung vom Handy endet der Zustand (verlorenes Paket)
  spurTimeout: 0.9,
  moveTimeout: 0.6, // stufenlose Bewegung (MOVE) gilt so lange
  folgen: 22, // 1/s, so schnell folgt die Kamera dem Körper
  bremse: 0.6, // s, so lange ist der Lauf nach einem Treffer verlangsamt
  alleNoetig: false, // true: jedes Hindernis muss geschafft werden, sonst Neustart
  pause: 2.6, // s Pause vor diesem Neustart (danach kommt der Countdown)
  speicher: null, // Levelzeit des Speicherpunkts
  anlauf: 1.0, // s, so lange zieht das Tempo nach dem Start am Speicherpunkt an
  auslauf: 1.2, // s, so lange rollt der Lauf in der Pause aus
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const seiteVon = (h) => (h.was === 'links' ? -1 : h.was === 'rechts' ? 1 : 0);

export function createRun({ hindernisse, dauer }, cfg = {}) {
  const C = { ...RUN, ...cfg };
  const s = { hindernisse, dauer };
  const H = hindernisse.map((h) => ({
    ...h, seite: seiteVon(h),
    pruef: h.was === 'springen' ? h.t + C.sprungSpaet : h.t - (h.pruef ?? (h.was === 'hinlegen' ? C.liegePruef : C.pruefVorher)),
    ende: h.was === 'hinlegen' ? h.t + (h.bis ?? 0.6) : h.was === 'ducken' ? h.t + (h.bis ?? 0.2) : h.t + (h.halt ?? 0.25),
  }));

  const mitLiegen = H.some((h) => h.was === 'hinlegen');

  /** ab: Levelzeit des Starts; alle Hindernisse davor gelten als geschafft. */
  function restart(ab = C.startT) {
    const vorher = H.filter((h) => h.t < ab).length;
    Object.assign(s, {
      phase: 'countdown', countdown: C.countdown, t: ab, startT: ab, uhr: 0, losUhr: -9, naechstes: vorher, neuAb: C.startT,
      ergebnis: hindernisse.map((_, i) => (i < vorher ? true : null)), trefferZeit: new Map(), geschafft: vorher,
      liegt: false, liegtBis: Infinity, liegtZuletzt: -9, tasteSeit: null, aufBei: null, li: 0,
      spur: 0, spurBis: Infinity, duck: false, duckBis: Infinity, duckZuletzt: -9, spurZuletzt: 0,
      sprung: null, sprungWunsch: -9, sprungZuletzt: -9, mx: 0, my: 0, moveBis: -9, gerufen: -1, verpasst: -9, spaet: false, landung: -9, zwang: null, // zwang: Führung am Hindernis { bis, seite?, duck? }
      d: 0, vd: 0, du: 0, hoch: 0, stoss: -9,
    });
  }
  restart();

  function springe() {
    s.sprungZuletzt = s.t;
    // Früh abgesprungen? Dann so lange in der Luft bleiben, dass das Hindernis geschafft wird.
    const h = H.find((x) => x.was === 'springen' && x.t > s.t && x.t - s.t < C.sprungFrueh);
    s.sprung = { von: s.t, dauer: h ? Math.max(C.sprungDauer, h.t - s.t + (h.luft ?? 0.3)) : C.sprungDauer };
  }

  function bewerte(h) {
    if (h.was === 'springen') {
      if (s.sprung) return true;
      if (s.t - s.landung < 0.12) return true; // gerade gelandet
      return h.art === 'rollkugel' && Math.abs(s.d) > 1; // der Kugel darf man auch ausweichen
    }
    if (h.was === 'hinlegen') return s.liegt || s.t - s.liegtZuletzt < C.liegeFrueh;
    if (h.was === 'ducken') return s.liegt || s.duck || s.t - s.duckZuletzt < C.duckFrueh;
    return s.spur === h.seite || s.d * h.seite > 0.8 || (s.uhr < s.moveBis && s.mx * h.seite > 0.6);
  }

  function schritt(dt, events) {
    s.uhr += dt;
    if (s.duck && s.uhr > s.duckBis) s.duck = false;
    if (s.spur && s.uhr > s.spurBis) s.spur = 0;
    if (s.tasteSeit !== null && s.uhr - s.tasteSeit > C.liegeTaste) { s.liegt = true; s.liegtBis = Infinity; }
    if (s.liegt && s.uhr > s.liegtBis) s.liegt = false;
    if (s.phase === 'countdown') {
      const vorher = Math.ceil(s.countdown);
      s.countdown -= dt;
      const n = Math.ceil(s.countdown);
      if (s.countdown <= 0) {
        s.phase = 'lauf';
        s.losUhr = s.uhr;
        events.push({ type: 'los' });
      } else if (n < vorher) events.push({ type: 'zahl', n });
      return;
    }
    if (s.spaet) { s.spaet = false; events.push({ type: 'spaet' }); }
    if (s.phase === 'pause' && s.uhr - s.stoss >= C.pause) {
      restart(s.neuAb);
      events.push({ type: 'neustart' });
      return;
    }
    const gebremst = clamp(1 - (s.uhr - s.stoss) / C.bremse, 0, 1);
    const anlauf = s.startT > C.startT ? clamp((s.uhr - s.losUhr) / C.anlauf, 0.15, 1) : 1; // am Speicherpunkt mitten im Lauf
    const dl = dt * (1 - 0.55 * gebremst) * anlauf;
    const vorn = H[s.naechstes], bisHin = vorn?.was === 'springen' ? vorn.t - s.t : Infinity;
    const bisLiegen = vorn?.was === 'hinlegen' ? vorn.t - s.t : Infinity;
    const lupe = s.sprung ? 0 : clamp((C.zeitlupeAb - bisHin) / 0.2, 0, 1), liegeLupe = s.liegt ? 0 : clamp((C.liegeLupeAb - bisLiegen) / 0.3, 0, 1);
    const weiter = s.phase === 'pause' ? dt * clamp(1 - (s.uhr - s.stoss) / C.auslauf, 0, 1) : dl * (1 - (1 - C.zeitlupe) * lupe) * (1 - (1 - C.liegeLupe) * liegeLupe);
    s.t += weiter;
    if (s.phase === 'pause' && s.sprung) s.sprung.von -= dt - weiter; // trotzdem landen
    if (s.phase === 'lauf' && bisHin < C.rufVor && s.gerufen !== s.naechstes) {
      s.gerufen = s.naechstes;
      if (!s.sprung) events.push({ type: 'spring' });
    }
    if (s.phase === 'lauf' && bisLiegen < C.liegeRuf && s.gerufen !== s.naechstes) {
      s.gerufen = s.naechstes;
      if (!s.liegt) events.push({ type: 'leg' });
    }
    if (s.aufBei !== null && s.t > s.aufBei) { s.aufBei = null; if (s.phase === 'lauf') events.push({ type: 'auf' }); }
    if (s.liegt) s.liegtZuletzt = s.t;
    const move = s.uhr < s.moveBis;
    if (s.duck || (move && s.my > 0.95)) s.duckZuletzt = s.t;

    if (s.sprung) {
      const u = (s.t - s.sprung.von) / s.sprung.dauer;
      s.hoch = u < 1 ? 4 * u * (1 - u) : 0;
      if (u >= 1) { s.sprung = null; s.landung = s.t; }
    }
    if (!s.sprung && s.uhr - s.sprungWunsch < C.sprungPuffer && s.phase === 'lauf') { s.sprungWunsch = -9; springe(); }

    while (s.phase === 'lauf' && s.naechstes < H.length && s.t >= H[s.naechstes].pruef) {
      const i = s.naechstes++, h = H[i], ok = bewerte(h);
      s.ergebnis[i] = ok;
      if (ok) s.geschafft++;
      else { s.stoss = s.uhr; s.trefferZeit.set(i, s.t); }
      // Führung, damit die Kamera nicht durch das Hindernis läuft (auch nach einem Treffer)
      if (h.was !== 'springen') s.zwang = { bis: h.ende, seite: h.seite, duck: h.was === 'ducken' || h.was === 'hinlegen', liegen: h.was === 'hinlegen' };
      if (h.was === 'hinlegen') s.aufBei = h.ende;
      const e = { type: ok ? 'geschafft' : 'treffer', i, h };
      if (h.was === 'springen' && !ok) { // warum: vorher gesprungen, aber zu früh, oder gar kein Sprung angekommen
        e.grund = s.t - s.sprungZuletzt < 3 ? 'frueh' : 'keiner';
        s.verpasst = s.uhr;
      }
      if (h.was === 'hinlegen' && !ok) e.grund = s.t - s.duckZuletzt < 1 ? 'tiefer' : 'liegen';
      events.push(e);
      if (!ok && C.alleNoetig) {
        s.phase = 'pause';
        const speicher = C.speicher !== null && h.t > C.speicher;
        s.neuAb = speicher ? C.speicher : C.startT;
        events.push({ type: 'pause', speicher, geschafft: s.geschafft, gesamt: H.length });
      }
    }
    if (s.zwang && s.t > s.zwang.bis) s.zwang = null;

    const liegen = s.zwang?.liegen || (s.liegt && !s.sprung);
    s.li += ((liegen ? 1 : 0) - s.li) * (1 - Math.exp(-dt * (s.zwang?.liegen ? 20 : 8)));
    const duck = ((s.duck || s.liegt) && !s.sprung) || !!s.zwang?.duck;
    const tief = s.zwang?.duck || liegen ? 1 : move ? (s.sprung ? 0 : s.my) : duck ? 1 : 0;
    s.du += (tief - s.du) * (1 - Math.exp(-dt * (s.zwang?.duck ? 26 : move ? C.folgen : 13)));
    const eng = s.zwang?.duck ? 0.3 : 1; // zwischen den Beinen des T-Rex in der Mitte bleiben
    const ziel = (s.zwang?.seite || (move ? s.mx : s.spur)) * C.gasse * eng * (s.t > dauer - 4 ? 0 : 1);
    const alt = s.d;
    s.d += (ziel - s.d) * (1 - Math.exp(-dt * (move && !s.zwang?.seite ? C.folgen : 8)));
    s.vd = (s.d - alt) / dt;

    if (s.phase === 'lauf' && s.t >= dauer) {
      s.phase = 'fertig';
      const anteil = s.geschafft / H.length;
      events.push({ type: 'ziel', geschafft: s.geschafft, gesamt: H.length, sterne: anteil >= 0.85 ? 3 : anteil >= 0.5 ? 2 : 1 });
    }
  }

  return Object.assign(s, {
    restart,
    /** Bewegungen in der Form der Gesten-Events; local = Taste (gehalten, ohne Zeitlimit). */
    bewegung(evt, local = false) {
      if (evt.type === 'JUMP') {
        if (s.phase !== 'lauf' && s.phase !== 'pause') return;
        if (s.uhr - s.verpasst < 0.8) { s.spaet = true; s.verpasst = -9; }
        if (s.phase === 'pause' || s.liegt) return;
        if (s.sprung) s.sprungWunsch = s.uhr;
        else springe();
      } else if (evt.type === 'DUCK') {
        s.duck = evt.active === true;
        s.duckBis = local ? Infinity : s.uhr + C.duckTimeout;
        if (local && mitLiegen) { // Taste halten = hinlegen
          if (!s.duck) { s.tasteSeit = null; s.liegt = false; } else s.tasteSeit ??= s.uhr;
        }
      } else if (evt.type === 'LIE') {
        s.liegt = mitLiegen && evt.active === true;
        s.liegtBis = s.uhr + C.liegeTimeout;
      } else if (evt.type === 'MOVE') {
        s.mx = clamp(Number(evt.x) || 0, -1, 1);
        s.my = clamp(Number(evt.y) || 0, 0, 1);
        s.moveBis = s.uhr + C.moveTimeout;
      } else if (evt.type === 'LANE') {
        if (local) s.moveBis = -9; // Taste geht vor
        s.spur = Math.sign(Number(evt.lane) || 0);
        s.spurBis = local ? Infinity : s.uhr + C.spurTimeout;
      }
    },
    /** Zeit vorrücken (Sekunden echter Zeit); liefert die Ereignisse. */
    advance(dt) {
      const events = [];
      for (let rest = Math.min(dt, 0.25); rest > 1e-9; ) { const k = Math.min(rest, 1 / 60); schritt(k, events); rest -= k; }
      return events;
    },
    /** 1 → 0 nach einem Treffer (Wackeln der Kamera) */
    get wucht() { return clamp(1 - (s.uhr - s.stoss) / 0.5, 0, 1); },
  });
}
