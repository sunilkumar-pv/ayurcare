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
  .regex(
    /^(?=.*\p{L})(?=.*\d).{8,}$/su,
    "Use at least 8 characters, with both letters and numbers",
  );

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
  phone: z.string().nullable(),
  active: z.boolean(),
  /** The seeded admin: can't be deactivated, deleted, reset or given another role. */
  isSystem: z.boolean(),
});
export type UserListItem = z.infer<typeof userListItemSchema>;

export const userListQuerySchema = paginationQuerySchema.extend({
  role: roleSchema.optional(),
  status: z.enum(["active", "deactivated"]).optional(),
  /** Part of a name or email. */
  q: z.string().trim().max(100).optional(),
});

/** No new admins (project-scope §3.1). Patient logins are created from a patient's record. */
export const updateUserRoleSchema = z.object({
  role: z.enum([Role.DOCTOR, Role.STAFF], "Choose a role"),
});

const userDetailsSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100, "Use at most 100 characters"),
  email: z.email("Enter a valid email address"),
  /** An empty string means no phone number. */
  phone: z
    .string()
    .trim()
    .regex(/^(\+?\d[\d -]{5,18}\d)?$/, "Enter a valid phone number")
    .optional(),
});

export const createUserSchema = userDetailsSchema.extend(updateUserRoleSchema.shape);
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = userDetailsSchema.partial();
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const userResponseSchema = z.object({ data: userListItemSchema });
export type UserResponse = z.infer<typeof userResponseSchema>;

export const userListResponseSchema = z.object({
  data: z.array(userListItemSchema),
  meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number() }),
});
export type UserListResponse = z.infer<typeof userListResponseSchema>;

export const userSessionsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.uuid(),
      createdAt: z.iso.datetime(),
      /** Updated at most every 5 minutes. */
      lastActiveAt: z.iso.datetime(),
      ipAddress: z.string().nullable(),
      userAgent: z.string().nullable(),
    }),
  ),
});
export type UserSessionsResponse = z.infer<typeof userSessionsResponseSchema>;

const profileText = (max: number) => z.string().trim().max(max, `Use at most ${max} characters`);

/** Input for a doctor's profile. An empty string or null means not filled in. */
export const doctorProfileSchema = z.object({
  qualification: profileText(200),
  specialization: profileText(200),
  registrationNo: profileText(50),
  yearsOfExperience: z
    .number("Enter a number")
    .int("Enter a whole number")
    .min(0, "Enter a number from 0 to 70")
    .max(70, "Enter a number from 0 to 70")
    .nullable(),
  bio: profileText(1000),
});
export type DoctorProfileInput = z.infer<typeof doctorProfileSchema>;

export const doctorSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** null until an admin fills it in. */
  profile: z
    .object({
      qualification: z.string().nullable(),
      specialization: z.string().nullable(),
      registrationNo: z.string().nullable(),
      yearsOfExperience: z.number().nullable(),
      bio: z.string().nullable(),
    })
    .nullable(),
});
export type Doctor = z.infer<typeof doctorSchema>;
export const doctorResponseSchema = z.object({ data: doctorSchema });
export type DoctorResponse = z.infer<typeof doctorResponseSchema>;
export const doctorListResponseSchema = z.object({
  data: z.array(doctorSchema),
  meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number() }),
});
export type DoctorListResponse = z.infer<typeof doctorListResponseSchema>;

export const AuditAction = {
  LOGIN: "LOGIN",
  LOGOUT: "LOGOUT",
  VIEW: "VIEW",
  CREATE: "CREATE",
  UPDATE: "UPDATE",
  DELETE: "DELETE",
} as const;
export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];
export const auditActionSchema = z.enum(AuditAction);

const auditFieldsSchema = z.record(z.string(), z.json());
export const auditChangesSchema = z.object({
  before: auditFieldsSchema.optional(),
  after: auditFieldsSchema.optional(),
});
export type AuditChanges = z.infer<typeof auditChangesSchema>;

export const auditLogListQuerySchema = paginationQuerySchema.extend({
  /** Who did it. */
  userId: z.uuid().optional(),
  action: auditActionSchema.optional(),
  entity: z.string().max(50).optional(),
  entityId: z.uuid().optional(),
  /** First and last day to include, in Indian time. */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export const auditLogSchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  user: z.object({ id: z.uuid(), name: z.string(), email: z.string() }).nullable(),
  action: auditActionSchema,
  entity: z.string(),
  entityId: z.uuid(),
  /** Its current name, where one is known. */
  entityName: z.string().nullable(),
  changes: auditChangesSchema.nullable(),
  ipAddress: z.string().nullable(),
});
export type AuditLog = z.infer<typeof auditLogSchema>;

export const auditLogListResponseSchema = z.object({
  data: z.array(auditLogSchema),
  meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number() }),
});
export type AuditLogListResponse = z.infer<typeof auditLogListResponseSchema>;

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  db: z.literal("ok"),
  uptime: z.number(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export type ApiError = {
  error: { code: string; message: string; details?: unknown };
};
