import { Router } from "express";
import {
  AuditAction,
  type PrescriptionDetailsResponse,
  prescriptionInputSchema,
  type PrescriptionResponse,
  Role,
} from "@ayurcare/shared";
import { z } from "zod";
import { changedFields, writeAudit } from "../lib/audit.ts";
import {
  auditActor,
  deletePrescription,
  patientNotDeleted,
  prescriptionAuditFields,
  prescriptionDetailsSelect,
  prescriptionItemRows,
  prescriptionSelect,
  recordNotFound,
  toPrescriptionDetails,
} from "../lib/clinical.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const prescriptionsRouter = Router();

prescriptionsRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.ADMIN, Role.DOCTOR));

const paramsSchema = z.object({ id: z.uuid() });
const byId = (id: string) => ({ id, visit: { deletedAt: null, ...patientNotDeleted } });
const notFound = () => recordNotFound("Prescription");

prescriptionsRouter.get("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const found = await prisma.$transaction(async (tx) => {
    const prescription = await tx.prescription.findFirst({
      where: byId(id),
      select: prescriptionDetailsSelect,
    });
    if (!prescription) throw notFound();
    await writeAudit(tx, {
      ...auditActor(req),
      action: AuditAction.VIEW,
      entity: "prescription",
      entityId: id,
    });
    return prescription;
  });
  const body: PrescriptionDetailsResponse = { data: toPrescriptionDetails(found) };
  res.json(body);
});

prescriptionsRouter.put("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const input = prescriptionInputSchema.parse(req.body);
  const actor = auditActor(req);
  const prescription = await prisma.$transaction(async (tx) => {
    const before = await lockPrescription(tx, id);
    await tx.prescriptionItem.updateMany({
      where: { prescriptionId: id, deletedAt: null },
      data: { deletedAt: new Date(), deletedBy: actor.userId },
    });
    const after = await tx.prescription.update({
      where: { id },
      data: {
        notes: input.notes || null,
        updatedBy: actor.userId,
        items: { create: prescriptionItemRows(input.items, actor.userId) },
      },
      select: prescriptionSelect,
    });
    const changes = changedFields(prescriptionAuditFields(before), prescriptionAuditFields(after));
    if (changes) {
      await writeAudit(tx, {
        ...actor,
        action: AuditAction.UPDATE,
        entity: "prescription",
        entityId: id,
        changes,
      });
    }
    return after;
  });
  const body: PrescriptionResponse = { data: prescription };
  res.json(body);
});

prescriptionsRouter.delete("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  await prisma.$transaction(async (tx) => {
    await deletePrescription(tx, req, await lockPrescription(tx, id));
  });
  res.status(204).end();
});

/** Reads the prescription and locks the row, so what was read can't change before the update. */
async function lockPrescription(tx: Pick<typeof prisma, "$queryRaw" | "prescription">, id: string) {
  await tx.$queryRaw`SELECT id FROM prescriptions WHERE id = ${id}::uuid FOR UPDATE`;
  const found = await tx.prescription.findFirst({ where: byId(id), select: prescriptionSelect });
  if (!found) throw notFound();
  return found;
}
