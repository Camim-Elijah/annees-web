# annees-web

**[🌐 Website direkt öffnen](https://xn--annes-dsa.de/)**

Website

## Aufbau

- `index.html` – eine Seite mit Hash-Routen (`#shop`, `#wirkung`, `#umwelt`, `#plugin`, `#verbinden`, `#sicherheit`, `#ueber`, `#impressum`, `#datenschutz`)
- `assets/js/app.js` – Shop (Live-Katalog aus Supabase `get_catalog_delta`), Gegenwert-Modus, Triple-Win-Dreieck, Rechner
- `assets/js/pass.js` – Web-Pass: QR-Kopplung mit der App, Ende-zu-Ende verschlüsselt (AES-256-GCM). Server-Seite: `supabase/migrations/20261209210000_web_pass.sql` im App-Repo, App-Seite: `SchuhDoku/Core/WebPass.swift`
- `assets/js/qr.js` – eigener QR-Code-Generator (ohne Abhängigkeiten)
- `w/` – Universal Link `années.de/w/#kanal.schlüssel` (öffnet die App), `f/` – Fußkreis-Einladungen
- `extension/` – Browser-Erweiterung (Chrome/Edge/Brave, MV3) für Humanic und shop4runners; gepackt als `plugin/annees-extension.zip`
