import {
  addDays,
  type Appointment,
  AuditAction,
  BOOKING_WINDOW_DAYS,
  DEFAULT_SCHEDULE,
  Role,
  SLOT_MINUTES,
  todayInIndia,
} from "@ayurcare/shared";
import type { Prisma } from "../generated/prisma/client.ts";
import { writeAudit } from "./audit.ts";
import type { prisma } from "./prisma.ts";

// When doctors work, and which bookings that allows. Dates (YYYY-MM-DD) and times (HH:MM) are
// Indian time. Slots are stored in UTC.

type Db = Pick<
  typeof prisma,
  "$executeRaw" | "user" | "doctorSchedule" | "holiday" | "doctorLeave" | "appointment" | "auditLog"
>;
type Actor = { userId: string; ipAddress?: string | null };

const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000; // no daylight saving
const DAY_MS = 24 * 60 * 60 * 1000;
export const SLOT_MS = SLOT_MINUTES * 60 * 1000;

/** The time as "YYYY-MM-DD HH:MM" in India. */
export function indianTime(time: Date) {
  return new Date(time.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 16).replace("T", " ");
}
const slotAt = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);
const dateOf = (time: Date) => indianTime(time).slice(0, 10);

/** The first moment of a day in India, and of the next one. */
export function dayRange(date: string) {
  const start = slotAt(date, "00:00");
  return { gte: start, lt: new Date(start.getTime() + DAY_MS) };
}

const CALENDAR_LOCK = 4001; // any number, as long as nothing else uses it

/**
 * Take it first in a transaction that changes hours, leave, holidays or doctors. It waits for
 * bookings in progress and makes new ones wait, so none can slip in unflagged.
 */
