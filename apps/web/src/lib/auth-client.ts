import { adminClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// No baseURL: the API is on the same origin (Vite proxies /api in development).
// adminClient adds `role` to the session user.
export const authClient = createAuthClient({ plugins: [adminClient()] });

/** The server's message for a rejected request (4xx), otherwise the fallback. */
export function authErrorMessage(error: { status: number; message?: string }, fallback: string) {
  const isClientError = error.status >= 400 && error.status < 500;
  return (isClientError && error.message) || fallback;
}
