import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  type TherapySession,
  type TherapySessionInput,
  therapySessionInputSchema,
  therapySessionResponseSchema,
  todayInIndia,
} from "@ayurcare/shared";
import { apiErrorMessage, apiPatch, apiPost } from "../lib/api.ts";
import { numberField, therapyLabels } from "../lib/clinical.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { FormError } from "./FormError.tsx";
import { LabelOptions } from "./LabelOptions.tsx";
import { SelectField } from "./SelectField.tsx";
import { TextAreaField } from "./TextAreaField.tsx";
import { TextField } from "./TextField.tsx";

type Props = {
  treatment: { id: string; title: string };
  /** The session to edit. Without it, the dialog adds one to the treatment. */
  session?: TherapySession;
  onClose: () => void;
  onSaved: () => void;
};

export function TherapySessionDialog({ treatment, session, onClose, onSaved }: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(therapySessionInputSchema),
    defaultValues: {
      therapyType: session?.therapyType,
      sessionDate: session?.sessionDate ?? todayInIndia(),
      durationMinutes: session?.durationMinutes ?? null,
      notes: session?.notes ?? "",
    },
  });

  async function onSubmit(values: TherapySessionInput) {
    try {
      if (session) {
        const path = `/therapy-sessions/${session.id}`;
        await apiPatch(path, values, therapySessionResponseSchema);
      } else {
        const path = `/treatments/${treatment.id}/therapy-sessions`;
        await apiPost(path, values, therapySessionResponseSchema);
      }
      onSaved();
    } catch (err) {
      setError("root", { message: apiErrorMessage(err) });
    }
  }

  return (
    <Dialog title={session ? "Edit therapy session" : "Add therapy session"} onClose={onClose}>
      <p className="mt-1 text-sm text-stone-600">{treatment.title}</p>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        className="mt-6 space-y-4"
      >
        <SelectField
          {...register("therapyType")}
          label="Therapy"
          error={errors.therapyType?.message}
        >
          <LabelOptions labels={therapyLabels} empty="Choose a therapy" />
        </SelectField>
        <TextField
          {...register("sessionDate")}
          label="Date"
          type="date"
          max={todayInIndia()}
          error={errors.sessionDate?.message}
        />
        <TextField
          {...register("durationMinutes", numberField)}
          label="Duration (minutes)"
          inputMode="numeric"
          error={errors.durationMinutes?.message}
        />
        <TextAreaField
          {...register("notes")}
          label="Notes"
          rows={3}
          error={errors.notes?.message}
        />
        <FormError message={errors.root?.message} />
        <DialogActions onCancel={onClose} busy={isSubmitting} label="Save" busyLabel="Saving…" />
      </form>
    </Dialog>
  );
}
