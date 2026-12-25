import { CalendarDays, CalendarOff, Stethoscope, Users } from "lucide-react";
import { Link } from "react-router";
import { cardClass } from "../lib/styles.ts";

const links = [
  {
    to: "/appointments",
    title: "Appointments",
    text: "Book and update visits",
    icon: CalendarDays,
  },
  { to: "/patients", title: "Patients", text: "Find or register a patient", icon: Users },
  { to: "/doctors", title: "Doctors", text: "See working hours and leave", icon: Stethoscope },
  {
    to: "/holidays",
    title: "Holidays",
    text: "See when the hospital is closed",
    icon: CalendarOff,
  },
];

/** Staff have no figures on their home page, so it leads to their everyday pages. */
export function StaffHome() {
  return (
    <ul className="mt-6 grid gap-4 sm:grid-cols-2">
      {links.map(({ to, title, text, icon: Icon }) => (
        <li key={to}>
          <Link
            to={to}
            className={`flex items-center gap-4 p-5 hover:border-emerald-700 ${cardClass}`}
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-800">
              <Icon aria-hidden="true" className="size-5" />
            </span>
            <span>
              <span className="block font-semibold text-emerald-900">{title}</span>
              <span className="block text-sm text-stone-600">{text}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
