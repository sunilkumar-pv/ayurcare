import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  todayInIndia,
  type Treatment,
  treatmentResponseSchema,
  type TreatmentFormInput,
  treatmentFormSchema,
} from "@ayurcare/shared";
import { apiErrorMessage, apiPatch, apiPost } from "../lib/api.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { DoctorField, doctorField } from "./DoctorField.tsx";
import { FormError } from "./FormError.tsx";
import { TextField } from "./TextField.tsx";

type Props = {
  patientId: string;
  /** The treatment to edit. Without it, the dialog starts a new one. */
  treatment?: Treatment;
  onClose: () => void;
  onSaved: () => void;
};

export function TreatmentDialog({ patientId, treatment, onClose, onSaved }: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(treatmentFormSchema),
    defaultValues: {
      title: treatment?.title ?? "",
      startDate: treatment?.startDate ?? todayInIndia(),
      endDate: treatment?.endDate ?? undefined,
    },
  });

  async function onSubmit({ doctorId, endDate, ...values }: TreatmentFormInput) {
    try {
      if (treatment) {
        const path = `/treatments/${treatment.id}`;
        await apiPatch(path, { ...values, endDate }, treatmentResponseSchema);
      } else {
        const path = `/patients/${patientId}/treatments`;
        await apiPost(path, { ...values, doctorId }, treatmentResponseSchema);
      }
      onSaved();
    } catch (err) {
      setError("root", { message: apiErrorMessage(err) });
    }
  }

  return (
    <Dialog title={treatment ? "Edit treatment" : "Start treatment"} onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        className="mt-6 space-y-4"
      >
        {!treatment && (
          <DoctorField {...register("doctorId", doctorField)} error={errors.doctorId?.message} />
        )}
        <TextField
          {...register("title")}
          label="Title"
          placeholder="For example: Panchakarma for back pain"
          autoComplete="off"
          error={errors.title?.message}
        />
        <TextField
          {...register("startDate")}
          label="Start date"
          type="date"
          max={todayInIndia()}
          error={errors.startDate?.message}
        />
        {treatment?.endDate && (
          <TextField
            {...register("endDate")}
            label="End date"
            type="date"
            max={todayInIndia()}
            error={errors.endDate?.message}
          />
        )}
        <FormError message={errors.root?.message} />
        <DialogActions
          onCancel={onClose}
          busy={isSubmitting}
          label={treatment ? "Save" : "Start"}
          busyLabel="Saving…"
        />
      </form>
    </Dialog>
  );
}
