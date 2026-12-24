import { Navigate, Outlet } from "react-router";
import type { Role } from "@ayurcare/shared";
import { authClient } from "../lib/auth-client.ts";

/** Use inside AppLayout. Sends users with another role to the home page; the API enforces the real check. */
export function RequireRole({ role }: { role: Role }) {
  const { data: session } = authClient.useSession();
  return session?.user.role === role ? <Outlet /> : <Navigate to="/" replace />;
}
