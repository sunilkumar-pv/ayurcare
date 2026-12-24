import { z } from "zod";
import { genderSchema, optionalText, todayInIndia } from "./common.ts";

// Clinical records (project-scope §5.3 to §5.5). In inputs, an empty string or null means not
// filled in.

/** Prakriti (the constitution) and vikriti (the current imbalance). */
export const Constitution = {
  VATA: "VATA",
  PITTA: "PITTA",
  KAPHA: "KAPHA",
  VATA_PITTA: "VATA_PITTA",
  PITTA_KAPHA: "PITTA_KAPHA",
  VATA_KAPHA: "VATA_KAPHA",
  SAMA: "SAMA",
} as const;
export type Constitution = (typeof Constitution)[keyof typeof Constitution];
const constitutionSchema = z.enum(Constitution);

export const DoshaLevel = {
  NORMAL: "NORMAL",
  INCREASED: "INCREASED",
  DECREASED: "DECREASED",
} as const;
export type DoshaLevel = (typeof DoshaLevel)[keyof typeof DoshaLevel];
const doshaLevelSchema = z.enum(DoshaLevel);

export const TherapyType = {
  ABHYANGA: "ABHYANGA",
  SHIRODHARA: "SHIRODHARA",
  SWEDANA: "SWEDANA",
  VAMANA: "VAMANA",
  VIRECHANA: "VIRECHANA",
  BASTI: "BASTI",
  NASYA: "NASYA",
  RAKTAMOKSHANA: "RAKTAMOKSHANA",
  PIZHICHIL: "PIZHICHIL",
  NJAVARAKIZHI: "NJAVARAKIZHI",
  UDVARTANA: "UDVARTANA",
  KATI_BASTI: "KATI_BASTI",
  OTHER: "OTHER",
} as const;
export type TherapyType = (typeof TherapyType)[keyof typeof TherapyType];

export const Timing = { MORNING: "MORNING", NOON: "NOON", NIGHT: "NIGHT" } as const;
export type Timing = (typeof Timing)[keyof typeof Timing];

export const FoodRelation = { BEFORE_FOOD: "BEFORE_FOOD", AFTER_FOOD: "AFTER_FOOD" } as const;
export type FoodRelation = (typeof FoodRelation)[keyof typeof FoodRelation];

export const TreatmentStatus = { ACTIVE: "ACTIVE", COMPLETED: "COMPLETED" } as const;
export type TreatmentStatus = (typeof TreatmentStatus)[keyof typeof TreatmentStatus];

export const AttachmentCategory = {
  LAB_REPORT: "LAB_REPORT",
  SCAN: "SCAN",
  PHOTO: "PHOTO",
  LEGACY_RECORD: "LEGACY_RECORD",
  OTHER: "OTHER",
} as const;
export type AttachmentCategory = (typeof AttachmentCategory)[keyof typeof AttachmentCategory];

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

const requiredText = (message: string, max: number) =>
  z.string().trim().min(1, message).max(max, `Use at most ${max} characters`);
const optionalNumber = (min: number, max: number) => {
  const range = `Enter a number from ${min} to ${max}`;
  return z.number("Enter a number").min(min, range).max(max, range).nullable();
};
const optionalInt = (min: number, max: number) => {
  const range = `Enter a whole number from ${min} to ${max}`;
  return z.number("Enter a number").int(range).min(min, range).max(max, range).nullable();
};
const LONG_TEXT = 5000;
const pastDateSchema = z.iso
  .date({ error: "Enter a valid date", abort: true })
  .refine((date) => date >= "1900-01-01" && date <= todayInIndia(), {
    error: "Enter a date from 1900 up to today",
  });
/** Admins must choose the doctor. Doctors always record their own work, so it is ignored for them. */
const doctorIdSchema = z.uuid("Choose a doctor").optional();

const doctorRefSchema = z.object({ id: z.uuid(), name: z.string() });

// Baseline

