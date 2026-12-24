import type { ComponentProps } from "react";
import { controlProps, Field, type FieldProps } from "./Field.tsx";

/** Labelled select with its error message. Spread `register("field")` into it. */
export function SelectField({
  label,
  name,
  error,
  ...props
}: ComponentProps<"select"> & FieldProps) {
  return (
    <Field label={label} name={name} error={error}>
      <select {...props} {...controlProps({ name, error })} />
    </Field>
  );
}
