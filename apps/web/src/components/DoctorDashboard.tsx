import { useQuery } from "@tanstack/react-query";
import { Activity, CalendarCheck } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { doctorDashboardResponseSchema } from "@ayurcare/shared";
import { apiGet } from "../lib/api.ts";
import { bookedFor, statusLabels } from "../lib/appointments.ts";
import { authClient } from "../lib/auth-client.ts";
import { formatClock, formatDate, formatLongDate } from "../lib/format.ts";
import { cardClass } from "../lib/styles.ts";
import { LoadError } from "./LoadError.tsx";
import { PatientPicker } from "./PatientPicker.tsx";
import { StatTile } from "./StatTile.tsx";

const linkClass = "font-medium text-emerald-800 underline";

export function DoctorDashboard() {
  const navigate = useNavigate();
  return (
    <>
      <div className="mt-6 max-w-md">
        <PatientPicker
          onSelect={(patient) => patient && void navigate(`/patients/${patient.id}`)}
        />
      </div>
      <Figures />
    </>
  );
}

function Figures() {
  const { data: session } = authClient.useSession();
  const { data, error, refetch } = useQuery({
    queryKey: ["dashboard", "doctor"],
    queryFn: ({ signal }) => apiGet("/dashboard/doctor", doctorDashboardResponseSchema, signal),
  });
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data) return <p className="mt-6 text-sm text-stone-600">Loading…</p>;

  const { todayAppointments, activePatients, upcomingLeave } = data.data;
  const notCancelled = todayAppointments.filter(({ status }) => status !== "CANCELLED").length;
  return (
    <>
      <dl className="mt-6 grid gap-4 sm:grid-cols-2">
        <StatTile
          label="Appointments today"
          value={notCancelled}
          icon={CalendarCheck}
          hint="Without cancelled ones"
        />
        <StatTile
          label="Active patients"
          value={activePatients.count}
          icon={Activity}
          hint="Your treatments in progress"
        />
      </dl>

      <section aria-labelledby="today" className={`mt-4 p-5 ${cardClass}`}>
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="today" className="font-semibold text-emerald-900">
            Today&apos;s appointments
          </h2>
          <Link to="/appointments" className={`text-sm ${linkClass}`}>
            Update statuses
          </Link>
        </div>
        {todayAppointments.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600">No appointments today.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 text-stone-600">
                <tr>
                  {["Time", "For", "Reason", "Status"].map((heading) => (
                    <th key={heading} scope="col" className="py-2 pr-4 font-medium">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {todayAppointments.map((appointment) => (
                  <tr key={appointment.id} className="align-top">
                    <td className="py-2 pr-4 whitespace-nowrap tabular-nums">
                      {formatClock(appointment.slotStart)}
                    </td>
                    <td className="py-2 pr-4">
                      {appointment.patient ? (
                        <Link to={`/patients/${appointment.patient.id}`} className={linkClass}>
                          {appointment.patient.name}
                        </Link>
                      ) : (
                        <>
                          <span className="font-medium">{bookedFor(appointment).name}</span>
                          <span className="text-stone-600"> · Not registered</span>
                        </>
                      )}
                    </td>
                    <td className="py-2 pr-4 break-words">{appointment.reason ?? "—"}</td>
                    <td className="py-2 pr-4">
                      {statusLabels[appointment.status]}
                      {appointment.needsReschedule && (
                        <div className="font-medium text-amber-800">Needs rescheduling</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
        <section aria-labelledby="active-patients" className={`p-5 ${cardClass}`}>
          <h2 id="active-patients" className="font-semibold text-emerald-900">
            Active patients
          </h2>
          {activePatients.count === 0 && (
            <p className="mt-3 text-sm text-stone-600">No treatments in progress.</p>
          )}
          <ul className="mt-3 max-h-96 divide-y divide-stone-100 overflow-y-auto text-sm">
            {activePatients.list.map(({ id, name, patientCode, treatment }) => (
              <li key={id} className="py-2">
                <Link to={`/patients/${id}`} className={linkClass}>
                  {name}
                </Link>{" "}
                <span className="text-stone-600">· {patientCode}</span>
                <div className="text-stone-600">
                  {treatment.title}, since {formatDate(treatment.startDate)}
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="leave" className={`p-5 ${cardClass}`}>
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="leave" className="font-semibold text-emerald-900">
              Upcoming leave
            </h2>
            <Link to={`/doctors/${session?.user.id}`} className={`text-sm ${linkClass}`}>
              Hours and leave
            </Link>
          </div>
          {upcomingLeave.length === 0 && (
            <p className="mt-3 text-sm text-stone-600">No leave planned.</p>
          )}
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {upcomingLeave.map((leave) => (
              <li key={leave.id} className="py-2">
                <span className="font-medium">{formatLongDate(leave.date)}</span>
                {leave.reason && <span className="text-stone-600"> · {leave.reason}</span>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
