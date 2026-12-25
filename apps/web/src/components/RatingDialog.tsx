import { zodResolver } from "@hookform/resolvers/zod";
import { Star } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import {
  type MyTreatment,
  myTreatmentResponseSchema,
  type RatingInput,
  ratingInputSchema,
} from "@ayurcare/shared";
import { apiErrorMessage, apiPost } from "../lib/api.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { FormError } from "./FormError.tsx";
import { starColor } from "./Stars.tsx";
import { TextAreaField } from "./TextAreaField.tsx";

type Props = { treatment: MyTreatment; onClose: () => void; onSaved: () => void };

export function RatingDialog({ treatment, onClose, onSaved }: Props) {
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(ratingInputSchema),
    defaultValues: { comment: "" },
  });
  const chosen = Number(useWatch({ control, name: "stars" }) ?? 0);

  async function onSubmit(values: RatingInput) {
    try {
      await apiPost(`/portal/treatments/${treatment.id}/rating`, values, myTreatmentResponseSchema);
      onSaved();
    } catch (err) {
      setError("root", { message: apiErrorMessage(err) });
    }
  }

  return (
    <Dialog title="Rate your treatment" onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        className="mt-6 space-y-4"
      >
        <fieldset aria-describedby={errors.stars && "stars-error"}>
          <legend className="text-sm font-medium">
            Your treatment with {treatment.doctorName}
          </legend>
          <div className="mt-2 flex gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <label
                key={star}
                className="cursor-pointer rounded-md p-1 has-focus-visible:outline-2 has-focus-visible:outline-emerald-800"
              >
                <input {...register("stars")} type="radio" value={star} className="sr-only" />
                <Star aria-hidden="true" className={`size-8 ${starColor(star <= chosen)}`} />
                <span className="sr-only">{star === 1 ? "1 star" : `${star} stars`}</span>
              </label>
            ))}
          </div>
          {errors.stars && (
            <p id="stars-error" className="mt-1 text-sm text-red-700">
              {errors.stars.message}
            </p>
          )}
        </fieldset>
        <TextAreaField
          {...register("comment")}
          label="Comment (optional)"
          rows={4}
          error={errors.comment?.message}
        />
        <p className="text-sm text-stone-600">
          Your comment may be shown on the hospital&apos;s website. You can rate a treatment only
          once, and can&apos;t change it later.
        </p>
        <FormError message={errors.root?.message} />
        <DialogActions onCancel={onClose} busy={isSubmitting} label="Submit" busyLabel="Saving…" />
      </form>
    </Dialog>
  );
}
