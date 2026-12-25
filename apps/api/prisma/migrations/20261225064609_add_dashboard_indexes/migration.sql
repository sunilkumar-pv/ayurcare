-- CreateIndex
CREATE INDEX "patients_createdAt_idx" ON "patients"("createdAt");

-- CreateIndex
CREATE INDEX "treatments_status_doctorId_idx" ON "treatments"("status", "doctorId");