export const baselineInputSchema = z.object({
  heightCm: optionalNumber(20, 250),
  weightKg: optionalNumber(0.3, 400),
  bloodGroup: z.enum(BLOOD_GROUPS).nullable(),
  medicalHistory: optionalText(LONG_TEXT),
  familyHistory: optionalText(LONG_TEXT),
  lifestyle: optionalText(LONG_TEXT),
  diet: optionalText(LONG_TEXT),
  allergies: optionalText(LONG_TEXT),
  prakriti: constitutionSchema.nullable(),
});
export type BaselineInput = z.infer<typeof baselineInputSchema>;

export const baselineSchema = z.object({
  heightCm: z.number().nullable(),
  weightKg: z.number().nullable(),
  bloodGroup: z.enum(BLOOD_GROUPS).nullable(),
  medicalHistory: z.string().nullable(),
  familyHistory: z.string().nullable(),
  lifestyle: z.string().nullable(),
  diet: z.string().nullable(),
  allergies: z.string().nullable(),
  prakriti: constitutionSchema.nullable(),
});
export type Baseline = z.infer<typeof baselineSchema>;
/** null until a doctor fills it in. */
export const baselineResponseSchema = z.object({ data: baselineSchema.nullable() });
export type BaselineResponse = z.infer<typeof baselineResponseSchema>;

// Treatments

export const createTreatmentSchema = z.object({
  doctorId: doctorIdSchema,
  title: requiredText("Enter a title", 200),
  startDate: pastDateSchema,
});
export type CreateTreatmentInput = z.infer<typeof createTreatmentSchema>;

export const updateTreatmentSchema = createTreatmentSchema
  .omit({ doctorId: true })
  .extend({
    /** Only for a completed treatment. Completing one without it uses today's date. */
    endDate: pastDateSchema,
    status: z.literal(TreatmentStatus.COMPLETED, "A treatment can only be marked completed"),
  })
  .partial();
export type UpdateTreatmentInput = z.infer<typeof updateTreatmentSchema>;

/** The web form, which both starts and edits a treatment. */
export const treatmentFormSchema = createTreatmentSchema.extend({
  endDate: updateTreatmentSchema.shape.endDate,
});
export type TreatmentFormInput = z.infer<typeof treatmentFormSchema>;

export const treatmentSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  doctor: doctorRefSchema,
  startDate: z.iso.date(),
  endDate: z.iso.date().nullable(),
  status: z.enum(TreatmentStatus),
});
export type Treatment = z.infer<typeof treatmentSchema>;
export const treatmentResponseSchema = z.object({ data: treatmentSchema });
export type TreatmentResponse = z.infer<typeof treatmentResponseSchema>;
export const treatmentListResponseSchema = z.object({ data: z.array(treatmentSchema) });
export type TreatmentListResponse = z.infer<typeof treatmentListResponseSchema>;

// Prescriptions

export const prescriptionItemSchema = z.object({
  medicineName: requiredText("Enter the medicine", 200),
  dosage: requiredText("Enter the dosage", 100),
  /** Empty for medicines that are only taken when needed. */
  timing: z
    .array(z.enum(Timing))
    .refine((values) => new Set(values).size === values.length, "Choose each time only once"),
  foodRelation: z.enum(FoodRelation).nullable(),
  anupana: optionalText(200),
  durationDays: optionalInt(1, 365),
  instructions: optionalText(500),
});
export type PrescriptionItemInput = z.infer<typeof prescriptionItemSchema>;

const MAX_ITEMS = 50;
const prescriptionItemsSchema = z
  .array(prescriptionItemSchema)
  .max(MAX_ITEMS, `Use at most ${MAX_ITEMS} medicines`);

export const prescriptionInputSchema = z.object({
  notes: optionalText(1000),
  items: prescriptionItemsSchema.min(1, "Add at least one medicine"),
});
export type PrescriptionInput = z.infer<typeof prescriptionInputSchema>;

/** The web form. Like the visit form, it has the prescription in its own field. */
export const prescriptionFormSchema = z.object({ prescription: prescriptionInputSchema });
export type PrescriptionFormInput = z.infer<typeof prescriptionFormSchema>;

