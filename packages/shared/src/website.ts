import { z } from "zod";
import { optionalText, paginationQuerySchema, PHONE_PATTERN } from "./common.ts";

// The public website, which anyone can open, and the admin's inbox for its contact form.

export const publicDoctorSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  qualification: z.string().nullable(),
  specialization: z.string().nullable(),
  bio: z.string().nullable(),
});
export type PublicDoctor = z.infer<typeof publicDoctorSchema>;

export const websiteResponseSchema = z.object({
  data: z.object({
    doctors: z.array(publicDoctorSchema),
    /** Hidden comments don't change the average. */
    rating: z.object({ average: z.number().nullable(), count: z.number() }),
    /** The latest visible comments, without the patient's name. */
    comments: z.array(
      z.object({
        id: z.uuid(),
        stars: z.number(),
        comment: z.string(),
        createdAt: z.iso.datetime(),
      }),
    ),
  }),
});
export type WebsiteResponse = z.infer<typeof websiteResponseSchema>;

const emailSchema = z.email();

export const enquiryInputSchema = z
  .object({
    name: z.string().trim().min(1, "Enter your name").max(100, "Use at most 100 characters"),
    phone: z
      .string()
      .trim()
      .refine((value) => value === "" || PHONE_PATTERN.test(value), "Enter a valid phone number"),
    email: optionalText(254).refine(
      (value) => value === "" || emailSchema.safeParse(value).success,
      "Enter a valid email address",
    ),
    message: z
      .string()
      .trim()
      .min(1, "Enter your message")
      .max(2000, "Use at most 2000 characters"),
  })
  .refine(({ phone, email }) => phone !== "" || email !== "", {
    error: "Enter a phone number or an email address, so we can reply",
    path: ["phone"],
  });
export type EnquiryInput = z.infer<typeof enquiryInputSchema>;

export const enquirySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  message: z.string(),
  isRead: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type Enquiry = z.infer<typeof enquirySchema>;
export const enquiryResponseSchema = z.object({ data: enquirySchema });
export type EnquiryResponse = z.infer<typeof enquiryResponseSchema>;

export const enquiryListQuerySchema = paginationQuerySchema.extend({
  show: z.enum(["all", "unread"]).default("all"),
});
export const enquiryListResponseSchema = z.object({
  /** Newest first. */
  data: z.array(enquirySchema),
  meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number() }),
});
export type EnquiryListResponse = z.infer<typeof enquiryListResponseSchema>;

export const updateEnquirySchema = z.object({ isRead: z.boolean() });
