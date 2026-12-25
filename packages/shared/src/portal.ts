import { z } from "zod";

// The patient portal: a patient's own prescriptions, read-only. One prescription is sent as
// prescriptionDetailsResponseSchema, the same as for doctors.

export const myPrescriptionSchema = z.object({
  id: z.uuid(),
  visitCode: z.string(),
  visitDate: z.iso.date(),
  doctorName: z.string(),
  medicineCount: z.number(),
});
export type MyPrescription = z.infer<typeof myPrescriptionSchema>;

export const myPrescriptionListResponseSchema = z.object({
  /** Newest first. */
  data: z.array(myPrescriptionSchema),
  meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number() }),
});
export type MyPrescriptionListResponse = z.infer<typeof myPrescriptionListResponseSchema>;
