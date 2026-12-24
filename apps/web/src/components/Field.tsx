import type { ReactNode } from "react";

const controlClass =
  "mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 aria-invalid:border-red-600 aria-invalid:focus:ring-red-600/20";

export type FieldProps = { label: string; name: string; error?: string };

/** The id and ARIA attributes that connect a control to its label and error. */
export function controlProps({ name, error }: Pick<FieldProps, "name" | "error">) {
  return {
    id: name,
    name,
    "aria-invalid": !!error,
    "aria-describedby": error && `${name}-error`,
    className: controlClass,
  };
}

/** Label and error message around a form control. */
export function Field({ label, name, error, children }: FieldProps & { children: ReactNode }) {
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${name}-error`} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
