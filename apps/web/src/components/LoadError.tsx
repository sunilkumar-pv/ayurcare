import { apiErrorMessage } from "../lib/api.ts";

export function LoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <p role="alert" className="mt-6 text-sm text-red-700">
      {apiErrorMessage(error)}{" "}
      <button type="button" onClick={onRetry} className="font-medium text-emerald-800 underline">
        Try again
      </button>
    </p>
  );
}
