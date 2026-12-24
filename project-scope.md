# AyurCare — Hospital Management System

## Project Scope

| | |
|---|---|
| **Version** | 1.3 |
| **Last updated** | 2026-12-19 |
| **Status** | Requirements, MVP, tech stack and implementation plan agreed. Related: [Tech-Stack.md](Tech-Stack.md) · [implementation_details.md](implementation_details.md) |

---

## 1. Problem

The hospital keeps all patient records by hand in a record book.

- **First visit:** the doctor screens the patient and records history, biological details (height, weight, etc.), basic personal details and the patient's problems, then writes a quick note and starts treatment.
- **Follow-up visits:** the doctor searches the book for the patient's history and current treatment, then writes the new visit's notes by hand.
- Each patient has a unique ID of the form `YYYY-MM-NNNN` (for example `2026-12-0010`), given out serially in order of arrival. Visit records follow the same pattern.
- The front desk takes appointments by phone and tells each doctor the day's schedule verbally.
- The pharmacy keeps track of stock arrivals and next orders by hand.

Finding history, keeping records up to date and tracking appointments by hand is slow and error-prone.

## 2. Solution

A responsive web application that replaces the record book. A doctor can find a patient (by ID, name, email or phone number) and see their full history on one screen: personal details, medical history, current treatment and a timeline of past visits and prescriptions. Access is controlled by role.

---

## 3. Roles & Permissions

Roles are an enum: `ADMIN`, `DOCTOR`, `STAFF`, `PATIENT`. Each user has exactly **one** role. **Only Admin creates Doctor and Staff accounts.** Admin and Staff create patient logins.

### 3.1 Permissions matrix

| Action | Admin | Doctor | Staff | Patient |
|---|:-:|:-:|:-:|:-:|
| Create / edit / deactivate Doctor & Staff users (no new Admin users; only the seeded admin) | ✅ | ❌ | ❌ | ❌ |
| Register a new patient (patient record + login) | ✅ | ❌ | ✅ | ❌ |
| Edit patient master details | ✅ | ❌ | ❌ | ❌ |
| Soft-delete a patient | ✅ | ❌ | ❌ | ❌ |
| Search patients (ID / name / email / phone) | ✅ | ✅ | ✅ | ❌ |
| View basic patient details (name, code, contact) | ✅ | ✅ | ✅ | ❌ |
| View full patient record and timeline | ✅ | ✅ | ❌ | ❌ |
| Add / edit / soft-delete examinations and prescriptions | ✅ | ✅ | ❌ | ❌ |
| Upload attachments (lab reports, scans, photos) | ✅ | ✅ | ❌ | ❌ |
| Print prescription / export PDF | ✅ | ✅ | ✅ | ✅ (own) |
| Book, reschedule or cancel appointments | ✅ | ❌ | ✅ | ❌ |
| Update appointment status | ✅ | ✅ | ✅ | ❌ |
| Manage doctor schedules and hospital holidays | ✅ | ❌ | ❌ | ❌ |
| Start / complete a treatment | ✅ | ✅ | ❌ | ❌ |
| Mark own leave (whole day) | ✅ | ✅ | ❌ | ❌ |
| Edit doctor profiles (bio) | ✅ | ❌ | ❌ | ❌ |
| View own prescriptions (read-only) | — | — | — | ✅ |
| Rate a completed visit / treatment | ❌ | ❌ | ❌ | ✅ |
| Review ratings / hide comments | ✅ | ❌ | ❌ | ❌ |
| Read Contact-form enquiries | ✅ | ❌ | ❌ | ❌ |
| Hospital-wide dashboard | ✅ | ❌ | ❌ | ❌ |
| Own dashboard (own patients and appointments) | — | ✅ | ❌ | ❌ |
| Reset another user's password | ✅ | ❌ | ❌ | ❌ |

### 3.2 Rules

