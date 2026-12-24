import { type Request, Router } from "express";
import {
  type Appointment,
  appointmentListQuerySchema,
  type AppointmentListResponse,
  type AppointmentResponse,
  appointmentStatusInputSchema,
  AuditAction,
  createAppointmentSchema,
  linkPatientSchema,
  NEXT_STATUSES,
  rescheduleAppointmentSchema,
  Role,
} from "@ayurcare/shared";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client.ts";
import { changedFields, writeAudit } from "../lib/audit.ts";
import {
  appointmentSelect,
  dayRange,
  lockForBooking,
  SLOT_MS,
  toAppointment,
  unbookableReason,
} from "../lib/calendar.ts";
import { auditActor } from "../lib/clinical.ts";
import { AppError } from "../lib/errors.ts";
import { normalizePhone } from "../lib/phone.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const appointmentsRouter = Router();

appointmentsRouter.use(
  requireAuth,
  requirePasswordChanged,
  requireRole(Role.ADMIN, Role.DOCTOR, Role.STAFF),
);

const paramsSchema = z.object({ id: z.uuid() });
const canBook = requireRole(Role.ADMIN, Role.STAFF);

type Db = Pick<typeof prisma, "$queryRaw" | "appointment" | "auditLog" | "patient">;

appointmentsRouter.get("/", async (req, res) => {
  const { page, pageSize, date, doctorId, status, needsReschedule } =
    appointmentListQuerySchema.parse(req.query);
  const user = req.user!;
  const filters: Prisma.AppointmentWhereInput[] = [{ doctorId, status }];
  if (date) filters.push({ slotStart: dayRange(date) });
  if (needsReschedule) filters.push({ needsReschedule: needsReschedule === "true" });
  // Doctors only ever get their own, whatever they ask for.
  if (user.role === Role.DOCTOR) filters.push({ doctorId: user.id });
  const where = { AND: filters };

  const [appointments, total] = await prisma.$transaction([
    prisma.appointment.findMany({
      where,
      select: appointmentSelect,
      orderBy: [{ slotStart: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.appointment.count({ where }),
  ]);
  const body: AppointmentListResponse = {
    data: appointments.map(toAppointment),
    meta: { page, pageSize, total },
  };
  res.json(body);
});

appointmentsRouter.post("/", canBook, async (req, res) => {
  const { doctorId, booker, reason, ...input } = createAppointmentSchema.parse(req.body);
  const slotStart = new Date(input.slotStart);
  const actor = auditActor(req);
  const appointment = await catchTaken(() =>
    prisma.$transaction(async (tx) => {
      await lockForBooking(tx);
      await checkSlot(tx, doctorId, slotStart);
      if (booker.type === "PATIENT") await checkPatient(tx, booker.patientId);
      const created = toAppointment(
        await tx.appointment.create({
          data: {
            doctorId,
            slotStart,
            slotEnd: new Date(slotStart.getTime() + SLOT_MS),
            reason: reason || null,
            createdBy: actor.userId,
            ...(booker.type === "PATIENT"
              ? { patientId: booker.patientId }
              : { callerName: booker.name, callerPhone: normalizePhone(booker.phone) }),
          },
          select: appointmentSelect,
        }),
      );
      await writeAudit(tx, {
        ...actor,
        action: AuditAction.CREATE,
        entity: "appointment",
        entityId: created.id,
        changes: { after: auditFields(created) },
      });
      return created;
    }),
  );
  const body: AppointmentResponse = { data: appointment };
  res.status(201).json(body);
});

appointmentsRouter.patch("/:id/reschedule", canBook, async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const input = rescheduleAppointmentSchema.parse(req.body);
  const slotStart = new Date(input.slotStart);
  const appointment = await catchTaken(() =>
    prisma.$transaction(async (tx) => {
      await lockForBooking(tx);
      return changeAppointment(tx, req, id, async (before) => {
        if (before.status !== "BOOKED") {
          throw new AppError(400, "NOT_BOOKED", "Only a booked appointment can be moved");
        }
        const doctorId = input.doctorId ?? before.doctor.id;
        await checkSlot(tx, doctorId, slotStart);
        const slotEnd = new Date(slotStart.getTime() + SLOT_MS);
        return { doctorId, slotStart, slotEnd, needsReschedule: false };
      });
    }),
  );
  const body: AppointmentResponse = { data: appointment };
  res.json(body);
});

appointmentsRouter.patch("/:id/status", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const { status, cancelReason } = appointmentStatusInputSchema.parse(req.body);
  if (status === "CANCELLED" && req.user!.role === Role.DOCTOR) {
    throw new AppError(403, "FORBIDDEN", "Only admin and staff can cancel appointments");
  }
  const appointment = await prisma.$transaction((tx) =>
    changeAppointment(tx, req, id, (before) => {
      if (!NEXT_STATUSES[before.status].includes(status)) {
        throw new AppError(
          400,
          "INVALID_STATUS_CHANGE",
          "The appointment can't be changed to this status any more",
        );
      }
      return {
        status,
        cancelReason: status === "CANCELLED" ? cancelReason || null : undefined,
        needsReschedule: false, // whatever happened, there is nothing left to move
      };
    }),
  );
  const body: AppointmentResponse = { data: appointment };
  res.json(body);
});

appointmentsRouter.patch("/:id/link-patient", canBook, async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const { patientId } = linkPatientSchema.parse(req.body);
  const appointment = await prisma.$transaction((tx) =>
    changeAppointment(tx, req, id, async (before) => {
      if (before.patient) {
        throw new AppError(409, "ALREADY_LINKED", "This appointment already has a patient");
      }
      await checkPatient(tx, patientId);
      return { patientId };
    }),
  );
  const body: AppointmentResponse = { data: appointment };
  res.json(body);
});

/** Changes an appointment and writes it to the audit log. Doctors can only change their own. */
async function changeAppointment(
  tx: Db,
  req: Request,
  id: string,
  getData: (
    before: Appointment,
  ) => Prisma.AppointmentUncheckedUpdateInput | Promise<Prisma.AppointmentUncheckedUpdateInput>,
) {
  const actor = auditActor(req);
  // Lock the row, so what was read can't change before the update.
  await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${id}::uuid FOR UPDATE`;
  const found = await tx.appointment.findUnique({ where: { id }, select: appointmentSelect });
  const isOther = req.user!.role === Role.DOCTOR && found?.doctor.id !== req.user!.id;
  if (!found || isOther) throw new AppError(404, "NOT_FOUND", "Appointment not found");

  const before = toAppointment(found);
  const after = toAppointment(
    await tx.appointment.update({
      where: { id },
      data: { ...(await getData(before)), updatedBy: actor.userId },
      select: appointmentSelect,
    }),
  );
  const changes = changedFields(auditFields(before), auditFields(after));
  if (changes) {
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.UPDATE,
      entity: "appointment",
      entityId: id,
      changes,
    });
  }
  return after;
}

async function checkSlot(
  tx: Parameters<typeof unbookableReason>[0],
  doctorId: string,
  slotStart: Date,
) {
  const reason = await unbookableReason(tx, doctorId, slotStart);
  if (reason) throw new AppError(400, "SLOT_NOT_AVAILABLE", reason);
}

async function checkPatient(tx: Pick<Db, "patient">, id: string) {
  const patient = await tx.patient.findUnique({ where: { id }, select: { id: true } });
  if (!patient) throw new AppError(400, "INVALID_PATIENT", "Choose a registered patient");
}

/** The unique index refuses a second booking of a slot, even at the same moment. */
async function catchTaken<T>(book: () => Promise<T>) {
  try {
    return await book();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(409, "SLOT_TAKEN", "This time has just been booked. Choose another one");
    }
    throw err;
  }
}

function auditFields(appointment: Appointment) {
  const { id: _id, slotEnd: _slotEnd, doctor, patient, ...fields } = appointment;
  return { ...fields, doctor: doctor.name, patient: patient?.patientCode ?? null };
}
