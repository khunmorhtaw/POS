# Pharmacy POS — Project Flow

This document describes how the Pharmacy POS application works at runtime: startup, authentication, POS checkout, stock handling, purchasing, reporting, and administration.

Source files referenced below are the authority for the flow. All paths are relative to the repository root.

## Chart index

| chartID | Chart | Jump |
| --- | --- | --- |
| `chart-system-overview` | Runtime components and request path | [View](#chart-system-overview) |
| `chart-startup` | Local startup order | [View](#chart-startup) |
| `chart-auth` | Login, token storage, and session restore | [View](#chart-auth) |
| `chart-request-pipeline` | Request validation and authorization | [View](#chart-request-pipeline) |
| `chart-pos-sale` | POS checkout and sale transaction | [View](#chart-pos-sale) |
| `chart-fefo` | FEFO batch allocation | [View](#chart-fefo) |
| `chart-sale-reversal` | Void and refund | [View](#chart-sale-reversal) |
| `chart-opening-stock` | Opening stock lifecycle | [View](#chart-opening-stock) |
| `chart-purchasing` | Purchase order and goods receipt | [View](#chart-purchasing) |
| `chart-stock-adjustment` | Inventory adjustment | [View](#chart-stock-adjustment) |
| `chart-reports-admin` | Reports and administration | [View](#chart-reports-admin) |
| `chart-frontend-routing` | Frontend route protection | [View](#chart-frontend-routing) |

### Chart ID convention

Every chart has a stable `chartID` in two places:

- An HTML anchor immediately before the Mermaid block, for deep links such as `#chart-pos-sale`.
- A Mermaid comment on the first line inside the block: `%% chartID: chart-pos-sale`.

If your documentation renderer needs a chart ID, use the value from this table.

---

## 1. Runtime shape

<a id="chart-system-overview"></a>

```mermaid
%% chartID: chart-system-overview
flowchart LR
  U["Cashier / pharmacist / manager / owner"] -->|"HTTP :5173"| B["React SPA<br/>Vite dev server"]
  B -->|"fetch /api"| P["Vite proxy<br/>frontend/vite.config.ts"]
  P -->|"http://localhost:3000/api"| N["NestJS API<br/>global prefix /api"]
  N -->|"TypeORM parameterized SQL"| DB[("PostgreSQL<br/>host port 5433")]
  N -->|"audit_logs"| DB
  N -->|"stock_movements<br/>append-only"| DB
```

The browser never calls `localhost:3000` directly in development. It calls `/api`, and Vite forwards it to the backend (`frontend/vite.config.ts:9-14`). A `502 (Bad Gateway)` on `/api/auth/login` therefore means the Vite proxy could not reach the backend process on port 3000.

Backend bootstrap: `backend/src/main.ts:12-51`. It sets the `/api` prefix, Helmet, compression, body limits, CORS, global `ValidationPipe`, global exception filter, Swagger, and shutdown hooks. Database connection settings are in `backend/src/app.module.ts:34-50`.

<a id="chart-startup"></a>

```mermaid
%% chartID: chart-startup
flowchart TD
  S1["npm run db:up"] --> S2["PostgreSQL container healthy on :5433"]
  S2 --> S3["npm run migrate<br/>schema + indexes + triggers"]
  S3 --> S4["npm run seed<br/>owner, settings, catalog, demo data"]
  S4 --> S5["npm run dev:backend<br/>NestJS watch on :3000"]
  S4 --> S6["npm run dev:frontend<br/>Vite on :5173"]
  S5 --> S7["GET /api/health returns 200"]
  S6 --> S8["Open http://localhost:5173"]
```

Migrations are deliberately **not** run at application start (`backend/src/app.module.ts:45`). Migration and seed scripts are in `backend/src/database/`.

---

## 2. Authentication and request authorization

<a id="chart-auth"></a>

```mermaid
%% chartID: chart-auth
flowchart TD
  A["Login page<br/>frontend/src/pages/login-page.tsx"] --> B["POST /api/auth/login<br/>marked @Public()"]
  B --> C["ValidationPipe + LoginDto"]
  C --> D["SELECT users WHERE lower(email) = lower($1)"]
  D --> E{"Active user and bcrypt password match?"}
  E -->|no| F["401 Invalid email or password"]
  E -->|yes| G["JWT sign<br/>claims: sub, email, role<br/>expiry: JWT_EXPIRES_IN"]
  G --> H["localStorage key<br/>pharmacy-pos.token"]
  H --> I["AuthProvider stores user"]
  I --> J["Page reload: GET /api/auth/me"]
  J --> K["JwtAuthGuard verifies token<br/>then reloads active user from DB"]
  K --> L["Authenticated user in request.user"]
  H --> M["Any 401 with a token<br/>clears token and emits pos:unauthorized"]
  M --> N["AuthProvider logout -> /login"]
```

Auth endpoints and service logic: `backend/src/modules/auth/auth.controller.ts:13-31` and `backend/src/modules/auth/auth.service.ts:14-55`. The frontend token store, `fetch` wrapper, and auth context are in `frontend/src/lib/api.ts:1-48` and `frontend/src/lib/auth.tsx:17-70`.

<a id="chart-request-pipeline"></a>

```mermaid
%% chartID: chart-request-pipeline
flowchart LR
  A["api.get / post / patch / delete<br/>frontend/src/lib/api.ts"] --> B["Attach Authorization: Bearer token"]
  B --> C["Global JwtAuthGuard<br/>verify JWT + active DB user"]
  C --> D["Global RolesGuard<br/>read @Roles metadata"]
  D --> E{"Role allowed?"}
  E -->|no| F["403 ForbiddenException"]
  E -->|yes| G["Controller -> Service"]
  G --> H["ValidationPipe<br/>whitelist + transform DTO"]
  H --> I["Parameterized SQL / transaction"]
  I --> J["AllExceptionsFilter<br/>consistent JSON error"]
```

Guards are registered globally in `backend/src/app.module.ts:69-72`. `JwtAuthGuard` treats only `@Public()` routes as unauthenticated (`backend/src/common/guards/jwt-auth.guard.ts:27-60`); `RolesGuard` checks route/class role metadata (`backend/src/common/guards/roles.guard.ts:10-20`). Validation and exception handling are configured in `backend/src/main.ts:29-36`.

Roles:

| Role | Access |
| --- | --- |
| `owner` | Everything, including settings, users, and audit logs |
| `manager` | Catalog, inventory, purchases, reports, users and audit logs; cannot manage owners |
| `pharmacist` | Products, inventory, opening stock, purchases/receipts, sales, reports |
| `cashier` | POS and customers; catalog `GET` APIs are not role-restricted, but the frontend catalog page route is not available to cashiers |

---

## 3. POS checkout

<a id="chart-pos-sale"></a>

```mermaid
%% chartID: chart-pos-sale
flowchart TD
  A["PosPage: search catalog or scan barcode"] --> B["GET /products?forSale=true<br/>GET /customers"]
  B --> C["Cart line: productId, unitId, quantity, line discount"]
  C --> D["Client checkout check<br/>cart not empty; tendered amount matches total"]
  D --> E["POST /api/sales"]
  E --> F["ValidationPipe + CreateSaleDto"]
  F --> G["SalesService.create"]
  G --> H["SettingsService.get<br/>allow_sale_unknown_expiry"]
  H --> I["Begin DB transaction"]
  I --> J["Validate customer and sale unit<br/>server owns selling_price and factor_to_base"]
  J --> K["baseQuantity = quantity * unit factor<br/>subtotal = sum of line totals<br/>total = subtotal - discount + tax"]
  K --> L{"Total greater than zero?"}
  L -->|yes| M["PaymentsService.validate<br/>sum(payments) must equal total"]
  L -->|no| N["Payment list must be empty"]
  M --> O["INSERT sales"]
  N --> O
  O --> P["For each line sorted by productId<br/>SELECT eligible batches ... FOR UPDATE"]
  P --> Q["allocateFefo"]
  Q --> R["INSERT sale_items<br/>INSERT sale_item_batches"]
  R --> S["InventoryService.changeBatchQuantity(-qty)<br/>with FOR UPDATE row lock"]
  S --> T["InventoryService.recordMovement(SALE)"]
  T --> U{"More lines?"}
  U -->|yes| P
  U -->|no| V["INSERT payments"]
  V --> W["AuditService.record<br/>action sale.created"]
  W --> X["Commit transaction"]
  X --> Y["SalesService.findOne<br/>computes COGS and gross profit"]
  Y --> Z["Receipt dialog + invalidate dashboard,<br/>sales, inventory, and product queries"]
  Q -. "InsufficientStockError" .-> ERR["409 Conflict<br/>transaction rolls back"]
  F -. "invalid body" .-> ERR2["400 Bad Request<br/>toast error"]
```

Frontend flow: `frontend/src/pages/pos-page.tsx:59-169`. The request body contains only product/unit IDs, quantity, optional line discount, optional customer, and payment input; client-computed totals are not trusted (`frontend/src/pages/pos-page.tsx:124-144`). Backend transaction: `backend/src/modules/sales/sales.service.ts:164-347`.

Important server rules in `SalesService.create`:

- Customer must exist when provided (`sales.service.ts:168-171`).
- Unit must be active, a sale unit, and belong to an active product (`sales.service.ts:175-184`).
- Prices come from `product_units.selling_price`, never from the request (`sales.service.ts:186-205`).
- Payment amounts must exactly equal the total when the total is positive (`backend/src/modules/payments/payments.module.ts:20-29`).
- Batch selection, stock decrement, movements, payments, and audit all happen in one transaction (`sales.service.ts:167-345`).
- `findOne` derives COGS from `cost_per_base_unit_snapshot` and returns `totals.cogs`, `totals.grossProfit`, and `totals.paidAmount` (`sales.service.ts:143-161`).

<a id="chart-fefo"></a>

```mermaid
%% chartID: chart-fefo
flowchart TD
  A["allocateFefo(batches, required, options)"] --> B["Keep batches with quantity greater than zero"]
  B --> C{"Expiry date?"}
  C -->|null| D{"allow_sale_unknown_expiry?"}
  D -->|no| X["Exclude batch"]
  D -->|yes| E["Eligible batch"]
  C -->|"before today"| X
  C -->|"today or later"| E
  E --> F["Sort by expiry date ASC, NULLS LAST<br/>then created_at ASC"]
  F --> G["Sum eligible quantities"]
  G --> H{"Available >= required?"}
  H -->|no| I["InsufficientStockError<br/>required, available"]
  H -->|yes| J["take = min(batch quantity, remaining)"]
  J --> K["Push allocation<br/>remaining = remaining - take"]
  K --> L{"remaining > 0?"}
  L -->|yes| J
  L -->|no| M["Return allocations"]
```

Implementation: `backend/src/modules/inventory/fefo.ts:37-82`. Expired batches are never sold. Unknown-expiry batches are only eligible when the `allow_sale_unknown_expiry` setting is enabled. Deterministic tie-breaking uses `created_at` after expiry sorting (`fefo.ts:52-61`).

<a id="chart-sale-reversal"></a>

```mermaid
%% chartID: chart-sale-reversal
flowchart TD
  A["Sales page: void or refund"] --> B["POST /sales/:id/void or /sales/:id/refund<br/>owner, manager, pharmacist"]
  B --> C["SalesService.reverseSale"]
  C --> D["Transaction: SELECT sales ... FOR UPDATE"]
  D --> E{"Status is completed?"}
  E -->|no| F["409 Only completed sales can be reversed"]
  E -->|yes| G["Read original sale_item_batches"]
  G --> H["changeBatchQuantity(+original base quantity)"]
  H --> I["recordMovement(SALE_RETURN)<br/>reference sale_void or sale_refund"]
  I --> J["Set status voided or refunded<br/>set voided_by and voided_at"]
  J --> K["Audit sale.voided or sale.refunded"]
  K --> L["Commit; payments are not reversed"]
```

Implementation: `backend/src/modules/sales/sales.service.ts:349-409`. Reversal restocks the exact original batches; it does not create a new payment. Role restrictions are in `backend/src/modules/sales/sales.controller.ts:43-61`.

---

## 4. Stock sources and adjustments

<a id="chart-opening-stock"></a>

```mermaid
%% chartID: chart-opening-stock
flowchart TD
  A["Create opening stock session"] --> B["status = draft"]
  B --> C["Add item: validate unit, find/create batch,<br/>snapshot factor, compute baseQuantity"]
  B --> D["Import rows: preview, then commit"]
  C --> E["POST /opening-stock/:id/post"]
  D --> E
  E --> F{"Draft and at least one item?"}
  F -->|no| G["400 or 409"]
  F -->|yes| H["For each item: increase batch quantity<br/>and optional cost_per_base_unit"]
  H --> I["recordMovement(OPENING_STOCK)"]
  I --> J["status = posted"]
  J --> K["Reverse with required reason"]
  K --> L["Decrease original batch quantities"]
  L --> M["recordMovement(ADJUSTMENT_OUT)"]
  M --> N["status = reversed"]
  B --> O["Draft only: cancel or delete"]
```

Service methods: `create`, `addItem`, `importRows`, `post`, `reverse`, `cancel`, and `remove` in `backend/src/modules/opening-stock/opening-stock.service.ts:170-712`. A posted session can only be reversed; it cannot be edited or deleted (`opening-stock.service.ts:390-530`).

<a id="chart-purchasing"></a>

```mermaid
%% chartID: chart-purchasing
flowchart TD
  A["Create purchase order"] --> B["status = draft"]
  B --> C["submit: require at least one item"]
  C --> D["status = pending"]
  D --> E["Receive goods"]
  F["status = partially_received"] --> E
  E --> G{"Purchase pending or partially received?"}
  G -->|no| H["409"]
  G -->|yes| I["INSERT goods_receipt"]
  I --> J["For each line: lock purchase item"]
  J --> K{"Received quantity <= outstanding?"}
  K -->|no| L["409"]
  K -->|yes| M["Find/create or lock batch"]
  M --> N["Compute weighted average cost"]
  N --> O["Increase batch quantity and set cost"]
  O --> P["INSERT goods_receipt_items"]
  P --> Q["Increase purchase_items.quantity_received"]
  Q --> R["recordMovement(PURCHASE_RECEIPT)"]
  R --> S{"All items fully received?"}
  S -->|yes| T["purchase status = received"]
  S -->|no| F
  T --> U["Optional: update product unit selling_price"]
```

Purchase lifecycle: `backend/src/modules/purchases/purchases.service.ts:150-299`. Receipt lifecycle: `backend/src/modules/goods-receipts/goods-receipts.service.ts:103-274`. Receipts update batch cost using a weighted average (`goods-receipts.service.ts:175-188`) and may update the retail selling price when the purchase item supplied one (`goods-receipts.service.ts:221-239`).

<a id="chart-stock-adjustment"></a>

```mermaid
%% chartID: chart-stock-adjustment
flowchart TD
  A["POST /inventory/adjustments"] --> B{"Allowed movement type?"}
  B -->|no| C["400 Invalid adjustment movement type"]
  B -->|yes| D{"Outbound adjustment?"}
  D -->|yes| E["batchId required"]
  D -->|no| F["findOrCreateBatch"]
  E --> G["Lock batch FOR UPDATE"]
  F --> G
  G --> H["changeBatchQuantity with delta<br/>negative stock rejected"]
  H --> I["recordMovement<br/>adjustment_in/out, damage, expired"]
  I --> J["Audit stock.adjusted"]
  J --> K["Commit and return movement id"]
```

Implementation: `backend/src/modules/inventory/inventory.service.ts:295-367`. Shared batch helpers are `lockBatch`, `changeBatchQuantity`, `findOrCreateBatch`, and `recordMovement` (`inventory.service.ts:369-462`).

---

## 5. Reports and administration

<a id="chart-reports-admin"></a>

```mermaid
%% chartID: chart-reports-admin
flowchart TD
  A["Authenticated user"] --> B["GET /reports/dashboard<br/>all signed-in roles"]
  A --> C["Reports: sales, inventory, expiry,<br/>purchases, stock-movements<br/>owner / manager / pharmacist"]
  A --> D["GET /users and GET /audit-logs<br/>owner / manager"]
  A --> E["GET /settings<br/>all signed-in roles"]
  D --> F["User create/update/reset password"]
  F --> G["Manager cannot create or manage owners<br/>last active owner cannot be demoted/deactivated"]
  E --> H["PATCH /settings/:key<br/>owner only, validated value"]
  C --> I["AuditService.record<br/>sanitizes password/token/secret keys"]
  F --> I
  H --> I
  I --> J["audit_logs table"]
```

Report routes and role metadata: `backend/src/modules/reports/reports.module.ts:358-398`. User rules: `backend/src/modules/users/users.service.ts:47-145`. Settings validators and owner-only update: `backend/src/modules/settings/settings.module.ts:19-85`. Audit sanitization: `backend/src/modules/audit-logs/audit.service.ts:5-45`.

---

## 6. Frontend navigation

<a id="chart-frontend-routing"></a>

```mermaid
%% chartID: chart-frontend-routing
flowchart TD
  A["Browser"] --> B["AuthProvider"]
  B --> C{"Token present?"}
  C -->|no| D["RequireAuth -> /login"]
  C -->|yes| E["GET /auth/me"]
  E -->|fails| D
  E -->|succeeds| F["AppLayout + dashboard"]
  F --> G{"Requested route group"}
  G -->|"pos, sales, products, customers"| H["Any signed-in user"]
  G -->|"catalog, inventory, opening-stock,<br/>purchases, suppliers, reports"| I["owner / manager / pharmacist"]
  G -->|"users, audit-logs"| J["owner / manager"]
  G -->|"settings"| K["owner only"]
  G -->|"unknown"| L["NotFoundPage"]
```

Route definitions: `frontend/src/App.tsx:34-77`. Route guards: `frontend/src/components/require-auth.tsx:6-36`. Data fetching uses TanStack Query with `retry: 1`, no window-focus refetch, and a 15-second stale time (`frontend/src/App.tsx:24-32`).

---

## 7. Data model at a glance

All entities are registered in `backend/src/entities/index.ts:27-50`; the schema is created by `backend/src/database/migrations/1700000000000-InitialSchema.ts`.

| Area | Tables | Role in the flow |
| --- | --- | --- |
| Identity | `users` | Login, JWT claims, role checks, audit actor |
| Catalog | `categories`, `brands`, `products`, `medicine_details`, `product_units` | Product data, sale/purchase units, barcodes, selling prices, conversion factors |
| Stock | `batches`, `stock_movements` | `batches.quantity` is authoritative stock; movements are append-only |
| Opening stock | `opening_stock_sessions`, `opening_stock_items` | Draft-to-posted stock initialization with reversal |
| Purchasing | `suppliers`, `purchase_items`, `purchases`, `goods_receipts`, `goods_receipt_items` | Orders, outstanding quantities, receipts, batch costs |
| Sales | `customers`, `sales`, `sale_items`, `sale_item_batches`, `payments` | Completed sales, batch allocations, payment records |
| Governance | `audit_logs`, `settings` | Sanitized audit history and runtime configuration |

Enforced constraints worth remembering:

- `batches` has a unique identity on product + batch number + expiry (`InitialSchema.ts:118-135`).
- A product must have exactly one active base unit (`InitialSchema.ts:399-409`).
- `stock_movements` cannot be updated or deleted; a database trigger rejects mutation (`InitialSchema.ts:389-397`).
- Sale item rows snapshot unit factor and cost so historical COGS remains stable (`sales.service.ts:284-301`).

## 8. Main API surface

Base URL: `http://localhost:3000/api`. Swagger: `/api/docs`. Health: `/api/health`.

| Group | Main paths |
| --- | --- |
| Auth | `POST /auth/login`, `GET /auth/me`, `POST /auth/change-password` |
| Catalog | `/products`, `/categories`, `/brands`, `/customers`, `/suppliers` |
| Stock | `/inventory/overview`, `/inventory/batches`, `/inventory/movements`, `POST /inventory/adjustments` |
| Stock sources | `/opening-stock`, `/purchases`, `/goods-receipts` |
| Sales | `POST /sales`, `/sales/:id`, `POST /sales/:id/void`, `POST /sales/:id/refund`, `/payments` |
| Reports | `/reports/dashboard`, `/reports/sales`, `/reports/inventory`, `/reports/expiry`, `/reports/purchases`, `/reports/stock-movements` |
| Admin | `/users`, `/settings`, `/audit-logs` |

## 9. Quick troubleshooting

| Symptom | Likely cause | Check |
| --- | --- | --- |
| `POST /api/auth/login` returns `502` | Backend not listening on port 3000 | `lsof -nP -iTCP:3000 -sTCP:LISTEN`; start `npm run dev:backend` |
| Login returns `401` | Wrong credentials, inactive user, invalid/expired token | `AuthService.login` and `JwtAuthGuard` |
| Checkout returns `409` | Expired/unknown-expiry batch, insufficient eligible stock, or negative stock | `allocateFefo` and `changeBatchQuantity` |
| Checkout returns `400` payment mismatch | Tendered amount does not exactly equal server total | `PaymentsService.validate` |
| Route shows “Access restricted” | Frontend `RequireRole` does not include the current role | `frontend/src/App.tsx` and `require-auth.tsx` |
| Database connection fails | Postgres container down or wrong `DB_PORT` | `npm run db:up`; keep `DB_PORT=5433` |
