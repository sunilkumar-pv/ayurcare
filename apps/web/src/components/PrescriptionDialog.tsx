import { zodResolver } from "@hookform/resolvers/zod";
import { FormProvider, useForm } from "react-hook-form";
import {
  type Prescription,
  type PrescriptionFormInput,
  prescriptionFormSchema,
  prescriptionResponseSchema,
} from "@ayurcare/shared";
import { apiErrorMessage, apiPost, apiPut } from "../lib/api.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { FormError } from "./FormError.tsx";
import { emptyPrescriptionItem, PrescriptionFields } from "./PrescriptionFields.tsx";

type Props = {
  visitId: string;
  /** The prescription to edit. Without it, the dialog adds one to the visit. */
  prescription?: Prescription;
  onClose: () => void;
  onSaved: () => void;
};

export function PrescriptionDialog({ visitId, prescription, onClose, onSaved }: Props) {
  const form = useForm({
    resolver: zodResolver(prescriptionFormSchema),
    defaultValues: {
      prescription: {
        notes: prescription?.notes ?? "",
        items: prescription?.items.map((item) => ({
          ...item,
          anupana: item.anupana ?? "",
          instructions: item.instructions ?? "",
        })) ?? [emptyPrescriptionItem],
      },
    },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: PrescriptionFormInput) {
    try {
      if (prescription) {
        const path = `/prescriptions/${prescription.id}`;
        await apiPut(path, values.prescription, prescriptionResponseSchema);
      } else {
        const path = `/visits/${visitId}/prescription`;
        await apiPost(path, values.prescription, prescriptionResponseSchema);
      }
      onSaved();
    } catch (err) {
      form.setError("root", { message: apiErrorMessage(err) });
    }
  }

  return (
    <Dialog title={prescription ? "Edit prescription" : "Add prescription"} wide onClose={onClose}>
      <FormProvider {...form}>
        <form
          noValidate
          onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
          className="mt-6 space-y-4"
        >
          <PrescriptionFields />
          <FormError message={errors.root?.message} />
          <DialogActions onCancel={onClose} busy={isSubmitting} label="Save" busyLabel="Saving…" />
        </form>
      </FormProvider>
    </Dialog>
  );
}
