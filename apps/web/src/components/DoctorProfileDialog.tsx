import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  type Doctor,
  type DoctorProfileInput,
  doctorProfileSchema,
  doctorResponseSchema,
} from "@ayurcare/shared";
import { apiErrorMessage, apiPut } from "../lib/api.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { TextAreaField } from "./TextAreaField.tsx";
import { TextField } from "./TextField.tsx";

type Props = { doctor: Doctor; onClose: () => void; onSaved: () => void };

export function DoctorProfileDialog({ doctor, onClose, onSaved }: Props) {
  const { profile } = doctor;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(doctorProfileSchema),
    defaultValues: {
      qualification: profile?.qualification ?? "",
      specialization: profile?.specialization ?? "",
      registrationNo: profile?.registrationNo ?? "",
      yearsOfExperience: profile?.yearsOfExperience ?? null,
      bio: profile?.bio ?? "",
    },
  });

  async function onSubmit(values: DoctorProfileInput) {
    try {
      await apiPut(`/doctors/${doctor.id}/profile`, values, doctorResponseSchema);
      onSaved();
    } catch (err) {
      setError("root", { message: apiErrorMessage(err) });
    }
  }

  return (
    <Dialog title={`Profile of ${doctor.name}`} onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        className="mt-6 space-y-4"
      >
        <TextField
          {...register("qualification")}
          label="Qualification"
          error={errors.qualification?.message}
        />
        <TextField
          {...register("specialization")}
          label="Specialization"
          error={errors.specialization?.message}
        />
        <TextField
          {...register("registrationNo")}
          label="Registration number"
          error={errors.registrationNo?.message}
        />
        <TextField
          {...register("yearsOfExperience", {
            // An empty field means "not filled in", not 0.
            setValueAs: (value: unknown) =>
              value === "" || value === null ? null : Number(value),
          })}
          label="Years of experience"
          inputMode="numeric"
          error={errors.yearsOfExperience?.message}
        />
        <TextAreaField {...register("bio")} label="Bio" rows={4} error={errors.bio?.message} />
        {errors.root && (
          <p role="alert" className="text-sm text-red-700">
            {errors.root.message}
          </p>
        )}
        <DialogActions onCancel={onClose} busy={isSubmitting} label="Save" busyLabel="Saving…" />
      </form>
    </Dialog>
  );
}
