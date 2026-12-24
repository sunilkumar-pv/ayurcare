import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { Role } from "@ayurcare/shared";
import { AppLayout } from "./components/AppLayout.tsx";
import { RequireRole } from "./components/RequireRole.tsx";
import { ChangePasswordPage } from "./pages/ChangePasswordPage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { UsersPage } from "./pages/UsersPage.tsx";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="change-password" element={<ChangePasswordPage />} />
          <Route element={<RequireRole role={Role.ADMIN} />}>
            <Route path="users" element={<UsersPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