- A patient **can see only their prescriptions**, not examination notes, internal history or attachments.
- Doctors can soft-delete **prescriptions and examination records** but **not patients**.
- **Any doctor** can edit any visit or prescription. The audit log records who changed what.
- **Staff** see only basic patient details (name, code, contact). Clinical data is hidden from them. Staff **can book, reschedule and cancel appointments**.
- The seeded Admin account (`isSystem = true`) **can never be deleted or deactivated**.
- Admin can **deactivate** a user (`banned = true` in Better Auth) or **soft-delete** them. A deleted user is hidden and can't log in, but the row is kept, and the email can be used again.

---

## 4. Users & Authentication

### 4.1 Seed users

A seed script creates these default users:

| Login email | Role | Password |
|---|---|---|
| `admin@ayurcare.local` | ADMIN (`isSystem = true`) | `123456` |
| `doctor@ayurcare.local` | DOCTOR | `123456` |
| `staff@ayurcare.local` | STAFF | `123456` |
| `patient@ayurcare.local` | PATIENT | `123456` |

- Seeded users have `mustChangePassword = false`: they are for development only and may keep the default password.
- Users created later by Admin or Staff also get the default password `123456`, but must change it at first login.

### 4.2 Login

- Users log in with **email and password** only.
- *Future:* login with email or mobile number plus password.
- **Forgot password:** both options are supported:
  - a self-service reset link sent by email
  - a reset done by Admin (the user must then change the password at next login)
- **Password policy** for anything other than the default: at least 8 characters, mixing letters and numbers.

### 4.3 User flags (kept simple; field names as in Better Auth)

| Field | Purpose |
|---|---|
| `banned` | Deactivated by Admin (`banned = true`); a deactivated user cannot log in |
| `emailVerified` | Email confirmed |
| `mustChangePassword` | Forces a password change at next login |
| `isSystem` | Protects the seeded admin from deletion or deactivation |

---

## 5. Patient Records

### 5.1 Patient ID

- Format: **`YYYY-MM-NNNN`**, made of the registration year, the month and an incremental serial number (for example `2026-12-0010`).
- Generated by the system, unique, never reused and never changed.
- The serial is 4-digit zero-padded.
- **The serial restarts at `0001` each month.**
  - Example: December 2026 runs `2026-12-0001` … `2026-12-0157`, then January starts at `2027-01-0001`.
  - Why: the year-month prefix already makes each ID unique, which matches how the record book works today. The number also tells staff how many patients registered that month.
  - Capacity: 9,999 registrations a month, far more than a single hospital needs.
- Visit / record numbers follow the same `YYYY-MM-NNNN` pattern, with their own separate counter that also restarts monthly.
- Two people registering at the same moment can never get the same number: the counter is updated in a single database transaction.

### 5.2 Patient master data (entered by Admin / Staff)

- Name, date of birth / age, gender, phone, email, address
- Emergency contact
- Consent to store health data (date and who recorded it); see §10
- Optional patient login

### 5.3 Clinical record (entered by Doctor)

**Baseline (first visit):**
- Height, weight, BMI, vitals (BP, pulse, etc.)
- Chief complaints and history (medical, family, lifestyle, diet)
- **Ayurvedic assessment:**
  - *Prakriti*, the constitution
  - *Vikriti*, the current imbalance
  - dosha assessment (Vata / Pitta / Kapha)
  - *Nadi Pariksha*, the pulse examination findings

**Each visit (examination):**
- Date, doctor, complaints, findings, diagnosis, notes
- Updated vitals and Ayurvedic assessment where relevant
- **Therapy sessions** (for example Panchakarma, which can run over several days)
- **Prescription**: structured line items, each with:
  - medicine
  - dosage
  - timing (morning / noon / night)
  - before or after food
  - *anupana* (the vehicle the medicine is taken with)
  - duration
  - instructions
- **Attachments**: lab reports, scans and photos
  - PDF, JPG and PNG only, max **10 MB** each
  - stored in the database, so they are included in backups

