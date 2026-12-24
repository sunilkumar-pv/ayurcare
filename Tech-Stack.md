# AyurCare — Tech Stack

| | |
|---|---|
| **Version** | 1.5 |
| **Last updated** | 2026-12-24 |
| **Related** | [project-scope.md](project-scope.md) · [implementation_details.md](implementation_details.md) |

---

## 1. Summary

| Layer | Choice |
|---|---|
| Language | **TypeScript**, for both the frontend and the backend |
| Runtime & tooling | **Bun**: runtime, package manager (workspaces), bundler and test runner |
| Backend | **Express.js 5** on Bun: a REST API |
| Frontend | **React + Vite**: a single-page app |
| Database | **PostgreSQL** |
| ORM / migrations / seed | **Prisma** |
| Authentication | **Better Auth**, using **database sessions (no JWT)** and the Prisma adapter. See §3. |
| File storage | **In PostgreSQL** (`attachment_files` table, `bytea` column). It goes through a storage interface, so it can move to S3 later. |
| Hosting | One Docker server in an India region + managed PostgreSQL |

### Architecture

The overall design is **one Express server** that:
- serves the REST API under `/api/*`, and
- serves the built React app for every other URL.

Because the API and the app share one domain, no CORS setup is needed and the login cookie stays simple and secure.

```
Browser ──HTTPS──► Caddy (TLS) ──► Express (Bun)
                                    ├── /api/auth/*  → Better Auth ─┐
                                    ├── /api/v1/*    → REST API ────┴─► Prisma → PostgreSQL (data + attachments)
                                    └── /*           → React app (static files)
```

---

## 2. Backend: Express.js

| Concern | Library | Notes |
|---|---|---|
| Web framework | `express` (v5) | v5 passes errors from async handlers to the error handler automatically |
| Validation | `zod` | Request bodies, query strings and URL parameters are validated in middleware. The schemas are shared with the frontend. |
| Database access | `prisma` | Schema, migrations and the seed script (`prisma db seed`) |
| Authentication & sessions | `better-auth` | Database sessions, password hashing, roles, banning users, session revocation, rate limiting. See §3. |
| Access control | `requireAuth` + `requireRole(...)` middleware built on Better Auth's `getSession` | Follows the permissions matrix in project-scope §3.1 |
| File uploads | `multer` (memory storage) + `file-type` | PDF / JPG / PNG only, max 10 MB. The real file type is checked from the file's contents. Saved in PostgreSQL through `lib/storage.ts`. Downloads go through an authenticated endpoint. |
| CSV import | `csv-parse` | Reads the file with the paper records (Admin only) |
| Security headers | `helmet` | |
| Rate limiting | Better Auth's built-in limiter (auth routes) + `express-rate-limit` (other sensitive routes) | |
| Logging | `pino` + `pino-http` | Structured logs, with no patient data in them |
| Config | Bun's built-in `.env` loading + a Zod check of environment variables at startup | The app refuses to start if configuration is wrong |
| API documentation | OpenAPI (Swagger UI) generated from the Zod schemas | Served at `/api/docs` in development only |
| PDF (Release 2) | `pdfkit` or `@react-pdf/renderer` | Prescription download for patients |
| Email (Release 2) | `nodemailer` with Amazon SES | Called from Better Auth's email callbacks (password reset, email verification) |

### 2.1 Backend rules

- **Soft delete:**
  - Prisma client extension: list and read queries automatically skip deleted rows.
  - A delete call sets `deletedAt` and `deletedBy` instead of removing the row.
- **Audit:**
  - Middleware fills in `createdBy` and `updatedBy`.
  - Every view or change of a patient record writes a row to `audit_logs`.
- **Patient / visit IDs:** generated inside one transaction on the counter row (`SELECT … FOR UPDATE`), so two registrations can never get the same number.
- **No double-booking:** enforced by a unique index on `(doctorId, slotStart)` covering only active bookings (not deleted or cancelled).
- **Search:**
  - The `pg_trgm` extension supports partial and misspelled names.
  - Phone, email and patient ID use exact or prefix matching.
- **Times:** stored in UTC; slots are calculated in `Asia/Kolkata`.
- **Errors:** a single error handler returns `{ error: { code, message } }` and never exposes internal details.

---

## 3. Authentication: Better Auth (database sessions, no JWT)

