import { zodResolver } from "@hookform/resolvers/zod";
import { FormProvider, useForm } from "react-hook-form";
import {
  type CreateVisitInput,
  createVisitSchema,
  todayInIndia,
  type Treatment,
  type Visit,
  visitResponseSchema,
} from "@ayurcare/shared";
import { apiErrorMessage, apiPatch, apiPost } from "../lib/api.ts";
import { choiceField, constitutionLabels, doshaLevelLabels, numberField } from "../lib/clinical.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { DoctorField, doctorField } from "./DoctorField.tsx";
import { FormError } from "./FormError.tsx";
import { LabelOptions } from "./LabelOptions.tsx";
import { PrescriptionFields } from "./PrescriptionFields.tsx";
import { SelectField } from "./SelectField.tsx";
import { TextAreaField } from "./TextAreaField.tsx";
import { TextField } from "./TextField.tsx";

const examinationFields = [
  ["complaints", "Complaints"],
  ["findings", "Findings"],
  ["diagnosis", "Diagnosis"],
  ["notes", "Notes"],
] as const;
const vitalFields = [
  ["weightKg", "Weight (kg)"],
  ["bpSystolic", "BP systolic"],
  ["bpDiastolic", "BP diastolic"],
  ["pulse", "Pulse (per minute)"],
  ["temperature", "Temperature (°F)"],
] as const;
const doshaFields = [
  ["doshaVata", "Vata"],
  ["doshaPitta", "Pitta"],
  ["doshaKapha", "Kapha"],
] as const;

type Props = {
  patientId: string;
  activeTreatment: Treatment | null;
  /** The visit to edit. Without it, the dialog records a new one. */
  visit?: Visit;
  onClose: () => void;
  onSaved: () => void;
};

export function VisitDialog({ patientId, activeTreatment, visit, onClose, onSaved }: Props) {
  const form = useForm({
    resolver: zodResolver(createVisitSchema),
    defaultValues: {
      // A new visit usually belongs to the current treatment.
      treatmentId: visit ? (visit.treatment?.id ?? null) : (activeTreatment?.id ?? null),
      visitDate: visit?.visitDate ?? todayInIndia(),
      complaints: visit?.complaints ?? "",
      findings: visit?.findings ?? "",
      diagnosis: visit?.diagnosis ?? "",
      notes: visit?.notes ?? "",
      weightKg: visit?.weightKg ?? null,
      bpSystolic: visit?.bpSystolic ?? null,
      bpDiastolic: visit?.bpDiastolic ?? null,
      pulse: visit?.pulse ?? null,
      temperature: visit?.temperature ?? null,
      vikriti: visit?.vikriti ?? null,
      doshaVata: visit?.doshaVata ?? null,
      doshaPitta: visit?.doshaPitta ?? null,
      doshaKapha: visit?.doshaKapha ?? null,
      nadiPariksha: visit?.nadiPariksha ?? "",
      prescription: { notes: "", items: [] },
    },
  });
  const {
    register,
    formState: { errors, isSubmitting },
  } = form;

  const treatments = new Map<string, string>();
  if (activeTreatment) treatments.set(activeTreatment.id, activeTreatment.title);
  if (visit?.treatment) treatments.set(visit.treatment.id, visit.treatment.title);

  async function onSubmit({ doctorId, prescription, ...values }: CreateVisitInput) {
    try {
      if (visit) {
        await apiPatch(`/visits/${visit.id}`, values, visitResponseSchema);
      } else {
        const body = { ...values, doctorId, prescription };
        await apiPost(`/patients/${patientId}/visits`, body, visitResponseSchema);
      }
      onSaved();
    } catch (err) {
      form.setError("root", { message: apiErrorMessage(err) });
    }
  }

  return (
    <Dialog title={visit ? `Edit visit ${visit.visitCode}` : "Record visit"} wide onClose={onClose}>
      <FormProvider {...form}>
        <form
          noValidate
          onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
          className="mt-6 space-y-6"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              {...register("visitDate")}
              label="Visit date"
              type="date"
              max={todayInIndia()}
              error={errors.visitDate?.message}
            />
            <SelectField
              {...register("treatmentId", choiceField)}
              label="Treatment"
              error={errors.treatmentId?.message}
            >
              <LabelOptions labels={Object.fromEntries(treatments)} empty="Not part of one" />
            </SelectField>
            {!visit && (
              <DoctorField
                {...register("doctorId", doctorField)}
                error={errors.doctorId?.message}
              />
            )}
          </div>
          <Section title="Examination">
            <div className="space-y-4">
              {examinationFields.map(([name, label]) => (
                <TextAreaField
                  key={name}
                  {...register(name)}
                  label={label}
                  rows={2}
                  error={errors[name]?.message}
                />
              ))}
            </div>
          </Section>
          <Section title="Vitals">
            <div className="grid gap-4 sm:grid-cols-3">
              {vitalFields.map(([name, label]) => (
                <TextField
                  key={name}
                  {...register(name, numberField)}
                  label={label}
                  inputMode="decimal"
                  error={errors[name]?.message}
                />
              ))}
            </div>
          </Section>
          <Section title="Ayurvedic assessment">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                {...register("vikriti", choiceField)}
                label="Vikriti (current imbalance)"
                error={errors.vikriti?.message}
              >
                <LabelOptions labels={constitutionLabels} />
              </SelectField>
              {doshaFields.map(([name, label]) => (
                <SelectField
                  key={name}
                  {...register(name, choiceField)}
                  label={label}
                  error={errors[name]?.message}
                >
                  <LabelOptions labels={doshaLevelLabels} />
                </SelectField>
              ))}
              <div className="sm:col-span-2">
                <TextAreaField
                  {...register("nadiPariksha")}
                  label="Nadi Pariksha (pulse examination)"
                  rows={2}
                  error={errors.nadiPariksha?.message}
                />
              </div>
            </div>
          </Section>
          {!visit && (
            <Section title="Prescription (optional)">
              <PrescriptionFields />
            </Section>
          )}
          <FormError message={errors.root?.message} />
          <DialogActions onCancel={onClose} busy={isSubmitting} label="Save" busyLabel="Saving…" />
        </form>
      </FormProvider>
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 font-semibold">{title}</h3>
      {children}
    </section>
  );
}
