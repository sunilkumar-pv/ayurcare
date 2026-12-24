import { Router } from "express";
import {
  AuditAction,
  type Doctor,
  type DoctorListResponse,
  doctorProfileSchema,
  type DoctorResponse,
  paginationQuerySchema,
  Role,
} from "@ayurcare/shared";
import { z } from "zod";
import type { Prisma } from "../generated/prisma/client.ts";
import { changedFields, writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";
import { clientIp } from "../middleware/client-ip.ts";
import { doctorCalendarRouter } from "./doctor-calendar.ts";

export const doctorsRouter = Router();

doctorsRouter.use(requireAuth, requirePasswordChanged);

const paramsSchema = z.object({ userId: z.uuid() });

const profileSelect = {
  qualification: true,
  specialization: true,
  registrationNo: true,
  bio: true,
  yearsOfExperience: true,
} as const;
// Every logged-in user can read this, so it leaves out the email and phone number.
const doctorSelect = { id: true, name: true, doctorProfile: { select: profileSelect } } as const;

function toDoctor(user: Prisma.UserGetPayload<{ select: typeof doctorSelect }>): Doctor {
  return { id: user.id, name: user.name, profile: user.doctorProfile };
}

doctorsRouter.get("/", async (req, res) => {
  const { page, pageSize } = paginationQuerySchema.parse(req.query);
  // Active doctors only. `banned` can be null, which counts as active.
  const where = { role: Role.DOCTOR, OR: [{ banned: false }, { banned: null }] };
  const [doctors, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: doctorSelect,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.count({ where }),
  ]);
  const body: DoctorListResponse = {
    data: doctors.map(toDoctor),
    meta: { page, pageSize, total },
  };
  res.json(body);
});

doctorsRouter.put("/:userId/profile", requireRole(Role.ADMIN), async (req, res) => {
  const { userId } = paramsSchema.parse(req.params);
  const input = doctorProfileSchema.parse(req.body);
  const adminId = req.user!.id;
  const data = {
    qualification: input.qualification || null,
    specialization: input.specialization || null,
    registrationNo: input.registrationNo || null,
    bio: input.bio || null,
    yearsOfExperience: input.yearsOfExperience,
  };

  const doctor = await prisma.$transaction(async (tx) => {
    // Lock the user, so two saves can't both create a profile or log an outdated "before".
    await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId}::uuid FOR UPDATE`;
    const user = await tx.user.findFirst({
      where: { id: userId, role: Role.DOCTOR },
      select: doctorSelect,
    });
    if (!user) throw new AppError(404, "NOT_FOUND", "Doctor not found");

    const profile = await tx.doctorProfile.upsert({
      where: { userId },
      create: { ...data, userId, createdBy: adminId },
      update: { ...data, updatedBy: adminId },
      select: profileSelect,
    });
    const before = user.doctorProfile;
    const changes = before ? changedFields(before, profile) : { after: profile };
    if (changes) {
      await writeAudit(tx, {
        userId: adminId,
        ipAddress: clientIp(req.ip),
        action: before ? AuditAction.UPDATE : AuditAction.CREATE,
        entity: "doctor_profile",
        entityId: userId, // the doctor's user id, so the log can show the name
        changes,
      });
    }
    return { ...user, doctorProfile: profile };
  });
  const body: DoctorResponse = { data: toDoctor(doctor) };
  res.json(body);
});

doctorsRouter.use("/:id", requireRole(Role.ADMIN, Role.DOCTOR, Role.STAFF), doctorCalendarRouter);
