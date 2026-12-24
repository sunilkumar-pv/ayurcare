import { type FormEvent, useState } from "react";
import { Navigate } from "react-router";
import { authClient } from "../lib/auth-client.ts";

const inputClass =
  "mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20";

export function LoginPage() {
  // Don't hide the form on isPending: a refetch on window focus would clear what was typed.
  const { data: session, refetch } = authClient.useSession();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string>();

  if (session) return <Navigate to="/" replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setMessage(undefined);
    try {
      const { error } = await authClient.signIn.email({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      if (error) {
        const isClientError = error.status >= 400 && error.status < 500;
        setMessage((isClientError && error.message) || "Unable to sign in. Please try again.");
      } else {
        // Loads the new session, which triggers the redirect above.
        await refetch();
      }
    } catch {
      setMessage("Unable to reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-stone-50 p-4 text-stone-800">
      <div className="w-full max-w-sm rounded-xl border border-stone-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-emerald-800">AyurCare</h1>
        <p className="mt-1 text-sm text-stone-600">Sign in to your account</p>

        <form onSubmit={(event) => void handleSubmit(event)} className="mt-6 space-y-4">
          <label className="block text-sm font-medium">
            Email
            <input name="email" type="email" autoComplete="username" required autoFocus className={inputClass} />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
          </label>
          {message && (
            <p role="alert" className="text-sm text-red-700">
              {message}
            </p>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-emerald-800 px-4 py-2 font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </main>
  );
}
