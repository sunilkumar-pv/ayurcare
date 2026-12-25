import { Link, NavLink, Outlet } from "react-router";
import { authClient } from "../lib/auth-client.ts";
import { hospital } from "../lib/hospital.ts";
import { QueryProvider } from "./QueryProvider.tsx";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `text-sm font-medium hover:text-emerald-800 ${isActive ? "text-emerald-800" : "text-stone-600"}`;

/** Layout for the public website. It needs no login. */
export function PublicLayout() {
  const { data: session } = authClient.useSession();
  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-800">
      <header className="border-b border-stone-200 bg-white">
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4">
          <Link to="/" className="text-xl font-semibold text-emerald-800">
            {hospital.name}
          </Link>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/about" className={navLinkClass}>
              About
            </NavLink>
            <NavLink to="/contact" className={navLinkClass}>
              Contact
            </NavLink>
            <Link
              to={session ? "/dashboard" : "/login"}
              className="rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-100"
            >
              {session ? "My account" : "Sign in"}
            </Link>
          </div>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <QueryProvider>
          <Outlet />
        </QueryProvider>
      </main>
      <footer className="border-t border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap justify-between gap-x-8 gap-y-2 px-4 py-6 text-sm text-stone-600">
          <p>{[hospital.name, ...hospital.addressLines].join(", ")}</p>
          <p>
            {hospital.phone} · {hospital.email}
          </p>
        </div>
      </footer>
    </div>
  );
}