**Decision:**
- AyurCare uses **[Better Auth](https://www.better-auth.com)** for login.
- Sessions are **stored in PostgreSQL** (Better Auth's default). The browser holds only a signed session cookie.
- **JWT is not used.** The Better Auth `jwt` / `bearer` plugins are **not** enabled.

### 3.1 Why database sessions, not JWT

| Need | Database session | JWT |
|---|---|---|
| Admin deactivates a user → they are logged out **immediately** | ✅ Their session rows are deleted | ❌ The token stays valid until it expires |
| Password change / reset logs out all other devices | ✅ | ❌ Needs an extra blocklist |
| A role change takes effect on the next request | ✅ The role is read fresh from the database | ❌ The old role stays inside the token |
| "Who is logged in, and from where" (audit, DPDP) | ✅ It's a table you can query | ❌ |
| One server, one domain (our architecture) | ✅ Simple | The stateless benefit isn't needed |

### 3.2 Better Auth configuration

Configured in `apps/api/src/lib/auth.ts`:

| Setting | Value | Why |
|---|---|---|
| `database` | `prismaAdapter(prisma, { provider: "postgresql" })` | Same database and Prisma client as the rest of the app |
| `emailAndPassword.enabled` | `true` | Login with email + password |
| `emailAndPassword.disableSignUp` | **`true`** | **Nobody can sign themselves up.** Users are created only by Admin (and patient logins by Staff) through our own API (§3.5). |
| `emailAndPassword.minPasswordLength` | `6` | Lets the default password `123456` be used when creating users. Passwords users choose must be stronger (8+ characters, letters and numbers); a `before` hook on `/change-password` enforces this. |
| `emailAndPassword.revokeSessionsOnPasswordReset` | `true` | A password reset logs the user out everywhere |
| `session.expiresIn` | **2 hours** | Idle timeout (shared front-desk and consultation computers) |
| `session.updateAge` | **5 minutes** | Activity extends the session, at most once every 5 minutes, which gives a "sliding" idle timeout |
| `session.cookieCache.enabled` | **`false`** | Every request checks the database, so deactivation and logout take effect **immediately** |
| `advanced.cookiePrefix` | `"ayurcare"` | The cookie is called `ayurcare.session_token` |
| `advanced.useSecureCookies` | `true` in production | Cookie is sent over HTTPS only |
| `trustedOrigins` | The AyurCare domain | Better Auth rejects auth requests from any other origin (CSRF protection) |
| `rateLimit` | enabled, `storage: "database"` | Limits brute-force attempts on login and reset; the counters survive restarts. Login and change-password allow **20 per minute per IP address**, because the whole hospital may share one address. Off in tests. |
| `secret` | `BETTER_AUTH_SECRET` env variable (32+ random characters) | Signs the cookie; **never committed to git** |
| `baseURL` | `BETTER_AUTH_URL` env variable | |
| `user.additionalFields` | `mustChangePassword`, `isSystem`, `phone`, `branchId`, `deletedAt`, `deletedBy`, `createdBy`, `updatedBy` | Our extra user fields from project-scope §4.3 |

**Plugins**

| Plugin | Used for |
|---|---|
| `admin` | Roles (`admin`, `doctor`, `staff`, `patient`); creating users; **ban / unban** (= deactivate / reactivate); setting a user's password; **listing and revoking a user's sessions** |
| *(future)* `phoneNumber` | Login with a mobile number (project-scope §14) |

**Cookie** (set by Better Auth)

| Setting | Value |
|---|---|
| Name | `ayurcare.session_token` |
| Value | The session token, signed with `BETTER_AUTH_SECRET` |
| `HttpOnly` | ✅ JavaScript cannot read it |
| `Secure` | ✅ in production |
| `SameSite` | `Lax` |

### 3.3 Database tables (generated by Better Auth)

Run `bunx @better-auth/cli generate` to add the models to `schema.prisma`, then create a Prisma migration as usual.

| Table | Purpose | Notes |
|---|---|---|
| `user` | Users | Built-in fields: `name`, `email`, `emailVerified`, `image`. The `admin` plugin adds `role`, `banned`, `banReason` and `banExpires`. Plus our `additionalFields`. |
| `session` | **Database sessions** | `token`, `userId`, `expiresAt`, `ipAddress`, `userAgent`, `createdAt`, `updatedAt`, `impersonatedBy` |
| `account` | Login credentials | Holds the **hashed password** (scrypt, Better Auth's default) |
| `verification` | One-time tokens | Email verification and password-reset tokens (Release 2) |
| `rateLimit` | Rate-limit counters | Created because `rateLimit.storage` is `"database"` |

Mapping to project-scope §4.3:

| Scope flag | Better Auth field |
|---|---|
| `isActive` | `banned = false`. Deactivating a user = `banUser`, which also **revokes all of their sessions**. |
| `isEmailVerified` | `emailVerified` (built-in) |
| `mustChangePassword` | additional field |
| `isSystem` | additional field |

Note: sessions, verification tokens and rate-limit counters are temporary technical records, so they are **deleted outright**, not soft-deleted. Login and logout **events** are kept permanently in `audit_logs`.

### 3.4 Wiring Better Auth into Express

1. Mount the Better Auth handler with `app.all("/api/auth/*splat", toNodeHandler(auth))` (Express 5 route syntax).
   - Mount it **before** `express.json()`, otherwise Better Auth cannot read the request body.
2. **`requireAuth` middleware:**
   - Calls `auth.api.getSession({ headers: fromNodeHeaders(req.headers) })`.
   - If there is no valid session, the user is banned, or the user is soft-deleted, it rejects the request with 401.
   - Otherwise it sets `req.user` and `req.session`.
3. **`requireRole(...roles)` middleware:** rejects the request with 403 if `req.user.role` is not in the allowed list.
4. **`requirePasswordChanged` middleware:** if `mustChangePassword = true`, every API call except change-password and logout is rejected.
5. **Absolute timeout of 12 hours:**
   - Better Auth's expiry slides with activity, so it has no fixed maximum session length.
   - `requireAuth` therefore also rejects a session older than 12 hours (based on `session.createdAt`) and revokes it.
   - Result: everyone logs in again each working day.
6. **CSRF on our own routes:**
   - Better Auth protects `/api/auth/*` through `trustedOrigins`.
   - A small middleware applies the same **`Origin` header check** to every other `POST`, `PUT`, `PATCH` and `DELETE` request.

### 3.5 User flows

| Flow | How |
|---|---|
| **Login** | Client calls `signIn.email` (**email + password only**). Better Auth checks the password, creates a session row and sets the cookie. A `databaseHooks.session.create.after` hook writes a `LOGIN` entry to `audit_logs`. |
| **Logout** | Client calls `signOut`. Better Auth deletes the session row. An `after` hook writes `LOGOUT` to `audit_logs`. |
| **First login / forced password change** | `requirePasswordChanged` sends the user to the change-password screen. The client calls `changePassword` with `revokeOtherSessions: true`. Our hook then sets `mustChangePassword = false`. |
| **Admin creates a Doctor / Staff user** | Our endpoint `POST /api/v1/users` (Admin only) calls `auth.api.createUser` with the role and `mustChangePassword = true`. |
| **Staff creates a patient login** | Our endpoint `POST /api/v1/patients/:id/login` (Admin or Staff) **always forces `role = patient`**, then calls `auth.api.createUser` on the server. Staff can never create Admin, Doctor or Staff accounts. |
| **Deactivate / reactivate** | Admin calls `banUser` / `unbanUser`. Banning revokes all sessions immediately. |
| **Change role** | Admin calls `setRole`, then our code calls `revokeUserSessions`, so the user logs in again with the new role. |
| **Admin resets a password** | `setUserPassword` + `mustChangePassword = true` + `revokeUserSessions`. |
| **Forgot password (Release 2)** | `requestPasswordReset` → the `sendResetPassword` callback sends an email through SES → `resetPassword`. All sessions are revoked. |
| **View / force logout sessions** | Admin calls `listUserSessions`, then `revokeUserSession` or `revokeUserSessions`. |
| **Protect the seeded admin** | A Better Auth `hooks.before` hook on `ban-user`, `remove-user` and `set-role` rejects the request if the target user has `isSystem = true`. |
| **Delete a user** | Users are never hard-deleted. Our endpoint sets `deletedAt` / `deletedBy` and bans the user. Better Auth's `removeUser` is **not** exposed. |

### 3.6 Seed users

`prisma/seed.ts` creates these users through Better Auth's server API (`auth.api.createUser`):
- `admin@ayurcare.local`, with `isSystem = true`
- `doctor@ayurcare.local`
- `staff@ayurcare.local`
- `patient@ayurcare.local`

Every seed user has password `123456` and `mustChangePassword = false`.

The seed runs **only when `NODE_ENV` is not `production`**. Production users get real passwords at go-live.

### 3.7 Frontend

- `createAuthClient` from `better-auth/react`, with the `adminClient()` plugin.
- `useSession()` provides the logged-in user and role, for route guards and role-based menus.
- The cookie is sent automatically, so the app needs no token handling and nothing is kept in `localStorage`.

---

## 4. Frontend: React

| Concern | Library |
|---|---|
| Build tool | `vite` |
| Routing | `react-router` |
| Authentication | `better-auth/react` (see §3.7) |
| Server data / caching | `@tanstack/react-query` |
| UI components | `tailwindcss` + `shadcn/ui` (responsive) |
| Forms | `react-hook-form` + `zod` (the same schemas as the backend) |
| Tables | `@tanstack/react-table` (patient lists, appointments) |
| Charts | `recharts` (dashboards) |
| Dates | `date-fns` + `date-fns-tz` |
| Printing | A print stylesheet for prescriptions (MVP) |

Note: the public pages (Home, About, Contact) belong to Release 2. A single-page app is fine for them. If search-engine ranking becomes important later, those pages can be pre-rendered as plain HTML.

---

## 5. Database: PostgreSQL

- **Version:** PostgreSQL 16 or later.
- **Extensions:** `pg_trgm` for name search.
- **Constraints:**
  - Unique (only among rows that are not soft-deleted): patient code, visit code and user email.
  - Unique appointment `(doctorId, slotStart)` among non-cancelled bookings, which prevents double-booking.
  - Unique `treatments(patientId)` where `status = 'ACTIVE'`, which allows only one active treatment per patient.
  - These "partial" unique indexes are written as hand-written SQL in a Prisma migration, because Prisma's schema file cannot express them.
  - Foreign keys on every relationship.
- **Local databases:** `ayurcare_dev` (development) and `ayurcare_test` (Playwright tests; reset before each test run).
- **Common columns** on every business table: `id`, `branchId` (nullable), `createdAt`, `createdBy`, `updatedAt`, `updatedBy`, `deletedAt`, `deletedBy`.
  - Better Auth's technical tables (`session`, `account`, `verification`, `rateLimit`) are excluded.
  - `user` gets the audit and soft-delete fields through `additionalFields`.
- **Seed script:**
  - creates the 4 default users (see §3.6)
  - creates the default doctor schedule
  - adds the Indian holidays for the current year

---

## 6. Project Structure (Bun workspaces)

```
ayurcare/
├── apps/
│   ├── api/                 # Express backend
│   │   ├── src/
│   │   │   ├── modules/     # users, patients, visits, appointments, dashboard, ...
│   │   │   │   └── patients/  (routes.ts, controller.ts, service.ts, schema.ts)
│   │   │   ├── middleware/  # requireAuth, requireRole, requirePasswordChanged, originCheck, validate, audit, error
│   │   │   ├── lib/         # auth.ts (Better Auth), prisma client, storage, logger, id-generator
│   │   │   └── server.ts
│   │   ├── prisma/          # schema.prisma, migrations/, seed.ts
│   │   └── tests/           # Playwright API tests
│   └── web/                 # React frontend (Vite)
│       └── src/
│           ├── lib/         # auth-client.ts (Better Auth client)
│           ├── pages/       # by role: admin/, doctor/, staff/, patient/, public/
│           ├── components/
│           └── api/         # React Query hooks
├── packages/
│   └── shared/              # Zod schemas, enums (Role, AppointmentStatus), types
├── Dockerfile               # production image only
├── project-scope.md
├── Tech-Stack.md
└── implementation_details.md
```

---

## 7. Testing & Quality

| Type | Tool |
|---|---|
| API tests (backend phases) | **`@playwright/test`** using its `request` API, run against a separate `ayurcare_test` database. **Only the necessary cases:** the main path, permission checks and key business rules. |
| Browser tests (frontend phases) | **`@playwright/test`**, for the MVP acceptance checklist (project-scope §13.3) |
| Linting / formatting | `oxlint` (with `oxlint-tsgolint` for type-aware rules) + `prettier`. Not ESLint: `typescript-eslint` doesn't support TypeScript 7 yet. |
| CI | GitHub Actions: lint → test → build on every pull request |

---

## 8. Hosting & Operations (India region, for DPDP)

| Part | Choice |
|---|---|
| App server | One Linux server (DigitalOcean Bangalore or AWS Mumbai) running the Docker image |
| HTTPS | Caddy (free, automatically renewed certificates) |
| Database | Managed PostgreSQL in the same region, with **automatic daily backups and point-in-time restore** |
| Files | Stored in the database, so they are **included in the database backups** |
| Secrets | Environment variables on the server (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`); never committed to git |
| Local development | PostgreSQL installed locally on Windows, with two databases (`ayurcare_dev` and `ayurcare_test`). No Docker needed locally. `bun run dev` starts the API and the web app. |

**Estimated starting cost:** ~₹2,500–5,000 / month.

---

## 9. Versions

- Use the current **Bun** release and the current **Better Auth** release.
- Exact package versions are pinned in `bun.lock` (committed).
- Check the Better Auth changelog before upgrading, because auth libraries change often.
