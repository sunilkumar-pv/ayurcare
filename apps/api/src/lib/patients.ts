import type { UpdatePatientInput } from "@ayurcare/shared";
import type { Patient } from "../generated/prisma/client.ts";
import { normalizePhone } from "./phone.ts";

/** Form values as they are saved. Fields that weren't sent stay undefined, so they don't change. */
export function patientData<T extends UpdatePatientInput>(input: T) {
  const orNull = (value?: string) => (value === undefined ? undefined : value || null);
  return {
    name: input.name?.replace(/\s+/g, " ") as T["name"],
    dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : orNull(input.dateOfBirth),
    gender: input.gender as T["gender"],
    phone: (input.phone && normalizePhone(input.phone)) as T["phone"],
    email: orNull(input.email?.toLowerCase()),
    address: orNull(input.address),
    emergencyContactName: orNull(input.emergencyContactName),
    emergencyContactPhone: orNull(
      input.emergencyContactPhone && normalizePhone(input.emergencyContactPhone),
    ),
  };
}

type Fields = Pick<
  Patient,
  | "patientCode"
  | "name"
  | "dateOfBirth"
  | "gender"
  | "phone"
  | "email"
  | "address"
  | "emergencyContactName"
  | "emergencyContactPhone"
  | "consentGiven"
>;

/** What the audit log records about a patient. */
export function patientAuditFields(patient: Fields) {
  return {
    patientCode: patient.patientCode,
    name: patient.name,
    dateOfBirth: toDateOnly(patient.dateOfBirth),
    gender: patient.gender,
    phone: patient.phone,
    email: patient.email,
    address: patient.address,
    emergencyContactName: patient.emergencyContactName,
    emergencyContactPhone: patient.emergencyContactPhone,
    consentGiven: patient.consentGiven,
  };
}

export function toDateOnly(date: Date | null) {
  return date?.toISOString().slice(0, 10) ?? null;
}
