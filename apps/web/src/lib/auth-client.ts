import { adminClient, inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// No baseURL: the API is on the same origin (Vite proxies /api in development).
// The plugins add `role` and `mustChangePassword` to the session user's type.
export const authClient = createAuthClient({
  plugins: [
    adminClient(),
    inferAdditionalFields({
      user: { mustChangePassword: { type: "boolean", required: true, input: false } },
    }),
  ],
});

/** The server's message for a rejected request (4xx), otherwise the fallback. */
export function authErrorMessage(error: { status: number; message?: string }, fallback: string) {
  const isClientError = error.status >= 400 && error.status < 500;
  return (isClientError && error.message) || fallback;
}
