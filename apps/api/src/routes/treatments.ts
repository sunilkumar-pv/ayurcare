import { Router } from "express";
import {
  AuditAction,
  Role,
  therapySessionInputSchema,
  type TherapySessionResponse,
  todayInIndia,
  type TreatmentResponse,
  updateTreatmentSchema,
} from "@ayurcare/shared";
import { z } from "zod";
import { changedFields, writeAudit } from "../lib/audit.ts";
import {
  auditActor,
  checkVisit,
  patientNotDeleted,
  recordNotFound,
  therapySessionAuditFields,
  therapySessionSelect,
  toDate,
  toTherapySession,
  toTreatment,
  treatmentAuditFields,
  treatmentSelect,
} from "../lib/clinical.ts";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const treatmentsRouter = Router();

treatmentsRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.ADMIN, Role.DOCTOR));

const paramsSchema = z.object({ id: z.uuid() });

treatmentsRouter.patch("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const input = updateTreatmentSchema.parse(req.body);
  const actor = auditActor(req);
  const treatment = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM treatments WHERE id = ${id}::uuid FOR UPDATE`;
    const found = await tx.treatment.findFirst({
      where: { id, ...patientNotDeleted },
      select: treatmentSelect,
    });
    if (!found) throw recordNotFound("Treatment");
    const before = toTreatment(found);

    const status = input.status ?? before.status;
    if (status === "ACTIVE" && input.endDate) {
      throw new AppError(400, "TREATMENT_ACTIVE", "Only a completed treatment has an end date");
    }
    const endDate =
      status === "COMPLETED" ? (input.endDate ?? before.endDate ?? todayInIndia()) : undefined;
    if (endDate && endDate < (input.startDate ?? before.startDate)) {
      throw new AppError(400, "INVALID_DATES", "The end date can't be before the start date");
    }

    const after = toTreatment(
      await tx.treatment.update({
        where: { id },
        data: {
          title: input.title,
          startDate: toDate(input.startDate),
          endDate: toDate(endDate),
          status,
          updatedBy: actor.userId,
        },
        select: treatmentSelect,
      }),
    );
    const changes = changedFields(treatmentAuditFields(before), treatmentAuditFields(after));
    if (changes) {
      await writeAudit(tx, {
        ...actor,
        action: AuditAction.UPDATE,
        entity: "treatment",
        entityId: id,
        changes,
      });
    }
    return after;
  });
  const body: TreatmentResponse = { data: treatment };
  res.json(body);
});

treatmentsRouter.post("/:id/therapy-sessions", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const input = therapySessionInputSchema.parse(req.body);
  const actor = auditActor(req);
  const session = await prisma.$transaction(async (tx) => {
    const treatment = await tx.treatment.findFirst({
      where: { id, ...patientNotDeleted },
      select: { patientId: true },
    });
    if (!treatment) throw recordNotFound("Treatment");
    await checkVisit(tx, treatment.patientId, input.visitId);
    const created = toTherapySession(
      await tx.therapySession.create({
        data: {
          ...input,
          sessionDate: new Date(input.sessionDate),
          notes: input.notes || null,
          treatmentId: id,
          createdBy: actor.userId,
        },
        select: therapySessionSelect,
      }),
    );
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.CREATE,
      entity: "therapy_session",
      entityId: created.id,
      changes: { after: therapySessionAuditFields(created) },
    });
    return created;
  });
  const body: TherapySessionResponse = { data: session };
  res.status(201).json(body);
});
