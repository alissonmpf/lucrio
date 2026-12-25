# Lucrio

[![tests](https://github.com/alissonmpf/lucrio/actions/workflows/tests.yml/badge.svg)](https://github.com/alissonmpf/lucrio/actions/workflows/tests.yml)

Lucrio shows the profit margin of every sales invoice after cost of goods, logistics, commissions,
financing, taxes and sales deductions. Analysts can drill into an invoice, record audited
adjustments, maintain unit costs by effective period and export reports to Excel.

This is a portfolio project. Every customer, product, person and number is generated at startup
from a fixed seed; none of it is real.

**Live demo: [lucrio.gen-red.workers.dev](https://lucrio.gen-red.workers.dev).** Pick any of the four
demo accounts on the sign-in screen; there are no passwords. Use Ana Torres to try adjustments and
unit costs. Edits stay in memory and disappear when the Worker restarts.

![Invoice list](docs/invoices.png)

## What it does

- Invoice list with filters for period, customer, sales rep, channel, status and quote. Filter
  options come from the invoices in the period, so no filter offers a value with no data.
- Invoice detail with KPIs, a cost breakdown as a share of revenue, the items table (sortable)
  and the sales deduction components.
- Adjustments: an admin can override a deduction or add a freight or commercial adjustment. Each
  change needs a reason and is kept in an append-only audit trail shown on the invoice.
- Unit costs per kg by effective period. A period lasts until the day before the next one
  starts, and products without a value in a period inherit the previous one. Values can be edited
  one by one or imported from a spreadsheet (cost per tonne) with a preview before anything is
  saved. Every change is logged.
- Reports grouped by channel, sales rep, customer, customer group, product, family or origin;
  detailed by item; or consolidated with commission, tax, deduction and logistics totals. All export
  to `.xlsx` through a small writer with no dependencies.
- Profiles: admin (everything), analyst (read only), sales rep (own invoices across all of their
  rep codes) and channel manager (one channel). Visibility is applied in the API, not in the screen.
- Portuguese and English, picked on the sign-in screen (Portuguese by default). Screens, API
  messages and the exported spreadsheets switch together, from one glossary in `i18n/pt-BR.json`;
  amounts and dates follow the language (R$ 1.234,56 and 16/12/2026, or R$1,234.56 and Dec 16, 2026).
- Light and dark themes, following the system setting until the user picks one.
- Responsive from 320px phones to ultrawide monitors. Navigation sits in a top bar so tables get
  the full window width; on phones the links move to a second row. The invoice list turns into cards
  below 960px and dialogs go full screen on phones.

![Invoice detail in the dark theme](docs/detail-dark.png)

<img src="docs/mobile.png" alt="Invoice list on a phone" width="300">

## Run it

Requires Node 26 or newer and [pnpm](https://pnpm.io).

```bash
cd backend
pnpm install
pnpm start          # API on http://localhost:4000/api

cd ../frontend
pnpm install
pnpm dev            # app on http://localhost:5173, /api proxied to the API
```

No configuration is needed for a local run. To change the port or fix the token secret, copy
`backend/.env.example` to `backend/.env`. Without `JWT_SECRET` the API generates one at startup, so
sessions end on restart.

The sign-in screen lists one demo account per profile:

| User | Profile |
|---|---|
| Ana Torres | Admin: sees everything, adjusts invoices and unit costs |
| Bruno Lima | Sales rep with two rep codes |
| Carla Mendes | Channel manager for Wholesale |
| Diego Rocha | Analyst, read only |

## Checks

```bash
cd backend
pnpm check
```

Four assert-based scripts in `backend/tools/`:

- `checkCalculation.js`: hand-computed cases (returns, free goods, quote freight, manual overrides)
  and, for every generated invoice, that item totals add up to the invoice and margin equals revenue
  minus cost.
- `checkVisibility.js`: each profile sees exactly its invoices in lists, details and reports.
- `checkSpreadsheet.js`: the xlsx writer and reader round trip, plus the import rules (headers,
  number formats, per-tonne conversion, rejected rows, preview without saving), including the
  Portuguese template headers.
- `checkTranslations.js`: every text on screen or written by the API has a pt-BR entry with the same
  placeholders, and no entry is left unused.

## How it is built

```
backend/
  server.js         routes under /api, JWT auth, permission checks, error handling
  worker.mjs        Cloudflare Workers entry for the same app
  core/
    calculation.js  pure margin calculation for one invoice
    profitability.js  visibility, lists, detail, totals
    reports.js      groupings, filters, consolidated summary, workbook
    costService.js  unit cost grid, edits, spreadsheet import
  repo/             data access (in-memory dataset, costs, adjustments, users)
  lib/              xlsx writer and reader (zip and XML by hand), translation of API text
  tools/            checks
frontend/
  src/pages/        Invoices, InvoiceDetail, Reports, Costs, Login
  src/components/   Layout, Modal (native <dialog>), MultiSelect, MoneyInput, Kpis, ThemeToggle
  src/lib/          API client, session, formatting, translation
i18n/pt-BR.json     Portuguese for every English text, shared by both sides
wrangler.jsonc      Worker config: static client plus the API on /api/*
```

The backend depends on Express and jsonwebtoken. The frontend uses React, React Router
and Vite, with no UI kit: native `<dialog>` and date inputs, CSS modules and a small set of design
tokens.

The visual direction follows a fintech style: a top nav, a one-line band at the top of each page
holding the title and headline numbers (soft blue in the light theme, navy to blue in the dark one), a
single blue action color (`#0052ff`), green and red only for margin direction, pill-shaped buttons and
tabular figures for amounts. On a desktop screen the page itself stays put and only the data table
scrolls. Every color that changes with the theme is a CSS variable in `frontend/src/styles.css`.

## Deploy to Cloudflare

One Worker serves the built client as static files and runs the Express API on `/api/*`, so both
share an origin and need no CORS. In the Cloudflare dashboard, import the repository as a Worker
and use:

| Setting | Value |
|---|---|
| Build command | `cd backend && pnpm install && cd ../frontend && pnpm install && pnpm build` |
| Deploy command | `npx wrangler deploy` |
| Secret | `JWT_SECRET`, a long random string |

Without the secret, each Worker instance signs tokens with its own random key and sessions drop
between requests.

## Known limits

- Data lives in memory and resets when the API restarts. On Cloudflare each Worker instance holds
  its own copy, so an edit shows only on the instance that made it and is gone when that instance
  is recycled. `repo/` is the only layer that would change for a database.
- The xlsx reader expects the first sheet to be `sheet1.xml`, which holds for files saved by Excel,
  LibreOffice and Google Sheets.
- Sign-in picks a demo user; there are no passwords.

## License

MIT, see [LICENSE](LICENSE).
