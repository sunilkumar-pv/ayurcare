import { Navigate, Outlet } from "react-router";
import type { Role } from "@ayurcare/shared";
import { authClient } from "../lib/auth-client.ts";

/** Use inside AppLayout. Sends users with another role to the home page; the API enforces the real check. */
export function RequireRole({ roles }: { roles: Role[] }) {
  const { data: session } = authClient.useSession();
  const allowed = roles.some((role) => role === session?.user.role);
  return allowed ? <Outlet /> : <Navigate to="/dashboard" replace />;
}