export const prescriptionSchema = z.object({
  id: z.uuid(),
  visitId: z.uuid(),
  notes: z.string().nullable(),
  items: z.array(
    z.object({
      medicineName: z.string(),
      dosage: z.string(),
      timing: z.array(z.enum(Timing)),
      foodRelation: z.enum(FoodRelation).nullable(),
      anupana: z.string().nullable(),
      durationDays: z.number().nullable(),
      instructions: z.string().nullable(),
    }),
  ),
});
export type Prescription = z.infer<typeof prescriptionSchema>;
export const prescriptionResponseSchema = z.object({ data: prescriptionSchema });
export type PrescriptionResponse = z.infer<typeof prescriptionResponseSchema>;

/** Everything the printed prescription shows. */
export const prescriptionDetailsSchema = prescriptionSchema.extend({
  visit: z.object({ visitCode: z.string(), visitDate: z.iso.date() }),
  patient: z.object({
    id: z.uuid(),
    patientCode: z.string(),
    name: z.string(),
    dateOfBirth: z.iso.date().nullable(),
    gender: genderSchema,
  }),
  doctor: doctorRefSchema.extend({
    qualification: z.string().nullable(),
    registrationNo: z.string().nullable(),
  }),
});
export type PrescriptionDetails = z.infer<typeof prescriptionDetailsSchema>;
export const prescriptionDetailsResponseSchema = z.object({ data: prescriptionDetailsSchema });
export type PrescriptionDetailsResponse = z.infer<typeof prescriptionDetailsResponseSchema>;

// Attachments

export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;

/** The text fields sent along with the file. */
export const attachmentInputSchema = z.object({
  category: z.enum(AttachmentCategory, "Choose a category"),
  visitId: z.uuid().optional(),
});

export const attachmentSchema = z.object({
  id: z.uuid(),
  visitId: z.uuid().nullable(),
  category: z.enum(AttachmentCategory),
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number(),
  createdAt: z.iso.datetime(),
});
export type Attachment = z.infer<typeof attachmentSchema>;
export const attachmentResponseSchema = z.object({ data: attachmentSchema });
export type AttachmentResponse = z.infer<typeof attachmentResponseSchema>;

// Visits

const visitFieldsSchema = z.object({
  treatmentId: z.uuid().nullable(),
  visitDate: pastDateSchema,
  complaints: requiredText("Enter the complaints", LONG_TEXT),
  findings: optionalText(LONG_TEXT),
  diagnosis: optionalText(LONG_TEXT),
  notes: optionalText(LONG_TEXT),
  weightKg: optionalNumber(0.3, 400),
  bpSystolic: optionalInt(40, 300),
  bpDiastolic: optionalInt(20, 200),
  pulse: optionalInt(20, 300),
  /** In degrees Fahrenheit. */
  temperature: optionalNumber(85, 115),
  vikriti: constitutionSchema.nullable(),
  doshaVata: doshaLevelSchema.nullable(),
  doshaPitta: doshaLevelSchema.nullable(),
  doshaKapha: doshaLevelSchema.nullable(),
  nadiPariksha: optionalText(LONG_TEXT),
});

type BloodPressure = { bpSystolic?: number | null; bpDiastolic?: number | null };
/** Both numbers, or neither. Comparing types tells apart a number, null and a field not sent. */
const bothOrNeither = (bp: BloodPressure) => typeof bp.bpSystolic === typeof bp.bpDiastolic;
const upperIsHigher = ({ bpSystolic, bpDiastolic }: BloodPressure) =>
  !bpSystolic || !bpDiastolic || bpSystolic > bpDiastolic;
const bothOrNeitherError = {
  error: "Enter both blood pressure numbers, or neither",
  path: ["bpDiastolic"],
};
const upperIsHigherError = { error: "Must be lower than the first number", path: ["bpDiastolic"] };

export const createVisitSchema = visitFieldsSchema
  .extend({
    doctorId: doctorIdSchema,
    /** Without items, no prescription is saved. */
    prescription: prescriptionInputSchema.extend({ items: prescriptionItemsSchema }).optional(),
  })
  .refine(bothOrNeither, bothOrNeitherError)
  .refine(upperIsHigher, upperIsHigherError);
