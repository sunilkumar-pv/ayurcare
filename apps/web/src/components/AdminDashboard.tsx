import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  CircleAlert,
  UserPlus,
  Users,
} from "lucide-react";
import { Link } from "react-router";
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  type AdminDashboard as Figures,
  adminDashboardResponseSchema,
  AppointmentStatus,
  todayInIndia,
} from "@ayurcare/shared";
import { apiGet } from "../lib/api.ts";
import { statusLabels } from "../lib/appointments.ts";
import { cardClass } from "../lib/styles.ts";
import { LoadError } from "./LoadError.tsx";
import { StatTile } from "./StatTile.tsx";

export default function AdminDashboard() {
  const { data, error, refetch } = useQuery({
    queryKey: ["dashboard", "admin"],
    queryFn: ({ signal }) => apiGet("/dashboard/admin", adminDashboardResponseSchema, signal),
  });
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!data) return <p className="mt-6 text-sm text-stone-600">Loading…</p>;

  const {
    activePatients,
    oldPatients,
    newPatients,
    doctors,
    appointments,
    ratingsToReview,
    unreadEnquiries,
  } = data.data;
  const year = todayInIndia().slice(0, 4);
  return (
    <>
      {ratingsToReview > 0 && (
        <Notice to="/ratings?show=review" link="Review">
          {ratingsToReview === 1
            ? "1 low rating needs a review."
            : `${ratingsToReview} low ratings need a review.`}
        </Notice>
      )}
      {unreadEnquiries > 0 && (
        <Notice to="/enquiries?show=unread" link="Read">
          {unreadEnquiries === 1
            ? "1 unread enquiry from the website."
            : `${unreadEnquiries} unread enquiries from the website.`}
        </Notice>
      )}
      <h2 className="mt-8 text-lg font-semibold text-emerald-900">Appointments</h2>
      <p className="text-sm text-stone-600">Cancelled appointments aren&apos;t counted.</p>
      <dl className="mt-3 grid gap-4 sm:grid-cols-3">
        <StatTile label="Today" value={appointments.today} icon={CalendarCheck} />
        <StatTile label="This month" value={appointments.thisMonth} icon={CalendarDays} />
        <StatTile label="This year" value={appointments.thisYear} icon={CalendarRange} />
      </dl>

      <h2 className="mt-8 text-lg font-semibold text-emerald-900">Patients</h2>
      <dl className="mt-3 grid gap-4 sm:grid-cols-3">
        <StatTile
          label="Active patients"
          value={activePatients}
          icon={Activity}
          hint="Treatment in progress"
        />
        <StatTile
          label="New patients"
          value={newPatients}
          icon={UserPlus}
          hint={`Registered in ${year}`}
        />
        <StatTile
          label="Old patients"
          value={oldPatients}
          icon={Users}
          hint={`Registered before ${year}`}
        />
      </dl>

      <div className="mt-8 grid items-start gap-4 md:grid-cols-2">
        <section aria-labelledby="by-status" className={`p-5 ${cardClass}`}>
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="by-status" className="font-semibold text-emerald-900">
              Today by status
            </h2>
            <Link to="/appointments" className="text-sm font-medium text-emerald-800 underline">
              See appointments
            </Link>
          </div>
          <StatusChart counts={appointments.todayByStatus} />
        </section>
        <section aria-labelledby="doctors" className={`p-5 ${cardClass}`}>
          <h2 id="doctors" className="font-semibold text-emerald-900">
            Doctors ({doctors.count})
          </h2>
          {doctors.count === 0 && <p className="mt-3 text-sm text-stone-600">No doctors yet.</p>}
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {doctors.list.map((doctor) => (
              <li key={doctor.id} className="flex flex-wrap justify-between gap-x-4 py-2">
                <Link
                  to={`/doctors/${doctor.id}`}
                  className="font-medium text-emerald-800 underline"
                >
                  {doctor.name}
                </Link>
                <span className="text-stone-600">{doctor.specialization ?? "—"}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

type NoticeProps = { to: string; link: string; children: ReactNode };

function Notice({ to, link, children }: NoticeProps) {
  return (
    <p className="mt-4 flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-sm">
      <CircleAlert aria-hidden="true" className="size-5 shrink-0 text-amber-700" />
      <span>{children}</span>
      <Link to={to} className="font-medium text-emerald-800 underline">
        {link}
      </Link>
    </p>
  );
}

function StatusChart({ counts }: { counts: Figures["appointments"]["todayByStatus"] }) {
  const rows = Object.values(AppointmentStatus).map((status) => ({
    label: statusLabels[status],
    count: counts[status],
  }));
  if (rows.every((row) => row.count === 0)) {
    return <p className="mt-3 text-sm text-stone-600">No appointments today.</p>;
  }
  return (
    <>
      <div aria-hidden="true" className="mt-3 h-52 text-sm">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 0, right: 40, bottom: 0, left: 0 }}
            accessibilityLayer={false}
          >
            <XAxis type="number" hide domain={[0, "dataMax"]} />
            <YAxis
              type="category"
              dataKey="label"
              width={84}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "var(--color-stone-600)" }}
            />
            <Tooltip cursor={{ fill: "var(--color-stone-100)" }} />
            <Bar
              dataKey="count"
              name="Appointments"
              fill="var(--color-emerald-700)"
              barSize={18}
              radius={[0, 4, 4, 0]}
              isAnimationActive={false}
            >
              <LabelList dataKey="count" position="right" fill="var(--color-stone-800)" />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* The same figures for screen readers. */}
      <ul className="sr-only">
        {rows.map((row) => (
          <li key={row.label}>
            {row.label}: {row.count}
          </li>
        ))}
      </ul>
    </>
  );
}
