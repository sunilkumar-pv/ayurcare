import type { ComponentProps } from "react";
import { controlProps, Field, type FieldProps } from "./Field.tsx";

/** Labelled multi-line input with its error message. Spread `register("field")` into it. */
export function TextAreaField({
  label,
  name,
  error,
  ...props
}: ComponentProps<"textarea"> & FieldProps) {
  return (
    <Field label={label} name={name} error={error}>
      <textarea {...props} {...controlProps({ name, error })} />
    </Field>
  );
}
