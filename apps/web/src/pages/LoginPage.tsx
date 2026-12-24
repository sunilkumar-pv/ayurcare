import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Navigate } from "react-router";
import { type LoginInput, loginSchema } from "@ayurcare/shared";
import { authClient } from "../lib/auth-client.ts";

const inputClass =
  "mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 aria-invalid:border-red-600 aria-invalid:focus:ring-red-600/20";
const errorClass = "mt-1 text-sm text-red-700";

export function LoginPage() {
  // Don't hide the form on isPending: a refetch on window focus would clear what was typed.
  const { data: session, refetch } = authClient.useSession();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  if (session) return <Navigate to="/" replace />;

  async function onSubmit(values: LoginInput) {
    try {
      const { error } = await authClient.signIn.email(values);
      if (error) {
        const isClientError = error.status >= 400 && error.status < 500;
        setError("root", {
          message: (isClientError && error.message) || "Unable to sign in. Please try again.",
        });
        return;
      }
      // Loads the new session, which triggers the redirect above.
      await refetch();
    } catch {
      setError("root", { message: "Unable to reach the server. Please try again." });
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-stone-50 p-4 text-stone-800">
      <div className="w-full max-w-sm rounded-xl border border-stone-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-emerald-800">AyurCare</h1>
        <p className="mt-1 text-sm text-stone-600">Sign in to your account</p>

        <form
          noValidate
          onSubmit={(event) => void handleSubmit(onSubmit)(event)}
          className="mt-6 space-y-4"
        >
          <div>
            <label htmlFor="email" className="block text-sm font-medium">
              Email
            </label>
            <input
              {...register("email")}
              id="email"
              type="email"
              autoComplete="username"
              autoFocus
              aria-invalid={!!errors.email}
              aria-describedby={errors.email && "email-error"}
              className={inputClass}
            />
            {errors.email && (
              <p id="email-error" className={errorClass}>
                {errors.email.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-medium">
              Password
            </label>
            <input
              {...register("password")}
              id="password"
              type="password"
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password && "password-error"}
              className={inputClass}
            />
            {errors.password && (
              <p id="password-error" className={errorClass}>
                {errors.password.message}
              </p>
            )}
          </div>
          {errors.root && (
            <p role="alert" className="text-sm text-red-700">
              {errors.root.message}
            </p>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-md bg-emerald-800 px-4 py-2 font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {isSubmitting ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </main>
  );
}