### 5.4 Timeline

- The patient page shows every visit in **reverse chronological order**: examinations, prescriptions, therapies and attachments.
- The current or active treatment is shown at the top.
- Prescriptions can be **printed or exported as PDF**.

### 5.5 Treatment status

- A patient is **Active** while a treatment is in progress.
- A patient can have **only one active treatment at a time**. It must be completed before a new one starts.
- The doctor marks a treatment **Completed**.
- Completing a treatment enables the patient to leave a rating (see §7).

---

## 6. Appointments

### 6.1 Doctor working hours

- Each doctor has their **own** schedule. It starts with the defaults below when the doctor's account is created.
- Admin can change any doctor's schedule.

**Defaults:**

| | |
|---|---|
| **Days** | Monday to Saturday |
| **Morning session** | 10:00 – 14:00 |
| **Evening session** | 17:00 – 20:00 |
| **Closed** | Sunday |
| **Slot length** | 30 minutes |

### 6.2 Blocked days

- **Hospital holidays:**
  - Admin maintains a holiday list seeded with the standard Indian calendar holidays.
  - Admin can add or remove days.
  - No appointments can be booked on holidays.
- **Doctor leave:**
  - A doctor (or Admin) can mark leave for **whole days only**.
  - That doctor's slots are blocked.
  - Any existing bookings on those slots are flagged so Staff can reschedule them.

### 6.3 Booking

- Appointments are booked by Staff or Admin, usually taken over the phone.
- Each appointment is with a **specific doctor**, for one **30-minute slot**.
- Appointments can be booked up to **60 days** ahead; never in the past.
- **One booking per doctor per slot.** The system prevents double-booking, including two staff members booking the same slot at the same moment.
- Callers who are not registered yet can be booked with **name and phone number only**, then linked to a patient record when they arrive.

### 6.4 Statuses

| From | Can change to |
|---|---|
| `BOOKED` | `ARRIVED`, `CANCELLED`, `NO_SHOW` |
| `ARRIVED` | `COMPLETED`, `CANCELLED` |
| `COMPLETED`, `CANCELLED`, `NO_SHOW` | Final — no further change |

Cancelling frees the slot for another booking.

### 6.5 Doctor notification

- Staff tell doctors about the day's appointments verbally, as they do today.
- Doctors can also see **today's appointments** on their dashboard.
- *Future:* SMS / WhatsApp reminders.

---

## 7. Ratings & Comments

- A patient can rate **once per completed visit / treatment**, on a scale of 1–5 stars, with an optional comment.
- Ratings are **posted immediately**, with no approval needed.
- **Negative ratings (1–2 stars) and their comments are flagged for Admin review.**
- Admin can **hide only the comment**. The star rating always stays and always counts towards the average. Hiding is a soft action, kept for audit.
- The Home page shows:
  - the **average rating**
  - recent visible comments

---

## 8. Dashboards

### 8.1 Admin dashboard (hospital-wide)

- Number of **active patients** (treatment in progress)
- Number of **doctors** working, with their **specialization** details
- **Old patients**: registered before the current year
- **New patients**: registered in the current year
- Appointments **today**
- Appointments **this month**
- Appointments **this year**
- Appointment counts **exclude cancelled** appointments.
- Flagged (negative) ratings awaiting review (Release 2)

### 8.2 Doctor dashboard

- The doctor's **appointments today**, with their status
- The doctor's active patients
- Quick patient search

---

## 9. Public Website (English only)

| Page | Content |
|---|---|
| **Home** | Hospital intro, average patient rating, recent comments, doctors |
| **About** | Hospital information and doctor profiles (qualification, specialization, short bio, all added by Admin) |
| **Contact** | Address, timings and an enquiry form; submissions go to an Admin inbox in the app |

After login, menus and pages are shown according to the user's role.

---

## 10. Compliance, Audit & Data Safety

