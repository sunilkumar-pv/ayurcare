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

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: newPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    error: "Passwords don't match",
    path: ["confirmPassword"],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const meResponseSchema = z.object({ data: currentUserSchema });
export type MeResponse = z.infer<typeof meResponseSchema>;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const userListItemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  /** null when the account has no valid role, so it can't use the app. */
  role: roleSchema.nullable(),
  active: z.boolean(),
});
export type UserListItem = z.infer<typeof userListItemSchema>;

/** Admins can't be created: the seeded admin is the only one (project-scope §3.1). */
export const createUserSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100, "Use at most 100 characters"),
  email: z.email("Enter a valid email address"),
  role: z.enum([Role.DOCTOR, Role.STAFF, Role.PATIENT], "Choose a role"),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const userResponseSchema = z.object({ data: userListItemSchema });
export type UserResponse = z.infer<typeof userResponseSchema>;

export const userListResponseSchema = z.object({
  data: z.array(userListItemSchema),
  meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number() }),
});
export type UserListResponse = z.infer<typeof userListResponseSchema>;

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  db: z.literal("ok"),
  uptime: z.number(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export type ApiError = {
  error: { code: string; message: string; details?: unknown };
};
