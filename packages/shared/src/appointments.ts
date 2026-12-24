import { z } from "zod";
import { optionalText, paginationQuerySchema, PHONE_PATTERN, todayInIndia } from "./common.ts";

// Doctors' hours, blocked days and bookings (project-scope §6). Dates and times of day are Indian
// time. `slotStart` is an ISO time in UTC.

export const SLOT_MINUTES = 30;
export const BOOKING_WINDOW_DAYS = 60;
/** 1 to 6. Closed on Sundays. */
export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** The YYYY-MM-DD date a number of days later, or earlier when negative. */
export function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const doctorRefSchema = z.object({ id: z.uuid(), name: z.string() });
const upcomingDateSchema = z.iso
  .date({ error: "Enter a valid date", abort: true })
  .refine((date) => date >= todayInIndia() && date <= addDays(todayInIndia(), 730), {
    error: "Enter a date from today up to two years ahead",
  });

// Appointments

export const AppointmentStatus = {
  BOOKED: "BOOKED",
  ARRIVED: "ARRIVED",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
  NO_SHOW: "NO_SHOW",
} as const;
export type AppointmentStatus = (typeof AppointmentStatus)[keyof typeof AppointmentStatus];
export const appointmentStatusSchema = z.enum(AppointmentStatus);

/** What each status can change to. The others are final. */
export const NEXT_STATUSES: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  BOOKED: ["ARRIVED", "CANCELLED", "NO_SHOW"],
  ARRIVED: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export const appointmentSchema = z.object({
  id: z.uuid(),
  doctor: doctorRefSchema,
  /** null for a caller who isn't linked to a patient. */
  patient: z
    .object({ id: z.uuid(), patientCode: z.string(), name: z.string(), phone: z.string() })
    .nullable(),
  callerName: z.string().nullable(),
  callerPhone: z.string().nullable(),
  slotStart: z.iso.datetime(),
  slotEnd: z.iso.datetime(),
  status: appointmentStatusSchema,
  reason: z.string().nullable(),
  /** The doctor no longer works at this time. */
  needsReschedule: z.boolean(),
  cancelReason: z.string().nullable(),
});
export type Appointment = z.infer<typeof appointmentSchema>;
export const appointmentResponseSchema = z.object({ data: appointmentSchema });
export type AppointmentResponse = z.infer<typeof appointmentResponseSchema>;
export const appointmentListResponseSchema = z.object({
  data: z.array(appointmentSchema),
  meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number() }),
});
export type AppointmentListResponse = z.infer<typeof appointmentListResponseSchema>;

export const appointmentListQuerySchema = paginationQuerySchema.extend({
  date: z.iso.date().optional(),
  doctorId: z.uuid().optional(),
  status: appointmentStatusSchema.optional(),
  needsReschedule: z.enum(["true", "false"]).optional(),
});

/** Either a registered patient, or the name and phone number of a caller. */
export const createAppointmentSchema = z.object({
  doctorId: z.uuid("Choose a doctor"),
  slotStart: z.iso.datetime("Choose a time"),
  booker: z.discriminatedUnion("type", [
    z.object({ type: z.literal("PATIENT"), patientId: z.uuid("Choose a patient") }),
    z.object({
      type: z.literal("CALLER"),
      name: z.string().trim().min(1, "Enter a name").max(100, "Use at most 100 characters"),
      phone: z.string().trim().regex(PHONE_PATTERN, "Enter a valid phone number"),
    }),
  ]),
  reason: optionalText(500),
});
export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;

export const rescheduleAppointmentSchema = z.object({
  /** Another doctor. Without it, the doctor stays the same. */
  doctorId: z.uuid("Choose a doctor").optional(),
  slotStart: z.iso.datetime("Choose a time"),
});
export type RescheduleAppointmentInput = z.infer<typeof rescheduleAppointmentSchema>;

export const appointmentStatusInputSchema = z.object({
  status: appointmentStatusSchema,
  /** Only saved when cancelling. */
  cancelReason: optionalText(500).optional(),
});

export const linkPatientSchema = z.object({ patientId: z.uuid("Choose a patient") });

/** Bookings that a changed calendar has just made impossible. They are flagged to reschedule. */
const affected = { affected: z.array(appointmentSchema) };