- **DPDP Act 2023 (India):**
  - Record the patient's consent to store health data.
  - Patient data is visible only to authorised roles.
- **Soft deletion everywhere:**
  - Records are never physically removed.
  - Every table has `deletedAt` / `deletedBy`.
- **Audit columns** on every table: `createdAt`, `createdBy`, `updatedAt`, `updatedBy`.
- **Audit log:** records who **viewed or changed** a patient's record, and when.
- **Backups:**
  - An automatic daily database backup by the managed PostgreSQL service (see Tech-Stack.md §8). Attachments are stored in the database, so they are included.
  - Admin also gets a manual "Download backup" option (Release 2).

---

## 11. Migrating Existing Paper Records

1. Register only **current, active patients** in the new system, with their **existing IDs kept exactly as they are**, their basic details and a summary of their current treatment.
2. **Scan their paper records as PDF** and attach them to the patient record.
3. Register older, inactive patients **when they next visit**, reusing their old ID.
4. New IDs **continue from the highest imported serial** so there are no clashes.
5. The **import file format** (JSON, CSV or Excel) is still to be decided (see §15, O-3).

---

## 12. Data Model (initial outline)

Every table includes:
- `id`
- `branchId` (nullable; reserved for future branch support)
- the audit columns from §10
- the soft-delete columns from §10

