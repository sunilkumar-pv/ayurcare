import { z } from "zod";

// Used by index.ts and the files it re-exports.

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const PHONE_PATTERN = /^\+?\d[\d -]{5,18}\d$/;

/** Optional text. An empty string means not filled in. */
export const optionalText = (max: number) =>
  z.string().trim().max(max, `Use at most ${max} characters`);

export const Gender = { MALE: "MALE", FEMALE: "FEMALE", OTHER: "OTHER" } as const;
export type Gender = (typeof Gender)[keyof typeof Gender];
export const genderSchema = z.enum(Gender, "Choose a gender");

/** Today's date in India (UTC+5:30, no daylight saving) as YYYY-MM-DD. */
export function todayInIndia() {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
