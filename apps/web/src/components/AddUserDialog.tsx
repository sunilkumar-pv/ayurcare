import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import {
  type CreateUserInput,
  createUserSchema,
  Role,
  type UserListItem,
  userResponseSchema,
} from "@ayurcare/shared";
import { ApiRequestError, apiPost } from "../lib/api.ts";
import { SelectField } from "./SelectField.tsx";
import { TextField } from "./TextField.tsx";

type Props = { onClose: () => void; onCreated: (user: UserListItem) => void };

/** Render it to open it. */
export function AddUserDialog({ onClose, onCreated }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createUserSchema),
    defaultValues: { name: "", email: "" },
  });

  useEffect(() => dialog.current?.showModal(), []);

  async function onSubmit(values: CreateUserInput) {
    try {
      const { data } = await apiPost("/users", values, userResponseSchema);
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      onCreated(data);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "EMAIL_TAKEN") {
        setError("email", { message: err.message }, { shouldFocus: true });
      } else {
        setError("root", {
          message:
            err instanceof ApiRequestError
              ? err.message
              : "Unable to reach the server. Please try again.",
        });
      }
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="add-user-title"
      className="m-auto w-full max-w-md rounded-xl bg-white p-6 text-stone-800 shadow-lg backdrop:bg-black/40"
    >
      <h2 id="add-user-title" className="text-xl font-semibold">
        Add user
      </h2>
      <p className="mt-1 text-sm text-stone-600">
        They sign in with the default password and must then change it.
      </p>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        className="mt-6 space-y-4"
      >
        <TextField
          {...register("name")}
          label="Name"
          autoComplete="off"
          error={errors.name?.message}
        />
        <TextField
          {...register("email")}
          label="Email"
          type="email"
          autoComplete="off"
          error={errors.email?.message}
        />
        <SelectField {...register("role")} label="Role" defaultValue="" error={errors.role?.message}>
          <option value="" disabled>
            Choose a role
          </option>
          <option value={Role.DOCTOR}>Doctor</option>
          <option value={Role.STAFF}>Staff</option>
          <option value={Role.PATIENT}>Patient</option>
        </SelectField>
        {errors.root && (
          <p role="alert" className="text-sm text-red-700">
            {errors.root.message}
          </p>
        )}
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-stone-300 px-4 py-2 font-medium hover:bg-stone-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-md bg-emerald-800 px-4 py-2 font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {isSubmitting ? "Creating…" : "Create user"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
