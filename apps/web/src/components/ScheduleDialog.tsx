import { useState } from "react";
import {
  scheduleInputSchema,
  type ScheduleSavedResponse,
  scheduleSavedResponseSchema,
  type ScheduleSession,
  WEEKDAYS,
} from "@ayurcare/shared";
import { apiErrorMessage, apiPut } from "../lib/api.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { FormError } from "./FormError.tsx";

const TIMES = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
);
const selectClass = "rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm";

/** The key stays with a session while it is edited. */
type Row = ScheduleSession & { key: string };
const withKey = (session: ScheduleSession): Row => ({ ...session, key: crypto.randomUUID() });

type Props = {
  doctor: { id: string; name: string };
  sessions: ScheduleSession[];
  onClose: () => void;
  onSaved: (response: ScheduleSavedResponse) => void;
};

export function ScheduleDialog({ doctor, sessions, onClose, onSaved }: Props) {
  const [rows, setRows] = useState(() => sessions.map(withKey));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  function edit(key: string, change: Partial<ScheduleSession>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
  }
  function copyMonday() {
    const monday = rows.filter((row) => row.weekday === 1);
    setRows(
      WEEKDAYS.flatMap((_day, index) =>
        monday.map(({ startTime, endTime }) => withKey({ weekday: index + 1, startTime, endTime })),
      ),
    );
  }

  async function save() {
    const input = scheduleInputSchema.safeParse({
      sessions: rows.map(({ key: _key, ...session }) => session),
    });
    if (!input.success) return setError(input.error.issues[0]?.message);
    setBusy(true);
    setError(undefined);
    try {
      onSaved(
        await apiPut(`/doctors/${doctor.id}/schedule`, input.data, scheduleSavedResponseSchema),
      );
    } catch (err) {
      setError(apiErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Hours of ${doctor.name}`} wide onClose={onClose}>
      <div className="mt-6 space-y-4">
        {WEEKDAYS.map((day, index) => {
          const weekday = index + 1;
          const dayRows = rows.filter((row) => row.weekday === weekday);
          return (
            <fieldset key={day} className="border-b border-stone-100 pb-4">
              <legend className="font-medium">{day}</legend>
              <div className="mt-2 space-y-2 text-sm">
                {dayRows.length === 0 && <p className="text-stone-600">Not working</p>}
                {dayRows.map((row) => (
                  <div key={row.key} className="flex flex-wrap items-center gap-2">
                    <TimeSelect
                      label={`${day}: from`}
                      value={row.startTime}
                      onChange={(startTime) => edit(row.key, { startTime })}
                    />
                    to
                    <TimeSelect
                      label={`${day}: until`}
                      value={row.endTime}
                      onChange={(endTime) => edit(row.key, { endTime })}
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${day} ${row.startTime} to ${row.endTime}`}
                      onClick={() => setRows(rows.filter((other) => other.key !== row.key))}
                      className="font-medium text-red-700 underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <div className="flex gap-4">
                  <button
                    type="button"
                    aria-label={`Add session on ${day}`}
                    onClick={() =>
                      setRows([...rows, withKey({ weekday, startTime: "10:00", endTime: "14:00" })])
                    }
                    className="font-medium text-emerald-800 underline"
                  >
                    Add session
                  </button>
                  {weekday === 1 && (
                    <button
                      type="button"
                      onClick={copyMonday}
                      className="font-medium text-emerald-800 underline"
                    >
                      Copy Monday to every day
                    </button>
                  )}
                </div>
              </div>
            </fieldset>
          );
        })}
        <p className="text-sm text-stone-600">
          Appointments outside the new hours are marked for rescheduling.
        </p>
        <FormError message={error} />
        <DialogActions
          onCancel={onClose}
          onConfirm={() => void save()}
          busy={busy}
          label="Save"
          busyLabel="Saving…"
        />
      </div>
    </Dialog>
  );
}

type TimeSelectProps = { label: string; value: string; onChange: (value: string) => void };

function TimeSelect({ label, value, onChange }: TimeSelectProps) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={selectClass}
    >
      {TIMES.map((time) => (
        <option key={time}>{time}</option>
      ))}
    </select>
  );
}
