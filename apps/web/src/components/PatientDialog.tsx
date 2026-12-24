import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import {
  type CreatePatientInput,
  createPatientSchema,
  Gender,
  type Patient,
  patientResponseSchema,
  type PossibleDuplicate,
  possibleDuplicateSchema,
  todayInIndia,
} from "@ayurcare/shared";
import { ApiRequestError, apiErrorMessage, apiPatch, apiPost } from "../lib/api.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { SelectField } from "./SelectField.tsx";
import { TextAreaField } from "./TextAreaField.tsx";
import { TextField } from "./TextField.tsx";

type Props = {
  /** The patient to edit. Without it, the dialog registers a new patient. */
  patient?: Patient;
  onClose: () => void;
  onSaved: (patient: Patient) => void;
};

export function PatientDialog({ patient, onClose, onSaved }: Props) {
  const [duplicates, setDuplicates] = useState<PossibleDuplicate["patients"]>([]);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createPatientSchema),
    defaultValues: {
      name: patient?.name ?? "",
      dateOfBirth: patient?.details?.dateOfBirth ?? "",
      gender: patient?.details?.gender,
      phone: patient?.phone ?? "",
      email: patient?.email ?? "",
      address: patient?.address ?? "",
      emergencyContactName: patient?.emergencyContactName ?? "",
      emergencyContactPhone: patient?.emergencyContactPhone ?? "",
      // Only asked at registration. The checkbox isn't shown when editing.
      consentGiven: patient ? true : undefined,
    },
  });
  // A duplicate warning is about the name and phone number that were sent, not the edited ones.
  const clearDuplicates = { onChange: () => setDuplicates([]) };

  async function save(values: CreatePatientInput, confirmDuplicate: boolean) {
    setDuplicates([]);
    const { consentGiven, ...details } = values;
    try {
      const { data } = patient
        ? await apiPatch(`/patients/${patient.id}`, details, patientResponseSchema)
        : await apiPost(
            "/patients",
            { ...details, consentGiven, confirmDuplicate },
            patientResponseSchema,
          );
      onSaved(data);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "POSSIBLE_DUPLICATE") {
        const parsed = possibleDuplicateSchema.safeParse(err.details);
        if (parsed.success) return setDuplicates(parsed.data.patients);
      }
      setError("root", { message: apiErrorMessage(err) });
    }
  }

  return (
    <Dialog title={patient ? "Edit patient" : "Register patient"} onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit((values) => save(values, false))(event)}
        className="mt-6 space-y-4"
      >
        <TextField
          {...register("name", clearDuplicates)}
          label="Name"
          autoComplete="off"
          error={errors.name?.message}
        />
        <TextField
          {...register("dateOfBirth")}
          label="Date of birth (optional)"
          type="date"
          min="1900-01-01"
          max={todayInIndia()}
          error={errors.dateOfBirth?.message}
        />
        <SelectField
          {...register("gender")}
          label="Gender"
          defaultValue={patient?.details?.gender ?? ""}
          error={errors.gender?.message}
        >
          <option value="" disabled>
            Choose a gender
          </option>
          <option value={Gender.FEMALE}>Female</option>
          <option value={Gender.MALE}>Male</option>
          <option value={Gender.OTHER}>Other</option>
        </SelectField>
        <TextField
          {...register("phone", clearDuplicates)}
          label="Phone"
          type="tel"
          autoComplete="off"
          error={errors.phone?.message}
        />
        <TextField
          {...register("email")}
          label="Email (optional)"
          type="email"
          autoComplete="off"
          error={errors.email?.message}
        />
        <TextAreaField
          {...register("address")}
          label="Address (optional)"
          rows={3}
          autoComplete="off"
          error={errors.address?.message}
        />
        <TextField
          {...register("emergencyContactName")}
          label="Emergency contact name (optional)"
          autoComplete="off"
          error={errors.emergencyContactName?.message}
        />
        <TextField
          {...register("emergencyContactPhone")}
          label="Emergency contact phone (optional)"
          type="tel"
          autoComplete="off"
          error={errors.emergencyContactPhone?.message}
        />
        {!patient && (
          <div>
            <label className="flex items-start gap-2 text-sm">
              <input
                {...register("consentGiven")}
                type="checkbox"
                aria-invalid={!!errors.consentGiven}
                aria-describedby={errors.consentGiven && "consentGiven-error"}
                className="mt-0.5 size-4 shrink-0 accent-emerald-800"
              />
              The patient agrees to the hospital storing their health data.
            </label>
            {errors.consentGiven && (
              <p id="consentGiven-error" className="mt-1 text-sm text-red-700">
                {errors.consentGiven.message}
              </p>
            )}
          </div>
        )}
        {duplicates.length > 0 && (
          <div
            role="alert"
            className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
          >
            <p>This name and phone number are already registered:</p>
            <ul className="mt-1">
              {duplicates.map(({ id, name, patientCode }) => (
                <li key={id}>
                  <Link to={`/patients/${id}`} className="font-medium underline">
                    {name} ({patientCode})
                  </Link>
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleSubmit((values) => save(values, true))()}
              className="mt-2 font-medium underline disabled:opacity-60"
            >
              This is a different person: register anyway
            </button>
          </div>
        )}
        {errors.root && (
          <p role="alert" className="text-sm text-red-700">
            {errors.root.message}
          </p>
        )}
        <DialogActions
          onCancel={onClose}
          busy={isSubmitting}
          label={patient ? "Save" : "Register"}
          busyLabel={patient ? "Saving…" : "Registering…"}
        />
      </form>
    </Dialog>
  );
}
