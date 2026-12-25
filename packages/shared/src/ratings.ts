import { z } from "zod";
import { optionalText, paginationQuerySchema } from "./common.ts";

// Patients rate a completed treatment once. Admins can hide a comment, but never the stars.

/** Ratings with this many stars or fewer wait for an admin to review them. */
export const FLAGGED_MAX_STARS = 2;

const starsError = "Choose 1 to 5 stars";
export const ratingInputSchema = z.object({
  /** Coerced, because radio buttons in the form give text. */
  stars: z.coerce.number(starsError).int(starsError).min(1, starsError).max(5, starsError),
  comment: optionalText(1000),
});
export type RatingInput = z.infer<typeof ratingInputSchema>;

/** A patient's own completed treatment. The title is left out: patients only see prescriptions. */
export const myTreatmentSchema = z.object({
  id: z.uuid(),
  doctorName: z.string(),
  startDate: z.iso.date(),
  endDate: z.iso.date().nullable(),
  rating: z.object({ stars: z.number(), comment: z.string().nullable() }).nullable(),
});
export type MyTreatment = z.infer<typeof myTreatmentSchema>;
export const myTreatmentResponseSchema = z.object({ data: myTreatmentSchema });
export type MyTreatmentResponse = z.infer<typeof myTreatmentResponseSchema>;
/** Latest first. */
export const myTreatmentListResponseSchema = z.object({ data: z.array(myTreatmentSchema) });
export type MyTreatmentListResponse = z.infer<typeof myTreatmentListResponseSchema>;

export const ratingSchema = z.object({
  id: z.uuid(),
  stars: z.number(),
  comment: z.string().nullable(),
  isCommentHidden: z.boolean(),
  /** A low rating that no admin has reviewed yet. */
  needsReview: z.boolean(),
  createdAt: z.iso.datetime(),
  treatmentTitle: z.string(),
  doctorName: z.string(),
  patient: z.object({ id: z.uuid(), patientCode: z.string(), name: z.string() }),
});
export type Rating = z.infer<typeof ratingSchema>;
export const ratingResponseSchema = z.object({ data: ratingSchema });
export type RatingResponse = z.infer<typeof ratingResponseSchema>;

export const ratingListQuerySchema = paginationQuerySchema.extend({
  show: z.enum(["all", "review"]).default("all"),
});

export const ratingListResponseSchema = z.object({
  /** Newest first. */
  data: z.array(ratingSchema),
  /** Of all ratings, whatever the list shows. */
  summary: z.object({
    average: z.number().nullable(),
    count: z.number(),
    needsReview: z.number(),
  }),
  meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number() }),
});
export type RatingListResponse = z.infer<typeof ratingListResponseSchema>;

/** Every change also marks the rating as reviewed. */
export const updateRatingSchema = z.object({ isCommentHidden: z.boolean().optional() });
export type UpdateRatingInput = z.infer<typeof updateRatingSchema>;
