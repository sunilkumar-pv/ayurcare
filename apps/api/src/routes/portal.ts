import { type Request, Router } from "express";
import {
  AuditAction,
  type MyPrescriptionListResponse,
  type MyTreatment,
  type MyTreatmentListResponse,
  type MyTreatmentResponse,
  paginationQuerySchema,
  type PrescriptionDetailsResponse,
  ratingInputSchema,
  Role,
} from "@ayurcare/shared";
import { z } from "zod";
import type { Prisma } from "../generated/prisma/client.ts";
import { writeAudit } from "../lib/audit.ts";
import {
  auditActor,
  prescriptionDetailsSelect,
  recordNotFound,
  toPrescriptionDetails,
} from "../lib/clinical.ts";
import { AppError } from "../lib/errors.ts";
import { toDateOnly } from "../lib/patients.ts";
import { prescriptionPdf } from "../lib/prescription-pdf.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

// What patients can see of their own record: only prescriptions, and
// their completed treatments (without the title) to rate them.
export const portalRouter = Router();

portalRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.PATIENT));

const paramsSchema = z.object({ id: z.uuid() });

/** Every query here must use this, so a patient never reaches someone else's prescription. */
const ownPrescriptions = (req: Request) => ({
  visit: { deletedAt: null, patient: { userId: req.user!.id, deletedAt: null } },
});

portalRouter.get("/prescriptions", async (req, res) => {
  const { page, pageSize } = paginationQuerySchema.parse(req.query);
  const where = ownPrescriptions(req);
  const [prescriptions, total] = await prisma.$transaction([
    prisma.prescription.findMany({
      where,
      select: {
        id: true,
        visit: {
          select: { visitCode: true, visitDate: true, doctor: { select: { name: true } } },
        },
        _count: { select: { items: { where: { deletedAt: null } } } },
      },
      orderBy: [{ visit: { visitDate: "desc" } }, { visit: { visitCode: "desc" } }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.prescription.count({ where }),
  ]);
  const body: MyPrescriptionListResponse = {
    data: prescriptions.map(({ id, visit, _count }) => ({
      id,
      visitCode: visit.visitCode,
      visitDate: visit.visitDate.toISOString().slice(0, 10),
      doctorName: visit.doctor.name,
      medicineCount: _count.items,
    })),
    meta: { page, pageSize, total },
  };
  res.json(body);
});

portalRouter.get("/prescriptions/:id", async (req, res) => {
  const body: PrescriptionDetailsResponse = { data: await viewOwnPrescription(req) };
  res.json(body);
});

portalRouter.get("/prescriptions/:id/pdf", async (req, res) => {
  const prescription = await viewOwnPrescription(req);
  const pdf = await prescriptionPdf(prescription);
  res.attachment(`prescription-${prescription.visit.visitCode}.pdf`);
  // Shared computers shouldn't keep a copy in the browser's cache.
  res.set("Cache-Control", "no-store");
  res.send(pdf);
});

const myTreatmentSelect = {
  id: true,
  startDate: true,
  endDate: true,
  doctor: { select: { name: true } },
  rating: { select: { stars: true, comment: true } },
} satisfies Prisma.TreatmentSelect;

type MyTreatmentRow = Prisma.TreatmentGetPayload<{ select: typeof myTreatmentSelect }>;

const toMyTreatment = ({ doctor, ...row }: MyTreatmentRow): MyTreatment => ({
  ...row,
  doctorName: doctor.name,
  startDate: row.startDate.toISOString().slice(0, 10),
  endDate: toDateOnly(row.endDate),
});

const ownCompletedTreatments = (req: Request) => ({
  status: "COMPLETED" as const,
  patient: { userId: req.user!.id, deletedAt: null },
});

portalRouter.get("/treatments", async (req, res) => {
  const treatments = await prisma.treatment.findMany({
    where: ownCompletedTreatments(req),
    select: myTreatmentSelect,
    orderBy: [{ endDate: "desc" }, { id: "asc" }],
  });
  const body: MyTreatmentListResponse = { data: treatments.map(toMyTreatment) };
  res.json(body);
});

portalRouter.post("/treatments/:id/rating", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const { stars, comment } = ratingInputSchema.parse(req.body);
  const actor = auditActor(req);
  const treatment = await prisma.$transaction(async (tx) => {
    // The lock makes a second request wait, so it sees the first one's rating.
    await tx.$queryRaw`SELECT id FROM treatments WHERE id = ${id}::uuid FOR UPDATE`;
    const found = await tx.treatment.findFirst({
      where: { id, ...ownCompletedTreatments(req) },
      select: myTreatmentSelect,
    });
    if (!found) throw recordNotFound("Treatment");
    if (found.rating) {
      throw new AppError(409, "ALREADY_RATED", "You have already rated this treatment");
    }
    const rating = await tx.rating.create({
      data: { treatmentId: id, stars, comment: comment || null, createdBy: actor.userId },
      select: { id: true, stars: true, comment: true },
    });
    const { id: ratingId, ...fields } = rating;
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.CREATE,
      entity: "rating",
      entityId: ratingId,
      changes: { after: fields },
    });
    return { ...found, rating: fields };
  });
  const body: MyTreatmentResponse = { data: toMyTreatment(treatment) };
  res.status(201).json(body);
});

/** Reads the prescription and records the view. Someone else's gives a 404, like a missing one. */
async function viewOwnPrescription(req: Request) {
  const { id } = paramsSchema.parse(req.params);
  return prisma.$transaction(async (tx) => {
    const found = await tx.prescription.findFirst({
      where: { id, ...ownPrescriptions(req) },
      select: prescriptionDetailsSelect,
    });
    if (!found) throw recordNotFound("Prescription");
    await writeAudit(tx, {
      ...auditActor(req),
      action: AuditAction.VIEW,
      entity: "prescription",
      entityId: id,
    });
    return toPrescriptionDetails(found);
  });
}
