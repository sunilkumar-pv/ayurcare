# AyurCare

Hospital management system for an Ayurveda hospital: patients, clinical records, appointments and dashboards.

## Source-of-truth docs

Read the relevant section before building a feature. Don't restate them here.

- `project-scope.md`: requirements, roles and the permissions matrix (§3.1), MVP scope (§13).
- `Tech-Stack.md`: library choices and backend rules (soft delete, audit, IDs, search, times).
- `implementation_details.md`: build order, working agreement, API conventions (§2.1), "done" checklist (§2.2), and the tasks and tests for each phase.

The repo uses **Bun** for the runtime, workspaces, bundling and tests. **One mismatch remains:** the docs plan Playwright tests, but the current tests use `bun:test`. Ask before changing the test runner.

## Up-to-date library docs: use Context7

This project uses recent major versions: Express 5, Zod 4, React 19, Vite 8, Tailwind CSS 4, TypeScript 7, Bun, Prisma 7, Better Auth 1.7. Their APIs differ from older releases, so don't rely on memory.

- **Before** writing code, config or commands that use a library, and before stating any fact about one, look it up with the Context7 MCP tools:
  1. `resolve-library-id` gives the library ID.
  2. `query-docs` takes that ID, one topic per query, and `version` set from the relevant `package.json`.
- This matters most for Better Auth, Prisma, Express 5 routing (`/*splat`), Zod 4 (`z.url()`, `z.prettifyError`), Tailwind 4 (`@tailwindcss/vite`; this repo has no `tailwind.config`) and Vite.
- Skip it for edits that use only APIs already in the code, and for plain TypeScript.
- If Context7 is unavailable or has no match, say which parts you didn't check.
- The server is set up in `.mcp.json` (the hosted HTTP endpoint, with no API key). Never add a key to that file, because the repo is public. A personal key belongs in local or user scope (`claude mcp add ... -s local`).

## Commands (run from the repo root)

```sh
bun install
bun run dev          # API (:3000, watch) + web (:5173, proxies /api to :3000)
bun run dev:api | dev:web
bun run typecheck    # tsc in every workspace
bun run lint         # Oxlint (with type-aware rules) + Prettier check
bun run lint:fix     # fix what can be fixed, and format
bun run test         # API tests (bun:test, preload: apps/api/tests/setup.ts)
bun run build        # web build, then API bundle into apps/api/dist
bun run start        # production: API also serves apps/web/dist
```

Run a single test file with `cd apps/api && bun test tests/app.test.ts`.

Database (run in `apps/api`; the Prisma CLI must run under Bun so it loads `.env`):

```sh
bun run db:generate  # regenerate Prisma Client into src/generated/prisma (also runs on install)
bun run db:migrate   # prisma migrate dev against ayurcare_dev
bun run db:seed      # create one dev login per role (refuses to run in production)
bun run db:studio
# after changing plugins or fields in src/lib/auth.ts, update schema.prisma, then migrate:
bunx --bun auth@1.7.32 generate --config src/lib/auth.ts --output prisma/schema.prisma
```

For the test database, prefix the command with `NODE_ENV=test` (for example `NODE_ENV=test bun --bun prisma migrate deploy`). Without it, the command runs against `ayurcare_dev`.

## Layout

- `apps/api`: Express 5 REST API. `src/app.ts` exports `createApp()` (tests import it); `src/server.ts` starts listening. `src/env.ts` checks the environment with Zod and exits if it's invalid. The `lib/` folder holds `AppError`, the pino logger and the shared Prisma client (`lib/prisma.ts`). `prisma/` holds the schema and migrations, and `prisma7.config.ts` sets the database URL. The `middleware/` folder holds `notFound`, `errorHandler`, `requireAuth`, `requirePasswordChanged` and `requireRole(...roles)`. Routes are public by default, so give every protected route `requireAuth, requirePasswordChanged`, then `requireRole` if needed. Only `/me` skips `requirePasswordChanged`. The `routes/` folder holds the routers.
- `apps/web`: React 19 + Vite + Tailwind 4 SPA.
- `packages/shared` (`@ayurcare/shared`): Zod schemas, enums (`Role`) and types shared by the API and the web app. The source is consumed directly (`exports` points at `src/index.ts`).

## Conventions

- One Express server: the API lives under `/api/v1`, and in production the same server serves the React app. No CORS.
- Errors always use `{ error: { code, message, details? } }` (`ApiError` in shared). Throw `AppError(status, CODE, message)`. Express 5 forwards async errors, so don't add try/catch just to call `next`. A `ZodError` becomes `400 VALIDATION_ERROR`.
- Request and response schemas belong in `packages/shared` so the frontend can reuse them.
- TypeScript settings (`tsconfig.base.json`):
  - Relative imports use the `.ts` extension (`./env.ts`).
  - Type-only imports use `import type`, because `verbatimModuleSyntax` is on.
  - Indexed access may be `undefined`, because `noUncheckedIndexedAccess` is on.
- Formatting: 2 spaces, LF, UTF-8 (`.editorconfig`). Prettier formats the code (100 columns) and Oxlint checks it. Run `bun run lint` before finishing a change. Oxlint replaces ESLint because typescript-eslint doesn't support TypeScript 7.
- Every change to a record writes to the audit log: call `writeAudit(tx, …)` (`lib/audit.ts`) in the same transaction. Never put passwords in it.
- Never log patient data.

## Database

- Local PostgreSQL on Windows (no Docker), with two databases: `ayurcare_dev` and `ayurcare_test`.
- **Stay on Prisma 7.** Better Auth's Prisma adapter doesn't support Prisma 8 yet. Install with `@7` and don't upgrade without checking that first.
- Prisma 7 uses the `prisma-client` generator with the `@prisma/adapter-pg` driver adapter. Import the client from `src/generated/prisma/client.ts`. That folder is gitignored.
- `apps/api/.env` points at `ayurcare_dev`, and `apps/api/.env.test` points at `ayurcare_test`. Bun loads `.env.test` only when `NODE_ENV=test`, which `bun test` sets itself. **Never put `NODE_ENV` in `.env`**, or tests would read the dev settings.

## Working agreement

- One phase at a time, in the order of `implementation_details.md` §1. **Stop after each phase for the user's review.**
- One branch per phase (`phase-0-setup`, `phase-1-auth`, …), merged into `main` after review.
- **The GitHub repo is public.** Never commit secrets, `.env`, or real patient or hospital data. Only `.env.example` is committed.
- Commit only when asked. The user pushes manually.
