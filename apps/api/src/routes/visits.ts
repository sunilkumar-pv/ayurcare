import { Router } from "express";
import {
  AuditAction,
  prescriptionInputSchema,
  type PrescriptionResponse,
  Role,
  updateVisitSchema,
  type VisitResponse,
} from "@ayurcare/shared";
import { z } from "zod";
import { changedFields, writeAudit } from "../lib/audit.ts";
import {
  auditActor,
  checkTreatment,
  createPrescription,
  deletePrescription,
  patientNotDeleted,
  recordNotFound,
  toDate,
  toVisit,
  visitAuditFields,
  visitData,
  visitSelect,
} from "../lib/clinical.ts";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const visitsRouter = Router();

visitsRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.ADMIN, Role.DOCTOR));

const paramsSchema = z.object({ id: z.uuid() });

visitsRouter.get("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const visit = await prisma.$transaction(async (tx) => {
    const found = await findVisit(tx, id);
    await writeAudit(tx, {
      ...auditActor(req),
      action: AuditAction.VIEW,
      entity: "visit",
      entityId: id,
    });
    return found;
  });
  const body: VisitResponse = { data: visit };
  res.json(body);
});

visitsRouter.patch("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const input = updateVisitSchema.parse(req.body);
  const actor = auditActor(req);
  const visit = await prisma.$transaction(async (tx) => {
    const before = await lockVisit(tx, id);
    await checkTreatment(tx, before.patientId, input.treatmentId);
    const after = toVisit(
      await tx.visit.update({
        where: { id },
        data: {
          ...visitData(input),
          complaints: input.complaints,
          visitDate: toDate(input.visitDate),
          updatedBy: actor.userId,
        },
        select: visitSelect,
      }),
    );
    const changes = changedFields(visitAuditFields(before), visitAuditFields(after));
    if (changes) {
      await writeAudit(tx, {
        ...actor,
        action: AuditAction.UPDATE,
        entity: "visit",
        entityId: id,
        changes,
      });
    }
    return after;
  });
  const body: VisitResponse = { data: visit };
  res.json(body);
});

/** Its prescription goes too. Attachments and therapy sessions stay in the patient's record. */
visitsRouter.delete("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const actor = auditActor(req);
  await prisma.$transaction(async (tx) => {
    const visit = await lockVisit(tx, id);
    if (visit.prescription) await deletePrescription(tx, req, visit.prescription);
    await tx.visit.update({
      where: { id },
      data: { deletedAt: new Date(), deletedBy: actor.userId },
    });
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.DELETE,
      entity: "visit",
      entityId: id,
      changes: { before: visitAuditFields(visit) },
    });
  });
  res.status(204).end();
});

visitsRouter.post("/:id/prescription", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const input = prescriptionInputSchema.parse(req.body);
  const prescription = await prisma.$transaction(async (tx) => {
    const visit = await lockVisit(tx, id);
    if (visit.prescription) {
      throw new AppError(409, "PRESCRIPTION_EXISTS", "This visit already has a prescription");
    }
    return createPrescription(tx, req, id, input);
  });
  const body: PrescriptionResponse = { data: prescription };
  res.status(201).json(body);
});

async function findVisit(tx: Pick<typeof prisma, "visit">, id: string) {
  const visit = await tx.visit.findFirst({
    where: { id, ...patientNotDeleted },
    select: visitSelect,
  });
  if (!visit) throw recordNotFound("Visit");
  return toVisit(visit);
}

/** Reads the visit and locks the row, so what was read can't change before the update. */
async function lockVisit(tx: Pick<typeof prisma, "$queryRaw" | "visit">, id: string) {
  await tx.$queryRaw`SELECT id FROM visits WHERE id = ${id}::uuid FOR UPDATE`;
  return findVisit(tx, id);
}
