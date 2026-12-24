import path from "node:path";
import { fileTypeFromBuffer } from "file-type";
import { Router } from "express";
import {
  ATTACHMENT_MIME_TYPES,
  attachmentInputSchema,
  type AttachmentResponse,
  AuditAction,
  baselineInputSchema,
  type BaselineResponse,
  createTreatmentSchema,
  createVisitSchema,
  paginationQuerySchema,
  type TimelineResponse,
  type TreatmentListResponse,
  type TreatmentResponse,
  type VisitResponse,
} from "@ayurcare/shared";
import { z } from "zod";
import { changedFields, writeAudit } from "../lib/audit.ts";
import {
  attachmentAuditFields,
  attachmentSelect,
  auditActor,
  baselineData,
  baselineSelect,
  checkTreatment,
  checkVisit,
  createPrescription,
  lockPatient,
  recordingDoctorId,
  recordNotFound,
  toAttachment,
  toBaseline,
  toTreatment,
  toVisit,
  treatmentAuditFields,
  treatmentSelect,
  visitAuditFields,
  visitData,
  visitSelect,
} from "../lib/clinical.ts";
import { AppError } from "../lib/errors.ts";
import { nextCode } from "../lib/id-sequence.ts";
import { prisma } from "../lib/prisma.ts";
import { saveFile } from "../lib/storage.ts";
import { readTimeline } from "../lib/timeline.ts";
import { uploadFile } from "../middleware/upload.ts";

/**
 * A patient's clinical records, under /patients/:id. The patients router mounts it, and only lets
 * admins and doctors in.
 */
export const patientRecordsRouter = Router({ mergeParams: true });

const paramsSchema = z.object({ id: z.uuid() });

type Db = Pick<typeof prisma, "patient">;
async function checkPatient(db: Db, id: string) {
  const patient = await db.patient.findUnique({ where: { id }, select: { id: true } });
  if (!patient) throw recordNotFound("Patient");
}

patientRecordsRouter.get("/baseline", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const baseline = await prisma.$transaction(async (tx) => {
    await checkPatient(tx, id);
    const found = await tx.patientBaseline.findUnique({
      where: { patientId: id },
      select: baselineSelect,
    });
    // There is nothing to view yet when it hasn't been filled in.
    if (found) {
      await writeAudit(tx, {
        ...auditActor(req),
        action: AuditAction.VIEW,
        entity: "patient_baseline",
        entityId: id,
      });
    }
    return found;
  });
  const body: BaselineResponse = { data: baseline && toBaseline(baseline) };
  res.json(body);
});

patientRecordsRouter.put("/baseline", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const data = baselineData(baselineInputSchema.parse(req.body));
  const actor = auditActor(req);
  const baseline = await prisma.$transaction(async (tx) => {
    await lockPatient(tx, id);
    const where = { patientId: id };
    const before = await tx.patientBaseline.findUnique({ where, select: baselineSelect });
    const after = await tx.patientBaseline.upsert({
      where,
      create: { ...data, patientId: id, createdBy: actor.userId },
      update: { ...data, updatedBy: actor.userId },
      select: baselineSelect,
    });
    const changes = before ? changedFields(before, after) : { after };
    if (changes) {
      await writeAudit(tx, {
        ...actor,
        action: before ? AuditAction.UPDATE : AuditAction.CREATE,
        entity: "patient_baseline",
        entityId: id, // the patient's id, so the log can show the name
        changes,
      });
    }
    return after;
  });
  const body: BaselineResponse = { data: toBaseline(baseline) };
  res.json(body);
});

patientRecordsRouter.get("/treatments", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const treatments = await prisma.$transaction(async (tx) => {
    await checkPatient(tx, id);
    await writeAudit(tx, {
      ...auditActor(req),
      action: AuditAction.VIEW,
      entity: "patient",
      entityId: id,
    });
    return tx.treatment.findMany({
      where: { patientId: id },
      select: treatmentSelect,
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
    });
  });
  const body: TreatmentListResponse = { data: treatments.map(toTreatment) };
  res.json(body);
});

