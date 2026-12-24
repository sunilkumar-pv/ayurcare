import { useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";
import {
  type Appointment,
  appointmentResponseSchema,
  createAppointmentSchema,
  type PatientListItem,
} from "@ayurcare/shared";
import { apiErrorMessage, apiPost } from "../lib/api.ts";
import { reloadAppointments } from "../lib/appointments.ts";
import { formatTime } from "../lib/format.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { FormError } from "./FormError.tsx";
import { PatientPicker } from "./PatientPicker.tsx";
import { TextField } from "./TextField.tsx";

type Props = {
  doctor: { id: string; name: string };
  slotStart: string;
  onClose: () => void;
  onSaved: (appointment: Appointment) => void;
};

export function BookingDialog({ doctor, slotStart, onClose, onSaved }: Props) {
  const queryClient = useQueryClient();
  const [type, setType] = useState<"PATIENT" | "CALLER">("PATIENT");
  const [patient, setPatient] = useState<PatientListItem>();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function book() {
    const input = createAppointmentSchema.safeParse({
      doctorId: doctor.id,
      slotStart,
      booker: type === "PATIENT" ? { type, patientId: patient?.id ?? "" } : { type, name, phone },
      reason,
    });
    if (!input.success) {
      // The last part of the path is the field: ["booker", "phone"] is the phone number.
      setErrors(
        Object.fromEntries(
          input.error.issues.map((issue) => [String(issue.path.at(-1)), issue.message]),
        ),
      );
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const { data } = await apiPost("/appointments", input.data, appointmentResponseSchema);
      onSaved(data);
    } catch (err) {
      setErrors({ root: apiErrorMessage(err) });
      setBusy(false);
      // Someone else may have taken the slot, so show the current ones behind the dialog.
      void reloadAppointments(queryClient);
    }
  }

  function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    void book();
  }

  return (
    <Dialog title="Book appointment" onClose={onClose}>
      <p className="mt-1 text-sm text-stone-600">
        {doctor.name} · {formatTime(slotStart)}
      </p>
      <form noValidate onSubmit={onSubmit} className="mt-6 space-y-4">
        <fieldset className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <legend className="sr-only">Who is it for?</legend>
          {(
            [
              ["PATIENT", "Registered patient"],
              ["CALLER", "New caller"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2">
              <input
                type="radio"
                name="bookerType"
                checked={type === value}
                onChange={() => {
                  setType(value);
                  setErrors({});
                }}
                className="size-4 accent-emerald-800"
              />
              {label}
            </label>
          ))}
        </fieldset>
        {type === "PATIENT" ? (
          <PatientPicker selected={patient} onSelect={setPatient} error={errors.patientId} />
        ) : (
          <>
            <TextField
              name="callerName"
              label="Name"
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
              error={errors.name}
            />
            <TextField
              name="callerPhone"
              label="Phone"
              type="tel"
              autoComplete="off"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              error={errors.phone}
            />
          </>
        )}
        <TextField
          name="reason"
          label="Reason (optional)"
          autoComplete="off"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          error={errors.reason}
        />
        <FormError message={errors.root} />
        <DialogActions onCancel={onClose} busy={busy} label="Book" busyLabel="Booking…" />
      </form>
    </Dialog>
  );
}