| Entity | Key fields |
|---|---|
| `user` | email, phone, role, banned, emailVerified, mustChangePassword, isSystem (password hash is in Better Auth's `account` table) |
| `doctor_profiles` | userId, qualification, specialization, bio |
| `patients` | patientCode (`YYYY-MM-NNNN`), userId (optional), personal details, contact details, consent |
| `id_sequences` | type (patient / visit), year, month, lastSerial |
| `visits` | visitCode, patientId, doctorId, date, complaints, findings, diagnosis, Ayurvedic assessment, vitals |
| `treatments` | patientId, doctorId, startDate, endDate, status (ACTIVE / COMPLETED); only one ACTIVE per patient |
| `therapy_sessions` | visitId / treatmentId, therapy, date, notes |
| `prescriptions` | visitId, notes |
| `prescription_items` | prescriptionId, medicine, dosage, timing, beforeAfterFood, anupana, duration, instructions |
| `attachments` | patientId, visitId, category, fileName, mimeType, sizeBytes |
| `attachment_files` | attachmentId, content (the file itself, stored in PostgreSQL) |
| `doctor_schedules` | doctorId, weekday, sessionStart, sessionEnd, slotMinutes |
| `holidays` | date, name |
| `doctor_leaves` | doctorId, date (whole day), reason |
| `appointments` | doctorId, patientId (nullable), callerName, callerPhone, slotStart, status, needsReschedule; unique on (doctorId, slotStart) among non-cancelled bookings |
| `ratings` | patientId, treatmentId / visitId, stars, comment, isFlagged, isCommentHidden |
| `enquiries` | name, email, phone, message, isRead |
| `audit_logs` | userId, action (LOGIN / LOGOUT / VIEW / CREATE / UPDATE / DELETE), entity, entityId, changes (before / after), timestamp |
| `session`, `account`, `verification` | Managed by **Better Auth**: database sessions (no JWT), hashed passwords and one-time tokens. See [Tech-Stack.md §3](Tech-Stack.md) |

---

## 13. MVP (Minimum Viable Product)

### 13.1 MVP goal

> **Replace the paper record book and the phone appointment diary for the hospital's internal team (Admin, Doctor, Staff).**

The MVP is successful when the hospital can stop writing in the record book. Patient-facing and public features come in Release 2, once the core works reliably.

### 13.2 In the MVP

| # | Module | What's included |
|---|---|---|
| M1 | **Login & users** | Email + password login; the 4 roles; seed users; Admin creates and deactivates users; forced password change on first login; password reset by Admin |
| M2 | **Patients** | Register patient (Admin / Staff); automatic `YYYY-MM-NNNN` ID; search by ID / name / phone / email; consent checkbox; Admin edits / soft-deletes |
| M3 | **Clinical record** | Baseline + Ayurvedic assessment; visits; structured prescriptions; therapy sessions; attachments; treatment status (Active / Completed); timeline; print prescription |
| M4 | **Appointments** | Doctor working hours; 30-minute slots; no double-booking; holiday list; doctor whole-day leave; booking for walk-in callers (name + phone); the 5 statuses |
| M5 | **Dashboards** | Admin: patient, doctor and appointment counts. Doctor: today's appointments and active patients |
| M6 | **Audit & safety** | Soft delete; audit columns; audit log of who viewed or changed each patient record; daily automatic backup |
| M7 | **Migration** | Import active patients with their existing IDs; attach scanned paper records |

### 13.3 MVP acceptance checklist

The MVP is done when all of the following can be completed in the app, without paper:

- [ ] Staff registers a new patient and gets a correct `YYYY-MM-NNNN` ID.
- [ ] Staff books a 30-minute slot for a doctor, and cannot double-book it or book it on a holiday or a doctor's leave day.
- [ ] The doctor sees today's appointments on the dashboard.
- [ ] The doctor finds a patient by name or phone and sees the full timeline.
- [ ] The doctor records a visit with an Ayurvedic assessment and a prescription, and prints the prescription.
- [ ] The doctor edits or deletes a prescription, and the original is still kept for audit.
- [ ] Admin sees the dashboard counts for today, this month and this year.
- [ ] Admin can see who viewed or changed a patient's record.
- [ ] Existing active patients are migrated with their old IDs.

### 13.4 Release 2 (after the MVP is stable)

| Module | What's included |
|---|---|
| **Patient portal** | Patient login (created by Admin / Staff); read-only view of own prescriptions; PDF download |
| **Ratings** | Rating per completed treatment; negative ratings flagged; Admin hides comments |
| **Public website** | Home (average rating, comments), About (doctor profiles), Contact (enquiry form → Admin inbox) |
| **Email features** | Email verification; self-service "forgot password" by email |
| **Manual backup** | Admin "Download backup" button |

### 13.5 Later releases

These are the items deferred in §14.

---

## 14. Deferred (out of scope for now)

- **Pharmacy:**
  - stock in and out
  - batch numbers and expiry dates
  - low-stock alerts
  - linking stock to prescriptions
- **Billing**: consultation fees and payments
- **Branches**: only the `branchId` column is kept for now
- **Other login methods**: login with mobile number and password
- **Reminders**: SMS / WhatsApp
- **Other languages**: anything beyond English

---

## 15. Open Items

| # | Item |
|---|---|
| O-3 | **Legacy import file format** (JSON, CSV or Excel). Needed before the last step of backend Phase 2. |

### Decided

| Item | Decision |
|---|---|
| Tech stack & hosting (was O-1) | Express.js + React + PostgreSQL, hosted in an India region. See [Tech-Stack.md](Tech-Stack.md) |
| Implementation approach (was O-2) | Backend first, phase by phase with a review after each, then frontend. See [implementation_details.md](implementation_details.md) |
| Admin users | Only the seeded admin; Admin creates Doctor and Staff users only |
| Editing clinical records | Any doctor can edit any visit or prescription; changes are audited |
| Active treatment | One active treatment per patient at a time |
| Booking window | Up to 60 days ahead |
| Dashboard counts | Cancelled appointments are excluded |
| Staff access | Basic patient details only; can book, reschedule and cancel appointments |
| Attachments | PDF / JPG / PNG, max 10 MB, stored in PostgreSQL |
| Login | Email + password only; new users get default password `123456` and must change it |
| Patient ID serial | Restarts at `0001` every month (see §5.1) |
| Doctor leave | Whole days only |
| Rating moderation | Admin can hide **comments** only; star ratings always count |
