import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  type CreatePatientLoginInput,
  createPatientLoginSchema,
  type Patient,
  patientResponseSchema,
} from "@ayurcare/shared";
import { ApiRequestError, apiErrorMessage, apiPost } from "../lib/api.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { TextField } from "./TextField.tsx";

type Props = {
  patient: Patient;
  onClose: () => void;
  onSaved: (patient: Patient, email: string) => void;
};

export function PatientLoginDialog({ patient, onClose, onSaved }: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createPatientLoginSchema),
    defaultValues: { email: patient.email ?? "" },
  });

  async function onSubmit(values: CreatePatientLoginInput) {
    try {
      const path = `/patients/${patient.id}/login`;
      const { data } = await apiPost(path, values, patientResponseSchema);
      onSaved(data, values.email);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "EMAIL_TAKEN") {
        setError("email", { message: err.message }, { shouldFocus: true });
      } else {
        setError("root", { message: apiErrorMessage(err) });
      }
    }
  }

  return (
    <Dialog title={`Create login for ${patient.name}`} onClose={onClose}>
      <p className="mt-1 text-sm text-stone-600">
        They sign in with this email and the default password, and must then change the password.
      </p>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        className="mt-6 space-y-4"
      >
        <TextField
          {...register("email")}
          label="Email"
          type="email"
          autoComplete="off"
          error={errors.email?.message}
        />
        {errors.root && (
          <p role="alert" className="text-sm text-red-700">
            {errors.root.message}
          </p>
        )}
        <DialogActions
          onCancel={onClose}
          busy={isSubmitting}
          label="Create login"
          busyLabel="Creating…"
        />
      </form>
    </Dialog>
  );
}
