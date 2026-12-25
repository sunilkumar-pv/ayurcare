import { z } from "zod";
import { appointmentSchema, appointmentStatusSchema, leaveSchema } from "./appointments.ts";

// Summary figures for admins and doctors (project-scope §8). Days, months and years are in Indian
// time. Appointment counts leave out cancelled ones.

export const adminDashboardSchema = z.object({
  /** Patients with an active treatment. */
  activePatients: z.number(),
  /** Registered before this year, according to the year in their patient ID. */
  oldPatients: z.number(),
  /** Registered this year. */
  newPatients: z.number(),
  doctors: z.object({
    count: z.number(),
    list: z.array(
      z.object({ id: z.uuid(), name: z.string(), specialization: z.string().nullable() }),
    ),
  }),
  appointments: z.object({
    today: z.number(),
    thisMonth: z.number(),
    thisYear: z.number(),
    /** Every status, including cancelled. */
    todayByStatus: z.record(appointmentStatusSchema, z.number()),
  }),
  /** Low ratings that no admin has reviewed yet. */
  ratingsToReview: z.number(),
  unreadEnquiries: z.number(),
});
export type AdminDashboard = z.infer<typeof adminDashboardSchema>;
export const adminDashboardResponseSchema = z.object({ data: adminDashboardSchema });
export type AdminDashboardResponse = z.infer<typeof adminDashboardResponseSchema>;

export const doctorDashboardSchema = z.object({
  /** In order of time, including cancelled ones. */
  todayAppointments: z.array(appointmentSchema),
  /** Patients whose active treatment belongs to this doctor, latest treatment first. */
  activePatients: z.object({
    count: z.number(),
    list: z.array(
      z.object({
        id: z.uuid(),
        patientCode: z.string(),
        name: z.string(),
        treatment: z.object({ title: z.string(), startDate: z.iso.date() }),
      }),
    ),
  }),
  /** The next leave days, soonest first. */
  upcomingLeave: z.array(leaveSchema),
});
export type DoctorDashboard = z.infer<typeof doctorDashboardSchema>;
export const doctorDashboardResponseSchema = z.object({ data: doctorDashboardSchema });
export type DoctorDashboardResponse = z.infer<typeof doctorDashboardResponseSchema>;
