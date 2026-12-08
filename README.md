# Pharmacy POS

A full-stack pharmacy point-of-sale and inventory system built from the supplied DBML.

- **Backend:** NestJS 11, TypeORM, PostgreSQL 16, JWT auth, parameterized SQL, transactional stock operations
- **Frontend:** React 19, Vite, TypeScript, TanStack Query, Tailwind CSS v4, Radix UI
- **Core features:** POS checkout with FEFO batch allocation, batch expiry tracking, purchases and goods receipts, opening stock sessions, inventory adjustments, sales void/refund, reports, users/roles, settings, and audit logs

## Quick start

Requirements: Node.js 20+, npm, Docker.

```bash
# 1. Start PostgreSQL (host port 5433)
npm run db:up

# 2. Install dependencies
npm run install:all

# 3. Configure environment
cp backend/.env.example backend/.env

# 4. Create the schema and seed the owner account
npm run migrate
npm run seed

# 5. Run backend and frontend in separate terminals
npm run dev:backend
npm run dev:frontend
```

Open **http://localhost:5173**.

Seeded owner login:

```text
owner@pharmacy.local
Owner123!
```

> The database is exposed on **port 5433** to avoid colliding with other local Postgres instances. Keep `DB_PORT=5433` in `backend/.env`.

## Environment

`backend/.env`:

```env
NODE_ENV=development
PORT=3000
DB_HOST=localhost
DB_PORT=5433
DB_USERNAME=pharmacy
DB_PASSWORD=pharmacy
DB_DATABASE=pharmacy_pos
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRES_IN=12h
```

Frontend optionally uses `VITE_API_URL`. In development it defaults to `/api`, which Vite proxies to `http://localhost:3000`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run db:up` / `npm run db:down` | Start/stop the Postgres container |
| `npm run install:all` | Install backend and frontend dependencies |
| `npm run migrate` | Run database migrations |
| `npm run seed` | Seed owner, settings, categories, and demo data |
| `npm run dev:backend` | NestJS watch mode |
| `npm run dev:frontend` | Vite dev server |
| `npm run build` | Build backend and frontend |
| `npm test` | Backend Jest tests |
| `npm run lint` | Backend typecheck + frontend oxlint |

Migrations do **not** run automatically on application start.

## Roles

| Role | Access |
| --- | --- |
| `owner` | Everything, including users and settings |
| `manager` | Catalog, inventory, purchases, reports, staff management; cannot manage owners |
| `pharmacist` | Products, inventory, opening stock, purchases/receipts, sales |
| `cashier` | POS, customers, read-only catalog access |

New users are created by an owner or manager under **Users & Roles**. Everyone can change their own password from the user menu.

## Main workflows

1. **Opening stock:** Create a draft session, add products with batches/expiry/cost, then post. Posted sessions add batch stock. A posted session can only be reversed, not edited.
2. **Purchasing:** Create a purchase order, submit it, then receive goods. Each receipt line creates or updates a batch and increases stock.
3. **Selling:** Add products in POS, choose units/quantities, then pay. The server chooses FEFO batches, blocks expired/insufficient stock, records item-level batch allocations, and computes COGS/gross profit.
4. **Adjustments:** Use inventory adjustments for counts, damage, and expired disposal. Reductions require a batch.
5. **Reversal:** Void or refund a completed sale to restock its original batches. Payments are not automatically reversed.
6. **Reporting:** Sales, inventory valuation, expiry exposure, purchasing, and stock movement reports.

## Business rules enforced by the backend

- `batches.quantity` is authoritative stock; every movement is transactional.
- Sale prices come from the server, never from client totals.
- FEFO: earliest expiry first, with deterministic tie-breaking.
- Expired batches are never sold. Unknown-expiry batches are blocked unless `allow_sale_unknown_expiry` is enabled.
- Negative stock is rejected.
- Payment total must exactly equal sale total when the total is greater than zero.
- Stock movements are append-only (database trigger).
- One active base unit per product, enforced by a partial unique index and deferred triggers.
- Audit logs capture old/new values with secrets sanitized.

## API

- Base URL: `http://localhost:3000/api`
- Swagger UI: `http://localhost:3000/api/docs`
- Health: `GET /api/health`

Authentication uses `Authorization: Bearer <token>` from `POST /api/auth/login`.

Key route groups: `/auth`, `/products`, `/categories`, `/brands`, `/customers`, `/suppliers`, `/inventory`, `/opening-stock`, `/purchases`, `/goods-receipts`, `/sales`, `/payments`, `/reports`, `/users`, `/settings`, `/audit-logs`.

## Tests and verification

```bash
npm test          # FEFO, payments, decimal arithmetic
npm run lint
npm run build
```

The suite covers FEFO allocation and edge cases, payment coverage validation, and decimal rounding. The application was also smoke-tested end to end for login, POS sale + void, opening stock post/reverse, purchase receipt, catalog/customer CRUD, settings save, and all report endpoints.

## Project layout

```text
backend/
  src/database/        migrations + seed
  src/modules/         auth, products, inventory, sales, purchases, reports, ...
  src/common/          guards, decorators, DTOs, enums, decimal helpers
frontend/
  src/pages/           POS, sales, products, catalog, inventory, purchases, reports, ...
  src/components/      layout and reusable UI primitives
  src/lib/             API client, auth context, types, formatting
```

## Production notes

- Set a strong `JWT_SECRET` and disable development defaults.
- Run `npm run build`; serve `frontend/dist` from a static host and proxy `/api` to the NestJS process.
- Run migrations as a deploy step before starting the backend.
- Back up the Postgres volume; stock movements and audit logs are the system of record.
