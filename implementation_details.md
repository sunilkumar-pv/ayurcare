# AyurCare — Implementation Details

| | |
|---|---|
| **Version** | 1.2 |
| **Last updated** | 2026-12-24 |
| **Related** | [project-scope.md](project-scope.md) · [Tech-Stack.md](Tech-Stack.md) |

---

## 1. Build Order

```
MVP Phases 0–5 (each with its API and its screens)  →  Release 2
```

- **Each phase delivers its API and its screens together** (decided 2026-12-24). The screens listed in §9 are built with the matching backend phase.
- Each step is reviewed in the browser, backed by its API tests.

---

## 2. Working Agreement

| Topic | Agreement |
|---|---|
| **Pace** | One phase at a time. After each phase, work **stops for your review** before the next one starts. |
| **Git** | Rename `master` → `main` in Phase 0. One branch per phase (`phase-0-setup`, `phase-1-auth`, …), merged into `main` after review. |
| **Tests** | **Playwright only** (API tests now, browser tests in the frontend phases), **necessary cases only**: the main path, the permission checks and the key business rules. Run against a separate `ayurcare_test` database. |
| **Database** | PostgreSQL installed locally on Windows; no Docker. Two databases: `ayurcare_dev` and `ayurcare_test`. |
| **Attachments** | Stored **in PostgreSQL** (`attachment_files` table, `bytea` column). PDF / JPG / PNG only, max **10 MB** each. |
| **Login** | **Email + password** only (Better Auth, database sessions). |
| **Default password** | New users get `123456` with `mustChangePassword = true`. Seed users also get `123456` but don't have to change it. The new password must be at least 8 characters with letters and numbers. |

### 2.1 API conventions

