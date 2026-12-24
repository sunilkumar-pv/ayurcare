import { Router } from "express";
import { AuditAction, Role } from "@ayurcare/shared";
import { z } from "zod";
import { writeAudit } from "../lib/audit.ts";
import { flagAppointments, lockCalendar } from "../lib/calendar.ts";
import { auditActor } from "../lib/clinical.ts";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";
import { checkOwnLeave } from "./doctor-calendar.ts";

/** Leave is listed and added under /doctors/:id/leaves. */
export const leavesRouter = Router();

leavesRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.ADMIN, Role.DOCTOR));

const paramsSchema = z.object({ id: z.uuid() });

leavesRouter.delete("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const actor = auditActor(req);
  await prisma.$transaction(async (tx) => {
    await lockCalendar(tx);
    const leave = await tx.doctorLeave.findUnique({ where: { id } });
    if (!leave) throw new AppError(404, "NOT_FOUND", "Leave not found");
    checkOwnLeave(req, leave.doctorId);
    await tx.doctorLeave.update({
      where: { id },
      data: { deletedAt: new Date(), deletedBy: actor.userId },
    });
    const date = leave.date.toISOString().slice(0, 10);
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.DELETE,
      entity: "doctor_leave",
      entityId: id,
      changes: { before: { date, reason: leave.reason } },
    });
    await flagAppointments(tx, actor, { doctorId: leave.doctorId, date });
  });
  res.status(204).end();
});
