import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  addDays,
  type Appointment,
  appointmentResponseSchema,
  BOOKING_WINDOW_DAYS,
  type PatientListItem,
  todayInIndia,
} from "@ayurcare/shared";
import { apiErrorMessage, apiPatch } from "../lib/api.ts";
import { bookedFor, reloadAppointments } from "../lib/appointments.ts";
import { useDoctorOptions } from "../lib/doctors.ts";
import { formatTime } from "../lib/format.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { FormError } from "./FormError.tsx";
import { PatientPicker } from "./PatientPicker.tsx";
import { SelectField } from "./SelectField.tsx";
import { SlotGrid } from "./SlotGrid.tsx";
import { TextField } from "./TextField.tsx";

type Props = { appointment: Appointment; onClose: () => void; onSaved: () => void };

/** Sends a change to the appointment, and keeps the dialog's busy and error state. */
function useChange({ appointment, onSaved }: Props) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function change(action: "reschedule" | "status" | "link-patient", body: object) {
    setBusy(true);
    setError(undefined);
    try {
      const path = `/appointments/${appointment.id}/${action}`;
      await apiPatch(path, body, appointmentResponseSchema);
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err));
      setBusy(false);
      // Someone else may have changed it or taken the slot.
      void reloadAppointments(queryClient);
    }
  }
  return { busy, error, setError, change };
}

function Summary({ appointment }: { appointment: Appointment }) {
  return (
    <p className="mt-1 text-sm text-stone-600">
      {bookedFor(appointment).name} · {appointment.doctor.name} ·{" "}
      {formatTime(appointment.slotStart)}
    </p>
  );
}

export function RescheduleDialog(props: Props) {
  const { appointment, onClose } = props;
  const today = todayInIndia();
  const { data: doctors } = useDoctorOptions();
  const [doctorId, setDoctorId] = useState(appointment.doctor.id);
  const [date, setDate] = useState(today);
  const [slotStart, setSlotStart] = useState("");
  const { busy, error, setError, change } = useChange(props);
  // The current doctor isn't in the list when they were deactivated.
  const listed = doctors?.data.some((doctor) => doctor.id === appointment.doctor.id);

  return (
    <Dialog title="Reschedule appointment" wide onClose={onClose}>
      <Summary appointment={appointment} />
      <div className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            name="rescheduleDoctor"
            label="Doctor"
            value={doctorId}
            onChange={(event) => {
              setDoctorId(event.target.value);
              setSlotStart("");
            }}
          >
            {!listed && <option value={appointment.doctor.id}>{appointment.doctor.name}</option>}
            {doctors?.data.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.name}
              </option>
            ))}
          </SelectField>
          <TextField
            name="rescheduleDate"
            label="Date"
            type="date"
            min={today}
            max={addDays(today, BOOKING_WINDOW_DAYS)}
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setSlotStart("");
            }}
          />
        </div>
        {date && (
          <SlotGrid doctorId={doctorId} date={date} selected={slotStart} onSelect={setSlotStart} />
        )}
        <FormError message={error} />
        <DialogActions
          onCancel={onClose}
          onConfirm={() =>
            slotStart
              ? void change("reschedule", { doctorId, slotStart })
              : setError("Choose a free time")
          }
          busy={busy}
          label="Move"
          busyLabel="Moving…"
        />
      </div>
    </Dialog>
  );
}

export function CancelDialog(props: Props) {
  const { appointment, onClose } = props;
  const [cancelReason, setCancelReason] = useState("");
  const { busy, error, change } = useChange(props);
  return (
    <Dialog title="Cancel appointment" onClose={onClose}>
      <Summary appointment={appointment} />
      <div className="mt-6 space-y-4">
        <TextField
          name="cancelReason"
          label="Reason (optional)"
          autoComplete="off"
          maxLength={500}
          value={cancelReason}
          onChange={(event) => setCancelReason(event.target.value)}
        />
        <p className="text-sm text-stone-600">
          The time becomes free for someone else. This can't be undone.
        </p>
        <FormError message={error} />
        <DialogActions
          onCancel={onClose}
          onConfirm={() => void change("status", { status: "CANCELLED", cancelReason })}
          busy={busy}
          label="Cancel appointment"
          busyLabel="Cancelling…"
          danger
        />
      </div>
    </Dialog>
  );
}

export function LinkPatientDialog(props: Props) {
  const { appointment, onClose } = props;
  const [patient, setPatient] = useState<PatientListItem>();
  const { busy, error, setError, change } = useChange(props);
  return (
    <Dialog title="Link to a patient" onClose={onClose}>
      <p className="mt-1 text-sm text-stone-600">
        Booked by {appointment.callerName} ({appointment.callerPhone}). Register them on the
        Patients page first if they are new.
      </p>
      <div className="mt-6 space-y-4">
        <PatientPicker selected={patient} onSelect={setPatient} />
        <FormError message={error} />
        <DialogActions
          onCancel={onClose}
          onConfirm={() =>
            patient
              ? void change("link-patient", { patientId: patient.id })
              : setError("Choose a patient")
          }
          busy={busy}
          label="Link"
          busyLabel="Linking…"
        />
      </div>
    </Dialog>
  );
}