| Convention | Rule |
|---|---|
| Base path | `/api/v1/...` (Better Auth's own routes stay at `/api/auth/...`) |
| Format | JSON; dates in ISO 8601 (UTC); fields in `camelCase` |
| Pagination | `?page=1&pageSize=20` (max 100). Response: `{ data: [...], meta: { page, pageSize, total } }` |
| Single item | `{ data: {...} }` |
| Errors | `{ error: { code, message, details? } }`. `code` is a fixed string such as `VALIDATION_ERROR`, `NOT_FOUND`, `FORBIDDEN` or `SLOT_TAKEN` |
| Status codes | 200 / 201 success · 400 validation · 401 not logged in · 403 not allowed · 404 not found · 409 conflict · 413 file too large · 429 too many requests |
| Delete | Always a **soft delete**; returns 204 |
| IDs | UUIDs internally; `patientCode` / `visitCode` (`YYYY-MM-NNNN`) are the human-facing IDs |

### 2.2 "Done" for every phase

- [ ] All endpoints in the phase work.
- [ ] Every endpoint checks the role (permissions matrix in project-scope §3.1).
- [ ] Inputs are validated with Zod; errors use the standard format.
- [ ] Soft delete and the audit columns work for the new tables.
- [ ] The phase's Playwright tests pass.
- [ ] Lint passes.
- [ ] The migration and seed run cleanly on an empty database.
- [ ] You have reviewed the phase and the branch is merged.

---

## 3. Phase 0 — Project Setup

**Goal:** an empty but production-shaped backend that starts, connects to PostgreSQL, logs, handles errors and runs tests.

### 3.1 Tasks

1. **Repository**
   - Rename the branch `master` → `main`.
   - Add `.gitignore` and `.editorconfig`.
   - Add `.env.example`.
2. **Workspaces:** Bun workspaces with `apps/api` and `packages/shared` (`apps/web` is added in the frontend phases).
3. **TypeScript:**
   - strict mode
   - `bun --watch` for development
   - `bun build` for the production bundle
   - `tsc --noEmit` for type checking (`bun run typecheck`)
4. **Lint / format:** Oxlint + Prettier, run with `bun run lint` (`bun run lint:fix` to fix and format).
5. **Environment config:** a Zod check runs at startup, and the app refuses to start if a value is missing or invalid.
   - `NODE_ENV`, `PORT`, `DATABASE_URL`
   - `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `APP_ORIGIN`
   - `SESSION_IDLE_MINUTES=120`, `SESSION_MAX_HOURS=12`
   - `MAX_UPLOAD_MB=10`, `DEFAULT_PASSWORD=123456`
6. **Prisma setup**
   - Configure Prisma with PostgreSQL.
   - Create a single shared Prisma client.
   - **Soft-delete extension:** reads and lists skip rows with `deletedAt` set; `delete` becomes an update that sets `deletedAt` and `deletedBy`.
   - **Audit:** routes set `createdBy` / `updatedBy` and call `writeAudit(tx, …)` in the same transaction as the change, so neither is saved without the other.
   - Hand-written SQL migration to enable `pg_trgm`.
7. **Express app**
   - **Middleware, in this order:**
     1. `helmet`
     2. `pino-http`
     3. `originCheck`
     4. `express.json()`
     5. the routes
     6. the 404 handler
     7. the error handler
   - `GET /api/v1/health` returns `{ status: "ok", db: "ok" }`.
8. **Shared helpers**
   - `AppError` class
   - `validate(schema)` middleware
   - pagination helper
   - response helpers
9. **`packages/shared`:** the `Role` enum and the shared Zod schemas folder.
10. **Playwright**
    - `playwright.config.ts` for API tests.
    - Before the tests run, a global setup:
      1. resets `ayurcare_test` (`prisma migrate reset --force`)
      2. seeds it
      3. starts the API in the background
11. **Scripts** (`bun run <name>`): `dev`, `build`, `start`, `typecheck`, `lint`, `db:migrate`, `db:seed`, `db:reset`, `test`.

### 3.2 Tests

- `GET /api/v1/health` returns 200.
- An unknown route returns 404 in the standard error format.

---

## 4. Phase 1 — Authentication & Users

**Goal:** secure login with database sessions, the 4 roles, seed users, user management by Admin, doctor profiles and the audit log.

### 4.1 Tables

| Table | Key fields |
|---|---|
| `user` *(Better Auth)* | `name`, `email`, `emailVerified`, `role`, `banned`, `banReason`, plus extra fields: `phone`, `mustChangePassword`, `isSystem`, `branchId`, audit columns, soft-delete columns |
| `session`, `account`, `verification`, `rateLimit` *(Better Auth)* | Generated by the Better Auth CLI |
| `doctor_profiles` | `userId` (unique), `qualification`, `specialization`, `registrationNo`, `bio`, `yearsOfExperience` |
| `audit_logs` | `userId`, `action` (`LOGIN`, `LOGOUT`, `VIEW`, `CREATE`, `UPDATE`, `DELETE`), `entity`, `entityId`, `changes` (JSON: before / after), `ipAddress`, `createdAt` |

### 4.2 Better Auth setup

As described in Tech-Stack.md §3:
- Prisma adapter
- `disableSignUp: true`
- `admin` plugin with the 4 roles
- 2-hour idle timeout, with activity extending it at most once every 5 minutes
- cookie cache off
- cookie prefix `ayurcare`
- `trustedOrigins`
- rate limiting stored in the database

**Hooks**

| Hook | Does |
|---|---|
| `before` on `/change-password` | Rejects a new password with fewer than 8 characters or without both letters and numbers |
| `after` on `/change-password` | Sets `mustChangePassword = false` and writes an `UPDATE` entry to the audit log |
| `before` on the admin plugin's ban / remove / set-role | Rejects the request if the target has `isSystem = true` |
| `databaseHooks.session.create.after` | Writes a `LOGIN` entry to the audit log |
| `databaseHooks.session.delete.after` | Writes a `LOGOUT` entry to the audit log (only for `/sign-out`) |

### 4.3 Middleware

| Middleware | Does |
|---|---|
| `requireAuth` | Gets the session. Returns 401 if the session is missing or expired, the user is banned or soft-deleted, or the session is older than `SESSION_MAX_HOURS`. Sets `req.user`. |
| `requireRole(...roles)` | Returns 403 if the user's role is not allowed |
| `requirePasswordChanged` | Returns 403 `PASSWORD_CHANGE_REQUIRED` when `mustChangePassword` is true (change-password, logout and `/me` are exempt) |

### 4.4 Endpoints

| Method & path | Who | Purpose |
|---|---|---|
| `POST /api/auth/sign-in/email` | Public | Login (Better Auth) |
| `POST /api/auth/sign-out` | Logged in | Logout |
| `POST /api/auth/change-password` | Logged in | Change own password (revokes other sessions) |
| `GET /api/v1/me` | Logged in | Current user, role and `mustChangePassword` |
| `GET /api/v1/users` | Admin | List users; filter by `role`, `status` (active / deactivated), `q` (name / email); paginated |
| `POST /api/v1/users` | Admin | Create a **Doctor or Staff** user (default password, `mustChangePassword = true`) |
| `GET /api/v1/users/:id` | Admin | User details |
| `PATCH /api/v1/users/:id` | Admin | Update name, email, phone |
| `PATCH /api/v1/users/:id/role` | Admin | Change role between Doctor and Staff; revokes sessions |
| `POST /api/v1/users/:id/deactivate` | Admin | Ban the user and revoke all sessions |
| `POST /api/v1/users/:id/activate` | Admin | Unban the user |
| `POST /api/v1/users/:id/reset-password` | Admin | Reset to the default password, set `mustChangePassword`, revoke sessions (blocked for `isSystem`) |
| `DELETE /api/v1/users/:id` | Admin | Soft delete + ban (blocked for `isSystem`) |
| `GET /api/v1/users/:id/sessions` | Admin | Active sessions |
| `DELETE /api/v1/users/:id/sessions` | Admin | Force logout (all sessions; written to the audit log) |
| `GET /api/v1/doctors` | Logged in | List active doctors with their profiles, without email or phone; paginated |
| `PUT /api/v1/doctors/:userId/profile` | Admin | Create or update a doctor's profile |
| `GET /api/v1/audit-logs` | Admin | Filter by `userId`, `entity`, `entityId`, `action`, date range; paginated |

### 4.5 Seed

| Email | Role | Notes |
|---|---|---|
| `admin@ayurcare.local` | ADMIN | `isSystem = true` |
| `doctor@ayurcare.local` | DOCTOR | Plus a sample doctor profile |
| `staff@ayurcare.local` | STAFF | |
| `patient@ayurcare.local` | PATIENT | Linked to a sample patient in Phase 2 |

All seed users have password `123456` and `mustChangePassword = false`. The seed runs **only when `NODE_ENV` is not `production`**.

### 4.6 Tests (Playwright API)

1. Each seed user can log in. A wrong password returns the same generic error.
2. Before the password is changed, `/api/v1/users` returns `PASSWORD_CHANGE_REQUIRED`. After the change, it works.
3. A weak new password (`abc`) is rejected.
4. Staff and Doctor get 403 on `/api/v1/users`. A request with no session gets 401.
5. Admin creates a doctor, and the doctor can log in.
6. Admin deactivates a user, and that user's existing session immediately gets 401.
7. Deactivating or deleting the system admin is rejected.
8. A login creates a `LOGIN` audit-log entry.

---

## 5. Phase 2 — Patients

**Goal:** register, search, view, edit and soft-delete patients with `YYYY-MM-NNNN` IDs, record consent, create patient logins and import the paper records.

### 5.1 Tables

| Table | Key fields |
|---|---|
| `id_sequences` | `type` (`PATIENT`, `VISIT`), `year`, `month`, `lastSerial`. Unique on (`type`, `year`, `month`) |
| `patients` | `patientCode` (unique), `name`, `dateOfBirth`, `gender`, `phone`, `email`, `address`, `emergencyContactName`, `emergencyContactPhone`, `consentGiven`, `consentAt`, `consentRecordedBy`, `isLegacy`, `userId` (nullable, unique), `branchId`, audit columns, soft-delete columns |

Indexes:
- trigram index on `name`
- normal indexes on `phone` and `email`

### 5.2 Patient ID generator

- Year and month are taken from the **IST** date of registration.
- The next serial is obtained in **one atomic statement**:
  `INSERT … ON CONFLICT (type, year, month) DO UPDATE SET lastSerial = lastSerial + 1 RETURNING lastSerial`
- That statement runs **in the same transaction** as creating the patient.
- Format: `${year}-${MM}-${serial padded to 4 digits}`. If the serial would exceed 9999, the request fails with an error.

### 5.3 Endpoints

| Method & path | Who | Purpose |
|---|---|---|
| `POST /api/v1/patients` | Admin, Staff | Register a patient. `consentGiven` must be `true`. If the same phone number + name already exists, returns 409 `POSSIBLE_DUPLICATE` unless `confirmDuplicate: true` is sent. |
| `GET /api/v1/patients?q=` | Admin, Doctor, Staff | Search by patient code, name (partial / misspelled), phone or email; paginated |
| `GET /api/v1/patients/:id` | Admin, Doctor, Staff | Details. Staff get **basic details only**. Writes a `VIEW` audit-log entry. |
| `PATCH /api/v1/patients/:id` | Admin | Edit patient details |
| `DELETE /api/v1/patients/:id` | Admin | Soft delete |
| `POST /api/v1/patients/:id/login` | Admin, Staff | Create the patient's login (role is always `PATIENT`; default password) |
| `POST /api/v1/patients/:id/consent` | Admin, Staff | Record the consent of a patient imported without it |
| `POST /api/v1/patients/import` | Admin | Import legacy patients **keeping their existing codes**; reports per-row errors; raises `id_sequences.lastSerial` so new codes continue after the imported ones. The body is a CSV file (A-6). `?dryRun=true` only checks it. A file with any error is not imported at all. |

### 5.4 Seed

- 1 sample patient, linked to `patient@ayurcare.local`.

### 5.5 Tests

1. Staff registers a patient and gets a code like `2026-12-0001`; the next patient gets `…-0002`.
2. **10 registrations at the same moment** all get unique codes.
3. Registration without consent → 400. A duplicate phone + name → 409 `POSSIBLE_DUPLICATE`.
4. Search finds a patient by partial name, by phone and by code.
5. Doctor cannot register (403). Staff cannot edit or delete (403).
6. Import keeps a code such as `2026-12-0150`, and the next new patient gets `2026-12-0151`.
7. Viewing a patient writes a `VIEW` audit-log entry.

---

## 6. Phase 3 — Clinical Records

**Goal:** baseline examination, Ayurvedic assessment, treatments, visits, prescriptions, therapy sessions, attachments and the patient timeline.

### 6.1 Tables

| Table | Key fields |
|---|---|
| `patient_baselines` | `patientId` (unique), `heightCm`, `weightKg`, `bloodGroup`, `medicalHistory`, `familyHistory`, `lifestyle`, `diet`, `allergies`, `prakriti` |
| `treatments` | `patientId`, `doctorId`, `title`, `startDate`, `endDate`, `status` (`ACTIVE`, `COMPLETED`) |
| `visits` | `visitCode` (`YYYY-MM-NNNN`, unique), `patientId`, `doctorId`, `treatmentId` (nullable), `visitDate`, `complaints`, `findings`, `diagnosis`, `notes`; vitals (`weightKg`, `bpSystolic`, `bpDiastolic`, `pulse`, `temperature`); Ayurvedic assessment (`vikriti`, `doshaVata`, `doshaPitta`, `doshaKapha`, `nadiPariksha`) |
| `therapy_sessions` | `treatmentId`, `visitId` (nullable), `therapyType`, `sessionDate`, `durationMinutes`, `notes` |
| `prescriptions` | `visitId`, `notes` |
| `prescription_items` | `prescriptionId`, `medicineName`, `dosage`, `timing` (array: `MORNING`, `NOON`, `NIGHT`), `foodRelation` (`BEFORE_FOOD`, `AFTER_FOOD`), `anupana`, `durationDays`, `instructions`, `sortOrder` |
| `attachments` | `patientId`, `visitId` (nullable), `category` (`LAB_REPORT`, `SCAN`, `PHOTO`, `LEGACY_RECORD`, `OTHER`), `fileName`, `mimeType`, `sizeBytes` |
| `attachment_files` | `attachmentId` (unique), `content` (`bytea`). This is a separate table so that lists never load the file contents. |

### 6.2 Fixed lists (enums in `packages/shared`)

| List | Values |
|---|---|
| **Prakriti / Vikriti** | Vata, Pitta, Kapha, Vata-Pitta, Pitta-Kapha, Vata-Kapha, Sama (Tridosha) |
| **Dosha level** (each of Vata, Pitta, Kapha) | Normal, Increased, Decreased |
| **Therapy type** | Abhyanga, Shirodhara, Swedana, Vamana, Virechana, Basti, Nasya, Raktamokshana, Pizhichil, Njavarakizhi, Udvartana, Kati Basti, Other |
| **Timing** | Morning, Noon, Night |
| **Food relation** | Before food, After food |

### 6.3 Endpoints

All endpoints are for **Admin and Doctor** unless stated otherwise.

| Method & path | Purpose |
|---|---|
| `GET` / `PUT /api/v1/patients/:id/baseline` | Read / create-or-update the baseline |
| `GET /api/v1/patients/:id/treatments` | List treatments |
| `POST /api/v1/patients/:id/treatments` | Start a treatment. If the patient already has an active one → 409 `ACTIVE_TREATMENT_EXISTS`. |
| `PATCH /api/v1/treatments/:id` | Edit it, or mark it `COMPLETED` (sets `endDate`) |
| `POST /api/v1/patients/:id/visits` | Record a visit (generates `visitCode`). A prescription with its items can be included in the same request. |
| `GET /api/v1/visits/:id` | Visit with its prescription and attachments |
| `PATCH /api/v1/visits/:id` | Edit a visit |
| `DELETE /api/v1/visits/:id` | Soft delete |
| `POST /api/v1/visits/:id/prescription` | Add a prescription to a visit |
| `GET /api/v1/prescriptions/:id` | Prescription + patient + doctor details (also used for printing) |
| `PUT /api/v1/prescriptions/:id` | Replace the prescription items. The old items are soft-deleted, and the audit log keeps before and after. |
| `DELETE /api/v1/prescriptions/:id` | Soft delete |
| `POST /api/v1/treatments/:id/therapy-sessions` | Add a therapy session |
| `PATCH` / `DELETE /api/v1/therapy-sessions/:id` | Edit / soft delete |
| `POST /api/v1/patients/:id/attachments` | Upload (multipart: `file`, `category`, optional `visitId`) |
| `GET /api/v1/attachments/:id/download` | Download the file (writes a `VIEW` audit-log entry) |
| `DELETE /api/v1/attachments/:id` | Soft delete |
| `GET /api/v1/patients/:id/timeline` | Visits, prescriptions, therapy sessions, attachments and treatment start / complete events, newest first; paginated. The active treatment is returned separately at the top. |

### 6.4 Rules

- **Edit history:** every `UPDATE` and `DELETE` writes before / after values into `audit_logs.changes`, so the original can always be seen.
- **Attachments**
  - The real file type is checked from the file's contents (`file-type`), not from its name.
  - Only PDF, JPG and PNG are accepted; any other type → 400.
  - Larger than 10 MB → 413.
  - The upload is held in memory (`multer` memory storage) and saved to `attachment_files`.
  - All file access goes through `lib/storage.ts`, so the storage can later be swapped for S3.
- **One active treatment per patient** (A-3):
  - The current one must be completed before a new one can start.
  - This is enforced by a partial unique index on `treatments(patientId) WHERE status = 'ACTIVE' AND deletedAt IS NULL` (hand-written SQL migration). Even two requests at the same moment cannot create two active treatments.
- **Active patient** = a patient with an `ACTIVE` treatment.

### 6.5 Tests

1. Doctor records a visit with a prescription of 2 items, and it appears in the timeline with a `visitCode`.
2. Staff gets 403 on visits, prescriptions, the timeline and attachments.
3. Editing a prescription → the new items are shown, and the audit log has the old items.
4. Deleting a prescription → it is gone from the timeline but still in the audit log.
5. Upload a PDF, then download it, and the bytes are identical. A `.exe` renamed to `.pdf` is rejected. An 11 MB file → 413.
6. Completing a treatment → the patient is no longer counted as active.
7. Starting a second treatment while one is active → 409 `ACTIVE_TREATMENT_EXISTS`. After the first is completed, a new one can be started.

---

## 7. Phase 4 — Appointments

**Goal:** doctor schedules, holidays, whole-day doctor leave, available-slot calculation, booking without double-booking, and appointment statuses.

### 7.1 Tables

| Table | Key fields |
|---|---|
| `doctor_schedules` | `doctorId`, `weekday` (1 = Mon … 6 = Sat), `startTime`, `endTime`, `slotMinutes` (30). Each doctor has 2 rows per day (morning and evening). |
| `holidays` | `date` (unique), `name` |
| `doctor_leaves` | `doctorId`, `date`, `reason`. Unique on (`doctorId`, `date`) |
| `appointments` | `doctorId`, `patientId` (nullable), `callerName`, `callerPhone`, `slotStart` (UTC), `slotEnd`, `status`, `reason`, `needsReschedule`, `cancelReason` |

- Partial unique index: `(doctorId, slotStart) WHERE status <> 'CANCELLED' AND deletedAt IS NULL`. This is a hand-written SQL migration.
- Creating a doctor user (Phase 1) automatically creates the default schedule: Mon–Sat, 10:00–14:00 and 17:00–20:00.
- The seed adds the Indian national and gazetted holidays for the current year.

### 7.2 Endpoints

| Method & path | Who | Purpose |
|---|---|---|
| `GET /api/v1/doctors/:id/schedule` | Logged in (staff side) | Weekly schedule |
| `PUT /api/v1/doctors/:id/schedule` | Admin | Replace the weekly schedule |
| `GET /api/v1/holidays?year=` | Logged in | List holidays |
| `POST /api/v1/holidays` | Admin | Add a holiday |
| `DELETE /api/v1/holidays/:id` | Admin | Remove a holiday |
| `GET /api/v1/doctors/:id/leaves` | Admin, Doctor (own), Staff | List leave |
| `POST /api/v1/doctors/:id/leaves` | Admin, Doctor (own) | Add whole-day leave. Existing bookings that day get `needsReschedule = true` and are returned in the response. |
| `DELETE /api/v1/leaves/:id` | Admin, Doctor (own) | Remove leave |
| `GET /api/v1/doctors/:id/slots?date=` | Admin, Staff, Doctor | Each slot of the day: `AVAILABLE`, `BOOKED` or `BLOCKED` (holiday, leave or past) |
| `POST /api/v1/appointments` | Admin, Staff | Book: `doctorId`, `slotStart`, and either `patientId` or `callerName` + `callerPhone`, plus `reason` |
| `GET /api/v1/appointments` | Admin, Staff (all), Doctor (own only) | Filter by `date`, `doctorId`, `status`, `needsReschedule`; paginated |
| `PATCH /api/v1/appointments/:id/reschedule` | Admin, Staff | Move to a new slot |
| `PATCH /api/v1/appointments/:id/status` | Admin, Staff, Doctor (own) | Change the status |
| `PATCH /api/v1/appointments/:id/link-patient` | Admin, Staff | Link a caller booking to a registered patient |

### 7.3 Rules

**A booking is valid only if the slot:**
- matches the doctor's schedule exactly (on a 30-minute boundary, within a session)
- is not on a Sunday, a holiday or one of the doctor's leave days
- is not in the past
- is within the **booking window** (default 60 days ahead)

**Status changes allowed**

| From | To |
|---|---|
| `BOOKED` | `ARRIVED`, `CANCELLED`, `NO_SHOW` |
| `ARRIVED` | `COMPLETED`, `CANCELLED` |
| `COMPLETED`, `CANCELLED`, `NO_SHOW` | — (final) |

**Other rules**
- Cancelling frees the slot.
- **Double-booking:** if two bookings for the same slot happen at once, the database unique index guarantees only one succeeds. The other gets 409 `SLOT_TAKEN`.
- **Times:** all slot calculations use the `Asia/Kolkata` timezone; values are stored in UTC.

### 7.4 Tests

1. The slots for a normal Monday are 14 slots, all `AVAILABLE` (10:00–14:00 = 8, 17:00–20:00 = 6).
2. Staff books a slot, and that slot becomes `BOOKED`.
3. Booking the same slot again → 409 `SLOT_TAKEN`.
4. **Two bookings for the same slot at the same moment** → exactly one succeeds.
5. Booking on a Sunday, a holiday, a leave day, an off-schedule time (10:15) or a past time → 400.
6. Adding leave on a day with bookings → those bookings get `needsReschedule = true`.
7. Cancel → the slot is free again. An invalid status change (`COMPLETED` → `BOOKED`) → 400.
8. A doctor sees only their own appointments.
9. A caller booking (name + phone) is later linked to a patient.

---

## 8. Phase 5 — Dashboards

**Goal:** summary figures for Admin and Doctor.

### 8.1 Endpoints

| Method & path | Who | Returns |
|---|---|---|
| `GET /api/v1/dashboard/admin` | Admin | The figures in the Admin table below |
| `GET /api/v1/dashboard/doctor` | Doctor | The figures in the Doctor table below |

**Admin dashboard**

| Figure | Definition |
|---|---|
| `activePatients` | Patients with an `ACTIVE` treatment |
| `doctors` | Count of active doctors, plus a list of name and specialization |
| `oldPatients` | Registered before 1 January of the current year (IST), by the year in the patient ID (for imported patients, `createdAt` is the import date) |
| `newPatients` | Registered in the current year, by the year in the patient ID |
| `appointments.today` / `.thisMonth` / `.thisYear` | Appointment counts, **excluding cancelled ones** |
| `appointments.todayByStatus` | Today's appointments broken down by status |

**Doctor dashboard**

| Figure | Definition |
|---|---|
| `todayAppointments` | List of the doctor's appointments today (time, patient or caller, status) |
| `activePatients` | Count + list of patients whose active treatment belongs to this doctor |
| `upcomingLeave` | The doctor's next leave days |

### 8.2 Rules

- All date ranges are calculated in IST.
- Indexes exist on `appointments(slotStart)`, `patients(createdAt)` and `treatments(status)`.

### 8.3 Tests

1. With known seeded data, each figure on the Admin dashboard matches the expected value.
2. The Doctor dashboard shows only that doctor's appointments.
3. Staff gets 403 on both dashboards.

**Then: MVP backend review.** The full Playwright API suite passes, followed by your end-to-end review in the browser.

---

## 9. MVP Frontend (outline; detailed after the backend is complete)

| Phase | Scope |
|---|---|
| F1 | App shell: React + Vite + Tailwind + shadcn/ui, Better Auth client, login, forced password change, role-based layout and menus |
| F2 | Admin: users, doctor profiles, holidays, schedules, audit log viewer, sessions |
| F3 | Patients: register, search, details, patient login creation, import |
| F4 | Clinical: baseline, visits, prescriptions (with print layout), therapies, attachments, timeline |
| F5 | Appointments: slot picker, booking, today's list, status changes, leave, reschedule list |
| F6 | Dashboards: Admin and Doctor (charts with Recharts) |
| F7 | Playwright browser tests for the MVP acceptance checklist (project-scope §13.3) |

## 10. Release 2 (outline)

| Phase | Scope |
|---|---|
| R1 | Patient portal API + UI: own prescriptions (read-only), PDF download |
| R2 | Ratings: one per completed treatment, flagging of 1–2 star ratings, Admin hides comments |
| R3 | Public website: Home (average rating, comments), About (doctors), Contact + enquiries inbox |
| R4 | Email: verification, self-service forgot-password (Amazon SES) |
| R5 | Manual backup download for Admin |

### 10.1 R1: Patient portal

| Method & path | Who | Notes |
|---|---|---|
| `GET /api/v1/portal/prescriptions` | Patient | Own prescriptions, newest visit first (paginated) |
| `GET /api/v1/portal/prescriptions/:id` | Patient | One own prescription, with the same content as the printed page |
| `GET /api/v1/portal/prescriptions/:id/pdf` | Patient | The same prescription as a PDF (`pdfkit`) |

- Another patient's prescription returns 404, the same as one that doesn't exist.
- Opening or downloading a prescription writes a `VIEW` entry to the audit log.
- Screens: the patient's Home page (`/dashboard`) lists the prescriptions; `/my-prescriptions/:id` shows one, with Print and Download PDF.

### 10.2 R2: Ratings

| Method & path | Who | Notes |
|---|---|---|
| `GET /api/v1/portal/treatments` | Patient | Own completed treatments with their rating. No title, only the doctor and dates |
| `POST /api/v1/portal/treatments/:id/rating` | Patient | `{ stars, comment? }`. A second rating → 409 `ALREADY_RATED` |
| `GET /api/v1/ratings?show=all\|review` | Admin | All ratings, newest first, with the average and the number to review |
| `PATCH /api/v1/ratings/:id` | Admin | `{ isCommentHidden? }`. Any change also marks the rating as reviewed |

- One rating per completed treatment (a unique index on `ratings.treatmentId`). Patients can't change it.
- 1–2 stars count as flagged until an admin reviews them. The Admin dashboard shows how many are waiting.
- Admins can hide only the comment. The stars always count towards the average.

### 10.3 R3: Public website

| Method & path | Who | Notes |
|---|---|---|
| `GET /api/v1/website` | Public | Active doctors, average rating, and the 6 latest visible comments without the patient's name |
| `POST /api/v1/website/enquiries` | Public | `{ name, phone, email, message }`, with a phone number or an email. At most 5 per hour per address (`express-rate-limit`) → 429 |
| `GET /api/v1/enquiries?show=all\|unread` | Admin | The inbox, newest first |
| `PATCH /api/v1/enquiries/:id` | Admin | `{ isRead }` |

- Public pages: `/`, `/about`, `/contact`. The logged-in home page moved from `/` to `/dashboard`.
- The hospital's texts, address and phone number are **placeholders** in `apps/web/src/lib/hospital.ts`. Replace them before going live.

---

## 11. Assumptions & Decisions


| # | Status | Decision |
|---|---|---|
| A-1 | ✅ Confirmed | Admin creates only **Doctor and Staff** users. Admin users are not created through the app; there is only the seeded admin. | 
| A-2 | ✅ Confirmed | **Any doctor** can edit any visit or prescription (small hospital); the audit log records who changed what. |
| A-3 | ✅ Confirmed | A patient can have **only one active treatment at a time** (see §6.4). |
| A-4 | ✅ Confirmed | Appointments can be booked up to **60 days** ahead. |
| A-5 | ✅ Confirmed | Dashboard appointment counts **exclude cancelled** appointments. |
| A-6 | ✅ Confirmed | The **legacy import file is CSV** (UTF-8, dates as DD-MM-YYYY). Patient ID, name, gender and phone are required. |
| A-7 | ✅ Confirmed | Staff see only **basic patient details** (name, code, contact details); clinical data is hidden from them. Staff **can book, reschedule and cancel appointments**.. |
