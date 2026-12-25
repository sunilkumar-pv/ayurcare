import { FLAGGED_MAX_STARS, type Rating } from "@ayurcare/shared";
import type { Prisma } from "../generated/prisma/client.ts";

/** Low ratings that no admin has reviewed yet. */
export const needsReviewWhere = {
  stars: { lte: FLAGGED_MAX_STARS },
  reviewedAt: null,
} satisfies Prisma.RatingWhereInput;

export const ratingSelect = {
  id: true,
  stars: true,
  comment: true,
  isCommentHidden: true,
  reviewedAt: true,
  createdAt: true,
  treatment: {
    select: {
      title: true,
      doctor: { select: { name: true } },
      patient: { select: { id: true, patientCode: true, name: true } },
    },
  },
} satisfies Prisma.RatingSelect;

type RatingRow = Prisma.RatingGetPayload<{ select: typeof ratingSelect }>;

export function toRating({ treatment, reviewedAt, ...row }: RatingRow): Rating {
  return {
    ...row,
    needsReview: row.stars <= FLAGGED_MAX_STARS && !reviewedAt,
    createdAt: row.createdAt.toISOString(),
    treatmentTitle: treatment.title,
    doctorName: treatment.doctor.name,
    patient: treatment.patient,
  };
}
