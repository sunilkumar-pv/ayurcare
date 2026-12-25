# Pending Implementation

As of 2026-12-25, checked against `project-scope.md`, `implementation_details.md` and the code.

**Already built:** MVP phases 0–5, and Release 2 R1 (patient portal), R2 (ratings) and R3 (public website).

## 1. Features left in Release 2

- [ ] **R4: Email** (Amazon SES)
  - email verification
  - self-service "forgot password" link
- [ ] **R5: Manual backup:** a "Download backup" button for Admin

## 2. Gap against the permissions matrix

- [ ] **Staff can't print prescriptions.** Scope §3.1 allows it, but the API allows only Admin and Doctor. §3.2 also hides clinical data from Staff, so **decide which rule applies** first.

## 3. Needed before go-live

- [ ] **First production admin:** the seed refuses to run in production and the app can't create admins, so there is no way to create one yet.
- [ ] **Hosting:** Dockerfile, Caddy (HTTPS), a server and managed PostgreSQL in an India region.
- [ ] **Daily automatic backups:** set up with the managed database, and test a restore.
- [ ] **Website content:** replace the placeholder text and contact details in `apps/web/src/lib/hospital.ts`.
- [ ] **Holidays:** 2026 and 2027 are loaded. Add 2028 onwards each year, plus any local hospital holidays.
- [ ] **Paper records:** import active patients (CSV), then attach their scanned records.

## 4. Testing and quality

- [ ] **API tests** for patients, clinical records, appointments, dashboards, portal, ratings and website. Only auth, users, doctors, roles and audit have tests now.
- [ ] **Browser tests** for the MVP acceptance checklist (phase F7).
- [ ] **Choose the test runner:** the docs say Playwright, but the tests use `bun:test`.
- [ ] **CI:** GitHub Actions for lint, tests and build.
- [ ] **Your MVP review:** the acceptance checklist (scope §13.3) is still unticked.

## 5. Later releases (deferred in scope §14)

- Pharmacy stock
- Billing and payments
- Multiple branches
- Login with mobile number
- SMS / WhatsApp reminders
- Other languages

Doctor photo upload is also not built (a default picture is shown). It isn't in the scope.

## Suggested order

1. Decide the Staff printing rule
2. R4 Email
3. R5 Backup
4. Tests and CI
5. Go-live items
