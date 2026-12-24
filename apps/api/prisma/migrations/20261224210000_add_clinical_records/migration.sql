-- CreateEnum
CREATE TYPE "Constitution" AS ENUM ('VATA', 'PITTA', 'KAPHA', 'VATA_PITTA', 'PITTA_KAPHA', 'VATA_KAPHA', 'SAMA');

-- CreateEnum
CREATE TYPE "DoshaLevel" AS ENUM ('NORMAL', 'INCREASED', 'DECREASED');

-- CreateEnum
CREATE TYPE "TreatmentStatus" AS ENUM ('ACTIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "TherapyType" AS ENUM ('ABHYANGA', 'SHIRODHARA', 'SWEDANA', 'VAMANA', 'VIRECHANA', 'BASTI', 'NASYA', 'RAKTAMOKSHANA', 'PIZHICHIL', 'NJAVARAKIZHI', 'UDVARTANA', 'KATI_BASTI', 'OTHER');

-- CreateEnum
CREATE TYPE "Timing" AS ENUM ('MORNING', 'NOON', 'NIGHT');

-- CreateEnum
CREATE TYPE "FoodRelation" AS ENUM ('BEFORE_FOOD', 'AFTER_FOOD');

-- CreateEnum
CREATE TYPE "AttachmentCategory" AS ENUM ('LAB_REPORT', 'SCAN', 'PHOTO', 'LEGACY_RECORD', 'OTHER');

-- CreateTable
CREATE TABLE "patient_baselines" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "patientId" UUID NOT NULL,
    "heightCm" DOUBLE PRECISION,
    "weightKg" DOUBLE PRECISION,
    "bloodGroup" TEXT,
    "medicalHistory" TEXT,
    "familyHistory" TEXT,
    "lifestyle" TEXT,
    "diet" TEXT,
    "allergies" TEXT,
    "prakriti" "Constitution",
    "branchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" UUID,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" UUID,

    CONSTRAINT "patient_baselines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "treatments" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "patientId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "status" "TreatmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "branchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" UUID,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" UUID,

    CONSTRAINT "treatments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visits" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "visitCode" TEXT NOT NULL,
    "patientId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "treatmentId" UUID,
    "visitDate" DATE NOT NULL,
    "complaints" TEXT NOT NULL,
    "findings" TEXT,
    "diagnosis" TEXT,
    "notes" TEXT,
    "weightKg" DOUBLE PRECISION,
    "bpSystolic" INTEGER,
    "bpDiastolic" INTEGER,
    "pulse" INTEGER,
    "temperature" DOUBLE PRECISION,
    "vikriti" "Constitution",
    "doshaVata" "DoshaLevel",
    "doshaPitta" "DoshaLevel",
    "doshaKapha" "DoshaLevel",
    "nadiPariksha" TEXT,
    "branchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" UUID,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" UUID,

    CONSTRAINT "visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "therapy_sessions" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "treatmentId" UUID NOT NULL,
    "visitId" UUID,
    "therapyType" "TherapyType" NOT NULL,
    "sessionDate" DATE NOT NULL,
    "durationMinutes" INTEGER,
    "notes" TEXT,
    "branchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" UUID,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" UUID,

    CONSTRAINT "therapy_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescriptions" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "visitId" UUID NOT NULL,
    "notes" TEXT,
    "branchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" UUID,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" UUID,

    CONSTRAINT "prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescription_items" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "prescriptionId" UUID NOT NULL,
    "medicineName" TEXT NOT NULL,
    "dosage" TEXT NOT NULL,
    "timing" "Timing"[],
    "foodRelation" "FoodRelation",
    "anupana" TEXT,
    "durationDays" INTEGER,
    "instructions" TEXT,
    "sortOrder" INTEGER NOT NULL,
    "branchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" UUID,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" UUID,

    CONSTRAINT "prescription_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" UUID NOT NULL DEFAULT pg_catalog.gen_random_uuid(),
    "patientId" UUID NOT NULL,
    "visitId" UUID,
    "category" "AttachmentCategory" NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "branchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" UUID,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" UUID,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachment_files" (
    "attachmentId" UUID NOT NULL,
    "content" BYTEA NOT NULL,

    CONSTRAINT "attachment_files_pkey" PRIMARY KEY ("attachmentId")
);

-- CreateIndex
CREATE UNIQUE INDEX "patient_baselines_patientId_key" ON "patient_baselines"("patientId");

-- CreateIndex
CREATE INDEX "treatments_patientId_startDate_idx" ON "treatments"("patientId", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "treatments_one_active_per_patient" ON "treatments"("patientId") WHERE ((status = 'ACTIVE'::"TreatmentStatus") AND ("deletedAt" IS NULL));

-- CreateIndex
CREATE UNIQUE INDEX "visits_visitCode_key" ON "visits"("visitCode");

-- CreateIndex
CREATE INDEX "visits_patientId_visitDate_idx" ON "visits"("patientId", "visitDate");

-- CreateIndex
CREATE INDEX "visits_treatmentId_idx" ON "visits"("treatmentId");

-- CreateIndex
CREATE INDEX "therapy_sessions_treatmentId_sessionDate_idx" ON "therapy_sessions"("treatmentId", "sessionDate");

-- CreateIndex
CREATE UNIQUE INDEX "prescriptions_visitId_key" ON "prescriptions"("visitId") WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE INDEX "prescription_items_prescriptionId_idx" ON "prescription_items"("prescriptionId");

-- CreateIndex
CREATE INDEX "attachments_patientId_createdAt_idx" ON "attachments"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "attachments_visitId_idx" ON "attachments"("visitId");

-- AddForeignKey
ALTER TABLE "patient_baselines" ADD CONSTRAINT "patient_baselines_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatments" ADD CONSTRAINT "treatments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatments" ADD CONSTRAINT "treatments_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_treatmentId_fkey" FOREIGN KEY ("treatmentId") REFERENCES "treatments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "therapy_sessions" ADD CONSTRAINT "therapy_sessions_treatmentId_fkey" FOREIGN KEY ("treatmentId") REFERENCES "treatments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "therapy_sessions" ADD CONSTRAINT "therapy_sessions_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "prescriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachment_files" ADD CONSTRAINT "attachment_files_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "attachments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
