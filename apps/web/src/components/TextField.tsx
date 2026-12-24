import type { ComponentProps } from "react";

type Props = ComponentProps<"input"> & { label: string; name: string; error?: string };

/** Labelled input with its error message. Spread `register("field")` into it. */
export function TextField({ label, error, name, ...props }: Props) {
  const errorId = `${name}-error`;
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
      </label>
      <input
        {...props}
        id={name}
        name={name}
        aria-invalid={!!error}
        aria-describedby={error && errorId}
        className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 aria-invalid:border-red-600 aria-invalid:focus:ring-red-600/20"
      />
      {error && (
        <p id={errorId} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
