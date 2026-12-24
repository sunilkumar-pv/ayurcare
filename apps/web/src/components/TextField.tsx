import type { ComponentProps } from "react";
import { controlProps, Field, type FieldProps } from "./Field.tsx";

/** Labelled input with its error message. Spread `register("field")` into it. */
export function TextField({ label, name, error, ...props }: ComponentProps<"input"> & FieldProps) {
  return (
    <Field label={label} name={name} error={error}>
      <input {...props} {...controlProps({ name, error })} />
    </Field>
  );
}
