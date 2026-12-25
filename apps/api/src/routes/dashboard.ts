import { Router } from "express";
import {
  addDays,
  type AdminDashboardResponse,
  type DoctorDashboardResponse,
  Role,
  todayInIndia,
} from "@ayurcare/shared";
import { appointmentSelect, dayRange, toAppointment } from "../lib/calendar.ts";
import { prisma } from "../lib/prisma.ts";
import { needsReviewWhere } from "../lib/ratings.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth, requirePasswordChanged);

const UPCOMING_LEAVE_DAYS = 5;

/** From the start of one day in India up to the start of another. */
const between = (from: string, to: string) => ({ gte: dayRange(from).gte, lt: dayRange(to).gte });

dashboardRouter.get("/admin", requireRole(Role.ADMIN), async (_req, res) => {
  const today = todayInIndia();
  const year = today.slice(0, 4);
  const monthStart = `${today.slice(0, 7)}-01`;
  const nextMonthStart = `${addDays(monthStart, 31).slice(0, 7)}-01`;
  const countAppointments = (slotStart: { gte: Date; lt: Date }) =>
    prisma.appointment.count({ where: { slotStart, status: { not: "CANCELLED" } } });

  const [
    activePatients,
    patients,
    newPatients,
    doctors,
    thisMonth,
    thisYear,
    statuses,
    ratingsToReview,
    unreadEnquiries,
  ] = await Promise.all([
    prisma.patient.count({
      where: { treatments: { some: { status: "ACTIVE", deletedAt: null } } },
    }),
    prisma.patient.count(),
    // By the ID, not `createdAt`: for patients from the paper records that is the import date.
    prisma.patient.count({ where: { patientCode: { startsWith: `${year}-` } } }),
    prisma.user.findMany({
      where: { role: Role.DOCTOR, OR: [{ banned: false }, { banned: null }] },
      select: { id: true, name: true, doctorProfile: { select: { specialization: true } } },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    countAppointments(between(monthStart, nextMonthStart)),
    countAppointments(between(`${year}-01-01`, `${Number(year) + 1}-01-01`)),
    // groupBy doesn't skip soft-deleted rows by itself (see lib/prisma.ts).
    prisma.appointment.groupBy({
      by: ["status"],
      where: { slotStart: dayRange(today), deletedAt: null },
      _count: true,
    }),
    prisma.rating.count({ where: needsReviewWhere }),
    prisma.enquiry.count({ where: { isRead: false } }),
  ]);

  const todayByStatus = { BOOKED: 0, ARRIVED: 0, COMPLETED: 0, CANCELLED: 0, NO_SHOW: 0 };
  let todayCount = 0;
  for (const { status, _count } of statuses) {
    todayByStatus[status] = _count;
    if (status !== "CANCELLED") todayCount += _count;
  }
  const body: AdminDashboardResponse = {
    data: {
      activePatients,
      oldPatients: patients - newPatients,
      newPatients,
      doctors: {
        count: doctors.length,
        list: doctors.map(({ id, name, doctorProfile }) => ({
          id,
          name,
          specialization: doctorProfile?.specialization ?? null,
        })),
      },
      appointments: { today: todayCount, thisMonth, thisYear, todayByStatus },
      ratingsToReview,
      unreadEnquiries,
    },
  };
  res.json(body);
});

dashboardRouter.get("/doctor", requireRole(Role.DOCTOR), async (req, res) => {
  const doctorId = req.user!.id;
  const today = todayInIndia();
  const [appointments, treatments, leaves] = await Promise.all([
    prisma.appointment.findMany({
      where: { doctorId, slotStart: dayRange(today) },
      select: appointmentSelect,
      orderBy: [{ slotStart: "asc" }, { id: "asc" }],
    }),
    // One row per patient: a patient has only one active treatment.
    prisma.treatment.findMany({
      where: { doctorId, status: "ACTIVE", patient: { deletedAt: null } },
      select: {
        title: true,
        startDate: true,
        patient: { select: { id: true, patientCode: true, name: true } },
      },
      orderBy: [{ startDate: "desc" }, { id: "asc" }],
    }),
    prisma.doctorLeave.findMany({
      where: { doctorId, date: { gte: new Date(today) } },
      select: { id: true, date: true, reason: true },
      orderBy: { date: "asc" },
      take: UPCOMING_LEAVE_DAYS,
    }),
  ]);
  const isoDate = (date: Date) => date.toISOString().slice(0, 10);
  const body: DoctorDashboardResponse = {
    data: {
      todayAppointments: appointments.map(toAppointment),
      activePatients: {
        count: treatments.length,
        list: treatments.map(({ patient, title, startDate }) => ({
          ...patient,
          treatment: { title, startDate: isoDate(startDate) },
        })),
      },
      upcomingLeave: leaves.map((leave) => ({ ...leave, date: isoDate(leave.date) })),
    },
  };
  res.json(body);
});
