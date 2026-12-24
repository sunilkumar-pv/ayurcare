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

const PHONE_PATTERN = /^\+?\d[\d -]{5,18}\d$/;
/** An empty string means no phone number. */
const optionalPhoneSchema = z
  .string()
  .trim()
  .refine((value) => value === "" || PHONE_PATTERN.test(value), {
    error: "Enter a valid phone number",
  });

const userDetailsSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100, "Use at most 100 characters"),
  email: z.email("Enter a valid email address"),
  phone: optionalPhoneSchema.optional(),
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

export const Gender = { MALE: "MALE", FEMALE: "FEMALE", OTHER: "OTHER" } as const;
export type Gender = (typeof Gender)[keyof typeof Gender];
export const genderSchema = z.enum(Gender, "Choose a gender");

/** Today's date in India (UTC+5:30, no daylight saving) as YYYY-MM-DD. */
export function todayInIndia() {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const dateSchema = z.iso.date();
const emailSchema = z.email();

/** What an admin or staff member fills in. An empty string means not filled in. */
export const patientDetailsSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100, "Use at most 100 characters"),
  /** Optional: some patients only know their age. */
  dateOfBirth: z
    .string()
    .refine((value) => value === "" || dateSchema.safeParse(value).success, {
      error: "Enter a valid date",
      abort: true,
    })
    .refine((value) => value === "" || (value >= "1900-01-01" && value <= todayInIndia()), {
      error: "Enter a date from 1900 up to today",
    }),
  gender: genderSchema,
  phone: z.string().trim().regex(PHONE_PATTERN, "Enter a valid phone number"),
  email: z
    .string()
    .trim()
    .refine((value) => value === "" || emailSchema.safeParse(value).success, {
      error: "Enter a valid email address",
    }),
  address: profileText(500),
  emergencyContactName: profileText(100),
  emergencyContactPhone: optionalPhoneSchema,
});

export const createPatientSchema = patientDetailsSchema.extend({
  consentGiven: z.literal(true, "The patient must agree to their health data being stored"),
  /** Register even though a patient with this name and phone number exists. */
  confirmDuplicate: z.boolean().optional(),
});
export type CreatePatientInput = z.infer<typeof createPatientSchema>;

export const updatePatientSchema = patientDetailsSchema.partial();
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;

/** The email the patient signs in with. It can differ from their contact email. */
export const createPatientLoginSchema = loginSchema.pick({ email: true });
export type CreatePatientLoginInput = z.infer<typeof createPatientLoginSchema>;

export const patientListQuerySchema = paginationQuerySchema.extend({
  /** A patient code, name, phone number or email, or the start of one. */
  q: z.string().trim().max(100).optional(),
});

export const patientListItemSchema = z.object({
  id: z.uuid(),
  patientCode: z.string(),
  name: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
});
export type PatientListItem = z.infer<typeof patientListItemSchema>;

export const patientListResponseSchema = z.object({
  data: z.array(patientListItemSchema),
  meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number() }),
});
export type PatientListResponse = z.infer<typeof patientListResponseSchema>;

export const patientSchema = patientListItemSchema.extend({
  address: z.string().nullable(),
  emergencyContactName: z.string().nullable(),
  emergencyContactPhone: z.string().nullable(),
  hasLogin: z.boolean(),
  /** Can be false for patients imported from the paper records. */
  consentGiven: z.boolean(),
  /** null for staff, who only see the name, code and contact details. */
  details: z
    .object({
      dateOfBirth: z.iso.date().nullable(),
      gender: genderSchema,
      consentAt: z.iso.datetime().nullable(),
      isLegacy: z.boolean(),
      createdAt: z.iso.datetime(),
    })
    .nullable(),
});
export type Patient = z.infer<typeof patientSchema>;
export const patientResponseSchema = z.object({ data: patientSchema });
export type PatientResponse = z.infer<typeof patientResponseSchema>;

/** The columns of the CSV file with the paper records, and how to fill them in. */
export const PATIENT_IMPORT_COLUMNS = [
  { key: "patientCode", label: "Patient ID", required: true, example: "2026-11-0010" },
  { key: "name", label: "Name", required: true, example: "Sample Name" },
  { key: "gender", label: "Gender", required: true, example: "Female" },
  { key: "phone", label: "Phone", required: true, example: "9000000002" },
  { key: "dateOfBirth", label: "Date of birth", required: false, example: "15-06-1985" },
  { key: "email", label: "Email", required: false, example: "" },
  { key: "address", label: "Address", required: false, example: "12 Temple Road, Kochi" },
  { key: "emergencyContactName", label: "Emergency contact name", required: false, example: "" },
  { key: "emergencyContactPhone", label: "Emergency contact phone", required: false, example: "" },
  { key: "consentDate", label: "Consent date", required: false, example: "02-11-2026" },
] as const;
export const PATIENT_IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const PATIENT_IMPORT_MAX_ROWS = 5000;

export const patientImportRowSchema = patientDetailsSchema.extend({
  patientCode: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])-(?!0000)\d{4}$/, {
      error: "Use the form YYYY-MM-NNNN, for example 2026-11-0010",
      abort: true,
    })
    .refine((code) => code >= "1900" && code.slice(0, 7) <= todayInIndia().slice(0, 7), {
      error: "The month can't be in the future",
    }),
  /** When the patient agreed to their health data being stored. Empty when that isn't recorded. */
  consentDate: patientDetailsSchema.shape.dateOfBirth,
});
export type PatientImportRow = z.infer<typeof patientImportRowSchema>;

export const patientImportQuerySchema = z.object({
  /** "true" only checks the file. */
  dryRun: z.enum(["true", "false"]).default("false"),
});

/** `row` is the row number shown in Excel. */
const importMessagesSchema = z.array(z.object({ row: z.number(), message: z.string() }));
export const patientImportResponseSchema = z.object({
  data: z.object({
    /** Patients in the file. */
    total: z.number(),
    /** 0 for a dry run, and when there is any error: a file is imported completely or not at all. */
    imported: z.number(),
    /** The lists hold the first 200 of each. */
    errorCount: z.number(),
    errors: importMessagesSchema,
    warningCount: z.number(),
    warnings: importMessagesSchema,
    /** The ID of the next patient registered this month, once this file is imported. */
    nextCode: z.string(),
  }),
});
export type PatientImportResponse = z.infer<typeof patientImportResponseSchema>;

/** `error.details` of a 409 POSSIBLE_DUPLICATE. */
export const possibleDuplicateSchema = z.object({
  patients: z.array(patientListItemSchema.pick({ id: true, patientCode: true, name: true })),
});
export type PossibleDuplicate = z.infer<typeof possibleDuplicateSchema>;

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
