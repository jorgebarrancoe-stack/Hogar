# Household Finance Manager

A simple web app to manage a household's money: a shared household wallet, private personal wallets, protected money, fortnightly expense planning and reports. The interface is in Spanish and uses Colombian pesos (COP).

> **Status:** all modules are implemented: login and user administration, protected money, income, expenses with fortnight split, reservations and payments, history with filters, balances with charts, automatic reports and PDF download. The database rules and the calculations are covered by automated tests, and every screen was opened in a browser against a simulated Supabase. It has **not** been run against a real Supabase project yet, so do the first-run checklist below before relying on it.

## Architecture

- **Frontend:** plain HTML, CSS and JavaScript (ES modules). No framework and no build step: the app is a handful of screens, so a framework would add weight without value.
- **Database and auth:** Supabase (Postgres + Auth). The browser talks to it directly, protected by Row Level Security.
- **Server code:** a single pair of Vercel serverless functions in `api/`.
  - `api/usuarios.js` creates and manages users. It needs the Supabase service-role key, which can never be exposed in the browser.
  - `api/config.js` serves the public Supabase URL and anon key from environment variables.
- **Hosting:** Vercel. Nothing depends on localhost in production.

### Key rules enforced in the database

- Money is stored as integer COP. A monthly expense is split into two fortnights that always add up exactly (any leftover peso goes to the second fortnight).
- Wallet balances are derived from an append-only `movimientos` ledger. Reserved money is tracked separately from paid money.
- A trigger blocks payments that would make the available balance negative, and a unique index prevents paying the same expense twice.
- Protected money lives in its own table and is deducted from the wallet balance through a linked ledger adjustment.
- Monthly expense snapshots (`gastos_mes`) keep history intact when templates change later.
- Wallets: one shared household wallet and one private personal wallet per member (RLS keeps personal wallets private).

### Automatic reports without a server

There is no scheduled job. Each time a wallet is opened, the app saves a frozen snapshot (`reportes.datos`) of every week, fortnight and month that has already ended and has no report yet. Empty periods are skipped. Changing expenses afterwards never alters a saved report.

### Big payments

A one-off payment (for example the motorbike insurance) is a normal expense with a total and a due date. The app suggests how much to set aside each fortnight and shows a progress bar. Setting money aside is a *reservation*: it stays in the wallet until the payment is made, and paying releases the reservation and discounts the wallet once.

### Folder structure

```
index.html            App shell
css/styles.css        Styles (large type, high contrast, responsive)
js/app.js             Login, password change, shell, router, wallet selector
js/api.js             Supabase client, COP formatting, error messages
js/calc.js            Pure calculations (fortnights, periods, balances, saving plan)
js/data.js, ui.js     Data loading and UI helpers
js/charts.js          Chart.js pie and bar charts
js/balance-ui.js      Balance layout shared by balances and saved reports
js/reportes-auto.js   Saves reports of finished periods
js/pdf.js             PDF export (jsPDF)
js/views/             One file per screen
api/                  Vercel serverless functions
scripts/seed.js       One-time creation of the household and first users
supabase/schema.sql   Tables, RLS policies, business-rule triggers
vercel.json           Vercel configuration
```

## Setup

### 1. Supabase

1. Create a project at supabase.com.
2. Open **SQL Editor**, paste `supabase/schema.sql` and run it.
3. In **Authentication > Providers > Email**, turn off "Confirm email" (users are created by the admin and have no real email).
4. In **Project Settings > API**, copy the project URL, the `anon` key and the `service_role` key.

### 2. Create the first users

```bash
npm install
cp .env.example .env      # fill in the three Supabase values
npm run seed
```

The seed creates the household, the shared wallet and the users `casa` (admin), `milena` and `papu`. Passwords are **not** in the repository: set `SEED_PASSWORD_*` in `.env`, or leave them empty to get random temporary passwords printed once. Every user must choose a new password on first login.

### 3. Deploy to Vercel

1. Push the project to GitHub and import it in Vercel (framework preset: **Other**).
2. Add these environment variables in **Settings > Environment Variables**:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (secret, server only)
3. Deploy. The app is available at the public Vercel URL.

## First-run checklist

1. Run the seed, sign in as `casa`, and choose a new password.
2. Register the opening balance (Ingresos > Dinero inicial y ajustes) and the protected money.
3. Add one recurring expense and one one-off payment, set money aside, pay it, and check the balance on Inicio.
4. Check that `milena` cannot see the household wallet's personal data of others and has her own private wallet.
5. If Supabase rejects the internal `@hogar.local` email domain, change `emailDe` in `js/api.js` and `api/_supabase.js` to another domain you control.

## Tests

The calculation rules live in `js/calc.js` (pure functions). The SQL rules in `supabase/schema.sql` can be exercised on a local Postgres (for example with `@electric-sql/pglite`).

## Security notes

- Never commit `.env` or the service-role key.
- Login names are mapped to an internal email (`<user>@hogar.local`); users never see it.
- The `api/usuarios.js` function verifies the session token and requires an active admin on every call.
- Maximum of 5 active users per household.

## Ejecutar integrado con Docker (una sola URL local)

1. Instala Docker Desktop y asegúrate de que esté iniciado.
2. Copia `.env.example` como `.env` y completa las tres variables de Supabase.
3. Desde esta carpeta ejecuta:

```bash
docker compose up --build -d
```

4. Abre **http://localhost:8080**. Frontend y endpoints `/api/config` y `/api/usuarios` se sirven desde el mismo contenedor y origen.
5. Logs: `docker compose logs -f`
6. Apagar: `docker compose down`

La base de datos y autenticación siguen siendo Supabase; Docker unifica el servidor web/API en una sola URL local. No publiques `.env` ni la clave `SUPABASE_SERVICE_ROLE_KEY`.
