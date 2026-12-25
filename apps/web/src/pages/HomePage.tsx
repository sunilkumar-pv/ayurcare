import { lazy, Suspense } from "react";
import { Role } from "@ayurcare/shared";
import { DoctorDashboard } from "../components/DoctorDashboard.tsx";
import { MyPrescriptions } from "../components/MyPrescriptions.tsx";
import { MyTreatments } from "../components/MyTreatments.tsx";
import { StaffHome } from "../components/StaffHome.tsx";
import { WelcomeBanner } from "../components/WelcomeBanner.tsx";
import { authClient } from "../lib/auth-client.ts";

// Loaded separately, because only admins need the chart library.
const AdminDashboard = lazy(() => import("../components/AdminDashboard.tsx"));

const introductions: Record<string, string> = {
  [Role.ADMIN]: "Here is how the hospital is doing today.",
  [Role.DOCTOR]: "Here are your patients and appointments for today.",
  [Role.STAFF]: "What would you like to do?",
  [Role.PATIENT]: "Here are your prescriptions and completed treatments.",
};

export function HomePage() {
  const { data: session } = authClient.useSession();
  if (!session) return null;
  const { name, role } = session.user;
  return (
    <>
      <WelcomeBanner name={name}>{role && introductions[role]}</WelcomeBanner>
      {role === Role.ADMIN && (
        <Suspense fallback={<p className="mt-6 text-sm text-stone-600">Loading…</p>}>
          <AdminDashboard />
        </Suspense>
      )}
      {role === Role.DOCTOR && <DoctorDashboard />}
      {role === Role.STAFF && <StaffHome />}
      {role === Role.PATIENT && (
        <>
          <MyPrescriptions />
          <MyTreatments />
        </>
      )}
    </>
  );
}
