import { Router } from "express";
import {
  AuditAction,
  Role,
  type TherapySessionResponse,
  updateTherapySessionSchema,
} from "@ayurcare/shared";
import { z } from "zod";
import { changedFields, writeAudit } from "../lib/audit.ts";
import {
  auditActor,
  checkVisit,
  patientNotDeleted,
  recordNotFound,
  textOrNull,
  therapySessionAuditFields,
  therapySessionSelect,
  toDate,
  toTherapySession,
} from "../lib/clinical.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const therapySessionsRouter = Router();

therapySessionsRouter.use(
  requireAuth,
  requirePasswordChanged,
  requireRole(Role.ADMIN, Role.DOCTOR),
);

const paramsSchema = z.object({ id: z.uuid() });

therapySessionsRouter.patch("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const input = updateTherapySessionSchema.parse(req.body);
  const actor = auditActor(req);
  const session = await prisma.$transaction(async (tx) => {
    const { patientId, session: before } = await lockSession(tx, id);
    await checkVisit(tx, patientId, input.visitId);
    const after = toTherapySession(
      await tx.therapySession.update({
        where: { id },
        data: {
          ...input,
          sessionDate: toDate(input.sessionDate),
          notes: textOrNull(input.notes),
          updatedBy: actor.userId,
        },
        select: therapySessionSelect,
      }),
    );
    const changes = changedFields(
      therapySessionAuditFields(before),
      therapySessionAuditFields(after),
    );
    if (changes) {
      await writeAudit(tx, {
        ...actor,
        action: AuditAction.UPDATE,
        entity: "therapy_session",
        entityId: id,
        changes,
      });
    }
    return after;
  });
  const body: TherapySessionResponse = { data: session };
  res.json(body);
});

therapySessionsRouter.delete("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const actor = auditActor(req);
  await prisma.$transaction(async (tx) => {
    const { session } = await lockSession(tx, id);
    await tx.therapySession.update({
      where: { id },
      data: { deletedAt: new Date(), deletedBy: actor.userId },
    });
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.DELETE,
      entity: "therapy_session",
      entityId: id,
      changes: { before: therapySessionAuditFields(session) },
    });
  });
  res.status(204).end();
});

/** Reads the session and locks the row, so what was read can't change before the update. */
async function lockSession(tx: Pick<typeof prisma, "$queryRaw" | "therapySession">, id: string) {
  await tx.$queryRaw`SELECT id FROM therapy_sessions WHERE id = ${id}::uuid FOR UPDATE`;
  const found = await tx.therapySession.findFirst({
    where: { id, treatment: { deletedAt: null, ...patientNotDeleted } },
    select: {
      ...therapySessionSelect,
      treatment: { select: { id: true, title: true, patientId: true } },
    },
  });
  if (!found) throw recordNotFound("Therapy session");
  const { patientId, ...treatment } = found.treatment;
  return { patientId, session: toTherapySession({ ...found, treatment }) };
}
