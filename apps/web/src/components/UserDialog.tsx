import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  type CreateUserInput,
  createUserSchema,
  Role,
  type UserListItem,
  userResponseSchema,
} from "@ayurcare/shared";
import { ApiRequestError, apiErrorMessage, apiPatch, apiPost } from "../lib/api.ts";
import { Dialog, DialogActions } from "./Dialog.tsx";
import { SelectField } from "./SelectField.tsx";
import { TextField } from "./TextField.tsx";

// The role is left out when it can't be changed. An unselected role is "", which is still rejected.
const formSchema = createUserSchema.partial({ role: true });
type FormValues = Omit<CreateUserInput, "role"> & Partial<Pick<CreateUserInput, "role">>;

type Props = {
  /** The user to edit. Without it, the dialog adds a new user. */
  user?: UserListItem;
  onClose: () => void;
  onSaved: (user: UserListItem) => void;
};

export function UserDialog({ user, onClose, onSaved }: Props) {
  const canSetRole = !user || (!user.isSystem && user.role !== Role.PATIENT);
  const currentRole =
    user?.role === Role.DOCTOR || user?.role === Role.STAFF ? user.role : undefined;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: user?.name ?? "",
      email: user?.email ?? "",
      phone: user?.phone ?? "",
      role: currentRole,
    },
  });

  async function save({ role, ...details }: FormValues) {
    if (!user) return apiPost("/users", { ...details, role }, userResponseSchema);
    const saved = await apiPatch(`/users/${user.id}`, details, userResponseSchema);
    if (!role || role === user.role) return saved;
    return apiPatch(`/users/${user.id}/role`, { role }, userResponseSchema);
  }

  async function onSubmit(values: FormValues) {
    try {
      onSaved((await save(values)).data);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "EMAIL_TAKEN") {
        setError("email", { message: err.message }, { shouldFocus: true });
      } else {
        setError("root", { message: apiErrorMessage(err) });
      }
    }
  }

  return (
    <Dialog title={user ? "Edit user" : "Add user"} onClose={onClose}>
      <p className="mt-1 text-sm text-stone-600">
        {user
          ? canSetRole && "Changing the role signs the user out."
          : "They sign in with the default password and must then change it."}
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
        <TextField
          {...register("phone")}
          label="Phone (optional)"
          type="tel"
          autoComplete="off"
          error={errors.phone?.message}
        />
        {canSetRole && (
          <SelectField
            {...register("role")}
            label="Role"
            defaultValue={currentRole ?? ""}
            error={errors.role?.message}
          >
            <option value="" disabled>
              Choose a role
            </option>
            <option value={Role.DOCTOR}>Doctor</option>
            <option value={Role.STAFF}>Staff</option>
          </SelectField>
        )}
        {errors.root && (
          <p role="alert" className="text-sm text-red-700">
            {errors.root.message}
          </p>
        )}
        <DialogActions
          onCancel={onClose}
          busy={isSubmitting}
          label={user ? "Save" : "Create user"}
          busyLabel={user ? "Saving…" : "Creating…"}
        />
      </form>
    </Dialog>
  );
}
