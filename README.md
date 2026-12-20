# tildihop

Backendfreies Browser-Jump'n'Run für Kinder: Das Spiel läuft auf dem Fernseher, ein Smartphone erkennt per Kamera echte Sprünge und schickt sie per WebRTC (PeerJS) an den TV. Spezifikation: [idea.md](idea.md).

## Spielen

1. Am TV (oder Laptop am TV) `…/tv.html` öffnen.
2. Den angezeigten QR-Code mit dem Handy scannen (oder `…/play.html` öffnen und den 4-stelligen Code eingeben).
3. Am Handy **„Kamera & Kalibrierung starten“** tippen und Kamera erlauben.
4. Handy quer in 2–3 m Abstand aufstellen, sodass der ganze Körper zu sehen ist – und springen!

Am TV springt die Figur auch per **Leertaste**. „Test-Sprung senden“ am Handy prüft die Verbindung ohne Kamera.

## Lokal testen

```sh
python3 -m http.server 8000
```

- `http://localhost:8000/tv.html` im einen Tab, `http://localhost:8000/play.html?room=CODE` im anderen (localhost gilt als sicherer Kontext, die Laptop-Kamera funktioniert).
- Für echte Handys wird HTTPS benötigt → GitHub-Pages-Deployment nutzen.

## Debug & Tuning (play.html)

| Parameter | Bedeutung | Standard |
| :--- | :--- | :--- |
| `debug=1` | zeigt top/bot/score/threshold und FPS | aus |
| `k=3.2` | Trigger-Faktor (`score > noise · k`) | `3.2` |
| `noise=0.04` | `baselineNoise` | `0.04` |

Beispiel: `play.html?room=A7K9&debug=1&k=2.5`

## Deployment

Push auf `main` deployt per GitHub Action (`.github/workflows/pages.yml`). Einmalig in den Repo-Einstellungen unter *Settings → Pages → Source* „GitHub Actions“ auswählen.
