import { Router } from "express";
import {
  AuditAction,
  ratingListQuerySchema,
  type RatingListResponse,
  type RatingResponse,
  Role,
  updateRatingSchema,
} from "@ayurcare/shared";
import { z } from "zod";
import { changedFields, writeAudit } from "../lib/audit.ts";
import { auditActor, recordNotFound } from "../lib/clinical.ts";
import { AppError } from "../lib/errors.ts";
import { prisma } from "../lib/prisma.ts";
import { needsReviewWhere, ratingSelect, toRating } from "../lib/ratings.ts";
import { requireAuth, requirePasswordChanged, requireRole } from "../middleware/auth.ts";

// For admins. Patients give their ratings through the portal routes.
export const ratingsRouter = Router();

ratingsRouter.use(requireAuth, requirePasswordChanged, requireRole(Role.ADMIN));

const paramsSchema = z.object({ id: z.uuid() });

ratingsRouter.get("/", async (req, res) => {
  const { page, pageSize, show } = ratingListQuerySchema.parse(req.query);
  const where = show === "review" ? needsReviewWhere : {};
  const [ratings, total, needsReview, all] = await prisma.$transaction([
    prisma.rating.findMany({
      where,
      select: ratingSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.rating.count({ where }),
    prisma.rating.count({ where: needsReviewWhere }),
    // aggregate doesn't skip soft-deleted rows by itself (see lib/prisma.ts).
    prisma.rating.aggregate({ where: { deletedAt: null }, _avg: { stars: true }, _count: true }),
  ]);
  const body: RatingListResponse = {
    data: ratings.map(toRating),
    summary: { average: all._avg.stars, count: all._count, needsReview },
    meta: { page, pageSize, total },
  };
  res.json(body);
});

/** Hides or shows the comment, and marks the rating as reviewed. The stars never change. */
ratingsRouter.patch("/:id", async (req, res) => {
  const { id } = paramsSchema.parse(req.params);
  const { isCommentHidden } = updateRatingSchema.parse(req.body);
  const actor = auditActor(req);
  const rating = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM ratings WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.rating.findFirst({ where: { id }, select: ratingSelect });
    if (!before) throw recordNotFound("Rating");
    if (isCommentHidden && !before.comment) {
      throw new AppError(400, "NO_COMMENT", "This rating has no comment to hide");
    }
    const after = await tx.rating.update({
      where: { id },
      data: {
        isCommentHidden,
        ...(!before.reviewedAt && { reviewedAt: new Date(), reviewedBy: actor.userId }),
        updatedBy: actor.userId,
      },
      select: ratingSelect,
    });
    const changes = changedFields(auditFields(before), auditFields(after));
    if (changes) {
      await writeAudit(tx, {
        ...actor,
        action: AuditAction.UPDATE,
        entity: "rating",
        entityId: id,
        changes,
      });
    }
    return after;
  });
  const body: RatingResponse = { data: toRating(rating) };
  res.json(body);
});

function auditFields(rating: { isCommentHidden: boolean; reviewedAt: Date | null }) {
  return { isCommentHidden: rating.isCommentHidden, reviewed: rating.reviewedAt !== null };
}
