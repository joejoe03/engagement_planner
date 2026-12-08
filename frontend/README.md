# Engagement Planner - frontend

React + TypeScript + Vite. Talks to the Django API at `/api/v1/` (contract: `system_design/docs/apis.docx`).

## Run it

```bash
# terminal 1: backend (from backend/)
python manage.py runserver

# terminal 2: frontend (from frontend/)
npm install
npm run dev          # http://localhost:5173
```

The dev server forwards `/api/*` to Django (`http://localhost:8000`, override with `API_PROXY_TARGET`).
The browser only ever talks to one origin, so cookies and CSRF work without CORS settings.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm test` | Unit and component tests (Vitest) |
| `npm run lint` | ESLint (includes security rules) |
| `npm run typecheck` | TypeScript, no output |
| `npm run build` | Typecheck + production build into `dist/` |

## Folder map

```
src/
  api/          The ONLY code that talks to the backend: client.ts (fetch wrapper),
                one file per resource, types.ts (JSON shapes), queryKeys.ts
  app/          App.tsx (route table), query client, error boundary, 404 page
  components/
    ui/         Reusable building blocks (Button, fields, Card, ...). No business logic.
    layout/     Header and page shells
  features/     One folder per product area: auth/, events/, members/
                Add guests/, seating/, ... here as their APIs are built.
  lib/          Pure helpers (dates, labels, safe redirects, paths)
  styles/       tokens.css (colours/spacing/fonts) + base, ui, layout
  test/         Test setup and helpers
```

## Changing the design

- **Colours, fonts, spacing, radii:** edit `src/styles/tokens.css` only. The light and dark themes both live there (the dark values appear twice, once for the system setting and once for the toggle: change both). Fonts are Instrument Serif (headings) and Albert Sans (text), self-hosted through `@fontsource` packages imported in `main.tsx`. Instrument Serif has one weight, so never set bold on it.
- **Light / dark toggle:** `components/ui/ThemeToggle.tsx` and `lib/theme.ts`. The choice is saved in `localStorage` under `theme`, and `public/theme-init.js` applies it before the page paints (it is a separate file so the strict CSP needs no inline script). With no saved choice the system setting is followed. Printing always uses the light theme.
- **Look of a component:** edit its block in `src/styles/ui.css` or `layout.css`.
- **Wording of roles/sides:** `src/lib/labels.ts`.
- **URLs:** `src/lib/paths.ts`. **Routes:** `src/app/App.tsx`.
- Pages use components from `components/ui`, so changing a component restyles every page.

## Adding a feature (e.g. guests)

1. `src/api/guests.ts` + types in `types.ts` + keys in `queryKeys.ts`.
2. `src/features/guests/` with pages and forms (copy the `members/` folder as a model).
3. Add the route in `src/app/App.tsx` and a link in `features/events/EventLayout.tsx`.

## Security design

- **Auth:** the Django session cookie (`HttpOnly`, set by the server). The frontend never sees, stores or sends a token. Nothing sensitive is kept in `localStorage`/`sessionStorage`: the only thing stored is the light/dark theme choice.
- **CSRF:** every POST/PATCH/DELETE sends Django's token in `X-CSRFToken` (`api/client.ts`).
- **XSS:** all data is rendered as React text. `dangerouslySetInnerHTML`, `eval` and friends are banned by ESLint. Error bodies from the server are reduced to plain strings; non-JSON bodies (e.g. a debug page) are never shown.
- **Open redirects:** `?next=` after login goes through `safeNextPath` (in-app paths only).
- **No secrets in the bundle:** there are no `VITE_*` variables. Only `VITE_`-prefixed variables are exposed to browsers; do not add keys or tokens there.
- **IDs in URLs** are URL-encoded; all requests use relative URLs (never another host).
- **Production build:** no source maps; a Content-Security-Policy `<meta>` is injected (`vite.config.ts`).
- **Dependencies:** committed lockfile, `npm audit` is clean. Re-run `npm audit` before releases.

### Required when deploying (server side, not the frontend)

Serve the built files and the API from the **same site** and send these headers:

```
Content-Security-Policy: <same as the meta tag> ; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

Django production settings to turn on when deploying: `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`,
`SECURE_SSL_REDIRECT`, `SECURE_HSTS_SECONDS`, `CSRF_TRUSTED_ORIGINS` (your real https origin), `DEBUG=False`.