// Schedules

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):(00|30)$/, "Enter a time on the hour or half hour");
export const scheduleSessionSchema = z
  .object({
    weekday: z.number().int().min(1).max(WEEKDAYS.length),
    startTime: timeSchema,
    endTime: timeSchema,
  })
  // HH:MM times can be compared as text.
  .refine((session) => session.startTime < session.endTime, {
    error: "Each session must end after it starts",
  });
export type ScheduleSession = z.infer<typeof scheduleSessionSchema>;

/** For new doctors: Monday to Saturday, 10:00 to 14:00 and 17:00 to 20:00. */
export const DEFAULT_SCHEDULE: ScheduleSession[] = WEEKDAYS.flatMap((_day, index) => [
  { weekday: index + 1, startTime: "10:00", endTime: "14:00" },
  { weekday: index + 1, startTime: "17:00", endTime: "20:00" },
]);

export const scheduleInputSchema = z.object({
  sessions: z
    .array(scheduleSessionSchema)
    .max(50)
    .refine(
      (sessions) =>
        !sessions.some((a, i) =>
          sessions
            .slice(i + 1)
            .some(
              (b) => a.weekday === b.weekday && a.startTime < b.endTime && b.startTime < a.endTime,
            ),
        ),
      { error: "Two sessions on the same day overlap" },
    ),
});
export type ScheduleInput = z.infer<typeof scheduleInputSchema>;

const scheduleSchema = z.object({
  doctor: doctorRefSchema,
  /** In order of day and time. */
  sessions: z.array(z.object({ weekday: z.number(), startTime: z.string(), endTime: z.string() })),
});
export const scheduleResponseSchema = z.object({ data: scheduleSchema });
export type ScheduleResponse = z.infer<typeof scheduleResponseSchema>;
export const scheduleSavedResponseSchema = scheduleResponseSchema.extend(affected);
export type ScheduleSavedResponse = z.infer<typeof scheduleSavedResponseSchema>;

// Holidays

export const holidayListQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});
export const holidayInputSchema = z.object({
  date: upcomingDateSchema,
  name: z.string().trim().min(1, "Enter a name").max(100, "Use at most 100 characters"),
});
export type HolidayInput = z.infer<typeof holidayInputSchema>;
export const holidaySchema = z.object({ id: z.uuid(), date: z.iso.date(), name: z.string() });
export type Holiday = z.infer<typeof holidaySchema>;
export const holidayListResponseSchema = z.object({ data: z.array(holidaySchema) });
export type HolidayListResponse = z.infer<typeof holidayListResponseSchema>;
export const holidaySavedResponseSchema = z.object({ data: holidaySchema, ...affected });
export type HolidaySavedResponse = z.infer<typeof holidaySavedResponseSchema>;

// Leave

export const leaveInputSchema = z.object({ date: upcomingDateSchema, reason: optionalText(200) });
export type LeaveInput = z.infer<typeof leaveInputSchema>;
export const leaveSchema = z.object({
  id: z.uuid(),
  date: z.iso.date(),
  reason: z.string().nullable(),
});
export type Leave = z.infer<typeof leaveSchema>;
/** From today on, soonest first. */
export const leaveListResponseSchema = z.object({ data: z.array(leaveSchema) });
export type LeaveListResponse = z.infer<typeof leaveListResponseSchema>;
export const leaveSavedResponseSchema = z.object({ data: leaveSchema, ...affected });
export type LeaveSavedResponse = z.infer<typeof leaveSavedResponseSchema>;

// Slots

export const slotsQuerySchema = z.object({ date: z.iso.date() });
export const slotStatusSchema = z.enum(["AVAILABLE", "BOOKED", "BLOCKED"]);
export type SlotStatus = z.infer<typeof slotStatusSchema>;
export const slotsResponseSchema = z.object({
  data: z.object({
    /** Why nothing can be booked on this day, or null. */
    closedReason: z.string().nullable(),
    slots: z.array(z.object({ slotStart: z.iso.datetime(), status: slotStatusSchema })),
  }),
});
export type SlotsResponse = z.infer<typeof slotsResponseSchema>;
