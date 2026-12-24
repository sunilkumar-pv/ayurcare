-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('BOOKED', 'ARRIVED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateTable
CREATE TABLE "doctor_schedules" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "doctorId" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "slotMinutes" INTEGER NOT NULL DEFAULT 30,
    "branchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" UUID,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" UUID,

    CONSTRAINT "doctor_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holidays" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "branchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" UUID,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" UUID,

    CONSTRAINT "holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctor_leaves" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "doctorId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "reason" TEXT,
    "branchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" UUID,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" UUID,

    CONSTRAINT "doctor_leaves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "doctorId" UUID NOT NULL,
    "patientId" UUID,
    "callerName" TEXT,
    "callerPhone" TEXT,
    "slotStart" TIMESTAMP(3) NOT NULL,
    "slotEnd" TIMESTAMP(3) NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'BOOKED',
    "reason" TEXT,
    "needsReschedule" BOOLEAN NOT NULL DEFAULT false,
    "cancelReason" TEXT,
    "branchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" UUID,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" UUID,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "doctor_schedules_doctorId_idx" ON "doctor_schedules"("doctorId");

-- CreateIndex
CREATE UNIQUE INDEX "holidays_date_key" ON "holidays"("date") WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "doctor_leaves_doctorId_date_key" ON "doctor_leaves"("doctorId", "date") WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE INDEX "appointments_slotStart_idx" ON "appointments"("slotStart");

-- CreateIndex
CREATE INDEX "appointments_patientId_idx" ON "appointments"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_one_per_slot" ON "appointments"("doctorId", "slotStart") WHERE ((status <> 'CANCELLED'::"AppointmentStatus") AND ("deletedAt" IS NULL));

-- AddForeignKey
ALTER TABLE "doctor_schedules" ADD CONSTRAINT "doctor_schedules_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_leaves" ADD CONSTRAINT "doctor_leaves_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Default hours for the doctors who already exist: Monday to Saturday, 10:00-14:00 and 17:00-20:00.
-- New doctors get theirs from the API (lib/calendar.ts).
INSERT INTO "doctor_schedules" ("doctorId", "weekday", "startTime", "endTime", "updatedAt")
SELECT u.id, weekday, hours.start_time, hours.end_time, CURRENT_TIMESTAMP
FROM "user" u
CROSS JOIN generate_series(1, 6) AS weekday
CROSS JOIN (VALUES ('10:00', '14:00'), ('17:00', '20:00')) AS hours (start_time, end_time)
WHERE u.role = 'doctor' AND u."deletedAt" IS NULL;

-- Gazetted holidays from the DoPT orders F.No.12/2/2023-JCA of 03.07.2025 (for 2026) and
-- 16.07.2026 (for 2027). Here and not in the seed, which doesn't run in production.
INSERT INTO "holidays" ("date", "name", "updatedAt") VALUES
  ('2026-01-26', 'Republic Day', CURRENT_TIMESTAMP),
  ('2026-03-04', 'Holi', CURRENT_TIMESTAMP),
  ('2026-03-21', 'Id-ul-Fitr', CURRENT_TIMESTAMP),
  ('2026-03-26', 'Ram Navami', CURRENT_TIMESTAMP),
  ('2026-03-31', 'Mahavir Jayanti', CURRENT_TIMESTAMP),
  ('2026-04-03', 'Good Friday', CURRENT_TIMESTAMP),
  ('2026-05-01', 'Buddha Purnima', CURRENT_TIMESTAMP),
  ('2026-05-27', 'Id-ul-Zuha (Bakrid)', CURRENT_TIMESTAMP),
  ('2026-06-26', 'Muharram', CURRENT_TIMESTAMP),
  ('2026-08-15', 'Independence Day', CURRENT_TIMESTAMP),
  ('2026-08-26', 'Milad-un-Nabi', CURRENT_TIMESTAMP),
  ('2026-09-04', 'Janmashtami', CURRENT_TIMESTAMP),
  ('2026-10-02', 'Gandhi Jayanti', CURRENT_TIMESTAMP),
  ('2026-10-20', 'Dussehra', CURRENT_TIMESTAMP),
  ('2026-11-08', 'Diwali', CURRENT_TIMESTAMP),
  ('2026-11-24', 'Guru Nanak Jayanti', CURRENT_TIMESTAMP),
  ('2026-12-25', 'Christmas Day', CURRENT_TIMESTAMP),
  ('2027-01-26', 'Republic Day', CURRENT_TIMESTAMP),
  ('2027-03-10', 'Id-ul-Fitr', CURRENT_TIMESTAMP),
  ('2027-03-23', 'Holi', CURRENT_TIMESTAMP),
  ('2027-03-26', 'Good Friday', CURRENT_TIMESTAMP),
  ('2027-04-15', 'Ram Navami', CURRENT_TIMESTAMP),
  ('2027-04-19', 'Mahavir Jayanti', CURRENT_TIMESTAMP),
  ('2027-05-17', 'Id-ul-Zuha (Bakrid)', CURRENT_TIMESTAMP),
  ('2027-05-20', 'Buddha Purnima', CURRENT_TIMESTAMP),
  ('2027-06-16', 'Muharram', CURRENT_TIMESTAMP),
  ('2027-08-15', 'Independence Day, Milad-un-Nabi', CURRENT_TIMESTAMP),
  ('2027-08-25', 'Janmashtami', CURRENT_TIMESTAMP),
  ('2027-10-02', 'Gandhi Jayanti', CURRENT_TIMESTAMP),
  ('2027-10-09', 'Dussehra', CURRENT_TIMESTAMP),
  ('2027-10-29', 'Diwali', CURRENT_TIMESTAMP),
  ('2027-11-14', 'Guru Nanak Jayanti', CURRENT_TIMESTAMP),
  ('2027-12-25', 'Christmas Day', CURRENT_TIMESTAMP);
