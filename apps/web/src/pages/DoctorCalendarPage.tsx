import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useParams } from "react-router";
import {
  type Leave,
  type LeaveInput,
  leaveInputSchema,
  leaveListResponseSchema,
  leaveSavedResponseSchema,
  Role,
  scheduleResponseSchema,
  todayInIndia,
  WEEKDAYS,
} from "@ayurcare/shared";
import { ConfirmDialog } from "../components/ConfirmDialog.tsx";
import { Dialog, DialogActions } from "../components/Dialog.tsx";
import { FormError } from "../components/FormError.tsx";
import { LoadError } from "../components/LoadError.tsx";
import { ScheduleDialog } from "../components/ScheduleDialog.tsx";
import { TextField } from "../components/TextField.tsx";
import { apiDelete, apiErrorMessage, apiGet, apiPost } from "../lib/api.ts";
import { affectedMessage, reloadAppointments } from "../lib/appointments.ts";
import { authClient } from "../lib/auth-client.ts";
import { formatLongDate } from "../lib/format.ts";

const buttonClass =
  "rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-100";

/** A doctor's weekly hours and leave. */
export function DoctorCalendarPage() {
  const { id = "" } = useParams();
  return <DoctorCalendar key={id} id={id} />;
}

function DoctorCalendar({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const isAdmin = session?.user.role === Role.ADMIN;
  const isSelf = session?.user.id === id;
  // Doctors can't see each other's leave.
  const canSeeLeave = isAdmin || isSelf || session?.user.role === Role.STAFF;
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const scheduleKey = ["schedule", id];
  const { data, error, refetch } = useQuery({
    queryKey: scheduleKey,
    queryFn: ({ signal }) =>
      apiGet(`/doctors/${encodeURIComponent(id)}/schedule`, scheduleResponseSchema, signal),
  });

  function finish(text: string) {
    setMessage(text);
    void reloadAppointments(queryClient);
  }

  const back = (
    <Link to="/doctors" className="text-sm font-medium text-emerald-800 hover:underline">
      ← All doctors
    </Link>
  );
  if (error) {
    return (
      <>
        {back}
        <LoadError error={error} onRetry={() => void refetch()} />
      </>
    );
  }
  if (!data) return <p className="text-sm text-stone-600">Loading…</p>;
  const { doctor, sessions } = data.data;

  return (
    <>
      {back}
      <h1 className="mt-3 text-2xl font-semibold">{doctor.name}</h1>
      <p role="status" className="mt-4 text-sm text-emerald-800 empty:hidden">
        {message}
      </p>
      <section className="mt-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Weekly hours</h2>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setMessage("");
                setEditing(true);
              }}
              className={buttonClass}
            >
              Edit hours
            </button>
          )}
        </div>
        <dl className="mt-4 divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white text-sm">
          {WEEKDAYS.map((day, index) => (
            <div key={day} className="flex gap-4 px-4 py-3">
              <dt className="w-28 font-medium">{day}</dt>
              <dd>
                {sessions
                  .filter((s) => s.weekday === index + 1)
                  .map((s) => `${s.startTime}–${s.endTime}`)
                  .join(", ") || "Not working"}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {canSeeLeave && <LeaveSection doctorId={id} canEdit={isAdmin || isSelf} onDone={finish} />}
      {editing && (
        <ScheduleDialog
          doctor={doctor}
          sessions={sessions}
          onClose={() => setEditing(false)}
          onSaved={({ data: saved, affected }) => {
            queryClient.setQueryData(scheduleKey, { data: saved });
            setEditing(false);
            finish(`Saved the hours.${affectedMessage(affected)}`);
          }}
        />
      )}
    </>
  );
}

type LeaveSectionProps = {
  doctorId: string;
  canEdit: boolean;
  onDone: (message: string) => void;
};

function LeaveSection({ doctorId, canEdit, onDone }: LeaveSectionProps) {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Leave>();
  const queryKey = ["leaves", doctorId];
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => apiGet(`/doctors/${doctorId}/leaves`, leaveListResponseSchema, signal),
  });

  function finish(text: string) {
    setAdding(false);
    setRemoving(undefined);
    void queryClient.invalidateQueries({ queryKey });
    onDone(text);
  }

  return (
    <section className="mt-10">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">Upcoming leave</h2>
        {canEdit && (
          <button type="button" onClick={() => setAdding(true)} className={buttonClass}>
            Add leave
          </button>
        )}
      </div>
      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-4 text-sm text-stone-600">Loading…</p>
      ) : (
        <ul className="mt-4 divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white text-sm">
          {data.data.length === 0 && (
            <li className="px-4 py-6 text-center text-stone-600">No leave planned.</li>
          )}
          {data.data.map((leave) => (
            <li key={leave.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <span className="font-medium">{formatLongDate(leave.date)}</span>
                {leave.reason && <div className="text-stone-600">{leave.reason}</div>}
              </div>
              {canEdit && (
                <button
                  type="button"
                  aria-label={`Remove leave on ${formatLongDate(leave.date)}`}
                  onClick={() => setRemoving(leave)}
                  className="font-medium text-red-700 underline"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <LeaveDialog doctorId={doctorId} onClose={() => setAdding(false)} onSaved={finish} />
      )}
      {removing && (
        <ConfirmDialog
          title="Remove leave"
          label="Remove"
          danger
          onClose={() => setRemoving(undefined)}
          onConfirm={async () => {
            await apiDelete(`/leaves/${removing.id}`);
            finish("Removed the leave.");
          }}
        >
          Appointments can be booked again on <strong>{formatLongDate(removing.date)}</strong>.
        </ConfirmDialog>
      )}
    </section>
  );
}

type LeaveDialogProps = {
  doctorId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
};

function LeaveDialog({ doctorId, onClose, onSaved }: LeaveDialogProps) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(leaveInputSchema),
    defaultValues: { date: "", reason: "" },
  });

  async function onSubmit(values: LeaveInput) {
    try {
      const path = `/doctors/${doctorId}/leaves`;
      const { affected } = await apiPost(path, values, leaveSavedResponseSchema);
      onSaved(`Added the leave.${affectedMessage(affected)}`);
    } catch (err) {
      setError("root", { message: apiErrorMessage(err) });
    }
  }

  return (
    <Dialog title="Add leave" onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        className="mt-6 space-y-4"
      >
        <TextField
          {...register("date")}
          label="Date (whole day)"
          type="date"
          min={todayInIndia()}
          error={errors.date?.message}
        />
        <TextField
          {...register("reason")}
          label="Reason (optional)"
          autoComplete="off"
          error={errors.reason?.message}
        />
        <p className="text-sm text-stone-600">
          Appointments already booked on this day are marked for rescheduling.
        </p>
        <FormError message={errors.root?.message} />
        <DialogActions onCancel={onClose} busy={isSubmitting} label="Add" busyLabel="Adding…" />
      </form>
    </Dialog>
  );
}
