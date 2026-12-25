import { Router } from "express";
import {
  type AuditLogListResponse,
  auditChangesSchema,
  auditLogListQuerySchema,
  Role,
} from "@ayurcare/shared";
import { indianTime } from "../lib/calendar.ts";
import { toDateOnly } from "../lib/patients.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const auditLogsRouter = Router();

auditLogsRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.ADMIN));

/** Entries of these entities have a user's id as their entityId. */
const USER_ENTITIES = ["user", "doctor_profile", "doctor_schedule"];
/** Entries of these entities have a patient's id as their entityId. */
const PATIENT_ENTITIES = ["patient", "patient_baseline"];
const DAY_MS = 24 * 60 * 60 * 1000;
/** Midnight in India (UTC+5:30, no daylight saving) at the start of a YYYY-MM-DD date. */
const startOfDay = (date: string) => new Date(`${date}T00:00:00+05:30`);

auditLogsRouter.get("/", async (req, res) => {
  const { page, pageSize, from, to, ...filters } = auditLogListQuerySchema.parse(req.query);
  const where = {
    ...filters,
    createdAt: {
      gte: from && startOfDay(from),
      lt: to && new Date(startOfDay(to).getTime() + DAY_MS),
    },
  };
  const [logs, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);
  const idsOf = (entities: string[]) =>
    logs.filter((log) => entities.includes(log.entity)).map((log) => log.entityId);
  const names = new Map([
    ...(await userNames(idsOf(USER_ENTITIES))),
    ...(await patientNames(idsOf(PATIENT_ENTITIES))),
    ...(await recordNames(idsOf)),
  ]);

  const body: AuditLogListResponse = {
    data: logs.map((log) => ({
      id: log.id,
      createdAt: log.createdAt.toISOString(),
      user: log.user,
      action: log.action,
      entity: log.entity,
      entityId: log.entityId,
      entityName: names.get(log.entityId) ?? null,
      changes: auditChangesSchema.nullable().parse(log.changes),
      ipAddress: log.ipAddress,
    })),
    meta: { page, pageSize, total },
  };
  res.json(body);
});

async function userNames(ids: string[]) {
  const users = await prisma.user.findMany({
    // `deletedAt: undefined` includes deleted users.
    where: { id: { in: ids }, deletedAt: undefined },
    select: { id: true, name: true },
  });
  return new Map(users.map((user) => [user.id, user.name]));
}

async function patientNames(ids: string[]) {
  const patients = await prisma.patient.findMany({
    // `deletedAt: undefined` includes deleted patients.
    where: { id: { in: ids }, deletedAt: undefined },
    select: { id: true, name: true, patientCode: true },
  });
  return new Map(patients.map(({ id, name, patientCode }) => [id, `${name} (${patientCode})`]));
}

/** Clinical records are named after the patient, and appointments after the doctor. Deleted ones are included. */
async function recordNames(idsOf: (entities: string[]) => string[]) {
  const where = (entity: string) => ({ id: { in: idsOf([entity]) }, deletedAt: undefined });
  const patient = { select: { name: true, patientCode: true } };
  const visit = { select: { visitCode: true, patient } };
  const [
    treatments,
    visits,
    prescriptions,
    sessions,
    attachments,
    appointments,
    leaves,
    holidays,
    ratings,
    enquiries,
  ] = await Promise.all([
    prisma.treatment.findMany({
      where: where("treatment"),
      select: { id: true, title: true, patient },
    }),
    prisma.visit.findMany({
      where: where("visit"),
      select: { id: true, visitCode: true, patient },
    }),
    prisma.prescription.findMany({
      where: where("prescription"),
      select: { id: true, visit },
    }),
    prisma.therapySession.findMany({
      where: where("therapy_session"),
      select: { id: true, treatment: { select: { title: true, patient } } },
    }),
    prisma.attachment.findMany({
      where: where("attachment"),
      select: { id: true, fileName: true, patient },
    }),
    prisma.appointment.findMany({
      where: where("appointment"),
      select: { id: true, slotStart: true, doctor: { select: { name: true } } },
    }),
    prisma.doctorLeave.findMany({
      where: where("doctor_leave"),
      select: { id: true, date: true, doctor: { select: { name: true } } },
    }),
    prisma.holiday.findMany({
      where: where("holiday"),
      select: { id: true, name: true },
    }),
    prisma.rating.findMany({
      where: where("rating"),
      select: { id: true, treatment: { select: { title: true, patient } } },
    }),
    prisma.enquiry.findMany({
      where: where("enquiry"),
      select: { id: true, name: true },
    }),
  ]);
  const name = (record: string, owner: { name: string; patientCode: string }) =>
    `${record} · ${owner.name} (${owner.patientCode})`;
  return new Map([
    ...treatments.map((t) => [t.id, name(t.title, t.patient)] as const),
    ...visits.map((v) => [v.id, name(v.visitCode, v.patient)] as const),
    ...prescriptions.map((p) => [p.id, name(p.visit.visitCode, p.visit.patient)] as const),
    ...sessions.map((s) => [s.id, name(s.treatment.title, s.treatment.patient)] as const),
    ...attachments.map((a) => [a.id, name(a.fileName, a.patient)] as const),
    ...appointments.map((a) => [a.id, `${indianTime(a.slotStart)} · ${a.doctor.name}`] as const),
    ...leaves.map((l) => [l.id, `${toDateOnly(l.date)} · ${l.doctor.name}`] as const),
    ...holidays.map((h) => [h.id, h.name] as const),
    ...ratings.map((r) => [r.id, name(r.treatment.title, r.treatment.patient)] as const),
    ...enquiries.map((e) => [e.id, e.name] as const),
  ]);
}
