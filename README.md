# Diana Conference — Interactive Halifax Map

**Status: DRAFT — for internal review only.** This site is published at a
public GitHub Pages URL as soon as Pages is enabled on this repo; the link is
not private, so do not send it to attendees or load it into Cvent until the
conference team has signed off and this notice is removed.

## What this is

A lightweight, static, bilingual (English / Canadian French) map of the
conference-relevant locations around the Dalhousie University Studley campus
and the Halifax waterfront, for attendees of the Diana International
Research Conference. No backend, no paid APIs, no build step — plain
HTML/CSS/JS plus [Leaflet.js](https://leafletjs.com/) and
[OpenStreetMap](https://www.openstreetmap.org/) tiles.

## Locations covered

Dalhousie campus: Killam Memorial Library, Student Union Building, Dalhousie
Arts Centre, Risley Hall, LeMarchant Place. Waterfront: Westin Nova Scotian,
Canadian Museum of Immigration at Pier 21, Garrison Brewing Company (Seaport
Taproom), Cable Wharf Kitchen & Patio, Tall Ship Silva.

Coordinates, building footprints and walking routes are reused from a prior
OpenStreetMap-derived map of the same area, not re-fabricated. Venue facts
(hours, accessibility, addresses, websites) were verified against each
venue's own website — see `source_note` in
[`assets/data/locations.json`](assets/data/locations.json) for the source
and verification date of every entry. Hours in particular change seasonally;
always confirm on the venue's own site before relying on them.

## Features

- Search with autocomplete, category filters, favorites (saved in the
  browser via `localStorage`, nothing sent to a server)
- Two pre-drawn "hero" walking routes (campus → Pier 21, campus → Queen's
  Marque) plus a general origin/destination route planner covering all
  pairs of the ten locations
- Per-location Google Maps walking/driving/transit directions links (deep
  links only — no API key or billing involved)
- Optional "use my location" (browser Geolocation API, permission-gated,
  nothing stored or transmitted)
- Shareable per-location links (`index.html#loc=<id>`), copy-address button,
  QR code of the current page (generated locally — no external QR service)
- Printable map (`print-map` button / browser print) and a plain-HTML
  fallback directory ([`directory.html`](directory.html)) for anyone whose
  browser can't run the interactive map
- EN/FR language toggle, preference remembered locally

## No personal data

The site collects nothing about visitors. Favorites and language preference
are stored only in the visitor's own browser (`localStorage`) and never
leave their device. Geolocation, if used, is never transmitted or stored.

## Running locally

Any static file server works, e.g. from the repo root:

```powershell
python -m http.server 8080
```

Then open `http://localhost:8080/`.

## Updating data

- Venue facts: edit [`assets/data/locations.json`](assets/data/locations.json)
  (bilingual `en`/`fr` fields). Update `source_note` with the source and date.
- Walking routes: regenerate with `scripts/build_routes.py` if coordinates
  change (requires the OSM road-network cache it reads from).
- Branding: [`assets/css/theme.css`](assets/css/theme.css) holds every color
  and font as a CSS custom property — swap values there for official Diana
  conference branding; no other file needs to change.
- Translations: [`assets/js/i18n.js`](assets/js/i18n.js) holds all interface
  strings in both languages.

## Deployment (GitHub Pages)

1. Push this repository to GitHub (`diana-halifax-interactive-map`).
2. In the repo's **Settings → Pages**, set the source to the `main` branch,
   root folder.
3. GitHub serves the site at `https://<org-or-user>.github.io/diana-halifax-interactive-map/`.

Removing the draft banner and `noindex` meta tag / `robots.txt` block should
wait for explicit conference-team approval before any wider distribution.
