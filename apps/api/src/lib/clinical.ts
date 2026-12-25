import type { Request } from "express";
import {
  type Attachment,
  AuditAction,
  type Baseline,
  type BaselineInput,
  type Prescription,
  type PrescriptionDetails,
  type PrescriptionInput,
  Role,
  type TherapySession,
  type Treatment,
  type UpdateVisitInput,
  type Visit,
} from "@ayurcare/shared";
import { Prisma } from "../generated/prisma/client.ts";
import { clientIp } from "../middleware/client-ip.ts";
import { writeAudit } from "./audit.ts";
import { AppError } from "./errors.ts";
import { toDateOnly } from "./patients.ts";
import type { prisma } from "./prisma.ts";

// What the clinical routes share: which fields to read, how they are sent to the browser, and
// lookups that also check the patient. Reads through `prisma` skip deleted rows, but relations
// don't, so they are filtered here.

type Db = Pick<
  typeof prisma,
  "$queryRaw" | "patient" | "user" | "treatment" | "visit" | "prescription" | "auditLog"
>;

export const recordNotFound = (record: string) =>
  new AppError(404, "NOT_FOUND", `${record} not found`);

/** The user and address for an audit entry. */
export function auditActor(req: Request) {
  return { userId: req.user!.id, ipAddress: clientIp(req.ip) };
}

/** Saved form text: an empty string becomes null, and a field that wasn't sent stays undefined. */
export const textOrNull = (value?: string) => (value === undefined ? undefined : value || null);

/** Only for dates that can't be null in the database. */
const dateOnly = (date: Date) => date.toISOString().slice(0, 10);
export const toDate = (date?: string) => (date === undefined ? undefined : new Date(date));

/**
 * Checks that the patient exists and locks the row, so changes to one patient's records wait for
 * each other. The patient can't be deleted in the meantime either.
 */
export async function lockPatient(db: Db, id: string) {
  await db.$queryRaw`SELECT id FROM patients WHERE id = ${id}::uuid FOR UPDATE`;
  const patient = await db.patient.findUnique({ where: { id }, select: { id: true } });
  if (!patient) throw recordNotFound("Patient");
}

/** Doctors record their own work. An admin must say which doctor it was. */
export async function recordingDoctorId(db: Db, req: Request, doctorId?: string) {
  const user = req.user!;
  if (user.role === Role.DOCTOR) return user.id;
  const doctor =
    doctorId &&
    (await db.user.findFirst({
      where: { id: doctorId, role: Role.DOCTOR, OR: [{ banned: false }, { banned: null }] },
      select: { id: true },
    }));
  if (!doctor) throw new AppError(400, "DOCTOR_REQUIRED", "Choose a doctor");
  return doctor.id;
}

/** Records can only refer to a treatment of the same patient. */
export async function checkTreatment(db: Db, patientId: string, id?: string | null) {
  if (!id) return;
  const found = await db.treatment.findFirst({ where: { id, patientId }, select: { id: true } });
  if (!found) throw new AppError(400, "INVALID_TREATMENT", "Choose a treatment of this patient");
}

/** Records can only refer to a visit of the same patient. */
export async function checkVisit(db: Db, patientId: string, id?: string | null) {
  if (!id) return;
  const found = await db.visit.findFirst({ where: { id, patientId }, select: { id: true } });
  if (!found) throw new AppError(400, "INVALID_VISIT", "Choose a visit of this patient");
}

const doctorRef = { select: { id: true, name: true } } as const;
/** A record of a deleted patient can't be opened. */
export const patientNotDeleted = { patient: { deletedAt: null } } as const;

// Baseline

export const baselineSelect = {
  heightCm: true,
  weightKg: true,
  bloodGroup: true,
  medicalHistory: true,
  familyHistory: true,
  lifestyle: true,
  diet: true,
  allergies: true,
  prakriti: true,
} satisfies Prisma.PatientBaselineSelect;

type BaselineRow = Prisma.PatientBaselineGetPayload<{ select: typeof baselineSelect }>;

