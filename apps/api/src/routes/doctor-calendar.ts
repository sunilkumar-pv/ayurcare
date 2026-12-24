import { type Request, Router } from "express";
import {
  AuditAction,
  leaveInputSchema,
  type LeaveListResponse,
  type LeaveSavedResponse,
  Role,
  scheduleInputSchema,
  type ScheduleResponse,
  type ScheduleSavedResponse,
  slotsQuerySchema,
  type SlotsResponse,
  todayInIndia,
} from "@ayurcare/shared";
import { z } from "zod";
import { changedFields, writeAudit } from "../lib/audit.ts";
import {
  closedReason,
  dayRange,
  flagAppointments,
  loadCalendar,
  lockCalendar,
  outsideWindowReason,
  slotsOn,
} from "../lib/calendar.ts";
import { auditActor } from "../lib/clinical.ts";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";
import { requireRole } from "../middleware/auth.ts";

/**
 * A doctor's hours, leave and slots, under /doctors/:id. The doctors router mounts it, and only
 * lets admins, doctors and staff in.
 */
export const doctorCalendarRouter = Router({ mergeParams: true });

const paramsSchema = z.object({ id: z.uuid() });

async function findDoctor(db: Pick<typeof prisma, "user">, id: string) {
  const doctor = await db.user.findFirst({
    where: { id, role: Role.DOCTOR },
    select: { id: true, name: true },
  });
  if (!doctor) throw new AppError(404, "NOT_FOUND", "Doctor not found");
  return doctor;
}

/** Doctors can only see and change their own leave. */
export function checkOwnLeave(req: Request, doctorId: string) {
  if (req.user!.role === Role.DOCTOR && req.user!.id !== doctorId) {
    throw new AppError(403, "FORBIDDEN", "You are not allowed to do this");
  }
}

function readSessions(db: Pick<typeof prisma, "doctorSchedule">, doctorId: string) {
  return db.doctorSchedule.findMany({
    where: { doctorId },
    select: { weekday: true, startTime: true, endTime: true },
    orderBy: [{ weekday: "asc" }, { startTime: "asc" }],
  });
}

doctorCalendarRouter.get("/schedule", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const doctor = await findDoctor(prisma, id);
  const body: ScheduleResponse = { data: { doctor, sessions: await readSessions(prisma, id) } };
  res.json(body);
});

doctorCalendarRouter.put("/schedule", requireRole(Role.ADMIN), async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const { sessions } = scheduleInputSchema.parse(req.body);
  const actor = auditActor(req);
  const body = await prisma.$transaction(async (tx): Promise<ScheduleSavedResponse> => {
    await lockCalendar(tx);
    const doctor = await findDoctor(tx, id);
    const before = await readSessions(tx, id);
    await tx.doctorSchedule.updateMany({
      where: { doctorId: id, deletedAt: null },
      data: { deletedAt: new Date(), deletedBy: actor.userId },
    });
    await tx.doctorSchedule.createMany({
      data: sessions.map((session) => ({ ...session, doctorId: id, createdBy: actor.userId })),
    });
    const after = await readSessions(tx, id);
    const changes = changedFields({ sessions: before }, { sessions: after });
    if (changes) {
      await writeAudit(tx, {
        ...actor,
        action: AuditAction.UPDATE,
        entity: "doctor_schedule",
        entityId: id, // the doctor's user id, so the log can show the name
        changes,
      });
    }
    const affected = await flagAppointments(tx, actor, { doctorId: id });
    return { data: { doctor, sessions: after }, affected };
  });
  res.json(body);
});

doctorCalendarRouter.get("/leaves", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  checkOwnLeave(req, id);
  await findDoctor(prisma, id);
  const leaves = await prisma.doctorLeave.findMany({
    where: { doctorId: id, date: { gte: new Date(todayInIndia()) } },
    select: { id: true, date: true, reason: true },
    orderBy: { date: "asc" },
  });
  const body: LeaveListResponse = {
    data: leaves.map((leave) => ({ ...leave, date: leave.date.toISOString().slice(0, 10) })),
  };
  res.json(body);
});

doctorCalendarRouter.post("/leaves", requireRole(Role.ADMIN, Role.DOCTOR), async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  checkOwnLeave(req, id);
  const { date, reason } = leaveInputSchema.parse(req.body);
  const actor = auditActor(req);
  const body = await prisma.$transaction(async (tx): Promise<LeaveSavedResponse> => {
    await lockCalendar(tx);
    await findDoctor(tx, id);
    const day = new Date(date);
    if (await tx.doctorLeave.findFirst({ where: { doctorId: id, date: day } })) {
      throw new AppError(409, "LEAVE_EXISTS", "This day is already marked as leave");
    }
    const leave = await tx.doctorLeave.create({
      data: { doctorId: id, date: day, reason: reason || null, createdBy: actor.userId },
      select: { id: true, reason: true },
    });
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.CREATE,
      entity: "doctor_leave",
      entityId: leave.id,
      changes: { after: { date, reason: leave.reason } },
    });
    const affected = await flagAppointments(tx, actor, { doctorId: id, date });
    return { data: { ...leave, date }, affected };
  });
  res.status(201).json(body);
});

doctorCalendarRouter.get("/slots", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const { date } = slotsQuerySchema.parse(req.query);
  await findDoctor(prisma, id);
  const calendar = await loadCalendar(prisma, [id], date, date);
  const taken = await prisma.appointment.findMany({
    where: { doctorId: id, slotStart: dayRange(date), status: { not: "CANCELLED" } },
    select: { slotStart: true },
  });
  const takenTimes = new Set(taken.map((appointment) => appointment.slotStart.getTime()));
  const closed = closedReason(calendar, id, date);
  const body: SlotsResponse = {
    data: {
      closedReason: closed,
      slots: slotsOn(calendar, id, date).map((slot) => ({
        slotStart: slot.toISOString(),
        status: takenTimes.has(slot.getTime())
          ? "BOOKED"
          : closed || outsideWindowReason(slot)
            ? "BLOCKED"
            : "AVAILABLE",
      })),
    },
  };
  res.json(body);
});
