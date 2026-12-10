# AXON Sales Pipeline

Sales-Pipeline mit MEDDPICC-Scorecards. Umsetzung des Streamlit-Klick-Dummys
(github.com/adriantrabold-dot/SalesReportingV2) als App mit Excel-Import, Matching und Login.

## Start

`start.bat` doppelklicken: installiert beim ersten Mal, baut die Oberfläche, startet auf
http://localhost:3210. Anmeldung laut `.env` (Standard `admin` / `password`, nur lokal).

Entwicklung: `npm run dev -w server` und `npm run dev -w web` (Vite auf Port 5210, Proxy auf 3210).

## Prüfen

- `npm test`: Fachlogik, Import, Matching, API und Login (vitest)
- `node e2e/rundgang.mjs [URL] [Screenshot-Ordner]`: Browser-Rundgang gegen eine laufende App
  mit **leerer** Datenbank (`DATA_DIR` auf einen Wegwerf-Ordner setzen). Fehlt die zu Playwright
  passende Chromium-Version, `CHROMIUM_PATH` auf eine vorhandene `chrome.exe` setzen.

## Aufbau

- `server/src/domain`: reine Fachlogik aus dem Dummy, wird vom Web per Alias `@domain` mitbenutzt
- `server/src/import`: Excel lesen, Spaltenzuordnung, Vorlagen
- `server/src/matching`: Scorecard zu Opportunity (Opty ID, manuelle Regel, Name, Ähnlichkeit im Account)
- `web/src`: React-Oberfläche
- Daten in `data/salesreporting.db` (SQLite), Ordner per `DATA_DIR` änderbar

## Deployment

`Dockerfile` baut Oberfläche und Server in ein Image (Node 24, Port 3210, Daten in `/data`).
Nötig sind die Umgebungsvariablen `ADMIN_USER` und `ADMIN_PASSWORD` (nie das Standardpasswort)
sowie ein Volume auf `/data`.
