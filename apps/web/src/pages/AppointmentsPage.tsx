import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  addDays,
  type Appointment,
  appointmentListResponseSchema,
  appointmentResponseSchema,
  type AppointmentStatus,
  NEXT_STATUSES,
  Role,
  todayInIndia,
} from "@ayurcare/shared";
import {
  CancelDialog,
  LinkPatientDialog,
  RescheduleDialog,
} from "../components/AppointmentDialogs.tsx";
import { BookingDialog } from "../components/BookingDialog.tsx";
import { LoadError } from "../components/LoadError.tsx";
import { Pager } from "../components/Pager.tsx";
import { SlotGrid } from "../components/SlotGrid.tsx";
import { apiErrorMessage, apiGet, apiPatch } from "../lib/api.ts";
import { bookedFor, reloadAppointments, statusLabels } from "../lib/appointments.ts";
import { authClient } from "../lib/auth-client.ts";
import { useDoctorOptions } from "../lib/doctors.ts";
import { formatClock, formatLongDate, formatTime } from "../lib/format.ts";

const PAGE_SIZE = 50;
const controlClass = "rounded-md border border-stone-300 bg-white px-3 py-2 text-sm";
const buttonClass = `${controlClass} font-medium hover:bg-stone-100`;
const linkClass = "font-medium text-emerald-800 underline disabled:opacity-60";

type DialogState =
  | { type: "book"; slotStart: string }
  | { type: "reschedule" | "cancel" | "link"; appointment: Appointment };