export async function lockCalendar(db: Pick<Db, "$executeRaw">) {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(${CALENDAR_LOCK}::bigint)`;
}

/** Take it first when booking. Bookings don't wait for each other: the unique index decides. */
export async function lockForBooking(db: Pick<Db, "$executeRaw">) {
  await db.$executeRaw`SELECT pg_advisory_xact_lock_shared(${CALENDAR_LOCK}::bigint)`;
}

/** Gives a doctor the default hours, unless they already have some. */
export async function createDefaultSchedule(
  db: Pick<Db, "doctorSchedule">,
  doctorId: string,
  createdBy: string | null,
) {
  // `deletedAt: undefined` includes old hours: a doctor whose hours an admin removed keeps none.
  if (await db.doctorSchedule.findFirst({ where: { doctorId, deletedAt: undefined } })) return;
  await db.doctorSchedule.createMany({
    data: DEFAULT_SCHEDULE.map((session) => ({ ...session, doctorId, createdBy })),
  });
}

type Calendar = Awaited<ReturnType<typeof loadCalendar>>;

/** The hours and blocked days of these doctors, between two dates. */
export async function loadCalendar(db: Db, doctorIds: string[], from: string, to: string) {
  const date = { gte: new Date(from), lte: new Date(to) };
  const doctors = await db.user.findMany({
    where: {
      id: { in: doctorIds },
      role: Role.DOCTOR,
      OR: [{ banned: false }, { banned: null }],
    },
    select: { id: true },
  });
  const sessions = await db.doctorSchedule.findMany({
    where: { doctorId: { in: doctorIds } },
    orderBy: { startTime: "asc" },
  });
  const holidays = await db.holiday.findMany({ where: { date } });
  const leaves = await db.doctorLeave.findMany({ where: { doctorId: { in: doctorIds }, date } });
  const isoDate = (day: Date) => day.toISOString().slice(0, 10);
  return {
    activeDoctors: new Set(doctors.map((doctor) => doctor.id)),
    sessions,
    holidays: new Map(holidays.map((holiday) => [isoDate(holiday.date), holiday.name])),
    leaves: new Set(leaves.map((leave) => `${leave.doctorId} ${isoDate(leave.date)}`)),
  };
}

function sessionsOn(calendar: Calendar, doctorId: string, date: string) {
  const weekday = new Date(date).getUTCDay(); // 0 = Sunday, which never has sessions
  return calendar.sessions.filter((s) => s.doctorId === doctorId && s.weekday === weekday);
}

/** Why the doctor doesn't work on this day, or null when they do. */
export function closedReason(calendar: Calendar, doctorId: string, date: string) {
  if (!calendar.activeDoctors.has(doctorId)) return "This doctor isn't taking appointments";
  if (new Date(date).getUTCDay() === 0) return "Closed on Sundays";
  const holiday = calendar.holidays.get(date);
  if (holiday) return `Holiday: ${holiday}`;
  if (calendar.leaves.has(`${doctorId} ${date}`)) return "The doctor is on leave";
  if (sessionsOn(calendar, doctorId, date).length === 0) {
    return "The doctor doesn't work on this day";
  }
  return null;
}

/** The start of every slot in the doctor's hours, whether the day is blocked or not. */
export function slotsOn(calendar: Calendar, doctorId: string, date: string) {
  return sessionsOn(calendar, doctorId, date).flatMap(({ startTime, endTime, slotMinutes }) => {
    const slots: Date[] = [];
    const end = slotAt(date, endTime).getTime();
    const length = slotMinutes * 60 * 1000;
    for (let time = slotAt(date, startTime).getTime(); time + length <= end; time += length) {
      slots.push(new Date(time));
    }
    return slots;
  });
}

function notWorkingReason(calendar: Calendar, doctorId: string, slotStart: Date) {
  const date = dateOf(slotStart);
  const closed = closedReason(calendar, doctorId, date);
  if (closed) return closed;
  const slots = slotsOn(calendar, doctorId, date);
  return slots.some((slot) => slot.getTime() === slotStart.getTime())
    ? null
    : "This time is outside the doctor's hours";
}

/** Why a slot can't be booked now because of its time, or null. */
export function outsideWindowReason(slotStart: Date) {
  if (slotStart.getTime() <= Date.now()) return "This time has passed";
  if (dateOf(slotStart) > addDays(todayInIndia(), BOOKING_WINDOW_DAYS)) {
    return `Appointments can be booked up to ${BOOKING_WINDOW_DAYS} days ahead`;
  }
  return null;
}

/** Why this slot can't be booked, or null. Doesn't check whether it is already taken. */
export async function unbookableReason(db: Db, doctorId: string, slotStart: Date) {
  const date = dateOf(slotStart);
  const calendar = await loadCalendar(db, [doctorId], date, date);
  return outsideWindowReason(slotStart) ?? notWorkingReason(calendar, doctorId, slotStart);
}

export const appointmentSelect = {
  id: true,
  doctor: { select: { id: true, name: true } },
  patient: { select: { id: true, patientCode: true, name: true, phone: true } },
  callerName: true,
  callerPhone: true,
  slotStart: true,
  slotEnd: true,
  status: true,
  reason: true,
  needsReschedule: true,
  cancelReason: true,
} satisfies Prisma.AppointmentSelect;

type AppointmentRow = Prisma.AppointmentGetPayload<{ select: typeof appointmentSelect }>;

export function toAppointment(row: AppointmentRow): Appointment {
  return {
    ...row,
    slotStart: row.slotStart.toISOString(),
    slotEnd: row.slotEnd.toISOString(),
  };
}

/**
 * Checks the bookings from today on against the calendar again. Flags the ones the doctor can't
 * keep, and clears the flag of those they can keep after all. Returns the newly flagged ones.
 */
export async function flagAppointments(
  db: Db,
  actor: Actor,
  { doctorId, date }: { doctorId?: string; date?: string },
) {
  const today = todayInIndia();
  if (date && date < today) return [];
  const booked = await db.appointment.findMany({
    where: {
      doctorId,
      status: "BOOKED",
      slotStart: date ? dayRange(date) : { gte: dayRange(today).gte },
    },
    select: appointmentSelect,
    orderBy: { slotStart: "asc" },
  });
  const last = booked.at(-1);
  if (!last) return [];

  const doctorIds = [...new Set(booked.map((appointment) => appointment.doctor.id))];
  const calendar = await loadCalendar(db, doctorIds, today, dateOf(last.slotStart));
  const flagged: Appointment[] = [];
  for (const appointment of booked) {
    const reason = notWorkingReason(calendar, appointment.doctor.id, appointment.slotStart);
    const needsReschedule = reason !== null;
    if (needsReschedule === appointment.needsReschedule) continue;
    // Only while it is still booked: its status may have changed since it was read.
    const { count } = await db.appointment.updateMany({
      where: { id: appointment.id, status: "BOOKED", slotStart: appointment.slotStart },
      data: { needsReschedule, updatedBy: actor.userId },
    });
    if (count === 0) continue;
    await writeAudit(db, {
      ...actor,
      action: AuditAction.UPDATE,
      entity: "appointment",
      entityId: appointment.id,
      changes: { before: { needsReschedule: !needsReschedule }, after: { needsReschedule } },
    });
    if (needsReschedule) flagged.push(toAppointment({ ...appointment, needsReschedule }));
  }
  return flagged;
}
