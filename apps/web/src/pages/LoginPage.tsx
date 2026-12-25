import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, Navigate } from "react-router";
import { type LoginInput, loginSchema } from "@ayurcare/shared";
import { Logo } from "../components/Logo.tsx";
import { TextField } from "../components/TextField.tsx";
import { authClient, authErrorMessage } from "../lib/auth-client.ts";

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

  if (session) return <Navigate to="/dashboard" replace />;

  async function onSubmit(values: LoginInput) {
    try {
      const { error } = await authClient.signIn.email(values);
      if (error) {
        setError("root", {
          message: authErrorMessage(error, "Unable to sign in. Please try again."),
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
    <main className="relative grid min-h-screen place-items-center bg-[#f9fdf9] p-4 text-stone-800 lg:grid-cols-2 lg:p-0">
      {/* The illustration: along the bottom on small screens, the left half on wide ones. */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-1/2 bg-[url(/assets/images/hero.webp)] bg-cover bg-bottom mask-t-from-50% lg:inset-y-0 lg:right-1/2 lg:h-auto lg:mask-t-from-100% lg:mask-r-from-80%"
      />
      <div className="relative w-full max-w-md rounded-2xl lg:col-start-2 border border-stone-200 bg-white p-8 shadow-xl shadow-emerald-900/10 sm:p-10">
        <Logo to="/" />
        <h1 className="mt-8 text-2xl font-semibold text-emerald-900">Welcome back</h1>
        <p className="mt-1 text-sm text-stone-600">Sign in to your account</p>

        <form
          noValidate
          onSubmit={(event) => void handleSubmit(onSubmit)(event)}
          className="mt-6 space-y-4"
        >
          <TextField
            {...register("email")}
            label="Email"
            type="email"
            autoComplete="username"
            autoFocus
            error={errors.email?.message}
          />
          <TextField
            {...register("password")}
            label="Password"
            type="password"
            autoComplete="current-password"
            error={errors.password?.message}
          />
          {errors.root && (
            <p role="alert" className="text-sm text-red-700">
              {errors.root.message}
            </p>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-md bg-emerald-800 px-4 py-2.5 font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {isSubmitting ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <Link to="/" className="mt-6 block text-sm font-medium text-emerald-800 hover:underline">
          ← Back to the website
        </Link>
      </div>
    </main>
  );
}
