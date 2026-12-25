import { lazy, Suspense } from "react";
import { Role } from "@ayurcare/shared";
import { DoctorDashboard } from "../components/DoctorDashboard.tsx";
import { MyPrescriptions } from "../components/MyPrescriptions.tsx";
import { MyTreatments } from "../components/MyTreatments.tsx";
import { authClient } from "../lib/auth-client.ts";

// Loaded separately, because only admins need the chart library.
const AdminDashboard = lazy(() => import("../components/AdminDashboard.tsx"));

export function HomePage() {
  const { data: session } = authClient.useSession();
  const role = session?.user.role;
  return (
    <>
      <h1 className="text-2xl font-semibold">Welcome, {session?.user.name}</h1>
      {role === Role.ADMIN && (
        <Suspense fallback={<p className="mt-6 text-sm text-stone-600">Loading…</p>}>
          <AdminDashboard />
        </Suspense>
      )}
      {role === Role.DOCTOR && <DoctorDashboard />}
      {role === Role.PATIENT && (
        <>
          <MyPrescriptions />
          <MyTreatments />
        </>
      )}
    </>
  );
}
