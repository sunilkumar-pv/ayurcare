import { useState } from "react";
import { Navigate, NavLink, Outlet, useLocation } from "react-router";
import { Role } from "@ayurcare/shared";
import { authClient } from "../lib/auth-client.ts";
import { Logo } from "./Logo.tsx";
import { QueryProvider } from "./QueryProvider.tsx";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-2.5 py-1.5 text-sm font-medium hover:text-emerald-800 ${isActive ? "bg-emerald-100 text-emerald-900" : "text-stone-600"}`;

/**
 * Layout for logged-in pages. Sends everyone else to the login page, and users who still have the
 * default password to the change-password page.
 */
export function AppLayout() {
  const { data: session, isPending, error, refetch } = authClient.useSession();
  const { pathname } = useLocation();

  if (!session) {
    if (isPending) return <p className="p-8 text-center text-sm text-stone-600">Loading…</p>;
    if (error && error.status !== 401) {
      return (
        <div role="alert" className="p-8 text-center text-sm text-stone-700">
          <p>Unable to reach the server.</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-2 font-medium text-emerald-800 underline"
          >
            Try again
          </button>
        </div>
      );
    }
    return <Navigate to="/login" replace />;
  }

  const { mustChangePassword } = session.user;
  if (mustChangePassword && pathname !== "/change-password") {
    return <Navigate to="/change-password" replace />;
  }

  return (
    <div className="min-h-screen bg-[#eef8f3] text-stone-800 print:min-h-0 print:bg-white">
      <header className="border-b border-emerald-900/10 bg-white print:hidden">
        <nav className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-2">
          <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
            <div className="mr-3">
              <Logo to="/dashboard" />
            </div>
            {!mustChangePassword && (
              <NavLink to="/dashboard" className={navLinkClass}>
                Home
              </NavLink>
            )}
            {!mustChangePassword && session.user.role !== Role.PATIENT && (
              <>
                <NavLink to="/appointments" className={navLinkClass}>
                  Appointments
                </NavLink>
                <NavLink to="/patients" className={navLinkClass}>
                  Patients
                </NavLink>
                <NavLink to="/doctors" className={navLinkClass}>
                  Doctors
                </NavLink>
                <NavLink to="/holidays" className={navLinkClass}>
                  Holidays
                </NavLink>
              </>
            )}
            {!mustChangePassword && session.user.role === Role.ADMIN && (
              <>
                <NavLink to="/ratings" className={navLinkClass}>
                  Ratings
                </NavLink>
                <NavLink to="/enquiries" className={navLinkClass}>
                  Enquiries
                </NavLink>
                <NavLink to="/users" className={navLinkClass}>
                  Users
                </NavLink>
                <NavLink to="/audit-log" className={navLinkClass}>
                  Audit log
                </NavLink>
              </>
            )}
          </div>
          <div className="flex min-w-0 items-center gap-4">
            <span className="truncate text-sm font-medium">{session.user.name}</span>
            <SignOutButton />
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 print:p-0">
        <QueryProvider key={session.user.id}>
          <Outlet />
        </QueryProvider>
      </main>
    </div>
  );
}

function SignOutButton() {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function signOut() {
    setState("busy");
    try {
      const { error } = await authClient.signOut();
      // On success the session becomes null and AppLayout redirects to the login page.
      if (error) setState("failed");
    } catch {
      setState("failed");
    }
  }

  return (
    <>
      {state === "failed" && (
        <span role="alert" className="text-sm text-red-700">
          Sign-out failed
        </span>
      )}
      <button
        type="button"
        onClick={() => void signOut()}
        disabled={state === "busy"}
        className="shrink-0 rounded-md border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-100 disabled:opacity-60"
      >
        Sign out
      </button>
    </>
  );
}
