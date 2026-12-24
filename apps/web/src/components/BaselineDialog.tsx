import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  type Baseline,
  type BaselineInput,
  baselineInputSchema,
  baselineResponseSchema,
  type BaselineResponse,
  BLOOD_GROUPS,
} from "@ayurcare/shared";
import { apiErrorMessage, apiPut } from "../lib/api.ts";
import { choiceField, constitutionLabels, numberField } from "../lib/clinical.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { FormError } from "./FormError.tsx";
import { LabelOptions } from "./LabelOptions.tsx";
import { SelectField } from "./SelectField.tsx";
import { TextAreaField } from "./TextAreaField.tsx";
import { TextField } from "./TextField.tsx";

const bloodGroupLabels = Object.fromEntries(BLOOD_GROUPS.map((group) => [group, group]));
const textFields = [
  ["medicalHistory", "Medical history"],
  ["familyHistory", "Family history"],
  ["allergies", "Allergies"],
  ["lifestyle", "Lifestyle"],
  ["diet", "Diet"],
] as const;

type Props = {
  patientId: string;
  baseline: Baseline | null;
  onClose: () => void;
  onSaved: (response: BaselineResponse) => void;
};

export function BaselineDialog({ patientId, baseline, onClose, onSaved }: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(baselineInputSchema),
    defaultValues: {
      heightCm: baseline?.heightCm ?? null,
      weightKg: baseline?.weightKg ?? null,
      bloodGroup: baseline?.bloodGroup ?? null,
      prakriti: baseline?.prakriti ?? null,
      medicalHistory: baseline?.medicalHistory ?? "",
      familyHistory: baseline?.familyHistory ?? "",
      allergies: baseline?.allergies ?? "",
      lifestyle: baseline?.lifestyle ?? "",
      diet: baseline?.diet ?? "",
    },
  });

  async function onSubmit(values: BaselineInput) {
    try {
      onSaved(await apiPut(`/patients/${patientId}/baseline`, values, baselineResponseSchema));
    } catch (err) {
      setError("root", { message: apiErrorMessage(err) });
    }
  }

  return (
    <Dialog title="Baseline examination" wide onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        className="mt-6 space-y-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            {...register("heightCm", numberField)}
            label="Height (cm)"
            inputMode="decimal"
            error={errors.heightCm?.message}
          />
          <TextField
            {...register("weightKg", numberField)}
            label="Weight (kg)"
            inputMode="decimal"
            error={errors.weightKg?.message}
          />
          <SelectField
            {...register("bloodGroup", choiceField)}
            label="Blood group"
            error={errors.bloodGroup?.message}
          >
            <LabelOptions labels={bloodGroupLabels} />
          </SelectField>
          <SelectField
            {...register("prakriti", choiceField)}
            label="Prakriti (constitution)"
            error={errors.prakriti?.message}
          >
            <LabelOptions labels={constitutionLabels} />
          </SelectField>
        </div>
        {textFields.map(([name, label]) => (
          <TextAreaField
            key={name}
            {...register(name)}
            label={label}
            rows={2}
            error={errors[name]?.message}
          />
        ))}
        <FormError message={errors.root?.message} />
        <DialogActions onCancel={onClose} busy={isSubmitting} label="Save" busyLabel="Saving…" />
      </form>
    </Dialog>
  );
}
