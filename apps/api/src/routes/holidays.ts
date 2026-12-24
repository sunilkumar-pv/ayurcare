import { Router } from "express";
import {
  AuditAction,
  holidayInputSchema,
  holidayListQuerySchema,
  type HolidayListResponse,
  type HolidaySavedResponse,
  Role,
  todayInIndia,
} from "@ayurcare/shared";
import { z } from "zod";
import { writeAudit } from "../lib/audit.ts";
import { flagAppointments, lockCalendar } from "../lib/calendar.ts";
import { auditActor } from "../lib/clinical.ts";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const holidaysRouter = Router();

holidaysRouter.use(requireAuth, requirePasswordChanged);

const paramsSchema = z.object({ id: z.uuid() });

holidaysRouter.get("/", async (req, res) => {
  const { year = Number(todayInIndia().slice(0, 4)) } = holidayListQuerySchema.parse(req.query);
  const holidays = await prisma.holiday.findMany({
    where: { date: { gte: new Date(`${year}-01-01`), lte: new Date(`${year}-12-31`) } },
    select: { id: true, date: true, name: true },
    orderBy: { date: "asc" },
  });
  const body: HolidayListResponse = {
    data: holidays.map((holiday) => ({
      ...holiday,
      date: holiday.date.toISOString().slice(0, 10),
    })),
  };
  res.json(body);
});

holidaysRouter.post("/", requireRole(Role.ADMIN), async (req, res) => {
  const { date, name } = holidayInputSchema.parse(req.body);
  const actor = auditActor(req);
  const body = await prisma.$transaction(async (tx): Promise<HolidaySavedResponse> => {
    await lockCalendar(tx);
    const day = new Date(date);
    if (await tx.holiday.findFirst({ where: { date: day } })) {
      throw new AppError(409, "HOLIDAY_EXISTS", "This day is already a holiday");
    }
    const { id } = await tx.holiday.create({
      data: { date: day, name, createdBy: actor.userId },
      select: { id: true },
    });
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.CREATE,
      entity: "holiday",
      entityId: id,
      changes: { after: { date, name } },
    });
    return { data: { id, date, name }, affected: await flagAppointments(tx, actor, { date }) };
  });
  res.status(201).json(body);
});

holidaysRouter.delete("/:id", requireRole(Role.ADMIN), async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const actor = auditActor(req);
  await prisma.$transaction(async (tx) => {
    await lockCalendar(tx);
    const holiday = await tx.holiday.findUnique({ where: { id } });
    if (!holiday) throw new AppError(404, "NOT_FOUND", "Holiday not found");
    await tx.holiday.update({
      where: { id },
      data: { deletedAt: new Date(), deletedBy: actor.userId },
    });
    const date = holiday.date.toISOString().slice(0, 10);
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.DELETE,
      entity: "holiday",
      entityId: id,
      changes: { before: { date, name: holiday.name } },
    });
    await flagAppointments(tx, actor, { date });
  });
  res.status(204).end();
});
