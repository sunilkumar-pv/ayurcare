import { Router } from "express";
import { AuditAction, Role } from "@ayurcare/shared";
import { z } from "zod";
import { writeAudit } from "../lib/audit.ts";
import {
  attachmentAuditFields,
  attachmentSelect,
  auditActor,
  patientNotDeleted,
  recordNotFound,
} from "../lib/clinical.ts";
import { prisma } from "../lib/prisma.ts";
import { readFile } from "../lib/storage.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

export const attachmentsRouter = Router();

attachmentsRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.ADMIN, Role.DOCTOR));

const paramsSchema = z.object({ id: z.uuid() });

attachmentsRouter.get("/:id/download", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const { attachment, content } = await prisma.$transaction(async (tx) => {
    const found = await findAttachment(tx, id);
    await writeAudit(tx, {
      ...auditActor(req),
      action: AuditAction.VIEW,
      entity: "attachment",
      entityId: id,
    });
    return { attachment: found, content: await readFile(tx, id) };
  });
  res.attachment(attachment.fileName);
  res.type(attachment.mimeType);
  // Shared computers shouldn't keep a copy in the browser's cache.
  res.set("Cache-Control", "no-store");
  res.send(content);
});

attachmentsRouter.delete("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const actor = auditActor(req);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM attachments WHERE id = ${id}::uuid FOR UPDATE`;
    const attachment = await findAttachment(tx, id);
    await tx.attachment.update({
      where: { id },
      data: { deletedAt: new Date(), deletedBy: actor.userId },
    });
    await writeAudit(tx, {
      ...actor,
      action: AuditAction.DELETE,
      entity: "attachment",
      entityId: id,
      changes: { before: attachmentAuditFields(attachment) },
    });
  });
  res.status(204).end();
});

async function findAttachment(tx: Pick<typeof prisma, "attachment">, id: string) {
  const attachment = await tx.attachment.findFirst({
    where: { id, ...patientNotDeleted },
    select: attachmentSelect,
  });
  if (!attachment) throw recordNotFound("Attachment");
  return attachment;
}
