import type { ComponentProps } from "react";
import { Role } from "@ayurcare/shared";
import { apiErrorMessage } from "../lib/api.ts";
import { authClient } from "../lib/auth-client.ts";
import { useDoctorOptions } from "../lib/doctors.ts";
import { SelectField } from "./SelectField.tsx";

export const doctorField = { setValueAs: (value: unknown) => value || undefined };

/**
 * Lets an admin choose whose work they are recording. Shows nothing to doctors: the API always
 * records them as the doctor. Spread `register("doctorId", doctorField)` into it.
 */
export function DoctorField(props: Omit<ComponentProps<typeof SelectField>, "label">) {
  const { data: session } = authClient.useSession();
  const isAdmin = session?.user.role === Role.ADMIN;
  const { data, error } = useDoctorOptions(isAdmin);
  if (!isAdmin) return null;
  return (
    // The key selects the right option again once the doctors have loaded.
    <SelectField
      key={data ? "loaded" : "loading"}
      {...props}
      label="Doctor"
      error={props.error ?? (error ? apiErrorMessage(error) : undefined)}
    >
      <option value="">{data || error ? "Choose a doctor" : "Loading…"}</option>
      {data?.data.map((doctor) => (
        <option key={doctor.id} value={doctor.id}>
          {doctor.name}
        </option>
      ))}
    </SelectField>
  );
}