export function toBaseline(row: BaselineRow): Baseline {
  // Only values from BLOOD_GROUPS are ever saved.
  return { ...row, bloodGroup: row.bloodGroup as Baseline["bloodGroup"] };
}

export function baselineData(input: BaselineInput) {
  return {
    ...input,
    medicalHistory: input.medicalHistory || null,
    familyHistory: input.familyHistory || null,
    lifestyle: input.lifestyle || null,
    diet: input.diet || null,
    allergies: input.allergies || null,
  };
}

// Treatments

export const treatmentSelect = {
  id: true,
  title: true,
  doctor: doctorRef,
  startDate: true,
  endDate: true,
  status: true,
} satisfies Prisma.TreatmentSelect;

type TreatmentRow = Prisma.TreatmentGetPayload<{ select: typeof treatmentSelect }>;

export function toTreatment(row: TreatmentRow): Treatment {
  return { ...row, startDate: dateOnly(row.startDate), endDate: toDateOnly(row.endDate) };
}

export function treatmentAuditFields(treatment: Treatment) {
  const { id: _id, doctor, ...fields } = treatment;
  return { ...fields, doctor: doctor.name };
}

// Prescriptions

export const prescriptionSelect = {
  id: true,
  visitId: true,
  notes: true,
  items: {
    where: { deletedAt: null },
    orderBy: { sortOrder: "asc" },
    select: {
      medicineName: true,
      dosage: true,
      timing: true,
      foodRelation: true,
      anupana: true,
      durationDays: true,
      instructions: true,
    },
  },
} satisfies Prisma.PrescriptionSelect;

/** Everything the printed prescription shows. */
export const prescriptionDetailsSelect = {
  ...prescriptionSelect,
  visit: {
    select: {
      visitCode: true,
      visitDate: true,
      patient: {
        select: { id: true, patientCode: true, name: true, dateOfBirth: true, gender: true },
      },
      doctor: {
        select: {
          id: true,
          name: true,
          doctorProfile: { select: { qualification: true, registrationNo: true } },
        },
      },
    },
  },
} satisfies Prisma.PrescriptionSelect;

type PrescriptionDetailsRow = Prisma.PrescriptionGetPayload<{
  select: typeof prescriptionDetailsSelect;
}>;

export function toPrescriptionDetails(row: PrescriptionDetailsRow): PrescriptionDetails {
  const { visit, ...prescription } = row;
  const { patient, doctor } = visit;
  return {
    ...prescription,
    visit: { visitCode: visit.visitCode, visitDate: dateOnly(visit.visitDate) },
    patient: { ...patient, dateOfBirth: toDateOnly(patient.dateOfBirth) },
    doctor: {
      id: doctor.id,
      name: doctor.name,
      qualification: doctor.doctorProfile?.qualification ?? null,
      registrationNo: doctor.doctorProfile?.registrationNo ?? null,
    },
  };
}

export function prescriptionAuditFields({ notes, items }: Prescription) {
  return { notes, items };
}

export function prescriptionItemRows(items: PrescriptionInput["items"], createdBy: string) {
  return items.map((item, sortOrder) => ({
    ...item,
    anupana: item.anupana || null,
    instructions: item.instructions || null,
    sortOrder,
    createdBy,
  }));
}

export async function createPrescription(
  db: Db,
  req: Request,
  visitId: string,
  input: PrescriptionInput,
): Promise<Prescription> {
  const actor = auditActor(req);
  const created = await db.prescription.create({
    data: {
      visitId,
      notes: input.notes || null,
      createdBy: actor.userId,
      items: { create: prescriptionItemRows(input.items, actor.userId) },
    },
    select: prescriptionSelect,
  });
  await writeAudit(db, {
    ...actor,
    action: AuditAction.CREATE,
    entity: "prescription",
    entityId: created.id,
    changes: { after: prescriptionAuditFields(created) },
  });
  return created;
}

