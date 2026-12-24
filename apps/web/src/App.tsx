import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { Role } from "@ayurcare/shared";
import { AppLayout } from "./components/AppLayout.tsx";
import { RequireRole } from "./components/RequireRole.tsx";
import { AppointmentsPage } from "./pages/AppointmentsPage.tsx";
import { AuditLogPage } from "./pages/AuditLogPage.tsx";
import { ChangePasswordPage } from "./pages/ChangePasswordPage.tsx";
import { DoctorCalendarPage } from "./pages/DoctorCalendarPage.tsx";
import { DoctorsPage } from "./pages/DoctorsPage.tsx";
import { HolidaysPage } from "./pages/HolidaysPage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { ImportPatientsPage } from "./pages/ImportPatientsPage.tsx";
import { PatientPage } from "./pages/PatientPage.tsx";
import { PatientsPage } from "./pages/PatientsPage.tsx";
import { PrescriptionPage } from "./pages/PrescriptionPage.tsx";
import { UsersPage } from "./pages/UsersPage.tsx";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="change-password" element={<ChangePasswordPage />} />
          <Route element={<RequireRole roles={[Role.ADMIN, Role.DOCTOR, Role.STAFF]} />}>
            <Route path="patients" element={<PatientsPage />} />
            <Route path="patients/:id" element={<PatientPage />} />
            <Route path="doctors" element={<DoctorsPage />} />
            <Route path="doctors/:id" element={<DoctorCalendarPage />} />
            <Route path="appointments" element={<AppointmentsPage />} />
            <Route path="holidays" element={<HolidaysPage />} />
          </Route>
          <Route element={<RequireRole roles={[Role.ADMIN, Role.DOCTOR]} />}>
            <Route path="prescriptions/:id" element={<PrescriptionPage />} />
          </Route>
          <Route element={<RequireRole roles={[Role.ADMIN]} />}>
            <Route path="patients/import" element={<ImportPatientsPage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="audit-log" element={<AuditLogPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