/** The date, doctor and view live in the URL, so the page can be reloaded and linked to. */
export function AppointmentsPage() {
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const isDoctor = session?.user.role === Role.DOCTOR;
  const { data: doctors } = useDoctorOptions(!isDoctor);
  const [params, setParams] = useSearchParams();
  const today = todayInIndia();
  const given = params.get("date") ?? "";
  const date =
    /^\d{4}-\d{2}-\d{2}$/.test(given) && !Number.isNaN(Date.parse(given)) ? given : today;
  const flaggedOnly = params.get("view") === "reschedule";
  const doctorId = isDoctor ? (session?.user.id ?? "") : (params.get("doctorId") ?? "");
  const doctor = doctors?.data.find((option) => option.id === doctorId);

  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<DialogState>();
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [busyId, setBusyId] = useState("");

  function change(name: string, value: string) {
    setPage(1);
    setMessage("");
    setFailure("");
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(name, value);
      else next.delete(name);
      return next;
    });
  }

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (flaggedOnly) query.set("needsReschedule", "true");
  else query.set("date", date);
  if (doctorId) query.set("doctorId", doctorId);
  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: ["appointments", query.toString()],
    queryFn: ({ signal }) =>
      apiGet(`/appointments?${query}`, appointmentListResponseSchema, signal),
    placeholderData: keepPreviousData,
  });
  const flagged = useQuery({
    queryKey: ["appointments", "flagged"],
    queryFn: ({ signal }) =>
      apiGet(
        "/appointments?needsReschedule=true&pageSize=1",
        appointmentListResponseSchema,
        signal,
      ),
  });
  const flaggedCount = flagged.data?.meta.total ?? 0;

  function open(next: DialogState) {
    setMessage("");
    setFailure("");
    setDialog(next);
  }
  const close = () => setDialog(undefined);
  function finish(text: string) {
    close();
    setMessage(text);
    void reloadAppointments(queryClient);
  }

  async function setStatus(appointment: Appointment, status: AppointmentStatus) {
    setBusyId(appointment.id);
    setMessage("");
    setFailure("");
    try {
      const path = `/appointments/${appointment.id}/status`;
      await apiPatch(path, { status }, appointmentResponseSchema);
      setMessage(`Marked ${bookedFor(appointment).name} as ${statusLabels[status].toLowerCase()}.`);
    } catch (err) {
      setFailure(apiErrorMessage(err));
    }
    setBusyId("");
    void reloadAppointments(queryClient);
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Appointments</h1>
      {flaggedCount > 0 && !flaggedOnly && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <span>
            {flaggedCount === 1
              ? "1 appointment needs rescheduling."
              : `${flaggedCount} appointments need rescheduling.`}
          </span>
          <button
            type="button"
            onClick={() => change("view", "reschedule")}
            className="font-medium underline"
          >
            Show
          </button>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        {flaggedOnly ? (
          <button type="button" onClick={() => change("view", "")} className={buttonClass}>
            ← Back to the day
          </button>
        ) : (
          <>
            <button
              type="button"
              aria-label="Previous day"
              onClick={() => change("date", addDays(date, -1))}
              className={buttonClass}
            >
              ←
            </button>
            <input
              type="date"
              aria-label="Date"
              value={date}
              onChange={(event) => change("date", event.target.value)}
              className={controlClass}
            />
            <button
              type="button"
              aria-label="Next day"
              onClick={() => change("date", addDays(date, 1))}
              className={buttonClass}
            >
              →
            </button>
            {date !== today && (
              <button type="button" onClick={() => change("date", "")} className={buttonClass}>
                Today
              </button>
            )}
          </>
        )}
        {!isDoctor && (
          <select
            aria-label="Doctor"
            value={doctorId}
            onChange={(event) => change("doctorId", event.target.value)}
            className={controlClass}
          >
            <option value="">All doctors</option>
            {doctors?.data.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <p role="status" className="mt-4 text-sm text-emerald-800 empty:hidden">
        {message}
      </p>
      {failure && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {failure}
        </p>
      )}

      <h2 className="mt-6 text-lg font-semibold">
        {flaggedOnly ? "Need rescheduling" : formatLongDate(date)}
      </h2>
      {!flaggedOnly &&
        (doctorId ? (
          <section
            aria-label="Times"
            className="mt-3 rounded-xl border border-stone-200 bg-white p-4"
          >
            {doctor && (
              <p className="mb-3 text-sm text-stone-600">
                Choose a free time to book {doctor.name}.
              </p>
            )}
            <SlotGrid
              doctorId={doctorId}
              date={date}
              onSelect={doctor && ((slotStart) => open({ type: "book", slotStart }))}
            />
          </section>
        ) : (
          <p className="mt-2 text-sm text-stone-600">Choose a doctor to see free times and book.</p>
        ))}

      {error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <p className="mt-6 text-sm text-stone-600">Loading…</p>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 text-stone-600">
                <tr>
                  {["Time", "For", "Doctor", "Reason", "Status", "Actions"].map((heading) => (
                    <th key={heading} scope="col" className="px-4 py-3 font-medium">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.data.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-stone-600">
                      No appointments.
                    </td>
                  </tr>
                )}
                {data.data.map((appointment) => (
                  <Row
                    key={appointment.id}
                    appointment={appointment}
                    showDate={flaggedOnly}
                    canBook={!isDoctor}
                    busy={busyId === appointment.id}
                    onStatus={(status) => void setStatus(appointment, status)}
                    onOpen={(type) => open({ type, appointment })}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            meta={data.meta}
            page={page}
            noun={["appointment", "appointments"]}
            busy={isPlaceholderData}
            onChange={setPage}
          />
        </>
      )}

      {dialog?.type === "book" && doctor && (
        <BookingDialog
          doctor={doctor}
          slotStart={dialog.slotStart}
          onClose={close}
          onSaved={(saved) =>
            finish(`Booked ${bookedFor(saved).name} for ${formatTime(saved.slotStart)}.`)
          }
        />
      )}
      {dialog?.type === "reschedule" && (
        <RescheduleDialog
          appointment={dialog.appointment}
          onClose={close}
          onSaved={() => finish("Moved the appointment.")}
        />
      )}
      {dialog?.type === "cancel" && (
        <CancelDialog
          appointment={dialog.appointment}
          onClose={close}
          onSaved={() => finish("Cancelled the appointment.")}
        />
      )}
      {dialog?.type === "link" && (
        <LinkPatientDialog
          appointment={dialog.appointment}
          onClose={close}
          onSaved={() => finish("Linked the appointment to the patient.")}
        />
      )}
    </>
  );
}

type RowProps = {
  appointment: Appointment;
  showDate: boolean;
  /** Admins and staff can also move, cancel and link. */
  canBook: boolean;
  busy: boolean;
  onStatus: (status: AppointmentStatus) => void;
  onOpen: (type: "reschedule" | "cancel" | "link") => void;
};

function Row({ appointment, showDate, canBook, busy, onStatus, onOpen }: RowProps) {
  const { patient, status, slotStart, needsReschedule, reason, cancelReason } = appointment;
  const { name, phone } = bookedFor(appointment);
  const next = NEXT_STATUSES[status];
  // Nobody can have arrived, or missed it, before the day itself.
  const dayHasCome = Date.parse(slotStart) < Date.parse(`${todayInIndia()}T24:00:00+05:30`);
  return (
    <tr className="align-top">
      <td className="px-4 py-3 whitespace-nowrap tabular-nums">
        {showDate ? formatTime(slotStart) : formatClock(slotStart)}
      </td>
      <td className="px-4 py-3">
        {patient ? (
          <Link to={`/patients/${patient.id}`} className="font-medium text-emerald-800 underline">
            {name}
          </Link>
        ) : (
          <span className="font-medium">{name}</span>
        )}
        <div className="text-stone-600">
          {patient ? patient.patientCode : "Not registered"} · {phone}
        </div>
      </td>
      <td className="px-4 py-3">{appointment.doctor.name}</td>
      <td className="px-4 py-3 break-words">{reason ?? "—"}</td>
      <td className="px-4 py-3">
        {statusLabels[status]}
        {needsReschedule && <div className="font-medium text-amber-800">Needs rescheduling</div>}
        {cancelReason && <div className="text-stone-600">{cancelReason}</div>}
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {next
            .filter((option) => option !== "CANCELLED" && dayHasCome)
            .map((option) => (
              <button
                key={option}
                type="button"
                disabled={busy}
                onClick={() => onStatus(option)}
                className={linkClass}
              >
                {statusLabels[option]}
              </button>
            ))}
          {canBook && status === "BOOKED" && (
            <button type="button" onClick={() => onOpen("reschedule")} className={linkClass}>
              Reschedule
            </button>
          )}
          {canBook && !patient && status !== "CANCELLED" && (
            <button type="button" onClick={() => onOpen("link")} className={linkClass}>
              Link patient
            </button>
          )}
          {canBook && next.includes("CANCELLED") && (
            <button
              type="button"
              onClick={() => onOpen("cancel")}
              className="font-medium text-red-700 underline"
            >
              Cancel
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