export type CreateVisitInput = z.infer<typeof createVisitSchema>;

export const updateVisitSchema = visitFieldsSchema
  .partial()
  .refine(bothOrNeither, bothOrNeitherError)
  .refine(upperIsHigher, upperIsHigherError);
export type UpdateVisitInput = z.infer<typeof updateVisitSchema>;

export const visitSchema = z.object({
  id: z.uuid(),
  visitCode: z.string(),
  patientId: z.uuid(),
  doctor: doctorRefSchema,
  treatment: z.object({ id: z.uuid(), title: z.string() }).nullable(),
  visitDate: z.iso.date(),
  complaints: z.string(),
  findings: z.string().nullable(),
  diagnosis: z.string().nullable(),
  notes: z.string().nullable(),
  weightKg: z.number().nullable(),
  bpSystolic: z.number().nullable(),
  bpDiastolic: z.number().nullable(),
  pulse: z.number().nullable(),
  temperature: z.number().nullable(),
  vikriti: constitutionSchema.nullable(),
  doshaVata: doshaLevelSchema.nullable(),
  doshaPitta: doshaLevelSchema.nullable(),
  doshaKapha: doshaLevelSchema.nullable(),
  nadiPariksha: z.string().nullable(),
  prescription: prescriptionSchema.nullable(),
  attachments: z.array(attachmentSchema),
});
export type Visit = z.infer<typeof visitSchema>;
export const visitResponseSchema = z.object({ data: visitSchema });
export type VisitResponse = z.infer<typeof visitResponseSchema>;

// Therapy sessions

export const therapySessionInputSchema = z.object({
  visitId: z.uuid().nullable().optional(),
  therapyType: z.enum(TherapyType, "Choose a therapy"),
  sessionDate: pastDateSchema,
  durationMinutes: optionalInt(1, 600),
  notes: optionalText(2000),
});
export type TherapySessionInput = z.infer<typeof therapySessionInputSchema>;
export const updateTherapySessionSchema = therapySessionInputSchema.partial();
export type UpdateTherapySessionInput = z.infer<typeof updateTherapySessionSchema>;

export const therapySessionSchema = z.object({
  id: z.uuid(),
  treatment: z.object({ id: z.uuid(), title: z.string() }),
  visitId: z.uuid().nullable(),
  therapyType: z.enum(TherapyType),
  sessionDate: z.iso.date(),
  durationMinutes: z.number().nullable(),
  notes: z.string().nullable(),
});
export type TherapySession = z.infer<typeof therapySessionSchema>;
export const therapySessionResponseSchema = z.object({ data: therapySessionSchema });
export type TherapySessionResponse = z.infer<typeof therapySessionResponseSchema>;

// Timeline

const entryDate = { date: z.iso.date() };
export const timelineEntrySchema = z.discriminatedUnion("type", [
  z.object({ ...entryDate, type: z.literal("VISIT"), visit: visitSchema }),
  z.object({
    ...entryDate,
    type: z.literal("PRESCRIPTION"),
    visitCode: z.string(),
    prescription: prescriptionSchema,
  }),
  z.object({ ...entryDate, type: z.literal("THERAPY_SESSION"), session: therapySessionSchema }),
  z.object({ ...entryDate, type: z.literal("ATTACHMENT"), attachment: attachmentSchema }),
  z.object({ ...entryDate, type: z.literal("TREATMENT_STARTED"), treatment: treatmentSchema }),
  z.object({ ...entryDate, type: z.literal("TREATMENT_COMPLETED"), treatment: treatmentSchema }),
]);
export type TimelineEntry = z.infer<typeof timelineEntrySchema>;

export const timelineResponseSchema = z.object({
  /** Newest first. */
  data: z.array(timelineEntrySchema),
  activeTreatment: treatmentSchema.nullable(),
  meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number() }),
});
export type TimelineResponse = z.infer<typeof timelineResponseSchema>;