/** Soft-deletes a prescription. Its items stay as they are: they are only read through it. */
export async function deletePrescription(db: Db, req: Request, prescription: Prescription) {
  const actor = auditActor(req);
  await db.prescription.update({
    where: { id: prescription.id },
    data: { deletedAt: new Date(), deletedBy: actor.userId },
  });
  await writeAudit(db, {
    ...actor,
    action: AuditAction.DELETE,
    entity: "prescription",
    entityId: prescription.id,
    changes: { before: prescriptionAuditFields(prescription) },
  });
}

// Attachments

export const attachmentSelect = {
  id: true,
  visitId: true,
  category: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  createdAt: true,
} satisfies Prisma.AttachmentSelect;

type AttachmentRow = Prisma.AttachmentGetPayload<{ select: typeof attachmentSelect }>;

export function toAttachment(row: AttachmentRow): Attachment {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

export function attachmentAuditFields(attachment: AttachmentRow) {
  const { category, fileName, mimeType, sizeBytes, visitId } = attachment;
  return { category, fileName, mimeType, sizeBytes, visitId };
}

// Visits

export const visitSelect = {
  id: true,
  visitCode: true,
  patientId: true,
  doctor: doctorRef,
  treatment: { select: { id: true, title: true } },
  visitDate: true,
  complaints: true,
  findings: true,
  diagnosis: true,
  notes: true,
  weightKg: true,
  bpSystolic: true,
  bpDiastolic: true,
  pulse: true,
  temperature: true,
  vikriti: true,
  doshaVata: true,
  doshaPitta: true,
  doshaKapha: true,
  nadiPariksha: true,
  prescriptions: { where: { deletedAt: null }, select: prescriptionSelect },
  attachments: {
    where: { deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: attachmentSelect,
  },
} satisfies Prisma.VisitSelect;

type VisitRow = Prisma.VisitGetPayload<{ select: typeof visitSelect }>;

export function toVisit({ prescriptions, attachments, ...row }: VisitRow): Visit {
  return {
    ...row,
    visitDate: dateOnly(row.visitDate),
    prescription: prescriptions[0] ?? null, // there is never more than one
    attachments: attachments.map(toAttachment),
  };
}

/** Leaves out the prescription and attachments, which have their own entries. */
export function visitAuditFields(visit: Visit) {
  const {
    id: _id,
    patientId: _patientId,
    prescription: _rx,
    attachments: _files,
    doctor,
    treatment,
    ...fields
  } = visit;
  return { ...fields, doctor: doctor.name, treatment: treatment?.title ?? null };
}

/** The optional fields of the visit form, as they are saved. */
export function visitData(input: UpdateVisitInput) {
  return {
    treatmentId: input.treatmentId,
    findings: textOrNull(input.findings),
    diagnosis: textOrNull(input.diagnosis),
    notes: textOrNull(input.notes),
    weightKg: input.weightKg,
    bpSystolic: input.bpSystolic,
    bpDiastolic: input.bpDiastolic,
    pulse: input.pulse,
    temperature: input.temperature,
    vikriti: input.vikriti,
    doshaVata: input.doshaVata,
    doshaPitta: input.doshaPitta,
    doshaKapha: input.doshaKapha,
    nadiPariksha: textOrNull(input.nadiPariksha),
  };
}

// Therapy sessions

export const therapySessionSelect = {
  id: true,
  treatment: { select: { id: true, title: true } },
  visitId: true,
  therapyType: true,
  sessionDate: true,
  durationMinutes: true,
  notes: true,
} satisfies Prisma.TherapySessionSelect;

type TherapySessionRow = Prisma.TherapySessionGetPayload<{ select: typeof therapySessionSelect }>;

export function toTherapySession(row: TherapySessionRow): TherapySession {
  return { ...row, sessionDate: dateOnly(row.sessionDate) };
}

export function therapySessionAuditFields(session: TherapySession) {
  const { id: _id, treatment, ...fields } = session;
  return { ...fields, treatment: treatment.title };
}
