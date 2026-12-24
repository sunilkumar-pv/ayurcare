import { useFieldArray, useFormContext } from "react-hook-form";
import type { PrescriptionFormInput } from "@ayurcare/shared";
import { choiceField, foodRelationLabels, numberField, timingLabels } from "../lib/clinical.ts";
import { FormError } from "./FormError.tsx";
import { LabelOptions } from "./LabelOptions.tsx";
import { SelectField } from "./SelectField.tsx";
import { TextField } from "./TextField.tsx";

export const emptyPrescriptionItem: PrescriptionFormInput["prescription"]["items"][number] = {
  medicineName: "",
  dosage: "",
  timing: [],
  foodRelation: null,
  anupana: "",
  durationDays: null,
  instructions: "",
};

/** The medicines and notes. Use inside a FormProvider whose form has a `prescription`. */
export function PrescriptionFields() {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<PrescriptionFormInput>();
  const { fields, append, remove } = useFieldArray({ control, name: "prescription.items" });
  const itemErrors = errors.prescription?.items;

  return (
    <div className="space-y-4">
      {fields.map((field, index) => {
        const name = `prescription.items.${index}` as const;
        const error = itemErrors?.[index];
        return (
          <fieldset key={field.id} className="rounded-lg border border-stone-200 p-4">
            <legend className="px-1 text-sm font-medium">Medicine {index + 1}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                {...register(`${name}.medicineName`)}
                label="Medicine"
                autoComplete="off"
                error={error?.medicineName?.message}
              />
              <TextField
                {...register(`${name}.dosage`)}
                label="Dosage"
                placeholder="For example: 1 tablet, 15 ml"
                autoComplete="off"
                error={error?.dosage?.message}
              />
              <fieldset>
                <legend className="text-sm font-medium">Timing</legend>
                <div className="mt-3 flex flex-wrap gap-4 text-sm">
                  {Object.entries(timingLabels).map(([value, label]) => (
                    <label key={value} className="flex items-center gap-2">
                      <input
                        {...register(`${name}.timing`)}
                        type="checkbox"
                        value={value}
                        className="size-4 accent-emerald-800"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <SelectField
                {...register(`${name}.foodRelation`, choiceField)}
                label="Food"
                error={error?.foodRelation?.message}
              >
                <LabelOptions labels={foodRelationLabels} />
              </SelectField>
              <TextField
                {...register(`${name}.anupana`)}
                label="Anupana (taken with)"
                placeholder="For example: warm water, honey"
                autoComplete="off"
                error={error?.anupana?.message}
              />
              <TextField
                {...register(`${name}.durationDays`, numberField)}
                label="Duration (days)"
                inputMode="numeric"
                error={error?.durationDays?.message}
              />
              <div className="sm:col-span-2">
                <TextField
                  {...register(`${name}.instructions`)}
                  label="Instructions"
                  autoComplete="off"
                  error={error?.instructions?.message}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => remove(index)}
              className="mt-3 text-sm font-medium text-red-700 underline"
            >
              Remove medicine {index + 1}
            </button>
          </fieldset>
        );
      })}
      <FormError message={itemErrors?.root?.message ?? itemErrors?.message} />
      <button
        type="button"
        onClick={() => append(emptyPrescriptionItem)}
        className="rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-100"
      >
        Add medicine
      </button>
      {fields.length > 0 && (
        <TextField
          {...register("prescription.notes")}
          label="Prescription notes"
          autoComplete="off"
          error={errors.prescription?.notes?.message}
        />
      )}
    </div>
  );
}
