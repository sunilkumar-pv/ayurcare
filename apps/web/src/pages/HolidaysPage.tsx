import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  type Holiday,
  type HolidayInput,
  holidayInputSchema,
  holidayListResponseSchema,
  holidaySavedResponseSchema,
  Role,
  todayInIndia,
} from "@ayurcare/shared";
import { ConfirmDialog } from "../components/ConfirmDialog.tsx";
import { Dialog, DialogActions } from "../components/Dialog.tsx";
import { FormError } from "../components/FormError.tsx";
import { LoadError } from "../components/LoadError.tsx";
import { TextField } from "../components/TextField.tsx";
import { apiDelete, apiErrorMessage, apiGet, apiPost } from "../lib/api.ts";
import { affectedMessage, reloadAppointments } from "../lib/appointments.ts";
import { authClient } from "../lib/auth-client.ts";
import { formatLongDate } from "../lib/format.ts";

export function HolidaysPage() {
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const isAdmin = session?.user.role === Role.ADMIN;
  const today = todayInIndia();
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Holiday>();
  const [message, setMessage] = useState("");
  const { data, error, refetch } = useQuery({
    queryKey: ["holidays", year],
    queryFn: ({ signal }) => apiGet(`/holidays?year=${year}`, holidayListResponseSchema, signal),
  });

  function finish(text: string) {
    setAdding(false);
    setRemoving(undefined);
    setMessage(text);
    void queryClient.invalidateQueries({ queryKey: ["holidays"] });
    void reloadAppointments(queryClient);
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Holidays</h1>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setMessage("");
              setAdding(true);
            }}
            className="rounded-md bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900"
          >
            Add holiday
          </button>
        )}
      </div>
      <p className="mt-2 text-sm text-stone-600">
        The hospital is closed on these days, so nothing can be booked. It is also closed on
        Sundays.
      </p>
      <select
        aria-label="Year"
        value={year}
        onChange={(event) => setYear(Number(event.target.value))}
        className="mt-6 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm"
      >
        {[thisYear, thisYear + 1, thisYear + 2].map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <p role="status" className="mt-4 text-sm text-emerald-800 empty:hidden">
        {message}
      </p>
      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-6 text-sm text-stone-600">Loading…</p>
      ) : (
        <ul className="mt-4 divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white text-sm">
          {data.data.length === 0 && (
            <li className="px-4 py-6 text-center text-stone-600">No holidays in {year} yet.</li>
          )}
          {data.data.map((holiday) => (
            <li
              key={holiday.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3"
            >
              <div>
                <span className="font-medium">{holiday.name}</span>
                <div className="text-stone-600">{formatLongDate(holiday.date)}</div>
              </div>
              {isAdmin && holiday.date >= today && (
                <button
                  type="button"
                  aria-label={`Remove ${holiday.name}`}
                  onClick={() => {
                    setMessage("");
                    setRemoving(holiday);
                  }}
                  className="font-medium text-red-700 underline"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding && <HolidayDialog onClose={() => setAdding(false)} onSaved={finish} />}
      {removing && (
        <ConfirmDialog
          title="Remove holiday"
          label="Remove"
          danger
          onClose={() => setRemoving(undefined)}
          onConfirm={async () => {
            await apiDelete(`/holidays/${removing.id}`);
            finish(`Removed ${removing.name}.`);
          }}
        >
          Appointments can be booked again on <strong>{formatLongDate(removing.date)}</strong> (
          {removing.name}).
        </ConfirmDialog>
      )}
    </>
  );
}

type DialogProps = { onClose: () => void; onSaved: (message: string) => void };

function HolidayDialog({ onClose, onSaved }: DialogProps) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(holidayInputSchema),
    defaultValues: { date: "", name: "" },
  });

  async function onSubmit(values: HolidayInput) {
    try {
      const { data, affected } = await apiPost("/holidays", values, holidaySavedResponseSchema);
      onSaved(`Added ${data.name}.${affectedMessage(affected)}`);
    } catch (err) {
      setError("root", { message: apiErrorMessage(err) });
    }
  }

  return (
    <Dialog title="Add holiday" onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        className="mt-6 space-y-4"
      >
        <TextField
          {...register("date")}
          label="Date"
          type="date"
          min={todayInIndia()}
          error={errors.date?.message}
        />
        <TextField
          {...register("name")}
          label="Name"
          autoComplete="off"
          error={errors.name?.message}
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
