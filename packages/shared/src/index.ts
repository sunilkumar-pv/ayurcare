import { z } from "zod";

export const Role = {
  ADMIN: "admin",
  DOCTOR: "doctor",
  STAFF: "staff",
  PATIENT: "patient",
} as const;
export type Role = (typeof Role)[keyof typeof Role];
export const roleSchema = z.enum(Role);

export const currentUserSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  role: roleSchema,
  mustChangePassword: z.boolean(),
});
export type CurrentUser = z.infer<typeof currentUserSchema>;

/** Only checks that a password was entered: the default one doesn't meet newPasswordSchema. */
export const loginSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** Rule for passwords that users choose themselves (project-scope §4.2). */
export const newPasswordSchema = z
  .string()
  .regex(/^(?=.*\p{L})(?=.*\d).{8,}$/su, "Use at least 8 characters, with both letters and numbers");

export const meResponseSchema = z.object({ data: currentUserSchema });
export type MeResponse = z.infer<typeof meResponseSchema>;

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  db: z.literal("ok"),
  uptime: z.number(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export type ApiError = {
  error: { code: string; message: string; details?: unknown };
};
