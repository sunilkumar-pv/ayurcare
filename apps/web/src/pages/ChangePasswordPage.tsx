import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Navigate } from "react-router";
import { type ChangePasswordInput, changePasswordSchema } from "@ayurcare/shared";
import { TextField } from "../components/TextField.tsx";
import { authClient, authErrorMessage } from "../lib/auth-client.ts";

export function ChangePasswordPage() {
  const { data: session, refetch } = authClient.useSession();
  const [changed, setChanged] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  const mustChange = session?.user.mustChangePassword;
  // Leave only once the session shows the change, or AppLayout would send the user back here.
  if (changed && !mustChange) return <Navigate to="/dashboard" replace />;

  async function onSubmit({ currentPassword, newPassword }: ChangePasswordInput) {
    try {
      const { error } = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      if (error) {
        setError("root", {
          message: authErrorMessage(error, "Unable to change the password. Please try again."),
        });
        return;
      }
      setChanged(true);
      await refetch();
    } catch {
      setError("root", { message: "Unable to reach the server. Please try again." });
    }
  }

  return (
    <div className="max-w-sm">
      <h1 className="text-2xl font-semibold">Change password</h1>
      <p className="mt-1 text-sm text-stone-600">
        {mustChange && "You need to replace the default password before you can continue. "}
        Use at least 8 characters, with both letters and numbers.
      </p>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        className="mt-6 space-y-4"
      >
        <TextField
          {...register("currentPassword")}
          label="Current password"
          type="password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
        />
        <TextField
          {...register("newPassword")}
          label="New password"
          type="password"
          autoComplete="new-password"
          error={errors.newPassword?.message}
        />
        <TextField
          {...register("confirmPassword")}
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
        />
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
          {isSubmitting ? "Saving…" : "Change password"}
        </button>
      </form>
    </div>
  );
}