patientRecordsRouter.post("/treatments", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const input = createTreatmentSchema.parse(req.body);
  const actor = auditActor(req);
  const treatment = await prisma.$transaction(async (tx) => {
    // The lock makes a second request wait and then find the first one's treatment. The unique
    // index on the table is the final safeguard.
    await lockPatient(tx, id);
    const active = await tx.treatment.findFirst({
      where: { patientId: id, status: "ACTIVE" },
      select: { id: true },
    });
    if (active) {
      throw new AppError(
        409,
        "ACTIVE_TREATMENT_EXISTS",
        "Complete the current treatment before starting a new one",
      );
    }
    const created = toTreatment(
      await tx.treatment.create({
        data: {
          patientId: id,
          doctorId: await recordingDoctorId(tx, req, input.doctorId),
          title: input.title,
          startDate: new Date(input.startDate),
          createdBy: actor.userId,
        },
        select: treatmentSelect,
      }),
    );
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.CREATE,
      entity: "treatment",
      entityId: created.id,
      changes: { after: treatmentAuditFields(created) },
    });
    return created;
  });
  const body: TreatmentResponse = { data: treatment };
  res.status(201).json(body);
});

patientRecordsRouter.post("/visits", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const input = createVisitSchema.parse(req.body);
  const actor = auditActor(req);
  const visit = await prisma.$transaction(async (tx) => {
    await lockPatient(tx, id);
    await checkTreatment(tx, id, input.treatmentId);
    const created = await tx.visit.create({
      data: {
        ...visitData(input),
        complaints: input.complaints,
        visitDate: new Date(input.visitDate),
        patientId: id,
        doctorId: await recordingDoctorId(tx, req, input.doctorId),
        visitCode: await nextCode(tx, "VISIT"),
        createdBy: actor.userId,
      },
      select: visitSelect,
    });
    const saved = toVisit(created);
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.CREATE,
      entity: "visit",
      entityId: saved.id,
      changes: { after: visitAuditFields(saved) },
    });
    if (input.prescription?.items.length) {
      saved.prescription = await createPrescription(tx, req, saved.id, input.prescription);
    }
    return saved;
  });
  const body: VisitResponse = { data: visit };
  res.status(201).json(body);
});

patientRecordsRouter.post("/attachments", uploadFile, async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const input = attachmentInputSchema.parse(req.body);
  if (!req.file?.size) throw new AppError(400, "INVALID_FILE", "Choose a file that isn't empty");
  const { buffer, originalname, size } = req.file;

  // The type comes from the contents: a name can say anything.
  const type = await fileTypeFromBuffer(buffer);
  if (!type || !ATTACHMENT_MIME_TYPES.some((mime) => mime === type.mime)) {
    throw new AppError(400, "INVALID_FILE_TYPE", "Only PDF, JPG and PNG files can be uploaded");
  }

  const actor = auditActor(req);
  const attachment = await prisma.$transaction(async (tx) => {
    await lockPatient(tx, id);
    await checkVisit(tx, id, input.visitId);
    const created = await tx.attachment.create({
      data: {
        patientId: id,
        visitId: input.visitId,
        category: input.category,
        fileName: safeFileName(originalname, type.ext),
        mimeType: type.mime,
        sizeBytes: size,
        createdBy: actor.userId,
      },
      select: attachmentSelect,
    });
    await saveFile(tx, created.id, buffer);
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.CREATE,
      entity: "attachment",
      entityId: created.id,
      changes: { after: attachmentAuditFields(created) },
    });
    return created;
  });
  const body: AttachmentResponse = { data: toAttachment(attachment) };
  res.status(201).json(body);
});

patientRecordsRouter.get("/timeline", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const { page, pageSize } = paginationQuerySchema.parse(req.query);
  const body = await prisma.$transaction(async (tx): Promise<TimelineResponse> => {
    await checkPatient(tx, id);
    await writeAudit(tx, {
      ...auditActor(req),
      action: AuditAction.VIEW,
      entity: "patient",
      entityId: id,
    });
    const active = await tx.treatment.findFirst({
      where: { patientId: id, status: "ACTIVE" },
      select: treatmentSelect,
    });
    const { entries, total } = await readTimeline(tx, id, { page, pageSize });
    return {
      data: entries,
      activeTreatment: active && toTreatment(active),
      meta: { page, pageSize, total },
    };
  });
  res.json(body);
});

/** The name to download the file under, always with an extension that matches its real type. */
function safeFileName(originalName: string, ext: string) {
  // eslint-disable-next-line no-control-regex
  const name = path.win32.basename(originalName).replace(/[\u0000-\u001f\u007f]/g, "");
  const { name: stem, ext: given } = path.parse(name);
  const allowed = ext === "jpg" ? [".jpg", ".jpeg"] : [`.${ext}`];
  const base = (allowed.includes(given.toLowerCase()) ? stem : name).trim().slice(0, 150);
  return `${base || "file"}.${ext}`;
}
