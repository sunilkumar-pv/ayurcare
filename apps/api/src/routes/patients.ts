import express, { type Request, Router } from "express";
import {
  AuditAction,
  createPatientLoginSchema,
  createPatientSchema,
  type Patient,
  PATIENT_IMPORT_MAX_BYTES,
  patientImportQuerySchema,
  type PatientImportResponse,
  type PatientListItem,
  patientListQuerySchema,
  type PatientListResponse,
  type PatientResponse,
  type PossibleDuplicate,
  Role,
  updatePatientSchema,
} from "@ayurcare/shared";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client.ts";
import { changedFields, writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import { nextCode } from "../lib/id-sequence.ts";
import { importPatients } from "../lib/patient-import.ts";
import { patientAuditFields, patientData, toDateOnly } from "../lib/patients.ts";
import { normalizePhone } from "../lib/phone.ts";
import { prisma } from "../lib/prisma.ts";
import { createLogin } from "../lib/users.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";
import { clientIp } from "../middleware/client-ip.ts";
import { patientRecordsRouter } from "./patient-records.ts";

export const patientsRouter = Router();

patientsRouter.use(
  requireAuth,
  requirePasswordChanged,
  requireRole(Role.ADMIN, Role.DOCTOR, Role.STAFF),
);

const paramsSchema = z.object({ id: z.uuid() });
const notFound = () => new AppError(404, "NOT_FOUND", "Patient not found");

const patientSelect = {
  id: true,
  patientCode: true,
  name: true,
  dateOfBirth: true,
  gender: true,
  phone: true,
  email: true,
  address: true,
  emergencyContactName: true,
  emergencyContactPhone: true,
  consentGiven: true,
  consentAt: true,
  isLegacy: true,
  user: { select: { id: true, deletedAt: true } },
  createdAt: true,
} as const;

type PatientRow = Prisma.PatientGetPayload<{ select: typeof patientSelect }>;

/** A login that was deleted on the users page doesn't count: a new one can be created. */
function hasLogin({ user }: PatientRow) {
  return user !== null && user.deletedAt === null;
}

/** Staff only get the name, code and contact details (project-scope §3.1). */
function toPatient(patient: PatientRow, role: Role): Patient {
  return {
    id: patient.id,
    patientCode: patient.patientCode,
    name: patient.name,
    phone: patient.phone,
    email: patient.email,
    address: patient.address,
    emergencyContactName: patient.emergencyContactName,
    emergencyContactPhone: patient.emergencyContactPhone,
    hasLogin: hasLogin(patient),
    consentGiven: patient.consentGiven,
    details:
      role === Role.STAFF
        ? null
        : {
            dateOfBirth: toDateOnly(patient.dateOfBirth),
            gender: patient.gender,
            consentAt: patient.consentAt?.toISOString() ?? null,
            isLegacy: patient.isLegacy,
            createdAt: patient.createdAt.toISOString(),
          },
  };
}

patientsRouter.get("/", async (req, res) => {
  const { page, pageSize, q } = patientListQuerySchema.parse(req.query);
  const { where, orderBy } = searchSql(q);
  const [, patients, counts] = await prisma.$transaction([
    // How alike a misspelled name must be, from 0 to 1. At 0.3, "laxmi" finds Lakshmi.
    prisma.$queryRaw`SELECT set_config('pg_trgm.word_similarity_threshold', '0.3', true)`,
    prisma.$queryRaw<PatientListItem[]>`
      SELECT id, "patientCode", name, phone, email FROM patients
      WHERE ${where} ORDER BY ${orderBy}
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    prisma.$queryRaw<{ total: number }[]>`
      SELECT count(*)::int AS total FROM patients WHERE ${where}`,
  ]);
  const body: PatientListResponse = {
    data: patients,
    meta: { page, pageSize, total: counts[0]!.total },
  };
  res.json(body);
});

patientsRouter.post("/", requireRole(Role.ADMIN, Role.STAFF), async (req, res) => {
  const input = createPatientSchema.parse(req.body);
  const user = req.user!;
  const data = patientData(input);
  const { name, phone } = data;

  const patient = await prisma.$transaction(async (tx) => {
    // Comes first because it makes registrations wait for each other: when the form is sent twice
    // at once, the second one sees the first patient in the duplicate check.
    const patientCode = await nextCode(tx, "PATIENT");
    if (!input.confirmDuplicate) {
      const samePhone = await tx.patient.findMany({
        where: { phone },
        select: { id: true, patientCode: true, name: true },
      });
      const patients = samePhone.filter((p) => p.name.toLowerCase() === name.toLowerCase());
      if (patients.length > 0) {
        const details: PossibleDuplicate = { patients };
        throw new AppError(
          409,
          "POSSIBLE_DUPLICATE",
          "A patient with this name and phone number already exists",
          details,
        );
      }
    }

    const created = await tx.patient.create({
      data: {
        ...data,
        patientCode,
        consentGiven: true,
        consentAt: new Date(),
        consentRecordedBy: user.id,
        createdBy: user.id,
      },
      select: patientSelect,
    });
    await writeAudit(tx, {
      ...auditEntry(req, created.id),
      action: AuditAction.CREATE,
      changes: { after: patientAuditFields(created) },
    });
    return created;
  });
  const body: PatientResponse = { data: toPatient(patient, user.role) };
  res.status(201).json(body);
});

patientsRouter.post(
  "/import",
  requireRole(Role.ADMIN),
  express.raw({ type: "text/csv", limit: PATIENT_IMPORT_MAX_BYTES }),
  async (req, res) => {
    const { dryRun } = patientImportQuerySchema.parse(req.query);
    if (!Buffer.isBuffer(req.body)) {
      throw new AppError(400, "INVALID_FILE", "Choose a CSV file that isn't empty");
    }
    const data = await importPatients(req.body, {
      dryRun: dryRun === "true",
      userId: req.user!.id,
      ipAddress: clientIp(req.ip),
    });
    const body: PatientImportResponse = { data };
    res.json(body);
  },
);

patientsRouter.get("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const patient = await prisma.$transaction(async (tx) => {
    const found = await tx.patient.findUnique({ where: { id }, select: patientSelect });
    if (!found) throw notFound();
    await writeAudit(tx, { ...auditEntry(req, id), action: AuditAction.VIEW });
    return found;
  });
  const body: PatientResponse = { data: toPatient(patient, req.user!.role) };
  res.json(body);
});

patientsRouter.patch("/:id", requireRole(Role.ADMIN), async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const input = updatePatientSchema.parse(req.body);
  const patient = await prisma.$transaction(async (tx) => {
    const before = await lockPatient(tx, id);
    const after = await tx.patient.update({
      where: { id },
      data: { ...patientData(input), updatedBy: req.user!.id },
      select: patientSelect,
    });
    const changes = changedFields(patientAuditFields(before), patientAuditFields(after));
    // Saving a form without changing anything isn't worth an entry.
    if (changes) {
      await writeAudit(tx, { ...auditEntry(req, id), action: AuditAction.UPDATE, changes });
    }
    return after;
  });
  const body: PatientResponse = { data: toPatient(patient, req.user!.role) };
  res.json(body);
});

patientsRouter.delete("/:id", requireRole(Role.ADMIN), async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const deleted = { deletedAt: new Date(), deletedBy: req.user!.id };
  await prisma.$transaction(async (tx) => {
    const patient = await lockPatient(tx, id);
    await tx.patient.update({ where: { id }, data: deleted });
    await writeAudit(tx, {
      ...auditEntry(req, id),
      action: AuditAction.DELETE,
      changes: { before: patientAuditFields(patient) },
    });

    // Their login goes too, so a deleted patient can't sign in.
    if (!patient.user || !hasLogin(patient)) return;
    const userId = patient.user.id;
    const user = await tx.user.update({
      where: { id: userId },
      data: { ...deleted, banned: true, banExpires: null },
      select: { name: true, email: true },
    });
    await tx.session.deleteMany({ where: { userId } });
    await writeAudit(tx, {
      ...auditEntry(req, userId),
      entity: "user",
      action: AuditAction.DELETE,
      changes: { before: user },
    });
  });
  res.status(204).end();
});

/** For patients imported without consent. Everyone else gives it when they are registered. */
patientsRouter.post("/:id/consent", requireRole(Role.ADMIN, Role.STAFF), async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const userId = req.user!.id;
  const patient = await prisma.$transaction(async (tx) => {
    const before = await lockPatient(tx, id);
    if (before.consentGiven) {
      throw new AppError(409, "CONSENT_EXISTS", "This patient's consent is already recorded");
    }
    const after = await tx.patient.update({
      where: { id },
      data: {
        consentGiven: true,
        consentAt: new Date(),
        consentRecordedBy: userId,
        updatedBy: userId,
      },
      select: patientSelect,
    });
    await writeAudit(tx, {
      ...auditEntry(req, id),
      action: AuditAction.UPDATE,
      changes: changedFields(patientAuditFields(before), patientAuditFields(after)),
    });
    return after;
  });
  const body: PatientResponse = { data: toPatient(patient, req.user!.role) };
  res.json(body);
});

patientsRouter.post("/:id/login", requireRole(Role.ADMIN, Role.STAFF), async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const { email } = createPatientLoginSchema.parse(req.body);
  const adminOrStaffId = req.user!.id;
  const patient = await prisma.$transaction(async (tx) => {
    // The lock stops two requests from each creating a login.
    const target = await lockPatient(tx, id);
    if (hasLogin(target)) {
      throw new AppError(409, "LOGIN_EXISTS", "This patient already has a login");
    }
    // Better Auth saves the user itself, outside this transaction, so it comes after the checks.
    const userId = await createLogin({ name: target.name, email, role: Role.PATIENT });
    const user = await tx.user.update({
      where: { id: userId },
      data: { phone: target.phone, createdBy: adminOrStaffId },
      select: { name: true, email: true, phone: true, role: true },
    });
    const updated = await tx.patient.update({
      where: { id },
      data: { userId, updatedBy: adminOrStaffId },
      select: patientSelect,
    });
    await writeAudit(tx, {
      ...auditEntry(req, userId),
      entity: "user",
      action: AuditAction.CREATE,
      changes: { after: user },
    });
    await writeAudit(tx, {
      ...auditEntry(req, id),
      action: AuditAction.UPDATE,
      changes: { after: { login: "created" } },
    });
    return updated;
  });
  const body: PatientResponse = { data: toPatient(patient, req.user!.role) };
  res.status(201).json(body);
});

// Clinical records. Comes last, so its stricter role check doesn't apply to the routes above.
patientsRouter.use("/:id", requireRole(Role.ADMIN, Role.DOCTOR), patientRecordsRouter);

/** Reads the patient and locks the row, so what was read can't change before the update. */
async function lockPatient(tx: Pick<typeof prisma, "$queryRaw" | "patient">, id: string) {
  await tx.$queryRaw`SELECT id FROM patients WHERE id = ${id}::uuid FOR UPDATE`;
  const patient = await tx.patient.findUnique({ where: { id }, select: patientSelect });
  if (!patient) throw notFound();
  return patient;
}

/** Raw SQL because Prisma can't search by similarity, so it must skip deleted patients itself. */
function searchSql(q = "") {
  if (!q) {
    return {
      where: Prisma.sql`"deletedAt" IS NULL`,
      orderBy: Prisma.sql`"createdAt" DESC, id`,
    };
  }
  const pattern = q.replace(/[\\%_]/g, "\\$&"); // so that % and _ are ordinary characters
  const contains = `%${pattern}%`;
  const matches = [
    Prisma.sql`name ILIKE ${contains}`,
    Prisma.sql`${q} <% name`,
    Prisma.sql`"patientCode" LIKE ${`${pattern}%`}`,
    Prisma.sql`email LIKE ${`${pattern.toLowerCase()}%`}`,
  ];
  const phone = normalizePhone(q).replace(/^\+91/, "");
  if (/^\+?\d+$/.test(phone)) matches.push(Prisma.sql`phone LIKE ${`${phone}%`}`);
  return {
    where: Prisma.sql`"deletedAt" IS NULL AND (${Prisma.join(matches, " OR ")})`,
    // Names that contain the text come before names that only look like it.
    orderBy: Prisma.sql`name ILIKE ${contains} DESC, word_similarity(${q}, name) DESC, name, id`,
  };
}

function auditEntry(req: Request, entityId: string) {
  return { userId: req.user!.id, ipAddress: clientIp(req.ip), entity: "patient", entityId };
}
