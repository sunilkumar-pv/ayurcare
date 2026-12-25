import { Router } from "express";
import {
  AuditAction,
  type Enquiry,
  enquiryListQuerySchema,
  type EnquiryListResponse,
  type EnquiryResponse,
  Role,
  updateEnquirySchema,
} from "@ayurcare/shared";
import { z } from "zod";
import type { Prisma } from "../generated/prisma/client.ts";
import { writeAudit } from "../lib/audit.ts";
import { auditActor, recordNotFound } from "../lib/clinical.ts";
import { prisma } from "../lib/prisma.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

// The admin's inbox. Visitors send enquiries through the website routes.
export const enquiriesRouter = Router();

enquiriesRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.ADMIN));

const paramsSchema = z.object({ id: z.uuid() });

const enquirySelect = {
  id: true,
  name: true,
  phone: true,
  email: true,
  message: true,
  isRead: true,
  createdAt: true,
} satisfies Prisma.EnquirySelect;

const toEnquiry = (row: Prisma.EnquiryGetPayload<{ select: typeof enquirySelect }>): Enquiry => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});

enquiriesRouter.get("/", async (req, res) => {
  const { page, pageSize, show } = enquiryListQuerySchema.parse(req.query);
  const where = show === "unread" ? { isRead: false } : {};
  const [enquiries, total] = await prisma.$transaction([
    prisma.enquiry.findMany({
      where,
      select: enquirySelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.enquiry.count({ where }),
  ]);
  const body: EnquiryListResponse = {
    data: enquiries.map(toEnquiry),
    meta: { page, pageSize, total },
  };
  res.json(body);
});

enquiriesRouter.patch("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const { isRead } = updateEnquirySchema.parse(req.body);
  const actor = auditActor(req);
  const enquiry = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM enquiries WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.enquiry.findFirst({ where: { id }, select: enquirySelect });
    if (!before) throw recordNotFound("Enquiry");
    if (before.isRead === isRead) return before;
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.UPDATE,
      entity: "enquiry",
      entityId: id,
      changes: { before: { isRead: before.isRead }, after: { isRead } },
    });
    return tx.enquiry.update({
      where: { id },
      data: { isRead, updatedBy: actor.userId },
      select: enquirySelect,
    });
  });
  const body: EnquiryResponse = { data: toEnquiry(enquiry) };
  res.json(body);
});
